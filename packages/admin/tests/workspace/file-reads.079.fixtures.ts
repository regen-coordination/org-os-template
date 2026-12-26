// Shared by the 0.7.9 file-read tests: an Example Org holding DECISIONS.md, .well-known/**, a knowledge commons, a module
// and a job's log, and the hosted server that signs its people in. Synthetic values only.
import { afterEach, vi } from 'vitest'
import { execSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { startServer } from '../../server/serve.ts'
import { JobStore, stateDir, type JobRecord } from '../../server/state.ts'
import { recordingMailer } from '../../server/session/mail.ts'
import type { HostedConfig } from '../../server/hosted/config.ts'
import type { RolesDoc } from '../../server/private/store.ts'
import { emailKey } from '../../lib/session-token.mjs'
import { makeKmsInstance } from '../server/knowledge/fixture.ts'
import { DOC, HUB, ID, MAIL, PEPPER, MAINTAINED, repoWith } from './file-reads.fixtures.ts'

/** What only DECISIONS.md holds, what only .well-known/dao.json holds, and what only .well-known/knowledge.json holds. */
export const DEC = 'SENTINEL-DEC-0f79'
export const WK = 'SENTINEL-WK-0f79'
export const KM = 'SENTINEL-KM-0f79'
/** What a job printed that names no file it read. */
export const LOG = 'SENTINEL-LOG-0f79'
export const ANCHOR = '2026-11-02-ld-2026-901'
export const LEAD = { id: 'example-dao:person:node-lead', mail: 'node-lead@example.org' }
export const DOC79: RolesDoc = { ...DOC, people: [...DOC.people,
  { id: LEAD.id, name: 'Example Node Lead', email_keys: [emailKey(LEAD.mail, PEPPER)], roles: ['network-member', 'node-lead'], nodes: [] }] }

export const LISTED = `  files:
    default: members
    paths:
      DECISIONS.md: role:steward
      .well-known/**: role:steward
`
/** One data file kept from everyone but Stewards; nothing said of .well-known. */
export const ONE_KEPT = `  files:
    default: members
    paths:
      data/finances.yaml: role:steward
`
/** A section every member passes, with no line outside data/. */
export const ALL_READ = `  files:
    default: members
`
export const POLICY = (files: string | null) => `visibility:
  collections:
    projects: { default: public }
${files ?? ''}`

const DECISIONS = `# Decisions

## Conventions

One entry per decision.

---

## 2026-11-02 · LD-2026-901 — ${DEC} title

**Status:** ratified

**Decision** — ${DEC} body

---
`
const FILES: Record<string, string> = {
  'DECISIONS.md': DECISIONS,
  '.well-known/dao.json': `{\n  "name": "${WK}"\n}\n`,
  'pages/how-we-decide.md': '---\ntitle: How we decide\n---\n\nEveryone reads this.\n',
  'federation.yaml': 'identity:\n  name: "Example Org"\n  type: "Organization"\n  daoURI: "https://dao.example.org/.well-known/dao.json"\n',
  'modules/publishing/module.yaml': 'id: publishing\nversion: "1.0"\nchecks:\n  - { file-exists: ".well-known/absent.json" }\n  - { file-exists: "data/absent.yaml" }\n',
}

/** The Example Org's repository, each commit at one fixed moment, with `files` as its policy's section (null: none). */
export function world(files: string | null, governance = MAINTAINED): string {
  const was = { a: process.env.GIT_AUTHOR_DATE, c: process.env.GIT_COMMITTER_DATE }
  process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = '2026-11-18T09:00:00Z'
  try {
    const repo = repoWith(governance)
    const canon = makeKmsInstance()
    try {
      const copy = (rel: string) => {
        for (const name of readdirSync(join(canon.dir, rel))) {
          const next = rel ? `${rel}/${name}` : name
          if (statSync(join(canon.dir, next)).isDirectory()) copy(next)
          else put(repo, next, readFileSync(join(canon.dir, next), 'utf8'))
        }
      }
      copy('')
    } finally { canon.cleanup() }
    // The commons says its did and its sentence in .well-known/knowledge.json alone.
    const kms = readFileSync(join(repo, 'kms.yaml'), 'utf8')
    put(repo, 'kms.yaml', kms.replace(/atproto:\n {2}did:[\s\S]*$/, ''))
    put(repo, '.well-known/knowledge.json', JSON.stringify({ did: `did:plc:${KM.toLowerCase()}`, description: `${KM} about`, sources: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] }))
    for (const [path, text] of Object.entries(FILES)) put(repo, path, text)
    put(repo, 'data/visibility.yaml', POLICY(files))
    execSync('git add -A && git commit -qm "fixture: the example org"', { cwd: repo, stdio: 'pipe' })
    leaveTraces(repo)
    return repo
  } finally {
    for (const [k, v] of [['GIT_AUTHOR_DATE', was.a], ['GIT_COMMITTER_DATE', was.c]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  }
}
export function put(repo: string, path: string, text: string): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}

export const JOB = 'job-0f79'
/** What the house keeps outside the repository and shows members: the doctor's finding, and a job's log and sentence. */
function leaveTraces(repo: string): void {
  mkdirSync(stateDir(repo), { recursive: true })
  writeFileSync(join(stateDir(repo), 'doctor.json'), JSON.stringify({ blockers: 1, warnings: 0,
    findings: [{ level: 'BLOCKER', message: `identity surfaces name different organizations: .well-known/dao.json="${WK}"` }] }))
  const jobs = new JobStore(repo)
  jobs.save({ id: JOB, op: 'knowledge.publish', resource: 'knowledge:commons', label: 'Publish', cmd: 'x', args: [], writes: [], status: 'failed',
    created: '2026-11-18T09:30:00.000Z', started: null, ended: null, exitCode: 1, changed: [], surprises: [],
    sentence: `Failed with exit code 1.\n.well-known/dao.json names ${WK}\nthe budget line is ${LOG}` } satisfies JobRecord)
  jobs.appendLog(JOB, `read DECISIONS.md: ${DEC}\n.well-known/dao.json names ${WK}\nthe budget line is ${LOG}\n`)
}

const closers: (() => Promise<void>)[] = []
afterEach(async () => { for (const f of closers.splice(0)) await f(); vi.unstubAllEnvs() })

export interface Hosted {
  repo: string
  port: number
  routes: string[]
  ask: (path: string, cookie?: string, init?: RequestInit) => Promise<Response>
  steward: string; lead: string; member: string
}
/** The hosted server as an instance runs it (writes off), with a Steward, a Node Lead and a network member signed in. */
export async function hosted(repo: string): Promise<Hosted> {
  const env = { HOUSE_EMAIL_PEPPER: PEPPER, HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' })),
    SESSION_COOKIE_NAME: 'org_session_dev', SESSION_COOKIE_DOMAIN: 'example.org', RESEND_API_KEY: 're_test_synthetic', MAIL_FROM: 'hub@example.org' }
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  const mailer = recordingMailer()
  const server = await startServer({ repo, port: 0, hosted: true, mailer, fetch: async () => { throw new Error('no network in this test') },
    hostedConfig: { origin: HUB, host: new URL(HUB).host, portalOrigin: null, bind: '127.0.0.1', port: 0, trustProxy: true, portalDir: repo, portalEveryMs: null, push: false } as HostedConfig })
  closers.push(() => server.close())
  await server.privateStore!.replaceRoles(DOC79)
  // Each request from its own address (the proxy is trusted), so the hosted rate limits never answer a sweep's request.
  let n = 0
  const ask: Hosted['ask'] = (path, cookie, init = {}) => { n++; return Promise.resolve(server.app.request(`${HUB}${path}`,
    { ...init, headers: { host: new URL(HUB).host, origin: HUB, 'x-real-ip': `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } })) }
  const cookieOf = async (email: string) => {
    const before = mailer.sent.length
    await ask('/api/session/email', undefined, { method: 'POST', body: JSON.stringify({ email }) })
    for (let i = 0; i < 100 && mailer.sent.length === before; i++) await new Promise(r => setTimeout(r, 20))
    const token = new URL(mailer.sent[before]!.link).searchParams.get('token')!
    const res = await ask('/api/session/link', undefined, { method: 'POST', body: JSON.stringify({ token }) })
    return `org_session_dev=${res.headers.getSetCookie().map(l => /^org_session_dev=([^;]*)/.exec(l)?.[1]).find(v => v !== undefined)!}`
  }
  const routes = [...new Set(server.app.routes.filter(r => r.method === 'GET' && r.path.startsWith('/api/')).map(r => r.path))]
  return { repo, port: server.port, routes, ask, steward: await cookieOf(MAIL.steward), lead: await cookieOf(LEAD.mail), member: await cookieOf(MAIL.member) }
}

export const viewer = (id: string, ...hubRoles: string[]) => ({ kind: 'member' as const, id, hats: [], roles: hubRoles, hubRoles })
export const theLead = viewer(LEAD.id, 'network-member', 'node-lead')
export const theSteward = viewer(ID.steward, 'network-member', 'steward')

/** An answer with what differs from one run to the next taken out: the repository's place, ages in days, and how git writes
 *  a commit's UTC time (`+00:00` in older versions, `Z` in newer ones). */
export const settled = (repo: string, text: string): string => text.split(repo).join('<repo>').split(basename(repo)).join('<repo>')
  .replace(/\d+ d ago/g, '<n> d ago').replace(/"(\w*[dD]ays)":\d+/g, '"$1":0').replace(/"readAge":"[^"]*"/g, '"readAge":"<n>"')
  .replace(/(\d\d:\d\d:\d\d)\+00:00/g, '$1Z')
