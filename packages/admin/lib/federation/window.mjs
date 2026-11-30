// packages/admin/lib/federation/window.mjs
//
// The member's window (the Hub's Network page): what one organisation sees of the network from inside its own Hub,
// read from the network index's records. Pure and deterministic: the same records give the same answer in any order.
// Relative imports only, so the app may import it too.
//
// - `termsOf` / `profileWords`: the org's own profile words (its public description, tagline and topics).
// - `touching`: records whose words meet those words, rare words counting more than common ones (inverse document
//   frequency over the records looked at), a word in the title twice a word in the body. Ties: newer, then uri.
// - `lately`: the newest records from the linked accounts, by the date each record gives itself.
// - `meeting`: the org's own needs against others' offers, and its offers against others' needs.
// - `draftProfile`: the `org.orgosnetwork.profile` record the org would publish, from its federation file.

import { REVIEW_MATURITIES, reviewDay } from '../workspace/review-day.mjs'
import { PROFILE_NSID, LINK_NSID, NETWORK_AUTHORITY } from './links.mjs'
import { isPublicUrl } from './peers.mjs'

/** How many items each section shows. */
export const WINDOW_LIMITS = Object.freeze({ touches: 5, feed: 8, matches: 5 })

export const NEED_NSID = `${NETWORK_AUTHORITY}.need`
export const OFFER_NSID = `${NETWORK_AUTHORITY}.offer`
/** The network's bookkeeping: who links to whom, and who says what about itself. Never news, never knowledge. */
const BOOKKEEPING = new Set([LINK_NSID, PROFILE_NSID])

/** `firstSeen`: when the index first read the record (a snapshot carries it; the SQLite file does not, so null).
 *  @typedef {{ uri: string, did: string, collection: string, rkey: string, cid?: string | null, firstSeen?: string | null, value: Record<string, unknown> }} IndexRecord */
/** @typedef {{ stem: string, word: string }} Term */

/** English and a little Spanish, Catalan and Portuguese: words that say nothing about a field of work. */
const STOP = new Set(('the and for with from that this these those our your their its are was were been being has have had into over '
  + 'about after also any but can each how its more most not now one only other out own per some such than then there they '
  + 'through under very what when where which while who whom why will would all both via across between within without '
  + 'del las los una por para con que como sus est les des per amb dels als uma das dos pelo pela com nos nas sobre').split(' '))

/** @param {unknown} v @returns {string | null} */
const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** A word's folded form: lowercase, accents gone, a plural `s` dropped (not `ss`, not from a short word). */
const stemOf = (/** @type {string} */ w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)

/** The words of a text, each as it is spelled (lowercase, unaccented) and folded; common, short and numeric ones dropped.
 *  @param {string} text @returns {Term[]} */
function words(text) {
  const plain = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return plain.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w) && !STOP.has(w)).map(w => ({ stem: stemOf(w), word: w }))
}

/** The distinct words of some texts, in the order they first appear, each with its first spelling.
 *  @param {string[]} texts @returns {Term[]} */
export function termsOf(texts) {
  /** @type {Map<string, Term>} */
  const seen = new Map()
  for (const t of texts) for (const w of words(t)) if (!seen.has(w.stem)) seen.set(w.stem, w)
  return [...seen.values()]
}

/** The org's own profile words, from federation.yaml `identity`: its public description (the internal
 *  `short_description` only when there is no public one), its tagline, and the topics it lists.
 *  @param {Record<string, unknown>} identity @returns {string[]} */
export function profileWords(identity) {
  const description = str(identity.public_description) ?? str(identity.description) ?? str(identity.short_description)
  const topics = Array.isArray(identity.topics) ? identity.topics.map(str).filter(t => t !== null) : []
  return /** @type {string[]} */ ([description, str(identity.tagline), ...topics].filter(t => t !== null))
}

const KINDS = /** @type {Record<string, string>} */ ({
  'xyz.regencoordination.kb.claimEvidence': 'claim with evidence',
  'app.certified.actor.organization': 'Certified profile',
  'org.hypercerts.context.attachment': 'Certified update',
})

/** A record's kind in words: the known collections by name, any other its last segment, de-camelled.
 *  @param {string} collection @returns {string} */
export function recordKind(collection) {
  if (KINDS[collection]) return KINDS[collection]
  const last = collection.slice(collection.lastIndexOf('.') + 1)
  return last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
}

/** Text cut at a word to at most `max` characters, with an ellipsis when cut. */
const cut = (/** @type {string} */ t, max = 140) => {
  const one = t.replace(/\s+/g, ' ').trim()
  if (one.length <= max) return one
  const at = one.lastIndexOf(' ', max)
  return `${one.slice(0, at > max / 2 ? at : max).replace(/[\s,;:.]+$/, '')}…`
}

