/** The membrane in code (spec 2026-11-27 §3.4), in one module. An item reaches a board only as `Admitted`, and
 *  `admit(why, raw)` is its only maker: an adapter reads what its source holds and hands the raw read over with the
 *  reason it may be shown; the rule for that reason (`RULES`) checks it and returns only the fields a page may draw.
 *  Adapters read; the membrane decides and picks. A config names a source kind, never a reader, so nothing in a
 *  portal file can reach a record this module would not let through.
 *
 *  The mutation check (packages/admin/scripts/membrane-mutation.ts) replaces the line marked MEMBRANE in `project` with
 *  `return raw`, in a temporary copy: the hostile config suite must then fail. Keep that line as it is. */
import { MAILTO, STANDINGS, type Admitted, type NoteKind, type OwnEntry, type Standing, type WallCard, type WallItem, type Why } from './model.ts'
import { countryOf } from './place.ts'
// types only, erased when it runs: shape.ts reads yaml, so it stays in admin until line d (README)
import type { ListItem, ShelfNote } from './shape.ts'
// The show rule (packages/show-rule, line c): the public uses are the floor's own list, never a copy here (S1), and the
// network's lexicon authority is one name (S2).
import { NETWORK, PUBLIC_USE, caveatOf, isNote, mayDraw, mayDrawForMembers, dayOf, hasReview, inFileNames, isUnreviewed as unreviewed, markOf, reviewGiven, withoutReorders, withoutUnseen } from './showRule.ts'

/** The readings the show rule admits for a board of their own (0.4.0, 0.5.0): drawn by that board only, never by an account
 *  board's collection, the account path or the index path (p7C's S2; p7D, 'LINE 4, YOUR FOUR ASKS, RULED' (1)). The show
 *  rule says what a page may draw; which board draws it is the engine's. */
export const OWN_BOARD_ONLY: ReadonlySet<string> = new Set(['site.standard.document', 'site.standard.publication',
  'app.bsky.feed.post', 'social.grain.gallery', 'social.grain.photo', 'social.grain.gallery.item', 'buzz.bookhive.book',
  'network.cosmik.collection', 'network.cosmik.card', 'network.cosmik.collectionLink', 'network.cosmik.collectionLinkRemoval', 'cx.vmx.matadisco'])

import { WORDS, markIn, type Words } from './words.ts'

export class MembraneError extends Error {}
const reasons = new WeakMap<object, Why>()
/** The title each admitted note shows. */
const titles = new WeakMap<object, string | undefined>()
const cards = new WeakMap<object, WallCard>()
/** A note's addresses as its record writes them, drawn or not: the note rule reads them, so a note is left out by the same
 *  answer on every board that draws it (swarm U, F4). */
const links = new WeakMap<object, string[]>()
/** The address of the record each item was admitted from (0.4.0): the item rule answers once for a record. */
const addresses = new WeakMap<object, string>()
/** The admitted notes shared with a caveat their keepers have not written yet. */
const unwritten = new WeakSet<object>()
/** What an item draws of a group's own words, read from its record in the index, and whose they are (the amount rule on index
 *  boards keys on whose record it is: p7D, 18 Dec 2026). A member's description is not among them in 0.4.1 (ruled). */
const ownWords = new WeakMap<object, { by: string; words: string[] }>()
/** What a table's row says of an admitted note's caveat: a short mark, never its words (a page quotes no note's caveat, Luiz 3 Dec). */
const rowMarks = new WeakMap<object, string>()
const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
export { NETWORK }

const word = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
/** A group's name from its own profile, drawn without the characters that turn or hide what is around them (withoutReorders:
 *  joiners and selectors kept, which scripts and emoji need); one of nothing seen (withoutUnseen) is no name (0.4.3, the
 *  same rule as the page's own account's name; p7D's lead 3, corrected). */
const nameWord = (v: unknown): string | undefined => (typeof v === 'string' && withoutUnseen(v).trim() ? withoutReorders(v).trim() : undefined)
const https = (v: unknown): string | undefined => { const s = word(v); return s && HTTPS.test(s) ? s : undefined }
const day = dayOf
/** Only the display fields, each a string; nothing else leaves. */
function item(fields: Record<string, unknown>): WallItem {
  const out: WallItem = {}
  for (const k of ['title', 'text', 'caption', 'meta'] as const) { const v = word(fields[k]); if (v) out[k] = v }
  const href = https(fields.href); if (href) out.href = href
  const begin = https(fields.begin); if (begin) out.begin = begin
  const image = word(fields.image); if (image && !image.startsWith('/') && !image.split('/').includes('..') && !/^[a-z]+:/i.test(image)) out.image = image
  const d = day(fields.date); if (d) out.date = d
  return out
}
/** A note's kind, by the last name of its record's type, whoever publishes that type. */
const NOTE_KIND_OF: Record<string, NoteKind> = { encyclopediaEntry: 'entry', claimEvidence: 'claim', conceptLineage: 'lineage', signal: 'signal' }
export const kindWord = (collection: string, W: Words = WORDS.en) => W.kindOf(collection)
export const dateOfRecord = (r: Record<string, unknown>): string | undefined => { for (const k of ['createdAt', 'last_reviewed']) { const s = word(r[k]); if (s && ISO.test(s) && !Number.isNaN(Date.parse(s))) return s } return undefined }

