import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run, type Io } from '@org-os/portals/cli'

/** Every starter the command offers, `new` then the line it prints, in an empty folder, its file given a page address
 *  with a path (0.3.2: a page hosted below a domain's root). Everything is invented; nothing reaches beyond this machine.
 *  One copy in the engine's tests and one in the Hub's (a Hub file never reaches into the engine's folder by a path);
 *  the Hub's v2.relative test holds the two the same, so both look at the same six pages. */
export const UNDER = 'https://riverbend.example/commons'
export const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const account = { lookup: async () => ['93.184.216.34'], fetchImpl: (async (url: string) => {
  const u = new URL(url), json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.hostname === 'plc.directory') return json({ id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.example' }] })
  if (u.pathname.endsWith('describeRepo')) return json({ did: DID, collections: [] })
  // one record by its key, as a PDS answers it: none here, so 400 (0.4.3, seat 043b)
  if (u.pathname.endsWith('getRecord')) return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400, headers: { 'content-type': 'application/json' } })
  return json({ records: [] })
}) as never }
const github = (async (url: string) => { const u = new URL(url); return u.pathname === '/repos/owner/tidepool' ? new Response(JSON.stringify({ private: false, html_url: 'https://github.com/owner/tidepool', full_name: 'owner/tidepool', license: { spdx_id: 'MIT' } }), { status: 200, headers: { 'content-type': 'application/json' } }) : new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }) }) as unknown as typeof fetch

export interface Built { starter: string; site: string; theme: string; err: string[]; /** Its portal file. */ file: string }

/** The six, each built as its printed line builds it; `site` is its `<out>/site/`. `mk` makes a fresh folder: the
 *  tests' own (made.ts, removed after them), or node's where vitest is not running (the drawn check removes its own). */
export async function buildStarters(mk: (prefix: string) => string): Promise<Built[]> {
  const empty = () => mk(join(tmpdir(), 'portals-under-'))
  const index = () => { const d = empty(); writeFileSync(join(d, 'snapshot.json'), JSON.stringify({ readAt: '2026-12-16T00:00:00.000Z', accounts: [], files: {} })); return d }
  const leaveOff = () => { const f = join(empty(), 'leave-off.json'); writeFileSync(f, JSON.stringify({ dids: [], sites: [] })); return f }
  const grp = empty(), prj = empty()
  const cases: { starter: string; argv: string[]; give?: Record<string, string>; more?: Partial<Io>; repo?: string }[] = [
    { starter: 'library', argv: ['--starter', 'library'] },
    { starter: 'collection', argv: ['--starter', 'collection'] },
    { starter: 'network', argv: ['--starter', 'network'], give: { '<the index folder>': index(), '<the leave-off list>': leaveOff() } },
    { starter: 'group-account', argv: ['--starter', 'group', '--account', DID], more: { reader: account } },
    { starter: 'group', argv: ['--starter', 'group', '--repo', grp], more: { reader: { fetchImpl: github as never, lookup: async () => ['93.184.216.34'] } }, repo: grp },
    { starter: 'project', argv: ['--starter', 'project', '--repo', prj], more: { reader: { fetchImpl: github as never, lookup: async () => ['93.184.216.34'] } }, repo: prj },
  ]
  const out: Built[] = []
  for (const c of cases) {
    const d = empty(), said = { out: [] as string[], err: [] as string[] }
    const io: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd: d, now: () => '2026-12-16T00:00:00.000Z', ...(c.more ?? {}) }
    if (await run(['new', 'tidepool', ...c.argv], io) !== 0) throw new Error(`${c.starter}: new refused: ${said.err.join(' ')}`)
    writeFileSync(join(d, 'names.txt'), '')
    // with --repo, `new` writes into that folder
    const file = join(c.repo ?? d, 'portals', 'tidepool.yaml'), text = readFileSync(file, 'utf8')
    if (/^publish:/m.test(text)) throw new Error(`${c.starter}: its file already names a publish address`)
    writeFileSync(file, `${text.trimEnd()}\npublish: { url: ${UNDER} }\n`)
    let line = said.out[said.out.indexOf('build it with:') + 1]!.trim()
    for (const [k, v] of Object.entries(c.give ?? {})) line = line.replace(k, v)
    if (/<[^>]+>/.test(line)) throw new Error(`${c.starter}: the printed line still holds a placeholder: ${line}`)
    if (await run(line.split(' ').slice(1), io) !== 0) throw new Error(`${c.starter}: its printed line refused: ${said.err.join(' ')}`)
    out.push({ starter: c.starter, site: join(d, 'site', 'site'), theme: /^theme: *(\S+)/m.exec(text)?.[1] ?? '', err: said.err, file })
  }
  return out
}
