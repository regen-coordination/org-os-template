import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { SAID } from '../../server/portal/v2/screen.ts'
import { starterText } from '@org-os/portals/new'
import { parseWallConfig } from '@org-os/portals/shape'
import { wallText } from '@org-os/portals/write'
import { blobId } from '../../server/workspace/files.ts'
import { mkdtempSync } from './made.ts'

// The screen's routes (spec 2026-11-29 §2, §3): a draft is turned into the portal's file by the server and read back by the
// engine before anything is answered; the preview is of the draft; nothing here writes to the instance or reaches anywhere.
// The write itself is the change tray's, from the browser, with the text these routes give.
const M = 'PRIVATE-MARKER'
function hub(files: Record<string, string> = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-sc-')), appDist = mkdtempSync(join(tmpdir(), 'portal-sd-')); mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'private', 'portal'), { recursive: true })
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(repo, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
  writeFileSync(join(repo, 'private', 'portal', 'decisions.yaml'), `- { title: "${M} decision" }\n`)
  for (const [n, t] of Object.entries(files)) writeFileSync(join(repo, 'portals', `${n}.yaml`), t)
  const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400))
  mountWalls(app, { repo, appDist, fetch: (() => { throw new Error('nothing is fetched here') }) as unknown as typeof fetch })
  const call = async (method: string, path: string, body?: unknown) => { const r = await app.request(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }) }); const text = await r.text(); let json: any; try { json = JSON.parse(text) } catch { json = undefined } return { status: r.status, text, json } } // eslint-disable-line @typescript-eslint/no-explicit-any
  const raw = (path: string, body: unknown, type = 'application/json') => app.request(path, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
  const tree = () => { const out: Record<string, string> = {}; const walk = (d: string) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else out[p.slice(repo.length)] = readFileSync(p, 'utf8') } }; walk(repo); return JSON.stringify(out) }
  return { repo, call, raw, tree }
}
const FILE = 'portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: "One two." }\nboards:\n  - kind: links\n    lead: L\n    source: { list: [{ title: One }] }\n'
const open = async (h: ReturnType<typeof hub>, name = 'x') => (await h.call('GET', `/api/walls/${name}/draft`)).json

describe('opening a portal in the screen', () => {
  it('gives what the file says, the choices there are for it, and the id of the file as it was read (so that a save is of that one)', async () => {
    const h = hub({ x: FILE }), d = await open(h)
    expect(d.wall).toEqual(JSON.parse(JSON.stringify(parseWallConfig(FILE, 'x')))); expect(d.base).toBe(blobId(FILE))
    expect(d.choices.themes).toContain('meadow'); expect(d.choices.variants.record).toEqual(['stream', 'ledger']); expect(d.choices.kinds).toContain('joining')
  })
  it('says before the first save that the file\'s comments are not kept, only when it has any', async () => {
    expect((await open(hub({ x: FILE }))).comments).toBe(false); expect((await open(hub({ x: `# mine\n${FILE}` }))).comments).toBe(true)
    expect((await open(hub({ x: FILE.replace('title: T', 'title: "a # b"') }))).comments).toBe(false)
    expect((await open(hub({ x: wallText(parseWallConfig(FILE, 'x')) }))).comments, 'the line this screen writes itself is not a person’s').toBe(false)
    expect((await open(hub({ x: FILE.replace('lead: L', 'lead: |-\n      # not a comment') }))).comments).toBe(false)
  })
  it('a file that does not read opens nothing, and says why in the engine\'s words', async () => { const r = await hub({ x: `${FILE}people: [a]\n` }).call('GET', '/api/walls/x/draft'); expect(r.status).toBe(400); expect(r.json.error).toContain('unknown key "people"') })
  it('a new one is its starter\'s, with nothing to be based on', async () => {
    const h = hub(), r = await h.call('GET', '/api/walls/new/draft?name=seed-library&starter=library'); expect(r.status).toBe(200)
    expect(r.json.wall).toEqual(JSON.parse(JSON.stringify(parseWallConfig(starterText(h.repo, 'seed-library', 'library').text, 'seed-library')))); expect(r.json.base).toBeNull()
  })
  it.each(['../x', 'x/../../y', 'X', '', 'a b', '%2e%2e', 'x.yaml', 'con\u0000'])('the name %j is no portal\'s', async n => { const h = hub({ x: FILE }); const d = await open(h); expect(d?.wall).toBeTruthy(); expect((await h.call('GET', `/api/walls/${encodeURIComponent(n)}/draft`)).status).toBeGreaterThanOrEqual(400); expect((await h.call('POST', `/api/walls/${encodeURIComponent(n)}/check`, { wall: d.wall })).status).toBeGreaterThanOrEqual(400) })
})

