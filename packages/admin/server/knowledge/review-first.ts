/** Whether a person has to review a note before it may be put forward (the window, W2's fix; lf-work-os spec
 *  2026-11-28-library-path-design §1): kms's own rules, asked of the note as putting forward would leave it. Null when
 *  they hold; else why, in words. One rule, kms's: nothing here decides what reviewed means. */
import { PUT_FORWARD_SET } from '../../lib/workspace/put-forward.mjs'
import type { Kms } from './kms.ts'

export function reviewFirstOf(k: Pick<Kms, 'checkInvariants'>, object: Record<string, unknown>): string | null {
  const { ok, violations } = k.checkInvariants({ ...object, ...PUT_FORWARD_SET })
  if (ok) return null
  if (object.ai_assisted === true) return 'Review it first: an agent drafted this note and no person has reviewed it.'
  if (object.lifecycle_state === 'raw-lead') return 'Review it first: this note is still a raw lead.'
  return `Review it first: ${violations[0] ?? 'the knowledge system’s rules refuse it as it stands'}.`
}
