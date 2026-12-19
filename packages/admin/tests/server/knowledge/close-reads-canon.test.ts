/** LIB4 (2) / lead E, the Hub's half (p7D, 'LIB4, RULED'): Close and publish runs kms in a copy of the plane, in the Hub's
 *  own state folder, where planes.canon_dir (relative) reaches no canon. The Hub names the canon's real path for that one
 *  run, so what the publication screen SHOWS and what Close and publish WRITES are the same selection: here a people list,
 *  named after the export, keeps one entry back in both. Real clone, temporary folders, no network; invented names only. */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { parseDocument, stringify } from 'yaml'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { REAL_REPO } from '../../fixtures.ts'
import { scaffold } from '../../../launcher/scaffold.ts'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { bringNeeds } from '../../../server/knowledge/needs.ts'

const ME = 'ana@alder.example', SITE = 'https://library.alder.example'
let root: string, dir: string, canon: string
const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { stdio: 'pipe' }).toString().trim()
const lineage = 'repos/ReFi-Barcelona/notes/x.md'
const ok = { title: 'A field guide', summary: 'How soil is read.', maturity: 'reviewed', last_reviewed: '2026-11-01', public_use: 'ok-with-caveat', caveat: 'Read with care.', source_lineage: lineage }
const named = { ...ok, title: 'A walk', summary: 'With Marisol Quintero, on the coast.' }
const people = (list: { title: string }[]) => writeFileSync(join(canon, 'people.yaml'), stringify({ people: list }))

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'close-canon-'))); dir = join(root, 'alder')
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Ana\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1'); vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state'))
  const made = await scaffold({ name: 'Alder Commons', type: 'LocalNode', description: 'Seed keepers.', language: 'en', license: 'MIT', operatorName: 'Ana Costa', email: ME, library: 'plain', address: SITE, folder: dir } as never, dir, { git: true, author: true }, REAL_REPO)
  expect(made.code, made.log).toBe(0)
  expect((await bringNeeds(dir)).missing).toEqual([])
  const members = join(dir, 'data/members.yaml'); writeFileSync(members, `${readFileSync(members, 'utf8').trimEnd()}\n    handles: { git: ["${ME}"] }\n`)
  // The canon beside, which names this library as its public plane; the plane is its export.
  const instance = String(parseDocument(readFileSync(join(dir, 'kms.yaml'), 'utf8')).get('instance'))
  // A canon as the library's own tests make one (test/planes/helpers.mjs makeCanon): a source card for the lineage, its notes.
  canon = realpathSync(mkdtempSync(join(tmpdir(), 'close-canon-src-')))
  mkdirSync(join(canon, 'data', 'kb'), { recursive: true })
  writeFileSync(join(canon, 'kms.yaml'), stringify({ instance: 'alder-canon', adapter: 'repo-data', target: '.', planes: { public: { instance, dir } }, portal: { people: 'people.yaml' } }))
  writeFileSync(join(canon, 'data', 'kb', 'source-system.yaml'), stringify({ entries: { 'refi-bcn-old-kb': { title: 'ReFi BCN Old KB', type: 'repo', steward: 's', return_path: 'r', url: 'https://github.com/refibcn/ReFi-Barcelona', origin_prefixes: ['repos/ReFi-Barcelona/'], public_use: 'ok-with-caveat' } } }))
  writeFileSync(join(canon, 'data', 'kb', 'resource.yaml'), stringify({ entries: { guide: ok, walk: named } }))
  { const k = parseDocument(readFileSync(join(dir, 'kms.yaml'), 'utf8')); k.setIn(['planes'], { role: 'public', canon_dir: relative(dir, canon) }); writeFileSync(join(dir, 'kms.yaml'), k.toString()) }
  people([{ title: 'Somebody Else' }])
  // The plane holds what the export writes and nothing else: the scaffold's own library files go first.
  for (const f of readdirSync(join(dir, 'data', 'kb')).filter(f => f.endsWith('.yaml'))) rmSync(join(dir, 'data', 'kb', f))
  try { execFileSync(process.execPath, [join(REAL_REPO, 'packages/org-os-kms/src/cli.mjs'), 'export', '--dir', canon], { cwd: canon, stdio: 'pipe' }) }
  catch (e: any) { throw new Error(`export stopped: ${String(e.stdout ?? '').slice(0, 1500)} ${String(e.stderr ?? '').slice(0, 500)}`) } // eslint-disable-line @typescript-eslint/no-explicit-any
  // Named after the export: the plane holds the entry, and the canon's list now keeps it back.
  people([{ title: 'Marisol Quintero' }])
  git('add', '-A', 'data', 'kms.yaml'); git('commit', '-qm', 'the plane, exported')
}, 120_000)
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }); if (canon) rmSync(canon, { recursive: true, force: true }) })

const app = () => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => '2026-11-29T12:00:00Z' } as never))
const P = '/api/knowledge/publication'

it('what the screen shows and what Close and publish writes are the same selection, the listed entry kept back in both', async () => {
  const view = await (await app().request(P)).json() as any // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(view.refused, JSON.stringify(view.refused)).toBeNull()
  const shown = (view.goes as { title: string }[]).map(g => g.title).sort()
  expect(shown).toEqual(['A field guide'])
  const r = await app().request(P, { method: 'POST', body: JSON.stringify({ seen: view.seen }), headers: { 'content-type': 'application/json' } })
  expect(r.status, await r.clone().text()).toBe(200)
  const written = (JSON.parse(readFileSync(join(dir, 'public/api/resource.json'), 'utf8')).items as { title: string }[]).map(i => i.title).sort()
  expect(written).toEqual(shown)
  expect(readFileSync(join(dir, 'public/api/resource.json'), 'utf8')).not.toMatch(/Marisol|Quintero|A walk/)
})

// (I) (p7D, 'THE GATE'S FAILURE' and '(E) accepted'): the screen asks the re-gate as Close and publish does, so it never offers
// what closing will refuse. A plane holding an entry its canon would not publish: refused on the screen, in kms's sentence,
// and Close and publish refuses it before any copy is made.
it('a plane holding what its canon would not publish is refused on the screen, before Close and publish', async () => {
  const f = join(dir, 'data', 'kb', 'resource.yaml')
  const doc = parseDocument(readFileSync(f, 'utf8'))
  doc.setIn(['entries', 'stray'], { title: 'A stray note', summary: 'Not from the canon.' })
  writeFileSync(f, doc.toString()); git('commit', '-qam', 'a stray entry')
  const view = await (await app().request(P)).json() as any // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(view.refused).toMatch(/holds something its canon would not publish today/)
  const r = await app().request(P, { method: 'POST', body: JSON.stringify({ seen: view.seen }), headers: { 'content-type': 'application/json' } })
  expect(r.status).toBe(409)
  expect(await r.text()).toMatch(/holds something its canon would not publish today/)
  expect(existsSync(join(dir, 'public'))).toBe(false)
})
