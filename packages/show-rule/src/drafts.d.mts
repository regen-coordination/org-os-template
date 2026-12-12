export const UNCLEAR: 'its record says reviewed and drafted with AI'
export function dayOf(v: unknown): string | undefined
export function isUnreviewed(use: unknown): boolean
export function reviewGiven(r: Record<string, unknown>): boolean
export function pastDay(v: unknown): boolean
export function hasReview(r: Record<string, unknown>): boolean
export function markOf(use: unknown, ai: boolean, review: boolean): 'unreviewed' | 'its record says reviewed and drafted with AI' | undefined
