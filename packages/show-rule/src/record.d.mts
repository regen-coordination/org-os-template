export const KEPT_AMOUNT: 'its title states an amount of money'
export const KEPT_ASK_FIRST: 'its caveat asks to be asked first'
export const KEPT_LEFT_OFF: 'its group asked to be left off'
export const KEPT_ASK_LEFT_OFF: 'it may be of a group that asked to be left off: ask before it is shown'
export function namesIn(value: unknown, finder: (text: string) => boolean): boolean
export function fromElsewhere(record: Record<string, unknown>, ownDid?: string | null): boolean
export function thingOf(record: Record<string, unknown>): { sites: string[], dids: string[] }
export function reviewMarkOf(record: Record<string, unknown>, kind?: unknown): 'unreviewed' | 'its record says reviewed and drafted with AI' | undefined | null
export const KEPT_NOT_TEXT: 'its title or summary is not plain text, so it cannot be read for names or amounts'
export const KEPT_NAMED: 'it names somebody on the people list, a handle or a word that must never show'
export function recordProblem(record: Record<string, unknown>, ctx?: { finder?: ((text: string | undefined) => boolean) | null, shown?: unknown, leaveOff?: { answer(thing: { sites: readonly unknown[], dids: readonly unknown[] }): 'off' | 'ask' | 'no' } | null }): string | null
