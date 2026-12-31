/** A wall's model from its file (spec 2026-11-27 §3): each board read from its own source through the membrane, in the
 *  file's order. A board with nothing to show is left out of the page (the existing rule). */
import { asShown, statesAmount, statesAmountInText } from './shown.ts'
import { isLook, variantsOf, type Admitted, type OwnEntry, type Standing, type BoardKind, type BoardModel, type WallCard, type WallCount, type WallFind, type WallFrom, type WallItem, type WallModel } from './model.ts'
import { PortalConfigError } from './errors.ts'
import { cardOf, admit, caveatRowOf, caveatUnwritten, isNoteItem, noteLinks, noteTitle, readList, recordAddressOf, ownWordsOf, type RawRecord } from './membrane.ts'
import { OWN_THEME, drawsReadGroups, drawsWrittenReads, type AccountReads, type ListItem, type NewsSpec, type PhotosSpec, type BooksSpec, type Shelf, type WallConfig, type WritingSpec } from './shape.ts'
import { readRepository } from './sources/repository.ts'
import { readAccount, readAccountDatasets, readAccountNotes, readAccountReadingLists, READS_MAX, type AccountDeps, type AccountReader } from './sources/account.ts'
import { readCalendar } from './sources/calendar.ts'
import { leftOutSaid, readWriting } from './sources/writing.ts'
import { newsLeftOutSaid, readNews } from './sources/news.ts'
import { photosLeftOutSaid, readPhotos } from './sources/photos.ts'
import { booksLeftOutSaid, readBooks } from './sources/books.ts'
import { wordsOf, type Words } from './words.ts'
import { KEPT_AMOUNT, NETWORK, isNote, recordProblem } from './showRule.ts'
import type { MembersReader } from './sources/members.ts'

import type { IndexReader } from './sources/index.ts'
import type { LeaveOff } from './leaveOff.ts'
import { leaveOffJudge, listSha } from './leaveOffJudge.ts'

/** Whether an address or an account is off: the index's list where one opened it, and the list the build was given. */
interface Offs { off: (address: string) => boolean; offAccount: (did: string) => boolean }
import { INDEX_MADE, SAMPLE_SAID } from './indexMade.ts'

/** Explore's Begin from this: the Open yours step, the page's address filled in. */
const beginAt = (open: string, page: string): string => `${open}${open.includes('?') ? '&' : '?'}from=${encodeURIComponent(page)}`
export type { IndexReader }
/** The build's readers for sources that live outside the portal's repository; a board whose reader is not given
 *  stops the build saying which flag it needs. */
/** Whether a note's title may be drawn. Whoever builds hands it in (the Hub's comes from its instance's people file,
 *  admin's server/portal/v2/titles.ts): the engine never reads a people file (line d, step 5). */
export type NameCheck = ((title: string | undefined) => boolean) & { /** Which entries of the list a text holds, as a refusal says them. */ where?: (text: string) => string }

/** A names check that also reads each text as a browser shows it (M2 engine-wide, 0.4.8): refused if either form is. */
export function shownToo(names: () => NameCheck): () => NameCheck {
  return () => {
    const f = names()
    const g = ((t: string | undefined) => f(t) && (t === undefined || asShown(t) === t || f(asShown(t)))) as NameCheck
    if (f.where) { const w = f.where; g.where = (text: string) => w(text) || w(asShown(text)) }
    return g
  }
}

/** The sources that read an org-os folder's own files (0.2.0, item 2): handed in, so that what draws a page imports nothing
 *  of Node. The Node entry (wall.ts) hands the engine's own (disk.ts); a browser has none, and a board that reads one is
 *  left out of the page, said. */
export interface DiskSources {
  hasDevelopment(repo: string): boolean
  readDevelopment(repo: string, id: string): Admitted<{ word: Standing; layer: string }>
  readPortals(repo: string, names: string[], self: string): Admitted<WallItem>[]
  readOwnLibrary(repo: string, limit: number, W: Words, o?: { preview?: boolean; labels?: Record<string, string>; subjects?: boolean }): Admitted<WallItem>[]
  /** What the library read told of each item it gave: its kind and subject. */
  ownFacts(it: object): { kind?: string; subject?: string }
  /** The same library's entries, for a page with its own look (0.5.0). */
  readOwnEntries?(repo: string, W: Words, o?: { preview?: boolean }): { entries: Admitted<OwnEntry>[]; bare: number }
  readMembers(repo: string, name: string): Admitted<WallItem>[]
  /** A file of the folder, by its path there: its bytes; 'outside' where it resolves out of the folder; nothing where it
   *  is not there (0.4.1, a picture the file names). */
  readFile(repo: string, rel: string): Uint8Array | 'outside' | undefined
}

export interface WallDeps {
  /** The build's day (YYYY-MM-DD): what a calendar counts as coming is counted from it. The command passes today; not given,
   *  it is the machine's day (0.4.1). */
  today?: string
  /** Items the in-memory build leaves out for being drawn beside another, the two making a listed name (0.4.0, GATE.md 3c):
   *  their `apartKey`s. */
  apart?: ReadonlySet<string>
  /** Filled with each item side by side left out, by what it is (its record, its link, else its strings): the count. */
  apartLeft?: Set<string>
  fetch: typeof fetch; index?: IndexReader;
  /** The keeper's list of who asked to be left off, as the build was given it: applied with or without an index, to every
   *  read list item, shelf note and alongside item (A LEAVE-OFF FAULT, 17 Dec 2026). */
  leaveOff?: LeaveOff
  /** The folder's own sources: not handed in, a board that reads one is left out of the page, and the build says so. */
  disk?: DiskSources
  /** How the `account` source reaches a group's own server (sources/account.ts): the Hub hands its own. */
  reader: AccountReader
  /** The name check, made when a board first draws notes. Not handed in, a board that draws notes is refused. */
  names?: () => NameCheck
  /** Every address a host resolves to, for the `account` source's guarded reads. Default: DNS (refused under a test run). */
  lookup?: (host: string) => Promise<string[]>
  /** Why there is no index, where one is set and can't be shown: said in place of the flag a build needs. */
  noIndex?: string
  /** A preview without an index leaves out the boards that read one, and says so (Catalunya 13): asked by the command and the
   *  in-memory build; the Hub never asks, and keeps its refusal. */
  leaveUnindexed?: true
  /** Who the build is for. Not said, it is for anyone: members' boards are dropped before anything of theirs is read. */
  audience?: 'public' | 'members'
  /** Told each board that had nothing to show and is left out of the page, by its place ('board 2'), never its heading. */
  empty?: (board: string) => void
  /** Told, in a sentence, what of the file could not be used and stops nothing. */
  say?: (sentence: string) => void
  /** Told how many notes of a board (by its place, never its heading) were kept out because their title states an amount of money. */
  amounts?: (board: string, n: number) => void
  /** A build that is looked at and never published: the one that may name a group from its file (the engine's sources/account.ts). */
  preview?: boolean
  /** The accounts whose notes this build read already: each is read once, for the page and every board's own page. */
  accounts?: Map<string, Promise<RawRecord[]>>
  /** What writing and news boards read (0.4.7, 0.4.8): each account, list, publication, well-known file and handle once a build. */
  writingReads?: Map<string, Promise<unknown>>
  /** A dataset's picture, for the static build only (line e, phase B): asked of each item a board draws that has one, it
   *  answers the path of the copy it made in the build, or nothing. Not given (the Hub's live draw), no item has a picture.
   *  A News board asks it for a post's pictures too (0.4.8), saying so (`of: 'post'`): it counts those it does not keep. A
   *  Photos board asks it for a gallery's photos (0.4.9, `of: 'photo'`), at most `maxBytes` (what the record says), within
   *  the board's minute (`signal`), and counts those it does not keep. A Books board asks it for a book's cover (0.4.9,
   *  `of: 'cover'`), a png or jpeg kept only as its record says (`mimeType`), the same way. */
  picture?: (preview: { url: string; mimeType: string; of?: 'post' | 'photo' | 'cover'; maxBytes?: number; signal?: AbortSignal }) => Promise<string | undefined>
  /** A picture the portal file names (a written item's `image`), for a build that writes files (0.4.1, step 6.2): answers
   *  the path of its copy in the build, or throws at the file's line (`at`). Not given (a browser, the Hub's live draw), the
   *  caption is drawn and no picture. */
  ownPicture?: (rel: string, at: string) => Promise<string | undefined>
  /** The words to draw in, handed in whole by whoever builds (a test of the words, p7D 16 Dec 2026): otherwise the file's
   *  `lang`, else English. A file's language is only ever one the engine has words in (shape.ts). */
  words?: Words
  members?: MembersReader; funding?: (spec: { show: 'funders' | 'pools' | 'calls'; limit: number }, words?: Words) => Admitted<WallItem>[] }

