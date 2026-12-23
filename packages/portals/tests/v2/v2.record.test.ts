import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { KEPT_URI, publicationOf } from '@org-os/portals/discover'
import { run, type Io } from '@org-os/portals/cli'
import { mkdtempSync } from './made.ts'

/** The portal's record, written by the engine (Portals 0.4.6; p7D, 23 Dec 2026, 'THE PORTAL'S RECORD, WRITTEN BY THE
 *  ENGINE', on Luiz's word). `portals record <name>` shows the site.standard.publication record, the account, the server and
 *  whether it creates or updates; `--apply` signs in with an app password from the environment and sends it, keeps the
 *  address in the file at the first write, writes nothing when the record is unchanged, and reads it back. Every account,
 *  host, password and name here is invented, and nothing is contacted but the stand-in server below. */
const DID = `did:plc:${'tidepoolrecord'.padEnd(24, 'a')}`
const OTHER = `did:plc:${'someoneelse'.padEnd(24, 'b')}`
const PDS = 'https://pds.tidepool.example'
const PW = 'stand-in-app-pass-7q3x'
const PUB = 'site.standard.publication'
const ORG = { displayName: 'Tidepool Gardens' }

/** A stand-in AT Proto server: the account's DID document, its handle's file, and a PDS that signs in with one password and
 *  keeps records. `calls` says every address asked, in order; `corrupt` answers a record other than the one kept. */
function standIn(o: { password?: string; sessionDid?: string; handleDid?: string; corrupt?: boolean; held?: Record<string, object>; closeFails?: boolean; aka?: string[]; createLost?: boolean; editDuringWrite?: string } = {}) {
  let repo = ''
  const records = new Map<string, { value: object; cid: string }>(Object.entries(o.held ?? {}).map(([k, value]) => [k, { value, cid: `cid-held-${k}` }]))
  const calls: { what: string; body?: Record<string, unknown> }[] = []
  let cids = 0
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const f = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined
    const what = u.hostname === 'plc.directory' ? 'did' : u.pathname === '/.well-known/atproto-did' ? 'handle' : u.pathname.replace('/xrpc/', '')
    calls.push({ what, ...(body ? { body } : {}) })
    if (u.hostname === 'plc.directory') { const did = decodeURIComponent(u.pathname.slice(1)); return json({ id: did, alsoKnownAs: o.aka ?? ['at://tidepool.example'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] }) }
    if (u.hostname === 'tidepool.example' && what === 'handle') return new Response(o.handleDid ?? DID, { status: 200, headers: { 'content-type': 'text/plain' } })
    if (u.origin !== PDS) return new Response('not here', { status: 404 })
    const authed = new Headers(init?.headers).get('authorization') === 'Bearer stand-in-session'
    const c = u.searchParams.get('collection') ?? body?.collection
    if (what === 'com.atproto.server.createSession') {
      if (body?.password !== (o.password ?? PW) || (body?.identifier !== DID && body?.identifier !== 'tidepool.example')) return json({ error: 'AuthenticationRequired', message: 'Invalid identifier or password' }, 401)
      return json({ did: o.sessionDid ?? DID, handle: 'tidepool.example', accessJwt: 'stand-in-session', refreshJwt: 'stand-in-refresh' })
    }
    if (what === 'com.atproto.server.deleteSession') {
      if (new Headers(init?.headers).get('authorization') !== 'Bearer stand-in-refresh') return json({ error: 'AuthenticationRequired' }, 401)
      return o.closeFails ? json({ error: 'InternalServerError' }, 500) : new Response(null, { status: 200 })
    }
    if (what === 'com.atproto.repo.getRecord' && c !== PUB) {
      return c === 'app.certified.actor.organization' ? json({ uri: `at://${DID}/${c}/self`, value: ORG }) : json({ error: 'RecordNotFound' }, 400)
    }
    if (what === 'com.atproto.repo.listRecords') return json({ records: c === 'app.certified.actor.organization' ? [{ uri: `at://${DID}/${c}/self`, value: ORG }] : [] })
    if (what === 'com.atproto.repo.getRecord') {
      const r = records.get(u.searchParams.get('rkey') ?? '')
      if (!r || u.searchParams.get('repo') !== DID) return json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400)
      return json({ uri: `at://${DID}/${PUB}/${u.searchParams.get('rkey')}`, cid: r.cid, value: o.corrupt ? { ...r.value, name: 'Something else' } : r.value })
    }
    if (what === 'com.atproto.repo.createRecord' || what === 'com.atproto.repo.putRecord') {
      if (!authed) return json({ error: 'AuthenticationRequired' }, 401)
      if (body?.repo !== DID || c !== PUB) return json({ error: 'InvalidRequest' }, 400)
      const rkey = String(body.rkey)
      if (what === 'com.atproto.repo.createRecord' && records.has(rkey)) return json({ error: 'InvalidRequest', message: 'record exists' }, 400)
      if (body.swapRecord !== undefined && records.get(rkey)?.cid !== body.swapRecord) return json({ error: 'InvalidSwap' }, 400)
      const cid = `cid-${++cids}`
      records.set(rkey, { value: body.record as object, cid })
      if (o.editDuringWrite !== undefined && repo) appendFileSync(join(repo, 'portals', 'tidepool.yaml'), o.editDuringWrite)
      if (o.createLost && what === 'com.atproto.repo.createRecord') return new Response('upstream timed out', { status: 504 })
      return json({ uri: `at://${DID}/${PUB}/${rkey}`, cid })
    }
    return json({ error: 'MethodNotImplemented' }, 501)
  }
  return { f, calls, records, wrote: () => calls.filter(x => x.what === 'com.atproto.repo.createRecord' || x.what === 'com.atproto.repo.putRecord'), setRepo: (r: string) => { repo = r } }
}

