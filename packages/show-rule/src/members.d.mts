export const MEMBERS_ONLY: 'Sign in to see this: it is for members only.'
export const NOTE_KINDS: readonly string[]
export function isNote(collection: string): boolean
export function isNoteKind(kind: unknown): boolean
export function mayDraw(collection: string): boolean
export function mayDrawForMembers(collection: string): boolean
