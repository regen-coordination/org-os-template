/** The gallery's invented world, opened (boards library, step 2): the engine's own readers handed the world's data
 *  (gallery/world/), so every board the gallery draws is read the way any portal's is. Nothing leaves this machine: the
 *  account's PDS and DID document, GitHub's answer and the calendar are answered from the world's files, and the
 *  network's snapshot is written, with its sums, into a folder of its own that `close` takes away.
 *
 *  The world's files write the network's own record types as `network:<type>`; the engine's name for them is put in here,
 *  as it is read, so that no working type name is written in a file the package ships. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { accountReader } from '../src/reader.ts'
import { openIndex, type IndexReader } from '../src/sources/index.ts'
import type { LeaveOff } from '../src/leaveOff.ts'
import { openFunding, type FundingReader } from '../src/sources/funding.ts'
import { peopleOfNames, type PeopleFile } from '../src/nameRules.ts'
import type { AccountReader } from '../src/sources/account.ts'
import { NETWORK } from '../src/showRule.ts'

export const WORLD_DIR = fileURLToPath(new URL('./world/', import.meta.url))
/** The instance folder of the world: what `--repo` names for a board that reads an org-os folder's own files. */
export const WORLD_REPO = join(WORLD_DIR, 'instance')

type Held = { rkey: string; value: Record<string, unknown> }
interface WorldFile {
  day: string; names: string
  group: { name: string; did: string; pds: string }
  project: string; library: string; siblings: string[]; repository: string; calendar: string; calendarFile: string
  leaveOff: LeaveOff
  snapshot: { readAt: string; accounts: { name: string; did?: string }[]; records: Record<string, (Held & { did: string })[]>
    certified: { readAt: string; groups: unknown[]; updates: unknown[] }; libraries: Record<string, Record<string, unknown>> }
  account: Record<string, Held[]>
  github: { repo: Record<string, unknown>; release: Record<string, unknown> }
  funding: Record<string, unknown>
}

/** A collection as the world writes it, in the engine's names. */
const named = (collection: string): string => (collection.startsWith('network:') ? `${NETWORK}.${collection.slice('network:'.length)}` : collection)

export interface World {
  /** The world's today, and as a time: the snapshot is fresh on it. */
  day: string; now: number
  /** The instance folder: an org-os folder of the world. */
  repo: string
  group: { name: string; did: string }
  project: string; library: string; siblings: string[]; repository: string; calendar: string
  /** The names list every build of the gallery is checked against, as a people file, and as its text. */
  names: PeopleFile; namesText: string
  index: IndexReader; funding: FundingReader; fetch: typeof fetch; reader: AccountReader
  /** The keeper's list of who asked to be left off: given to every build, and the index opened with it. */
  leaveOff: LeaveOff
  /** The sums of the snapshot's files, as its snapshot.json gives them: the same on every opening. */
  snapshotSums: Record<string, string>
  /** Takes away the folder the snapshot and the funding dataset were written into. */
  close(): void
}

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const nothing = (): Response => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })

export function openWorld(o: { /** In place of the world's own list: the build test's, with a group on it (B4). */ leaveOff?: LeaveOff } = {}): World {
  const w = parse(readFileSync(join(WORLD_DIR, 'world.yaml'), 'utf8')) as WorldFile
  const now = Date.parse(w.day)
  const dir = mkdtempSync(join(tmpdir(), 'portals-gallery-world-'))
  const put = (rel: string, v: unknown): string => { const text = JSON.stringify(v, null, 1); mkdirSync(dirname(join(dir, 'snapshot', rel)), { recursive: true }); writeFileSync(join(dir, 'snapshot', rel), text); return text }
  const sums: Record<string, string> = {}
  const sum = (rel: string, text: string) => { sums[rel] = createHash('sha256').update(text).digest('hex') }
  const s = w.snapshot
  Object.entries(s.records).forEach(([collection, records], i) => {
    const c = named(collection), rel = `records/${String(i + 1).padStart(2, '0')}.json`
    sum(rel, put(rel, { collection: c, records: records.map(r => ({ uri: `at://${r.did}/${c}/${r.rkey}`, did: r.did, value: r.value })) }))
  })
  sum('certified/groups.json', put('certified/groups.json', { readAt: s.certified.readAt, groups: s.certified.groups }))
  sum('certified/updates.json', put('certified/updates.json', { readAt: s.certified.readAt, updates: s.certified.updates }))
  for (const [name, lib] of Object.entries(s.libraries)) { const rel = `libraries/${name}.json`; sum(rel, put(rel, lib)) }
  put('snapshot.json', { readAt: s.readAt, accounts: s.accounts, files: sums })
  writeFileSync(join(dir, 'funding.json'), JSON.stringify(w.funding))

  // what the outside answers, from the world: GitHub for the repository it names, and the calendar's one address
  const ics = readFileSync(join(WORLD_DIR, w.calendarFile), 'utf8')
  const api = `https://api.github.com/repos/${w.repository}`
  const answer = async (input: string | URL | Request): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input)
    if (url === api) return json(w.github.repo)
    if (url === `${api}/releases/latest`) return json(w.github.release)
    if (url === w.calendar) return new Response(ics, { status: 200, headers: { 'content-type': 'text/calendar' } })
    return nothing()
  }

  // the group's account: its DID document, what it holds, and each list of records, as its PDS answers them
  const did = w.group.did, pds = w.group.pds.replace(/\/+$/, '')
  const held = Object.fromEntries(Object.entries(w.account).map(([c, rs]) => [named(c), rs]))
  const pdsAnswer = async (input: string | URL | Request): Promise<Response> => {
    const u = new URL(String(input instanceof Request ? input.url : input))
    if (u.origin === 'https://plc.directory' && u.pathname === `/${did}`) return json({ id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }] })
    // GitHub and the calendar are read through the same guarded reader since 0.4.1: the world answers them here too
    if (u.origin !== pds) return answer(input)
    if (u.searchParams.get('repo') !== did) return nothing()
    if (u.pathname === '/xrpc/com.atproto.repo.describeRepo') return json({ did, collections: Object.keys(held) })
    if (u.pathname !== '/xrpc/com.atproto.repo.listRecords') return nothing()
    const c = u.searchParams.get('collection') ?? '', limit = Number(u.searchParams.get('limit') ?? '50')
    return json({ records: (held[c] ?? []).slice(0, limit).map(r => ({ uri: `at://${did}/${c}/${r.rkey}`, value: r.value })) })
  }

  const namesText = readFileSync(join(WORLD_DIR, w.names), 'utf8')
  return {
    day: w.day, now, repo: WORLD_REPO, group: { name: w.group.name, did }, project: w.project, library: w.library, siblings: w.siblings,
    repository: w.repository, calendar: w.calendar, names: peopleOfNames(namesText), namesText,
    leaveOff: o.leaveOff ?? w.leaveOff,
    index: openIndex(join(dir, 'snapshot'), { now, leaveOff: o.leaveOff ?? w.leaveOff }),
    funding: openFunding(join(dir, 'funding.json')),
    fetch: answer as typeof fetch,
    // the engine's Node reader, its DNS asked of nothing: every host it reads is the world's (the account, GitHub, the calendar)
    reader: accountReader({ fetchImpl: pdsAnswer as never, lookup: async () => ['93.184.216.34'] }),
    snapshotSums: sums,
    close: () => rmSync(dir, { recursive: true, force: true }),
  }
}
