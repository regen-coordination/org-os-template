/** Close and publish have a screen (the no-developer round, L3; lf-work-os spec 2026-11-29-library-no-terminal-design §5):
 *  what would go out, note by note; one button that closes, commits and writes the public files; a folder and a zip of
 *  exactly those. It never sends, leaves nothing uncommitted, and copies no unreviewed note into a file git keeps. A real
 *  clone in temporary folders; no network: the address is read back from a reader the test gives. */
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { parse, parseDocument } from 'yaml'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REAL_REPO } from '../../fixtures.ts'
import { scaffold } from '../../../launcher/scaffold.ts'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { commitDataPaths, restageDataPaths } from '../../../server/git.ts'
import { stateDir } from '../../../server/state.ts'
import { bringNeeds } from '../../../server/knowledge/needs.ts'
import { appendEntry } from '../../../lib/workspace/loading.mjs'

const ME = 'ana@alder.example', SITE = 'https://library.alder.example', KIND = 'claim-evidence'
let root: string, dir: string
const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { stdio: 'pipe' }).toString().trim()
const read = (rel: string) => readFileSync(join(dir, rel), 'utf8')
const note = (title: string, o: Record<string, unknown>) => ({ title, type: KIND, claim: `${title}.`, ai_assisted: false, reviewed_by: 'operator', ...o })
const NOTES: Record<string, Record<string, unknown>> = {
  held: note('Read and held', { maturity: 'reviewed', lifecycle_state: 'human-reviewed', public_use: 'reviewed-for-explanation', last_reviewed: '2026-11-29' }),
  traced: note('Traced', { maturity: 'source-linked', lifecycle_state: 'source-linked', public_use: 'source-linked-unreviewed' }),
  draft: note('Only a draft', { maturity: 'draft', lifecycle_state: 'raw-lead', public_use: 'ok-with-caveat' }),
  home: note('Stays home', { maturity: 'reviewed', lifecycle_state: 'human-reviewed', public_use: 'internal-only' }),
}
beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'publish-'))); dir = join(root, 'alder')
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Ana\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1'); vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state'))
  const made = await scaffold({ name: 'Alder Commons', type: 'LocalNode', description: 'Seed keepers.', language: 'en', license: 'MIT', operatorName: 'Ana Costa', email: ME, library: 'plain', address: SITE, folder: dir } as never, dir, { git: true, author: true }, REAL_REPO)
  expect(made.code, made.log).toBe(0)
  expect((await bringNeeds(dir)).missing).toEqual([])
  let text: string | null = null
  for (const [slug, o] of Object.entries(NOTES)) text = (appendEntry(text, slug, o) as { text: string }).text
  writeFileSync(join(dir, `data/kb/${KIND}.yaml`), `# kept by hand\n${text}`)
  writeFileSync(join(dir, 'data/kb/signal.yaml'), (appendEntry(null, 'raw-signal', { title: 'A raw signal', type: 'signal', signal_type: 'implementation', maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet' }) as { text: string }).text)
  const members = join(dir, 'data/members.yaml'); writeFileSync(members, `${readFileSync(members, 'utf8').trimEnd()}\n    handles: { git: ["${ME}"] }\n`)
  // A library with no plane role publishes nothing itself (LIBRARY.md section 2): the screen's library is a public plane on its
  // own (planes.regate: false), as after an export. What the screen offers a private library is L2 item (5).
  { const k = parseDocument(read('kms.yaml')); k.setIn(['planes'], { role: 'public', canon: 'alder-canon', regate: false }); writeFileSync(join(dir, 'kms.yaml'), k.toString()) }
  git('add', 'data', 'kms.yaml'); git('commit', '-qm', 'notes')
}, 120_000)
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }) })

const app = (readAddress?: (url: string) => Promise<Response>) => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => '2026-11-29T12:00:00Z', ...(readAddress ? { readAddress } : {}) } as never))
const P = '/api/knowledge/publication'
const get = async () => (await app().request(P)).json() as Promise<any> // eslint-disable-line @typescript-eslint/no-explicit-any
const post = (path: string, body: unknown, a = app()) => a.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const publish = async () => post(P, { seen: (await get()).seen })
const ok = async () => { const r = await publish(); expect(r.status, await r.clone().text()).toBe(200); return r.json() as Promise<any> } // eslint-disable-line @typescript-eslint/no-explicit-any
const everyFile = (at: string) => readdirSync(at, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name).slice(at.length + 1)).sort()
const tracked = () => git('ls-files').split('\n').filter(f => !f.startsWith('data/kb/claim-evidence') && !f.startsWith('data/kb/signal') && !f.startsWith('packages/')).map(f => read(f)).join('\n')
const snapshot = () => Object.fromEntries(everyFile(dir).filter(f => !f.startsWith('node_modules') && !f.startsWith('.git/')).map(f => [f, read(f)]))

