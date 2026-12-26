import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CONSENT_PREFIX, METADATA_PATH, ROUTES } from '../../server/agents/provider.ts'
import { statedName } from '../../server/agents/pages.ts'
import { CONNECTIONS_MAX } from '../../server/agents/rows.ts'
import { AGENTS_YAML, ANA, authorizeUrl, BEN, cleanHouses, connect, connectionsOf, HUB, later, MADE, pkce, redeem, refresh, say, signedIn, startHouse, toConsent, type Browser, type House } from './house.ts'

// The walls between a person, an agent and everybody else (0.7.10, Ruling 10).
afterEach(cleanHouses)
const Q = () => ({ ...MADE, code_challenge: pkce().challenge })
const post = (b: Browser, at: string, form: Record<string, string>) => b.go('POST', at, { form, headers: { origin: HUB } })
const ticketIn = (html: string) => /name="ticket" value="([^"]+)"/.exec(html)?.[1] ?? ''
const db = async (h: House) => ((await h.running.privateStore!.agentRows()) as unknown as { db: { prepare(s: string): { all(...a: unknown[]): Record<string, unknown>[] } } }).db

describe('a yes the person meant', () => {
  it('needs the box ticked: without it the page comes again, nothing is ended and nothing goes to the agent', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()); later(10)
    for (const form of [{} as Record<string, string>, { mine: '' }, { mine: 'no' }, { mine: 'on' }]) { const r = await post(b, s.at!, { ticket: s.ticket, answer: 'yes', ...form }); expect([r.status, r.headers.location]).toEqual([200, undefined]); expect(r.text).toContain('the box was not ticked'); expect(ticketIn(r.text)).not.toBe('') }
    expect(await db(h).then(d => d.prepare('SELECT id FROM agent_connections').all())).toEqual([])
    expect((await say(b, s)).code).not.toBe('')
  })
  it('sooner than two seconds after the page was served it is not taken: the page again, and its own two seconds', async () => {
    const h = await startHouse(), b = await h.browser(); later(0); const s = await toConsent(b, Q()), yes = (ticket: string) => post(b, s.at!, { ticket, answer: 'yes', mine: 'yes' })
    let r = await yes(s.ticket); expect([r.status, r.headers.location]).toEqual([200, undefined]); expect(r.text).toContain('Nothing was sent')
    later(1.9); r = await yes(s.ticket); expect(r.status).toBe(200); const again = ticketIn(r.text); expect(again).not.toBe(s.ticket)
    later(0.2); expect((await yes(again)).status).toBe(200) // the page that came again is as new as any
    later(-60); expect((await yes(again)).status).toBe(200) // the clock was put back
    expect(await db(h).then(d => d.prepare('SELECT id FROM agent_connections').all())).toEqual([])
    later(65); r = await yes(again); expect(r.status).toBe(303)
  })
  it('the time is the house\'s, not the form\'s: one written into the ticket is a forged ticket', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()), [, mac] = s.ticket.split('.')
    for (const t of [`${(Date.now() - 9000).toString(36)}.${mac}`, `0.${mac}`, `.${mac}`, mac!, 'x', '']) expect((await post(b, s.at!, { ticket: t, answer: 'yes', mine: 'yes' })).status).toBe(403)
  })
  it('a No needs neither', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()); expect((await say(b, s, 'no')).to!.searchParams.get('error')).toBe('access_denied')
  })
  it('the page: the box in its words, the form a second late whatever the person has set for movement, and nothing an address can scroll to', async () => {
    const h = await startHouse(), { page } = await toConsent(await h.browser(), Q()), html = page!.text, style = /<style>([^]*)<\/style>/.exec(html)![1]!
    expect(html).toMatch(/<label><input type="checkbox" name="mine" value="yes" required> I started this myself, just now\.<\/label>/); expect(html).toMatch(/<button name="answer" value="no" formnovalidate>/)
    expect(style).toMatch(/form\{[^}]*animation:late 1s/); expect(style).toContain('@keyframes late{from,to{visibility:hidden}}'); expect(style).not.toContain('prefers-reduced-motion')
    expect(html).not.toMatch(/\sid=|<a[\s>]|autofocus|checked/); expect(page!.headers['document-policy']).toBe('force-load-at-top')
  })
})