/** A record an account published, as the index or the account read it: who published it, and the record. */
export interface RawRecord { member: { name: string; did: string; connect?: boolean } | undefined; collection: string; uri: string; record: Record<string, unknown>; made?: typeof MADE; /** Read from the group's own account, not through the index: said on its card. An adapter's word, never a record's. */ own?: true }
// The members' layer (which collections a public page may draw, and which only members may) is the show rule's
// (line c, STEP-C §3); re-exported for the engine's callers.
export { isNote, mayDraw, mayDrawForMembers }
/** The marker of what an adapter counted or joined itself. A record cannot carry it: it is an object only this module has. */
export const MADE = Symbol('made by the adapter')

/** A note's public_use, in either spelling of the key: one of the gate's words, or nothing. Two that disagree are nothing. */
function publicUse(r: Record<string, unknown>): string | undefined {
  const said = ['public_use', 'publicUse'].filter(k => r[k] !== undefined).map(k => r[k])
  return said.length > 0 && said.every(u => u === said[0] && typeof u === 'string' && PUBLIC_USE.includes(u)) ? said[0] as string : undefined
}
// Drafts: what a page says of a note's review, from the show rule (line c, STEP-C §3); re-exported for the Hub's callers.
export { hasReview, markOf }
const kept = (r: Record<string, unknown>) => !['held', 'deprecated', 'archived'].includes(String(r.maturity ?? ''))

/** What a page draws of a record's caveat (the show rule's caveatOf), in the language's words: the standard sentence and the
 *  short marks are the language's, a caveat its keepers wrote is theirs and is never translated. */
type Caveat = { row: string; tile: string; open: string } | { hide: true } | null
function caveatIn(W: Words, record: Record<string, unknown> | null | undefined): Caveat {
  const c = caveatOf(record)
  if (!c || 'hide' in c) return c
  return c.tile === '' ? { row: W.caveatMark, tile: '', open: W.caveatUnwritten } : { row: c.row, tile: W.caveatWritten, open: W.caveatWritten }
}

/** One public record, or nothing: a member the index reads and who has not asked not to be connected; a need or
 *  offer only while open; a note only with a public_use in the gate's words. What a group wrote about itself or its work
 *  (a description, a summary, a text, an update's title) is not read here. */
function publicRecord(raw: RawRecord, W: Words): WallItem | null {
  const { member, collection, record } = raw
  if (!member || member.connect === false) return null
  // what the index adapter counted or joined from records it read (a member's card, a topic, an edge): display
  // fields only, the publisher still one the index reads
  if (raw.made === MADE) return item(record)
  if (!mayDraw(collection)) return null
  // the show rule lists a post people wrote and its publication (0.4.0) for a Writing board, which draws them through its
  // own rule ('a post people wrote') and its guards; no other reader draws them (p7C's read, S2)
  if (OWN_BOARD_ONLY.has(collection)) return null
  if (collection === `${NETWORK}.profile`) return item({ title: nameWord(record.name) ?? member.name, text: record.description, href: record.homepage, meta: member.name })
  if (collection === 'app.certified.actor.organization') {
    const site = (Array.isArray(record.urls) ? record.urls : []).map((u: any) => (typeof u === 'string' ? u : u?.url)).find((u: unknown) => https(u))
    return item({ title: nameWord(record.displayName) ?? nameWord(record.name) ?? member.name, href: site, meta: W.certifiedProfile })
  }
  if (collection === `${NETWORK}.link`) {
    const rel = word(record.relation)
    return item({ title: member.name, text: word(record.network) ?? word(record.subject), meta: W.relation(rel) })
  }
  if (collection === `${NETWORK}.need` || collection === `${NETWORK}.offer`) {
    if (record.status !== 'open') return null
    return item({ title: kindWord(collection, W), text: record.title, meta: member.name, date: dateOfRecord(record) })
  }
  // an update on a group's work: the group, the date and where it was published (LD-2026-055 item 2), never its own title
  if (collection === 'org.hypercerts.context.attachment') return item({ title: member.name, meta: W.postedAnUpdate, date: dateOfRecord(record) })
  // a note: either edition of the types, read in the file's names; one that says both editions is not read
  const note = inFileNames(collection, record), use = note ? publicUse(note) : undefined
  if (!note || !use || !kept(note)) return null
  // a note shared with a caveat (LD-2026-081 item 14): its own, cut to a row's length, or the short mark; one that says
  // to ask first is not drawn
  const caveat = caveatIn(W, { ...note, public_use: use })
  if (caveat && 'hide' in caveat) return null
  return item({ title: kindWord(collection, W), text: word(note.title) ?? word(note.name) ?? word(note.displayName), meta: [member.name, markIn(W, markOf(use, note.ai_assisted === true, hasReview(note))), caveat?.row].filter(Boolean).join(' · '), date: dateOfRecord(note), href: note.url })
}

