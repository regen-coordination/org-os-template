/** `portal build`: the portal as a static site a Pages project serves. The model is built for one audience, cleaned and
 *  checked (`sanitise`), and only then is anything written: a refused model leaves no files. The site is `out/site/`
 *  (every static file) with `out/functions/` beside it, because `wrangler pages deploy site` compiles Functions from
 *  `./functions` in its working directory, not from inside the directory it uploads. */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, extname, join, sep } from 'node:path'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { PortalPage } from '../../app/src/portal/PortalPage.tsx'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { buildPortalModel, portalWarnings } from './build.ts'
import { listPortals, readPortalConfig, readPortalFile, type Audience, type PortalConfig } from './config.ts'
import type { WallConfig } from '@org-os/portals/shape'
import { buildSite, type SiteWriter } from '@org-os/portals/build'
import { keptAddress } from '@org-os/portals/discover'
import { engineWriter, gateSet, HEADERS, listFiles, memoryFolder, ROBOTS, shippedOf, wellKnownOf, writeHead, type Folder, type SiteHead } from '@org-os/portals/site'
import { isLook } from '@org-os/portals/look'
import { cleanPicture } from '@org-os/portals/pictureClean'
import { entriesHitOf, entriesSaid, pagePlacesOf, placesSaid, type PeopleFile } from '@org-os/portals/names'
import type { IndexReader, WallDeps } from './v2/wall.ts'
import { ACCOUNT_READER } from './v2/accountReader.ts'
import { titleRule } from './v2/titles.ts'
import { MEMBERS_MODULE, middlewareSource } from './middleware.ts'
import { usedBy } from './v2/targets/githubPages.ts'
import { hasPeopleFile, namesOf, peoplePath, readPeople } from './people.ts'
import { profileTable } from './profileTable.ts'
import { nameHits, pageNameProblems, sanitise, SanitiseError, type CleanStats } from './sanitise.ts'
import { INSTANCE_SKIN_FILE, INSTANCE_SKIN_PATH, readInstanceSkin } from '../instanceSkin.ts'
import { ASSET_NAME, INSTANCE_ASSETS_DIR, INSTANCE_ASSETS_PREFIX, readInstanceAsset } from '../instanceAssets.ts'

// The head, the headers, robots and listing are the engine's (packages/portals/src/site.ts): one writer for both.
export { writeHead, type SiteHead } from '@org-os/portals/site'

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
/** What a built page carries of a picture the group keeps (0.4.8, p7D "THE HUB'S OWN PICTURES, RULED"): the engine's own
 *  cleaner takes out what it says about where, when, how and by whom it was made; undefined where it cannot be taken apart,
 *  and then the picture is not carried and the build says it by its file name. An SVG is not a picture this reads. */
const RASTER: Readonly<Record<string, string>> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
const cleanedOf = (file: string): Uint8Array | undefined => {
  const kind = RASTER[extname(file).slice(1).toLowerCase()]
  return kind ? cleanPicture(new Uint8Array(readFileSync(file)), kind) : undefined
}
const notCarried = (file: string, kinds: string) => `${file} is not carried: it cannot be cleaned of what it says about where, when and how it was made (${kinds} can, written as its kind is)`

