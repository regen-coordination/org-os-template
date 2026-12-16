/** A portal's arrangement (Q22): its starter, look and boards in their order, with none of its content, as a new
 *  group's file begun from it, and as the file a public page carries beside it. Moved out of beginFrom.ts unchanged
 *  (0.2.0, item 7), so a page built in memory carries the same file; this module reaches nothing of Node. */
import { stringify } from 'yaml'
import { publicationOf } from './discover.ts'
import { parseWallConfig, type BoardSpec, type SourceSpec, type WallConfig } from './shape.ts'

export const YOUR_DID = 'did:plc:yourgroupsdid'
const ITEM = { title: 'Your first item', text: 'Say it in your own words.' }
const HEADLINE = 'One sentence: who the group is and what it does.'
const LOCKED = "The group's members read more here."

/** What the new portal is about: the new group's account where theirs named an account, its own name where theirs named
 *  a kind and a name (organization/…, project/…), and nothing otherwise. */
const aboutOf = (about: string | undefined, name: string): string | undefined =>
  about === undefined ? undefined : about.startsWith('did:') ? YOUR_DID : /^[a-z-]+\/[^/]+$/.test(about) ? `${about.split('/')[0]}/${name}` : undefined

/** The source a board points at once it is the new group's, or null when it cannot be anyone's but theirs. */
function yours(s: SourceSpec, kind: BoardSpec['kind'], name: string): SourceSpec | null {
  if ('list' in s) return { list: [{ ...ITEM }] }
  if ('development' in s) return { development: name }
  if ('repository' in s) return { repository: 'your-org/your-repository' }
  if ('portals' in s) return { portals: ['your-other-portal'] }
  if ('index' in s) { const { subject: _theirs, member, ...rest } = s.index; return { index: { ...rest, ...(member !== undefined ? { member: YOUR_DID } : {}) } } }
  if ('account' in s) return { account: { ...s.account, did: YOUR_DID } }
  if ('calendar' in s) return { calendar: 'https://example.org/your-calendar.ics' }
  if ('library' in s) return { library: { own: true, limit: s.library.limit } }
  if ('shelves' in s) return kind === 'collections' ? { library: { own: true, limit: 50 } } : kind === 'record' ? { certified: { show: 'updates', limit: 10 } } : null
  if ('space' in s) return null
  return s // funding, certified, members: what they read is named by the new group's own files or the network, not by them
}

/** The portal file, as data, with `from`'s arrangement, named `name`; `left`: the boards left out, each said. */
function arrangementFile(from: WallConfig, name: string, beganFrom?: string): { file: Record<string, unknown>; left: string[] } {
  const left: string[] = []
  const boards = from.boards.flatMap(b => {
    const source = yours(b.source, b.kind, name)
    const called = b.heading ?? b.kind
    if (source === null) { left.push(`"${called}" reads the other group's own ${'space' in b.source ? 'space' : 'subjects'}: left out`); return [] }
    return [{ kind: b.kind, ...(b.heading ? { heading: b.heading } : {}), ...(b.layer ? { layer: b.layer } : {}), ...(b.variant ? { variant: b.variant } : {}), ...(b.page ? { page: true } : {}), ...(b.locked !== undefined ? { locked: LOCKED } : {}), source }]
  })
  const file = {
    portal: 2, starter: from.starter, ...(aboutOf(from.about, name) ? { about: aboutOf(from.about, name) } : {}), theme: from.theme, ...(from.mode ? { mode: from.mode } : {}),
    copy: { title: name, headline: HEADLINE },
    boards, audience: 'public',
    ...(from.opening ? { opening: from.opening } : {}),
    ...(beganFrom ? { began_from: beganFrom } : {}),
  }
  return { file, left }
}

/** The text of a portal with `from`'s arrangement, named `name`; `left`: the boards left out, each said. */
export function arrangementText(from: WallConfig, name: string, beganFrom?: string): { text: string; left: string[] } {
  const { file, left } = arrangementFile(from, name, beganFrom)
  const head = '# Everything in this file is published with the portal: write nothing here that is not public.\n'
    + `# Begun from another portal's arrangement: its starter, look and boards. Nothing of its content came with it;\n`
    + `# every board points at your group (${YOUR_DID} and the example addresses are placeholders to change).\n`
  const text = head + stringify(file, { lineWidth: 0 })
  parseWallConfig(text, name) // what it writes must read: a fault here is a bug, not the group's to find
  return { text, left }
}

export const ARRANGEMENT_FILE = 'portal-arrangement.yaml'

export function publishedArrangement(w: WallConfig): string {
  const { file } = arrangementFile(w, w.name)
  const text = "# This page's arrangement: its starter, look and boards in their order, and none of its content.\n"
    + '# Begin a portal of your own from it: portal new <name> --from <the address of this page>\n'
    + stringify(file, { lineWidth: 0 })
  parseWallConfig(text, w.name)
  return text
}

/** Whether a build writes the arrangement: a public page with an address, the same pages a publication is made for. */
export const carriesArrangement = (w: WallConfig): boolean => publicationOf(w) !== null
