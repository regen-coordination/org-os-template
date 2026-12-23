/** News (Portals 0.4.8): a stub of the board's reader, its signatures only, so the red tests fail on what it does. */
import type { AccountGuard, AccountReader } from './account.ts'

export const POST = 'app.bsky.feed.post'
export const IMAGE_BYTES_MAX = 0
export const BOARD_READ_MS = 60_000
export interface NewsSpec { accounts: string[]; limit: number }
export interface NewsPost { uri: string; text?: string; href: string; published: string; pictures?: { src: string; alt: string }[]; link?: { href: string; title?: string }; seePost?: true }
export type NewsLeftOut = 'reply' | 'quote' | 'mention' | 'labelled' | 'undated' | 'empty' | 'named' | 'amount' | 'late'
export type ImagesLeft = Record<'noAlt' | 'unkept' | 'noPictures', number>
export interface News { posts: NewsPost[]; left: Record<NewsLeftOut, number>; images: ImagesLeft; stopped: boolean }
export interface Shown { text?: string; alts: string[]; linkTitle?: string; tags: string[]; addresses: string[] }
export interface NewsDeps {
  reader: AccountReader; guard: AccountGuard; cache: Map<string, Promise<unknown>>; now: number
  say?: (sentence: string) => void; mayDraw?: (collection: string) => boolean; budgetMs?: number; clock?: () => number
  picture?: (p: { url: string; mimeType: string; of?: 'post' }) => Promise<string | undefined>
}
export function newsLeftOutSaid(_left: Record<NewsLeftOut, number>, _images: ImagesLeft): string[] { return [] }
export async function readNews(_spec: NewsSpec, _deps: NewsDeps, _check: (shown: Shown, text: string) => 'named' | 'amount' | null): Promise<News> {
  return { posts: [], left: { reply: 0, quote: 0, mention: 0, labelled: 0, undated: 0, empty: 0, named: 0, amount: 0, late: 0 }, images: { noAlt: 0, unkept: 0, noPictures: 0 }, stopped: false }
}
