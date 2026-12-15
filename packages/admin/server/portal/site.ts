/** `portal build`: the portal as a static site a Pages project serves. The model is built for one audience, cleaned and
 *  checked (`sanitise`), and only then is anything written: a refused model leaves no files. The site is `out/site/`
 *  (every static file) with `out/functions/` beside it, because `wrangler pages deploy site` compiles Functions from
 *  `./functions` in its working directory, not from inside the directory it uploads. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { PortalPage } from '../../app/src/portal/PortalPage.tsx'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { buildPortalModel, portalWarnings } from './build.ts'
import { listPortals, readPortalConfig, readPortalFile, type Audience, type PortalConfig } from './config.ts'
import { BoardPage, WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import type { WallConfig } from '@org-os/portals/shape'
import { drawsReadGroups } from '@org-os/portals/shape'
import { GLOBE_PATH, globeScript, loadsGlobe } from '@org-os/portals/globe'
import { isLook, wearLook } from '@org-os/portals/look'
import { wearDiscover } from '@org-os/portals/discover'
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from '@org-os/portals/beginFrom'
import { buildParts, buildWall, type IndexReader, type WallDeps } from './v2/wall.ts'
import { MEMBERS_MODULE, middlewareSource } from './middleware.ts'
import { usedBy } from './v2/targets/githubPages.ts'
import { namesOf, peoplePath, readPeople } from './people.ts'
import { profileTable } from './profileTable.ts'
import { nameHits, pageNameProblems, sanitise, SanitiseError, type CleanStats } from './sanitise.ts'
import { INSTANCE_SKIN_FILE, INSTANCE_SKIN_PATH, readInstanceSkin } from '../instanceSkin.ts'
import { ASSET_NAME, INSTANCE_ASSETS_DIR, INSTANCE_ASSETS_PREFIX, readInstanceAsset } from '../instanceAssets.ts'

const HEADERS = {
  members: '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n',
  public: '/*\n  Referrer-Policy: no-referrer\n',
}
const ROBOTS = { members: 'User-agent: *\nDisallow: /\n', public: 'User-agent: *\nAllow: /\n' }

function listFiles(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const next = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? listFiles(dir, next) : [next]
  })
}

/** What `assembleSite` writes into `portal.html` for a portal that names a skin or its own title: the skin on `<html>`,
 *  the title, description and Open Graph tags, and the favicon. `mark` and `ogImage` are files in the repo, copied to
 *  `assets/mark.svg` and `assets/og.<ext>`. `noindex`: a preview's `<meta name="robots" content="noindex, nofollow">`,
 *  for a static server that ignores `_headers`. */
export interface SiteHead { skin?: string; title?: string; description?: string; mark?: string; ogImage?: string; noindex?: boolean }

const esc = (v: string): string => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escText = (v: string): string => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The copied `index.html` with the head written: string replacement, values escaped. Absolute asset paths, as the
 *  app's own (`/assets/index-….js`). */