export function assembleSite(opts: { json: string; /** A line for the builder: a picture that is not carried (0.4.8). */ say?: (line: string) => void; audience: Audience; preview?: boolean; appDist: string; out: string; realm: string; head?: SiteHead; body?: string; check?: (html: string) => void; profile?: string; scriptless?: boolean; /** Plain static files: no Function beside the site. */ static?: boolean }): string[] {
  const { json, audience, appDist, out, realm, head, body } = opts
  const kept = opts.preview ? 'members' : audience
  if (!existsSync(join(appDist, 'index.html'))) throw new Error('the app is not built: run `npm run build` in packages/admin')
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the out dir is not empty: ${out}`)
  // the share picture, cleaned before the page names it: one that cannot be cleaned is not carried and the page names none
  const share = head?.ogImage ? cleanedOf(head.ogImage) : undefined
  if (head?.ogImage && !share) opts.say?.(notCarried(basename(head.ogImage), 'a png or jpeg'))
  const ogName = head?.ogImage && share ? `og${extname(head.ogImage).toLowerCase()}` : undefined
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
  if (head?.mark || share) mkdirSync(join(out, 'site', 'assets'), { recursive: true })
  // their bytes, written as files of the build: never a link copied (swarm A1 F5)
  if (head?.mark) writeFileSync(join(out, 'site', 'assets', 'mark.svg'), readFileSync(head.mark))
  if (share && ogName) writeFileSync(join(out, 'site', 'assets', ogName), share)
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
 *  the skin last in its head. A png, webp or jpg is carried cleaned of its metadata, and one that cannot be cleaned is not
 *  carried (0.4.8); an SVG as the instance keeps it. None of it without `house/skin.css`. Gives the lines for the builder. */
export function addInstanceLook(repo: string, out: string): string[] {
  const said: string[] = []
  if (!existsSync(join(repo, INSTANCE_SKIN_FILE))) return said
  const css = readInstanceSkin(repo)
  if (css === '') throw new Error(`${INSTANCE_SKIN_FILE} is there but cannot be read as a skin (not a file, or over the size cap)`)
  writeFileSync(join(out, 'site', INSTANCE_SKIN_PATH.slice(1)), css)
  const assets = readdirSync(join(repo, INSTANCE_ASSETS_DIR)).filter(f => ASSET_NAME.test(f)).sort()
  for (const name of assets) {
    const asset = readInstanceAsset(repo, name)
    if (!asset) continue
    const raster = RASTER[extname(name).slice(1)] !== undefined
    const body = raster ? cleanedOf(join(repo, INSTANCE_ASSETS_DIR, name)) : asset.body
    if (!body) { said.push(notCarried(`${INSTANCE_ASSETS_DIR}/${name}`, 'a png, jpeg or webp')); continue }
    const dir = join(out, 'site', INSTANCE_ASSETS_PREFIX.slice(1, -1))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), body)
  }
  const page = join(out, 'site', 'portal.html')
  const html = readFileSync(page, 'utf8')
  if (!html.includes('</head>')) throw new Error('the built app\'s index.html has no </head> to link the instance skin from')
  writeFileSync(page, html.replace('</head>', `<link rel="stylesheet" href="${INSTANCE_SKIN_PATH}" /></head>`))
  return said
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page's `<title>` is the org's name from the first byte, not the app's own ("org-os admin") until its script
 *  runs: a link preview and the tab before load read it. A page without a title keeps none. */
export function titlePage(out: string, name: string): void {
  const page = join(out, 'site', 'portal.html')
  const html = readFileSync(page, 'utf8')
  writeFileSync(page, html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(name)}</title>`))
}

/** A build's folder over the Hub's disk, for the Hub's own skins, whose page is the app's and is written there (0.4.1): the
 *  engine writes through it and never to disk itself. A build of a look is made in memory instead (`memoryFolder`). */
function diskFolder(out: string): Folder {
  return {
    read: path => { const f = join(out, path); return existsSync(f) ? new Uint8Array(readFileSync(f)) : undefined },
    write: (path, data) => { const f = join(out, path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data) },
    remove: path => unlinkSync(join(out, path)),
    removeDir: path => rmdirSync(join(out, path)),
    list: () => existsSync(out) ? listFiles(out) : [],
  }
}

/** A build made in memory, written into `out` (the fresh folder the Hub's gate reads before the one move): `out` must be
 *  empty or not there, as the engine's writer asked of it when it wrote to disk. */
