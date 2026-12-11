/** Whether a person has to review a note before it may be put forward (the window, W2's fix; lf-work-os spec
 *  2026-11-28-library-path-design §1): kms's own rules, asked of the note as if it were said to be reviewed. Null when
 *  they hold; else why, in words. One rule, kms's: nothing here decides what reviewed means. An agent's note that a person
 *  traced to its source is not reviewed and may be put forward: it goes out marked, so the rules are asked of that. */
import { answered } from '../../lib/workspace/review.mjs'
import { AS_REVIEWED, putForwardSet } from '../../lib/workspace/put-forward.mjs'
import { highRisk, personReviewed } from '../../lib/workspace/unreviewed.mjs'
import type { Kms } from './kms.ts'

export function reviewFirstOf(k: Pick<Kms, 'checkInvariants'>, object: Record<string, unknown>): string | null {
  // In any library, whatever its setting: putting forward is what a person presses, and this note needs one to have read it.
  if (highRisk(object.high_risk) && !personReviewed(object)) return 'Review it first: it is marked high risk, and no person has reviewed it.'
  const given = answered(object)
  const traced = given && object.maturity === 'source-linked' && object.lifecycle_state !== 'raw-lead'
  // What an agent wrote is put forward once a person reviewed it or traced it: an old review's day does not answer for another answer.
  const asked = traced || personReviewed(object) || object.ai_assisted !== true
  const { ok, violations } = k.checkInvariants({ ...object, ...(traced || personReviewed(object) ? putForwardSet(object) : AS_REVIEWED) })
  if (ok && asked) return null
  if (given && object.maturity === 'draft') return 'Review it first: it was answered “A draft”, and an agent wrote it.'
  if (object.ai_assisted === true && !given) return 'Review it first: an agent drafted this note and no person has reviewed it.'
  if (object.lifecycle_state === 'raw-lead') return 'Review it first: this note is still a raw lead.'
  return `Review it first: ${violations[0] ?? 'the knowledge system’s rules refuse it as it stands'}.`
}