describe('a name', () => {
  const Z = String.fromCodePoint
  it.each([
    ['Claude”. Approved by this house. “', "Claude'. Approved by this house. '"], ['a"b\u00abc\u00bbd\u201ee\u201ff\u2033g\uff02h\u301di\u275ej\u02eek\u05f4l', "a'b'c'd'e'f'g'h'i'j'k'l"], [`a${Z(0x1f676)}b`, "a'b"], ["a''b\u2019\u2019c", "a'b'c"],
    ['Cl\u200baude', 'Claude'], ['a\u202egpj.exe', 'agpj.exe'], ['\u2066a\u2069\ufeff', 'a'], ['a\nb\tc', 'a b c'],
    ['\u3164', ''], ['\u2800\u2800', ''], ['\u3164 \u2800\u115f\uffa0', ''], ['\u0301', ''], [' \u00a0\u2003', ''], ['\u034f\ufe0f', ''], ['Agent \u3164\u3164 2', 'Agent 2'], ['助手 é', '助手 é'], ["Ana's agent", "Ana's agent"],
  ])('%j is shown as %j', (said, shown) => { expect(statedName(said)).toBe(shown) })
  it('of blank-looking letters is none, on the page and in the list', async () => {
    const h = await startHouse(), b = await h.browser(), reg = (await h.call('POST', '/agents/register', { json: { client_name: '\u3164\u2800', redirect_uris: ['https://a.example.com/cb'] } })).json, q = { client_id: reg.client_id, redirect_uri: 'https://a.example.com/cb' }
    const c = await connect(b, q); expect(c.page!.text).toContain('It gives no name.'); await redeem(h, c, q); expect((await b.go('GET', '/api/session/agents')).json.agents[0].name).toBe('')
  })
})

describe('an app\'s own address, which only the house can name', () => {
  it('is written as an app, never as a host, on the page and in the list', async () => {
    const h = await startHouse({ agents: `${AGENTS_YAML}  - { id: an-app, name: App, returns: ["claude.ai://cb"] }\n` }), b = await h.browser(), q = { client_id: 'an-app', redirect_uri: 'claude.ai://cb' }, c = await connect(b, q)
    expect(c.page!.text).toContain('<strong>An app on your computer that opens claude.ai: addresses</strong>'); expect(c.page!.headers['content-security-policy']).toMatch(/form-action 'self' claude\.ai:$/)
    await redeem(h, c, q); expect((await b.go('GET', '/api/session/agents')).json.agents[0].host).toBe('an app on your computer that opens claude.ai: addresses')
  })
})

describe('how much one person, or anybody, can fill', () => {
  it('25 live connections a person: then the house\'s own page, which says where to end one', async () => {
    expect(CONNECTIONS_MAX).toBe(25)
    const h = await startHouse(), b = await h.browser(), rows = await h.running.privateStore!.agentRows(), { tokens } = await signedIn(h)
    const waiting = await toConsent(b, Q()); for (let i = 0; i < 24; i++) await rows.addConnection({ id: `conn_${i}`, person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })
    const r = await post(b, waiting.at!, { ticket: waiting.ticket, answer: 'yes', mine: 'yes' }); later(3)
    for (const x of [await post(b, waiting.at!, { ticket: waiting.ticket, answer: 'yes', mine: 'yes' }), (await toConsent(b, Q())).page!]) { expect([x.status, x.headers.location]).toEqual([403, undefined]); expect(x.text).toContain(`${HUB}/connected-agents`); expect(x.text).toContain('25'); expect(x.text).not.toContain('<form') }
    expect(r.status).not.toBe(303); expect((await connect(await h.browser(BEN))).code).not.toBe(''); expect((await refresh(h, tokens.refresh_token)).status).toBe(200)
    await rows.endConnection('conn_3', 'by the person', ANA.id); expect((await connect(b)).code).not.toBe('')
  })
  it('one that nobody came for, one unused for a month and one a year old hold no place', async () => {
    const h = await startHouse(), b = await h.browser(), rows = await h.running.privateStore!.agentRows(); await signedIn(h)
    for (let i = 0; i < 24; i++) await rows.addConnection({ id: `conn_${i}`, person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })
    await expect(rows.addConnection({ id: 'conn_x', person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })).rejects.toThrow(); later(601); expect((await connect(b)).code).not.toBe('')
    later(30 * 86_400 + 1); for (let i = 0; i < 25; i++) await rows.addConnection({ id: `conn_b${i}`, person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })
  })
  it.each(['registration', 'document'] as const)('an agent whose last connection ended is forgotten a day after, not before; found out when another comes (%s)', async way => {
    const h = await startHouse(), rows = await h.running.privateStore!.agentRows(), one = (id: string) => rows.addConnection({ id, person: ANA.id, client: 'a', name: '', host: 'x', resource: 'y' })
    await rows.putClient('a', way, {}); await one('conn_1'); await rows.put('RefreshToken', 'v', { grantId: 'conn_1' }, 60 * 86_400); later(3 * 86_400); await rows.putClient('b', way, {}); expect(rows.client('a')).not.toBeNull()
    await rows.endConnection('conn_1', 'by the person'); later(86_000); await rows.putClient('c', way, {}); expect(rows.client('a')).not.toBeNull(); later(401); await rows.putClient('d', way, {}); expect(rows.client('a')).toBeNull()
  })
  it('what an agent sends along is held to a kilobyte, on the house\'s own page', async () => {
    const h = await startHouse(), b = await h.browser(); expect((await connect(b, { ...MADE, state: 's'.repeat(1024) } as typeof MADE)).to!.searchParams.get('state')).toHaveLength(1024)
    const s = await toConsent(b, { ...Q(), state: 's'.repeat(1025) }); expect([s.at, s.first.status, s.first.headers.location]).toEqual([null, 400, undefined]); expect((await toConsent(b, { ...Q(), state: 'é'.repeat(513) })).at).toBeNull()
  })
  it('a sign-in nobody answered is dropped when it is over; a used token is known for a day more', async () => {
    const h = await startHouse(), b = await h.browser(), { tokens } = await signedIn(h); await refresh(h, tokens.refresh_token)
    for (let i = 0; i < 5; i++) await toConsent(b, Q()); const n = async (w: string) => Number((await db(h)).prepare(`SELECT count(*) AS n FROM agent_items WHERE ${w}`).all()[0]!.n); expect(await n("model = 'Interaction'")).toBeGreaterThanOrEqual(5)
    later(1801); await toConsent(b, Q()); expect(await n("model = 'Interaction'")).toBe(1); expect(await n("model = 'RefreshToken' AND consumed IS NOT NULL")).toBe(1)
  })
})