export function writeHead(html: string, head: SiteHead, ogName?: string): string {
  let out = html
  if (head.skin) out = out.replace(/<html\b([^>]*)>/, (_m, attrs: string) => `<html${attrs.replace(/\sdata-skin(-lock)?="[^"]*"/g, '')} data-skin="${esc(head.skin!)}" data-skin-lock="">`)
  const tags: string[] = []
  if (head.noindex) tags.push('<meta name="robots" content="noindex, nofollow" />')
  if (head.description) tags.push(`<meta name="description" content="${esc(head.description)}" />`)
  if (head.title) tags.push(`<meta property="og:title" content="${esc(head.title)}" />`)
  if (head.description) tags.push(`<meta property="og:description" content="${esc(head.description)}" />`)
  if (head.title || head.description) tags.push('<meta property="og:type" content="website" />')
  if (ogName) tags.push(`<meta property="og:image" content="/assets/${esc(ogName)}" />`)
  if (head.mark) tags.push('<link rel="icon" type="image/svg+xml" href="/assets/mark.svg" />')
  if (head.title) out = /<title>[\s\S]*?<\/title>/.test(out) ? out.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escText(head.title!)}</title>`) : out.replace('</head>', () => `<title>${escText(head.title!)}</title></head>`)
  if (tags.length > 0) out = out.replace('</head>', () => `${tags.join('\n    ')}\n  </head>`)
  return out
}

/** The root `index.html` leaves empty for the client to fill. */
const ROOT = '<div id="root"></div>'

/** The page the client draws at /portal, drawn on the server from the model `api/portal.json` holds: its text is in
 *  the served HTML for crawlers, link previews and readers without script. The client mounts with `createRoot`, which
 *  replaces this markup with its own render once the JSON is read. */
export function prerenderPortal(model: PortalModel, now: Date): string {
  return renderToString(createElement(PortalPage, { model, now }))
}

/** A preview is a public-shaped build that is never public: the members' headers and robots (not cached, not indexed),
 *  and the public middleware (no login). `body`, when given, is the prerendered page, put into the app's empty root;
 *  `check` reads the finished `portal.html` before anything is written, and throws to refuse it. */
export function assembleSite(opts: { json: string; audience: Audience; preview?: boolean; appDist: string; out: string; realm: string; head?: SiteHead; body?: string; check?: (html: string) => void; profile?: string; scriptless?: boolean; /** Plain static files: no Function beside the site. */ static?: boolean }): string[] {
  const { json, audience, appDist, out, realm, head, body } = opts
  const kept = opts.preview ? 'members' : audience
  if (!existsSync(join(appDist, 'index.html'))) throw new Error('the app is not built: run `npm run build` in packages/admin')
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the out dir is not empty: ${out}`)
  const ogName = head?.ogImage ? `og${extname(head.ogImage).toLowerCase()}` : undefined
  let page = readFileSync(join(appDist, 'index.html'), 'utf8')
  // `scriptless`: a page drawn whole on the server and served as plain HTML (a wall): the app's scripts are left out
  if (opts.scriptless) page = page.replace(/<script\b[^>]*>[\s\S]*?<\/script>\s*/g, '')
  // the instance's own skin is linked by addInstanceLook when a page wears it, never left pointing at nothing
  if (opts.scriptless) page = page.replace(/<!--[^>]*instance's own skin[\s\S]*?-->\s*/g, '').replace(/<link\b[^>]*href="\/instance-skin\.css"[^>]*>\s*/g, '')
  // a page that names no icon makes every browser ask for /favicon.ico, which a wall's site does not hold
  if (opts.scriptless && !/<link\b[^>]*rel="icon"/.test(page)) page = page.replace('</head>', () => '<link rel="icon" href="data:," />\n  </head>')
  // a preview is never indexed: its page says so too (`_headers` says it only where the server reads it)
  if (head || opts.preview) page = writeHead(page, { ...head, ...(opts.preview ? { noindex: true } : {}) }, ogName)
  if (body !== undefined) {
    if (!page.includes(ROOT)) throw new Error(`the app's index.html has no ${ROOT} to prerender into`)
    page = page.replace(ROOT, () => `<div id="root">${body}</div>`)
  }
  opts.check?.(page)
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(out, rel)), { recursive: true }); writeFileSync(join(out, rel), text) }
  mkdirSync(out, { recursive: true })
  mkdirSync(join(out, 'site'), { recursive: true })
  if (existsSync(join(appDist, 'assets'))) cpSync(join(appDist, 'assets'), join(out, 'site', 'assets'), { recursive: true })
  if (head?.mark || head?.ogImage) mkdirSync(join(out, 'site', 'assets'), { recursive: true })
  if (head?.mark) cpSync(head.mark, join(out, 'site', 'assets', 'mark.svg'))
  if (head?.ogImage && ogName) cpSync(head.ogImage, join(out, 'site', 'assets', ogName))
  put('site/portal.html', page)
  put('site/api/portal.json', json)
  put('site/_headers', HEADERS[kept])
  put('site/robots.txt', ROBOTS[kept])
  if (opts.profile !== undefined) put('profile-table.md', opts.profile)
  if (!opts.static) put('functions/_middleware.js', middlewareSource({ audience, realm }))
  return listFiles(out).sort()
}

