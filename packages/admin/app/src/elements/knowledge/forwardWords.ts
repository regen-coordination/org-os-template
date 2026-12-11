// Putting a note forward (the window, W2): the words for where a note stands. Pure, so each sentence is tested alone.
import type { ForwardStanding as Standing } from '../../api.ts'
import { dayWords } from '../../pages/networkWords.ts'

/** Where a put-forward note stands, in a line; null when nothing was put forward. `me`: the viewer's member id, so the
 *  line says "you" for their own. */
export function standingWords(s: Standing, me: string | null): string | null {
  const p = s.proposal
  switch (s.state) {
    case 'awaiting': return p ? `Awaiting review — put forward by ${p.author === me ? 'you' : p.author} on ${dayWords(p.opened)}, proposal ${p.id}` : 'Awaiting review'
    case 'accepted': return 'Accepted — in the collection at the next publishing run'
    case 'on-the-shelf': return 'In the collection — other groups see it once the index reads it'
    case 'not-accepted': return p?.reason ? `Not accepted: ${p.reason}` : 'Not accepted'
    case 'withdrawn': return 'Withdrawn'
    case 'expired': return 'Expired without a decision'
    default: return null
  }
}

const FIELDS: Record<string, string> = { public_use: 'Public use', maturity: 'Maturity' }
const inWords = (v: unknown): string => { const t = String(v ?? '').replace(/[_-]+/g, ' ').trim(); return t === '' ? 'not set' : t[0]!.toUpperCase() + t.slice(1) }

/** The change it proposes, in words a member reads, and only what it changes. */
export function changeWords(change: { field: string; before: unknown; after: unknown }[]): { field: string; label: string; was: string; becomes: string }[] {
  return change.filter(c => c.before !== c.after).map(c => ({ field: c.field, label: FIELDS[c.field] ?? inWords(c.field), was: inWords(c.before), becomes: inWords(c.after) }))
}

/** The standing's short word, for a row's mark on the shelf. */
export function standingShort(s: Standing): string | null {
  const words: Record<Standing['state'], string | null> = { awaiting: 'Awaiting review', accepted: 'Accepted', 'on-the-shelf': null, 'not-accepted': 'Not accepted', withdrawn: 'Withdrawn', expired: 'Expired', none: null }
  return words[s.state]
}

export const ASKING = 'Putting forward is asking, not publishing. If the group accepts, the next publishing run puts it in the collection.'
export const OTHERS = 'Your change holds other edits. Apply or propose them first, then put this forward on its own.'
export const YOU_MAY = 'you may. Your group’s rules let you apply it yourself.'
export const DIRECT = 'Your group’s rules let you publish this yourself: apply it from your change.'
