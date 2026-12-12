export const CAVEAT_UNWRITTEN: 'Shared with a caveat its keepers have not yet written.'
export const CAVEAT_MARK: 'caveat not yet written'
export const CAVEAT_MAX: number
export const ASK_FIRST: RegExp
export function caveatOf(record: Record<string, unknown> | null | undefined): { open: string; row: string } | { hide: true } | null