/** The portal's config as the builder resolved it: the one passed, else the one named, else the instance's first; none
 *  when the instance has none. */
function resolvedConfig(repo: string, portal: string | PortalConfig | undefined): PortalConfig | null {
  if (typeof portal === 'object') return portal
  const name = portal || listPortals(repo)[0]
  return name !== undefined ? readPortalConfig(repo, name) : null
}

/** The instance's own look, beside the page at the addresses its skin names (org-os 0.7.1's house seam): the skin with
 *  its themes' CSS at `/instance-skin.css`, every image in `house/` at `/instance-assets/<file>`, and the page linking
 *  the skin last in its head. Copied as the instance keeps them. None of it without `house/skin.css`. */
export function addInstanceLook(repo: string, out: string): void {
  if (!existsSync(join(repo, INSTANCE_SKIN_FILE))) return
  const css = readInstanceSkin(repo)
  if (css === '') throw new Error(`${INSTANCE_SKIN_FILE} is there but cannot be read as a skin (not a file, or over the size cap)`)
  writeFileSync(join(out, 'site', INSTANCE_SKIN_PATH.slice(1)), css)
  const assets = readdirSync(join(repo, INSTANCE_ASSETS_DIR)).filter(f => ASSET_NAME.test(f)).sort()
  for (const name of assets) {
    const asset = readInstanceAsset(repo, name)
    if (!asset) continue
    const dir = join(out, 'site', INSTANCE_ASSETS_PREFIX.slice(1, -1))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), asset.body)
  }
  const page = join(out, 'site', 'portal.html')
  const html = readFileSync(page, 'utf8')
  if (!html.includes('</head>')) throw new Error('the built app\'s index.html has no </head> to link the instance skin from')
  writeFileSync(page, html.replace('</head>', `<link rel="stylesheet" href="${INSTANCE_SKIN_PATH}" /></head>`))
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page's `<title>` is the org's name from the first byte, not the app's own ("org-os admin") until its script
 *  runs: a link preview and the tab before load read it. A page without a title keeps none. */