const FILE = (o: { about?: string | null; title?: string; listed?: boolean; publication?: string; audience?: string; url?: string | null; read?: boolean } = {}) =>
  `# Everything in this file is published with the portal.\nportal: 2\nstarter: group\n${o.about === null ? '' : `about: "${o.about ?? DID}"\n`}theme: linen\n` +
  `copy: { title: ${o.title ?? 'Tidepool Gardens'}, headline: What the tidepool keeps. }\n${o.url === null ? '' : `publish: { url: "${o.url ?? 'https://tidepool.example'}" }\n`}` +
  `${o.audience ? `audience: ${o.audience}\n` : ''}${o.listed === undefined ? '' : `listed: ${o.listed}\n`}${o.publication ? `publication: "${o.publication}"\n` : ''}` +
  `boards:\n  - kind: calls\n    source: { list: [{ title: The next open day${o.read ? ', href: "https://harbour.example", read: "2026-12-01"' : ''} }] }\n`

async function record(file: string, args: string[], s = standIn(), env: Record<string, string | undefined> = { ATPROTO_APP_PASSWORD: PW }, names?: string) {
  const r = mkdtempSync(join(tmpdir(), 'portals-record-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), file)
  if (names !== undefined) writeFileSync(join(r, 'names.txt'), names)
  s.setRepo(r)
  const said = { out: [] as string[], err: [] as string[] }
  const io: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd: r, env, fetch: s.f as typeof fetch, reader: { fetchImpl: s.f as never, lookup: async () => ['93.184.216.34'] } }
  const code = await run(['record', 'tidepool', ...args, ...(names !== undefined ? ['--names', 'names.txt'] : [])], io)
  return { code, said, all: [...said.out, ...said.err].join('\n'), text: () => readFileSync(join(r, 'portals', 'tidepool.yaml'), 'utf8'), files: () => readdirSync(join(r, 'portals')).sort(), s }
}
const shown = (out: string[]) => JSON.parse(out.find(l => l.startsWith('{'))!)
const KEY = (k: string) => `at://${DID}/${PUB}/${k}`

describe('portals record <name>, with no flag: it only shows (a)', () => {
  it('the record, the account, the server, and that it creates one; nothing is written and no password is asked', async () => {
    const r = await record(FILE(), [], standIn(), {})
    expect(r.code, r.all).toBe(0)
    expect(shown(r.said.out)).toEqual(publicationOf(parseWallConfig(FILE(), 'tidepool'))!)
    expect(r.all).toContain(DID)
    expect(r.all).toContain(PDS)
    expect(r.all).toMatch(/creat/)
    expect(r.all).toMatch(/nothing is (written|sent)/)
    expect(r.s.wrote()).toEqual([])
    expect(r.s.calls.map(c => c.what)).not.toContain('com.atproto.server.createSession')
    expect(r.text()).toBe(FILE())
  })
  it('a file that keeps its address: it updates when the record there differs, and says unchanged when it is the same', async () => {
    const kept = FILE({ publication: KEY('3lbq2xyzab2cd') })
    const same = await record(kept, [], standIn({ held: { '3lbq2xyzab2cd': publicationOf(parseWallConfig(kept, 'tidepool'))! } }))
    expect(same.code, same.all).toBe(0)
    expect(same.all).toMatch(/unchanged/)
    const differs = await record(kept, [], standIn({ held: { '3lbq2xyzab2cd': { $type: PUB, url: 'https://tidepool.example', name: 'An older title', preferences: { showInDiscover: true } } } }))
    expect(differs.all).toMatch(/updat/)
    expect(differs.all).toContain(KEY('3lbq2xyzab2cd'))
    expect(differs.s.wrote()).toEqual([])
  })
  it('publish is not changed: it still refuses without --dry-run, and its dry run prints the record as before', async () => {
    const r = mkdtempSync(join(tmpdir(), 'portals-record-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), FILE({ about: null }))
    const said: string[] = []
    const io: Io = { out: l => said.push(l), err: l => said.push(l), cwd: r }
    expect(await run(['publish', 'tidepool'], io)).toBe(1)
    expect(said.join('\n')).toMatch(/nothing is sent anywhere/)
    said.length = 0
    expect(await run(['--help'], io)).toBe(0)
    expect(said.join('\n')).toMatch(/portals record <name> \[--apply\]/)
  })
})

describe('refused with a plain sentence, before anything is sent (b)', () => {
  const refused = async (file: string, why: RegExp, names?: string) => {
    for (const args of [[], ['--apply']]) {
      const r = await record(file, args, standIn(), { ATPROTO_APP_PASSWORD: PW }, names)
      expect(r.code, r.all).toBe(1)
      expect(r.said.err.join('\n')).toMatch(why)
      expect(r.s.wrote()).toEqual([])
      expect(r.s.calls.map(c => c.what)).not.toContain('com.atproto.server.createSession')
      expect(r.text()).toBe(file)
    }
  }
  it('a members\' portal', () => refused(FILE({ audience: 'members' }), /members/))
  it('a page that is built as a preview only', () => refused(FILE({ read: true }), /preview/))
  it('a file with no publish.url', () => refused(FILE({ url: null }), /publish/))
  it('a file with no account to write to', () => refused(FILE({ about: null }), /account/))
  it('a record whose text the names list refuses, never saying the name', async () => {
    await refused(FILE({ title: 'Marisol Quintero\'s garden' }), /names list/, 'Marisol Quintero\n')
    const r = await record(FILE({ title: 'Marisol Quintero\'s garden' }), ['--apply'], standIn(), { ATPROTO_APP_PASSWORD: PW }, 'Marisol Quintero\n')
    expect(r.said.err.join('\n')).not.toContain('Marisol')
  })
})

describe('sign-in: an app password from the environment only (c)', () => {
  it('none: says not signed in, exits non-zero, and contacts nothing', async () => {
    const s = standIn()
    const r = await record(FILE(), ['--apply'], s, {})
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toMatch(/not signed in/)
    expect(r.said.err.join('\n')).toContain('ATPROTO_APP_PASSWORD')
    expect(s.calls).toEqual([])
    expect(r.text()).toBe(FILE())
  })
  it('the identifier is the file\'s account; the server is the one its DID document names', async () => {
    const r = await record(FILE(), ['--apply'])
    expect(r.code, r.all).toBe(0)
    const session = r.s.calls.find(c => c.what === 'com.atproto.server.createSession')!
    expect(session.body!.identifier).toBe(DID)
    expect(r.s.calls[0]!.what).toBe('did')
  })
  it('the password is never printed: not on success, not when the server refuses it', async () => {
    const ok = await record(FILE(), ['--apply'])
    expect(ok.all).not.toContain(PW)
    const wrong = await record(FILE(), ['--apply'], standIn({ password: 'another-one' }))
    expect(wrong.code).toBe(1)
    expect(wrong.said.err.join('\n')).toMatch(/sign/)
    expect(wrong.all).not.toContain(PW)
    expect(wrong.s.wrote()).toEqual([])
    expect(wrong.text()).toBe(FILE())
  })
  it('an empty ATPROTO_APP_PASSWORD is none: not signed in', async () => {
    const r = await record(FILE(), ['--apply'], standIn(), { ATPROTO_APP_PASSWORD: '' })
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toMatch(/not signed in/)
  })
  it('signed in as another account than the file\'s: refused, nothing written', async () => {
    const r = await record(FILE(), ['--apply'], standIn({ sessionDid: OTHER }))
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain(OTHER)
    expect(r.s.wrote()).toEqual([])
  })
})

describe('the first write and the later ones (d), read back (e)', () => {
  it('first: createRecord at a TID key, the address kept in the file as publication:, and said', async () => {
    const r = await record(FILE(), ['--apply'])
    expect(r.code, r.all).toBe(0)
    const made = r.s.wrote()
    expect(made.map(c => c.what)).toEqual(['com.atproto.repo.createRecord'])
    expect(made[0]!.body!.rkey).toMatch(/^[2-7a-j][2-7a-z]{12}$/)
    expect(made[0]!.body!.record).toEqual(publicationOf(parseWallConfig(FILE(), 'tidepool'))!)
    const uri = KEY(String(made[0]!.body!.rkey))
    expect(uri).toMatch(KEPT_URI)
    expect(parseWallConfig(r.text(), 'tidepool').publication).toBe(uri)
    expect(r.text().startsWith(FILE())).toBe(true)
    expect(r.all).toContain(uri)
  })
  it('later, the same record: unchanged, and nothing written', async () => {
    const kept = FILE({ publication: KEY('3lbq2xyzab2cd') })
    const s = standIn({ held: { '3lbq2xyzab2cd': publicationOf(parseWallConfig(kept, 'tidepool'))! } })
    const r = await record(kept, ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(r.all).toMatch(/unchanged/)
    expect(s.wrote()).toEqual([])
    expect(r.text()).toBe(kept)
  })
  it('later, a changed title: putRecord at the kept key, swapping the record read', async () => {
    const kept = FILE({ title: 'Tidepool Gardens and Nets', publication: KEY('3lbq2xyzab2cd') })
    const s = standIn({ held: { '3lbq2xyzab2cd': publicationOf(parseWallConfig(FILE({ publication: KEY('3lbq2xyzab2cd') }), 'tidepool'))! } })
    const r = await record(kept, ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(s.wrote().map(c => [c.what, c.body!.rkey, c.body!.swapRecord])).toEqual([['com.atproto.repo.putRecord', '3lbq2xyzab2cd', 'cid-held-3lbq2xyzab2cd']])
    expect((s.records.get('3lbq2xyzab2cd')!.value as { name: string }).name).toBe('Tidepool Gardens and Nets')
    expect(r.all).toMatch(/updated/)
    expect(r.text()).toBe(kept)
  })
  it('a kept address on another account than the one signed in: refused, nothing written', async () => {
    // the file names its account by handle, so the file's own rule cannot see the kept address is another account's
    const kept = FILE({ about: 'tidepool.example', publication: `at://${OTHER}/${PUB}/3lbq2xyzab2cd` })
    const r = await record(kept, ['--apply'])
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain(OTHER)
    expect(r.s.wrote()).toEqual([])
  })
  it('after a write the record is read back; a difference is a failure, said plainly', async () => {
    const r = await record(FILE(), ['--apply'], standIn({ corrupt: true }))
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toMatch(/read back/)
    const after = r.s.calls.map(c => c.what)
    expect(after.lastIndexOf('com.atproto.repo.getRecord')).toBeGreaterThan(after.indexOf('com.atproto.repo.createRecord'))
  })
})

describe('listed: false, and the proof file (f, g)', () => {
  it('listed: false is sent as showInDiscover false, and the record is still written', async () => {
    const r = await record(FILE({ listed: false }), ['--apply'])
    expect(r.code, r.all).toBe(0)
    expect((r.s.wrote()[0]!.body!.record as { preferences: { showInDiscover: boolean } }).preferences.showInDiscover).toBe(false)
  })
  it('after a write: where the proof file must answer, and that the next public build writes it at a domain\'s root; the site is not fetched', async () => {
    const r = await record(FILE(), ['--apply'])
    expect(r.all).toContain(`https://tidepool.example/.well-known/${PUB}`)
    expect(r.all).toMatch(/next public build/)
    expect(r.s.calls.filter(c => c.what !== 'handle').every(c => c.what === 'did' || c.what.startsWith('com.atproto.'))).toBe(true)
  })
  it('a page below a path: the proof file is served from the domain\'s root, outside the build', async () => {
    const r = await record(FILE({ url: 'https://tidepool.example/commons' }), ['--apply'])
    expect(r.code, r.all).toBe(0)
    expect(r.all).toContain(`https://tidepool.example/.well-known/${PUB}/commons`)
    expect(r.all).toMatch(/outside this folder/)
  })
})

/** 0.4.6, p7D's read at 21d312c5 ('MY READ OF 0.4.6 AT 21d312c5'): F1, an update keeps every field the engine does not
 *  make, and judges 'unchanged' on the engine's own; F2, the session is closed after the read-back or a failure. */
const HELD_MORE = (title = 'An older title') => ({ $type: PUB, url: 'https://tidepool.example', name: title, description: 'What the tidepool keeps.', icon: { $type: 'blob', ref: { $link: 'bafkreistandinicon' }, mimeType: 'image/png', size: 2048 }, basicTheme: { $type: 'site.standard.theme.basic', background: { r: 1, g: 2, b: 3 } }, labels: { $type: 'com.atproto.label.defs#selfLabels', values: [] }, preferences: { showInDiscover: true, greeting: 'kept' } })
const KEPT = FILE({ publication: KEY('3lbq2xyzab2cd') })

describe('an update keeps what the engine does not make (F1)', () => {
  it('a record made elsewhere: only url, name, description and showInDiscover are replaced; every other field is sent as read', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': HELD_MORE() } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    const sent = s.wrote()[0]!.body!.record as Record<string, unknown>
    expect(sent).toEqual({ ...HELD_MORE('Tidepool Gardens'), preferences: { showInDiscover: true, greeting: 'kept' } })
    expect(s.records.get('3lbq2xyzab2cd')!.value).toEqual(sent)
  })
  it('the same engine fields with others beside them: unchanged, nothing written', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': HELD_MORE('Tidepool Gardens') } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(r.all).toMatch(/unchanged/)
    expect(s.wrote()).toEqual([])
  })
  it('listed: false changes showInDiscover alone; the other preferences stay', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': HELD_MORE('Tidepool Gardens') } })
    const r = await record(FILE({ listed: false, publication: KEY('3lbq2xyzab2cd') }), ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect((s.wrote()[0]!.body!.record as { preferences: object }).preferences).toEqual({ showInDiscover: false, greeting: 'kept' })
  })
  it('the show names the fields it keeps as they are', async () => {
    const r = await record(KEPT, [], standIn({ held: { '3lbq2xyzab2cd': HELD_MORE() } }))
    expect(r.code, r.all).toBe(0)
    const line = r.said.out.find(l => /kept as/.test(l)) ?? ''
    for (const k of ['icon', 'basicTheme', 'labels', 'preferences.greeting']) expect(line).toContain(k)
    expect(r.s.wrote()).toEqual([])
  })
  it('a record at the kept address that is not a publication is refused, nothing written', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': { $type: 'site.standard.document', site: 'https://tidepool.example', title: 'A post', publishedAt: '2026-12-01T00:00:00.000Z' } } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain('site.standard.document')
    expect(s.wrote()).toEqual([])
  })
})

describe('the session is closed (F2)', () => {
  const closes = (s: ReturnType<typeof standIn>) => s.calls.filter(c => c.what === 'com.atproto.server.deleteSession').length
  it('after the read-back, last', async () => {
    const s = standIn()
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(closes(s)).toBe(1)
    expect(s.calls.at(-1)!.what).toBe('com.atproto.server.deleteSession')
  })
  it('after a failure once signed in', async () => {
    const s = standIn({ corrupt: true })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code).toBe(1)
    expect(closes(s)).toBe(1)
  })
  it('a session that cannot be closed is said in one line, and the exit code is the write\'s', async () => {
    const s = standIn({ closeFails: true })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(r.all.split('\n').filter(l => /session/.test(l) && /clos/.test(l))).toHaveLength(1)
  })
  it('neither token is ever said', async () => {
    for (const s of [standIn(), standIn({ corrupt: true }), standIn({ closeFails: true })]) {
      const r = await record(FILE(), ['--apply'], s)
      expect(r.all).not.toContain('stand-in-session')
      expect(r.all).not.toContain('stand-in-refresh')
    }
  })
  it('no session is opened, so none is closed, when nothing is written', async () => {
    const kept = FILE({ publication: KEY('3lbq2xyzab2cd') })
    const s = standIn({ held: { '3lbq2xyzab2cd': publicationOf(parseWallConfig(kept, 'tidepool'))! } })
    await record(kept, ['--apply'], s)
    expect(s.calls.map(c => c.what)).not.toContain('com.atproto.server.createSession')
    expect(closes(s)).toBe(0)
  })
})

/** 0.4.6, p7D's read at f855c081 ('0.4.6 AT f855c081, THE CURES READ BY ME'): F3, the kept address may be another
 *  publication of the group's (its blog). The engine cannot know which was meant: an update whose read url is not the
 *  file's kept address is refused, nothing written, unless --moved says the portal changed its address. */
const BLOG = (url = 'https://blog.tidepool.example') => ({ ...HELD_MORE('Tidepool Notes'), url })

describe('a kept address that is another publication of the group (F3)', () => {
  it('--apply refuses, before signing in: the record is for the other address, and nothing is written', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': BLOG() } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code).toBe(1)
    const err = r.said.err.join('\n')
    expect(err).toContain('https://blog.tidepool.example')
    expect(err).toContain('https://tidepool.example')
    expect(err).toContain('--moved')
    expect(s.wrote()).toEqual([])
    expect(s.calls.map(c => c.what)).not.toContain('com.atproto.server.createSession')
    expect(s.records.get('3lbq2xyzab2cd')!.value).toEqual(BLOG())
  })
  it('the show says it in one sentence, sends nothing', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': BLOG() } })
    const r = await record(KEPT, [], s)
    expect(r.code, r.all).toBe(0)
    const line = r.said.out.find(l => l.includes('https://blog.tidepool.example')) ?? ''
    expect(line).toMatch(/move it to https:\/\/tidepool\.example/)
    expect(line).toContain('--moved')
    expect(s.wrote()).toEqual([])
  })
  it('--apply --moved writes, and the done line says the address was moved from the other', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': BLOG() } })
    const r = await record(KEPT, ['--apply', '--moved'], s)
    expect(r.code, r.all).toBe(0)
    expect((s.wrote()[0]!.body!.record as { url: string }).url).toBe('https://tidepool.example')
    expect(r.said.out.join('\n')).toMatch(/moved from https:\/\/blog\.tidepool\.example/)
  })
  it('a trailing slash or a host in capitals is the same address: not refused', async () => {
    for (const url of ['https://tidepool.example/', 'https://TidePool.Example']) {
      const s = standIn({ held: { '3lbq2xyzab2cd': BLOG(url) } })
      const r = await record(KEPT, ['--apply'], s)
      expect(r.code, `${url}\n${r.all}`).toBe(0)
      expect(r.all).not.toMatch(/--moved/)
    }
  })
  it('the same address with another name is an ordinary update', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': BLOG('https://tidepool.example') } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect((s.wrote()[0]!.body!.record as { name: string }).name).toBe('Tidepool Gardens')
    expect(r.all).not.toMatch(/moved/)
  })
  it('a url read that is not a web address is another address too: refused without --moved', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': BLOG('not an address') } })
    const r = await record(KEPT, ['--apply'], s)
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain('--moved')
    expect(s.wrote()).toEqual([])
  })
  it('--moved is in the usage, beside --apply', async () => {
    const r = await record(KEPT, ['--help'])
    expect(r.all).toContain('portals record <name> [--apply] [--moved]')
  })
})

