// The window's words (W1: Across groups, a shelf, an entry's shelf): pure, so each sentence is tested on its own.
// Honest dates (SNAPSHOT.md §5): a note's own date, else "reviewed", else "first read"; the index is "read", never "live".
import type { Reading, TheirNote } from '../../api.ts'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A day (or a datetime read on its UTC day) as "3 Nov", with its year when that is not `now`'s ("20 Sep 2025"); the
 *  text as given when it isn't one. */
export function shortDay(iso: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const day = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]}`
  return Number(m[1]) === now.getUTCFullYear() ? day : `${day} ${m[1]}`
}

/** The day a page's dates are said against: the index's reading, else today. */
export const asOfReading = (r: Pick<Reading, 'readAt'>): Date => (r.readAt && !Number.isNaN(Date.parse(r.readAt)) ? new Date(r.readAt) : new Date())

/** When the index read what the page shows: "read by the index on 28 Nov, 06:00 UTC". Null when it gives no time. */
export function readLine(r: Pick<Reading, 'readAt'>, now: Date = new Date()): string | null {
  if (!r.readAt) return null
  const t = /T(\d{2}):(\d{2})/.exec(r.readAt)
  return `read by the index on ${shortDay(r.readAt, now)}${t ? `, ${t[1]}:${t[2]} UTC` : ''}`
}

/** What the reading's age means for the page, or null when it is fresh. No index: the reader's own sentence. */
export function ageNote(r: Reading): string | null {
  if (!r.configured) return r.problem
  const days = `${r.days} ${r.days === 1 ? 'day' : 'days'}`
  if (r.state === 'warn') return `The index was last read ${days} ago. What other groups published since then is not here.`
  if (r.state === 'stopped') {
    return `The index was last read ${days} ago, too long to show other groups’ notes as current. Your own notes are still here; other groups’ come back when the index is read again.`
  }
  return null
}

/** A note's date, saying which date it is: its own ("3 Nov"), its review ("reviewed 20 Sep"), or the index's first
 *  reading ("first read 21 Nov"). Never "published on". */
export function dateWords(d: TheirNote['date'], now: Date = new Date()): string | null {
  if (!d) return null
  if (d.by === 'reviewed-ai') return `its record says reviewed and drafted with AI, ${shortDay(d.at, now)}`
  return d.by === 'created' ? shortDay(d.at, now) : `${d.by === 'reviewed' ? 'reviewed' : 'first read'} ${shortDay(d.at, now)}`
}

/** A subject's shelf, its spelling kept. */
export const subjectHref = (subject: string): string => `/c/knowledge/across/${encodeURIComponent(subject)}`

/** A subject's counts on its row: "4 yours · ReFi DAO 220". */
export function countsLine(s: { own: number; libraries: { name: string; count: number }[] }): string {
  return [...(s.own > 0 ? [`${s.own} yours`] : []), ...s.libraries.map(l => `${l.name} ${l.count}`)].join(' · ')
}

/** Said when "published lately" has no order to give. */
export const NO_ORDER = 'The index can’t tell which of these is newest yet: the notes give no date of their own, and it has read them only once. This fills in after its next reading.'