/** A funding entry co-fund read from a party's public pages: always shown as read, with where and when. Never an
 *  address, a payout route, a reviewer or a person. */
export interface RawFunding { kind: 'funder' | 'pool' | 'call'; entry: Record<string, unknown> }
function fundingEntry(raw: RawFunding, W: Words): WallItem | null {
  const e = raw.entry
  if (e.withdrawn_at !== undefined || (e.status !== undefined && e.status !== 'reviewed')) return null
  const src = https(e.source)
  return item({ title: word(e.name) ?? word(e.title), meta: W.funding(raw.kind, day(e.closes), src ? new URL(src).host : undefined, day(e.retrieved_at)), href: e.url ?? e.homepage })
}

/** How a note was read, for a line of its own and for one that follows the library's name. */
/** A collection note's kind (wall6): what its file says, or a site where it was read from one and says none. */
const kindOfNote = (n: ShelfNote): NoteKind | undefined => n.kind ?? (n.how === 'site' && n.href ? 'site' : undefined)
/** The reading's word for what a date is of, in a reader's. Any other word is not repeated. */
const DATED = new Map<unknown, NonNullable<WallItem['dated']>>([['reviewed', 'reviewed'], ['firstSeen', 'first read'], ['created', 'posted']])
/** Any of these on a note says it was published on another group's behalf (kms claims): it is not the group's own. */
const CLAIMED = ['claim_for', 'claim_status', 'claim_node_did', 'claim_checked_on', 'publisher', 'superseded_by']

/** What a collection note's own line says beside it: its file's word for its review, in the page's words, and its caveat as written. */
const shelfMark = (W: Words, n: ShelfNote): string => [n.review === 'unreviewed' ? W.unreviewed : n.review === 'unclear' ? W.unclear : undefined, word(n.caveat)].filter(Boolean).join(' · ')

/** An entry's texts a page with its own look draws, by its kind: the fields the library tool draws as an entry's body, the
 *  one that says what it is first. */
export const OWN_TEXTS: Record<string, readonly string[]> = {
  'encyclopedia-entry': ['summary', 'known_tensions'], 'concept-lineage': ['short_description', 'toolkit_usage', 'adjacent_meanings', 'important_distinctions'],
  'claim-evidence': ['claim', 'evidence'], 'option-entry': ['use_cases', 'not_for', 'context', 'scale', 'failure_modes'], resource: ['summary'], signal: ['summary'],
}

