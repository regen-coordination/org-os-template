import { afterEach, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main } from '../../scripts/house-agents.ts'
import { ANA, authorizeUrl, BEN, cleanHouses, connect, connectionsOf, HUB, later, MADE, pkce, redeem, refresh, say, signedIn, startHouse, toConsent, type House } from '../agents/house.ts'

// `npm run house:agents -- end …` (0.7.10, Ruling 10): the operator ends every agent's connection, or one person's, beside
// the running house, and is told how many.
afterEach(cleanHouses)
const run = async (h: Pick<House, 'repo' | 'env'>, ...argv: string[]) => { const out: string[] = [], err: string[] = []; const code = await main(argv, { repo: h.repo, env: h.env, out: t => out.push(t), err: t => err.push(t) }); return { code, out: out.join('\n'), err: err.join('\n') } }
// Node 22 writes on the error stream of any process that opens the store that SQLite is experimental there; Node 24 does not.
// That notice, whole and at the start, is left out here, and nothing else: anything more on the stream still fails the test.
const withoutNodesNotice = (err: string) => err.replace(/^\(node:\d+\) ExperimentalWarning: SQLite is an experimental feature and might change at any time\n\(Use `node --trace-warnings \.\.\.` to show where the warning was created\)\n/, '')

describe('house:agents', () => {
  // As an operator runs it: npm, in a process of its own, with the house's variables, while the house is up in this one. The
  // house reads the store at every renewal, so there is nothing to wait for: the first request after the command is refused.
  it('run by npm in a process of its own: the running house refuses the very next renewal, and a repeat within the minute', async () => {
    const h = await startHouse(), a = await signedIn(h), b = await signedIn(h, BEN), spent = b.tokens.refresh_token
    const next = (await refresh(h, a.tokens.refresh_token)).json.refresh_token as string, given = (await refresh(h, spent)).json.refresh_token as string
    expect((await refresh(h, spent)).json.refresh_token).toBe(given) // the minute is open: a repeat is given the same again
    const r = await new Promise<{ code: unknown; pid?: number; out: string; err: string }>(done => {
      const child = execFile('npm', ['run', '-s', 'house:agents', '--', 'end', '--all'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, ...h.env } as NodeJS.ProcessEnv }, (e, out, err) => done({ code: e ? e.code : 0, pid: child.pid, out, err }))
    })
    const [renewed, repeated] = [await refresh(h, next), await refresh(h, spent)] // at once, nothing waited for
    expect(r.pid).not.toBe(process.pid); expect([r.code, withoutNodesNotice(r.err)]).toEqual([0, '']); expect(r.out).toMatch(/^2 agents' connections were ended\./); expect(r.out).toContain('15 minutes')
    for (const x of [renewed, repeated]) { expect([x.status, x.json.error]).toEqual([400, 'invalid_grant']); expect(x.json).not.toHaveProperty('access_token') }
    expect([await connectionsOf(h), await connectionsOf(h, BEN)]).toEqual([[], []])
  }, 60_000)
  it('ends them all, and says how many: no refresh from then on, and the lost answer is not given again either', async () => {
    const h = await startHouse(), a = await signedIn(h), b = await signedIn(h, BEN); await refresh(h, b.tokens.refresh_token)
    const r = await run(h, 'end', '--all'); expect([r.code, r.err]).toEqual([0, '']); expect(r.out).toMatch(/^2 agents' connections were ended\./); expect(r.out).toContain('15 minutes')
    for (const t of [a, b]) expect((await refresh(h, t.tokens.refresh_token)).json.error).toBe('invalid_grant')
    expect([await connectionsOf(h), await connectionsOf(h, BEN)]).toEqual([[], []]); expect((await run(h, 'end', '--all')).out).toMatch(/^No agent was connected\./)
    expect((await signedIn(h)).tokens.access_token).toBeTruthy() // and a new yes is a new connection
  })
  it('ends one person\'s, and nobody else\'s', async () => {
    const h = await startHouse(); await signedIn(h); await signedIn(h); await signedIn(h, BEN); const r = await run(h, 'end', '--person', ANA.id); expect(r.code).toBe(0); expect(r.out).toMatch(/^2 agents' connections were ended\./)
    expect([(await connectionsOf(h)).length, (await connectionsOf(h, BEN)).length]).toEqual([0, 1]); expect(r.out).not.toContain(ANA.id)
  })
  it('a person the records do not hold is a mistake, not a nought; so is anything not asked for in full', async () => {
    const h = await startHouse(); await signedIn(h)
    const gone = await run(h, 'end', '--person', 'example-org:person:nobody'); expect([gone.code, gone.out]).toEqual([1, '']); expect(gone.err).toContain('nobody by that id')
    for (const argv of [[], ['end'], ['end', '--person'], ['end', '--all', '--person', ANA.id], ['end', '--all', 'x'], ['list'], ['end', '--help']]) { const r = await run(h, ...argv); expect([argv, r.code, r.out]).toEqual([argv, 1, '']); expect(r.err).toMatch(/^Use:/) }
    expect(await connectionsOf(h)).toHaveLength(1)
  })
  it('makes no store where there is none, and no agents\' table where no agent ever was', async () => {
    const h = await startHouse({ agents: null }), r = await run(h, 'end', '--all'); expect([r.code, r.out]).toEqual([0, 'No agent was ever connected here.'])
    const dir = join(mkdtempSync(join(tmpdir(), 'ha-')), 'none'); try { const n = await run({ repo: h.repo, env: { ...h.env, ORG_OS_PRIVATE_DIR: dir } }, 'end', '--all'); expect([n.code, n.out]).toEqual([1, '']); expect(n.err).toContain('no private store'); expect(existsSync(dir)).toBe(false) } finally { rmSync(join(dir, '..'), { recursive: true, force: true }) }
  })
  // Nothing under way becomes a connection once the command has run (Ruling 13), whichever form it has.
  const both: [string, string[]][] = [['--all', ['end', '--all']], ['--person', ['end', '--person', ANA.id]]]
  const Q = () => ({ ...MADE, code_challenge: pkce().challenge }), OVER = 'This request is over'
  const none = async (h: House) => { expect(await connectionsOf(h)).toEqual([]); const n = (await h.running.privateStore!.agentRows() as unknown as { db: { prepare(s: string): { get(): { n: number } } } }).db.prepare('SELECT count(*) AS n FROM agent_connections WHERE ended IS NULL').get().n; expect(n).toBe(0) }
  it.each(both)('%s: a consent page that is open cannot be answered any more', async (_f, argv) => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()); expect((await run(h, ...argv)).code).toBe(0)
    const r = await say(b, s); expect([r.posted.status, r.posted.headers.location]).toEqual([400, undefined]); expect(r.posted.text).toContain(OVER); await none(h)
  })
  it.each(both)('%s: a sign-in kept and waiting, its page not opened yet, is dropped', async (_f, argv) => {
    const h = await startHouse(), b = await h.browser(), first = await b.go('GET', authorizeUrl(Q())), at = first.headers.location!; expect(at).toMatch(/^\/agents\/consent\//)
    expect((await run(h, ...argv)).code).toBe(0); const page = await b.go('GET', at); expect(page.status).toBe(400); expect(page.text).toContain(OVER); await none(h)
  })
  it.each(both)('%s: a yes said, and its way back to the agent not taken yet: no code', async (_f, argv) => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()); later(2)
    const posted = await b.go('POST', s.at!, { form: { ticket: s.ticket, answer: 'yes', mine: 'yes' }, headers: { origin: HUB } }); expect(posted.status).toBe(303)
    expect((await run(h, ...argv)).code).toBe(0); const back = await b.go('GET', posted.headers.location!); expect(back.headers.location ?? '').not.toContain('code='); await none(h)
  })
  it.each(both)('%s: a code given and not yet exchanged is refused', async (_f, argv) => {
    const h = await startHouse(), c = await connect(await h.browser()); expect(c.code).not.toBe(''); expect((await run(h, ...argv)).code).toBe(0)
    const r = await redeem(h, c); expect([r.status, r.json.error]).toEqual([400, 'invalid_grant']); await none(h)
  })
  it.each(both.flatMap(([f, argv]) => (['before', 'after', 'long after'] as const).map(w => [f, w, argv] as const)))('%s: a yes that was being taken at that very moment (%s its row) makes none either', async (_f, when, argv) => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q()), rows = await h.running.privateStore!.agentRows(), add = rows.addConnection.bind(rows)
    rows.addConnection = async (...x) => { const id = when === 'before' ? '' : await add(...x); if (when !== 'long after') expect((await run(h, ...argv)).code).toBe(0); return id || add(...x) }
    const put = rows.put.bind(rows); rows.put = async (...x) => { if (when === 'long after' && x[0] === 'Interaction' && x[2].result) expect((await run(h, ...argv)).code).toBe(0); return put(...x) } // the sign-in was found, and its answer not kept yet
    const r = await say(b, s); expect(r.posted.status).toBe(400); expect(r.code).toBe(''); await none(h)
    later(3); expect((await b.go('GET', s.at!)).status).toBe(400)
  })
  it('says how many sign-ins nobody had answered it dropped, and that those people start again; never whose', async () => {
    const h = await startHouse(), waiting = async () => { const b = await h.browser(); await toConsent(b, Q()) }, line = async (...argv: string[]) => (await run(h, ...argv)).out.split('\n')
    await signedIn(h); await waiting(); await waiting()
    const two = await line('end', '--person', ANA.id); expect(two[0]).toMatch(/^1 agent's connection was ended\./); expect(two[1]).toBe('2 sign-ins that nobody had answered yet were dropped. Those people start again from their agent.'); expect(two).toHaveLength(2)
    await waiting(); expect(await line('end', '--all')).toEqual(['No agent was connected.', '1 sign-in that nobody had answered yet was dropped. That person starts again from their agent.'])
    expect(await line('end', '--all')).toEqual(['No agent was connected.', 'No sign-in was waiting for an answer.'])
    await waiting(); later(3601); expect((await line('end', '--all'))[1]).toBe('No sign-in was waiting for an answer.') // its half hour was over by itself
    const b = await h.browser(), s = await toConsent(b, Q()); later(2); await b.go('POST', s.at!, { form: { ticket: s.ticket, answer: 'no' }, headers: { origin: HUB } }); expect((await line('end', '--all'))[1]).toBe('No sign-in was waiting for an answer.') // a No is an answer
  })
  it('--person: another person who has said yes, and is on the way back to their agent, is not stopped', async () => {
    const h = await startHouse(), b = await h.browser(BEN), q = pkce(), s = await toConsent(b, { ...MADE, code_challenge: q.challenge }); later(2)
    const posted = await b.go('POST', s.at!, { form: { ticket: s.ticket, answer: 'yes', mine: 'yes' }, headers: { origin: HUB } }), r = await run(h, 'end', '--person', ANA.id)
    expect(r.out).toContain('No sign-in was waiting for an answer.'); const code = new URL((await b.go('GET', posted.headers.location!)).headers.location!).searchParams.get('code') ?? ''; expect(code).not.toBe('')
    expect((await redeem(h, { code, k: q }, MADE)).status).toBe(200); expect(await connectionsOf(h, BEN)).toHaveLength(1)
  })
  it('it ends and does not forbid: the person may let an agent in a moment later; another\'s connection goes on', async () => {
    const h = await startHouse(), ben = await signedIn(h, BEN); await signedIn(h); await run(h, 'end', '--person', ANA.id)
    expect((await signedIn(h)).tokens.access_token).toBeTruthy(); expect((await refresh(h, ben.tokens.refresh_token)).status).toBe(200)
  })
})
