/** Reads a published knowledge commons for the portal's Commons view (refi-dao-os
 *  `docs/agent-plans/2026-11-16-commons-portal.md`, A3): the checkout's public files, plus its KOI node's /health.
 *
 *  | `PortalCommons` field | read from (under `root`)                                                             |
 *  |-----------------------|--------------------------------------------------------------------------------------|
 *  | `total`, `origins`, `typed` | /health `objects`, `last_scan.by_sensor`; else `app/public/.well-known/koi-manifest.json` |
 *  | `koi`                 | /health (`base_url`, `node_rid`, `access`, `peers`); else a snapshot, the RID from the config |
 *  | `atproto`             | `app/public/.well-known/knowledge.json` (`did`, `exchange.published_domains`); records = API entries with an at:// URI |
 *  | `types`, `api`        | `app/public/api/*.json` (every entry, by file)                                          |
 *  | `mcp`                 | `app/src/lib/mcp/core.mjs` (`TOOL_DEFS`' `def('<name>'`)                                 |
 *
 *  `root` never leaves this file: errors name a file by its place in the commons, and the model holds no path. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AtprotoStage, CommonsCount, CommonsPeer, CommonsStep, KoiStatus, PortalCommons } from '../../app/src/portal/commons.model.ts'

export interface CommonsInput {
  name: string
  /** The commons checkout. Read here only. */
  root: string
  /** The commons' site, e.g. https://knowledge.refidao.com. */
  site: string
  /** The node's /health (https only). Absent: the view shows the build snapshot. */
  koiHealth?: string
  /** The node's RID, shown when /health is not read (the node's own wins when it is). */
  koiRid?: string
  atprotoStage?: AtprotoStage
  /** Who may read the site and its API ("Steward login" by default). */
  siteReaders?: string
  peers?: CommonsPeer[]
  asks?: CommonsStep[]
  next?: CommonsStep[]
}

export interface CommonsReadOptions { fetchImpl?: typeof fetch; now?: () => Date; timeoutMs?: number }

const MANIFEST = 'app/public/.well-known/koi-manifest.json'
const KNOWLEDGE = 'app/public/.well-known/knowledge.json'
const API_DIR = 'app/public/api'
const MCP_CORE = 'app/src/lib/mcp/core.mjs'

/** Sensors in the board's order, with their names; `kb` is the typed objects (the centre), and topics go with the
 *  registry. A sensor not named here keeps its own name, after these. */
const SENSOR_NAMES: Readonly<Record<string, string>> = {
  airtable: 'Airtable', blog: 'Blog', podcast: 'Podcast', registry: 'Registry & topics', topics: 'Registry & topics',
}
const TYPED_SENSOR = 'kb'
const HEALTH_STATUSES: readonly string[] = ['ok', 'degraded', 'starting']

function readText(root: string, rel: string): string {
  try {
    return readFileSync(join(root, rel), 'utf8')
  } catch {
    throw new Error(`commons: cannot read ${rel}`)
  }
}
function readJson(root: string, rel: string): any {
  const text = readText(root, rel)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`commons: ${rel} is not JSON`)
  }
}

interface Health { status: KoiStatus; base_url?: string; node_rid?: string; access?: string; peers?: number; objects?: number; bySensor: Record<string, number> }

/** The node's /health, or null when it can't be read as one: not https, an error, a timeout, or another body. */
async function readHealth(url: string | undefined, { fetchImpl = globalThis.fetch, timeoutMs = 10_000 }: CommonsReadOptions): Promise<Health | null> {
  if (!url || !/^https:\/\//.test(url)) return null
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } })
    if (!res.ok) return null
    const j = await res.json()
    if (!HEALTH_STATUSES.includes(j?.status)) return null
    const bySensor: Record<string, number> = {}
    for (const [k, v] of Object.entries<any>(j.last_scan?.by_sensor ?? {})) if (Number.isFinite(v?.published)) bySensor[k] = v.published
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
    const num = (v: unknown) => (Number.isFinite(v) ? (v as number) : undefined)
    return {
      status: j.status === 'ok' ? 'live' : j.status, base_url: str(j.base_url), node_rid: str(j.node_rid), access: str(j.access),
      peers: num(j.peers), objects: num(j.objects), bySensor,
    }
  } catch {
    return null
  }
}