/** Where a board's content was read, in a reader's words. */
function fromOf(W: Words, s: WallConfig['boards'][number]['source'], index?: IndexReader): WallFrom {
  const F = W.from
  const dated = (f: WallFrom, what: 'certified' | 'library' | 'index', name?: string): WallFrom => { const at = index?.at?.(what, name); return at ? { ...f, at } : f }
  if ('certified' in s) {
    const one = dated({ kind: 'certified', words: F.certified }, 'certified')
    if (!s.certified.notes) return one
    // two readings: the board is as old as the older of them
    const other = index?.at?.('index'), at = one.at && other ? (one.at < other ? one.at : other) : undefined
    return { kind: 'certified', words: F.certifiedAndLibraries, ...(at ? { at } : {}) }
  }
  if ('library' in s) return 'own' in s.library ? { kind: 'library', words: F.own } : dated({ kind: 'library', words: F.library }, 'library', s.library.name)
  if ('index' in s) return dated({ kind: 'index', words: F.index }, 'index')
  if ('shelves' in s) return { kind: 'other', words: F.shelves }
  if ('list' in s) return { kind: 'file', words: s.list.length > 0 && s.list.every(i => i.read !== undefined) ? F.pages : F.file }
  return { kind: 'other', words: 'books' in s ? F.books : 'photos' in s ? F.photos : 'news' in s ? F.news : 'writing' in s ? F.writing : 'members' in s ? F.folder : 'calendar' in s ? F.calendar : 'account' in s ? F.account : 'repository' in s ? F.repository : 'funding' in s ? F.funding : 'portals' in s ? F.portals : F.project }
}
/** A count in the builder's own sentences, which are told to whoever builds and are not the page's words (they stay in English). */
const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
/** A row's words with a caveat's row mark after them, once: a row that says it already is left as it is. */
const withRow = (says: string | undefined, row: string | undefined): string | undefined => !row || (says ?? '').split(' · ').includes(row) ? says : [says, row].filter(Boolean).join(' · ')

/** The counts of `opening: reads`: what the snapshot holds that a page may draw. A source with nothing has no count. */
function readCounts(W: Words, index: IndexReader, may: (i: Admitted<WallItem>) => boolean): WallCount[] {
  const C = W.counts, c = index.counts!(may), when = (at?: string) => (at ? { when: C.readWhen(W.readTime(at)) } : {}), indexed = when(index.at?.('index'))
  return [
    ...(c.groups ? [{ from: 'certified' as const, label: C.certifiedLabel, n: c.groups, unit: C.accountsRead(c.groups), text: C.certifiedText(c.updates, c.places), ...when(index.at?.('certified')) }] : []),
    // a library's files have a reading of their own, so only a count of the index alone has its time
    ...(c.notes ? [{ from: 'library' as const, label: C.librariesLabel, n: c.notes, unit: C.notes(c.notes), text: C.librariesText(c.publishers + c.libraries), ...(c.libraries ? {} : indexed) }] : []),
    ...(c.accounts ? [{ from: 'index' as const, label: C.indexLabel, n: c.accounts, unit: C.accountsRead(c.accounts), text: C.indexText, ...indexed }] : []),
  ]
}
/** A board drawn without the engine's workings (0.4.5, item a): its one drawing and no switch, and no line of where it reads
 *  from. What it holds is drawn as it is. */
const withoutWorkings = (b: BoardModel): BoardModel => { const { from: _f, ...kept } = b; return { ...kept, variants: [b.variant] } }

/** The foot says only what is true of the sources this page has. */
function footOf(W: Words, config: WallConfig, boards: BoardModel[], deps: WallDeps): { read: string[]; leftOut: string[] } {
  const words = new Map<string, string>()
  for (const b of boards) if (b.from) words.set(b.from.words, b.from.kind === 'certified' || b.from.kind === 'index' || (b.from.kind === 'library' && b.from.words !== W.from.own) ? W.through(b.from.words, b.from.at ? W.readTime(b.from.at) : undefined) : b.from.words)
  if (config.opening === 'reads' && !boards.some(b => b.from?.kind === 'index')) words.set('counts', W.theReading(deps.index?.reading ? W.readTime(deps.index.reading.readAt) : undefined))
  const kinds = new Set(boards.map(b => b.from?.kind))
  return { read: [...words.values()], leftOut: [
    ...(drawsReadGroups(config, { preview: deps.preview === true }) && deps.index?.leftOff ? [W.leftOut.asked] : []),
    ...(kinds.has('certified') ? [W.leftOut.tests, W.leftOut.updates] : []),
    ...(boards.some(b => b.kind === 'globe') ? [W.leftOut.closer] : []),
    ...(kinds.has('library') || kinds.has('index') || config.boards.some(b => 'certified' in b.source && b.source.certified.notes) ? [W.leftOut.notPublic] : []),
  ] }
}

/** A board's count at the top, worded as the wall's own drawing words it. */
function countOf(W: Words, b: BoardModel): WallCount {
  const C = W.counts
  if (!b.shelves) {
    const n = b.items.length, one = n === 1
    if (n === 0 || !b.items.every(i => i.dated === 'read')) return { label: b.heading, n, unit: C.onPage }
    const quoted = b.items.every(i => /^“[^”]+”$/.test(i.text ?? ''))
    return { label: b.heading, n, unit: quoted ? C.inOwnWords(one) : C.read, text: C.readFromPage(one) }
  }
  const libraries = new Set(b.items.map(i => i.library)).size
  return { label: b.heading, n: b.shelves.length, unit: C.collections(b.shelves.length), text: C.notesFrom(b.items.length, libraries) }
}
/** The notes of a commons' subjects, for its Collections (the file's order) or its Record (newest reading first, the same day
 *  in the file's order). A note at an address the leave-off list names is not drawn; where it can't be told, it stops. */
function readShelves(W: Words, shelves: Shelf[], as: 'collections' | 'record', offs: Offs): Admitted<WallItem>[] {
  const notes = shelves.flatMap(s => s.notes.map(note => ({ shelf: s.name, note })))
  // a record runs by the day each note was published where its keeper gives one, else the day it was read (0.4.1)
  if (as === 'record') notes.sort((a, b) => (b.note.published ?? b.note.read).localeCompare(a.note.published ?? a.note.read))
  return notes.filter(n => !(n.note.href && offs.off(n.note.href)) && !(n.note.account && offs.offAccount(n.note.account))).map(n => admit('read for a collection', { as, ...n }, W)).filter((x): x is Admitted<WallItem> => x !== null)
}
/** What stands beside each subject: its name, lead, how many notes, and the libraries they were read from. */
function shelvesOf(W: Words, shelves: Shelf[], items: BoardModel['items']): NonNullable<BoardModel['shelves']> {
  return shelves.flatMap(s => {
    const mine = items.filter(i => i.shelf === s.name)
    const libraries = [...new Set(mine.map(i => i.library).filter((x): x is string => x !== undefined))].map(l => ({ name: l, notes: mine.filter(i => i.library === l).length }))
    return mine.length === 0 ? [] : [{ name: s.name, ...(s.lead ? { lead: s.lead } : {}), count: W.notesFromLibraries(mine.length, libraries.length), libraries }]
  })
}

/** The subjects with most notes, each with its count and its libraries, and its newest notes; what is counted is what may be drawn. */
const fixedOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
function collectionsOf(W: Words, items: BoardModel['items'], subjects: number, limit: number): { items: BoardModel['items']; shelves: NonNullable<BoardModel['shelves']>; firsts: Map<string, BoardModel['items']> } {
  // a note sits in each of its subjects (a library's own may have several, item J); in one, its shelf
  const by = new Map<string, BoardModel['items']>()
  for (const i of items) for (const s of i.subjects ?? (i.shelf ? [i.shelf] : [])) by.set(s, [...(by.get(s) ?? []), i])
  // ties by a fixed comparison (code points), never the machine's locale: two machines build the same bytes (swarm V 7)
  const most = [...by].sort((a, b) => b[1].length - a[1].length || fixedOrder(a[0], b[0])).slice(0, subjects)
  return { firsts: new Map(most.map(([name, its]) => [name, its.slice(0, limit)])), items: [...new Set(most.flatMap(([, its]) => its.slice(0, limit)))], shelves: most.map(([name, its]) => {
    // a library's own notes name no library: they are the group's own, one library, listed by no name
    const libraries = [...new Set(its.map(i => i.library ?? ''))].map(l => ({ name: l, notes: its.filter(i => (i.library ?? '') === l).length })).sort((a, b) => b.notes - a.notes || fixedOrder(a.name, b.name))
    return { name, count: W.notesFromLibraries(its.length, libraries.length), libraries: libraries.filter(l => l.name !== '') }
  }) }
}
/** Each note's card, once the page knows it draws it. An address of another's in it is asked of the leave-off list as any is: off,
 *  the line goes; where it can't be told, the build stops. */
function cardsOf(W: Words, items: BoardModel['items'], index: IndexReader | undefined, offs: Offs): (WallCard | null)[] {
  return items.map(i => {
    const c = cardOf(i)
    if (!c) return null
    const { href, from, ...rest } = c, read = rest.read ?? (isNoteItem(i) && rest.how === W.howIndex ? index?.at?.('index')?.slice(0, 10) : undefined)
    return { ...rest, ...(read ? { read } : {}), ...(href && !offs.off(href) ? { href } : {}), ...(from && !offs.off(from.href) ? { from } : {}) }
  })
}

/** A library's own subjects under the one rule (swarm U F2, V 1 and 4): a subject (its label, where the file gives one)
 *  holding a listed name, or of nothing but separators, is taken out of each note's subjects; the note stays under its
 *  others. Counts only, never which: distinct subjects refused, notes with an empty one. */
function keepSubjects(items: WallItem[], may: () => NameCheck, disk: DiskSources | undefined): { names: number; empty: number } {
  const refused = new Set<string>()
  let empty = 0
  for (const it of items) {
    // the subject a row of the table says (its first, or 0.3.0's one where the board names none) follows what is kept
    const f = disk?.ownFacts(it) as { subject?: string } | undefined
    if (!it.subjects) { if (f?.subject !== undefined && !may()(f.subject)) { refused.add(f.subject); delete f.subject } continue }
    const kept = it.subjects.filter(s => { if (s.trim() === '') { empty++; return false } if (!may()(s)) { refused.add(s); return false } return true })
    if (kept.length > 0) { it.subjects = kept; if (f) f.subject = kept[0]! }
    else { delete it.subjects; if (f) delete f.subject }
  }
  return { names: refused.size, empty }
}
const keptOwn = <T extends WallItem>(items: T[], may: () => NameCheck, disk: DiskSources | undefined, deps?: Pick<WallDeps, 'apart' | 'apartLeft'>): T[] => {
  keepSubjects(items, may, disk)
  // the table re-reads the whole folder: what side by side left out is left out of it too, subjects and all (0.4.0)
  if (deps?.apart === undefined || deps.apart.size === 0) return items
  return items.filter(i => { if (!deps.apart!.has(apartKey(i))) return true; deps.apartLeft?.add(recordAddressOf(i) ?? noteLinks(i)[0] ?? cardOf(i)?.href ?? i.href ?? JSON.stringify(stringsOf(i))); return false })
}

