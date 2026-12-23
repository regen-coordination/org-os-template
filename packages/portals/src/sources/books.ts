/** Books (Portals 0.4.9): the Reading board. A stub of the reader's signatures only, so the tests fail on what it does, not
 *  on an import. */
import type { AccountGuard, AccountReader } from './account.ts'

export const BOOK = 'buzz.bookhive.book'
export const COVER_BYTES_MAX = 1024 * 1024
export const TITLE_MAX = 120
export type BookStatus = 'finished' | 'reading' | 'wantToRead'
export interface BooksSpec { limit: number; status?: BookStatus[] }
export interface Book { uri: string; title: string; authors: string; status?: BookStatus; href?: string; cover?: string }
export type BookLeftOut = 'incomplete' | 'labelled' | 'abandoned' | 'status' | 'named' | 'amount'
export type CoverLeftOut = 'unkept' | 'noPictures' | 'stop' | 'late'
export interface Books { books: Book[]; left: Record<BookLeftOut, number>; covers: Record<CoverLeftOut, number>; stopped: boolean }
export interface BooksShown { title: string; authors: string[]; byline: string }
export interface BooksRaw { title?: string; authors?: string }
export interface BooksDeps {
  reader: AccountReader; guard: AccountGuard
  cache: Map<string, Promise<unknown>>
  say?: (sentence: string) => void
  mayDraw?: (collection: string) => boolean
  budgetMs?: number
  clock?: () => number
  picture?: (p: { url: string; mimeType: string; of?: 'post' | 'photo' | 'cover'; maxBytes?: number; signal?: AbortSignal }) => Promise<string | undefined>
  pictureBytes?: { used: number; stopped: boolean }
}
const none = <K extends string>(keys: K[]) => Object.fromEntries(keys.map(k => [k, 0])) as Record<K, number>
export function booksLeftOutSaid(_left: Record<BookLeftOut, number>, _covers: Record<CoverLeftOut, number>): string[] { return [] }
export function authorsSaid(_authors: string[]): string { return '' }
export async function readBooks(_did: string, _spec: BooksSpec, _deps: BooksDeps, _check: (shown: BooksShown, raw: BooksRaw) => 'named' | 'amount' | null): Promise<Books> {
  return { books: [], left: none(['incomplete', 'labelled', 'abandoned', 'status', 'named', 'amount']), covers: none(['unkept', 'noPictures', 'stop', 'late']), stopped: false }
}