/** A record's title: its `title`, else `name` or `displayName`, else its claim or text cut short; null when it has none.
 *  @param {Record<string, unknown>} value @returns {string | null} */
export function recordTitle(value) {
  const named = str(value.title) ?? str(value.name) ?? str(value.displayName)
  if (named) return cut(named, 200)
  const said = str(value.claim) ?? str(value.text) ?? str(value.summary) ?? str(value.short_description)
  return said ? cut(said) : null
}

/** The date a record gives itself: `createdAt` (a datetime), else `last_reviewed` (a day); null when neither reads.
 *  @param {Record<string, unknown>} value @returns {{ at: string, by: 'created' | 'reviewed' | 'reviewed-ai' } | null} */
export function recordDate(value) {
  const created = str(value.createdAt)
  if (created && /^\d{4}-\d{2}-\d{2}T/.test(created) && !Number.isNaN(Date.parse(created))) return { at: created, by: 'created' }
  const reviewed = str(value.last_reviewed)
  // What an agent drafted has a review's day only with a review's maturity and a real day that has come; it says both, never
  // reviewed alone. A copy holds no name, so the day answers for it. Without the AI mark, as ever.
  if (value.ai_assisted === true) {
    const day = REVIEW_MATURITIES.includes(/** @type {string} */ (value.maturity)) && value.public_use !== 'source-linked-unreviewed' ? reviewDay(reviewed) : null
    return day === null ? null : { at: day, by: 'reviewed-ai' }
  }
  if (reviewed && /^\d{4}-\d{2}-\d{2}$/.test(reviewed) && !Number.isNaN(Date.parse(`${reviewed}T00:00:00.000Z`))) return { at: reviewed, by: 'reviewed' }
  return null
}

/** A record's date as milliseconds, or -Infinity when it gives none (undated sorts last). */
const when = (/** @type {IndexRecord} */ r) => {
  const d = recordDate(r.value)
  return d ? Date.parse(d.by !== 'created' ? `${d.at}T00:00:00.000Z` : d.at) : -Infinity
}
/** Newer first, then by uri. */
const newerFirst = (/** @type {IndexRecord} */ a, /** @type {IndexRecord} */ b) => when(b) - when(a) || (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0)

/** The words a record is about: its title's, and its body's (description, summary, claim, text, domain, related concepts).
 *  @param {Record<string, unknown>} v @returns {{ title: Set<string>, body: Set<string> }} */
function aboutOf(v) {
  const long = v.longDescription && typeof v.longDescription === 'object' ? /** @type {Record<string, unknown>} */ (v.longDescription).value : null
  const body = [v.summary, v.short_description, v.description, v.claim, v.text, long, v.domain,
    ...(Array.isArray(v.related_concepts) ? v.related_concepts : [])].filter(x => typeof x === 'string').join(' ')
  const title = [v.title, v.name, v.displayName].filter(x => typeof x === 'string').join(' ')
  return { title: new Set(words(title).map(w => w.stem)), body: new Set(words(body).map(w => w.stem)) }
}

/** Records whose words meet the org's profile words, best first. Network bookkeeping and the org's own records (`exclude`,
 *  DIDs) are never counted. A word's weight is ln(1 + N / df) over the records looked at; in the title it counts twice.
 *  `why`: the profile words that met, the heaviest first.
 *  @param {IndexRecord[]} records @param {Term[]} terms @param {{ exclude?: string[], limit?: number }} [opts]
 *  @returns {{ record: IndexRecord, why: string[] }[]} */
export function touching(records, terms, opts = {}) {
  if (terms.length === 0) return []
  const exclude = new Set(opts.exclude ?? [])
  const pool = records.filter(r => !exclude.has(r.did) && !BOOKKEEPING.has(r.collection) && r.collection !== NEED_NSID && r.collection !== OFFER_NSID)
  const about = new Map(pool.map(r => [r.uri, aboutOf(r.value)]))
  /** @type {Map<string, number>} */
  const df = new Map()
  for (const a of about.values()) for (const t of terms) if (a.title.has(t.stem) || a.body.has(t.stem)) df.set(t.stem, (df.get(t.stem) ?? 0) + 1)
  const idf = (/** @type {string} */ s) => Math.log(1 + pool.length / (df.get(s) ?? 1))
  const scored = []
  for (const r of pool) {
    const a = /** @type {{ title: Set<string>, body: Set<string> }} */ (about.get(r.uri))
    const met = terms.map(t => ({ t, w: a.title.has(t.stem) ? 2 * idf(t.stem) : a.body.has(t.stem) ? idf(t.stem) : 0 })).filter(m => m.w > 0)
    if (met.length === 0) continue
    met.sort((x, y) => y.w - x.w || (x.t.word < y.t.word ? -1 : 1))
    scored.push({ record: r, score: met.reduce((s, m) => s + m.w, 0), why: met.map(m => m.t.word) })
  }
  // Scores are compared rounded, so the same records give the same order whatever float noise their order makes.
  const round = (/** @type {number} */ x) => Math.round(x * 1e9)
  scored.sort((x, y) => round(y.score) - round(x.score) || newerFirst(x.record, y.record))
  return scored.slice(0, opts.limit ?? WINDOW_LIMITS.touches).map(({ record, why }) => ({ record, why }))
}

