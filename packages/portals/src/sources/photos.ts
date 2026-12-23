/** Photos (Portals 0.4.9): a stub of the board's reader, its signatures only, so the red tests fail on what it does. */
import type { AccountGuard, AccountReader } from './account.ts'

export const GALLERY = 'social.grain.gallery', PHOTO = 'social.grain.photo', ITEM = 'social.grain.gallery.item'
export const PHOTO_BYTES_MAX = 0, PAGE_PICTURES_MAX = 0
export const TITLE_MAX = 100, DESCRIPTION_MAX = 1000, ALT_MAX = 1000
export const BOARD_READ_MS = 60_000
export interface PhotosSpec { galleries: string[]; perGallery: number }
export interface Photo { src: string; alt: string; width: number; height: number }
export interface Gallery { uri: string; title: string; description?: string; href: string; published: string; photos: Photo[]; seeGallery?: true }
export type GalleryLeftOut = 'labelled' | 'mention' | 'undated' | 'untitled' | 'named' | 'amount' | 'late'
export type PhotoLeftOut = 'elsewhere' | 'labelled' | 'named' | 'unread' | 'unkept' | 'noPictures' | 'stop' | 'late'
export interface Photos { galleries: Gallery[]; left: Record<GalleryLeftOut, number>; photos: Record<PhotoLeftOut, number>; stopped: boolean }
export interface PhotosShown { title?: string; description?: string; alts: string[] }
export interface PhotosDeps {
  reader: AccountReader; guard: AccountGuard; cache: Map<string, Promise<unknown>>; now: number
  say?: (sentence: string) => void; mayDraw?: (collection: string) => boolean; budgetMs?: number; clock?: () => number
  picture?: (p: { url: string; mimeType: string; of?: 'post' | 'photo'; maxBytes?: number; signal?: AbortSignal }) => Promise<string | undefined>
  pictureBytes?: { used: number; stopped: boolean }
}
const none = () => ({ left: { labelled: 0, mention: 0, undated: 0, untitled: 0, named: 0, amount: 0, late: 0 }, photos: { elsewhere: 0, labelled: 0, named: 0, unread: 0, unkept: 0, noPictures: 0, stop: 0, late: 0 } })
export function photosLeftOutSaid(_left: Record<GalleryLeftOut, number>, _photos: Record<PhotoLeftOut, number>): string[] { return [] }
export async function readPhotos(_spec: PhotosSpec, _deps: PhotosDeps, _check: (shown: PhotosShown, words?: string) => 'named' | 'amount' | null): Promise<Photos> {
  return { galleries: [], ...none(), stopped: false }
}
