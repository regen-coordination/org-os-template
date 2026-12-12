import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { newPortal } from '../../server/portal/v2/new.ts'
import { drawsReadGroups, parseWallConfig } from '../../server/portal/v2/shape.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

/** A group's own library on its own portal: what it published (public/api) of what is its own (data/kb), read from this
 *  instance and from nowhere else. Every name is invented. */
const M = 'PRIVATE-MARKER', NOW = '2026-11-20T00:00:00.000Z'
const n = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false, last_reviewed: NOW, provenance: { surfaced_by: M }, evidence: M, claim: M, ...o })
const MARKS = ['claim_for', 'claim_status', 'claim_node_did', 'claim_checked_on', 'publisher', 'superseded_by']
/** A note as its library publishes it: kms takes the marks of a claim out of the public copy (public-fields.mjs). */
const open = (x: object) => Object.fromEntries(Object.entries(x).filter(([k]) => !MARKS.includes(k)))
const NOTES = [n('1'), n('2', { public_use: 'source-linked-unreviewed', maturity: 'raw', ai_assisted: true, last_reviewed: undefined }), n('3', { ai_assisted: true }), n('4', { title: `${M} held`, maturity: 'held' }), n('5', { title: `${M} no word of the gate`, public_use: 'ok' }), ...['claim_for', 'claim_status', 'claim_node_did', 'claim_checked_on', 'publisher', 'superseded_by'].map((k, i) => n(`6${i}`, { title: `${M} on another group's behalf`, [k]: i % 2 ? null : 'x' })), n('8', { title: 'A talk with Zed Quillon' }), n('9', { title: undefined })]
function repo(o: { own?: object[]; published?: object[]; people?: boolean; type?: string } = {}) {
  const r = mkdtempSync(join(tmpdir(), 'portal-own-')), t = o.type ?? 'claim-evidence'
  for (const d of ['data/kb', 'public/api', 'portals', 'private']) mkdirSync(join(r, d), { recursive: true })
  // the shapes kms writes: data/kb is `entries:` by short name, public/api is `items:` with the claim marks taken out
  writeFileSync(join(r, 'data', 'kb', `${t}.yaml`), JSON.stringify({ schema_version: '1.0', entries: Object.fromEntries((o.own ?? NOTES).map((x, i) => [`note-${i}`, x])) })) // YAML reads JSON
  writeFileSync(join(r, 'public', 'api', `${t}.json`), JSON.stringify({ '@context': 'x', type: t, count: 0, items: o.published ?? [...NOTES, n('7', { title: `${M} published here, kept elsewhere` })].map(open) }))
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "https://lib.example" }\n')
  if (o.people !== false) writeFileSync(join(r, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
  return r
}
const FILE = (src = '{ own: true }') => `portal: 2\nstarter: library\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: collections\n    source: { library: ${src} }\n`
const build = (r: string, t = FILE()) => buildWall(r, parseWallConfig(t, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch })
const items = async (r: string) => (await build(r)).boards.flatMap(b => b.items)

describe('a group\'s own library', () => {
  it('is what it published of what is its own, each marked by what its public_use says', async () => {
    const i = await items(repo())
    expect(i.map(x => [x.title, x.meta, x.date]).sort()).toEqual([['Note 1', undefined, '2026-11-20'], ['Note 2', 'unreviewed', undefined], ['Note 3', 'its record says reviewed and drafted with AI', undefined]])
    expect(i.find(x => x.title === 'Note 1')!.dated).toBe('reviewed')
    for (const t of ['Note 2', 'Note 3']) expect([i.find(x => x.title === t)!.dated, i.find(x => x.title === t)!.date], t).toEqual([undefined, undefined])
    expect(i.map(x => whyOf(x))).toEqual(['this group’s own library', 'this group’s own library', 'this group’s own library'])
    expect(JSON.stringify(i)).not.toContain(M)
  })
  it('an author a published file names is on no page: the files may carry one (a group\'s articles, as-written), the portal never', async () => {
    const r = repo({ own: [n('1', { type: 'resource' })], published: [n('1', { type: 'resource', authors: [M] })], type: 'resource' })
    expect(JSON.stringify(await build(r))).toContain('Note 1'); expect(JSON.stringify(await build(r))).not.toContain(M)
  })
  it('a note published on another group\'s behalf is told by the home record: the public copy has had the marks taken out', async () => {
    for (const m of MARKS) expect((await items(repo({ own: [n('1', { [m]: 'x' })], published: [n('1')] }))).length, m).toBe(0)
    expect(await items(repo({ own: [n('1')], published: [n('1')] }))).toHaveLength(1)
  })
  it('both files must let it be drawn: what is held at home, or kept back since it was published, is not', async () => {
    for (const home of [{ maturity: 'held' }, { public_use: 'not-public-yet' }, { public_use: undefined }]) expect((await items(repo({ own: [n('1', home)], published: [n('1')] }))).length, JSON.stringify(home)).toBe(0)
  })
  it('it says unreviewed where either file does', async () => {
    const i = await items(repo({ own: [n('1', { public_use: 'source-linked-unreviewed' })], published: [n('1')] })); expect([i[0]!.meta, i[0]!.date]).toEqual(['unreviewed', undefined])
  })
  it('a list is read as the map is', async () => {
    const r = repo(); writeFileSync(join(r, 'data', 'kb', 'claim-evidence.yaml'), JSON.stringify({ entries: [n('1')] })); expect((await items(r)).map(x => x.title)).toEqual(['Note 1'])
  })
  it('a board with nothing to show is left out of the page, and the build says which', async () => {
    const r = repo({ own: [] }), appDist = mkdtempSync(join(tmpdir(), 'portal-own-d-')); writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    writeFileSync(join(r, 'portals', 'x.yaml'), FILE() + '  - kind: links\n    source: { list: [{ title: One }] }\n')
    const b = await buildPortalSite({ repo: r, name: 'x', audience: 'public', preview: false, appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-own-o-')), 'o'), fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch })
    expect(b.warnings.join('\n')).toMatch(/Collections.*nothing to show/); expect(b.warnings.join('\n')).not.toMatch(/Links/)
  })
  it('links to its own address, and to nothing when that is not a page', async () => {
    expect((await items(repo())).find(x => x.title === 'Note 1')!.href).toBe('https://lib.example/api/claim-evidence/1.json')
    const r = repo(); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "http://127.0.0.1:4799" }\n')
    expect((await items(r)).every(x => x.href === undefined)).toBe(true)
  })
  it('a note it only publishes, or only keeps, is not drawn', async () => {
    expect((await build(repo({ own: [] }))).boards).toEqual([]); expect((await build(repo({ published: [] }))).boards).toEqual([])
  })
  it('only the six kinds about knowledge', async () => { for (const t of ['contribution-record', 'source-system', 'person', 'relationship-record']) expect((await build(repo({ type: t }))).boards, t).toEqual([]) })
  it('a folder or file that is a link to somewhere else is refused, and nothing of a bad one is repeated', async () => {
    const other = repo(), r = mkdtempSync(join(tmpdir(), 'portal-own-l-')); mkdirSync(join(r, 'data')); symlinkSync(join(other, 'data', 'kb'), join(r, 'data', 'kb')); symlinkSync(join(other, 'public'), join(r, 'public'))
    await expect(build(r)).rejects.toThrow('link')
    for (const bad of [`[{ title: ${M}`, `${M}: {`, JSON.stringify({ items: M })]) { const b = repo(); writeFileSync(join(b, 'public', 'api', 'claim-evidence.json'), bad); const said = await build(b).then(m => JSON.stringify(m), e => String(e.message)); expect(said.includes(M), bad).toBe(false) }
  })
  it('its titles are checked like any other, and without a people file it is refused', async () => {
    expect(JSON.stringify(await items(repo()))).not.toContain('Quillon')
    await expect(build(repo({ people: false }))).rejects.toThrow('people file')
  })
  it('needs no line to be left off: it draws nobody but the group; a library it reads still does', () => {
    expect(drawsReadGroups(parseWallConfig(FILE(), 'x'))).toBe(false)
    expect(drawsReadGroups(parseWallConfig(FILE('{ name: seeds }'), 'x'))).toBe(true)
  })
  it('the file says own or a name, never both, and nothing else makes a library own', () => {
    expect(parseWallConfig(FILE(), 'x').boards[0]!.source).toEqual({ library: { own: true, limit: 10 } })
    for (const s of ['{ own: true, name: seeds }', '{ own: false }', '{ own: seeds }', '{ name: seeds, own: false }', '{}']) expect(() => parseWallConfig(FILE(s), 'x'), s).toThrow(/source\.library/)
  })
})

describe('the Library starter', () => {
  it('writes a whole file: its notes, who keeps it, how to read them elsewhere, what it runs on, and its members lock (wall6)', () => {
    const r = mkdtempSync(join(tmpdir(), 'portal-own-n-')), t = readFileSync(join(r, newPortal(r, 'seed-library', 'library')), 'utf8'), w = parseWallConfig(t, 'seed-library')
    expect(w.starter).toBe('library'); expect(w.boards.map(b => b.kind)).toEqual(['collections', 'cards', 'links', 'runs', 'list']); expect(w.boards[0]!.source).toEqual({ library: { own: true, limit: 50 } })
    expect(drawsReadGroups(w)).toBe(false)
  })
})

describe('a date says what it is', () => {
  it('a note\'s date is when it was reviewed, or when it was first read', async () => {
    const { admit } = await import('../../server/portal/v2/membrane.ts')
    const d = (dateKind: unknown) => (admit('published as plain files', { publicUse: 'reviewed-for-explanation', maturity: 'reviewed', review: 'reviewed', short: { title: 'T', link: 'https://l.example/1', group: 'L', date: NOW, dateKind } }) as { dated?: string }).dated
    expect(d('reviewed')).toBe('reviewed'); expect(d('firstSeen')).toBe('first read'); expect(d('created')).toBe('posted')
    for (const k of [undefined, 'x', M, 7, '__proto__']) expect(d(k), String(k)).toBeUndefined()
  })
  it('a note marked unreviewed, or whose review is unclear, never says reviewed beside it', async () => {
    const { admit } = await import('../../server/portal/v2/membrane.ts')
    const d = (o: object) => admit('published as plain files', { short: { title: 'T', link: 'https://l.example/1', group: 'L', date: NOW, dateKind: 'reviewed' }, ...o }) as { dated?: string; meta?: string; date?: string }
    for (const o of [{ publicUse: 'source-linked-unreviewed' }, { publicUse: 'ok-with-caveat', review: 'unclear' }]) { expect(d(o).meta, JSON.stringify(o)).toMatch(/unreviewed|unclear|AI/i); expect(d(o).dated, JSON.stringify(o)).toBeUndefined(); expect(d(o).date).toBe('2026-11-20') }
    expect(d({ publicUse: 'reviewed-for-explanation', review: 'reviewed', maturity: 'reviewed' }).dated).toBe('reviewed')
  })
  // The operator, 29 Nov 2026: only the answer Reviewed makes a note say reviewed. A maturity a review gives is what kms, the Hub and the
  // network's reading go by; a day in last_reviewed is not (an earlier answer may have written it).
  it('read through the network: only a note whose maturity a review gives, and which the reading calls reviewed, says reviewed', async () => {
    const { admit } = await import('../../server/portal/v2/membrane.ts')
    const d = (o: object) => (admit('published as plain files', { publicUse: 'ok-with-caveat', short: { title: 'T', link: 'https://l.example/1', group: 'L', date: NOW, dateKind: 'reviewed' }, ...o }) as { dated?: string }).dated
    for (const maturity of ['reviewed', 'field-informed', 'pattern-generating']) expect(d({ maturity, review: 'reviewed' }), maturity).toBe('reviewed')
    const first = (o: object) => (admit('published as plain files', { short: { title: 'T', link: 'https://l.example/1', group: 'L', date: NOW, dateKind: 'firstSeen' }, ...o }) as { dated?: string }).dated
    for (const o of [{ publicUse: 'source-linked-unreviewed', maturity: 'raw', review: 'unreviewed' }, { publicUse: 'ok-with-caveat', maturity: 'draft', review: 'unreviewed' }]) expect(first(o), JSON.stringify(o)).toBe('first read')
    for (const o of [{}, { review: 'reviewed' }, { maturity: 'reviewed' }, ...['draft', 'raw', 'source-linked', 'structured', '', 'Reviewed', undefined, null, ['reviewed']].map(maturity => ({ maturity, review: 'reviewed' })), ...['unreviewed', 'unclear', 'x', undefined].map(review => ({ maturity: 'reviewed', review }))]) expect(d(o), JSON.stringify(o)).toBeUndefined()
  })
  it('a group\'s own: a draft with a public use and an earlier day of review does not say reviewed, nor show the day', async () => {
    for (const maturity of ['draft', 'raw', 'source-linked', undefined, 'Reviewed']) for (const where of ['home', 'public', 'both']) {
      const [i] = await items(repo({ own: [n('1', where === 'public' ? {} : { maturity })], published: [n('1', where === 'home' ? {} : { maturity })] }))
      expect([i!.dated, i!.date], `${maturity} ${where}`).toEqual([undefined, undefined])
    }
    for (const maturity of ['reviewed', 'field-informed', 'pattern-generating']) expect((await items(repo({ own: [n('1', { maturity })], published: [n('1', { maturity })] })))[0]!.dated, maturity).toBe('reviewed')
  })
})