describe('checking a draft', () => {
  const check = async (edit: (w: any) => unknown, h = hub({ x: FILE })) => { const { wall } = await open(h); const e = edit(wall), w = e === undefined ? wall : e; return h.call('POST', '/api/walls/x/check', { wall: w }) } // eslint-disable-line @typescript-eslint/no-explicit-any
  it('gives the file it would be, where it goes, and that the engine reads it as it was meant', async () => {
    const r = await check(w => { w.theme = 'meadow'; w.boards[0].heading = 'Ways: in #1' }); expect(r.status).toBe(200); expect(r.json.path).toBe('portals/x.yaml')
    expect(parseWallConfig(r.json.text, 'x')).toMatchObject({ theme: 'meadow', boards: [{ heading: 'Ways: in #1', lead: 'L' }] })
  })
  it('a theme that lacks a board\'s variant is refused in words, and the screen can ask for it without', async () => {
    const h = hub({ x: FILE.replace('theme: atlas', 'theme: plain').replace('kind: links', 'kind: joining').replace('    lead: L\n', '    lead: L\n    variant: rows\n') }) // being in it has one drawing in the six themes since 8 Dec 2026, so the file starts in plain, r = await h.call('POST', '/api/walls/x/check', { wall: { ...(await open(h)).wall, theme: 'linen' }, fit: true }); expect(r.status).toBe(200)
  })
  it.each([['a person', (w: any) => { w.person = 'x' }], ['an email', (w: any) => { w.copy.email = 'a@example.org' }], ['people on a board', (w: any) => { w.boards[0].people = ['x'] }], ['a handle on an item', (w: any) => { w.boards[0].source.list[0].handle = 'x' }], ['two sources', (w: any) => { w.boards[0].source.calendar = 'https://example.org/c' }], ['a source the kind has not', (w: any) => { w.boards[0].source = { certified: { show: 'groups', limit: 1 } } }], ['a script address', (w: any) => { w.boards[0].source.list[0].href = 'javascript:alert(1)' }], ['a file outside', (w: any) => { w.boards[0].source.list[0].image = '../../etc/x.png' }], ['another name', (w: any) => { w.name = 'y' }], ['another file', (w: any) => { w.file = '/etc/passwd' }], ['another shape', (w: any) => { w.shape = 1 }], ['a members\' list of people', (w: any) => { w.boards.push({ kind: 'members', layer: 'member', source: { members: 'people' } }) }], ['__proto__', () => JSON.parse('{"__proto__":{"x":1},"shape":2}')], ['nothing', () => null], ['a list', () => []], ['text', () => 'x']])('%s is refused, and nothing is written', async (_n, edit) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const h = hub({ x: FILE }), before = h.tree(); expect((await h.call('POST', '/api/walls/x/check', { wall: (await open(h))?.wall })).status, 'the draft as it is passes').toBe(200); const r = await check(edit as never, h); expect(r.status).toBe(400); expect(h.tree()).toBe(before)
  })
  it.each([['10,000 boards', (w: any) => { w.boards = Array(10_000).fill(w.boards[0]) }], ['10,000 items', (w: any) => { w.boards[0].source.list = Array(10_000).fill({ title: 'x' }) }], ['a megabyte of words', (w: any) => { w.copy.headline = 'x'.repeat(1_000_000) }]])('%s is too much, said so and quickly', async (_n, edit) => { const t = Date.now(), r = await check(edit as never); expect(r.status).toBe(400); expect(r.json.error).toMatch(/too (many|long|much)/); expect(Date.now() - t).toBeLessThan(2000) }) // eslint-disable-line @typescript-eslint/no-explicit-any
  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data'])('a page of another site cannot send one (%s)', async type => { const h = hub({ x: FILE }), { wall } = await open(h); for (const p of ['check', 'see']) expect((await h.raw(`/api/walls/x/${p}`, { wall }, type)).status).toBe(400) })
  it.each<[string, (w: any) => unknown, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['a text a little too long', w => { w.copy.description = 'x'.repeat(5001) }, /too long/], ['one board too many', w => { w.boards = Array(41).fill(w.boards[0]) }, /too many boards/], ['one item too many', w => { w.boards[0].source.list = Array(201).fill({ title: 'x' }) }, /too long/],
    ['a key of every object', w => JSON.parse(JSON.stringify(w).replace('{', '{"__proto__":{"x":1},')), /no portal has/], ['one inside it', w => JSON.parse(JSON.stringify(w).replace('"copy":{', '"copy":{"constructor":{"x":1},')), /no portal has/], ['nested without end', w => { let v: unknown = 'x'; for (let i = 0; i < 40; i++) v = [v]; w.boards[0].source = { list: v } }, /too much/],
  ])('%s is refused before the engine reads it', async (_n, edit, why) => { const r = await check(edit); expect(r.status).toBe(400); expect(r.json.error).toMatch(why) })
  it('the most there may be is not too much', async () => { expect((await check(w => { w.copy.description = 'x'.repeat(5000); w.boards = Array(40).fill(w.boards[0]); w.boards[0] = { ...w.boards[0], source: { list: Array(200).fill({ title: 'x' }) } } })).status).toBe(200) })
  it('a drawing the new theme has not is let go when it is asked to fit, and refused when not', async () => {
    const h = hub({ x: 'portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: collections, variant: grid, source: { library: { own: true, limit: 3 } } }\n' }), { wall } = await open(h), to = (fit: boolean) => h.call('POST', '/api/walls/x/check', { wall: { ...wall, theme: 'plain' }, fit })
    expect((await to(false)).status).toBe(400); const r = await to(true); expect(r.status).toBe(200); expect(r.json.wall.boards[0].variant).toBeUndefined(); expect(r.json.text).toContain('"plain"')
  })
  it('a body that is not JSON is refused without being repeated', async () => { const r = await hub({ x: FILE }).call('POST', '/api/walls/x/check', `{ ${M}`); expect(r.status).toBe(400); expect(r.text).not.toContain(M) })
  it('a source the starter set is not changed from the screen, but for a list, a library and how many', async () => {
    const H = (src: string, kind = 'latest') => hub({ x: FILE.replace('kind: links', `kind: ${kind}`).replace('{ list: [{ title: One }] }', src) })
    const to = async (h: ReturnType<typeof hub>, source: unknown) => (await h.call('POST', '/api/walls/x/check', { wall: { ...(await open(h)).wall, boards: [{ ...(await open(h)).wall.boards[0], source }] } })).status
    expect(await to(H('{ index: { limit: 3 } }'), { index: { limit: 9 } })).toBe(200)
    expect(await to(H('{ index: { limit: 3 } }', 'notes'), { account: { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', collection: 'xyz.a.kb.resource', limit: 3 } })).toBe(400)
    expect(await to(H('{ library: { own: true, limit: 3 } }', 'collections'), { library: { name: 'seeds', limit: 3 } })).toBe(200)
    expect(await to(H('{ calendar: "https://example.org/a.ics" }', 'calls'), { calendar: 'https://elsewhere.example/b.ics' })).toBe(400)
  })
})

describe('what the screen does not change', () => {
  const FULL = 'portal: 2\nstarter: network\nabout: project/x\ntheme: atlas\ncopy: { title: T, headline: "One two." }\nleave_off: "https://example.org/leave"\npublish: { target: github-pages, repo: a/b, url: "https://a.github.io/b/" }\nshelves: [{ name: S, notes: [{ title: N, library: L, how: site, read: "2026-11-28", href: "https://l.example/1" }] }]\nboards:\n  - { kind: links, source: { list: [{ title: One, href: "https://o.example", read: "2026-11-28" }, { title: Two, image: img/two.png }] } }\n  - { kind: record, source: { shelves: true } }\n  - { kind: list, layer: member, heading: D, source: { members: decisions } }\n'
  const to = async (edit: (w: any) => void) => { const h = hub({ x: FULL }), { wall } = await open(h); edit(wall); return h.call('POST', '/api/walls/x/check', { wall }) } // eslint-disable-line @typescript-eslint/no-explicit-any
  it('as it is, it passes', async () => { expect((await to(() => {})).status).toBe(200) })
  // 0.4.3, the first lead of cold read 042d: the screen may change the leave-off page, and the answer says so against the file
  it('as it is, the answer says nothing more', async () => { expect((await to(() => {})).json.said).toEqual([]) })
  it('the leave-off page taken out: saved, and the answer says it in one sentence, against the file', async () => {
    const r = await to(w => { delete w.leaveOff }); expect(r.status).toBe(200); expect(r.json.said).toEqual([SAID.leaveOffRemoved]); expect(r.json.text).not.toContain('leave_off')
  })
  it('the leave-off page changed: saved, and the answer says it, never the address', async () => {
    const r = await to(w => { w.leaveOff = 'https://example.org/other' }); expect(r.status).toBe(200); expect(r.json.said).toEqual([SAID.leaveOffChanged]); expect(JSON.stringify(r.json.said)).not.toMatch(/example\.org/)
  })
  it('a light or dark mode let go with a theme that is not one of the six looks is said too', async () => {
    const h = hub({ x: FULL.replace('theme: atlas\n', 'theme: atlas\nmode: dark\n') }), { wall } = await open(h); wall.theme = 'plain'
    const r = await h.call('POST', '/api/walls/x/check', { wall, fit: true }); expect(r.status).toBe(200); expect(r.json.said).toEqual([SAID.modeLeftOut]); expect(r.json.text).not.toContain('mode:')
  })
  it.each<[string, (w: any) => void]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['what it is about', w => { w.about = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' }], ['where it goes', w => { w.publish.repo = 'other/place' }], ['where it goes, taken out', w => { delete w.publish }], ['who it is for', w => { w.audience = 'members' }], ['its starter', w => { w.starter = 'group' }],
    ['a subject’s notes', w => { w.shelves[0].notes[0].library = 'Another' }], ['a test account', w => { w.testAccounts = ['did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'] }], ['a members’ board made public', w => { delete w.boards[2].layer }], ['a members’ board’s file', w => { w.boards[2].source.members = 'calls' }],
    ['a members’ board taken out', w => { w.boards.splice(2, 1) }], ['a members’ board added', w => { w.boards.push({ ...w.boards[2], heading: 'E' }) }], ['an item that says its page was read', w => { w.boards[0].source.list.push({ title: 'New', href: 'https://n.example', read: '2026-11-29' }) }],
    ['the day a page was read', w => { w.boards[0].source.list[0].read = '2026-11-29' }], ['the page that was read', w => { w.boards[0].source.list[0].href = 'https://p.example' }], ['another picture', w => { w.boards[0].source.list[1].image = 'private/face.png' }], ['a picture on one item more', w => { w.boards[0].source.list.push({ title: 'Copy', image: 'img/two.png' }) }], ['another kind of board on a board’s source', w => { w.boards[1].kind = 'collections' }], ['a picture on another item', w => { w.boards[0].source.list[0].image = 'img/two.png' }],
  ])('%s is refused, in words that say the file is where it is changed', async (_n, edit) => { const r = await to(edit); expect(r.status).toBe(400); expect(r.json.error).toMatch(/file|screen/) })
  it.each<[string, (w: any) => void]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['its words', w => { w.copy.headline = 'Another.'; w.copy.accent = 'Another.' }], ['the order', w => { w.boards = [w.boards[1], w.boards[0], w.boards[2]] }], ['a board taken out', w => { w.boards.splice(1, 1) }], ['an item’s words', w => { w.boards[0].source.list[0].text = 'More' }], ['an item taken out', w => { w.boards[0].source.list.pop() }],
    ['an item added', w => { w.boards[0].source.list.push({ title: 'Three', href: 'https://t.example', text: 'x' }) }], ['a board of one’s own words added', w => { w.boards.push({ kind: 'joining', source: { list: [{ title: 'Write to us' }] } }) }], ['the page to ask to be left off', w => { w.leaveOff = 'https://example.org/other' }], ['the counts', w => { w.opening = 'boards' }],
  ])('%s is not', async (_n, edit) => { const r = await to(edit); expect(r.status, r.text).toBe(200) })
  it('a new one is held to its starter’s, as a file is to itself', async () => {
    const h = hub(), w = (await h.call('GET', '/api/walls/new/draft?name=seed-library&starter=library')).json.wall, check = (x: unknown) => h.call('POST', '/api/walls/seed-library/check', { wall: x })
    expect((await check(w)).status).toBe(200); expect((await check({ ...w, boards: [...w.boards, { kind: 'calls', source: { calendar: 'https://example.org/c' } }] })).status).toBe(400); expect((await check({ ...w, publish: { target: 'github-pages', repo: 'a/b', url: 'https://a.github.io/b/' } })).status).toBe(400)
  })
  it('a members’ board’s calendar is not made a public board’s', async () => { const h = hub({ x: `${FULL}  - { kind: calls, layer: member, heading: Calls, source: { calendar: "https://example.org/private.ics" } }\n` }), { wall } = await open(h); expect((await h.call('POST', '/api/walls/x/check', { wall })).status).toBe(200); expect((await h.call('POST', '/api/walls/x/check', { wall: { ...wall, boards: [...wall.boards, { kind: 'calls', source: { calendar: 'https://example.org/private.ics' } }] } })).status).toBe(400) })
  it('a portal of the first shape is not opened, and is said to be', async () => { const r = await hub({ y: 'centre: organization/river\n' }).call('GET', '/api/walls/y/draft'); expect(r.status).toBe(400); expect(r.json.error).toContain('first shape') })
})

