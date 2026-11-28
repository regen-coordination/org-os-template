/** A wall: what a `portal: 2` page draws (spec 2026-11-27 §3; LD-2026-051). Built on the server from admitted items
 *  only (server/portal/v2/membrane.ts) and drawn by WallPage.tsx. Types and constants only. */

export const BOARD_KINDS = [
  'picture', 'offer', 'standing', 'with', 'build', 'fund', 'cards', 'list', 'links', 'latest', // Project, and any
  'facts', 'work', 'networks', 'needs', 'calls', 'calendar', 'joining', // Group
  'map', 'members', 'knows', 'asks', // Network
  'libraries', 'notes', 'cites', 'add', 'pools', // Shelf (funding: pools)
  'record', 'collections', 'globe', 'runs', // what groups and libraries published, read from the network's snapshot (§11.4)
] as const
export type BoardKind = typeof BOARD_KINDS[number]
/** The ways a board can draw the same admitted items (spec §11.1; LD-2026-054). The first is the one a file gets when
 *  it names none. A variant changes the drawing, never what may be shown. */
const ROWS = ['rows', 'cards'] as const, CARDS = ['cards', 'rows'] as const
export const VARIANTS_OF: Record<BoardKind, readonly string[]> = {
  picture: ['picture'], standing: ['standing'], map: ['map', 'rows'], globe: ['globe', 'flat', 'cards', 'rows'],
  build: ROWS, links: ROWS, latest: ROWS, notes: ROWS, asks: ROWS, needs: ROWS, networks: ROWS, libraries: ROWS, calls: ROWS, calendar: ROWS, pools: ROWS, cites: ROWS, record: ROWS, collections: ROWS,
  offer: CARDS, with: CARDS, fund: CARDS, cards: CARDS, list: CARDS, facts: CARDS, work: CARDS, joining: CARDS, members: CARDS, knows: CARDS, add: CARDS, runs: CARDS,
}
/** The four-word scale of a project's standing (CONTEXT.md: Standing). */
export const STANDINGS = ['idea', 'built', 'in-first-use', 'open'] as const
export type Standing = typeof STANDINGS[number]

/** Why an item may be shown: each source names its own reason when it admits one. */
export type Why = 'in the portal file' | 'development record, public fields' | 'a public repository' | 'a published portal'
  | 'published to the index' | 'on the account' | 'read from public pages' | 'a public calendar'
  | 'read from Certified' | 'published as plain files' | 'for members only'
declare const ADMITTED: unique symbol
/** An item a source let through. Only `admit` makes one; a board draws nothing else (a raw record fails the type check). */
export type Admitted<T> = T & { readonly [ADMITTED]: true }

export interface WallItem { title?: string; text?: string; href?: string; image?: string; caption?: string; date?: string; meta?: string
  /** A place, as latitude and longitude to two decimals (about a kilometre). */
  at?: [number, number] }
export interface WallCopy { title: string; eyebrow?: string; headline: string; description?: string }
export interface BoardModel {
  kind: BoardKind; heading: string; lead?: string
  /** The drawing it opens with, one of VARIANTS_OF[kind]. */
  variant: string
  items: Admitted<WallItem>[]
  /** A standing board's word and layer, from the development record. */
  standing?: Admitted<{ word: Standing; layer: string }>
  today?: string[]; next?: string[]
}
export interface WallModel {
  name: string; theme: string; copy: WallCopy; boards: BoardModel[]
  /** The page where a group asks not to be shown: there when the wall draws groups it read and its file gives one. */
  leaveOff?: string
  /** Set only by a members' build, so nothing of it can be taken for the public page. */
  audience?: 'members'
}
