/** The `github-pages` target (spec 2026-11-27 §5), its first part: a DRY RUN. From a wall's built site it stages,
 *  in a folder of its own, exactly what would leave for the portal's public repository (the page as index.html, its
 *  assets, robots.txt, .nojekyll, a CNAME for an address of its own), and writes a manifest of each file with its
 *  size and sha256, and of what was left out and why. It runs no git, opens no network connection and creates no
 *  repository: pushing the manifest's files is a later step, behind --publish and the operator's word for each portal. A
 *  members portal is refused (GitHub Pages cannot gate). */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PortalConfigError } from '../../config.ts'
import { MEMBERS_MODULE } from '../../middleware.ts'
import { PUBLICATION, publicationOf, type Publication } from '@org-os/portals/discover'
import { drawsReadGroups, type WallConfig } from '@org-os/portals/shape'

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
}
const LIMIT = 1024 ** 3 // a published Pages site may be up to 1 GB (spec §5)
const LEAVE_OUT: Record<string, string> = { _headers: 'GitHub Pages does not read it', 'api/portal.json': 'the page already holds what it says' }

function walk(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const next = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? walk(dir, next) : [next]
  })
}

/** The site's files the page uses: what its HTML links or loads under /assets, and what those stylesheets point to
 *  (fonts, images), followed until nothing new is found. A wall loads no script but
 *  its globe's, when it has one, so the app's bundle stays behind. */
export function usedBy(site: string): Set<string> {
  const used = new Set<string>()
  const todo = [readFileSync(join(site, 'portal.html'), 'utf8')]
  const asset = (ref: string) => { const m = /^\/?(assets\/[^?#"')\s]+)/.exec(ref.trim()); return m ? m[1]! : null }
  while (todo.length) {
    const text = todo.pop()!
    const refs = [...text.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g), ...text.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="stylesheet"/g), ...text.matchAll(/<img\b[^>]*src="([^"]+)"/g), ...text.matchAll(/<script\b[^>]*src="([^"]+)"/g), ...text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(m => m[1]!)
    for (const ref of refs) {
      const rel = asset(ref)
      if (!rel || used.has(rel) || !existsSync(join(site, rel))) continue
      used.add(rel)
      if (rel.endsWith('.css')) todo.push(readFileSync(join(site, rel), 'utf8'))
    }
  }
  return used
}

export function stageGithubPages(opts: { wall: WallConfig; site: string; out: string; now?: string }): PagesManifest {
  const { wall, site, out } = opts
  if (wall.audience !== 'public') throw new PortalConfigError(`${wall.file} is a members portal: GitHub Pages cannot gate, so it is never published there`)
  if (wall.publish && wall.publish.target !== 'github-pages') throw new PortalConfigError(`${wall.file} publishes to ${wall.publish.target}, not github-pages`)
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
  const url = wall.publish?.url ?? 'https://<owner>.github.io/<public-repository>/'
  const pages = join(out, 'pages')
  mkdirSync(pages, { recursive: true })
  const leftOut: PagesManifest['leftOut'] = []
  const used = usedBy(site)
  for (const rel of walk(site).sort()) {
    if (LEAVE_OUT[rel]) { leftOut.push({ path: rel, why: LEAVE_OUT[rel]! }); continue }
    if (rel.startsWith('assets/') && !used.has(rel)) { leftOut.push({ path: rel, why: 'the page does not use it' }); continue }
    const to = rel === 'portal.html' ? 'index.html' : rel
    mkdirSync(join(pages, to, '..'), { recursive: true })
    cpSync(join(site, rel), join(pages, to))
    // the page is index.html there, and a board's own page leads back to it
    if (/^board-\d+\.html$/.test(rel)) writeFileSync(join(pages, to), readFileSync(join(site, rel), 'utf8').replace(/href="portal\.html#/g, 'href="index.html#'))
  }
  writeFileSync(join(pages, '.nojekyll'), '') // serve the files as they are, underscores and all
  if (named) { const host = new URL(url).host; if (!host.endsWith('.github.io')) writeFileSync(join(pages, 'CNAME'), `${host}\n`) }
  const files = walk(pages).sort().map(rel => { const body = readFileSync(join(pages, rel)); return { path: rel, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') } })
  const bytes = files.reduce((n, f) => n + f.bytes, 0)
  if (bytes > LIMIT) throw new PortalConfigError(`${wall.file}: ${bytes} bytes would leave; a GitHub Pages site holds at most 1 GB`)
  const value = publicationOf(wall)
  const manifest: PagesManifest = {
    target: 'github-pages', portal: wall.name, dryRun: true, at: opts.now ?? new Date().toISOString(), named, repo, branch: 'gh-pages', url,
    files, leftOut, total: { files: files.length, bytes },
    record: value && { collection: PUBLICATION, ...(wall.about?.startsWith('did:') ? { account: wall.about } : {}), address: wall.publication ?? null, value, sent: false },
    note: named
      ? 'A dry run: nothing was pushed, no repository was created, no network was used. Publishing these files is a later step, behind --publish and the operator\'s word.'
      : `A dry run: ${wall.file} names no public repository yet (the operator's call, spec §9 slice 3), so the repository and address are placeholders. Nothing was pushed, no repository was created, no network was used.`,
  }
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(join(out, 'manifest.md'), [
    `# What would leave: ${wall.name} → ${repo} (gh-pages)`, '', manifest.note, '', `Address: ${url}`, '',
    '| File | Bytes | sha256 |', '|---|---:|---|', ...files.map(f => `| \`${f.path}\` | ${f.bytes} | \`${f.sha256.slice(0, 16)}…\` |`), '',
    `${files.length} files, ${bytes} bytes.`, '', 'Left out:', ...leftOut.map(l => `- \`${l.path}\`: ${l.why}`), '',
    '## The record readers would find it by', '',
    ...(manifest.record ? [`Not sent. The group writes it to ${manifest.record.account ? `its own account, ${manifest.record.account}` : 'its own account'}, after it signs in, as \`${PUBLICATION}\`:`, '', manifest.record.address ? `Key: kept, ${manifest.record.address} (the same record is updated)` : 'Key: minted at first publish, and then kept in the portal\'s file', '', '```json', JSON.stringify(value, null, 2), '```', '']
      : [`None yet: ${wall.file} names no address to publish at.`, '']),
  ].join('\n'))
  return manifest
}