type Rules = { [Y in Why]: (raw: any, W: Words) => object | null }
const RULES_IN: Rules = {
  // Everything in a portal file is published with it: its own items, display fields only.
  'in the portal file': (raw: ListItem) => {
    const out = raw.read === undefined ? item(raw as Record<string, unknown>) : item({ ...raw, date: raw.read })
    // a contact item's email (0.4.5, item d): the file's rule has let only one address through, and never on a page that was read
    if (raw.read === undefined && typeof raw.href === 'string' && MAILTO.test(raw.href)) out.href = raw.href
    if (raw.read !== undefined && out.date) out.dated = 'read'
    out.written = true
    return out
  },
  'development record, public fields': (raw: Record<string, unknown>) => {
    if (typeof raw?.standing !== 'string' || !(STANDINGS as readonly string[]).includes(raw.standing)) throw new MembraneError(`a standing must be one of ${STANDINGS.join(', ')}`)
    if (typeof raw.layer !== 'string' || raw.layer.trim() === '') throw new MembraneError('a project record names its layer')
    return { word: raw.standing as Standing, layer: raw.layer }
  },
  'a public repository': (raw: { field: 'address' | 'licence' | 'release'; repo: Record<string, any>; release?: Record<string, any> }, W) => {
    if (raw.repo?.private !== false || !https(raw.repo.html_url)) throw new MembraneError('not a public repository')
    if (raw.field === 'address') return item({ title: W.repository.address, text: raw.repo.full_name, href: raw.repo.html_url })
    if (raw.field === 'licence') { const s = word(raw.repo.license?.spdx_id); return item({ title: W.repository.licence, text: s && s !== 'NOASSERTION' ? s : W.repository.none }) }
    return raw.release && word(raw.release.tag_name) ? item({ title: W.repository.release, text: raw.release.tag_name, date: raw.release.published_at, href: raw.release.html_url }) : null
  },
  'a published portal': (raw: { name: string; audience: string; title: string; headline: string; url?: string }) => {
    if (raw.audience !== 'public') throw new MembraneError(`portals/${raw.name}.yaml is a members portal; a public page cannot point to it`)
    return item({ title: raw.title, text: raw.headline, href: raw.url })
  },
  'published to the index': publicRecord,
  'on the account': publicRecord,
  'read from public pages': fundingEntry,
  // the network's reading of Certified: a group's name, country (never the place as written: it may be an address), kinds, point and page; an update's group, date and link.
  // What a group wrote of itself or its work (`asPublished`, an older reading's `title` and `text`) is never read by this rule.
  'read from Certified': (raw: { of: 'group' | 'update'; record: Record<string, any> }) => {
    const link = https(raw.record.short?.link)
    if (!link) return null
    if (raw.of === 'update') return item({ title: raw.record.short.group, date: raw.record.short.date, href: link })
    const out = item({ title: raw.record.name, text: countryOf(raw.record.place?.name), meta: (Array.isArray(raw.record.types) ? raw.record.types : []).filter((t: unknown) => typeof t === 'string' && /^[a-z][a-z-]{0,39}$/.test(t)).join(', '), href: link })
    const { lat, lon } = raw.record.place ?? {}
    // a place that gives no country gives no point either: nothing else says where it is
    // about 10 km, cut by the reading and never here: a finer one is no point (the operator, 29 Nov 2026); 0,0 is a map's empty form
    const cut = (n: unknown, max: number): n is number => typeof n === 'number' && Math.abs(n) <= max && n === Math.round(n * 10) / 10
    if (out.text && cut(lat, 90) && cut(lon, 180) && !(lat === 0 && lon === 0)) out.at = [lat, lon]
    return out
  },
  // a library's own public files: the note's title, its date and where it is, with what its public_use says of review.
  // The title is the one thing here the group wrote. It is the reading's `short.title`, which it gives only to a note the
  // group published itself (READS.md 4b), never `asPublished.title`. It shows by LD-2026-055 item 5, after the names
  // in the people file have been looked for in it (titles.ts). The summary does not.
  'published as plain files': (raw: Record<string, any>, W) => {
    const use = publicUse(raw) ?? '', link = https(raw.short?.link)
    if (!link || !PUBLIC_USE.includes(use) || !kept(raw)) return null
    // the reading gives no day of a note that says both, so its own word stands for the day; an older one has that word alone
    const said = raw.review === 'unclear' || raw.review === 'reviewed'
    const unknown = raw.review !== undefined && !said && raw.review !== 'unreviewed'
    const mark = unknown ? W.unreviewed : markIn(W, raw.aiAssisted === undefined && raw.review === 'unclear' ? markOf(use, true, true) : markOf(use, raw.aiAssisted === true, said && reviewGiven(raw)))
    const group = word(raw.short?.group), title = word(raw.short?.title)
    if (!title) return null // the reading gives a title only to a note a group published itself, in its own library
    const caveat = caveatIn(W, { public_use: use, caveat: raw.caveat })
    if (caveat && 'hide' in caveat) return null
    // it stands among a collection's notes: a caveat nobody wrote is the board's to say, once
    const out = item({ title, date: raw.short?.date, href: link, meta: [group, mark, caveat?.tile && caveat.row].filter(Boolean).join(' · ') })
    const dated = out.date ? DATED.get(raw.short?.dateKind) : undefined
    // only what a person reviewed is said to be reviewed: not what is marked, nor what carries a day and no review
    if (dated && (dated !== 'reviewed' || (!mark && raw.review === 'reviewed' && reviewGiven(raw)))) out.dated = dated
    return out
  },
  // the group's own note, as it published it: its title, its review and where it is; nothing it says of who found it
  'this group’s own library': (raw: { note: Record<string, unknown>; home: Record<string, unknown>; href?: unknown }, W) => {
    const both = [raw.note, raw.home], title = word(raw.note.title)
    if (!title || !both.every(r => publicUse(r) && kept(r) && !CLAIMED.some(k => Object.hasOwn(r, k)))) return null
    const mark = both.some(r => unreviewed(publicUse(r)!)) ? W.unreviewed : markIn(W, markOf(undefined, both.some(r => r.ai_assisted === true), both.every(hasReview)))
    const caveat = caveatIn(W, { public_use: publicUse(raw.note), caveat: raw.note.caveat })
    if (caveat && 'hide' in caveat) return null
    // a day of review shows only where both records have a maturity a review gives: an earlier answer may have written it
    const out = item({ title, href: raw.href, meta: [mark, caveat?.tile && caveat.row].filter(Boolean).join(' · ') || undefined, ...(mark || !both.every(reviewGiven) ? {} : { date: raw.note.last_reviewed }) })
    if (out.date) out.dated = 'reviewed'
    return out
  },
  // the same note under the same rule, for its own page (0.5.0; the architect, 30 Dec 2026): its published words are drawn
  // whole, by a list of fields, from its published copy alone. Its review is the rule's one answer, from both records
  'an entry on a page with its own look': (raw: { kind: string; note: Record<string, unknown>; home: Record<string, unknown>; preview?: boolean }, W): OwnEntry | null => {
    const { note, home } = raw, both = [note, home]
    if (RULES_IN['this group’s own library'](raw, W) === null) return null
    const mark = both.some(r => unreviewed(publicUse(r)!)) ? W.unreviewed : markOf(undefined, false, both.every(hasReview)), at = day(note.last_reviewed)
    const texts: OwnEntry['texts'] = {}
    for (const f of OWN_TEXTS[raw.kind] ?? []) {
      const v = note[f], t = Array.isArray(v) ? v.map(word).filter((x): x is string => x !== undefined) : word(v)
      if (t !== undefined && t.length > 0) texts[f] = t
    }
    const subjects = (v: unknown) => [...new Set((Array.isArray(v) ? v : [v]).map(word).filter((x): x is string => x !== undefined))]
    const own = subjects(note.domain), c = caveatIn(W, { public_use: publicUse(note), caveat: note.caveat }), url = raw.kind === 'resource' ? https(note.url) : undefined
    return {
      id: String(note.id), type: raw.kind, title: word(note.title)!, subjects: own.length > 0 || !raw.preview ? own : subjects(home.domain), texts, ...(url ? { url } : {}),
      review: mark || !at ? 'unreviewed' : { ai: both.some(r => r.ai_assisted === true), day: at },
      ...(c && !('hide' in c) ? { caveat: c.tile === '' ? W.caveatUnwritten : c.row } : {}),
    }
  },
  // the instance's private folder, read only by a members' build: display fields, as a portal file's own items
  'for members only': (raw: Record<string, unknown>) => item({ title: raw.title, text: raw.text, date: raw.date instanceof Date ? raw.date.toISOString().slice(0, 10) : raw.date, href: raw.href }),
  // a note of a commons (spec 2026-11-29 §9): the keeper of the page read it and wrote where, how and when. Its title is
  // another group's, so it is checked against the people file as any note's is. The record names the library and the note.
  'read for a collection': (raw: { as: 'collections' | 'record'; shelf: unknown; note: ShelfNote }, W) => {
    const n = raw.note, [how, via] = W.howRead[n.how]
    // what the note's own line says beside it is said on the page, or the note is not on it (the file is refused: shape.ts)
    const mark = shelfMark(W, n) || undefined
    const out = raw.as === 'record'
      ? item({ title: n.library, text: n.title, caption: via, meta: mark, href: n.href, date: n.read })
      : item({ title: n.title, text: `${word(n.library)} · ${how}`, meta: mark, href: n.href, date: n.read })
    if (out.date) out.dated = 'read'
    const shelf = word(raw.shelf), library = word(n.library)
    if (shelf) out.shelf = shelf
    if (library) out.library = library
    if (n.how === 'test') out.test = true
    const kind = kindOfNote(n); if (kind) out.noteKind = kind
    return out
  },
  // a note of the index among its subject's: the same record, the same rule, its title first and its library beside it
  'a note of a collection': (raw: RawRecord, W) => {
    const ok = isNote(raw.collection) && raw.made !== MADE ? publicRecord(raw, W) : null
    const r = inFileNames(raw.collection, raw.record)
    if (!ok?.text || !raw.member || !r) return null
    // a tile quotes nothing (Luiz, 3 Dec): a caveat is a short mark on it, never its words; one nobody wrote is its board's to say
    const caveat = caveatIn(W, { ...r, public_use: publicUse(r) })
    const out = item({ title: ok.text, text: `${raw.member.name} · ${kindWord(raw.collection, W)}`, meta: [markIn(W, markOf(publicUse(r), r.ai_assisted === true, hasReview(r))), caveat && 'tile' in caveat ? caveat.tile : undefined].filter(Boolean).join(' · ') || undefined, date: ok.date }), shelf = word(r.domain)?.replace(/[-_]+/g, ' ').trim()
    if (shelf) out.shelf = shelf
    out.library = raw.member.name
    // its kind is its record's own (wall6): an entry, a claim, a lineage, a signal; a resource that is an address is a site
    const k = raw.collection.split('.').pop() ?? '', kind: NoteKind | undefined = NOTE_KIND_OF[k] ?? (k === 'resource' && site(r.url) ? 'site' : undefined)
    if (kind) out.noteKind = kind
    if (kind === 'site') out.href = site(r.url)!.href // its face shows the address, and its title is the way there
    // the group's own note leads to its page where its record names one; an address is never made up for it (p7D, 12 Dec, R-e)
    const page = raw.own === true ? site(r.commons_page) : undefined
    if (page) out.href = page.href
    return out
  },
  'a public calendar': (raw: { summary?: unknown; start?: unknown; url?: unknown }) => {
    const d = day(raw.start)
    return d ? item({ title: raw.summary, date: d, href: raw.url }) : null
  },
  // a link the group gathered in a reading list (line e, phase B): the page's title, else its host; the list's name as the
  // group wrote it. Both are checked for names on the board; nothing else of the list or the page is read
  'a reading list on the account': (raw: { list: unknown; link?: { url?: unknown; title?: unknown; added?: unknown } }) => {
    const at = site(raw.link?.url)
    return at ? item({ title: word(raw.link!.title) ?? at.host, href: at.href, date: raw.link!.added, meta: raw.list }) : null
  },
  // a dataset the group points to (line e, phase B): no record gives it a title, so its metadata's address is its name, and
  // its link says where it leads. Its picture is one the static build copied in and named by its hash, or none
  'a dataset on the account': (raw: { dataset?: { metadata?: unknown; published?: unknown; tags?: unknown }; preview?: unknown }, W: Words) => {
    const at = site(raw.dataset?.metadata)
    if (!at) return null
    const u = new URL(at.href), named = `${at.host}${u.pathname === '/' ? '' : u.pathname}`
    const tags = (Array.isArray(raw.dataset!.tags) ? raw.dataset!.tags : []).map(word).filter((t): t is string => t !== undefined).slice(0, 3)
    const out = item({ title: named.length > TITLE_MAX ? `${named.slice(0, TITLE_MAX - 1)}…` : named, href: at.href, date: raw.dataset!.published, caption: W.toMetadata, meta: tags.join(' · ') })
    const preview = word(raw.preview)
    if (preview && PREVIEW.test(preview)) out.preview = preview
    return out
  },
  // a post people wrote in their own tools (0.4.7, the Writing board): its title, its description as read (cut), its day, its
  // link, and on one line its publication's name or its site's host, the mark where it is not verified, its writer by a
  // verified handle, and a few tags. Never a cover, the post's text, its contributors or a display name: the reader gives none
  'a post people wrote': (raw: { post?: { title?: unknown; description?: unknown; published?: unknown; href?: unknown; from?: unknown; handle?: unknown; tags?: unknown; verified?: unknown } }, W: Words) => {
    const p = raw.post, at = site(p?.href)
    if (!p || !at || !word(p.title) || !word(p.from)) return null
    const handle = word(p.handle), tags = (Array.isArray(p.tags) ? p.tags : []).map(word).filter((t): t is string => t !== undefined).slice(0, 3)
    const out = item({ title: p.title, text: p.description, href: at.href, date: p.published, meta: [word(p.from), p.verified === true ? undefined : W.notVerified, handle ? `@${handle}` : undefined, ...tags].filter(Boolean).join(' · ') })
    if (out.date) out.dated = 'posted'
    return out
  },
  // a group's own short post (0.4.8, the News board): its text as read (a link in it as plain text with its address), its
  // day, its own address on bsky.app; its pictures only as files the build copied in, each with its alt; an outside link by
  // its https address and title; the line to see the post where something of it is not drawn. Never a count, a picture
  // with no alt, or anything else of the record: the reader gives none
  'a short post': (raw: { post?: { text?: unknown; href?: unknown; published?: unknown; pictures?: unknown; link?: unknown; seePost?: unknown } }, W: Words) => {
    const p = raw.post, at = site(p?.href)
    if (!p || !at || !at.href.startsWith('https://bsky.app/profile/')) return null
    const pictures = (Array.isArray(p.pictures) ? p.pictures : []).slice(0, 4).flatMap((x: unknown) => {
      const src = typeof x === 'object' && x !== null ? word((x as { src?: unknown }).src) : undefined, alt = typeof x === 'object' && x !== null ? word((x as { alt?: unknown }).alt) : undefined
      return src && alt && PREVIEW.test(src) ? [{ src, alt }] : []
    })
    const l = typeof p.link === 'object' && p.link !== null ? p.link as { href?: unknown; title?: unknown } : undefined, to = site(l?.href), title = word(l?.title)
    const out = item({ text: p.text, href: at.href, date: p.published, caption: p.seePost === true ? W.seeThePost : undefined })
    if (!out.text && pictures.length === 0 && !to && !out.caption) return null
    if (out.date) out.dated = 'posted'
    if (pictures.length > 0) out.pictures = pictures
    if (to) out.link = { href: to.href, ...(title ? { title } : {}) }
    return out
  },
  // a gallery a group made on Grain (0.4.9, the Photos board): its title, description and day, its own address on
  // grain.social, and its photos only as files the build copied in, each with its alt and its aspect ratio; the line to see
  // the gallery where something of it is not drawn. Never its place, its address, a camera's words: the reader gives none
  'a gallery': (raw: { gallery?: { title?: unknown; description?: unknown; href?: unknown; published?: unknown; photos?: unknown; seeGallery?: unknown } }, W: Words) => {
    const g = raw.gallery, at = site(g?.href)
    if (!g || !at || !at.href.startsWith('https://grain.social/profile/') || !word(g.title)) return null
    const side = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100_000 ? v as number : undefined)
    const pictures = (Array.isArray(g.photos) ? g.photos : []).slice(0, 24).flatMap((x: unknown) => {
      const p = typeof x === 'object' && x !== null ? x as { src?: unknown; alt?: unknown; width?: unknown; height?: unknown } : {}
      const src = word(p.src), alt = word(p.alt), width = side(p.width), height = side(p.height)
      return src && alt && PREVIEW.test(src) && width && height ? [{ src, alt, width, height }] : []
    })
    const out = item({ title: g.title, text: g.description, href: at.href, date: g.published, caption: g.seeGallery === true ? W.seeTheGallery : undefined })
    if (out.date) out.dated = 'posted'
    if (pictures.length > 0) out.pictures = pictures
    return out
  },
  // a book on the group's own account (0.4.9, the Books board): its title, its authors as one line, its status as one word,
  // its link on bookhive.buzz where it has one, and its cover only as a png or jpeg file the build copied in, drawn with no
  // alt beside its title. Never stars, a review, what is owned, a day it was begun or ended, progress or identifiers: the
  // reader gives none
  'a book': (raw: { book?: { title?: unknown; authors?: unknown; status?: unknown; href?: unknown; cover?: unknown } }, W: Words) => {
    const b = raw.book
    if (!b || !word(b.title) || !word(b.authors)) return null
    const at = site(b.href), status = typeof b.status === 'string' && Object.hasOwn(W.bookStatus, b.status) ? W.bookStatus[b.status as keyof Words['bookStatus']] : undefined
    const out = item({ title: b.title, text: b.authors, meta: status, href: at && at.href.startsWith('https://bookhive.buzz/books/') ? at.href : undefined })
    const cover = word(b.cover)
    if (cover && COVER.test(cover)) out.preview = cover
    return out
  },
}
/** How long a dataset's name may be, its address cut to it; and the one shape of its picture's path in the build. */
const TITLE_MAX = 60, PREVIEW = /^previews\/[0-9a-f]{64}\.(png|jpg|webp|gif|avif)$/
/** A book's cover in the build: a png or jpeg only (the book type's own two). */
const COVER = /^previews\/[0-9a-f]{64}\.(png|jpg)$/

