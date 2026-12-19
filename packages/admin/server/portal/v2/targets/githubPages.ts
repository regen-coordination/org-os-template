/** The `github-pages` target (spec 2026-11-27 §5), its first part: a DRY RUN. From a wall's built site it stages,
 *  in a folder of its own, exactly what would leave for the portal's public repository (the page as index.html, its
 *  assets, robots.txt, .nojekyll, a CNAME for an address of its own), and writes a manifest of each file with its
 *  size and sha256, and of what was left out and why. It runs no git, opens no network connection and creates no
 *  repository: pushing the manifest's files is a later step, behind --publish and the operator's word for each portal. A
 *  members portal is refused (GitHub Pages cannot gate). */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { PortalConfigError } from '../../config.ts'
import { MEMBERS_MODULE } from '../../middleware.ts'
import { keptAddress, PUBLICATION, publicationOf, wellKnownPlace, type Publication } from '@org-os/portals/discover'
import { drawsReadGroups, type WallConfig } from '@org-os/portals/shape'
import { wordsOf } from '@org-os/portals/words'

export interface PagesManifest {
  target: 'github-pages'; portal: string; dryRun: true; at: string
  /** Whether the portal file names its public repository; when not, the repository and address are placeholders. */
  named: boolean; repo: string; branch: 'gh-pages'; url: string
  files: { path: string; bytes: number; sha256: string }[]
  leftOut: { path: string; why: string }[]
  total: { files: number; bytes: number }
  /** The record that lets readers find the portal (LD-2026-077), as the group would write it to its own account after
   *  signing in: prepared here to be read, and sent by nothing here. Null while the file names no address. */
  record: { collection: typeof PUBLICATION; /** The account the page is about, when the file names it. */ account?: string; /** The record's address, kept in the portal's file since its first publish; null before it. */ address: string | null; value: Publication; sent: false } | null
  note: string
  /** How many staged files the gate did not read, not being text; none where no gate ran (0.4.1). */
  notRead?: number
  /** Where standard.site looks for the record's address (the domain's root, the page's path appended), whether that file
   *  leaves with these pages, and what it holds: none while the file keeps no publication (p7D, 16 Dec 2026). */
  wellKnown?: { at: string; inPages: boolean; holds: string }
  /** Whether the page is listed in discovery, and why: the case the build it stages held (0.4.3, Q21 x Explore). */
  listed?: string
}
const LIMIT = 1024 ** 3 // a published Pages site may be up to 1 GB (spec §5)
const LEAVE_OUT: Record<string, string> = { _headers: 'GitHub Pages does not read it', 'api/portal.json': 'the page already holds what it says' }

/** The built folder's files: the engine's listing, which refuses a link, naming its path (swarm A1 F5). */
const walk = (dir: string): string[] => listFiles(dir)

// What a page uses under assets/ is the engine's (site.ts), read by the static build and by this stage alike.
export { usedBy } from '@org-os/portals/site'
import { gateSetSync, listFiles, notTextLine, usedBy, WELL_KNOWN } from '@org-os/portals/site'

/** A file's addresses as they work from any folder: an html page is at the root of it, a stylesheet under assets/. Moved here
 *  from the screen build (0.3.2, p7D): what --publish would push is what the screen build proves, a look and a Hub skin alike.
 *  Over a page the engine wrote it changes nothing: the engine names a look's files from the page's folder and ships every
 *  font its sheet names (a byte-equal test holds it); it rewrites the Hub's own skins, the app's html and css. */