function writeOut(folder: Folder, out: string): void {
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the out dir is not empty: ${out}`)
  for (const path of folder.list()) { const f = join(out, path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, folder.read(path)!) }
}

/** The members' seal of a build of a look, in its folder (0.4.1): as `sealMembers`, in memory. */
function sealMembersIn(folder: Folder): void {
  const text = (path: string) => new TextDecoder().decode(folder.read(path)!)
  folder.write(MEMBERS_MODULE, `// Generated by \`portal build\`. What only members may read.\nexport const PAGE = ${JSON.stringify(text('site/portal.html'))}\nexport const MODEL = ${JSON.stringify(text('site/api/portal.json'))}\n`)
  folder.remove('site/portal.html'); folder.remove('site/api/portal.json'); folder.removeDir('site/api')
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

/** The Hub's check of a drawn page, as the command's: a name from the people file refuses it, saying which file and which
 *  kind of place, how many, never the name (swarm U, F5). */
export function pageCheckOf(people: PeopleFile, names: { deny?: string[]; allow?: string[] } = {}): (html: string, file?: string) => void {
  return (html, file = 'portal.html') => {
    if (pageNameProblems(html, people, names).length === 0) return
    // the portal file's never-show words (names.deny): said by the file it is in, never the word (swarm A2 3)
    if (pageNameProblems(html, people, { allow: names.allow ?? [] }).length === 0) throw new SanitiseError([`a word the portal file says must never show (names.deny) in ${file}`])
    throw new SanitiseError([`a person's name in ${file}: ${placesSaid(pagePlacesOf(people, html))}${entriesSaid(entriesHitOf(people, html), 'the people file\'s', 'entry', 'entries')}`])
  }
}

/** A wall (`portal: 2`) as a site: its model read through the membrane (v2/wall.ts), drawn on the server and served
 *  as plain HTML with the app's stylesheet and none of its script (the client would draw the first shape's page
 *  over it). The page's text goes through the same name check as a people-free build before anything is written. */
export async function buildWallSite(opts: { repo: string; wall: WallConfig; audience: Audience; preview: boolean; appDist: string; out: string; fetch: typeof fetch; lookup?: (host: string) => Promise<string[]>; /** The build's day (YYYY-MM-DD), from the build's `now` (swarm B3). */ today?: string; index?: IndexReader; funding?: WallDeps['funding']; static?: boolean; /** The keeper's list of who asked to be left off, applied with or without an index (17 Dec 2026). */ leaveOff?: WallDeps['leaveOff'] }): Promise<{ out: string; files: string[]; stats: CleanStats; preview: boolean; config: null; warnings: string[]; namedFrom?: 'ordinary' }> {
  const { repo, wall, audience } = opts
  // a build that leaves the Hub (public, no preview) of a page of words people wrote is refused without a people file, in
  // the portals command's sentence (the engine's, given no names list); a preview draws as before (0.4.0, p7D's ruling)
  const leaves = audience === 'public' && !opts.preview
  // the name check of every page, from this instance's people file, read when the page is first written: the engine never reads it
  let peopleFile: ReturnType<typeof readPeople> | undefined
  const check = (html: string, file?: string) => pageCheckOf(peopleFile!)(html, file)
  // a wall in one of the six looks is written by the engine, with nothing of the app: the same files the portals command
  // writes (P2, portals 0.1.0). The Hub adds only what is its own: the Function beside a site that is not static, and
  // the seal of a members' build. The Hub's own skins keep the app's page below.
  if (isLook(wall.theme)) {
    const people = peoplePath(repo)
    const look = (html: string, file?: string) => {
      if (peopleFile === undefined) {
        if (people !== undefined && !existsSync(join(repo, people))) throw new Error('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
        peopleFile = readPeople(repo, people)
      }
      check(html, file)
    }
    // a static public build carries the publication's address in its well-known file, as the command's does (0.3.0)
    const wellKnown = opts.static && audience === 'public' ? wellKnownOf(wall, opts.preview) : undefined
    // made in memory, as the command's is, and written into `out` only once it is whole (0.4.1); an `out` not empty is
    // refused first, before anything is read, as the engine's writer refused it when it wrote to disk
    if (existsSync(opts.out) && readdirSync(opts.out).length > 0) throw new Error(`the out dir is not empty: ${opts.out}`)
    const folder = memoryFolder()
    const engine = engineWriter({ folder, audience, preview: opts.preview, ...(opts.static ? { static: true } : {}), ...(wellKnown !== undefined ? { wellKnown } : {}), check: look, more: {
      page: realm => { if (!opts.static) folder.write('functions/_middleware.js', middlewareSource({ audience, realm })) },
      finish: () => { if (audience === 'members' && !opts.preview) sealMembersIn(folder) },
    } })
    const { warnings, namedFrom } = await buildSite({ repo, wall, audience, preview: opts.preview, folder, writer: engine, fetch: opts.fetch, ...(opts.lookup ? { lookup: opts.lookup } : {}), ...(opts.today ? { today: opts.today } : {}), reader: ACCOUNT_READER, ...(opts.leaveOff ? { leaveOff: opts.leaveOff } : {}), ...(leaves && !hasPeopleFile(repo) ? {} : { names: () => titleRule(repo) }), ...(opts.static ? { static: true } : {}), ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
    writeOut(folder, opts.out)
    return { out: opts.out, files: listFiles(opts.out).sort(), stats: { blankedSources: 0, droppedSources: 0, droppedGroup: [] }, preview: opts.preview, config: null, warnings, ...(namedFrom ? { namedFrom } : {}) }
  }
  const carriedNot: string[] = []
  const writer: SiteWriter = {
    page: ({ json, head, body, realm }) => {
      const people = peoplePath(repo)
      if (people !== undefined && !existsSync(join(repo, people))) throw new Error('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
      peopleFile = readPeople(repo, people)
      // the wall is the page: the app's module script would mount the first shape's portal over it
      assembleSite({ json, audience, preview: opts.preview, appDist: opts.appDist, out: opts.out, realm, head, body, check, scriptless: true, say: l => carriedNot.push(l), ...(opts.static ? { static: true } : {}) })
      if (wall.theme === 'instance') carriedNot.push(...addInstanceLook(repo, opts.out))
      titlePage(opts.out, wall.copy.title)
    },
    check,
    finish: () => {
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
    },
  }
  const { warnings, namedFrom } = await buildSite({ repo, wall, audience, preview: opts.preview, folder: diskFolder(opts.out), writer, fetch: opts.fetch, ...(opts.lookup ? { lookup: opts.lookup } : {}), ...(opts.today ? { today: opts.today } : {}), reader: ACCOUNT_READER, ...(opts.leaveOff ? { leaveOff: opts.leaveOff } : {}), ...(leaves && !hasPeopleFile(repo) ? {} : { names: () => titleRule(repo) }), ...(opts.static ? { static: true } : {}), ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
  return { out: opts.out, files: listFiles(opts.out).sort(), stats: { blankedSources: 0, droppedSources: 0, droppedGroup: [] }, preview: opts.preview, config: null, warnings: [...warnings, ...carriedNot], ...(namedFrom ? { namedFrom } : {}) }
}

/** The engine's assets, as the package ships them: what the gate does not read, by hash (0.4.0, condition A). */
const engineAsset = async (path: string): Promise<Uint8Array> => new Uint8Array(await readFile(createRequire(import.meta.url).resolve(`@org-os/portals/assets/${path}`)))
const sha = async (b: Uint8Array): Promise<string> => createHash('sha256').update(b).digest('hex')
let shippedOnce: Promise<Set<string>> | undefined

/** Every build of the Hub passes one gate before anything of it is written (0.4.0, GATE.md part 4): it is made in a fresh
 *  folder beside `out`, every file it can decode is read against the instance's people file (but what the packages and
 *  the app ship, by hash), and only then is it moved into `out` in one move. A refused build leaves nothing, and an `out`
 *  that is already there and not empty is refused, never replaced. */
export async function buildPortalSite(opts: Parameters<typeof buildPortalSiteUngated>[0]): Promise<Awaited<ReturnType<typeof buildPortalSiteUngated>> & { /** Files the names check did not read, not being text and not shipped (0.4.0). */ notText: number }> {
  const out = opts.out
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`${out} is already there and not empty: a build is written into a folder of its own, so give it a new one, or empty it first`)
  mkdirSync(dirname(out), { recursive: true })
  const fresh = mkdtempSync(join(dirname(out), `.${basename(out)}-`))
  try {
    const built = await buildPortalSiteUngated({ ...opts, out: fresh })
    const shipped = new Set(await (shippedOnce ??= shippedOf(engineAsset)))
    if (existsSync(opts.appDist)) for (const rel of listFiles(opts.appDist)) shipped.add(await sha(readFileSync(join(opts.appDist, rel))))
    const set = new Map(listFiles(fresh).map(rel => [rel, new Uint8Array(readFileSync(join(fresh, rel)))] as const))
    // the people file and the portal's own never-show words and allowances, as the page and model checks take them: every
    // file of the set is read against both (swarm A2 3)
    const { names, ...made } = built as typeof built & { names?: { deny: string[]; allow: string[] } }
    const check = pageCheckOf(readPeople(opts.repo, peoplePath(opts.repo)), names ?? {})
    const { notText } = await gateSet(set, { check: (text, file) => check(text, file), sha256: sha, shipped })
    if (existsSync(out)) rmdirSync(out)
    renameSync(fresh, out)
    return { ...made, out, notText }
  } catch (e) { rmSync(fresh, { recursive: true, force: true }); throw e }
}

async function buildPortalSiteUngated(opts: { repo: string; /** The keeper's list of who asked to be left off, applied with or without an index (17 Dec 2026). */ leaveOff?: WallDeps['leaveOff']; name?: string; config?: PortalConfig; audience: Audience; preview?: boolean; appDist: string; out: string; now?: string; fetch?: typeof fetch; lookup?: (host: string) => Promise<string[]>; index?: IndexReader; funding?: WallDeps['funding']; /** Plain static files, for a public wall only: no Function beside the site, the page also as index.html. */ static?: boolean }): Promise<{ out: string; files: string[]; stats: CleanStats; preview: boolean; config: PortalConfig | null; warnings: string[]; /** Set where the page is named from its account's ordinary profile (0.4.3). */ namedFrom?: 'ordinary' }> {
  const { repo, audience } = opts
  const preview = opts.preview === true
  if (preview && audience !== 'public') throw new Error('a preview is a build of the public view only')
  const STATIC = 'only a public wall (portal: 2) is built as plain static files: a members\' page needs its Function, and so does a portal of the first shape'
  if (opts.static && audience !== 'public') throw new Error(STATIC)
  // a wall (`portal: 2`) is built by its own path; any other file exactly as before (spec 2026-11-27 §3.5)
  const named = opts.config ? undefined : (opts.name || listPortals(repo)[0])
  if (named !== undefined) {
    const read = readPortalFile(repo, named)
    if (read.shape === 2) return buildWallSite({ repo, wall: read.wall, audience, preview, appDist: opts.appDist, out: opts.out, fetch: opts.fetch ?? fetch, ...(opts.lookup ? { lookup: opts.lookup } : {}), ...(opts.now ? { today: opts.now.slice(0, 10) } : {}), ...(opts.index ? { index: opts.index } : {}), ...(opts.leaveOff ? { leaveOff: opts.leaveOff } : {}), ...(opts.funding ? { funding: opts.funding } : {}), ...(opts.static ? { static: true } : {}) })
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
  // What the one matcher still holds after the portal's own allow and deny (an entry naming somebody on the list, or a word
  // that never shows) refuses every public build, people-free or not, never a drop (HELD ENTRIES IN A PORTAL BUILD, RULED):
  // by path first, the model with them put back (never returned or written) through the model check and the written-file
  // check, so the report names every hit; where those find nothing, by the count.
  // No leave-off list and entries from elsewhere drawn: a public build refuses, as a plane's publish and the engine's own
  // public build do (LIB5 K1); the sentence is the library's (how many, never which).
  const leaveOffProblem = (model as { leaveOffProblem?: string }).leaveOffProblem
  if (audience === 'public' && !preview && leaveOffProblem) throw new Error(leaveOffProblem)
  const noPeopleProblem = (model as { noPeopleProblem?: string }).noPeopleProblem
  if (audience === 'public' && !preview && noPeopleProblem) throw new Error(noPeopleProblem)
  const held = (model as { heldForNames?: number }).heldForNames ?? 0
  if (audience === 'public' && held > 0) {
    const allowDeny = resolved ? { deny: resolved.names.deny, allow: resolved.names.allow.map(a => a.text) } : {}
    const whole = await buildPortalModel(repo, { view: audience, ...(preview ? { preview } : {}), ...(opts.now ? { now: opts.now } : {}), ...(portal !== undefined ? { portal } : {}), withHeld: true })
    if (whole) {
      const checked = sanitise(whole, peopleFile, { ...(strict ? { peopleNone: true } : {}), ...allowDeny })
      pageCheckOf(peopleFile, allowDeny)(checked.json, 'site/api/portal.json')
    }
    throw new SanitiseError([`a person's name, or a word that never shows, in ${held} ${held === 1 ? 'entry' : 'entries'} the people list keeps back`])
  }
  const { json, stats } = sanitise(model, peopleFile, { ...(strict ? { peopleNone: true } : {}), ...(resolved ? { deny: resolved.names.deny, allow: resolved.names.allow.map(a => a.text) } : {}) })
  // the head: only for a portal that names a skin or its own title; its files are checked before anything is written
  let head: SiteHead | undefined
  // a commons portal keeps the app's page and takes only its title (below): the head is rc-public's, for a canon portal
  if (!model.commons && resolved && (resolved.settings.skin || resolved.copy.title || resolved.copy.headline || resolved.copy.description || resolved.mark || resolved.ogImage)) {
    const file = (key: string, rel: string | undefined, ok: RegExp, what: string): string | undefined => {
      if (rel === undefined) return undefined
      const abs = join(repo, rel)
      if (!ok.test(rel) || !existsSync(abs)) throw new Error(`${key}: ${rel} is not ${what} in the repo`)
      // the real file, inside the repository: a link is followed only to a file of the repository's own, and the page
      // carries its bytes, never the link (swarm A1 F5)
      const real = realpathSync(abs), root = realpathSync(repo)
      if (!real.startsWith(root + sep)) throw new Error(`${key}: ${rel} leads out of the repository: a file the page carries is the repository's own`)
      if (!statSync(real).isFile()) throw new Error(`${key}: ${rel} is not ${what} in the repo`)
      return real
    }
    const mark = file('mark', resolved.mark, /\.svg$/i, 'an svg')
    const ogImage = file('og_image', resolved.ogImage, /\.(jpe?g|png)$/i, 'a jpg or png')
    const org = (JSON.parse(json) as { org?: { name?: string; description?: string } }).org
    // the address it is published at, kept: the share picture's one absolute address (0.3.2); none, and it is left out
    let url: string | undefined
    try { url = resolved.publish ? keptAddress(resolved.publish.url) : undefined } catch { url = undefined }
    head = { ...(resolved.settings.skin ? { skin: resolved.settings.skin } : {}), ...(org?.name ? { title: org.name } : {}), ...(org?.description ? { description: org.description } : {}), ...(mark ? { mark } : {}), ...(ogImage ? { ogImage } : {}), ...(url ? { url } : {}) }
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
  const carriedNot: string[] = []
  assembleSite({ json, audience, preview, appDist: opts.appDist, out: opts.out, realm, say: l => carriedNot.push(l), ...(head ? { head } : {}), ...(body !== undefined ? { body } : {}), ...(check ? { check } : {}), ...(profile !== undefined ? { profile } : {}) })
  // the instance's own look beside the page; a commons portal's title is the org's name from the first byte
  carriedNot.push(...addInstanceLook(repo, opts.out))
  if (model.commons) titlePage(opts.out, model.org.name)
  if (audience === 'members' && !preview) sealMembers(opts.out)
  const files = listFiles(opts.out).sort()
  // the line-length warnings (R2) are for the builder's console: never part of the published files
  const warnings = [...((model as { said?: string[] }).said ?? []), ...portalWarnings(model, resolved?.limits ?? { lineWarnChars: 160 }), ...carriedNot]
  return { out: opts.out, files, stats, preview, config: typeof portal === 'object' ? portal : null, warnings, ...(resolved ? { names: { deny: resolved.names.deny, allow: resolved.names.allow.map(a => a.text) } } : {}) }
}