/** Names a people file in kms.yaml, and lists a person of it as a steward by mistake. */
const namesPeople = (at: string) => {
  const doc = parseDocument(read('kms.yaml')); doc.setIn(['portal', 'people'], at); doc.setIn(['publish', 'stewards'], ['Zelda Quillfeather']); writeFileSync(join(dir, 'kms.yaml'), doc.toString())
  writeFileSync(join(dir, `data/kb/${KIND}.yaml`), read(`data/kb/${KIND}.yaml`).replace('title: Read and held\n', 'title: Read and held\n    steward: Zelda Quillfeather\n'))
  expect(read(`data/kb/${KIND}.yaml`)).toContain('steward: Zelda')
  writeFileSync(join(dir, '.gitignore'), `${read('.gitignore').trimEnd()}\n/kept/\n`); git('add', 'kms.yaml', 'data', '.gitignore'); git('commit', '-qm', 'names a people file')
}

describe('the people file kms.yaml names', () => {
  it('not on this machine: the page says so before the click, and nothing is written', async () => {
    namesPeople('kept/people.yaml'); const before = snapshot()
    const v = await get(); expect(v.refused).toMatch(/people file kms\.yaml names .* is not on this machine/)
    const res = await publish(); expect(res.status).toBe(409); expect(await res.text()).toMatch(/not on this machine/); expect(snapshot()).toEqual(before)
  }, 120_000)

  it('kept beside the data and out of git: the copy has it, so a person listed as a steward is in no public file', async () => {
    namesPeople('kept/people.yaml'); mkdirSync(join(dir, 'kept')); writeFileSync(join(dir, 'kept/people.yaml'), 'people:\n  - { handle: zq-invented, title: Z. Q., full_name: Zelda Quillfeather }\n')
    expect((await get()).refused).toBeNull(); await ok()
    const out = everyFile(join(dir, 'public')); expect(out.length).toBeGreaterThan(0)
    expect(out.filter(f => read(`public/${f}`).includes('Quillfeather'))).toEqual([]); expect(out.some(f => f.includes('kept'))).toBe(false); expect(git('ls-files', 'kept')).toBe('')
  }, 120_000)
})

describe('what would go out', () => {
  it('note by note, the unreviewed one marked; what stays home, and why; nothing is written by looking', async () => {
    const before = snapshot()
    const v = await get()
    expect(v.goes).toEqual([
      expect.objectContaining({ record: `knowledge:${KIND}/held`, title: 'Read and held', mark: null, standing: 'new' }),
      expect.objectContaining({ record: `knowledge:${KIND}/traced`, title: 'Traced', mark: 'Unreviewed', standing: 'new' }),
    ])
    const stays = Object.fromEntries(v.stays.map((s: { title: string; why: string }) => [s.title, s.why]))
    expect(stays['Only a draft']).toMatch(/not reviewed/); expect(stays['Stays home']).toMatch(/internal only/); expect(stays['A raw signal']).toBeTruthy()
    expect(v).toMatchObject({ address: { value: SITE, problem: null }, folder: 'public', leftOut: true, refused: null, sends: false, may: { direct: true } })
    expect(snapshot()).toEqual(before)
  }, 120_000)
  it('the public folder is left out of git in a new library', () => {
    expect(() => execFileSync('git', ['-C', dir, 'check-ignore', '-q', 'public/'])).not.toThrow()
  })
})

