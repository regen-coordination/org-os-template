// packages/admin/lib/workspace/loading.mjs
//
// Loading a library from the Hub (library L4): which files may be added, and what a draft an agent made of one may say.
// A draft is cut to its kind's own fields and then to what a draft may carry: it is raw, the agent's and not public, with
// nobody's consent, claim, review or id in it. It is appended to its file's text, so what the file holds keeps every byte.
// Pure; `yaml` and relative imports only.
import { isAlias, isMap, isScalar, parse, parseDocument, visit } from 'yaml'
import { canonReadDiffers, canonYaml } from './knowledge.mjs'
import { sha256Hex } from '../sha256.mjs'

export const MAX_BYTES = 1024 * 1024
export const MAX_FILES = 20
const NAME_MAX = 120
const NOTHING = 'Nothing was added.'
const utf8 = new TextEncoder()
const hex8 = (/** @type {unknown} */ v) => sha256Hex(JSON.stringify(v)).slice(0, 8)

/** Why a file can't be added, in a sentence, or null. @param {{ name: string, text: string }} file @returns {string | null} */
export function fileProblem(file) {
  const name = file?.name
  const text = file?.text
  if (typeof name !== 'string' || typeof text !== 'string') return `A file has a name and its text. ${NOTHING}`
  // A letter or a number first, then plain characters: no separator, no control or direction mark, no leading dot or dash.
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()&,'+-]*$/u.test(name) || name.includes('..')) return `"${name.replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '?').slice(0, 60)}" is not a plain file name. ${NOTHING}`
  if (name.length > NAME_MAX) return `A file's name is at most ${NAME_MAX} characters. ${NOTHING}`
  if (!/\.(md|markdown|txt|csv)$/i.test(name)) return `"${name}" is not a kind that can be read yet: .md, .txt or .csv. ${NOTHING}`
  if (text.trim() === '') return `"${name}" is empty. ${NOTHING}`
  if (/[\0�]/.test(text)) return `"${name}" is not plain text. ${NOTHING}`
  if (utf8.encode(text).length > MAX_BYTES) return `"${name}" is over 1 MB. ${NOTHING}`
  return null
}

/** The kinds taken in: the framework's note kinds (a test holds the two lists equal). @type {readonly string[]} */
export const TAKEN_KINDS = Object.freeze([
  'claim-evidence', 'concept-lineage', 'encyclopedia-entry', 'implementation-record',
  'option-entry', 'organization', 'relationship-record', 'resource', 'signal', 'track',
])

/** Why a draft of a kind is not taken in, or null. People are nobody's to draft, and a source card or a boundary decides
 *  what may be published. @param {string} kind */
export function kindProblem(kind) {
  return TAKEN_KINDS.includes(kind) ? null : `A draft of the kind "${kind}" is not taken in: only notes are.`
}

/** What a draft may never carry, whatever its kind's fields: identity, review, consent, claims, another's address, or
 *  anything that says what may be published. */
const NEVER = /^(id|grc20Id|reviewed_by|last_reviewed|updated|deprecated|superseded_by|publisher|claimed_by|sourceUri|viaUri|commons_page|visibility|tier|container_role|origin_prefixes|held_prefixes|consent.*|claim_.*|certified_.*)$/
const ALWAYS = ['title', 'type', 'source_lineage', 'work_order', 'provenance']

/** The draft as it is taken in: its kind's fields, less what a draft may never carry, raw and the agent's and not public.
 *  @param {Record<string, unknown>} object @param {Iterable<string>} fields its kind's fields */
export function bornDraft(object, fields) {
  const allowed = new Set([...fields, ...ALWAYS])
  const kept = Object.entries(object).filter(([k]) => allowed.has(k) && !NEVER.test(k))
  return { ...Object.fromEntries(kept), maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet', lifecycle_state: 'raw-lead' }
}

/** The entry's key: its title's, or that with eight characters of its own where the key is taken.
 *  @param {string} title @param {ReadonlySet<string>} taken @param {unknown} object */
export function slugOf(title, taken, object) {
  const plain = String(title).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (plain === '') return `untitled-${hex8(object)}`
  return taken.has(plain) ? `${plain}-${hex8(object)}` : plain
}

/** The file's text with one more entry, appended; or why it can't be without rewriting what is there.
 *  @param {string | null} text @param {string} slug @param {Record<string, unknown>} object @returns {{ text: string } | { error: string }} */
export function appendEntry(text, slug, object) {
  const lines = (/** @type {number} */ indent) => canonYaml({ [slug]: object }, { indent }).trimEnd().split('\n').map(l => (l === '' ? l : ' '.repeat(indent) + l)).join('\n') + '\n'
  if (text === null || text.trim() === '') return { text: `schema_version: "1.0"\nentries:\n${lines(2)}` }
  const no = (/** @type {string} */ why) => ({ error: `${why} Add it by hand.` })
  const doc = parseDocument(text)
  if (doc.errors.length > 0) return no('The file cannot be read.')
  if (canonReadDiffers(text) !== null) return no('The file uses YAML anchors or tags.')
  let odd = false
  visit(doc, (_k, n) => { if (isAlias(n) || /** @type {any} */ (n)?.anchor) odd = true })
  if (odd) return no('The file uses YAML anchors.')
  const top = doc.contents
  if (!isMap(top) || top.flow) return no('The file is not a map of entries.')
  const last = top.items.at(-1)
  const entries = last && isScalar(last.key) && last.key.value === 'entries' ? last.value : null
  if (!isMap(entries)) return no('The file’s entries are not the last thing in it.')
  if (entries.items.length === 0) {
    const at = text.lastIndexOf('entries:')
    if (!/^entries:[ \t]*\{[ \t]*\}[ \t]*\n?$/.test(text.slice(at))) return no('The file’s entries are not written as a list of their own lines.')
    return { text: `${text.slice(0, at)}entries:\n${lines(2)}` }
  }
  if (entries.flow) return no('The file’s entries are written on one line.')
  if (entries.has(slug)) return no(`The file already holds "${slug}".`)
  const first = entries.items[0]?.key
  const from = isScalar(first) && first.range ? first.range[0] : -1
  const indent = from < 0 ? 0 : from - (text.lastIndexOf('\n', from - 1) + 1)
  if (indent < 1) return no('The file’s entries are not indented.')
  const out = `${text}${text.endsWith('\n') ? '' : '\n'}${lines(indent)}`
  // Checked against a second reading: every entry there as it was, and this one as it was given.
  const was = parse(text); const now = parse(out)
  const same = JSON.stringify({ ...now, entries: { ...now.entries, [slug]: undefined } }) === JSON.stringify(was) && JSON.stringify(now.entries[slug]) === JSON.stringify(object)
  return same ? { text: out } : no('The file could not be added to without changing what it holds.')
}
