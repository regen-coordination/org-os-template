/** The membrane in code (spec 2026-11-27 §3.4), in one module. An item reaches a board only as `Admitted`, and
 *  `admit(why, raw)` is its only maker: an adapter reads what its source holds and hands the raw read over with the
 *  reason it may be shown; the rule for that reason (`RULES`) checks it and returns only the fields a page may draw.
 *  Adapters read; the membrane decides and picks. A config names a source kind, never a reader, so nothing in a
 *  portal file can reach a record this module would not let through.
 *
 *  The mutation check (scripts/membrane-mutation.ts) replaces the line marked MEMBRANE in `project` with
 *  `return raw`, in a temporary copy: the hostile config suite must then fail. Keep that line as it is. */
import { STANDINGS, type Admitted, type Standing, type WallItem, type Why } from '../../../app/src/portal/wall/wall.model.ts'
import { countryOf } from './place.ts'
import type { ListItem } from './shape.ts'

export class MembraneError extends Error {}
const reasons = new WeakMap<object, Why>()
const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
/** The framework's own gate on a record (`public_use`, toolkit-framework PUBLISHABLE_PUBLIC_USE): any other value is
 *  not for a public page. */
export const PUBLIC_USE = ['ok-with-caveat', 'source-linked-unreviewed', 'reviewed-for-explanation', 'reviewed-for-guidance']
/** What a page says of a note nobody has reviewed. It comes from `public_use`, never from `maturity`. */
const unreviewed = (use: unknown) => use === 'source-linked-unreviewed'
export const NETWORK = 'org.orgosnetwork'