/** A row of a library's own table: a note as the table draws it, its kind the library's and ALL its subjects, as the tiles
 *  count them (item J; swarm V 6). */
function ownRowOf(i: WallItem, disk: DiskSources | undefined): WallFind {
  const says = withRow(i.meta, caveatRowOf(i)), facts = disk?.ownFacts(i) ?? {}
  return { title: i.title ?? '', ...(i.href ? { href: i.href } : {}), ...facts, ...(i.subjects?.length ? { subject: i.subjects.join(' · '), subjects: i.subjects } : {}), ...(i.date ? { date: i.date, ...(i.dated ? { dated: i.dated } : {}) } : {}), ...(says ? { says } : {}) }
}

/** A board's own page (spec §11): everything it reads, under every rule of the page: the same wall, of that board alone and with no
 *  limit. Only a public build in one of the six themes has one, and only where there is more than the board draws. */
export interface WallPart { file: string; at: string; title: string; lead?: string; board: BoardModel; leaveOff?: string; leaveOffWords?: { text: string; link: string }
  /** It draws the page's own account named from its ordinary profile: it says so, as the page does (0.4.3, 043 ruling 2). */
  namedFrom?: 'ordinary'
  /** A page of a preview: it carries the preview's mark as the page does (0.3.1, item F). */
  preview?: true }
export async function buildParts(repo: string, config: WallConfig, model: WallModel, deps: WallDeps): Promise<WallPart[]> {
  if (deps.audience === 'members' || !isLook(config.theme)) return []
  const out: WallPart[] = [], W = deps.words ?? wordsOf(config.lang)
  for (const b of config.boards) {
    if (!b.page) continue
    const heading = b.heading ?? W.headings[b.kind], i = model.boards.findIndex(x => x.kind === b.kind && x.heading === heading)
    if (i < 0) continue
    const [k, v] = Object.entries(b.source)[0] as [string, Record<string, unknown>]
    const all = { ...v, limit: Infinity, ...('subjects' in v ? { subjects: Infinity } : {}), ...('notes' in v ? { notes: Infinity } : {}) }
    const { opening: _o, ...rest } = config, { page: _p, ...board } = b
    const { amounts: _a, empty: _e, say: _s, ...quiet } = deps
    // a page that draws the account's name from its ordinary profile says so, as the page does (0.4.3, 043 ruling 2)
    const read = await buildWall(repo, { ...rest, boards: [{ ...board, source: { [k]: all } as typeof b.source }] }, quiet), whole = read.boards[0]
    if (!whole || whole.items.length <= model.boards[i]!.items.length) continue
    out.push({ ...(model.preview ? { preview: true as const } : {}), ...(read.namedFrom ? { namedFrom: read.namedFrom } : {}), file: `board-${i + 1}.html`, at: `board-${i + 1}`, title: heading, ...(b.lead ? { lead: b.lead } : {}), board: whole, ...(model.leaveOff ? { leaveOff: model.leaveOff } : {}), ...(model.leaveOffWords ? { leaveOffWords: model.leaveOffWords } : {}) })
    model.boards[i]!.all = { href: `board-${i + 1}.html`, n: whole.items.length }
  }
  // a subject drawn as a tile opens its own page: all of that subject's notes, under every rule of the page (item J); its
  // way back leads to its board, the anchor the page has (swarm V 10)
  for (const b of config.boards) {
    const heading = b.heading ?? W.headings[b.kind], i = model.boards.findIndex(x => x.kind === b.kind && x.heading === heading && x.subjectTiles)
    if (i < 0 || !('library' in b.source)) continue
    const { opening: _o, ...rest } = config, { page: _p, ...board } = b, { amounts: _a, empty: _e, say: _s, ...quiet } = deps
    const read = await buildWall(repo, { ...rest, boards: [{ ...board, source: { library: { ...b.source.library, limit: Infinity, subjects: 50 } } as typeof b.source }] }, quiet), whole = read.boards[0]
    if (!whole) continue
    const shelves = model.boards[i]!.shelves ?? []
    shelves.forEach((s, n) => {
      const at = whole.items.flatMap((it, k) => (it.subjects ?? (it.shelf ? [it.shelf] : [])).includes(s.name) ? [k] : [])
      if (at.length === 0) return
      const file = `board-${i + 1}-${n + 1}.html`
      s.href = file
      const { shelves: _sh, subjectTiles: _t, find: _f, all: _al, ...plain } = whole
      out.push({ ...(model.preview ? { preview: true as const } : {}), ...(read.namedFrom ? { namedFrom: read.namedFrom } : {}), file, at: `board-${i + 1}`, title: s.name, board: { ...plain, heading: s.name, variant: 'tiles', variants: config.workings === false ? ['tiles'] : ['tiles', 'grid', 'rows'], items: at.map(k => whole.items[k]!), find: at.map(k => ownRowOf(whole.items[k]!, deps.disk)), ...(whole.cards ? { cards: at.map(k => whole.cards![k]!) } : {}), ...(whole.says ? { says: at.map(k => whole.says![k]!) } : {}) }, ...(model.leaveOff ? { leaveOff: model.leaveOff } : {}), ...(model.leaveOffWords ? { leaveOffWords: model.leaveOffWords } : {}) })
    })
  }
  return out
}

/** Every string an item carries, drawn or not: its own fields, its card, its record's addresses and its title as a note. */
/** What side by side keeps an item by: its record's own address, else its title as a note or an item. */
export const apartKey = (i: WallItem): string => recordAddressOf(i) ?? `title:${noteTitle(i) ?? i.title ?? ''}`

export function stringsOf(i: WallItem): string[] {
  const out: string[] = []
  const walk = (v: unknown): void => { if (typeof v === 'string') { if (v !== '') out.push(v) } else if (Array.isArray(v)) v.forEach(walk); else if (v !== null && typeof v === 'object') Object.values(v).forEach(walk) }
  walk(i); walk(cardOf(i)); walk(noteLinks(i)); walk(noteTitle(i))
  return out
}

/** THE item rule (0.4.0, GATE.md part 3a): whether an item may be drawn, asked once before it is, of every string it carries,
 *  drawn or not (its title and words, the names it is drawn under, its card, its record's addresses, its subjects), by the
 *  one matcher the page check is (`may` calls it). A note with no title to show is not drawn. */
export function itemMayShow(may: NameCheck, i: WallItem): boolean {
  if (isNoteItem(i) && noteTitle(i) === undefined) return false
  return stringsOf(i).every(w => may(w))
}
/** The rule as it was called for notes before 0.4.0: the item rule. */
export const noteMayShow = itemMayShow

/** The address one answer is kept by: the record's own (at://), and nothing else: two notes may share a link and still be
 *  two notes. An item read with no record address (a note of plain files, of a library's own folder) is answered on its own
 *  strings each time it is drawn. */
const addressOfItem = (i: WallItem): string | undefined => recordAddressOf(i)
/** What a collections board draws, for the one-answer rule: its tiles and, drawn as a table, its table's rows (swarm J1 2,
 *  ruled 17 Dec 2026: what is recorded as drawn is what the page draws). The table is built from the untrimmed set, so a
 *  row the tiles' trim left off is drawn too. */
export function shownOn(items: readonly WallItem[], rows: readonly WallItem[], addressOf: (i: WallItem) => string | undefined = addressOfItem): Set<string> {
  return new Set([...items, ...rows].map(addressOf).filter((x): x is string => x !== undefined))
}

/** The board sources whose items are words somebody wrote: an account's, the index's, a library's, the certified record's
 *  and the shelves' notes and records, a calendar's events, co-fund's calls and pools, a repository's releases. A page
 *  that draws any of them is built only with a names list to check them against (p7D, 16 Dec 2026: the README's promise
 *  kept); the instance's own words (list, development, portals) need none, and members and space are never read by a
 *  public build. `opening: reads` counts what the index holds, so it is the index's. */
export const WRITTEN_SOURCES = ['account', 'index', 'library', 'certified', 'shelves', 'calendar', 'funding', 'repository', 'writing', 'news', 'photos', 'books'] as const
/** A board a build would hold back, asked before building (0.4.0, GATE.md part 5): by its heading (none for the page
 *  itself), its source, and why. */
export interface HeldBack { board: string; source: string; why: string }
/** Sources a board reads from the network's index: none given, a preview leaves the board out and a public build is
 *  refused. A library by its name is read from the index; a library's own is the folder's. */
const readsIndex = (source: Record<string, unknown>): boolean => 'index' in source || 'certified' in source || ('library' in source && !('own' in (source.library as object)))

/** What a build of this file would hold back, given what it is handed: the gate's own answer, asked without building, so
 *  a website keeps no copy of which sources need what. */