export function titlePage(out: string, name: string): void {
  const page = join(out, 'site', 'portal.html')
  const html = readFileSync(page, 'utf8')
  writeFileSync(page, html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(name)}</title>`))
}

/** Takes the page and the model of a members' build out of the static folder and into the module its Function serves them
 *  from, as the last step: what is in `site/` can be read by anyone if the Function does not run. */
function sealMembers(out: string): void {
  const page = join(out, 'site', 'portal.html'), model = join(out, 'site', 'api', 'portal.json')
  writeFileSync(join(out, MEMBERS_MODULE), `// Generated by \`portal build\`. What only members may read.\nexport const PAGE = ${JSON.stringify(readFileSync(page, 'utf8'))}\nexport const MODEL = ${JSON.stringify(readFileSync(model, 'utf8'))}\n`)
  unlinkSync(page); unlinkSync(model); rmdirSync(dirname(model))
}
/** What a build holds, wherever it keeps it: the page and the model, as text. */
export function builtSite(out: string): { page: string; model: string; sealed: boolean } {
  const sealed = join(out, MEMBERS_MODULE)
  if (!existsSync(sealed)) return { page: readFileSync(join(out, 'site', 'portal.html'), 'utf8'), model: readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8'), sealed: false }
  const part = (name: string) => JSON.parse(new RegExp(`^export const ${name} = (".*")$`, 'm').exec(readFileSync(sealed, 'utf8'))![1]!) as string
  return { page: part('PAGE'), model: part('MODEL'), sealed: true }
}

/** A wall (`portal: 2`) as a site: its model read through the membrane (v2/wall.ts), drawn on the server and served
 *  as plain HTML with the app's stylesheet and none of its script (the client would draw the first shape's page
 *  over it). The page's text goes through the same name check as a people-free build before anything is written. */
export async function buildWallSite(opts: { repo: string; wall: WallConfig; audience: Audience; preview: boolean; appDist: string; out: string; fetch: typeof fetch; index?: IndexReader; funding?: WallDeps['funding']; static?: boolean }): Promise<{ out: string; files: string[]; stats: CleanStats; preview: boolean; config: null; warnings: string[] }> {
  const { repo, wall, audience } = opts
  if (wall.audience === 'members' && audience === 'public') throw new Error(`${wall.file} is a members portal: it is not built for the public`)
  const bare: string[] = []
  const once = { preview: opts.preview, accounts: new Map() }
  const model = await buildWall(repo, wall, { fetch: opts.fetch, audience, ...once, empty: h => bare.push(`${wall.file}: "${h}" had nothing to show, and is left out of the page`), say: x => bare.push(`${wall.file}: ${x}`), amounts: (h, n) => bare.push(`${wall.file}: "${h}": ${n === 1 ? '1 note whose title states' : `${n} notes whose title states`} an amount of money ${n === 1 ? 'is' : 'are'} not drawn`), ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
  const parts = await buildParts(repo, wall, model, { fetch: opts.fetch, audience, ...once, ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
  const json = JSON.stringify(model, null, 2)
  const people = peoplePath(repo)
  if (people !== undefined && !existsSync(join(repo, people))) throw new Error('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
  const peopleFile = readPeople(repo, people)
  const body = renderToString(createElement(WallPage, { model }))
  const check = (html: string) => { const problems = pageNameProblems(html, peopleFile, {}); if (problems.length) throw new SanitiseError(problems) }
  const head: SiteHead = { ...(isLook(wall.theme) ? { skin: 'plain' } : wall.theme !== 'instance' ? { skin: wall.theme } : {}), title: wall.copy.title, description: wall.copy.headline }
  // the wall is the page: the app's module script would mount the first shape's portal over it
  assembleSite({ json, audience, preview: opts.preview, appDist: opts.appDist, out: opts.out, realm: `${wall.copy.title} portal`, head, body, check, scriptless: true, ...(opts.static ? { static: true } : {}) })
  if (wall.theme === 'instance') addInstanceLook(repo, opts.out)
  if (loadsGlobe(body)) { mkdirSync(join(opts.out, 'site', 'assets'), { recursive: true }); writeFileSync(join(opts.out, 'site', GLOBE_PATH), globeScript()) }
  if (isLook(wall.theme)) wearLook(opts.out, wall.theme, wall.mode)
  titlePage(opts.out, wall.copy.title)
  // Explore (LD-2026-077): a public page says it is a portal, its starter and what it began from; a preview never does
  if (audience === 'public' && !opts.preview) { const f = join(opts.out, 'site', 'portal.html'); writeFileSync(f, wearDiscover(readFileSync(f, 'utf8'), wall)) }
  // and carries its arrangement beside it, so another group can begin from the page (Q22): no content, nothing it does not show
  if (audience === 'public' && !opts.preview && carriesArrangement(wall)) writeFileSync(join(opts.out, 'site', ARRANGEMENT_FILE), publishedArrangement(wall))
  // each board's own page is the page's own file with another body: the same head, sheets and theme, and the same check for names
  for (const p of parts) {
    const page = readFileSync(join(opts.out, 'site', 'portal.html'), 'utf8'), drawn = renderToString(createElement(BoardPage, { title: wall.copy.title, part: p, back: `portal.html#${p.at}` }))
    const i = page.indexOf(body), html = `${page.slice(0, i)}${drawn}${page.slice(i + body.length)}`.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(`${p.title} · ${wall.copy.title}`)}</title>`)
    if (i < 0) throw new Error('the page was not found in what was written')
    check(html); writeFileSync(join(opts.out, 'site', p.file), html)
  }
  if (audience === 'members' && !opts.preview) sealMembers(opts.out)
  // with no Function to send / to the page, the page is the site's index too, as it was written last
  if (opts.static) {
    const site = join(opts.out, 'site')
    cpSync(join(site, 'portal.html'), join(site, 'index.html'))
    // a link shows the page: only what it uses leaves with it, not the app's script, a font nobody names, or its model
    const used = usedBy(site)
    for (const rel of listFiles(site)) if (rel.startsWith('assets/') && !used.has(rel)) unlinkSync(join(site, rel))
    unlinkSync(join(site, 'api', 'portal.json')); rmdirSync(join(site, 'api'))
  }
  return { out: opts.out, files: listFiles(opts.out).sort(), stats: { blankedSources: 0, droppedSources: 0, droppedGroup: [] }, preview: opts.preview, config: null, warnings: [...bare, ...(drawsReadGroups(wall) && !wall.leaveOff ? [`${wall.file} draws groups that did not ask to be on it, and has no leave_off: the page says no way to be left off, and it cannot be published`] : [])] }
}

export async function buildPortalSite(opts: { repo: string; name?: string; config?: PortalConfig; audience: Audience; preview?: boolean; appDist: string; out: string; now?: string; fetch?: typeof fetch; index?: IndexReader; funding?: WallDeps['funding']; /** Plain static files, for a public wall only: no Function beside the site, the page also as index.html. */ static?: boolean }): Promise<{ out: string; files: string[]; stats: CleanStats; preview: boolean; config: PortalConfig | null; warnings: string[] }> {
  const { repo, audience } = opts
  const preview = opts.preview === true
  if (preview && audience !== 'public') throw new Error('a preview is a build of the public view only')
  const STATIC = 'only a public wall (portal: 2) is built as plain static files: a members\' page needs its Function, and so does a portal of the first shape'
  if (opts.static && audience !== 'public') throw new Error(STATIC)
  // a wall (`portal: 2`) is built by its own path; any other file exactly as before (spec 2026-11-27 §3.5)
  const named = opts.config ? undefined : (opts.name || listPortals(repo)[0])
  if (named !== undefined) {
    const read = readPortalFile(repo, named)
    if (read.shape === 2) return buildWallSite({ repo, wall: read.wall, audience, preview, appDist: opts.appDist, out: opts.out, fetch: opts.fetch ?? fetch, ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}), ...(opts.static ? { static: true } : {}) })
  }
  if (opts.static) throw new Error(STATIC)
  const portal = opts.config ?? opts.name
  const model = await buildPortalModel(repo, { view: audience, ...(preview ? { preview } : {}), ...(opts.now ? { now: opts.now } : {}), ...(portal !== undefined ? { portal } : {}) })
  if (!model) throw new Error('this instance has no portal to build (no kms canon with the network-map pack)')
  // the handle check reads the file the builder read; one kms.yaml names but that is not there is no check at all
  const people = peoplePath(repo)
  if (people !== undefined && !existsSync(join(repo, people))) {
    throw new Error('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
  }
  const resolved = resolvedConfig(repo, portal)
  if (resolved?.mark) model.org.mark = '/assets/mark.svg' // the builder copies the file there
  // fail closed: a people-free model needs the people-none config to check it by. A preview always strips people
  // whatever its config says, so it runs the strict check by itself.
  const strict = preview || resolved?.settings.people === 'none'
  if (model.peopleMode === 'none' && !strict) throw new Error('the model is people-free but the portal config that says so could not be resolved: the name check cannot run')
  const peopleFile = readPeople(repo, people)
  const { json, stats } = sanitise(model, peopleFile, { ...(strict ? { peopleNone: true } : {}), ...(resolved ? { deny: resolved.names.deny, allow: resolved.names.allow.map(a => a.text) } : {}) })
  // the head: only for a portal that names a skin or its own title; its files are checked before anything is written
  let head: SiteHead | undefined
  // a commons portal keeps the app's page and takes only its title (below): the head is rc-public's, for a canon portal
  if (!model.commons && resolved && (resolved.settings.skin || resolved.copy.title || resolved.copy.headline || resolved.copy.description || resolved.mark || resolved.ogImage)) {
    const file = (key: string, rel: string | undefined, ok: RegExp, what: string): string | undefined => {
      if (rel === undefined) return undefined
      const abs = join(repo, rel)
      if (!ok.test(rel) || !existsSync(abs)) throw new Error(`${key}: ${rel} is not ${what} in the repo`)
      return abs
    }
    const mark = file('mark', resolved.mark, /\.svg$/i, 'an svg')
    const ogImage = file('og_image', resolved.ogImage, /\.(jpe?g|png)$/i, 'a jpg or png')
    const org = (JSON.parse(json) as { org?: { name?: string; description?: string } }).org
    head = { ...(resolved.settings.skin ? { skin: resolved.settings.skin } : {}), ...(org?.name ? { title: org.name } : {}), ...(org?.description ? { description: org.description } : {}), ...(mark ? { mark } : {}), ...(ogImage ? { ogImage } : {}) }
  }
  // the page's text in its HTML: only for a portal that writes its own head (RKC's portal.html stays the app's), drawn
  // from the cleaned model that is api/portal.json; a people-free build runs the name check over that page too
  const body = head ? prerenderPortal(JSON.parse(json) as PortalModel, opts.now ? new Date(opts.now) : new Date()) : undefined
  const check = body !== undefined && strict
    ? (html: string) => {
        const problems = pageNameProblems(html, peopleFile, resolved ? { deny: resolved.names.deny, allow: resolved.names.allow.map(a => a.text) } : {})
        if (problems.length) throw new SanitiseError(problems)
      }
    : undefined
  // the GitHub profile's table: only where the head is written (RC), from the same cleaned model; a strict build runs the
  // name check over its text too, before anything is written
  let profile: string | undefined
  if (head) {
    const table = profileTable(JSON.parse(json) as PortalModel, resolved?.publish?.url ?? '')
    profile = preview ? `<!-- preview: not public, entries not yet confirmed -->\n${table}` : table
    if (strict) {
      const hits = nameHits({ 'profile-table.md': profile }, { phrases: namesOf(peopleFile), deny: resolved?.names.deny ?? [], allow: resolved?.names.allow.map(a => a.text) ?? [] })
      if (hits.length) throw new SanitiseError(hits.map(path => `a person's name in ${path}`))
    }
  }
  const realm = `${model.org.name} portal${audience === 'members' && !model.commons ? ' (members preview)' : ''}`
  assembleSite({ json, audience, preview, appDist: opts.appDist, out: opts.out, realm, ...(head ? { head } : {}), ...(body !== undefined ? { body } : {}), ...(check ? { check } : {}), ...(profile !== undefined ? { profile } : {}) })
  // the instance's own look beside the page; a commons portal's title is the org's name from the first byte
  addInstanceLook(repo, opts.out)
  if (model.commons) titlePage(opts.out, model.org.name)
  if (audience === 'members' && !preview) sealMembers(opts.out)
  const files = listFiles(opts.out).sort()
  // the line-length warnings (R2) are for the builder's console: never part of the published files
  const warnings = portalWarnings(model, resolved?.limits ?? { lineWarnChars: 160 })
  return { out: opts.out, files, stats, preview, config: typeof portal === 'object' ? portal : null, warnings }
}