describe('one button', () => {
  it('writes exactly what was shown, commits what closing changed, and leaves nothing uncommitted', async () => {
    const was = git('rev-parse', 'HEAD')
    const done = await ok()
    expect(git('status', '--porcelain')).toBe('')
    expect(git('rev-list', '--count', `${was}..HEAD`)).toBe('1')
    expect(git('show', '-s', '--format=%B', 'HEAD')).toMatch(/Org-Actor: operator/)
    const items = JSON.parse(read(`public/api/${KIND}.json`)).items as { title: string; public_use: string }[]
    expect(items.map(i => [i.title, i.public_use]).sort()).toEqual([['Read and held', 'reviewed-for-explanation'], ['Traced', 'source-linked-unreviewed']])
    expect(existsSync(join(dir, 'public/.nojekyll'))).toBe(true)
    expect(done.files).toBe(everyFile(join(dir, 'public')).length)
    const all = everyFile(join(dir, 'public')).map(f => read(`public/${f}`)).join('\n')
    for (const no of ['Only a draft', 'Stays home', 'A raw signal', ME, 'operator', 'reviewed_by', 'sources/']) expect(all, no).not.toContain(no)
  }, 120_000)
  it('copies no unreviewed note into a file git keeps, its own card included', async () => {
    await ok()
    const kept = tracked()
    for (const no of ['Only a draft', 'A raw signal', 'Traced']) expect(kept, no).not.toContain(no)
    for (const f of ['data/signals.yaml', 'data/source-systems.yaml']) if (existsSync(join(dir, f))) expect(read(f)).not.toMatch(/raw-signal|A raw signal|alder-commons/)
  }, 120_000)
  it('it closes first: the card closing writes of a note that may be shown is in the same commit', async () => {
    const f = join(dir, 'data/kb/signal.yaml'); writeFileSync(f, (appendEntry(readFileSync(f, 'utf8'), 'seed-day', { title: 'A seed day', type: 'signal', signal_type: 'implementation', maturity: 'reviewed', last_reviewed: '2026-01-10', lifecycle_state: 'human-reviewed', reviewed_by: 'operator', ai_assisted: false, public_use: 'reviewed-for-explanation' }) as { text: string }).text); git('commit', '-qam', 'a signal')
    await ok(); const cards = existsSync(join(dir, 'data/signals.yaml')) ? read('data/signals.yaml') : ''; expect(cards).toMatch(/seed-day|A seed day/); expect(git('show', '--name-only', '--format=', 'HEAD')).toMatch(/data\/signals\.yaml/)
  }, 120_000)
  it('the library’s own text keeps its comments: only ids are added, and the second time nothing', async () => {
    const before = read(`data/kb/${KIND}.yaml`)
    await ok()
    const after = read(`data/kb/${KIND}.yaml`)
    expect(after.startsWith('# kept by hand\n')).toBe(true)
    const plain = (t: string) => Object.fromEntries(Object.entries(parse(t).entries as Record<string, Record<string, unknown>>).map(([k, { id: _id, ...o }]) => [k, o]))
    expect(plain(after)).toEqual(plain(before))
    const ids = Object.entries(parse(after).entries as Record<string, { id?: string }>).filter(([, o]) => o.id).map(([k]) => k)
    expect(ids).toEqual(['held', 'traced'])
    const was = git('rev-parse', 'HEAD'); await ok()
    expect(read(`data/kb/${KIND}.yaml`)).toBe(after); expect(git('rev-parse', 'HEAD')).toBe(was)
    expect((await get()).goes.map((g: { standing: string }) => g.standing)).toEqual(['there', 'there'])
  }, 120_000)
  it('never sends: with an account, a password and publish.apply set, nothing is asked of the network', async () => {
    const k = join(dir, 'kms.yaml'); const doc = parseDocument(readFileSync(k, 'utf8'))
    doc.set('atproto', { did: 'did:plc:example', handle: 'library.example', pds: 'https://127.0.0.1:1', nsid_authority: 'example.library.kb' }); doc.setIn(['publish', 'apply'], true)
    writeFileSync(k, String(doc)); git('commit', '-qam', 'an account')
    vi.stubEnv('ATPROTO_APP_PASSWORD', 'not-a-real-one')
    const done = await ok()
    expect(done.sent).toBe(false); expect(existsSync(join(dir, 'data/kms-published.json'))).toBe(false)
    expect(JSON.stringify(done)).not.toContain('not-a-real-one')
    expect(git('status', '--porcelain')).toBe('')
  }, 120_000)
  it('what was shown is what is written: changed in between, it is refused and nothing is written', async () => {
    const { seen } = await get()
    const f = join(dir, `data/kb/${KIND}.yaml`); writeFileSync(f, readFileSync(f, 'utf8').replace('public_use: internal-only', 'public_use: reviewed-for-explanation')); git('commit', '-qam', 'another')
    const before = snapshot()
    const r = await post(P, { seen })
    expect(r.status).toBe(409); expect(await r.text()).toMatch(/changed since it was shown/)
    expect(snapshot()).toEqual(before)
  }, 120_000)
  it('a note’s own words changed in between, and nothing else: the same', async () => {
    const { seen } = await get()
    const f = join(dir, `data/kb/${KIND}.yaml`); writeFileSync(f, readFileSync(f, 'utf8').replace('claim: Read and held.', 'claim: Other words.')); git('commit', '-qam', 'other words')
    const before = snapshot()
    expect((await post(P, { seen })).status).toBe(409)
    expect(snapshot()).toEqual(before)
  }, 120_000)
  it.each([
    ['changes nobody committed', () => { const f = join(dir, `data/kb/${KIND}.yaml`); writeFileSync(f, `${readFileSync(f, 'utf8')}# mine\n`) }, /not committed/],
    ['git keeps the public folder', () => { const f = join(dir, '.gitignore'); writeFileSync(f, readFileSync(f, 'utf8').replace(/^\/?public\/$/m, '')); git('commit', '-qam', 'kept') }, /git would keep/],
    ['an address nobody else can reach', () => { const f = join(dir, 'kms.yaml'); writeFileSync(f, readFileSync(f, 'utf8').replace(SITE, 'http://127.0.0.1:1')); git('commit', '-qam', 'address') }, /address/],
    ['the library lacks what it needs', () => { rmSync(join(dir, 'node_modules'), { recursive: true }) }, /missing something/],
  ])('%s: refused in a sentence, and nothing is written', async (_n, spoil, why) => {
    spoil(); const before = snapshot(); const was = git('rev-parse', 'HEAD')
    const r = await publish()
    expect(r.status).toBe(409); expect(await r.text()).toMatch(why)
    expect(snapshot()).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('a failure on the way puts every file back', async () => {
    const before = snapshot(); const was = git('rev-parse', 'HEAD')
    mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\necho no; exit 1\n', { mode: 0o755 })
    const { seen } = await get()
    expect((await post(P, { seen })).status).toBe(503)
    expect(snapshot()).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was); expect(git('status', '--porcelain')).toBe('')
  }, 120_000)
  /** A member of `kind` under the group's own rules: as it was set up, and where a rule lets every member publish alone. */
  const member = (kind: string, rule?: string) => {
    const m = join(dir, 'data/members.yaml'); writeFileSync(m, `${readFileSync(m, 'utf8').trimEnd()}\n  - { id: bot, name: Bot, kind: ${kind}, handles: { git: ["bot@alder.example"] } }\n`)
    if (rule) { const g = join(dir, 'data/governance.yaml'); const doc = parseDocument(existsSync(g) ? readFileSync(g, 'utf8') : 'governance: {}\n'); const j = doc.toJS() as { governance?: Record<string, unknown> }; doc.set('governance', { ...(j.governance ?? {}), model: 'consensus', roles: { maintainer: { members: ['bot'] }, member: { all: true } }, rules: [{ id: 'all', applies_to: 'all', propose: 'member', decide: { by: rule, method: 'direct' } }] }); writeFileSync(g, String(doc)) }
    git('add', '-A', 'data'); git('commit', '-qm', 'a member'); git('config', 'user.email', 'bot@alder.example')
  }
  it.each([['agent', undefined], ['agent', 'member'], ['agent', 'maintainer'], ['organization', 'member'], ['role', 'member'], ['organization', 'maintainer']])('a member that is no person (%s, the rule by %s) sets no address and publishes nothing, and nothing is written', async (kind, rule) => {
    const { seen } = await get(); member(kind, rule); const before = snapshot(); const was = git('rev-parse', 'HEAD'); const k = read('kms.yaml')
    const one = await post(`${P}/address`, { address: 'https://elsewhere.example' }); expect(one.status, await one.text()).toBe(403); const shown = await get(); expect(shown.may).toMatchObject({ direct: false, sentence: expect.stringMatching(/Only a person/) }); const again = shown.seen; expect(typeof again).toBe('string'); const two = await post(P, { seen: again ?? seen }); expect(two.status, await two.text()).toBe(403)
    expect(read('kms.yaml')).toBe(k); expect(git('rev-parse', 'HEAD')).toBe(was); expect(snapshot()).toEqual(before)
  }, 120_000)
  it('someone no member is: refused, and nothing is written', async () => {
    const { seen } = await get()
    git('config', 'user.email', 'nobody@example.test'); const before = snapshot()
    expect((await post(P, { seen })).status).toBe(403); expect(snapshot()).toEqual(before)
  }, 120_000)
})

describe('a note that no longer goes out', () => {
  it('is shown as leaving, and its file is gone after the next writing', async () => {
    await ok()
    const id = parse(read(`data/kb/${KIND}.yaml`)).entries.traced.id as string
    const f = join(dir, `data/kb/${KIND}.yaml`); writeFileSync(f, readFileSync(f, 'utf8').replace('source-linked-unreviewed', 'internal-only')); git('commit', '-qam', 'home')
    expect((await get()).leaves).toEqual([expect.objectContaining({ title: 'Traced' })])
    await ok()
    expect(existsSync(join(dir, `public/api/${KIND}/${id}.json`))).toBe(false)
  }, 120_000)
})

describe('the address', () => {
  beforeEach(() => { const f = join(dir, 'kms.yaml'); writeFileSync(f, `# ours\n${readFileSync(f, 'utf8').replace(/^\s*base_url:.*\n/m, '')}`); git('commit', '-qam', 'no address') })
  it('none: said, and set in place from the screen, in one commit', async () => {
    expect((await get()).address).toMatchObject({ value: null, problem: expect.stringMatching(/address/) })
    const was = git('rev-parse', 'HEAD')
    expect((await post(`${P}/address`, { address: SITE })).status).toBe(200)
    expect(read('kms.yaml').startsWith('# ours\n')).toBe(true); expect(parse(read('kms.yaml')).publish).toMatchObject({ base_url: SITE, unreviewed: 'marked' })
    expect(git('rev-list', '--count', `${was}..HEAD`)).toBe('1'); expect(git('status', '--porcelain')).toBe('')
    expect((await get()).address).toEqual({ value: SITE, problem: null })
  }, 120_000)
  it('a commit git refuses: kms.yaml is as it was, and nothing is left staged', async () => {
    mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const before = snapshot()
    expect((await post(`${P}/address`, { address: SITE })).status).toBe(503)
    expect(snapshot()).toEqual(before); expect(git('status', '--porcelain')).toBe('')
  }, 120_000)
  it.each(['http://library.alder.example', 'https://localhost', 'https://127.0.0.1', 'https://u:p@alder.example', 'https://alder.example/?a', 'alder', '', 'https://x.example\n  apply: true'])('%j is refused, and nothing is written', async address => {
    const before = snapshot()
    expect((await post(`${P}/address`, { address })).status).toBe(422); expect(snapshot()).toEqual(before)
  }, 120_000)
})

describe('the download', () => {
  /** The zip, read by its own central directory. */
  function unzip(buf: Buffer): Record<string, Buffer> {
    const end = buf.lastIndexOf(Buffer.from('504b0506', 'hex')); const out: Record<string, Buffer> = {}
    let at = buf.readUInt32LE(end + 16)
    for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
      const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), n = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42)
      const name = buf.subarray(at + 46, at + 46 + n).toString('utf8')
      const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const raw = buf.subarray(from, from + size); out[name] = method === 0 ? raw : inflateRawSync(raw)
      at += 46 + n + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
    }
    return out
  }
  it('one zip of exactly the public files, byte for byte, the dot files among them', async () => {
    await ok()
    const r = await app().request(`${P}/zip`)
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('application/zip'); expect(r.headers.get('content-disposition')).toMatch(/attachment; filename="alder-commons-public\.zip"/)
    const files = unzip(Buffer.from(await r.arrayBuffer()))
    expect(Object.keys(files).sort()).toEqual(everyFile(join(dir, 'public')))
    for (const [name, data] of Object.entries(files)) expect(data.equals(readFileSync(join(dir, 'public', name))), name).toBe(true)
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['.nojekyll', '.well-known/knowledge.json']))
  }, 120_000)
  it('is there for the system’s own unzip to open', async () => {
    await ok()
    const z = join(root, 'p.zip'); writeFileSync(z, Buffer.from(await (await app().request(`${P}/zip`)).arrayBuffer()))
    expect(() => execFileSync('unzip', ['-tqq', z], { stdio: 'pipe' })).not.toThrow()
  }, 120_000)
  it('before anything is written there is none', async () => { expect((await app().request(`${P}/zip`)).status).toBe(404) }, 120_000)
})

