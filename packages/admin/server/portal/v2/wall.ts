/** A wall's model from its file (spec 2026-11-27 §3): each board read from its own source through the membrane, in the
 *  file's order. A board with nothing to show is left out of the page (the existing rule). */
import { isLook, variantsOf, type Admitted, type BoardKind, type BoardModel, type WallCount, type WallFrom, type WallItem, type WallModel } from '../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../config.ts'
import { admit, isNoteItem, noteTitle, readList } from './membrane.ts'
import { drawsReadGroups, type Shelf, type WallConfig } from './shape.ts'
import { readDevelopment } from './sources/development.ts'
import { readPortals } from './sources/portals.ts'
import { readRepository } from './sources/repository.ts'
import { readAccount } from './sources/account.ts'
import { readCalendar } from './sources/calendar.ts'
import { readOwnLibrary } from './sources/own.ts'
import { titleRule } from './titles.ts'
import { readMembers, type MembersReader } from './sources/members.ts'

import type { IndexReader } from './sources/index.ts'
export type { IndexReader }
/** The build's readers for sources that live outside the portal's repository; a board whose reader is not given
 *  stops the build saying which flag it needs. */
export interface WallDeps {
  fetch: typeof fetch; index?: IndexReader;
  /** Who the build is for. Not said, it is for anyone: members' boards are dropped before anything of theirs is read. */
  audience?: 'public' | 'members'
  /** Told the heading of each board that had nothing to show and is left out of the page. */
  empty?: (heading: string) => void
  members?: MembersReader; funding?: (spec: { show: 'funders' | 'pools' | 'calls'; limit: number }) => Admitted<WallItem>[] }

