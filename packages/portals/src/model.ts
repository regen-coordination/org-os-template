/** A wall: what a `portal: 2` page draws (spec 2026-11-27 §3; LD-2026-051). Built on the server from admitted items
 *  only (server/portal/v2/membrane.ts) and drawn by WallPage.tsx. Types and constants only. */
import { WORDS } from './words.ts'

/** An email a list item may link (0.4.5, item d): one address, no query (no subject, no copy to anyone), no second address. */
export const MAILTO = /^mailto:[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/

export const BOARD_KINDS = [
  'picture', 'offer', 'standing', 'with', 'build', 'fund', 'cards', 'list', 'links', 'latest', // Project, and any
  'facts', 'work', 'networks', 'needs', 'calls', 'calendar', 'joining', // Group
  'map', 'members', 'knows', 'asks', // Network
  'libraries', 'notes', 'cites', 'add', 'pools', // Shelf (funding: pools)
  'record', 'collections', 'globe', 'runs', // what groups and libraries published, read from the network's snapshot (§11.4)
  'writing', // posts people wrote in their own tools, standard.site's, read from the accounts that hold them (0.4.7)
  'news', // a group's own short posts, app.bsky.feed.post, read from the accounts its file names (0.4.8)
  'photos', // galleries a group made on Grain, each named in its file by its at:// address (0.4.9)
  'books', // a group's own books on Bookhive, buzz.bookhive.book, read from the portal's own account (0.4.9)
] as const
export type BoardKind = typeof BOARD_KINDS[number]
/** The ways a board can draw the same admitted items (spec §11.1; LD-2026-054). The first is the one a file gets when
 *  it names none. A variant changes the drawing, never what may be shown. */
const ROWS = ['rows', 'cards'] as const, CARDS = ['cards', 'rows'] as const
export const VARIANTS_OF: Record<BoardKind, readonly string[]> = {
  picture: ['picture'], standing: ['standing'], map: ['map', 'rows'], globe: ['globe', 'flat', 'cards', 'rows'],
  build: ROWS, links: ROWS, latest: ROWS, notes: ROWS, asks: ROWS, needs: ROWS, networks: ROWS, libraries: ROWS, calls: ROWS, calendar: ROWS, pools: ROWS, cites: ROWS, record: ROWS, collections: ROWS, writing: ROWS,
  news: ['cards'], photos: ['cards'], books: ['cards'], offer: CARDS, with: CARDS, fund: CARDS, cards: CARDS, list: CARDS, facts: CARDS, work: CARDS, joining: CARDS, members: CARDS, knows: CARDS, add: CARDS, runs: CARDS,
}
/** The six themes of the form that was chosen (LD-2026-054). The form is theirs: a wall in any other theme draws as it did. */
export const LOOK_THEMES = ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi'] as const
export const isLook = (theme: string): boolean => (LOOK_THEMES as readonly string[]).includes(theme)
// what it runs on and being in it have one drawing in the form, as wall6 draws them (8 Dec 2026)
const LOOK_VARIANTS: Partial<Record<BoardKind, readonly string[]>> = { record: ['stream', 'ledger'], collections: ['tiles', 'grid', 'rows', 'table'], runs: ['cards'], joining: ['cards'] }
/** How many subjects and kinds a Collections board's table has a radio for: what the stylesheet narrows (portal.css). */
export const FIND_SUBJECTS = 16, FIND_KINDS = 8
/** What a board is called where its file gives it no heading: the English words' (words.ts), kept here for its importers. */
export const DEFAULT_HEADINGS: Record<BoardKind, string> = WORDS.en.headings
/** The drawings a kind has in a theme, the first being the one it opens with. */
export const variantsOf = (kind: BoardKind, theme: string): readonly string[] => (isLook(theme) && LOOK_VARIANTS[kind]) || VARIANTS_OF[kind]
/** The four-word scale of a project's standing (CONTEXT.md: Standing). */
export const STANDINGS = ['idea', 'built', 'in-first-use', 'open'] as const
export type Standing = typeof STANDINGS[number]

/** Why an item may be shown: each source names its own reason when it admits one. */
export type Why = 'in the portal file' | 'development record, public fields' | 'a public repository' | 'a published portal'
  | 'published to the index' | 'on the account' | 'read from public pages' | 'a public calendar'
  | 'read from Certified' | 'published as plain files' | 'for members only' | 'this group’s own library' | 'read for a collection' | 'a note of a collection'
  | 'an entry on a page with its own look' | 'a reading list on the account' | 'a dataset on the account' | 'a post people wrote' | 'a short post' | 'a gallery' | 'a book'
/** Said after the name of an account the portal's file says is a test, wherever the name is, in English (words.ts). */
export const FROM_A_TEST = WORDS.en.fromATest
declare const ADMITTED: unique symbol
/** An item a source let through. Only `admit` makes one; a board draws nothing else (a raw record fails the type check). */
export type Admitted<T> = T & { readonly [ADMITTED]: true }

/** An entry of the library, for a page with its own look (0.5.0): what its page may draw, and nothing else of its record.
 *  Its texts are the published copy's, by field; who keeps it, who reviewed it and where it was found are not here. */
export interface OwnEntry {
  id: string; type: string; title: string; subjects: string[]
  /** An https address, for an entry that is a link to something. */ url?: string
  texts: Record<string, string | string[]>
  /** The show rule's one answer: no review a reader can see, or its day and whether it was drafted with AI. */
  review: 'unreviewed' | { ai: boolean; day: string }
  caveat?: string
}

/** What kind of note a tile is (wall6, the operator 7 Dec 2026): its face says it in a word, and nothing the note says.
 *  A site is a note read from a public page; the other four are the kinds a library publishes. */
export const NOTE_KINDS = ['entry', 'claim', 'lineage', 'signal', 'site'] as const
export type NoteKind = typeof NOTE_KINDS[number]

export interface WallItem { title?: string; text?: string; href?: string; image?: string; caption?: string; date?: string; meta?: string
  /** Explore: the Open yours step with this page's address filled in (LD-2026-077). */
  begin?: string
  /** A place, as latitude and longitude to two decimals (about a kilometre). */
  at?: [number, number]
  /** What the date is of: never the group's word, one of three. */
  dated?: 'reviewed' | 'first read' | 'posted' | 'read'
  /** The subject of a commons it is under, and the library it was read from (spec 2026-11-29 §9). */
  shelf?: string; library?: string
  /** A note's subjects, where it has several (a library's own, item J): it sits in each of them. */
  subjects?: string[]
  /** Read from a test account: a drawing with no place for how a note was read says it all the same. */
  test?: true
  /** Written in the portal file itself, the group's own title: never drawn, its row leads with that title (0.4.1). */
  written?: true
  /** A note's kind, where its file or its record says it: its tile's face. */
  noteKind?: NoteKind
  /** A short post's pictures on a News board (0.4.8): each a file the build copied in (previews/<sha256>.<ext>), drawn with
   *  its alt, which it always has: a picture with none is never drawn. */
  pictures?: { src: string; alt: string; /** A gallery's photo (0.4.9): its aspect ratio as its record gives it, so the page
   *  keeps its room before it loads. */ width?: number; height?: number }[]
  /** A short post's outside link (0.4.8): its https address, and its title where it gives one. Never its picture. */
  link?: { href: string; title?: string }
  /** A dataset's picture: a file the static build copied in (previews/<sha256>.<ext>), drawn on its card with no alt, its
   *  title beside it. Never an outside address (the page's policy is img-src 'self' data:), and never a portal file's own. */
  preview?: string }
/** What a note's card says (spec 2026-11-29 §11): facts about the note, and nothing of what it says. */
export interface WallCard { title: string; library?: string; subject?: string; kind?: string; how: string; read?: string; review?: string; reviewed?: string; /** A note shared with a caveat: its own in full, or the standard sentence (show rule, LD-2026-081 item 14). */ caveat?: string; href?: string; /** What it was made from: its host, and the address. */ from?: { host: string; href: string } }
export interface WallCopy { title: string; eyebrow?: string; headline: string; description?: string; /** Words of the headline set apart. */ accent?: string }
/** Where a board was read from: the kind draws its mark, the words say it. */
export interface WallFrom { kind: 'certified' | 'library' | 'index' | 'file' | 'other'; words: string; /** When it was read, where its reading says. */ at?: string }
/** A count at the top of a wall: how many, of what, read from where and when. */
export interface WallCount { from?: WallFrom['kind']; label: string; n: number; unit: string; text?: string; when?: string }
/** A row of a Collections board's table (spec 2026-11-29 §12, 4): facts of a note, nothing it says. `card`: the item whose card it opens. */
export interface WallFind { title: string; href?: string; subject?: string; /** Every subject of a library's own note, which the table filters by (swarm V 6). */ subjects?: string[]; kind?: string; library?: string; /** Its day, and what the day is of. */ date?: string; dated?: string
  /** What every drawing says of it: its mark, and the caveat its line gives. */ says?: string; card?: number }
export interface BoardModel {
  kind: BoardKind; heading: string; lead?: string
  /** A runs board's second row: apps that work with the same accounts, which the page does not read (wall6). */
  alongside?: Admitted<WallItem>[]
  /** It has nothing to show yet: what its file says it waits for, drawn in place of its items (which are none). */
  waits?: { text: string; href?: string; link?: string }
  /** A members' board on a public page: its file's sentence beside a lock. Nothing of its source was read. */
  locked?: string
  /** Its own page, where it has one and draws less than it reads: how many are on it. */
  all?: { href: string; n: number }
  /** What its way in says, at the top of the page; its heading where nothing. */
  way?: string
  /** The drawing it opens with, one of variantsOf(kind, theme). */
  variant: string
  from?: WallFrom
  /** A Collections board's subjects, in the file's order: what stands beside each one's notes. */
  shelves?: { name: string; lead?: string; count: string; libraries: { name: string; notes: number }[]; /** Its own page, where a subject is a tile (item J). */ href?: string; /** On a subject's tile: its own first notes, at most the board's limit, by their place in the board's items (Catalunya 20). */ first?: number[] }[]
  /** Each subject drawn as one tile that opens its own page, not beside its notes (a library's own, in a look; item J). */
  subjectTiles?: true
  /** The drawings its switch offers, where they are not its kind's (item J: a subject's tiles and the table). */
  variants?: string[]
  items: Admitted<WallItem>[]
  /** How many of its notes are shared with a caveat nobody has written, in one sentence; their tiles say nothing of it. */
  caveats?: string
  /** A Datasets board that read as many of the account's records as a page reads, and was told there are more: the one
   *  sentence that says it draws the newest of what was read. Never all, never a total. */
  partial?: string
  /** Each item's card, in their order, where its drawing has them. */
  cards?: (WallCard | null)[]
  /** What each item's row in a table says, in their order, where one has a caveat: its card's review and the caveat's short mark. */
  says?: (string | undefined)[]
  /** A standing board's word and layer, from the development record. */
  standing?: Admitted<{ word: Standing; layer: string }>
  today?: string[]; next?: string[]
  /** The notes its table holds: those it draws, or, on a group's own library, all of them. */
  find?: WallFind[]
}
export interface WallModel {
  name: string; theme: string; copy: WallCopy; boards: BoardModel[]
  /** The page's language, where its file names one (words.ts); English where it does not. */
  lang?: string
  /** A preview build: its page carries a mark on screen, before its boards (0.3.1, item F). A public build never sets it. */
  preview?: true
  /** The page's own account is named by its ordinary profile's display name (0.4.3, Q21): the page says so, once. */
  namedFrom?: 'ordinary'
  /** The page where a group asks not to be shown: there when the wall draws groups it read and its file gives one. */
  leaveOff?: string
  /** The line in the file's own words, and the words in it that carry the link (shape.ts `leave_off_words`). */
  leaveOffWords?: { text: string; link: string }
  /** Set only by a members' build, so nothing of it can be taken for the public page. */
  audience?: 'members'
  opening?: WallCount[]
  /** The foot: what was read (each source once, with when), and what is never drawn from those sources. */
  foot?: { read: string[]; leftOut: string[] }
}