describe('check the address', () => {
  const serve = (change: (path: string, body: Buffer) => Response | null = () => null) => {
    const asked: string[] = []
    return { asked, read: async (url: string) => {
      asked.push(url)
      const path = new URL(url).pathname.slice(1)
      const f = join(dir, 'public', path); const body = existsSync(f) ? readFileSync(f) : null
      return (body && change(path, body)) ?? (body ? new Response(new Uint8Array(body)) : new Response('no', { status: 404 }))
    } }
  }
  const check = async (s: { read: (url: string) => Promise<Response> }) => (await post(`${P}/check`, {}, app(s.read))).json() as Promise<{ ok: boolean; lines: string[] }>
  beforeEach(async () => { await ok() }, 120_000)
  it('all there and the same: said, and only this address was asked', async () => {
    const s = serve(); const got = await check(s)
    expect(got).toMatchObject({ ok: true }); expect(got.lines.join(' ')).toMatch(/the same as/)
    expect(s.asked.length).toBeGreaterThan(2); for (const u of s.asked) expect(u.startsWith(`${SITE}/`)).toBe(true)
    expect(s.asked.map(u => new URL(u).pathname)).toEqual(expect.arrayContaining(['/.well-known/knowledge.json', '/api/index.json', `/api/${KIND}.json`]))
  }, 120_000)
  it.each([
    ['a forgotten upload', (p: string) => p === `api/${KIND}.json` ? new Response('{"items":[]}') : null, /is not what was written/],
    ['a missing dot-folder', (p: string) => p.startsWith('.well-known/') ? new Response('no', { status: 404 }) : null, /\.well-known.*not there/],
    ['a redirect', () => new Response('', { status: 301, headers: { location: 'https://www.alder.example/' } }), /sends readers elsewhere/],
    ['a page in place of every file', () => new Response('<!doctype html><p>Hello</p>'), /is not what was written/],
  ])('%s: what is wrong, in words', async (_n, change, why) => {
    const got = await check(serve(change as never))
    expect(got.ok).toBe(false); expect(got.lines.join(' ')).toMatch(why)
  }, 120_000)
  it('an address that does not answer: said, not thrown', async () => {
    const got = await check({ read: async () => { throw new Error('getaddrinfo ENOTFOUND') } })
    expect(got.ok).toBe(false); expect(got.lines.join(' ')).toMatch(/did not answer/)
  }, 120_000)
  it('writes nothing', async () => { const before = snapshot(); await check(serve()); expect(snapshot()).toEqual(before) }, 120_000)
})