describe('seeing a draft', () => {
  const see = async (h: ReturnType<typeof hub>, edit: (w: any) => void = () => {}) => { const { wall } = await open(h); edit(wall); return h.call('POST', '/api/walls/x/see', { wall }) } // eslint-disable-line @typescript-eslint/no-explicit-any
  it('is the draft in its theme, not the saved file, and writes nothing', async () => { const h = hub({ x: FILE }), before = h.tree(), r = await see(h, w => { w.copy.headline = 'Not yet saved.'; w.theme = 'evening' }); expect(r.status).toBe(200); expect(r.text).toContain('Not yet saved.'); expect(r.text).toContain('data-wall="evening"'); expect(h.tree()).toBe(before) })
  it('a name in the people file stops it, without being said', async () => { const r = await see(hub({ x: FILE }), w => { w.copy.headline = 'A talk with Zed Quillon' }); expect(r.status).toBe(400); expect(r.text).not.toContain('Quillon') })
  it('a members\' board is kept, said to be there, and never read or drawn', async () => {
    const h = hub({ x: `${FILE}  - kind: list\n    layer: member\n    heading: Decisions\n    source: { members: decisions }\n` }), d = await open(h); expect(d.membersBoards).toBe(1); const r = await see(h); expect(r.status).toBe(200); expect(r.text).not.toContain(M); expect(r.text).not.toContain('Decisions')
    expect(parseWallConfig((await h.call('POST', '/api/walls/x/check', { wall: d.wall })).json.text, 'x').boards[1]).toMatchObject({ layer: 'member', source: { members: 'decisions' } })
  })
  it('what is typed is text on the page', async () => { const r = await see(hub({ x: FILE }), w => { w.copy.headline = '<script>alert(1)</script>'; w.boards[0].lead = '"><img src=x onerror=alert(1)>' }); expect(r.text).not.toMatch(/<script>alert|<img src=x/) })
  it('may run nothing and reach nothing: the page says so itself', async () => { const h = hub({ x: FILE }); const { wall } = await open(h); const app = await h.call('POST', '/api/walls/x/see', { wall }); const raw = await h.raw('/api/walls/x/see', { wall }); expect(raw.headers.get('content-security-policy')).toMatch(/default-src 'none'.*script-src 'none'/); expect(raw.headers.get('x-content-type-options')).toBe('nosniff'); expect(app.text).toMatch(/noindex/); expect(app.text).not.toMatch(/https?:\/\/(?!example\.org)[^"' ]+\.(js|css|woff2)/) })
})

it('no route of the screen asks for a person, and none writes a file', () => {
  const src = readFileSync(new URL('../../server/portal/v2/hubRoutes.ts', import.meta.url), 'utf8'); expect(src).not.toMatch(/writeFileSync\(join\(repo/)
})