/** The sensors' counts as the board's origins (merged by name, `kb` left out) in `SENSOR_NAMES`' order. */
function originsOf(bySensor: Record<string, number>): CommonsCount[] {
  const order = [...new Set(Object.values(SENSOR_NAMES))]
  const counts = new Map<string, number>()
  for (const [sensor, n] of Object.entries(bySensor)) {
    if (sensor === TYPED_SENSOR) continue
    const name = SENSOR_NAMES[sensor] ?? sensor
    counts.set(name, (counts.get(name) ?? 0) + n)
  }
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length)
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => rank(a.name) - rank(b.name))
}

function apiOf(root: string): { types: CommonsCount[]; records: number } {
  let files: string[]
  try {
    files = readdirSync(join(root, API_DIR)).filter(f => f.endsWith('.json') && f !== 'index.json').sort()
  } catch {
    throw new Error(`commons: cannot read ${API_DIR}`)
  }
  let records = 0
  const types = files.map(f => {
    const j = readJson(root, `${API_DIR}/${f}`)
    const list: any[] = Array.isArray(j) ? j : (Object.values(j ?? {}).find(Array.isArray) as any[] | undefined) ?? []
    records += list.filter(e => typeof e?.atUri === 'string' && e.atUri.startsWith('at://')).length
    return { name: f.replace(/\.json$/, ''), count: list.length }
  })
  return { types, records }
}

const toolsOf = (source: string) => [...source.matchAll(/\bdef\(\s*'([a-z_]+)'/g)].map(m => m[1]!)

export async function readCommons(input: CommonsInput, options: CommonsReadOptions = {}): Promise<PortalCommons> {
  const { root } = input
  const now = options.now ?? (() => new Date())
  const site = input.site.replace(/\/+$/, '')
  const manifest = readJson(root, MANIFEST)
  const knowledge = readJson(root, KNOWLEDGE)
  const api = apiOf(root)
  const tools = toolsOf(readText(root, MCP_CORE))
  const health = await readHealth(input.koiHealth, options)

  const bySensor: Record<string, number> = health && Object.keys(health.bySensor).length ? health.bySensor : (manifest.by_sensor ?? {})
  const total = health?.objects ?? manifest.object_count ?? 0
  const lexicons = knowledge?.exchange?.published_domains

  return {
    name: input.name,
    site,
    readAt: now().toISOString(),
    total,
    typed: bySensor[TYPED_SENSOR] ?? 0,
    origins: originsOf(bySensor),
    types: api.types,
    koi: health
      ? { status: health.status, address: health.base_url ?? null, rid: health.node_rid ?? input.koiRid ?? null, admission: health.access ?? null, peers: health.peers ?? null, checkedAt: now().toISOString() }
      : { status: 'snapshot', address: manifest.node_url ?? null, rid: input.koiRid ?? null, admission: null, peers: null, checkedAt: null },
    atproto: {
      did: typeof knowledge?.did === 'string' ? knowledge.did : null,
      records: api.records,
      lexicons: Array.isArray(lexicons) ? lexicons.filter((l: unknown): l is string => typeof l === 'string') : [],
      stage: input.atprotoStage ?? 'unset',
    },
    mcp: { endpoint: `${site}/mcp`, tools },
    api: { address: `${site}/api/index.json`, readers: input.siteReaders ?? 'Steward login' },
    peers: input.peers ?? [],
    asks: input.asks ?? [],
    next: input.next ?? [],
  }
}