export const DEFAULT_HEADINGS: Record<BoardKind, string> = {
  picture: 'What it looks like', offer: 'What it gives your group', standing: 'Standing', with: 'With the other two',
  build: 'If you build', fund: 'If you fund', cards: 'Projects', list: 'More', links: 'Links', latest: 'Published lately',
  facts: 'At a glance', work: 'What it works on', networks: 'Networks', needs: 'What it needs', calls: 'Calls and ways in',
  calendar: 'Coming up', joining: 'Joining', map: 'Map', members: 'Members', knows: 'What they know', asks: 'Asked and offered',
  record: 'The record', collections: 'Collections', globe: 'Where they are', runs: 'What it runs on',
  libraries: 'Libraries on this shelf', notes: 'Notes', cites: 'Cited', add: 'Put notes on this shelf', pools: 'Funders and pools',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "28 Nov 2026, 04:22 UTC" from an ISO time. */
const readDay = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? 'date unknown' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` }

/** Where a board's content was read, in a reader's words. */
function fromOf(s: WallConfig['boards'][number]['source'], index?: IndexReader): WallFrom {
  const dated = (f: WallFrom, what: 'certified' | 'library' | 'index', name?: string): WallFrom => { const at = index?.at?.(what, name); return at ? { ...f, at } : f }
  if ('certified' in s) return dated({ kind: 'certified', words: 'Certified' }, 'certified')
  if ('library' in s) return 'own' in s.library ? { kind: 'library', words: 'this group’s own library' } : dated({ kind: 'library', words: 'a library’s own files' }, 'library', s.library.name)
  if ('index' in s) return dated({ kind: 'index', words: 'the network index' }, 'index')
  if ('shelves' in s) return { kind: 'other', words: 'libraries, each read in its own place' }
  if ('list' in s) return { kind: 'file', words: 'this portal’s file' }
  return { kind: 'other', words: 'members' in s ? 'the group’s own folder' : 'calendar' in s ? 'a public calendar' : 'account' in s ? 'its own account' : 'repository' in s ? 'a public repository' : 'funding' in s ? 'parties’ public pages' : 'portals' in s ? 'other portals' : 'the project record' }
}
const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
/** The counts of `opening: reads`: what the snapshot holds that a page may draw. A source with nothing has no count. */
function readCounts(index: IndexReader, may: (i: Admitted<WallItem>) => boolean): WallCount[] {
  const c = index.counts!(may), when = (at?: string) => (at ? { when: `read ${readDay(at)}` } : {}), indexed = when(index.at?.('index'))
  return [
    ...(c.groups ? [{ from: 'certified' as const, label: 'Certified accounts', n: c.groups, unit: c.groups === 1 ? 'account read' : 'accounts read', text: `${some(c.updates, 'update')} on their work. ${c.places} ${c.places === 1 ? 'names' : 'name'} a country.`, ...when(index.at?.('certified')) }] : []),
    // a library's files have a reading of their own, so only a count of the index alone has its time
    ...(c.notes ? [{ from: 'library' as const, label: 'Libraries', n: c.notes, unit: c.notes === 1 ? 'note' : 'notes', text: `From ${some(c.publishers + c.libraries, 'library', 'libraries')}, each note in its own place.`, ...(c.libraries ? {} : indexed) }] : []),
    ...(c.accounts ? [{ from: 'index' as const, label: 'The network index', n: c.accounts, unit: c.accounts === 1 ? 'account read' : 'accounts read', text: 'Their profiles, links and notes.', ...indexed }] : []),
  ]
}
/** The foot says only what is true of the sources this page has. */
function footOf(config: WallConfig, boards: BoardModel[], deps: WallDeps): { read: string[]; leftOut: string[] } {
  const words = new Map<string, string>()
  for (const b of boards) if (b.from) words.set(b.from.words, b.from.kind === 'certified' || b.from.kind === 'index' || (b.from.kind === 'library' && b.from.words !== 'this group’s own library') ? `${b.from.words}, through the network’s reading${b.from.at ? `, ${readDay(b.from.at)}` : ''}` : b.from.words)
  if (config.opening === 'reads' && !boards.some(b => b.from?.kind === 'index')) words.set('counts', `the network’s reading${deps.index?.reading ? `, ${readDay(deps.index.reading.readAt)}` : ''}`)
  const kinds = new Set(boards.map(b => b.from?.kind))
  return { read: [...words.values()], leftOut: [
    ...(drawsReadGroups(config) && deps.index?.leftOff ? ['Groups that asked to be left off'] : []),
    ...(kinds.has('certified') ? ['Accounts Certified marks as tests', 'What a group wrote in an update'] : []),
    ...(boards.some(b => b.kind === 'globe') ? ['Where a group is, closer than about 10 km'] : []),
    ...(kinds.has('library') || kinds.has('index') ? ['Notes not marked for public use'] : []),
  ] }
}

/** A board's count at the top, worded as the wall's own drawing words it. */
function countOf(b: BoardModel): WallCount {
  if (!b.shelves) return { label: b.heading, n: b.items.length, unit: 'on this page' }
  const libraries = new Set(b.items.map(i => i.library)).size
  return { label: b.heading, n: b.shelves.length, unit: b.shelves.length === 1 ? 'collection' : 'collections', text: `${some(b.items.length, 'note')} from ${some(libraries, 'library', 'libraries')}, each in its own place.` }
}
/** The notes of a commons' subjects, for its Collections (the file's order) or its Record (newest reading first, the same day
 *  in the file's order). A note at an address the leave-off list names is not drawn; where it can't be told, it stops. */
function readShelves(shelves: Shelf[], as: 'collections' | 'record', index?: IndexReader): Admitted<WallItem>[] {
  const notes = shelves.flatMap(s => s.notes.map(note => ({ shelf: s.name, note })))
  if (as === 'record') notes.sort((a, b) => b.note.read.localeCompare(a.note.read))
  return notes.filter(n => !(n.note.href && index?.off?.(n.note.href))).map(n => admit('read for a collection', { as, ...n })).filter((x): x is Admitted<WallItem> => x !== null)
}
/** What stands beside each subject: its name, lead, how many notes, and the libraries they were read from. */
function shelvesOf(shelves: Shelf[], items: BoardModel['items']): NonNullable<BoardModel['shelves']> {
  return shelves.flatMap(s => {
    const mine = items.filter(i => i.shelf === s.name)
    const libraries = [...new Set(mine.map(i => i.library).filter((x): x is string => x !== undefined))]
    return mine.length === 0 ? [] : [{ name: s.name, ...(s.lead ? { lead: s.lead } : {}), count: `${some(mine.length, 'note')} from ${some(libraries.length, 'library', 'libraries')}`, libraries }]
  })
}

export async function buildWall(repo: string, config: WallConfig, deps: WallDeps): Promise<WallModel> {
  const boards: BoardModel[] = [], ofShelves = new Set<BoardModel>() // the record of subjects is not counted again
  const forMembers = deps.audience === 'members', look = isLook(config.theme)
  if (config.opening === 'reads' && !deps.index?.counts) throw new PortalConfigError(`${config.file}: opening: reads counts what the network's snapshot holds; build with --index <the snapshot folder>`)
  let may: ReturnType<typeof titleRule> | undefined
  for (const b of config.boards) {
    if (b.layer === 'member' && !forMembers) continue
    const base = { kind: b.kind, heading: b.heading ?? DEFAULT_HEADINGS[b.kind], variant: b.variant ?? variantsOf(b.kind, config.theme)[0]!, ...(look ? { from: fromOf(b.source, deps.index) } : {}), ...(b.lead ? { lead: b.lead } : {}) }
    const s = b.source
    let board: BoardModel
    if ('development' in s) board = { ...base, items: [], standing: readDevelopment(repo, s.development), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('list' in s) board = { ...base, items: readList(s), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('repository' in s) board = { ...base, items: await readRepository(s.repository, deps.fetch) }
    else if ('shelves' in s) board = { ...base, ...(b.kind === 'collections' && b.variant === undefined && variantsOf(b.kind, config.theme).includes('rows') ? { variant: 'rows' } : {}), items: readShelves(config.shelves!, b.kind as 'collections' | 'record', deps.index) }
    else if ('portals' in s) board = { ...base, items: readPortals(repo, s.portals, config.name) }
    else if ('index' in s) {
      if (!deps.index) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads the index; build with --index <the network's index folder>`)
      board = { ...base, items: deps.index(b.kind, s.index) }
      // a first reading knows nothing of the order things were published in: the board says so (spec §3.7)
      const r = deps.index.reading
      if (b.kind === 'latest' && r?.firstReading) board.lead = [`This is the first reading of the network (${readDay(r.readAt)}): nothing has an order of publishing yet. Until the next reading, these are the notes by the date each gives itself.`, b.lead].filter(Boolean).join(' ')
    }
    else if ('members' in s) board = { ...base, items: (deps.members ?? (n => readMembers(repo, n)))(s.members) }
    else if ('library' in s && 'own' in s.library) board = { ...base, items: readOwnLibrary(repo, s.library.limit) }
    else if ('certified' in s || 'library' in s) {
      const r = deps.index
      if (!r) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads the network's snapshot; build with --index <the snapshot folder>`)
      board = { ...base, items: 'certified' in s ? r.certified?.(s.certified.show, s.certified.limit) ?? [] : r.library?.((s.library as { name: string }).name, s.library.limit) ?? [] }
    }
    else if ('funding' in s) {
      if (!deps.funding) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads co-fund's records; build with --funding <dataset.json>`)
      board = { ...base, items: deps.funding(s.funding) }
    }
    else if ('account' in s) board = { ...base, items: await readAccount(s.account, deps.fetch) }
    else board = { ...base, items: await readCalendar(s.calendar, deps.fetch) }
    // a note's title is the one thing on a page another group wrote: it is checked against the people file (LD-2026-055 item 5)
    if (board.items.some(i => isNoteItem(i))) { may ??= titleRule(repo); board = { ...board, items: board.items.filter(i => !isNoteItem(i) || may!(noteTitle(i))) } }
    if (b.kind === 'collections' && 'shelves' in s) board = { ...board, shelves: shelvesOf(config.shelves!, board.items) }
    if (board.items.length > 0 || board.standing || board.today?.length || board.next?.length) { boards.push(board); if ('shelves' in s) ofShelves.add(board) }
    else deps.empty?.(board.heading)
  }
  const opening = config.opening === 'reads' ? readCounts(deps.index!, i => !isNoteItem(i) || (may ??= titleRule(repo))(noteTitle(i))) : config.opening === 'boards' ? boards.filter(b => !ofShelves.has(b) || b.kind === 'collections').slice(0, 4).map(b => countOf(b)) : undefined
  return { name: config.name, theme: config.theme, copy: config.copy, boards, ...(opening?.length ? { opening } : {}), ...(look ? { foot: footOf(config, boards, deps) } : {}), ...(config.leaveOff && drawsReadGroups(config) ? { leaveOff: config.leaveOff } : {}), ...(forMembers ? { audience: 'members' as const } : {}) }
}
