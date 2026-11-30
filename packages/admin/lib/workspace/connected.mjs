// packages/admin/lib/workspace/connected.mjs
//
// The library's connections file (the window, W3; lf-work-os spec 2026-11-28-window-design §3): pointers to other
// groups' published notes, connected into this library's view of a subject. They live in the group's own files only —
// never in the canon, never a kms entry, never sent anywhere — and every change to them is a tray `file` op, judged as
// the library is. The text is edited, not re-printed: a new pointer is appended, so comments and hand-kept entries
// keep their text. Pure; relative imports and `yaml` only, so the app may import it too.

import { parse, parseDocument, stringify, isMap, isSeq } from 'yaml'

/** Where the pointers live. */
export const CONNECTED_PATH = 'knowledge/connected.yaml'
/** The longest note a member may add: one line. */
export const NOTE_MAX = 280

/** @typedef {{ subject: string, seen: string | null, shelf: string, note?: string, by: string, at: string }} Connection */

/** @param {unknown} v @returns {string | null} */
const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const NOTHING = 'Nothing was staged.'

/** The pointers a file holds, in order. A broken file holds none; an entry without an at:// subject or a shelf is
 *  skipped and counted. @param {string | null} text @returns {{ entries: Connection[], skipped: number }} */
export function readConnections(text) {
  if (text === null || text.trim() === '') return { entries: [], skipped: 0 }
  let doc
  try { doc = parse(text) } catch { return { entries: [], skipped: 0 } }
  if (!Array.isArray(doc)) return { entries: [], skipped: 0 }
  /** @type {Connection[]} */
  const entries = []
  let skipped = 0
  for (const item of doc) {
    const o = item && typeof item === 'object' && !Array.isArray(item) ? /** @type {Record<string, unknown>} */ (item) : null
    const subject = o ? str(o.subject) : null
    const shelf = o ? str(o.shelf) : null
    if (!o || !subject || !subject.startsWith('at://') || !shelf) { skipped++; continue }
    const note = str(o.note)
    entries.push({ subject, seen: str(o.seen), shelf, ...(note ? { note } : {}), by: String(o.by ?? ''), at: String(o.at ?? '') })
  }
  return { entries, skipped }
}

/** Why a pointer can't be added, or null. @param {Connection} c @returns {string | null} */
function refusal(c) {
  if (!str(c.subject)?.startsWith('at://')) return `A connection points at an at:// address. ${NOTHING}`
  if (!str(c.shelf)) return `A connection names the shelf it is on. ${NOTHING}`
  if (c.note !== undefined && (c.note.length > NOTE_MAX || /[\r\n]/.test(c.note))) return `The note is one line of at most ${NOTE_MAX} characters. ${NOTHING}`
  return null
}

/** The file with one more pointer, appended under what it holds; or why not.
 *  @param {string | null} text @param {Connection} c @returns {{ text: string } | { error: string }} */
export function addConnection(text, c) {
  const no = refusal(c)
  if (no) return { error: no }
  const before = text ?? ''
  if (before.trim() !== '') {
    let doc
    try { doc = parse(before) } catch { doc = undefined }
    if (doc !== null && !Array.isArray(doc)) return { error: `${CONNECTED_PATH} is not a list of pointers: fix it by hand first. ${NOTHING}` }
  }
  if (readConnections(text).entries.some(e => e.subject === c.subject.trim() && e.shelf === c.shelf.trim())) {
    return { error: `Your library already points to this note in this collection. ${NOTHING}` }
  }
  const note = str(c.note)
  const item = { subject: c.subject.trim(), seen: str(c.seen), shelf: c.shelf.trim(), ...(note ? { note } : {}), by: c.by, at: c.at }
  const block = stringify([item])
  return { text: before === '' ? block : `${before}${before.endsWith('\n') ? '' : '\n'}${block}` }
}

/** The index of the pointer to `subject` on `shelf` in a parsed document, or -1. */
function find(/** @type {import('yaml').Document} */ doc, /** @type {string} */ subject, /** @type {string} */ shelf) {
  if (!isSeq(doc.contents)) return -1
  return doc.contents.items.findIndex(item => isMap(item) && String(item.get('subject') ?? '').trim() === subject && String(item.get('shelf') ?? '').trim() === shelf)
}

/** Edit one pointer in place, or say it is not there. */
function edit(/** @type {string | null} */ text, /** @type {string} */ subject, /** @type {string} */ shelf, /** @type {(doc: import('yaml').Document, i: number) => void} */ fn) {
  const doc = parseDocument(text ?? '')
  const i = doc.errors.length === 0 ? find(doc, subject, shelf) : -1
  if (i < 0) return { error: `Your library has no such pointer in this collection. ${NOTHING}` }
  fn(doc, i)
  return { text: String(doc) }
}

/** The file without the pointer to `subject` on `shelf`. @returns {{ text: string } | { error: string }} */
export function removeConnection(/** @type {string | null} */ text, /** @type {string} */ subject, /** @type {string} */ shelf) {
  return edit(text, subject, shelf, (doc, i) => { /** @type {import('yaml').YAMLSeq} */ (doc.contents).items.splice(i, 1) })
}

/** The file with the pointer marked seen at `cid` (the note changed since it was connected). */
export function markSeen(/** @type {string | null} */ text, /** @type {string} */ subject, /** @type {string} */ shelf, /** @type {string} */ cid) {
  return edit(text, subject, shelf, (doc, i) => {
    const item = /** @type {import('yaml').YAMLMap} */ (/** @type {import('yaml').YAMLSeq} */ (doc.contents).items[i])
    item.set('seen', cid)
  })
}

/** Where a pointer stands against the index's reading: as connected, changed since, withdrawn by its owner (no longer
 *  in the index), its owner asking not to be connected, or not read (no index, or one too old to say).
 *  @param {Connection} c
 *  @param {{ configured: boolean, stopped: boolean, records: Map<string, { cid: string | null }>, nobody: Set<string> }} index
 *  @returns {'current' | 'changed' | 'withdrawn' | 'nobody' | 'not-read'} */
export function connectionState(c, index) {
  if (!index.configured || index.stopped) return 'not-read'
  const did = c.subject.split('/')[2] ?? ''
  if (index.nobody.has(did)) return 'nobody'
  const now = index.records.get(c.subject)
  if (!now) return 'withdrawn'
  return c.seen && now.cid && c.seen !== now.cid ? 'changed' : 'current'
}