export function wouldHoldBack(config: WallConfig, given: { names: boolean; index: boolean; preview: boolean }): HeldBack[] {
  const W = wordsOf(config.lang), held: HeldBack[] = []
  for (const b of config.boards) {
    if (b.preview === true && !given.preview) continue
    const source = Object.keys(b.source)[0]!, board = b.heading ?? W.headings[b.kind]
    if ((WRITTEN_SOURCES as readonly string[]).includes(source) && !given.names) held.push({ board, source, why: 'it draws words people wrote, and the build was given no names list: the page is refused until it has one (an empty list is a list)' })
    else if (readsIndex(b.source as Record<string, unknown>) && !given.index) held.push({ board, source: 'index', why: given.preview ? 'a preview leaves it out: it reads the network\'s index, and none was given' : 'it reads the network\'s index, and none was given: the page is refused until it has one' })
  }
  // what the page itself draws of others' words: an opening that reads the index's counts, the shelves' notes
  const NO_NAMES = 'it draws words people wrote, and the build was given no names list: the page is refused until it has one (an empty list is a list)'
  if (!given.names && config.opening === 'reads') held.push({ board: '', source: 'index', why: NO_NAMES })
  if (!given.names && (config.shelves ?? []).some(x => x.notes.length > 0)) held.push({ board: '', source: 'shelves', why: NO_NAMES })
  if (!given.preview && drawsReadGroups(config) && !config.leaveOff) held.push({ board: '', source: 'index', why: 'the page draws groups that did not ask to be on it, and has no leave_off: it cannot be published' })
  return held
}

export function writtenSourcesOf(config: WallConfig, o: { preview?: boolean } = {}): string[] {
  const kinds = new Set<string>()
  // a board drawn only in a preview is left out of a public build before it is read: it is none of that build's (swarm V 9)
  for (const b of config.boards) if (o.preview === true || b.preview !== true) for (const k of Object.keys(b.source)) if ((WRITTEN_SOURCES as readonly string[]).includes(k)) kinds.add(k)
  if (config.opening === 'reads') kinds.add('index')
  if ((config.shelves ?? []).some(x => x.notes.length > 0)) kinds.add('shelves')
  return [...kinds]
}

/** The wall's model. Drawn once; drawn again, once, when the item rule left a record out on one board after another drew it,
 *  with that record left out from the start, so one record has one answer on every board (0.4.0, GATE.md 3a). What the
 *  first drawing said is said only if it stands. */
export async function buildWall(repo: string, config: WallConfig, deps: WallDeps): Promise<WallModel> {
  // M2 engine-wide (0.4.8): the names check reads every text as written and as a browser shows it, on every board
  if (deps.names) deps = { ...deps, names: shownToo(deps.names) }
  const accounts = deps.accounts ?? new Map<string, Promise<RawRecord[]>>(), writingReads = deps.writingReads ?? new Map<string, Promise<unknown>>(), held: string[] = []
  const first: Once = { leftOut: new Set(), drawn: new Set(), elsewhere: new Set(), again: false }
  const model = await wallOnce(repo, config, { ...deps, accounts, writingReads, say: s => held.push(s) }, first)
  if (!first.again) { for (const s of held) deps.say?.(s); sayElsewhere(first, deps); return model }
  const second: Once = { leftOut: first.leftOut, drawn: new Set(), elsewhere: new Set(), again: false }
  const again = await wallOnce(repo, config, { ...deps, accounts, writingReads }, second)
  if (second.again) throw new Error(`${config.file}: a record was drawn on one board and left out on another, after the wall was drawn again without it: a fault of the item rule, not of the file`)
  sayElsewhere(second, deps)
  return again
}

/** One drawing's record of the item rule: the records it left out and drew, by address, those a board's own check passed
 *  but another board's refused, and whether it must draw again. */
interface Once { leftOut: Set<string>; drawn: Set<string>; elsewhere: Set<string>; again: boolean }

/** A board's line counts what its own check refused; a record another board's check refused is said once, by the wall
 *  (p7D, 17 Dec 2026, from the ReFi DAO pilot): counts, never a title. */
/** What a board's own check passed, recorded for the one-answer rule: as drawn only what the board draws, as not drawn
 *  elsewhere what another board refused. A notes board draws up to its limit, in order (swarm A1 F1); a collections board
 *  draws what its subjects and limit keep, known only after it is trimmed (0.4.1, item 9, swarm C1 F4). Exported for its test. */
export function recordPasses(once: Pick<Once, 'drawn' | 'elsewhere'>, passed: readonly { at: string; elsewhere: boolean }[], by: { limit: number } | { shown: ReadonlySet<string> }): void {
  if ('shown' in by) { for (const p of passed) { if (p.elsewhere) once.elsewhere.add(p.at); else if (by.shown.has(p.at)) once.drawn.add(p.at) } return }
  let drawnHere = 0
  for (const p of passed) {
    if (drawnHere >= by.limit) break
    if (p.elsewhere) once.elsewhere.add(p.at)
    else { once.drawn.add(p.at); drawnHere++ }
  }
}

function sayElsewhere(once: Once, deps: WallDeps): void {
  const n = once.elsewhere.size
  if (n > 0) deps.say?.(`${n.toLocaleString('en-GB')} ${n === 1 ? 'record is' : 'records are'} not drawn on a board whose own check passed ${n === 1 ? 'it' : 'them'}: another board's check refused ${n === 1 ? 'it' : 'them'}, and a record has one answer on every board`)
}

