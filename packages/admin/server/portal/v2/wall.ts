/** A wall's model from its file (spec 2026-11-27 §3): each board read from its own source through the membrane, in the
 *  file's order. A board with nothing to show is left out of the page (the existing rule). */
import { VARIANTS_OF, type Admitted, type BoardKind, type BoardModel, type WallItem, type WallModel } from '../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../config.ts'
import { isNoteItem, noteTitle, readList } from './membrane.ts'
import { drawsReadGroups, type WallConfig } from './shape.ts'
import { readDevelopment } from './sources/development.ts'
import { readPortals } from './sources/portals.ts'
import { readRepository } from './sources/repository.ts'
import { readAccount } from './sources/account.ts'
import { readCalendar } from './sources/calendar.ts'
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

export async function buildWall(repo: string, config: WallConfig, deps: WallDeps): Promise<WallModel> {
  const boards: BoardModel[] = []
  const forMembers = deps.audience === 'members'
  let may: ReturnType<typeof titleRule> | undefined
  for (const b of config.boards) {
    if (b.layer === 'member' && !forMembers) continue
    const base = { kind: b.kind, heading: b.heading ?? DEFAULT_HEADINGS[b.kind], variant: b.variant ?? VARIANTS_OF[b.kind][0]!, ...(b.lead ? { lead: b.lead } : {}) }
    const s = b.source
    let board: BoardModel
    if ('development' in s) board = { ...base, items: [], standing: readDevelopment(repo, s.development), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('list' in s) board = { ...base, items: readList(s), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('repository' in s) board = { ...base, items: await readRepository(s.repository, deps.fetch) }
    else if ('portals' in s) board = { ...base, items: readPortals(repo, s.portals, config.name) }
    else if ('index' in s) {
      if (!deps.index) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads the index; build with --index <the network's index folder>`)
      board = { ...base, items: deps.index(b.kind, s.index) }
      // a first reading knows nothing of the order things were published in: the board says so (spec §3.7)
      const r = deps.index.reading
      if (b.kind === 'latest' && r?.firstReading) board.lead = [`This is the first reading of the network (${readDay(r.readAt)}): nothing has an order of publishing yet. Until the next reading, these are the notes by the date each gives itself.`, b.lead].filter(Boolean).join(' ')
    }
    else if ('members' in s) board = { ...base, items: (deps.members ?? (n => readMembers(repo, n)))(s.members) }
    else if ('certified' in s || 'library' in s) {
      const r = deps.index
      if (!r) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads the network's snapshot; build with --index <the snapshot folder>`)
      board = { ...base, items: 'certified' in s ? r.certified?.(s.certified.show, s.certified.limit) ?? [] : r.library?.(s.library.name, s.library.limit) ?? [] }
    }
    else if ('funding' in s) {
      if (!deps.funding) throw new PortalConfigError(`${config.file}: a ${b.kind} board reads co-fund's records; build with --funding <dataset.json>`)
      board = { ...base, items: deps.funding(s.funding) }
    }
    else if ('account' in s) board = { ...base, items: await readAccount(s.account, deps.fetch) }
    else board = { ...base, items: await readCalendar(s.calendar, deps.fetch) }
    // a note's title is the one thing on a page another group wrote: it is checked against the people file (LD-2026-055 item 5)
    if (board.items.some(i => isNoteItem(i))) { may ??= titleRule(repo); board = { ...board, items: board.items.filter(i => !isNoteItem(i) || may!(noteTitle(i))) } }
    if (board.items.length > 0 || board.standing || board.today?.length || board.next?.length) boards.push(board)
  }
  return { name: config.name, theme: config.theme, copy: config.copy, boards, ...(config.leaveOff && drawsReadGroups(config) ? { leaveOff: config.leaveOff } : {}), ...(forMembers ? { audience: 'members' as const } : {}) }
}