describe('no window of another site keeps hold of these pages (Ruling 14)', () => {
  const HEADER = 'cross-origin-opener-policy'
  it('every page of the sign-in, at every address the feature has, in every state, and every step to one', async () => {
    const h = await startHouse(), ana = await h.browser(), out = await h.browser(); out.jar.clear(); const s = await toConsent(ana, Q()), uid = s.at!.slice(CONSENT_PREFIX.length)
    const bases = [s.at!, ...Object.values(ROUTES), METADATA_PATH, `${ROUTES.authorization}/${uid}`, `${ROUTES.authorization}/not-one-of-ours`, `${CONSENT_PREFIX}not-one-of-ours`, CONSENT_PREFIX, '/agents/', '/agents/something-new']
    const asks = ['', authorizeUrl(Q()).split('?')[1]!, authorizeUrl({ ...Q(), client_id: 'nobody' }).split('?')[1]!, authorizeUrl({ ...Q(), redirect_uri: 'https://other.example.com/' }).split('?')[1]!, authorizeUrl({ ...Q(), resource: 'https://other.example.com/' }).split('?')[1]!, authorizeUrl({ ...Q(), state: 's'.repeat(2000) }).split('?')[1]!, authorizeUrl({ ...Q(), response_mode: 'form_post' }).split('?')[1]!, 'r=eA']
    const seen = new Map<string, number>(); let steps = 0
    for (const base of bases) for (const q of asks) for (const b of [ana, out]) for (const m of ['GET', 'POST']) {
      later(5); const r = await b.go(m, q ? `${base}?${q}` : base, m === 'POST' ? { form: { ticket: s.ticket, answer: 'yes' }, headers: { origin: HUB } } : {})
      const html = String(r.headers['content-type'] ?? '').startsWith('text/html'), step = r.status >= 300 && r.status < 400
      if (html || step) { expect([m, base, q, r.status, r.headers[HEADER]]).toEqual([m, base, q, r.status, 'same-origin']); if (step) steps++; else { const k = `${r.status} ${/<h1[^>]*>([^<]*)/.exec(r.text)?.[1]}`; seen.set(k, (seen.get(k) ?? 0) + 1) } }
    }
    expect(steps).toBeGreaterThan(10); expect([...seen.keys()].filter(k => k.startsWith('200')).length).toBeGreaterThanOrEqual(1); expect([...seen.keys()].filter(k => k.startsWith('400')).length).toBeGreaterThanOrEqual(1); expect([...seen.values()].reduce((a, n) => a + n, 0)).toBeGreaterThan(30)
  })
  it('asked too often, too many agents, somebody on nobody\'s records: those pages too', async () => {
    const h = await startHouse(), b = await h.browser(), rows = await h.running.privateStore!.agentRows(), s = await toConsent(b, Q())
    for (let i = 0; i < 25; i++) await rows.addConnection({ id: `conn_${i}`, person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })
    const many = await b.go('GET', s.at!); expect([many.status, many.headers[HEADER]]).toEqual([403, 'same-origin'])
    let r = many; for (let i = 0; i < 80 && r.status !== 429; i++) r = await b.go('GET', s.at!); expect([r.status, r.headers[HEADER]]).toEqual([429, 'same-origin'])
  })
  it('the page that asks to sign in first, when it is on the way here; for anything else it is as it was, and so with the feature off', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'ag-dist-')); writeFileSync(join(dist, 'index.html'), '<!doctype html><title>the app</title>')
    try {
      const h = await startHouse({ appDist: dist }), b = await h.browser(); b.jar.clear(); const to = (await b.go('GET', authorizeUrl(Q()))).headers.location!; expect(to).toMatch(/^\/sign-in\?next=/)
      const at = async (p: string) => { const r = await b.go('GET', p); expect([p, r.status]).toEqual([p, 200]); return r.headers[HEADER] }
      expect([await at(to), await at('/sign-in/?next=%2Fagents%2Fconsent%2Fx')]).toEqual(['same-origin', 'same-origin'])
      expect([await at('/sign-in'), await at('/sign-in?next=%2Fagents'), await at('/sign-in?next=%2Flibrary'), await at('/connected-agents'), await at('/')]).toEqual([undefined, undefined, undefined, undefined, undefined])
      h.writeAgents(null); expect(await at(to)).toBeUndefined()
    } finally { rmSync(dist, { recursive: true, force: true }) }
  })
})

