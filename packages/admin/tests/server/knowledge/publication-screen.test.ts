/** Close and publish have a screen (the no-developer round, L3; lf-work-os spec 2026-11-29-library-no-terminal-design §5):
 *  what would go out, note by note; one button that closes, commits and writes the public files; a folder and a zip of
 *  exactly those. It never sends, leaves nothing uncommitted, and copies no unreviewed note into a file git keeps. A real
 *  clone in temporary folders; no network: the address is read back from a reader the test gives. */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { parse, parseDocument } from 'yaml'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REAL_REPO } from '../../fixtures.ts'
import { scaffold } from '../../../launcher/scaffold.ts'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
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
  git('add', 'data'); git('commit', '-qm', 'notes')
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
    const f = join(dir, 'data/kb/signal.yaml'); writeFileSync(f, (appendEntry(readFileSync(f, 'utf8'), 'seed-day', { title: 'A seed day', type: 'signal', signal_type: 'implementation', maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: 'operator', ai_assisted: false, public_use: 'reviewed-for-explanation' }) as { text: string }).text); git('commit', '-qam', 'a signal')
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