describe('what anybody else saves meanwhile is theirs', () => {
  const HAND = 'data/hand.yaml', KB = `data/kb/${KIND}.yaml`
  /** The library's own kms, with a hand that does `what` while it runs `verb`, on the real library. */
  const while_ = (verb: string, what: string) => { const c = join(dir, 'packages/org-os-kms/src/cli.mjs'); writeFileSync(c, `import { appendFileSync as __a, writeFileSync as __w } from 'node:fs'\nif (process.argv[2] === ${JSON.stringify(verb)}) { const __at = p => ${JSON.stringify(dir)} + '/' + p; const __dir = process.argv[process.argv.indexOf('--dir') + 1]; ${what} }\n${readFileSync(c, 'utf8').replace(/^#!.*\n/, '')}`) }
  const hook = (what: string) => { mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), `#!/bin/sh\n${what}\nexit 1\n`, { mode: 0o755 }) }
  const nothingLeft = () => { const at = join(stateDir(dir), 'closing'); expect(existsSync(at) ? readdirSync(at) : []).toEqual([]) }
  afterEach(nothingLeft)
  it('a file saved while it closes is neither committed under the closer’s name nor taken away', async () => {
    while_('lifecycle', `__w(__at('${HAND}'), 'mine: 1\\n'); __a(__at('data/members.yaml'), '# mine\\n')`); await ok()
    expect(read(HAND)).toBe('mine: 1\n'); expect(read('data/members.yaml').endsWith('# mine\n')).toBe(true); const names = git('show', '--name-only', '--format=', 'HEAD'); expect(names).not.toContain('hand'); expect(names).not.toContain('members'); expect(names).toContain(KB)
    expect(git('status', '--porcelain').split('\n').map(l => l.trim()).filter(l => !l.includes('packages/')).sort()).toEqual([`?? ${HAND}`, 'M data/members.yaml'].sort())
  }, 120_000)
  it('closing fails: what was saved meanwhile stands, and nothing of closing is there', async () => {
    while_('lifecycle', `__w(__at('${HAND}'), 'mine: 1\\n'); __a(__at('data/members.yaml'), '# mine\\n'); console.log('{"errors":["stopped here"]}'); process.exit(1)`); const before = snapshot(), was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status).toBe(503); expect(await res.text()).toMatch(/stopped here.*Nothing was written/)
    expect(read(HAND)).toBe('mine: 1\n'); expect(read('data/members.yaml').endsWith('# mine\n')).toBe(true); const after = snapshot(); delete after[HAND]; after['data/members.yaml'] = before['data/members.yaml']!; expect(after).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('a note saved while it closes: refused, named, left as it was saved, and nothing is written', async () => {
    while_('lifecycle', `__a(__at('${KB}'), '# mine\\n')`); const before = snapshot(), was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status).toBe(409); const said = await res.text(); expect(said).toContain(KB); expect(said).toMatch(/saved while the library was being closed.*left as it is.*Nothing was written/)
    expect(read(KB)).toBe(`${before[KB]}# mine\n`); const after = snapshot(); after[KB] = before[KB]!; expect(after).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was); expect(existsSync(join(dir, 'public'))).toBe(false)
  }, 120_000)
  it('words saved while the public files are made are not in them', async () => {
    while_('publish', `const __t = __at('${KB}'); __w(__t + '.x', ''); __a(__t, '# mine\\n')`); const res = await publish(); const all = existsSync(join(dir, 'public')) ? everyFile(join(dir, 'public')).map(f => read(`public/${f}`)).join('\n') : ''; expect(all).not.toContain('mine'); expect([200, 409]).toContain(res.status); expect(read(KB)).toContain('# mine')
  }, 120_000)
  it('words of a note that closing does not touch, saved while the public files are made: what is published is what was shown', async () => {
    await ok(); writeFileSync(join(dir, 'x'), ''); rmSync(join(dir, 'x')); while_('publish', `const { readFileSync: __r } = await import('node:fs'); const __t = __at('${KB}'); __w(__t, __r(__t, 'utf8').replace('claim: Read and held.', 'claim: Words nobody was shown.'))`)
    const res = await publish(); expect(read(KB)).toContain('Words nobody was shown'); expect(everyFile(join(dir, 'public')).map(f => read(`public/${f}`)).join('\n')).not.toContain('Words nobody was shown'); expect([200, 409]).toContain(res.status)
  }, 120_000)
  it('the commit fails: closing’s own is put back, and what was saved meanwhile stands', async () => {
    hook(`printf 'mine: 1\\n' > ${HAND}; printf '# mine\\n' >> data/members.yaml`); const before = snapshot(), was = git('rev-parse', 'HEAD'); const { seen } = await get(); const res = await post(P, { seen }); expect(res.status).toBe(503); expect(await res.text()).toMatch(/could not be committed.*Nothing was written/)
    expect(read(HAND)).toBe('mine: 1\n'); expect(read('data/members.yaml').endsWith('# mine\n')).toBe(true); const after = snapshot(); delete after[HAND]; after['data/members.yaml'] = before['data/members.yaml']!; expect(after).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was); expect(git('diff', '--cached', '--name-only')).toBe('')
  }, 120_000)
  it('the commit fails, and a file closing wrote was saved over meanwhile: it is left, named, and it is not said that nothing was written', async () => {
    hook(`printf '# mine\\n' >> ${KB}`); const { seen } = await get(); const res = await post(P, { seen }); expect(res.status).toBe(503); const said = await res.text(); expect(said).toContain(KB); expect(said).toMatch(/left as it is/); expect(said).not.toMatch(/Nothing was written/); expect(read(KB).endsWith('# mine\n')).toBe(true)
  }, 120_000)
  it('what closing writes elsewhere is refused, and is not in the library', async () => {
    while_('lifecycle', "__w(__dir + '/kms-notes.txt', 'x'); __w(__dir + '/src-extra.txt', 'x')"); const before = snapshot(); const res = await publish(); expect(res.status).toBe(409); expect(await res.text()).toMatch(/Closing here also writes kms-notes\.txt.*Nothing was written/); expect(snapshot()).toEqual(before)
  }, 120_000)
  // The breaks of 2 Dec: each guard below was the only one that would have said it.
  const API = `public/api/${KIND}.json`
  it('a file closing writes anew is taken away again when the commit fails', async () => {
    while_('lifecycle', "__w(__dir + '/data/kb/new-card.yaml', 'x: 1\\n')"); hook(':'); const before = snapshot(), was = git('rev-parse', 'HEAD')
    const res = await publish(); expect(res.status).toBe(503); expect(existsSync(join(dir, 'data/kb/new-card.yaml'))).toBe(false); expect(snapshot()).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('a link made meanwhile where closing writes a file anew: refused, and nothing is written through it', async () => {
    writeFileSync(join(root, 'outside.yaml'), 'theirs: 1\n')
    while_('lifecycle', `const { symlinkSync: __s } = await import('node:fs'); __w(__dir + '/data/kb/new-card.yaml', 'x: 1\\n'); __s(${JSON.stringify(join(root, 'outside.yaml'))}, __at('data/kb/new-card.yaml'))`)
    const was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status, await res.clone().text()).toBe(409); expect(await res.text()).toContain('data/kb/new-card.yaml')
    expect(readFileSync(join(root, 'outside.yaml'), 'utf8')).toBe('theirs: 1\n'); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('what publishing writes beside its folder is refused, and is not in the library', async () => {
    while_('publish', "__w(__dir + '/kms-beside.txt', 'x')"); const before = snapshot(), was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status).toBe(409); expect(await res.text()).toMatch(/Publishing here also writes kms-beside\.txt.*Nothing was written/)
    expect(snapshot()).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('a public file saved in the library while they are made: refused before anything is committed, and left as it was saved', async () => {
    while_('publish', `const { mkdirSync: __m } = await import('node:fs'); process.on('exit', () => { __m(__at('public/api'), { recursive: true }); __w(__at('${API}'), 'mine') })`)
    const was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status, await res.clone().text()).toBe(409); expect(await res.text()).toContain(API); expect(read(API)).toBe('mine'); expect(git('rev-parse', 'HEAD')).toBe(was)
  }, 120_000)
  it('a public file saved while it commits: closed and committed, the public files not written, and that file left as it was saved', async () => {
    mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), `#!/bin/sh\nmkdir -p public/api && printf mine > ${API}\nexit 0\n`, { mode: 0o755 })
    const was = git('rev-parse', 'HEAD'); const res = await publish(); expect(res.status, await res.clone().text()).toBe(503); expect(await res.text()).toMatch(/closed and committed, and the public files were not written/); expect(read(API)).toBe('mine'); expect(git('rev-parse', 'HEAD')).not.toBe(was)
  }, 120_000)
  it('a link at the top that points nowhere: refused, named, and nothing is written', async () => {
    symlinkSync(join(root, 'nowhere'), join(dir, 'pack.yaml')); expect(lstatSync(join(dir, 'pack.yaml')).isSymbolicLink()).toBe(true); const before = snapshot(), was = git('rev-parse', 'HEAD')
    const res = await publish(); expect(res.status, await res.clone().text()).toBe(409); expect(await res.text()).toMatch(/pack\.yaml is a link/); expect(snapshot()).toEqual(before); expect(git('rev-parse', 'HEAD')).toBe(was); expect(existsSync(join(root, 'nowhere'))).toBe(false)
  }, 120_000)
  it.each([['in the data', () => { const at = join(dir, 'data/kb/linked.yaml'); writeFileSync(join(root, 'outside.yaml'), 'entries: {}\n'); symlinkSync(join(root, 'outside.yaml'), at) }], ['the folder of the public files', () => { mkdirSync(join(root, 'elsewhere')); symlinkSync(join(root, 'elsewhere'), join(dir, 'public')) }]])('a link %s: refused, and nothing is written through it', async (_n, make) => {
    make(); git('add', '-A', 'data'); try { git('commit', '-qm', 'a link') } catch { /* nothing to commit */ } const res = await publish(); expect(res.status, await res.clone().text()).toBe(409); if (existsSync(join(root, 'outside.yaml'))) expect(readFileSync(join(root, 'outside.yaml'), 'utf8')).toBe('entries: {}\n'); if (existsSync(join(root, 'elsewhere'))) expect(readdirSync(join(root, 'elsewhere'))).toEqual([])
  }, 120_000)
})