export function relativeAddresses(rel: string, text: string, there: (rel: string) => boolean): string {
  // a page opened from a folder is refused what it asks for across origins, its own sheet among it
  if (rel.endsWith('.html')) return text.replace(/(\s(?:href|src)=")\/(?!\/)/g, '$1').replace(/<(?:link|script)\b[^>]*>/g, t => t.replace(/\scrossorigin(?:="[^"]*")?/i, ''))
  const up = '../'.repeat(rel.split('/').length - 1), dir = rel.slice(0, rel.lastIndexOf('/') + 1)
  // a stylesheet names every theme's fonts, and a page carries its own theme's: the rules of the others lead nowhere, and go;
  // a font named from the root (the Hub's app), or beside its sheet (0.3.2, the engine's written sheet)
  return text.replace(/@font-face\s*\{[^}]*\}/g, rule => ([...rule.matchAll(/url\((['"]?)(\/?)([^)'"?#:]+)/g)].some(m => !there(m[2] ? m[3]! : `${dir}${m[3]!}`)) ? '' : rule)).replace(/url\((['"]?)\/(?!\/)/g, `url($1${up}`)
}

export function stageGithubPages(opts: { wall: WallConfig; site: string; out: string; now?: string; /** The case the build it stages held: 'ordinary' where the page is named from its account's ordinary profile (0.4.3). */ named?: 'ordinary'; /** The instance's page check: what would leave passes the gate before any of it is staged (0.4.0). */ check?: (text: string, file: string) => void }): PagesManifest {
  const { wall, site } = opts, out = opts.out
  if (wall.audience !== 'public') throw new PortalConfigError(`${wall.file} is a members portal: GitHub Pages cannot gate, so it is never published there`)
  if (wall.publish && wall.publish.target !== 'github-pages') throw new PortalConfigError(`${wall.file}: ${wordsOf(wall.lang).addressOnly(keptAddress(wall.publish.url))}`)
  if (drawsReadGroups(wall) && !wall.leaveOff) throw new PortalConfigError(`${wall.file} draws groups that did not ask to be on it: it is published only with a leave_off, the page where a group asks not to be shown`)
  if (existsSync(join(dirname(site), MEMBERS_MODULE))) throw new PortalConfigError(`${site} is a members build: GitHub Pages cannot gate, so it is never published there`)
  if (!existsSync(join(site, 'portal.html'))) throw new PortalConfigError(`${site} holds no portal.html: build the wall first`)
  if (existsSync(out) && readdirSync(out).length > 0) throw new PortalConfigError(`${out} is not empty: a dry run stages into a folder of its own`)
  // what was built decides, not only what the file says: a members' build of a public wall is refused too
  const built = join(site, 'api', 'portal.json')
  if (!existsSync(built) || (JSON.parse(readFileSync(built, 'utf8')) as { audience?: string }).audience === 'members') throw new PortalConfigError(`${site} is a members' build, or does not say who it was built for: GitHub Pages cannot gate, so it is never published there`)
  const model = JSON.parse(readFileSync(built, 'utf8')) as { name?: string; leaveOff?: string }
  if (model.name !== wall.name) throw new PortalConfigError(`${site} is the build of another portal, not of ${wall.file}`)
  // the line itself is looked for in the page that would leave: a file that gained it after the build is not enough
  if (drawsReadGroups(wall) && (model.leaveOff !== wall.leaveOff || !readFileSync(join(site, 'portal.html'), 'utf8').includes(`<a href="${wall.leaveOff}">`))) throw new PortalConfigError(`${site} was built without ${wall.file}'s leave_off line: build it again`)
  const named = wall.publish !== undefined
  const repo = wall.publish?.repo ?? '<owner>/<public-repository>'
  // the address in its one kept form (p7D, 16 Dec 2026); a placeholder while the file names none
  const url = wall.publish ? keptAddress(wall.publish.url) : 'https://<owner>.github.io/<public-repository>/'
  // GitHub serves a site with its own domain at that domain's root, and a github.io site at <owner>.github.io or at
  // <owner>.github.io/<repository> (GitHub's documentation, read 16 Dec 2026; p7D's ruling): any other address would put
  // a CNAME for the whole host beside a record that names a path
  if (named) {
    // the host by its name (hostname, never host with a port); an owner's site is one label before github.io (the swarm's
    // read N, F8); the path is read as it stands, an empty segment never collapsed into one
    const u = new URL(url), path = u.pathname.slice(1), owner = /^[a-z0-9-]+\.github\.io$/
    if (u.port !== '') throw new PortalConfigError(`${wall.file}: GitHub Pages serves no port: give the address without :${u.port}`)
    if (u.hostname === 'github.io' || u.hostname.endsWith('.github.io')) { if (!owner.test(u.hostname) || path.split('/').length > 1) throw new PortalConfigError(`${wall.file}: ${url} is no GitHub Pages address: a github.io address is <owner>.github.io itself or <owner>.github.io/<repository>`) }
    else if (path !== '') throw new PortalConfigError(`${wall.file}: a GitHub Pages site on its own domain is served at that domain's root: give https://${u.hostname}, not ${url}`)
  }
  // staged in a fresh folder beside out, gated, and moved into place in one move: a refusal leaves nothing (0.4.0)
  mkdirSync(dirname(out), { recursive: true })
  const fresh = mkdtempSync(join(dirname(out), `.${basename(out)}-`))
  try {
  const pages = join(fresh, 'pages')
  mkdirSync(pages, { recursive: true })
  const leftOut: PagesManifest['leftOut'] = []
  // standard.site looks at the domain's root: the file leaves with the pages only when the page is that root (a project
  // page on github.io, or any address with a path, is not); otherwise it is said where it must be served instead
  const place = wall.publication !== undefined ? wellKnownPlace(url) : undefined
  const elsewhere = place && !place.root ? wordsOf(wall.lang).wellKnownElsewhere(place.at, wall.publication!) : undefined
  const used = usedBy(site)
  for (const rel of walk(site).sort()) {
    if (LEAVE_OUT[rel]) { leftOut.push({ path: rel, why: LEAVE_OUT[rel]! }); continue }
    if (rel === WELL_KNOWN && !place?.root) { leftOut.push({ path: rel, why: elsewhere ?? 'the portal file keeps no publication: nothing for it to hold' }); continue }
    if (rel.startsWith('assets/') && !used.has(rel)) { leftOut.push({ path: rel, why: 'the page does not use it' }); continue }
    const to = rel === 'portal.html' ? 'index.html' : rel
    mkdirSync(join(pages, to, '..'), { recursive: true })
    // its bytes, written as a file: never a link copied (swarm A1 F5)
    writeFileSync(join(pages, to), readFileSync(join(site, rel)))
    // the page is index.html there, and a board's own page and a subject's lead back to it (swarm V 2)
    if (/^board-\d+(?:-\d+)?\.html$/.test(rel)) writeFileSync(join(pages, to), readFileSync(join(site, rel), 'utf8').replace(/href="portal\.html#/g, 'href="index.html#'))
  }
  // every address works from any folder: a page at a domain's root and below one alike (0.3.2)
  const staged = walk(pages)
  for (const rel of staged) if (/\.(html|css)$/.test(rel)) writeFileSync(join(pages, rel), relativeAddresses(rel, readFileSync(join(pages, rel), 'utf8'), f => staged.includes(f)))
  writeFileSync(join(pages, '.nojekyll'), '') // serve the files as they are, underscores and all
  if (named) { const host = new URL(url).hostname; if (!host.endsWith('.github.io')) writeFileSync(join(pages, 'CNAME'), `${host}\n`) }
  const files = walk(pages).sort().map(rel => { const body = readFileSync(join(pages, rel)); return { path: rel, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') } })
  const bytes = files.reduce((n, f) => n + f.bytes, 0)
  if (bytes > LIMIT) throw new PortalConfigError(`${wall.file}: ${bytes} bytes would leave; a GitHub Pages site holds at most 1 GB`)
  const value = publicationOf(wall, opts.named)
  const listed = value ? wordsOf(wall.lang).listing(opts.named === 'ordinary', value.preferences.showInDiscover) : undefined
  const manifest: PagesManifest = {
    target: 'github-pages', portal: wall.name, dryRun: true, at: opts.now ?? new Date().toISOString(), named, repo, branch: 'gh-pages', url,
    files, leftOut, total: { files: files.length, bytes },
    ...(place ? { wellKnown: { at: place.at, inPages: files.some(f => f.path === WELL_KNOWN), holds: wall.publication! } } : {}),
    ...(listed !== undefined ? { listed } : {}),
    record: value && { collection: PUBLICATION, ...(wall.about?.startsWith('did:') ? { account: wall.about } : {}), address: wall.publication ?? null, value, sent: false },
    note: named
      ? 'A dry run: nothing was pushed, no repository was created, no network was used. Publishing these files is a later step, behind --publish and the operator\'s word.'
      : `A dry run: ${wall.file} names no public repository yet (the operator's call, spec §9 slice 3), so the repository and address are placeholders. Nothing was pushed, no repository was created, no network was used.`,
  }
  // the gate's count of what it did not read, not being text, goes with what it says (0.4.1, item 4)
  if (opts.check) { const check = opts.check; manifest.notRead = gateSetSync(new Map(walk(pages).map(rel => [rel, new Uint8Array(readFileSync(join(pages, rel)))] as const)), { check: (t, f) => check(t, `pages/${f}`), sha256: b => createHash('sha256').update(b).digest('hex') }).notText }
  writeFileSync(join(fresh, 'manifest.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(join(fresh, 'manifest.md'), [
    `# What would leave: ${wall.name} → ${repo} (gh-pages)`, '', manifest.note, '', `Address: ${url}`, '',
    '| File | Bytes | sha256 |', '|---|---:|---|', ...files.map(f => `| \`${f.path}\` | ${f.bytes} | \`${f.sha256.slice(0, 16)}…\` |`), '',
    `${files.length} files, ${bytes} bytes.`, '', ...(notTextLine(manifest.notRead ?? 0) ? [`${notTextLine(manifest.notRead ?? 0)}.`, ''] : []), 'Left out:', ...leftOut.map(l => `- \`${l.path}\`: ${l.why}`), '',
    '## The record readers would find it by', '',
    ...(manifest.wellKnown ? [manifest.wellKnown.inPages ? `The record's address leaves with the pages at ${manifest.wellKnown.at}.` : elsewhere!, ''] : []),
    ...(manifest.record ? [`Not sent. The group writes it to ${manifest.record.account ? `its own account, ${manifest.record.account}` : 'its own account'}, after it signs in, as \`${PUBLICATION}\`:`, '', manifest.record.address ? `Key: kept, ${manifest.record.address} (the same record is updated)` : 'Key: minted at first publish, and then kept in the portal\'s file', '', '```json', JSON.stringify(value, null, 2), '```', '', `${manifest.listed}.`, '']
      : [`None yet: ${wall.file} names no address to publish at.`, '']),
  ].join('\n'))
  if (existsSync(out)) rmdirSync(out)
  renameSync(fresh, out)
  return manifest
  } catch (e) { rmSync(fresh, { recursive: true, force: true }); throw e }
}
