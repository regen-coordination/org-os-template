/** Begin from (LD-2026-077 point 6): `portal new <name> --from <file>` writes a portal with another's arrangement (its
 *  starter, look, boards in their order and their titles) and none of its content. Every source is pointed at the new
 *  group as a starter points it, every line and item of the other group's is left behind, and the file names the page
 *  it began from when that is given. A board that reads the other group's own space is left out, and said. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { publicationOf } from './discover.ts'
import { stringify } from 'yaml'
import { PORTALS_DIR, PortalConfigError } from '../config.ts'
import { PortalExists } from './new.ts'
import { parseWallConfig, type BoardSpec, type SourceSpec, type WallConfig } from './shape.ts'

const NAME = /^[a-z0-9][a-z0-9-]*$/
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
  if ('account' in s) return { account: { did: YOUR_DID, collection: s.account.collection, limit: s.account.limit } }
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

/** Writes `portals/<name>.yaml` begun from the portal file `fromText` (called `fromName`); never over a portal. */
export function beginFrom(repo: string, name: string, fromText: string, fromName: string, beganFrom?: string): { path: string; left: string[] } {
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  const path = `${PORTALS_DIR}/${name}.yaml`
  if (existsSync(join(repo, path))) throw new PortalExists(`${path} is already there: beginning from another never writes over a portal`)
  const from = parseWallConfig(fromText, NAME.test(fromName) ? fromName : 'from', `${fromName}.yaml`)
  const { text, left } = arrangementText(from, name, beganFrom)
  mkdirSync(join(repo, PORTALS_DIR), { recursive: true })
  writeFileSync(join(repo, path), text, { flag: 'wx' })
  return { path, left }
}

/** The page's arrangement, published beside a public page (Q22): the file beginning from it takes, holding nothing the
 *  page does not show and none of its content; what it began from stays its own. */
export const ARRANGEMENT_FILE = 'portal-arrangement.yaml'
const ARRANGEMENT_MAX = 64 * 1024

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

/** The page an address names, as the folder it is served from: `…/`, without `index.html`, `portal.html` or a fragment. */
export function pageOf(address: string): string {
  let u: URL
  try { u = new URL(address) } catch { throw new PortalConfigError(`begin from an https page's address, not ${JSON.stringify(address)}`) }
  if (u.protocol !== 'https:') throw new PortalConfigError(`begin from an https page's address, not ${JSON.stringify(address)}`)
  u.hash = ''; u.search = ''
  u.pathname = u.pathname.replace(/(?:index|portal)\.html$/, '')
  if (!u.pathname.endsWith('/')) u.pathname += '/'
  return u.href
}

export const arrangementAddress = (address: string): string => `${pageOf(address)}${ARRANGEMENT_FILE}`

/** `portal new <name> --from <page address>`: reads the arrangement beside the page, once, and begins from it; the
 *  new file names the page it began from (or `beganFrom`, when given). */
export async function beginFromPage(repo: string, name: string, address: string, fetchFn: typeof fetch, beganFrom?: string): Promise<{ path: string; left: string[] }> {
  const at = arrangementAddress(address)
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  if (existsSync(join(repo, PORTALS_DIR, `${name}.yaml`))) throw new PortalExists(`${PORTALS_DIR}/${name}.yaml is already there: beginning from another never writes over a portal`)
  const res = await fetchFn(at)
  if (!res.ok) throw new PortalConfigError(`no arrangement at ${at} (${res.status}): the page is not a public portal, or was built before pages carried one`)
  const text = await res.text()
  if (text.length > ARRANGEMENT_MAX) throw new PortalConfigError(`${at} is too large to be an arrangement (${text.length} bytes)`)
  return beginFrom(repo, name, text, 'from', beganFrom ?? pageOf(address))
}
