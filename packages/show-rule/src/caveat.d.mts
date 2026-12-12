export const CAVEAT_UNWRITTEN: 'Shared with a caveat its keepers have not yet written.'
export const CAVEAT_MARK: 'caveat not yet written'
export const CAVEAT_WRITTEN: 'with a caveat'
export const CAVEAT_MAX: number
export const ASK_FIRST: RegExp
export function unwrittenOn(n: number, of: number): string | undefined
export function caveatOf(record: Record<string, unknown> | null | undefined): { row: string; tile: string; open: string } | { hide: true } | null