/** The same cure round (p7D, "0.4.6, p7C'S READ"): W1's copied file, W2, H, the file write, the again plan, the wording. */
describe('the cure round of p7C\'s read', () => {
  it('W1: a file copied with its publication: line (another portal\'s record) is refused without --moved', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': HELD_MORE('Tidepool Gardens') } })
    const r = await record(FILE({ url: 'https://market.tidepool.example', publication: KEY('3lbq2xyzab2cd') }), ['--apply'], s)
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain('https://tidepool.example')
    expect(s.wrote()).toEqual([])
  })
  it('W2: a create whose answer is lost names the address tried and says to look at the account first', async () => {
    const s = standIn({ createLost: true })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code).toBe(1)
    const err = r.said.err.join('\n')
    expect(err).toMatch(/at:\/\/did:plc:[a-z2-7]{24}\/site\.standard\.publication\/[a-z2-7]{13}/)
    expect(err).toMatch(/look at the account/)
  })
  it('H: a handle whose DID does not name it back is refused before any sign-in, with the sentence to give the DID', async () => {
    const s = standIn({ aka: ['at://someone-else.example'] })
    const r = await record(FILE({ about: 'tidepool.example' }), ['--apply'], s)
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toMatch(/give the account's DID in about:/)
    expect(s.calls.map(c => c.what)).not.toContain('com.atproto.server.createSession')
  })
  it('H: a handle its DID names back signs in and writes', async () => {
    const s = standIn()
    const r = await record(FILE({ about: 'tidepool.example' }), ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(s.wrote()).toHaveLength(1)
  })
  it('the file write: an edit made while the record is written is kept; the file is not written, the address is said', async () => {
    const s = standIn({ editDuringWrite: '# an edit made meanwhile\n' })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code).toBe(1)
    expect(r.text()).toBe(FILE() + '# an edit made meanwhile\n')
    const err = r.said.err.join('\n')
    expect(err).toMatch(/publication: "at:\/\/did:plc:[a-z2-7]{24}\/site\.standard\.publication\/[a-z2-7]{13}"/)
    expect(err).toMatch(/changed/)
  })
  it('the file write leaves no other file beside the portal\'s', async () => {
    const s = standIn()
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code, r.all).toBe(0)
    expect(r.files()).toEqual(['tidepool.yaml'])
  })
  it('the again plan: the show says the account holds nothing there, and to take the line out if the group deleted it', async () => {
    const r = await record(KEPT, [], standIn())
    expect(r.code, r.all).toBe(0)
    expect(r.said.out.join('\n')).toContain('the account holds no record at the kept address: --apply writes it again; take publication: out of the file if the group deleted it')
  })
  it('show mode says nothing is written', async () => {
    const r = await record(FILE(), [], standIn())
    expect(r.code, r.all).toBe(0)
    expect(r.said.out.join('\n')).toMatch(/nothing is written: portals record tidepool --apply/)
    expect(r.said.out.join('\n')).not.toMatch(/nothing is sent:/)
  })
})