/** An address of another's as a link: https, a name and not a number, nothing before it or after its host. */
const site = (v: unknown): { host: string; href: string } | undefined => {
  const s = https(v); if (!s) return undefined
  try { const u = new URL(s); return /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname) && !u.port && !u.username && !u.password ? { host: u.hostname.replace(/^www\./, ''), href: s } : undefined } catch { return undefined }
}
/** The card of a note of the index: what it is, where and how it was read, and its review. Nothing of what it says. */
function cardOfRecord(raw: RawRecord, W: Words): WallCard | undefined {
  const r = inFileNames(raw.collection, raw.record), title = r ? word(r.title) ?? word(r.name) ?? word(r.displayName) : undefined
  if (!r || !title || !raw.member) return undefined
  const caveat = caveatIn(W, { ...r, public_use: publicUse(r) })
  const mark = markIn(W, markOf(publicUse(r), r.ai_assisted === true, hasReview(r))), origin = r.provenance !== null && typeof r.provenance === 'object' ? site((r.provenance as { origin?: unknown }).origin) : undefined, at = (raw.own === true ? site(r.commons_page) : undefined) ?? site(r.url)
  // a card quotes nothing (Luiz, 3 Dec; p7D 12 Dec 05:50 UTC): the standard sentence, or 'with a caveat', never its words
  return { title, library: raw.member.name, ...(caveat && 'open' in caveat ? { caveat: caveat.open } : {}), ...(word(r.domain) ? { subject: word(r.domain)!.replace(/[-_]+/g, ' ') } : {}), kind: kindWord(raw.collection, W), how: raw.own === true ? W.howRead.account[0] : W.howIndex,
    ...(mark ?? (hasReview(r) ? W.reviewedSaid : undefined) ? { review: mark ?? W.reviewedSaid } : {}), ...(hasReview(r) && mark !== W.unreviewed ? { reviewed: day(r.last_reviewed)! } : {}), ...(at ? { href: at.href } : {}), ...(origin ? { from: origin } : {}) }
}

