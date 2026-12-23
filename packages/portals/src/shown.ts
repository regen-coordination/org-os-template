// packages/portals/src/shown.ts — text as a browser shows it (0.4.8; p7D, 23 Dec 2026, "FOUR RULINGS" (B), M2 engine-wide).
// A page writes a record's text as it is, and a browser draws every run of HTML whitespace (space, tab, line feed, carriage
// return, form feed) as one space: "EUR", two line breaks, "20,000" is read on screen as "EUR 20,000". Every check (the
// names list, the amount rule) reads the text this way beside the text as written; what a board writes does not change.
// A no-break space is not HTML whitespace, and is left as it is (a browser keeps it).

/** The text with every run of HTML whitespace made one space, as a browser draws it. */
export const asShown = (text: string): string => text.replace(/[ \t\n\r\f]+/g, ' ')

import { statesAmount as amountAsWritten, statesAmountInText as amountInTextAsWritten } from './showRule.ts'

/** The amount rule as the engine's checks ask it: on the text as written and as a browser shows it; found if either finds
 *  it. Every board's check imports it from here, never the show rule's own (which reads the text as written only). */
export const statesAmount = (title: string | undefined): boolean =>
  amountAsWritten(title) || (title !== undefined && asShown(title) !== title && amountAsWritten(asShown(title)))
/** The same over a longer text (show rule 0.5.0's windows). */
export const statesAmountInText = (text: string | undefined): boolean =>
  amountInTextAsWritten(text) || (text !== undefined && asShown(text) !== text && amountInTextAsWritten(asShown(text)))