async function wallOnce(repo: string, config: WallConfig, deps: WallDeps, once: Once): Promise<WallModel> {
  const accounts = deps.accounts ?? new Map<string, Promise<RawRecord[]>>()
  const disk = deps.disk
  // a page with its own look (0.5.0) is another drawing, the command's (ownLook.ts): drawn here it would have neither its sheet nor
  // what its file holds back held back
  if (config.theme === OWN_THEME) throw new PortalConfigError(`${config.file} has its own stylesheet: it is made with the command, and is not drawn here. Run portals build ${config.name}`)
  // a sample snapshot shows how a page looks, in a preview only: nothing else given loosens that (0.4.1, item I)
  if (deps.index?.sample && deps.preview !== true) throw new PortalConfigError(`${config.file}: the snapshot given (--index) is a sample: it shows how a page looks, in a preview; a public page is built from the network's own snapshot, so nothing was built`)
  // one leave-off: the index's, and the list the build was given, with or without an index
  const leaving = deps.leaveOff ? leaveOffJudge(deps.leaveOff) : undefined
  const offs: Offs = { off: a => deps.index?.off?.(a) === true || leaving?.site(a) === true, offAccount: d => deps.index?.offAccount?.(d) === true || leaving?.did(d) === true }
  // the page's words (words.ts): what is admitted is written in them, and read back in them; a reader of the index made in
  // English is made again in them where the file names a language
  const W = deps.words ?? wordsOf(config.lang), H = W.headings
  if ((deps.words !== undefined || config.lang !== undefined) && deps.index?.withWords) deps = { ...deps, index: deps.index.withWords(W) }
  let told = false, namedFrom: 'ordinary' | undefined, olderSaid = false
  const pageOwn = config.about?.startsWith('did:') ? config.about : undefined
  const ownName = { ...(pageOwn ? { own: pageOwn } : {}), nameOk: (t: string) => !statesAmount(t) && (!deps.names || deps.names()(t)), ordinary: () => { if (namedFrom) return; namedFrom = 'ordinary'; deps.say?.(W.namedOrdinary) } }
  const reading: AccountDeps = { ...ownName, words: W, fetch: deps.fetch, reader: deps.reader, ...(deps.lookup ? { lookup: deps.lookup } : {}), ...(deps.preview ? { named: { name: config.copy.title, say: s => { if (!told) deps.say?.(s); told = true } } } : {}) }
  const notesOf = (did: string) => { const had = accounts.get(did); if (had) return had; const now = readAccountNotes(did, reading); accounts.set(did, now); return now }
  const boards: BoardModel[] = [], ofShelves = new Set<BoardModel>() // the record of subjects is not counted again
  const forMembers = deps.audience === 'members', look = isLook(config.theme)
  // asked first, before anything is read: a public page of notes or records people wrote is built only against a names list
  if (!forMembers && !deps.names) { const written = writtenSourcesOf(config, { preview: deps.preview === true }); if (written.length > 0) throw new PortalConfigError(`${config.file}: a board here draws notes or records people wrote (${written.join(', ')}), and this build was given no names list to check them against: nothing is read. Build with one; an empty list is a list (the portals command: --names <file>)`) }
  // a public page that draws groups read from their pages is built with the list of who asked to be left off, as an index
  // of every group is: an empty list is a list, saying nobody has asked (A LEAVE-OFF FAULT, 17 Dec 2026)
  // the list given reaches only what the page's file holds: the index's own groups are left off only by the index that
  // applied it, so a list beside an index that did not is refused, a preview too (the finding ruled, 17 Dec 2026)
  if (deps.leaveOff !== undefined && deps.index !== undefined && deps.index.leftOff !== true) throw new PortalConfigError(`${config.file}: the index was opened without the leave-off list this build was given: open it with the list, so a group on it is left off the index's boards too; nothing was built`)
  if (deps.leaveOff !== undefined && deps.index !== undefined && deps.index.leftOffBy !== await listSha(deps.leaveOff)) throw new PortalConfigError(`${config.file}: the index was opened with another leave-off list than this build was given: open it with this build's list, so the index's boards and the page's own leave the same groups off; nothing was built`)
  if (!forMembers && deps.preview !== true && drawsWrittenReads(config) && deps.leaveOff === undefined && deps.index?.leftOff !== true) throw new PortalConfigError(`${config.file} draws groups read from their pages: a public build of it needs the list of who asked to be left off (--leave-off); an empty list says nobody has, so nothing was built`)
  // in a preview, what needs an index it was not given is left out and said, never refused (Catalunya 13); a public build refuses
  // asked for by the command and the memory build only (leaveUnindexed); the Hub keeps its refusal
  const unindexed = deps.preview === true && !deps.index && deps.leaveUnindexed === true, noCounts = config.opening === 'reads' && !deps.index?.counts && unindexed
  // the build's caller names the file before each line it says (siteCore): a line never names it itself (0.4.1, item 8)
  if (noCounts) deps.say?.(`opening: reads counts what the network's snapshot holds, which this preview was not given (--index): the page opens without it (${INDEX_MADE}; ${SAMPLE_SAID})`)
  if (config.opening === 'reads' && !deps.index?.counts && !noCounts) throw new PortalConfigError(deps.noIndex ?? `${config.file}: opening: reads counts what the network's snapshot holds; build with --index <the snapshot folder> (${INDEX_MADE}; ${SAMPLE_SAID})`)
  let may: NameCheck | undefined
  // the check is asked for only when a board draws notes, as it always was: a page with none needs no people file
  const nameCheck = (): NameCheck => { if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws notes needs a name check, and this build was given none: no note is drawn`); return deps.names() }
  // an account's reading lists or datasets (line e, phase B): the name check is asked for before anything is read, and what
  // it refuses is left out before the limit is counted, and counted for whoever builds. The amount rule is the notes' own:
  // on the group's own account a title that states one is drawn
  const readsOf = async (reads: AccountReads, did: string, limit: number, place: string): Promise<{ items: Admitted<WallItem>[]; partial?: string }> => {
    if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws ${reads === 'datasets' ? 'datasets' : 'reading lists'} needs a name check, and this build was given none: nothing of it is drawn`)
    const ok = may ??= deps.names()
    const kept = <T,>(all: [T, Admitted<WallItem>][], what: string, why: (its: string) => string) => {
      const out = all.filter(([, i]) => ok(i.title) && (i.meta === undefined || ok(i.meta))), n = all.length - out.length
      if (n > 0) deps.say?.(`${place}: ${n} of the account's ${all.length.toLocaleString('en-GB')} ${what}s ${n === 1 ? 'is' : 'are'} not drawn: the name check refused ${why(n === 1 ? 'its' : 'their')}`)
      return out.slice(0, limit)
    }
    const pair = <T,>(raw: T, why: Parameters<typeof admit>[0]): [T, Admitted<WallItem>][] => { const i = admit(why, raw, W); return i ? [[raw, i]] : [] }
    if (reads === 'reading-lists') {
      const links = (await readAccountReadingLists(did, reading)).flatMap(l => l.links.map(link => ({ list: l.name, link })))
        .sort((a, b) => Date.parse(b.link.added) - Date.parse(a.link.added) || a.link.uri.localeCompare(b.link.uri))
      return { items: kept(links.flatMap(x => pair(x, 'a reading list on the account')), 'link', its => `${its} title or ${its} list's name`).map(([, i]) => i) }
    }
    const { datasets, stopped } = await readAccountDatasets(did, reading)
    // a tag the check refuses is left off its dataset, which stays
    const shown = kept(datasets.map(d => ({ dataset: { ...d, ...(d.tags ? { tags: d.tags.filter(t => ok(t)) } : {}) } })).flatMap(x => pair(x, 'a dataset on the account')), 'dataset', its => `${its} address`)
    const items: Admitted<WallItem>[] = []
    for (const [raw, i] of shown) {
      const at = raw.dataset.preview && deps.picture ? await deps.picture(raw.dataset.preview) : undefined
      items.push(at ? admit('a dataset on the account', { ...raw, preview: at }, W)! : i)
    }
    return { items, ...(stopped ? { partial: W.newestOfRead(READS_MAX) } : {}) }
  }
  // a writing board (0.4.7): the name check is asked for before anything is read; what it refuses (in the title, the
  // description, a tag drawn, the publication's name or the site's host, the writer's handle, the address) and the amount
  // rule (title and description) leave a post out before the limit is counted, and each reason is counted for whoever builds
  const writingReads = deps.writingReads ?? new Map<string, Promise<unknown>>()
  // the bytes of the page's photos so far, every photos board's (0.4.9): past 24 MB the rest are left out, counted
  const photoBytes = { used: 0, stopped: false }
  const writingOf = async (spec: WritingSpec, place: string): Promise<{ items: Admitted<WallItem>[]; partial?: string }> => {
    if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws posts people wrote needs a name check, and this build was given none: nothing of it is drawn`)
    const ok = may ??= deps.names()
    const now = deps.today ? Date.parse(`${deps.today}T23:59:59.999Z`) : Date.now()
    const got = await readWriting(spec, { reader: deps.reader, guard: { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}) }, cache: writingReads, now, say: x => deps.say?.(`${place}: ${x}`) }, (post, raw) => {
      const shown = { title: post.title, description: post.description, tags: post.tags, from: post.from, handle: post.handle, writer: post.handle ? `@${post.handle}` : undefined, href: post.href }
      const why = recordProblem({ title: post.title, summary: post.description }, { finder: t => !ok(t), shown })
      // a description is longer than a title: read in overlapping windows (show rule 0.5.0, p7D's (9))
      if (why === KEPT_AMOUNT || statesAmountInText(post.description)) return 'amount'
      // M2: and as the record writes them, before drawing
      if ([raw.title, raw.description].some(t => statesAmountInText(t?.trim() ? t : undefined))) return 'amount'
      if (why !== null || [raw.title, raw.description, raw.name].some(t => t !== undefined && t.trim() !== '' && !ok(t))) return 'named'
      return null
    })
    for (const line of leftOutSaid(got.left)) deps.say?.(`${place}: ${line}`)
    const items = got.posts.map(p => admit('a post people wrote', { uri: p.uri, post: p }, W)).filter((x): x is Admitted<WallItem> => x !== null)
    return { items, ...(got.stopped ? { partial: W.postsNewestOfRead(READS_MAX) } : {}) }
  }
  // a news board (0.4.8): the name check is asked for before anything is read; what it refuses (in the text as drawn, an alt,
  // an outside link's title, a tag, an address drawn) and the amount rule (on the text as written) leave a post out before
  // the limit is counted, and each reason is counted for whoever builds. Its pictures come through the build's own picture
  // reader, the one a dataset's preview comes through, and are written where those are
  const newsOf = async (spec: NewsSpec, place: string): Promise<{ items: Admitted<WallItem>[]; partial?: string }> => {
    if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws a group's posts needs a name check, and this build was given none: nothing of it is drawn`)
    const ok = may ??= deps.names()
    const now = deps.today ? Date.parse(`${deps.today}T23:59:59.999Z`) : Date.now()
    const got = await readNews(spec, { reader: deps.reader, guard: { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}) }, cache: writingReads, now, say: x => deps.say?.(`${place}: ${x}`), ...(deps.picture ? { picture: deps.picture } : {}) }, (shown, text) => {
      // M2: the text as drawn (shown) and as written (text), each by both checks
      if (recordProblem({}, { finder: t => !ok(t), shown }) !== null || (text.trim() !== '' && !ok(text))) return 'named'
      // a post's text, up to 300 graphemes, may be longer than a title in units: read in overlapping windows (p7D's (9))
      // and its alts, its outside link's title and its tags (p7D, THREE LEADS ON 0.4.8)
      return [shown.text, text, ...(shown.alts ?? []), shown.linkTitle, ...(shown.tags ?? [])].some(t => statesAmountInText(t?.trim() ? t : undefined)) ? 'amount' : null
    })
    for (const line of newsLeftOutSaid(got.left, got.images)) deps.say?.(`${place}: ${line}`)
    const items = got.posts.map(p => admit('a short post', { uri: p.uri, post: p }, W)).filter((x): x is Admitted<WallItem> => x !== null)
    return { items, ...(got.stopped ? { partial: W.postsNewestOfRead(READS_MAX) } : {}) }
  }
  // a photos board (0.4.9): the name check is asked for before anything is read; what it refuses (a gallery's whole title or
  // description, a photo's whole alt) and the amount rule (the gallery's title, its description in windows, each photo's
  // alt) leave a gallery or a photo out, each reason counted for whoever builds; both read the words as drawn and as
  // written (M2). Its photos come through the build's own picture reader, the one a
  // dataset's preview comes through; the page's photos, every photos board's together, stop at 24 MB (`photoBytes`)
  const photosOf = async (spec: PhotosSpec, place: string): Promise<{ items: Admitted<WallItem>[]; partial?: string }> => {
    if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws a group's galleries needs a name check, and this build was given none: nothing of it is drawn`)
    const ok = may ??= deps.names()
    const now = deps.today ? Date.parse(`${deps.today}T23:59:59.999Z`) : Date.now()
    const got = await readPhotos(spec, { reader: deps.reader, guard: { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}) }, cache: writingReads, now, say: x => deps.say?.(`${place}: ${x}`), ...(deps.picture ? { picture: deps.picture } : {}), pictureBytes: photoBytes }, (shown, raw) => {
      // M2: the words as drawn (shown) and as the record writes them (raw), each by both checks
      if (recordProblem({}, { finder: t => !ok(t), shown }) !== null || [raw.title, raw.description, ...raw.alts].some(t => t !== undefined && t.trim() !== '' && !ok(t))) return 'named'
      // the amount rule (shown.ts's, which reads the browser's form too): a title as a title; a description and each alt,
      // longer than a title may be, in overlapping windows (show rule 0.5.0, p7D's (9)); alts too (THREE LEADS ON 0.4.8)
      const some = (t: string | undefined) => (t?.trim() ? t : undefined)
      if ([shown.title, raw.title].some(t => statesAmount(some(t)))) return 'amount'
      return [shown.description, raw.description, ...shown.alts, ...raw.alts].some(t => statesAmountInText(some(t))) ? 'amount' : null
    })
    for (const line of photosLeftOutSaid(got.left, got.photos)) deps.say?.(`${place}: ${line}`)
    const items = got.galleries.map(g => admit('a gallery', { uri: g.uri, gallery: g }, W)).filter((x): x is Admitted<WallItem> => x !== null)
    // N6: a minute that ended in the middle of a listing is said as the time running out, never as holding more
    return { items, ...(got.ranOut ? { partial: W.timeRanOutMidList } : got.stopped ? { partial: W.galleryItemsOfRead(READS_MAX) } : {}) }
  }
  // a books board (0.4.9): the portal's own account, the one its about names (the file's check made it a DID). The name check
  // is asked for before anything is read; what it refuses (the whole title, each author, the authors' line) and the amount
  // rule (the title as a title, the authors in windows) leave a book out, each reason counted for whoever builds; both read
  // the words as drawn and as written (M2). Its covers come through the build's own picture reader, cleaned, and share the
  // page's 24 MB with the photos boards (`photoBytes`)
  const booksOf = async (spec: BooksSpec, place: string): Promise<{ items: Admitted<WallItem>[]; partial?: string }> => {
    if (!deps.names) throw new PortalConfigError(`${config.file}: a board that draws a group's books needs a name check, and this build was given none: nothing of it is drawn`)
    const did = config.about
    if (!did?.startsWith('did:')) throw new PortalConfigError(`${config.file}: a books board reads only the portal's own account: the file's about must be that account's DID`)
    const ok = may ??= deps.names()
    // a createdAt past the build's own day is undated (0.4.9), as every board that reads a date tells the future
    const now = deps.today ? Date.parse(`${deps.today}T23:59:59.999Z`) : Date.now()
    const got = await readBooks(did, spec, { reader: deps.reader, guard: { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}) }, cache: writingReads, now: () => now, say: x => deps.say?.(`${place}: ${x}`), ...(deps.picture ? { picture: deps.picture } : {}), pictureBytes: photoBytes }, (shown, raw) => {
      // M2: the words as drawn (shown) and as the record writes them (raw), each by both checks
      if (recordProblem({}, { finder: t => !ok(t), shown }) !== null || [raw.title, raw.authors, ...(raw.authors ?? '').split('\t')].some(t => t !== undefined && t.trim() !== '' && !ok(t))) return 'named'
      // the amount rule (shown.ts's, which reads the browser's form too): a title as a title; the authors, longer than a
      // title may be, in overlapping windows (show rule 0.5.0)
      const some = (t: string | undefined) => (t?.trim() ? t : undefined)
      if ([shown.title, raw.title].some(t => statesAmount(some(t)))) return 'amount'
      return [shown.byline, raw.authors, ...shown.authors].some(t => statesAmountInText(some(t))) ? 'amount' : null
    })
    for (const line of booksLeftOutSaid(got.left, got.covers)) deps.say?.(`${place}: ${line}`)
    const items = got.books.map(b => admit('a book', { uri: b.uri, book: b }, W)).filter((x): x is Admitted<WallItem> => x !== null)
    // N6: a minute that ended in the middle of a listing is said as the time running out, never as holding more
    return { items, ...(got.ranOut ? { partial: W.timeRanOutMidList } : got.stopped ? { partial: W.booksNewestOfRead(READS_MAX) } : {}) }
  }
  // an account the file says is a test is called one wherever it is named, before anything of it is read
  if (config.testAccounts && deps.index?.withTests) {
    const { reader, missing } = deps.index.withTests(config.testAccounts)
    deps = { ...deps, index: reader }
    if (missing > 0) deps.say?.(`test_accounts names ${missing} account${missing === 1 ? '' : 's'} the reading does not hold`)
  }
  // a caveat is the page's own words about a note: like a title, it names nobody who has not said yes, and no amount
  // its refusal says the note's place in the file and which line of the list it met, never the words (0.4.1, swarm A3 2)
  ;(config.shelves ?? []).forEach((x, i) => x.notes.forEach((n, j) => {
    if (!n.caveat) return
    const at = `${config.file}: shelves ${i + 1}, note ${j + 1}: a note's caveat`
    if (!(may ??= nameCheck())(n.caveat)) throw new PortalConfigError(`${at} names somebody on the names list${may.where?.(n.caveat) ?? ''}: it is not shown`)
    if (statesAmount(n.caveat)) throw new PortalConfigError(`${at} states an amount: it is not shown`)
  }))
  const leftUnindexed: string[] = []
  // a calendar and a repository are read through the account reader's guard, as an account is (0.4.1, item 1)
  const guard = { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}) }
  // a written item's picture: carried into a build that writes files, or left out where none is (the caption stays)
  // an item a group asked to be left off goes first, its picture never read nor carried (swarm B4); each kept item keeps
  // its place in the file for what a refusal names
  const pictured = (list: ListItem[], at: string) => Promise.all(list.map((i, j) => [i, j] as const)
    .filter(([i]) => !(i.read && i.href && offs.off(i.href)))
    .map(async ([i, j]) => i.image === undefined ? i
      : deps.ownPicture ? await carried(i, i.image, `${at}[${j}].image`) : (({ image: _left, ...rest }) => rest)(i)))
  // P2 (0.4.8): the group's own picture, cleaned; one the cleaner cannot take apart is not carried and is said by the
  // file's name, since it is the group's own (the line goes to whoever builds, never the page)
  const carried = async (i: ListItem, rel: string, at: string): Promise<ListItem> => {
    const path = await deps.ownPicture!(rel, at)
    if (path !== undefined) return { ...i, image: path }
    deps.say?.(`${at}: the picture ${rel} is not carried: it cannot be cleaned of what it says about where, when and how it was made (a png, jpeg, webp or gif can, written as its kind is)`)
    const { image: _left, ...rest } = i
    return rest
  }
  for (const [bi, b] of config.boards.entries()) {
    // a line of the name check says the board by its place in the file, never its heading: a heading is free text and can
    // hold the listed words (D2's echoes, ruled 17 Dec 2026)
    const place = `board ${bi + 1}`
    // a board drawn only in a preview (item J): a public build leaves it out before its source is read, and says so
    if (b.preview && !deps.preview) { deps.say?.(`${place} is drawn only in a preview: a public build leaves it out`); continue }
    // a members' board on a public page: dropped before its source is read, or, where its file says so, a lock and a sentence
    if (b.layer === 'member' && !forMembers) {
      if (b.locked) boards.push({ kind: b.kind, heading: b.heading ?? H[b.kind], variant: b.variant ?? variantsOf(b.kind, config.theme)[0]!, ...(b.lead ? { lead: b.lead } : {}), items: [], locked: b.locked })
      continue
    }
    // a space is read only in a signed-in member's own session, never by a build, the members' one too (8 Dec 2026): its board is
    // the lock, or nothing, and nothing of the space (not its address) is in what the build makes
    if ('space' in b.source) {
      const heading = b.heading ?? H[b.kind]
      deps.say?.(`${place} reads a space: it is read only in a member's own session, never in a build${b.locked ? ', so the page shows its lock' : ', and it has no locked sentence, so it is left out'}`)
      if (b.locked) boards.push({ kind: b.kind, heading, variant: b.variant ?? variantsOf(b.kind, config.theme)[0]!, ...(b.lead ? { lead: b.lead } : {}), items: [], locked: b.locked })
      continue
    }
    const base = { kind: b.kind, heading: b.heading ?? H[b.kind], variant: b.variant ?? variantsOf(b.kind, config.theme)[0]!, ...(look ? { from: fromOf(W, b.source, deps.index), ...(b.way ? { way: b.way } : {}) } : {}), ...(b.lead ? { lead: b.lead } : {}) }
    const s = b.source
    let board: BoardModel
    // the page's own account is the one the file's about names as a did: (round 2h, 18 Dec 2026). Its records are drawn as
    // written on needs, asks, networks and members boards; on notes, latest and collections boards a note whose title
    // states an amount is left out whoever wrote it, unless the board's member is the page's own account (29 Nov 2026),
    // kept out before the board's limit is counted so that it takes no other note's place. The own library and the
    // account board are the page's own.
    const own = config.about?.startsWith('did:') ? config.about : undefined
    const ours = ('library' in s && 'own' in s.library) || 'account' in s || ('index' in s && own !== undefined && s.index.member === own)
    // `own_amounts: preview` (0.4.2 item 3): in a public build the page's own notes are held to the amount rule too, counted the same
    const ownCut = config.ownAmounts === 'preview' && !forMembers && deps.preview !== true
    // the table holds every note of the library or the account: held to the same rule, already counted with the board's
    const ownKept = (xs: Admitted<WallItem>[]) => (ownCut && ours ? xs.filter(i => !isNoteItem(i) || !statesAmount(noteTitle(i))) : xs)
    let paid = 0
    const noAmounts = (items: Admitted<WallItem>[], limit = Infinity) => { if (ours && !ownCut) return items; const kept = items.filter(i => !isNoteItem(i) || !statesAmount(noteTitle(i))); paid += items.length - kept.length; return kept.slice(0, limit) }
    // a folder with no project record: the standing board has nothing to show, and is left out, said (0.1.1)
    // a board that reads the folder's own files, in a build that reads no folder (a browser's): left out, said (0.2.0)
    const folder = 'development' in s || 'portals' in s || ('members' in s && !deps.members) || ('library' in s && 'own' in s.library)
    if (folder && !disk) { deps.say?.(`${place} reads an org-os folder's own files, which this build reads none of, and is left out of the page`); continue }
    if ('development' in s && !disk!.hasDevelopment(repo)) { deps.say?.(`${place} reads data/development.yaml, which this folder does not hold, and is left out of the page`); continue }
    if ('development' in s) board = { ...base, items: [], standing: disk!.readDevelopment(repo, s.development), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('list' in s) board = { ...base, items: readList({ list: (await pictured(s.list, `${config.file}: boards[${config.boards.indexOf(b)}].source.list`)).map(i => b.begin && i.href?.startsWith('https://') ? { ...i, begin: beginAt(b.begin, i.href) } : i) }, W), ...(b.alongside ? { alongside: readList({ list: b.alongside.filter(i => !(i.read && i.href && offs.off(i.href))) }, W) } : {}), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('repository' in s) board = { ...base, items: await readRepository(s.repository, deps.reader, guard, W, deps.say) }
    else if ('shelves' in s) board = { ...base, ...(b.kind === 'collections' && b.variant === undefined && !look && variantsOf(b.kind, config.theme).includes('rows') ? { variant: 'rows' } : {}), items: noAmounts(readShelves(W, config.shelves!, b.kind as 'collections' | 'record', offs)) }
    else if ('portals' in s) board = { ...base, items: disk!.readPortals(repo, s.portals, config.name) }
    else if ('index' in s) {
      if (!deps.index) { if (unindexed) { leftUnindexed.push(place); continue } throw new PortalConfigError(deps.noIndex ?? `${config.file}: a ${b.kind} board reads the index; build with --index <the network's index folder> (${INDEX_MADE}; ${SAMPLE_SAID})`) }
      // the amount rule keys on whose record it is (p7D, 18 Dec 2026): what a board draws of another group's own words is left
      // out where it states an amount, read unbounded and cut after where the board has a limit, and counted by its place
      const cut = b.kind === 'needs' || b.kind === 'asks' || b.kind === 'networks'
      const another = (i: Admitted<WallItem>) => { const w = ownWordsOf(i); return w !== undefined && w.by !== own && w.words.some(x => statesAmount(x)) }
      const theirs = (items: Admitted<WallItem>[]) => { const kept = items.filter(i => !another(i)), n = items.length - kept.length; if (n > 0) deps.say?.(own ? `${place}: ${some(n, 'record')} another group wrote ${n === 1 ? 'is' : 'are'} not drawn: ${n === 1 ? 'its' : 'their'} words state an amount of money` : `${place}: ${some(n, 'record')} read from the index ${n === 1 ? 'is' : 'are'} not drawn: ${n === 1 ? 'its' : 'their'} words state an amount of money, and this file's about names no account (a did:), so none is read as the page's own`); return cut ? kept.slice(0, s.index.limit) : kept }
      board = { ...base, items: (ours && !ownCut) || (b.kind !== 'latest' && b.kind !== 'notes' && b.kind !== 'collections') ? theirs(deps.index(b.kind, cut ? { ...s.index, limit: Infinity } : s.index)) : noAmounts(deps.index(b.kind, { ...s.index, limit: Infinity }), b.kind === 'collections' ? Infinity : s.index.limit) }
      // in the form, the ties: only the groups a tie touches, and no board where there is none
      if (b.kind === 'map' && look) { const tied = new Set(board.items.filter(i => i.caption === 'edge').flatMap(i => [i.title, i.text])); board.items = board.items.filter(i => i.caption === 'edge' || tied.has(i.title)) }
      // a snapshot made before the index wrote the link states draws no tie: the map and the networks board say so (0.4.2, (A))
      if ((b.kind === 'map' || b.kind === 'networks') && deps.index.noLinkStates) deps.say?.(`${place}: the snapshot holds no link states (links/state.json), so it draws no tie; a snapshot made again writes them (${INDEX_MADE})`)
      // the older word, still heard (0.4.3, p7D 19 Dec 2026): said once, by count and never by name, with the word to write
      const older = deps.index.olderWord
      if (older && !olderSaid) { olderSaid = true; deps.say?.(`the index says connect: false for ${older} ${older === 1 ? 'entry' : 'entries'}, an older word no index writes now: each is left off as one saying connecting: "nobody", which is the word to write`) }
      // a first reading knows nothing of the order things were published in: the board says so (spec §3.7)
      const r = deps.index.reading
      if (b.kind === 'latest' && r?.firstReading) board.lead = [W.firstReading(W.readTime(r.readAt)), b.lead].filter(Boolean).join(' ')
    }
    else if ('members' in s) board = { ...base, items: (deps.members ?? (n => disk!.readMembers(repo, n)))(s.members) }
    else if ('library' in s && 'own' in s.library) {
      const labels = s.library.labels, whole = s.library.subjects !== undefined ? Infinity : s.library.limit
      // read whole and cut to the limit after where its own amount titles are left out, so that none takes another note's place
      const read = disk!.readOwnLibrary(repo, ownCut ? Infinity : whole, W, { preview: deps.preview === true, subjects: s.library.subjects !== undefined, ...(labels ? { labels } : {}) })
      const items = ownCut ? noAmounts(read, whole) : read
      const out = keepSubjects(items, () => (may ??= nameCheck()), disk)
      if (out.names > 0) deps.say?.(`${place}: ${out.names} subject${out.names === 1 ? ' is' : 's are'} not drawn: the name check refused ${out.names === 1 ? 'its name' : 'their names'}`)
      if (out.empty > 0) deps.say?.(`${place}: ${out.empty} note${out.empty === 1 ? ' carries' : 's carry'} a subject of nothing but separators, which is no subject`)
      // a label no note carries is said, never refused (p7D, 16 Dec 2026): the file may be written before its notes
      // by its number under labels, never its slug or label: the line can be reached because the names check left a subject
      // out, and either can hold the listed words (p7D, 17 Dec 2026)
      for (const [n, [, label]] of Object.entries(labels ?? {}).entries()) if (!items.some(i => i.subjects?.includes(label))) deps.say?.(`${place}: label ${n + 1} under labels: no note carries that subject`)
      board = { ...base, items }
    }
    else if ('certified' in s || 'library' in s) {
      const r = deps.index
      if (!r) { if (unindexed) { leftUnindexed.push(place); continue } throw new PortalConfigError(deps.noIndex ?? `${config.file}: a ${b.kind} board reads the network's snapshot; build with --index <the snapshot folder> (${INDEX_MADE}; ${SAMPLE_SAID})`) }
      board = { ...base, items: 'certified' in s ? r.certified?.(s.certified.show, s.certified.limit) ?? [] : noAmounts(r.library?.((s.library as { name: string }).name, Infinity) ?? [], s.library.limit) }
    }
    else if ('funding' in s) {
      if (!deps.funding) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads co-fund's records; build with --funding <dataset.json>`)
      board = { ...base, items: deps.funding(s.funding, W) }
    }
    else if ('writing' in s) board = { ...base, ...(await writingOf(s.writing, place)) }
    else if ('news' in s) board = { ...base, ...(await newsOf(s.news, place)) }
    else if ('photos' in s) board = { ...base, ...(await photosOf(s.photos, place)) }
    else if ('books' in s) board = { ...base, ...(await booksOf(s.books, place)) }
    else if ('account' in s && s.account.reads && s.account.reads !== 'needs') board = { ...base, ...(await readsOf(s.account.reads, s.account.did, s.account.limit, place)) }
    else if ('account' in s) {
      // `reads: needs` is a word; the type it names is the engine's to know (0.3.1, item C)
      const { did, limit } = s.account, collection = s.account.reads === 'needs' ? `${NETWORK}.need` : s.account.collection
      // with own_amounts a board naming a note collection is read whole, its own amount titles left out and counted, and cut to
      // its limit after, as the board that reads every note collection is (0.4.2, the cold read's F1); without, as before
      const whole = ownCut && collection !== undefined && isNote(collection)
      board = { ...base, items: collection !== undefined ? (whole ? noAmounts(await readAccount({ did, collection, limit, whole: true, more: () => deps.say?.(`${place}: the account holds more than ${READS_MAX.toLocaleString('en-GB')} records of ${collection}, the most a board reads whole to leave its own amount titles out: it is drawn from the first ${READS_MAX.toLocaleString('en-GB')}`) }, reading), limit) : await readAccount({ did, collection, limit }, reading))
        : noAmounts((await notesOf(did)).map(r => admit(b.kind === 'collections' ? 'a note of a collection' : 'on the account', r, W)).filter((x): x is Admitted<WallItem> => x !== null)) }
    }
    else { const c = typeof s.calendar === 'string' ? { url: s.calendar, limit: 10 } : s.calendar; board = { ...base, items: await readCalendar(c.url, deps.reader, guard, deps.today ? new Date(`${deps.today}T00:00:00Z`) : new Date(), c.limit) } }
    if ('certified' in s && s.certified.notes) board.items = [...board.items, ...noAmounts(deps.index!('latest', { limit: Infinity }), s.certified.notes)].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    // the item rule (0.4.0, GATE.md 3a): asked once of every item a board reads of words people wrote, notes or not, of every
    // string it carries; what it leaves out is counted, never named. One record, one answer: a record left out on one board
    // is left out on every board, and if an earlier board drew it the wall is drawn again without it (buildWall)
    // a note always asks for the check; another item of a written source is checked where the build has a list it can read
    // (the Hub reads its people file only when asked: an instance with none draws its other items as before 0.4.0)
    // side by side (0.4.0, GATE.md 3c): an item the in-memory build found beside another, the two making a listed name, is
    // left out here before anything else; the build counts it on its own, so it is not said with the item rule's
    if (deps.apart !== undefined && deps.apart.size > 0) {
      const writtenHere = (Object.keys(s) as string[]).some(k => (WRITTEN_SOURCES as readonly string[]).includes(k))
      board = { ...board, items: board.items.filter(i => {
        if (!((writtenHere || isNoteItem(i)) && deps.apart!.has(apartKey(i)))) return true
        deps.apartLeft?.add(recordAddressOf(i) ?? noteLinks(i)[0] ?? cardOf(i)?.href ?? i.href ?? JSON.stringify(stringsOf(i)))
        return false
      }) }
    }
    const hasNotes = board.items.some(i => isNoteItem(i))
    // a collections board's passes, recorded once its subjects and limit have trimmed it (item 9, swarm C1 F4)
    let collectionsPassed: { at: string; elsewhere: boolean }[] | undefined
    if (!hasNotes && may === undefined && deps.names !== undefined && board.items.length > 0 && (Object.keys(s) as string[]).some(k => (WRITTEN_SOURCES as readonly string[]).includes(k))) { try { may = nameCheck() } catch { /* no list to read: as before */ } }
    const written = (Object.keys(s) as string[]).some(k => (WRITTEN_SOURCES as readonly string[]).includes(k)) && may !== undefined
    if (hasNotes || (written && board.items.length > 0)) {
      may ??= nameCheck()
      const asked = board.items.filter(i => written || isNoteItem(i))
      let out = 0
      // what this board's own check passed, in order, and whether another board's refused it: recorded as drawn, or as
      // not drawn elsewhere, only up to what the board draws (its limit), never what the limit drops (swarm A1 F1)
      const passed: { at: string; elsewhere: boolean }[] = []
      const kept = board.items.filter(i => {
        if (!written && !isNoteItem(i)) return true
        const at = addressOfItem(i)
        // this board's own answer first: only what its own check refuses is this board's to count
        if (!itemMayShow(may!, i)) { out++; if (at !== undefined) { if (once.drawn.has(at)) once.again = true; once.leftOut.add(at) } return false }
        if (at !== undefined && once.leftOut.has(at)) { passed.push({ at, elsewhere: true }); return false }
        if (at !== undefined) passed.push({ at, elsewhere: false })
        return true
      })
      const draws = 'account' in s && s.account.collection === undefined && b.kind === 'notes' ? s.account.limit : Infinity
      if (b.kind === 'collections') collectionsPassed = passed
      else recordPasses(once, passed, { limit: draws })
      const notes = asked.every(i => isNoteItem(i))
      if (out > 0) deps.say?.(notes
        ? `${place}: ${out} of its ${asked.length.toLocaleString('en-GB')} notes ${out === 1 ? 'is' : 'are'} not drawn: the name check refused a title, the words or names beside it, or an address`
        : `${place}: ${out} of its ${asked.length.toLocaleString('en-GB')} items ${out === 1 ? 'is not drawn: the name check refused its' : 'are not drawn: the name check refused their'} words or an address`)
      board = { ...board, items: kept }
    }
    // the account's notes, once those a page may not show are out: a limit counts only what it draws
    const every = board.items
    if ('account' in s && s.account.collection === undefined && b.kind === 'notes') board.items = every.slice(0, s.account.limit)
    // a network's collections, or an account's own: the subjects with most notes of those this page may draw, and the newest of each
    const by = 'index' in s ? s.index : 'account' in s ? s.account : 'library' in s && 'own' in s.library && s.library.subjects !== undefined ? s.library : undefined
    let firsts: Map<string, BoardModel['items']> | undefined
    if (b.kind === 'collections' && by) { const c = collectionsOf(W, board.items, by.subjects ?? 1, by.limit); firsts = c.firsts; board = { ...board, variant: b.variant ?? (!look && variantsOf(b.kind, config.theme).includes('rows') ? 'rows' : board.variant), items: c.items, ...(look ? { shelves: c.shelves } : {}) } }
    if (b.kind === 'collections' && 'shelves' in s) board = { ...board, shelves: shelvesOf(W, config.shelves!, board.items) }
    const tiles = board.items
    // a library's own subjects, in a look: each a tile that opens its own page (item J); the switch offers them and the table
    if (look && b.kind === 'collections' && 'library' in s && 'own' in s.library && s.library.subjects !== undefined && board.shelves) {
      // each tile lists its OWN first notes, at most the limit: a note first in another subject is not one of this one's (Catalunya 20)
      const at = board.items
      board = { ...board, subjectTiles: true, variants: ['tiles', 'table'], variant: b.variant === 'table' ? 'table' : 'tiles', shelves: board.shelves.map(sh => ({ ...sh, first: (firsts?.get(sh.name) ?? []).map(it => at.indexOf(it)).filter(k => k >= 0) })) }
    }
    if (look) {
      const cards = cardsOf(W, board.items, deps.index, offs); if (cards.some(c => c !== null)) board = { ...board, cards }
      // a row keeps the short mark, a tile none (p7D, 12 Dec 2026; both tables, 15 Dec 2026)
      if (board.items.some(it => caveatRowOf(it))) board = { ...board, says: board.items.map((it, i) => withRow(cards[i]?.review ?? undefined, caveatRowOf(it))) }
    }
    // the table (§12, 4): on a group's own library, or its own account, all its notes, under the same rule for names; anywhere else
    // what the board draws
    let here = board.items
    if (look && b.kind === 'collections') {
      const own = 'library' in s && 'own' in s.library, drawn = new Map(board.items.map((it, i) => [it, i])), listed = ownKept(own ? keptOwn(disk!.readOwnLibrary(repo, Infinity, W, { preview: deps.preview === true, subjects: 'subjects' in s.library && s.library.subjects !== undefined, ...('labels' in s.library && s.library.labels ? { labels: s.library.labels } : {}) }), () => (may ??= nameCheck()), disk, deps).filter(i => !isNoteItem(i) || noteMayShow(may ??= nameCheck(), i)) : 'account' in s ? every : board.items), theirs = cardsOf(W, listed, deps.index, offs)
      here = listed
      board = { ...board, find: own
        ? listed.map(i => ownRowOf(i, disk))
        : listed.map((it, n) => { const c = theirs[n], i = drawn.get(it); const title = c?.title ?? it.title ?? it.text ?? '', href = c ? c.href : it.href, subject = c?.subject ?? it.shelf, library = c?.library ?? it.library
            const date = c?.read ?? it.date, dated = c?.read ? 'read' : it.dated, says = withRow(c ? c.review : it.meta, caveatRowOf(it))
            return { title, ...(href ? { href } : {}), ...(subject ? { subject } : {}), ...(c?.kind ? { kind: c.kind } : {}), ...(library ? { library } : {}), ...(date ? { date, ...(dated ? { dated } : {}) } : {}), ...(says ? { says } : {}), ...(c && i !== undefined ? { card: i } : {}) } }) }
    }
    if (collectionsPassed) recordPasses(once, collectionsPassed, { shown: shownOn(tiles, here) })
    // said once for the board, of every note its table holds, else of those it draws (p7D, 12 Dec 2026, R-d)
    const caveats = W.unwrittenOn(here.filter(i => caveatUnwritten(i)).length, here.filter(i => isNoteItem(i)).length)
    if (caveats) board = { ...board, caveats }
    // what whoever builds a page from an account should know of its notes: counts, never a title
    if ('account' in s && s.account.collection === undefined && !s.account.reads) {
      const bare = here.filter(i => !cardOf(i)?.href && !i.href).length, sums = here.filter(i => statesAmount(noteTitle(i))).length
      if (bare > 0) deps.say?.(`${place}: ${some(bare, 'note')} of ${here.length.toLocaleString('en-GB')} ${bare === 1 ? 'has' : 'have'} no link, because ${bare === 1 ? 'its record names' : 'their records name'} no page`)
      if (sums > 0) deps.say?.(`${place}: ${some(sums, 'note')} whose title states an amount of money ${sums === 1 ? 'is' : 'are'} drawn, as on any group's own page`)
    }
    if (board.items.length > 0 || board.standing || board.today?.length || board.next?.length) { boards.push(board); if ('shelves' in s) ofShelves.add(board) }
    // a board that waits stays, saying what its file says and nothing it read (Luiz, 4 Dec 2026: the boards should be there)
    else if (b.waits) { const { from: _f, cards: _c, find: _d, ...kept } = board; boards.push({ ...kept, items: [], waits: b.waits }) }
    else deps.empty?.(place)
    if (paid > 0) deps.amounts?.(place, paid)
  }
  if (leftUnindexed.length > 0) { const n = leftUnindexed.length; deps.say?.(`${n} board${n === 1 ? ' reads' : 's read'} the network's index, which this preview was not given (--index), and ${n === 1 ? 'is' : 'are'} left out: ${leftUnindexed.join(', ')}; a public build refuses ${n === 1 ? 'it' : 'them'} without it (${INDEX_MADE}; ${SAMPLE_SAID})`) }
  const opening = config.opening === 'reads' && !noCounts ? readCounts(W, deps.index!, i => !isNoteItem(i) || (!statesAmount(noteTitle(i)) && noteMayShow(may ??= nameCheck(), i))) : config.opening === 'boards' ? boards.filter(b => !b.waits && !b.locked && (!ofShelves.has(b) || b.kind === 'collections')).slice(0, 4).map(b => countOf(W, b)) : undefined
  // `workings: false` (0.4.5, item a): no board's switch, no line of where it reads from, and no foot
  const bare = config.workings === false
  return { name: config.name, theme: config.theme, ...(config.lang !== undefined ? { lang: config.lang } : {}), ...(deps.preview === true ? { preview: true as const } : {}), ...(namedFrom ? { namedFrom } : {}), copy: config.copy, boards: bare ? boards.map(withoutWorkings) : boards, ...(opening?.length ? { opening } : {}), ...(look && !bare ? { foot: footOf(W, config, boards, deps) } : {}), ...(config.leaveOff ? { leaveOff: config.leaveOff, ...(config.leaveOffWords ? { leaveOffWords: config.leaveOffWords } : {}) } : {}), ...(forMembers ? { audience: 'members' as const } : {}) }
}