/** The one projection: what the rule for `why` lets through of `raw`, or nothing. */
/** The rules with a page's words in them, made once for each words. */
const bound = new WeakMap<Words, { [Y in Why]: (raw: any) => object | null }>()
const rulesIn = (W: Words) => { let b = bound.get(W); if (!b) { const made = Object.fromEntries(Object.entries(RULES_IN).map(([why, rule]) => [why, (raw: unknown) => rule(raw, W)])) as { [Y in Why]: (raw: any) => object | null }; bound.set(W, made); b = made } return b }
export function project(why: Why, raw: unknown, W: Words = WORDS.en): object | null {
  const RULES = rulesIn(W)
  return RULES[why](raw) // MEMBRANE: the one projection
}

export function admit(why: 'development record, public fields', raw: unknown, W?: Words): Admitted<{ word: Standing; layer: string }>
export function admit(why: 'an entry on a page with its own look', raw: unknown, W?: Words): Admitted<OwnEntry> | null
export function admit(why: Why, raw: unknown, W?: Words): Admitted<WallItem> | null
/** `W`: the words of the page it is admitted for (words.ts), which it writes into the item and the page reads back. English by default. */
export function admit(why: Why, raw: unknown, W: Words = WORDS.en): object | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`admit: what was read for "${why}" is not an item`)
  const out = project(why, raw, W)
  if (out === null) return null
  reasons.set(out, why)
  // the record's own address, where it was read from one: the item rule's one answer is kept by it (0.4.0, GATE.md 3a)
  const uri = (raw as { uri?: unknown }).uri
  if (typeof uri === 'string' && uri !== '') addresses.set(out, uri)
  if (why === 'published as plain files' || why === 'this group’s own library') titles.set(out, (out as WallItem).title)
  else if (why === 'a note of a collection') titles.set(out, (out as WallItem).title)
  else if (why === 'read for a collection') {
    const n = (raw as { note: ShelfNote }).note
    titles.set(out, word(n.title))
    const mark = shelfMark(W, n), at = site(n.href)
    cards.set(out, { title: n.title, library: n.library, ...(word((raw as { shelf?: unknown }).shelf) ? { subject: word((raw as { shelf?: unknown }).shelf)! } : {}), ...(kindOfNote(n) ? { kind: kindOfNote(n)! } : {}), how: W.howRead[n.how][0], read: n.read, ...(mark ? { review: mark } : {}), ...(at ? { href: at.href } : {}) })
  }
  else if ((why === 'published to the index' || why === 'on the account') && (raw as RawRecord).made !== MADE && isNote(String((raw as RawRecord).collection))) titles.set(out, (out as WallItem).text)
  if (why === 'a note of a collection' || (why === 'published to the index' && (raw as RawRecord).made !== MADE && isNote(String((raw as RawRecord).collection)))) { const c = cardOfRecord(raw as RawRecord, W); if (c) cards.set(out, c) }
  if (titles.has(out)) {
    const r = (why === 'this group’s own library' ? (raw as { note: unknown }).note : why === 'published as plain files' ? raw : (raw as { record?: unknown }).record) as Record<string, unknown> | undefined
    const n = why === 'read for a collection' ? (raw as { note: { href?: unknown } }).note : undefined
    const at = [r?.url, r?.commons_page, r?.href, n?.href].filter((v): v is string => typeof v === 'string' && v !== '')
    if (at.length > 0) links.set(out, at)
    const caveat = r ? caveatIn(W, { ...r, public_use: publicUse(r) }) : null
    if (caveat && 'tile' in caveat && caveat.tile === '') unwritten.add(out)
    // a row keeps the short mark: 'caveat not yet written', or 'with a caveat' where its words are not already in the row
    const said = caveat && 'row' in caveat && ((out as WallItem).meta ?? '').split(' · ').includes(caveat.row)
    if (caveat && 'tile' in caveat && !said) rowMarks.set(out, caveat.tile || caveat.row)
  }
  if (why === 'published to the index' && (raw as RawRecord).made !== MADE && !titles.has(out)) {
    const { member, collection } = raw as RawRecord, o = out as WallItem
    // the words marked are the words drawn (round 2h, 18 Dec 2026): read from the item as made, never from the record again
    const drawn = collection === `${NETWORK}.need` || collection === `${NETWORK}.offer` || collection === `${NETWORK}.link` ? [o.text]
      : collection === `${NETWORK}.profile` || collection === 'app.certified.actor.organization' ? [o.title] : []
    if (member?.did) wordsWrittenBy(out, member.did, drawn)
  }
  return out
}