/** 0.4.7's record leads from the second read of 0.4.6 (docs: READ-0.4.6-record.md, "Second pass"), ruled by p7D ("p7W's
 *  THREE LEADS ON 0.4.8, RULED": into 0.4.9). W2's sentence says what to do if the record is there; the wrong-account
 *  refusal is one sentence that does not contradict itself; --moved stays a bare switch. (The temp file left beside the
 *  portal's when its write fails: v2.recordfile.test.ts.) */
describe('the record leads of the second read (0.4.9)', () => {
  it('W2: the sentence also says, if the record is there, to add publication: with the address tried to the portal\'s file', async () => {
    const s = standIn({ createLost: true })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code).toBe(1)
    const tried = KEY(String(s.wrote()[0]!.body!.rkey)), err = r.said.err.join('\n')
    expect(err).toContain(`The record was being created at ${tried}: look at the account for it before running this again, so that it is not made twice; if it is there, add publication: "${tried}" to portals/tidepool.yaml, so that the next run updates it`)
    expect(r.text()).toBe(FILE())
  })
  it('the wrong-account refusal is one sentence, said before any write, with nothing about a record being created', async () => {
    const s = standIn({ sessionDid: OTHER })
    const r = await record(FILE(), ['--apply'], s)
    expect(r.code).toBe(1)
    expect(s.wrote()).toEqual([])
    expect(r.said.err).toEqual([`signed in as ${OTHER}, another account than ${DID}, which the file names: nothing was written`])
  })
  it('--moved takes no value: a word after it is not an address it approves, and the line is refused before anything is contacted', async () => {
    const s = standIn({ held: { '3lbq2xyzab2cd': { ...HELD_MORE(), url: 'https://blog.tidepool.example' } } })
    const r = await record(KEPT, ['--apply', '--moved', 'https://blog.tidepool.example'], s)
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toMatch(/unexpected argument "https:\/\/blog\.tidepool\.example"/)
    expect(s.calls).toEqual([])
  })
})
