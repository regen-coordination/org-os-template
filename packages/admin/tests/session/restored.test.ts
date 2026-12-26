import { createHash, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { main as houseBackup } from '../../scripts/house-backup.ts'
import { backup, createKey } from '../../server/private/backup.ts'
import { dropSingleUse, endSessionsBefore } from '../../server/private/store.ts'
import { FLOW_COOKIE } from '../../server/session/atproto.ts'
import { recordingMailer } from '../../server/session/mail.ts'
import { emailKey } from '../../lib/session-token.mjs'
import { createSession, HOSTED_SESSION_COOKIE } from '../../server/session/sessions.ts'
import { ANA, BEN, cleanHouses, connect, HUB, later, MADE, pkce, redeem, refresh, say, signedIn, startHouse, toConsent, type House } from '../agents/house.ts'

// A backup put back (0.7.10): it holds the sessions of its day, also those signed out since. A restore writes its time into
// the file, and the house refuses every session begun before it, so everyone signs in once more.
const dirs: string[] = []
afterEach(async () => { await cleanHouses(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
const signedInAs = async (b: { go(m: string, u: string): Promise<{ json: any }> }) => { const s = (await b.go('GET', '/api/session')).json; return s.signedIn ? s.person.id : null }
const WALLET = 'eip155:1:0x00000000000000000000000000000000000000a1'

async function restored(h: House, before: (file: string) => void = () => {}, between: () => Promise<void> = async () => {}): Promise<string[]> {
  const d = mkdtempSync(join(tmpdir(), 'rs-backup-')); dirs.push(d); const keyFile = join(d, 'key'); createKey(keyFile); const said: string[] = []
  const made = await backup(h.running.privateStore!, { dir: join(d, 'out'), keyFile, now: new Date() })
  await between()
  await h.stopped(async () => {
    expect(await houseBackup(['restore', made.file], { repo: h.repo, out: t => said.push(t), err: t => said.push(t), env: { ORG_OS_PRIVATE_DIR: h.env.ORG_OS_PRIVATE_DIR!, ORG_OS_BACKUP_KEY_FILE: keyFile } })).toBe(0)
    before(join(h.env.ORG_OS_PRIVATE_DIR!, 'house.db'))
  })
  return said
}

describe('after a restore', () => {
  it.each(['with the agents\' sign-in on', 'with it off'])('%s: a session open at the backup is over, one signed out since stays over, and a new one works', async how => {
    const h = await startHouse(how.endsWith('off') ? { agents: null } : {}), open = await h.browser(ANA), out = await h.browser(BEN), copy = await h.browser(BEN)
    const cookie = [...out.jar], keep = () => { copy.jar.clear(); for (const [k, v] of cookie) copy.jar.set(k, v) } // somebody kept the cookie, whatever the house says to do with it
    keep()
    expect([await signedInAs(open), await signedInAs(copy)]).toEqual([ANA.id, BEN.id])
    const said = await restored(h, undefined, async () => { expect((await out.go('DELETE', '/api/session', { headers: { origin: HUB } })).status).toBeLessThan(300); expect(await signedInAs(copy)).toBeNull() })
    keep(); expect({ open: await signedInAs(open), signedOutSince: await signedInAs(copy) }).toEqual({ open: null, signedOutSince: null })
    later(1); const fresh = await h.browser(ANA); expect(await signedInAs(fresh)).toBe(ANA.id)
    await h.restart(); expect([await signedInAs(fresh), await signedInAs(open)]).toEqual([ANA.id, null]); keep(); expect(await signedInAs(copy)).toBeNull() // and it stays so
    expect(said.join('\n')).toContain('Everyone signs in again.')
  })
  it('a wallet\'s session too, and one that would be renewed: its next request does not bring it back', async () => {
    const h = await startHouse(), store = h.running.privateStore!, { token } = await createSession(store, WALLET, () => new Date()), b = await h.browser(ANA)
    const wallet = async () => (await h.call('GET', '/api/session', { headers: { cookie: `${HOSTED_SESSION_COOKIE}=${token}` } })).json.signedIn
    expect(await wallet()).toBe(true); await restored(h); expect(await wallet()).toBe(false)
    later(13 * 3600); const r = await b.go('GET', '/api/session'); expect(r.json.signedIn).toBe(false); expect(r.cookies.join()).not.toMatch(/org_session_test=[^;]{20}/)
    expect((await b.go('GET', '/agents/authorize?x=1')).status).not.toBe(200)
  })
  it('it is in the file before any house has opened it, and the Roles loaded afterwards do not take it out', async () => {
    const h = await startHouse(), b = await h.browser(ANA), t0 = Math.floor(Date.now() / 1000) * 1000; let kept = ''
    await restored(h, file => { const db = new DatabaseSync(file, { readOnly: true }); try { kept = (db.prepare("SELECT v FROM roles_meta WHERE k = 'sessions_from'").get() as { v: string }).v } finally { db.close() } })
    expect(Date.parse(kept)).toBeGreaterThanOrEqual(t0); expect(Date.parse(kept)).toBeLessThanOrEqual(Date.now() + 1000)
    await h.load(ANA, BEN); expect(await signedInAs(b)).toBeNull(); later(1); expect(await signedInAs(await h.browser(ANA))).toBe(ANA.id)
  })
  it('a backup so old that its file has no place for it yet: it is made', () => {
    const db = new DatabaseSync(':memory:'); endSessionsBefore(db, new Date('2026-12-26T10:00:00.001Z')); endSessionsBefore(db, new Date('2026-12-26T12:00:00.000Z')) // and a second restore moves it on
    expect(db.prepare('SELECT k, v FROM roles_meta').all().map(r => ({ ...r }))).toEqual([{ k: 'sessions_from', v: '2026-12-26T12:00:00.000Z' }])
  })
  it('one begun in the restore\'s own second is refused, since it may be from just before; a second later is new', async () => {
    const h = await startHouse(); later(1.5 - (Date.now() % 1000) / 1000) // the clock stands at half a second
    const before = await h.browser(ANA); await restored(h); expect(await signedInAs(before)).toBeNull()
    expect(await signedInAs(await h.browser(ANA))).toBeNull(); later(0.6); expect(await signedInAs(await h.browser(ANA))).toBe(ANA.id)
  })
})

// Ruling 8: nothing that works once, or for a short time, works from a backup. Each kind twice: one used since the backup,
// one never used. A use answers whether it was taken.
const mail = recordingMailer(), MAIL = 'ana@example.org', EC = () => ({ ...generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }), kid: 'k1' }), ATPROTO = { HOUSE_ATPROTO_PRIVATE_JWK: JSON.stringify(EC()) }
type Use = () => Promise<boolean>
let n = 0
const ONCE: Record<string, (h: House) => Promise<Use>> = {
  'an emailed sign-in link': async h => {
    await h.running.privateStore!.replaceRoles({ roles_version: '2026-12-26', people: [{ ...ANA, email_keys: [emailKey(MAIL, h.env.HOUSE_EMAIL_PEPPER!)] }] })
    const had = mail.sent.length; expect((await h.call('POST', '/api/session/email', { json: { email: MAIL }, headers: { origin: HUB } })).status).toBe(202)
    await expect.poll(() => mail.sent.length).toBe(had + 1)
    const token = /token=([\w-]+)/.exec(JSON.stringify(mail.sent.at(-1)))![1]
    return async () => (await h.call('POST', '/api/session/link', { json: { token }, headers: { origin: HUB } })).status === 200
  },
  'a sign-in under way with an account': async h => {
    // As the start leaves it. The return says the person refused, so the client takes the state up and asks nobody anything.
    const flow = `flow-${++n}`, state = `state-${n}`, appState = JSON.stringify({ purpose: 'sign-in', node: null, by: null, flow: createHash('sha256').update(flow).digest('base64url'), return: null })
    await h.running.privateStore!.oauthStores().stateStore.set(state, { iss: 'https://auth.example.org', appState, verifier: 'v', authMethod: { method: 'none' }, dpopJwk: EC() } as never)
    return async () => {
      const { text } = await h.call('GET', `/api/session/atproto/callback?state=${state}&error=access_denied&iss=https%3A%2F%2Fauth.example.org`, { headers: { cookie: `${FLOW_COOKIE}=${flow}` } })
      expect(text).toMatch(/did not complete|was not started here/); return text.includes('did not complete')
    }
  },
  'an agent\'s sign-in waiting for its answer': async h => {
    const b = await h.browser(ANA), s = await toConsent(b, { ...MADE, code_challenge: pkce().challenge }); expect(s.at).toBeTruthy()
    return async () => {
      for (const [k, v] of (await h.browser(ANA)).jar) b.jar.set(k, v) // signed in again, in the same browser
      const ticket = /name="ticket" value="([^"]+)"/.exec((await b.go('GET', s.at!)).text)?.[1]
      return ticket !== undefined && (await say(b, { at: s.at, ticket })).code !== ''
    }
  },
  'an agent\'s code': async h => { const c = await connect(await h.browser(ANA)); expect(c.code).toBeTruthy(); return async () => (await redeem(h, c)).status === 200 },
  'an agent\'s refresh token': async h => { const { tokens } = await signedIn(h); return async () => (await refresh(h, tokens.refresh_token)).status === 200 },
}
describe('what works once, after a restore', () => {
  it.each(Object.keys(ONCE))('%s that was in the backup does not work, whether it was used since or not', async kind => {
    const h = await startHouse({ env: ATPROTO, options: { mailer: mail } }), used = await ONCE[kind]!(h), unused = await ONCE[kind]!(h)
    await restored(h, undefined, async () => { expect(await used()).toBe(true); if (!kind.endsWith('refresh token')) expect(await used()).toBe(false) }) // a refresh token has its minute (Ruling 7)
    later(1); expect({ used: await used(), unused: await unused() }).toEqual({ used: false, unused: false })
    expect(await (await ONCE[kind]!(h))()).toBe(true) // and a new one does
  })
  it('an account\'s own tokens, kept for the seconds of a sign-in, are not put back; the command names every kind', async () => {
    const h = await startHouse(), did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'; await h.running.privateStore!.oauthStores().sessionStore.set(did, { tokenSet: {} } as never)
    const said = await restored(h); expect(await h.running.privateStore!.oauthStores().sessionStore.get(did)).toBeUndefined()
    expect(said[1]).toBe('Everyone signs in again.\nNothing that works once was put back: emailed sign-in links, sign-ins under way with a Bluesky or Certified account, agents\' sign-ins under way, their codes and their refresh tokens.\nLoad the Roles again before you start the house. Accounts unlinked since this backup are linked again.')
  })
  it('every table of the store is judged: a new one that holds something for one use, or a short time, fails here until it is', async () => {
    const h = await startHouse(), DROPPED = ['sign_in_links', 'oauth_state', 'oauth_sessions', 'agent_items'], ENDED = ['sessions', 'agent_connections'] // ENDED: kept as a record, and refused
    // The org's own data and people's own work: used as often as one likes, and never a way in. `staged`, `pending` and
    // `applied` are proposals' parts: git's ledger says what is open, and the start settles them by it.
    const DATA = ['account_links', 'agent_clients', 'applied', 'collections', 'comments', 'drafts', 'email_keys', 'fields', 'history', 'mentions', 'network_entries', 'network_guests', 'notifications', 'pending', 'reads', 'records', 'roles', 'roles_meta', 'staged', 'view_state']
    let tables: string[] = [], left: number[] = []
    await signedIn(h); await ONCE['a sign-in under way with an account']!(h)
    await restored(h, file => { const db = new DatabaseSync(file, { readOnly: true }); try {
      tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(t => t.name)
      left = DROPPED.map(t => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n)
    } finally { db.close() } })
    expect(tables).toEqual([...DROPPED, ...ENDED, ...DATA].sort()); expect(left).toEqual([0, 0, 0, 0])
  })
  it('a backup from before some of these were kept: nothing to drop, and no failure', () => {
    const db = new DatabaseSync(':memory:'); dropSingleUse(db); expect(db.prepare('SELECT count(*) AS n FROM sqlite_master').get()).toEqual({ n: 0 })
  })
})