/** Marks what an item draws of a group's own words (an item the index made from that group's record, too): only strings. */
export const wordsWrittenBy = (x: object, by: string, words: readonly unknown[]): void => {
  const w = words.filter((v): v is string => typeof v === 'string' && v !== '')
  if (by !== '' && w.length > 0) ownWords.set(x, { by, words: w })
}
/** What an item draws of a group's own words and whose they are, where the index read them from that group's record. */
export const ownWordsOf = (x: object): { by: string; words: readonly string[] } | undefined => ownWords.get(x)

/** Whether `admit` made it from a note shared with a caveat nobody has written: what a board counts and says once. */
export const caveatUnwritten = (x: object): boolean => unwritten.has(x)

/** The short mark a table's row says of the caveat of a note `admit` made (a row keeps the short mark, a tile none: p7D, 12 Dec 2026). */
export const caveatRowOf = (x: object): string | undefined => rowMarks.get(x)

/** Why an item was let through; undefined for anything `admit` did not make. */
export const whyOf = (x: object): Why | undefined => reasons.get(x)

/** The address of the record an item was admitted from, where it was read from one (an at:// address). */
export const recordAddressOf = (x: object): string | undefined => addresses.get(x)

/** The card of a note `admit` made, where it has one. */
export const cardOf = (x: object): WallCard | undefined => cards.get(x)

/** Which admitted items are notes, and the title each shows: what titles.ts looks for names in. */
export const isNoteItem = (x: object): boolean => titles.has(x)
export const noteTitle = (x: object): string | undefined => titles.get(x)
export const noteLinks = (x: object): readonly string[] => links.get(x) ?? []

/** The `list` source: items written in the portal file itself. */
export function readList(spec: { list: ListItem[] }, W: Words = WORDS.en): Admitted<WallItem>[] {
  return spec.list.map(i => admit('in the portal file', { ...i }, W)).filter((x): x is Admitted<WallItem> => x !== null)
}