describe('one ticket, one connection (Ruling 14)', () => {
  const made = async (h: House) => (await db(h)).prepare('SELECT id, last_used FROM agent_connections').all()
  const yes = (b: Browser, s: { at: string | null; ticket: string }) => post(b, s.at!, { ticket: s.ticket, answer: 'yes', mine: 'yes' })
  it('the same yes sent again, and five at once: one row, each is sent on, and the agent gets its token', async () => {
    const h = await startHouse(), b = await h.browser(), k = pkce(), s = await toConsent(b, { ...MADE, code_challenge: k.challenge }); later(3)
    const rs = [await yes(b, s), await yes(b, s), ...await Promise.all([1, 2, 3, 4, 5].map(() => yes(b, s)))]; expect(rs.map(r => r.status)).toEqual(Array(7).fill(303)); expect(new Set(rs.map(r => r.headers.location)).size).toBe(1); expect(await made(h)).toHaveLength(1)
    expect(await connectionsOf(h)).toEqual([]) // nobody came for it yet: not on the person's list
    const back = new URL((await b.go('GET', rs[0]!.headers.location!)).headers.location!); expect((await redeem(h, { code: back.searchParams.get('code')!, k })).status).toBe(200)
    expect((await yes(b, s)).status).toBe(400); expect(await made(h)).toHaveLength(1); expect(await connectionsOf(h)).toHaveLength(1)
  })
  it('at the last place a person has, too', async () => {
    const h = await startHouse(), b = await h.browser(), rows = await h.running.privateStore!.agentRows(), s = await toConsent(b, Q()); later(3)
    for (let i = 0; i < CONNECTIONS_MAX - 1; i++) await rows.addConnection({ id: `conn_${i}`, person: ANA.id, client: 'c', name: '', host: 'x', resource: 'y' })
    expect([(await yes(b, s)).status, (await yes(b, s)).status]).toEqual([303, 303]); expect(await made(h)).toHaveLength(CONNECTIONS_MAX)
  })
  it('the yes of one person is not another\'s: someone else who signs in here and answers the same request is told it is over', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()), ben = await h.browser(BEN); later(3); for (const [n, c] of b.jar) if (!ben.jar.has(n)) ben.jar.set(n, c)
    const page = await ben.go('GET', s.at!); expect(page.text).toContain('Ben Example'); later(3); expect((await yes(b, s)).status).toBe(303)
    expect((await yes(ben, { at: s.at, ticket: ticketIn(page.text) })).status).toBe(400); expect((await db(h)).prepare('SELECT person FROM agent_connections').all().map(r => r.person)).toEqual([ANA.id])
  })
})

