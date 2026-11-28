/** A wall's model from its file (spec 2026-11-27 §3): each board read from its own source through the membrane, in the
 *  file's order. A board with nothing to show is left out of the page (the existing rule). */
import type { Admitted, BoardKind, BoardModel, WallItem, WallModel } from '../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../config.ts'
import { readList } from './membrane.ts'
import type { WallConfig } from './shape.ts'
import { readDevelopment } from './sources/development.ts'
import { readPortals } from './sources/portals.ts'
import { readRepository } from './sources/repository.ts'

/** Reads the newest published notes from the index (sources/index.ts); a build without it cannot draw `latest`. */
export type IndexReader = (spec: { limit: number; subject?: string }) => Admitted<WallItem>[]

export const DEFAULT_HEADINGS: Record<BoardKind, string> = {
  picture: 'What it looks like', offer: 'What it gives your group', standing: 'Standing', with: 'With the other two',
  build: 'If you build', fund: 'If you fund', cards: 'Projects', list: 'More', links: 'Links', latest: 'Published lately',
}

export async function buildWall(repo: string, config: WallConfig, deps: { fetch: typeof fetch; index?: IndexReader }): Promise<WallModel> {
  const boards: BoardModel[] = []
  for (const b of config.boards) {
    const base = { kind: b.kind, heading: b.heading ?? DEFAULT_HEADINGS[b.kind], ...(b.lead ? { lead: b.lead } : {}) }
    const s = b.source
    let board: BoardModel
    if ('development' in s) board = { ...base, items: [], standing: readDevelopment(repo, s.development), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('list' in s) board = { ...base, items: readList(s), ...(b.today ? { today: b.today } : {}), ...(b.next ? { next: b.next } : {}) }
    else if ('repository' in s) board = { ...base, items: await readRepository(s.repository, deps.fetch) }
    else if ('portals' in s) board = { ...base, items: readPortals(repo, s.portals, config.name) }
    else {
      if (!deps.index) throw new PortalConfigError(`${config.file}: a latest board reads the index; build with --index <the network's index>`)
      board = { ...base, items: deps.index(s.index) }
    }
    if (board.items.length > 0 || board.standing || board.today?.length || board.next?.length) boards.push(board)
  }
  return { name: config.name, theme: config.theme, copy: config.copy, boards }
}