/** The first sentences of a long text, up to about `max` characters, never cut inside a word. */
const firstSentences = (text: string, max: number): string => {
  const para = text.split(/\n\s*\n/)[0]!.replace(/\s+/g, ' ').trim()
  if (para.length <= max) return para
  const cut = para.slice(0, max), end = cut.lastIndexOf('. ')
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}
const word = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const https = (v: unknown): string | undefined => { const s = word(v); return s && HTTPS.test(s) ? s : undefined }
const day = (v: unknown): string | undefined => { const s = word(v); return s && ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s.slice(0, 10) : undefined }
/** Only the display fields, each a string; nothing else leaves. */
function item(fields: Record<string, unknown>): WallItem {
  const out: WallItem = {}
  for (const k of ['title', 'text', 'caption', 'meta'] as const) { const v = word(fields[k]); if (v) out[k] = v }
  const href = https(fields.href); if (href) out.href = href
  const image = word(fields.image); if (image && !image.startsWith('/') && !image.split('/').includes('..') && !/^[a-z]+:/i.test(image)) out.image = image
  const d = day(fields.date); if (d) out.date = d
  return out
}
const KIND_WORDS: Record<string, string> = {
  'xyz.regencoordination.kb.claimEvidence': 'claim', 'xyz.regencoordination.kb.conceptLineage': 'lineage', 'xyz.regencoordination.kb.encyclopediaEntry': 'entry',
  'org.orgosnetwork.need': 'need', 'org.orgosnetwork.offer': 'offer', 'app.certified.actor.organization': 'Certified profile',
}
export const kindWord = (collection: string) => KIND_WORDS[collection] ?? (collection.split('.').pop() ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
export const dateOfRecord = (r: Record<string, unknown>): string | undefined => { for (const k of ['createdAt', 'last_reviewed']) { const s = word(r[k]); if (s && ISO.test(s) && !Number.isNaN(Date.parse(s))) return s } return undefined }

/** A record an account published, as the index or the account read it: who published it, and the record. */
export interface RawRecord { member: { name: string; did: string; connect?: boolean } | undefined; collection: string; uri: string; record: Record<string, unknown> }
/** One public record, or nothing: a member the index reads and who has not asked not to be connected; a need or
 *  offer only while open; a commons record only with a public_use the commons gives for the open. */
function publicRecord(raw: RawRecord): WallItem | null {
  const { member, collection, record } = raw
  if (!member || member.connect === false) return null
  // what the index adapter counted or joined from records it read (a member's card, a topic, an edge): display
  // fields only, the publisher still one the index reads
  if (collection.startsWith('index#')) return item(record)
  if (record.public_use !== undefined && !PUBLIC_USE.includes(String(record.public_use))) return null
  if (collection === `${NETWORK}.profile`) return item({ title: word(record.name) ?? member.name, text: record.description, href: record.homepage, meta: member.name })
  if (collection === 'app.certified.actor.organization') {
    const long = word((record.longDescription as { value?: unknown } | undefined)?.value) ?? word(record.longDescription)
    const site = (Array.isArray(record.urls) ? record.urls : []).map((u: any) => (typeof u === 'string' ? u : u?.url)).find((u: unknown) => https(u))
    return item({ title: word(record.displayName) ?? word(record.name) ?? member.name, text: word(record.shortDescription) ?? word(record.description) ?? (long ? firstSentences(long, 280) : undefined), href: site, meta: 'its Certified profile' })
  }
  if (collection === `${NETWORK}.link`) {
    const rel = word(record.relation)
    return item({ title: member.name, text: word(record.network) ?? word(record.subject), meta: rel === 'memberOf' ? 'member of' : rel === 'hasMember' ? 'has member' : rel === 'peerOf' ? 'peer of' : rel })
  }
  if (collection === `${NETWORK}.need` || collection === `${NETWORK}.offer`) {
    if (record.status !== 'open') return null
    return item({ title: kindWord(collection), text: record.title, caption: record.text, meta: member.name, date: dateOfRecord(record) })
  }
  // an update on a group's work: the group, the date and where it was published (LD-2026-055 item 2), never its own title
  if (collection === 'org.hypercerts.context.attachment') return item({ title: member.name, meta: 'posted an update', date: dateOfRecord(record) })
  return item({ title: kindWord(collection), text: word(record.title) ?? word(record.name) ?? word(record.displayName), caption: record.summary, meta: unreviewed(record.public_use) ? `${member.name} · unreviewed` : member.name, date: dateOfRecord(record), href: record.url })
}

/** A funding entry co-fund read from a party's public pages: always shown as read, with where and when. Never an
 *  address, a payout route, a reviewer or a person. */
export interface RawFunding { kind: 'funder' | 'pool' | 'call'; entry: Record<string, unknown> }
function fundingEntry(raw: RawFunding): WallItem | null {
  const e = raw.entry
  if (e.withdrawn_at !== undefined || (e.status !== undefined && e.status !== 'reviewed')) return null
  const src = https(e.source)
  const meta = ['read', src ? `from ${new URL(src).host}` : undefined, day(e.retrieved_at)].filter(Boolean).join(' · ')
  const closes = day(e.closes)
  const what = raw.kind === 'call' ? (closes ? `open call, closes ${closes}` : 'open call') : raw.kind
  return item({ title: word(e.name) ?? word(e.title), meta: `${what} · ${meta}`, href: e.url ?? e.homepage })
}

const RULES: { [W in Why]: (raw: any) => object | null } = {
  // Everything in a portal file is published with it: its own items, display fields only.
  'in the portal file': (raw: ListItem) => item(raw as Record<string, unknown>),
  'development record, public fields': (raw: Record<string, unknown>) => {
    if (typeof raw?.standing !== 'string' || !(STANDINGS as readonly string[]).includes(raw.standing)) throw new MembraneError(`a standing must be one of ${STANDINGS.join(', ')}`)
    if (typeof raw.layer !== 'string' || raw.layer.trim() === '') throw new MembraneError('a project record names its layer')
    return { word: raw.standing as Standing, layer: raw.layer }
  },
  'a public repository': (raw: { field: 'address' | 'licence' | 'release'; repo: Record<string, any>; release?: Record<string, any> }) => {
    if (raw.repo?.private !== false || !https(raw.repo.html_url)) throw new MembraneError('not a public repository')
    if (raw.field === 'address') return item({ title: 'Repository', text: raw.repo.full_name, href: raw.repo.html_url })
    if (raw.field === 'licence') { const s = word(raw.repo.license?.spdx_id); return item({ title: 'Licence', text: s && s !== 'NOASSERTION' ? s : 'no licence file' }) }
    return raw.release && word(raw.release.tag_name) ? item({ title: 'Latest release', text: raw.release.tag_name, date: raw.release.published_at, href: raw.release.html_url }) : null
  },
  'a published portal': (raw: { name: string; audience: string; title: string; headline: string; url?: string }) => {
    if (raw.audience !== 'public') throw new MembraneError(`portals/${raw.name}.yaml is a members portal; a public page cannot point to it`)
    return item({ title: raw.title, text: raw.headline, href: raw.url })
  },
  'published to the index': publicRecord,
  'on the account': publicRecord,
  'read from public pages': fundingEntry,
  // the network's reading of Certified: a group's name, country (never the place as written: it may be an address), kinds, point and page; an update's group, date and link.
  // What a group wrote (`asPublished`, an older reading's `title` and `text`) is never read here.
  'read from Certified': (raw: { of: 'group' | 'update'; record: Record<string, any> }) => {
    const link = https(raw.record.short?.link)
    if (!link) return null
    if (raw.of === 'update') return item({ title: raw.record.short.group, date: raw.record.short.date, href: link })
    const out = item({ title: raw.record.name, text: countryOf(raw.record.place?.name), meta: (Array.isArray(raw.record.types) ? raw.record.types : []).filter((t: unknown) => typeof t === 'string' && /^[a-z][a-z-]{0,39}$/.test(t)).join(', '), href: link })
    const { lat, lon } = raw.record.place ?? {}
    if (typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) out.at = [Math.round(lat * 100) / 100, Math.round(lon * 100) / 100]
    return out
  },
  // a library's own public files: the note's title, its date and where it is, with what its public_use says of review
  'published as plain files': (raw: Record<string, any>) => {
    const use = String(raw.publicUse ?? ''), link = https(raw.short?.link)
    if (!link || !PUBLIC_USE.includes(use) || ['held', 'deprecated', 'archived'].includes(String(raw.maturity ?? ''))) return null
    const mark = unreviewed(use) ? 'unreviewed' : raw.review === 'unclear' ? 'review unclear' : undefined
    const group = word(raw.short?.group)
    return item({ title: raw.asPublished?.title, date: raw.short?.date, href: link, meta: [group, mark].filter(Boolean).join(' · ') })
  },
  // the instance's private folder, read only by a members' build: display fields, as a portal file's own items
  'for members only': (raw: Record<string, unknown>) => item({ title: raw.title, text: raw.text, date: raw.date instanceof Date ? raw.date.toISOString().slice(0, 10) : raw.date, href: raw.href }),
  'a public calendar': (raw: { summary?: unknown; start?: unknown; url?: unknown }) => {
    const d = day(raw.start)
    return d ? item({ title: raw.summary, date: d, href: raw.url }) : null
  },
}

/** The one projection: what the rule for `why` lets through of `raw`, or nothing. */
export function project(why: Why, raw: unknown): object | null {
  return RULES[why](raw) // MEMBRANE: the one projection
}

export function admit(why: 'development record, public fields', raw: unknown): Admitted<{ word: Standing; layer: string }>
export function admit(why: Why, raw: unknown): Admitted<WallItem> | null
export function admit(why: Why, raw: unknown): object | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`admit: ${JSON.stringify(raw)} is not an item`)
  const out = project(why, raw)
  if (out === null) return null
  reasons.set(out, why)
  return out
}

/** Why an item was let through; undefined for anything `admit` did not make. */
export const whyOf = (x: object): Why | undefined => reasons.get(x)

/** The `list` source: items written in the portal file itself. */
export function readList(spec: { list: ListItem[] }): Admitted<WallItem>[] {
  return spec.list.map(i => admit('in the portal file', { ...i })).filter((x): x is Admitted<WallItem> => x !== null)
}