describe('the address is written in this library’s own kms.yaml, and in no other file', () => {
  it('kms.yaml is a link: refused, and what it points at is as it was', async () => {
    const at = join(root, 'theirs.yaml'); renameSync(join(dir, 'kms.yaml'), at); symlinkSync(at, join(dir, 'kms.yaml')); git('add', '-A', 'kms.yaml'); git('commit', '-qm', 'a link'); const was = readFileSync(at, 'utf8')
    const res = await post(`${P}/address`, { address: 'https://elsewhere.example' }); expect(res.status).toBe(409); expect(await res.text()).toMatch(/not a plain file.*Nothing was written/); expect(readFileSync(at, 'utf8')).toBe(was)
  }, 120_000)
  it('the commit fails and kms.yaml was saved meanwhile: it is left, and it is not said that nothing was written', async () => {
    mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), "#!/bin/sh\nprintf '# mine\\n' >> kms.yaml\nexit 1\n", { mode: 0o755 })
    const res = await post(`${P}/address`, { address: 'https://elsewhere.example' }); expect(res.status).toBe(503); const said = await res.text(); expect(said).toMatch(/left as it is/); expect(said).not.toMatch(/Nothing was written/); expect(read('kms.yaml').endsWith('# mine\n')).toBe(true)
  }, 120_000)
  it('kms.yaml itself, where no caller lists it: refused like any file outside the data', async () => {
    await expect(commitDataPaths(dir, ['kms.yaml'], 'x', { actor: 'operator', change: 'x' })).rejects.toThrow(/guardrail|outside|refus/i); await expect(restageDataPaths(dir, ['kms.yaml'])).rejects.toThrow(/guardrail|outside|refus/i)
  }, 120_000)
  it.each(['README.md', 'package.json', '../kms.yaml', 'data/../kms.yaml', './kms.yaml'])('the one exception is that exact name, whatever a caller lists: %s', async name => {
    const opts = { also: [name, 'kms.yaml'] as never }; await expect(commitDataPaths(dir, [name], 'x', { actor: 'operator', change: 'x' }, opts)).rejects.toThrow(/guardrail|outside|refus/i); await expect(restageDataPaths(dir, [name], opts)).rejects.toThrow(/guardrail|outside|refus/i)
  }, 120_000)
})
