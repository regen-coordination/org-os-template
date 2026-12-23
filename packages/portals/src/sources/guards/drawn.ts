/** The drawn-text guard (Portals 0.4.9; p7D, "FOUR RULINGS" (C), 23 Dec 2026): one function, used by every board that draws
 *  words people wrote (Writing, News, Photos), so a cure lands once. A text as a page draws it: without what turns or hides
 *  what is around it (the bidi embeddings, overrides and isolates, and the control characters: the show rule's REORDERS),
 *  every run of whitespace one space, the ends trimmed; and something seen in it (not only what cannot be seen, the show
 *  rule's UNSEEN), or nothing. The checks read this beside the text as written (M2). */
import { withoutReorders, withoutUnseen } from '../../showRule.ts'

/** A string as drawn, or nothing where it is not a string or nothing in it can be seen. */
export const drawn = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  const s = withoutReorders(v).replace(/\s+/g, ' ').trim()
  return s !== '' && withoutUnseen(s).trim() !== '' ? s : undefined
}