/** The newest records from the given accounts, by the date each gives itself (undated last), ties by uri. Their
 *  profiles and links are bookkeeping and left out; their needs, offers and Certified updates count.
 *  @param {IndexRecord[]} records @param {string[]} dids @param {{ limit?: number }} [opts] @returns {IndexRecord[]} */
export function lately(records, dids, opts = {}) {
  const from = new Set(dids)
  return records.filter(r => from.has(r.did) && !BOOKKEEPING.has(r.collection)).sort(newerFirst).slice(0, opts.limit ?? WINDOW_LIMITS.feed)
}

/** Open: no status, or `open`. */
const isOpen = (/** @type {IndexRecord} */ r) => { const s = str(r.value.status); return s === null || s === 'open' }

/** The org's own open needs against others' open offers, and its open offers against others' open needs. A pair meets
 *  when both name the same category, or share a word of their title or text. Best first: shared words, the same category
 *  counting two; then the newer of theirs, then uri. `why`: "same area" first, then the shared words (yours spelled).
 *  @param {IndexRecord[]} records @param {string | null} selfDid @param {{ limit?: number }} [opts]
 *  @returns {{ side: 'need' | 'offer', mine: IndexRecord, theirs: IndexRecord, why: string[] }[]} */
export function meeting(records, selfDid, opts = {}) {
  if (!selfDid) return []
  const open = records.filter(r => (r.collection === NEED_NSID || r.collection === OFFER_NSID) && isOpen(r))
  const mine = open.filter(r => r.did === selfDid)
  const theirs = open.filter(r => r.did !== selfDid)
  const termsOfRecord = (/** @type {IndexRecord} */ r) => termsOf([str(r.value.title) ?? '', str(r.value.text) ?? ''])
  const pairs = []
  for (const m of mine) {
    const side = m.collection === NEED_NSID ? 'need' : 'offer'
    const wants = side === 'need' ? OFFER_NSID : NEED_NSID
    const mineTerms = termsOfRecord(m)
    for (const t of theirs) {
      if (t.collection !== wants) continue
      const theirStems = new Set(termsOfRecord(t).map(x => x.stem))
      const shared = mineTerms.filter(x => theirStems.has(x.stem)).map(x => x.word)
      const cat = str(m.value.category)
      const sameArea = cat !== null && cat === str(t.value.category)
      if (!sameArea && shared.length === 0) continue
      pairs.push({ side: /** @type {'need' | 'offer'} */ (side), mine: m, theirs: t, why: [...(sameArea ? ['same area'] : []), ...shared], score: shared.length + (sameArea ? 2 : 0) })
    }
  }
  pairs.sort((a, b) => b.score - a.score || newerFirst(a.theirs, b.theirs) || (a.mine.uri < b.mine.uri ? -1 : 1))
  return pairs.slice(0, opts.limit ?? WINDOW_LIMITS.matches).map(({ score: _s, ...p }) => p)
}

/** The `org.orgosnetwork.profile` record drafted from the federation file (the lexicon's fields, public facts only):
 *  `name` (identity.name, else slug), `description` (the public description; the internal `short_description` only when
 *  there is no public one), `homepage` (identity.url when it is a public https address), `networks` (as the link planner
 *  works them out), `certifiedProfile` (a strong reference to the org's Certified profile, when the index holds it) and
 *  `createdAt`. A field without a value is left out.
 *  @param {{ identity: Record<string, unknown>, networks: { hub: string, name: string }[], certified: { uri: string, cid: string } | null, now: string }} input
 *  @returns {Record<string, unknown>} */
export function draftProfile({ identity, networks, certified, now }) {
  const description = str(identity.public_description) ?? str(identity.description) ?? str(identity.short_description)
  const homepage = isPublicUrl(identity.url) ? str(identity.url) : null
  return {
    $type: PROFILE_NSID,
    name: str(identity.name) ?? str(identity.slug) ?? '',
    ...(description ? { description } : {}),
    ...(homepage ? { homepage } : {}),
    networks,
    ...(certified ? { certifiedProfile: { uri: certified.uri, cid: certified.cid } } : {}),
    createdAt: now,
  }
}
