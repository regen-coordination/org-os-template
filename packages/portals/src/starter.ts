/** A starter's file, filled (0.2.0, item 6): which of starters/ a starter writes, and the text it becomes for a name and,
 *  for a group drawn from an account, that account. `portal new` reads the file from disk and fills it here; a browser
 *  takes the same file through the package's exports (`@org-os/portals/starters/<file>`) and fills it the same way. */
import { parse } from 'yaml'
import { PortalConfigError } from './errors.ts'

/** The starters written so far: all five (slice 1 wrote project, slice 2 the others). */
export const WRITTEN = ['project', 'group', 'network', 'collection', 'library'] as const
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/
/** The account a starter's file stands in for, where it needs one. */
const YOURS = 'did:plc:yourgroupsdid'

/** The file of starters/ a starter writes: the group's, given an account, is drawn from that account alone. */
export function starterFileOf(starter: string, account?: string): string {
  if (!(WRITTEN as readonly string[]).includes(starter)) throw new PortalConfigError(`there is no starter called ${JSON.stringify(starter)}: the starters are ${WRITTEN.join(', ')}`)
  if (account !== undefined && starter !== 'group') throw new PortalConfigError(`only the group starter is drawn from an account, not ${starter}`)
  if (account !== undefined && !DID.test(account)) throw new PortalConfigError(`an account is a DID (did:plc:… or did:web:…), not ${JSON.stringify(account)}`)
  return `${account === undefined ? starter : 'group-account'}.yaml`
}

/** Where a portal file still holds its starter's own words (0.4.1, E): the places (`copy.headline`,
 *  `boards[1].source.list[0].text`) whose words equal the starter's at the same place. Words a page shows only (copy, a
 *  board's heading and lead, a standing board's today and next lines, a written item's title, text and caption); a starter's line with the group's name in it is
 *  the group's already. Places only, never the words. A board in `undrawn` is not drawn, so none of its places counts. */
export function starterWordsLeft(fileText: string, starterTexts: readonly string[], undrawn: ReadonlySet<number> = new Set()): string[] {
  const SHOWN = /^(copy\.[a-z_]+|boards\[\d+\]\.(heading|lead)|boards\[\d+\]\.(today|next)\[\d+\]|boards\[\d+\]\.source\.list\[\d+\]\.(title|text|caption))$/
  const at = (v: unknown, path: string, out: Map<string, string>): Map<string, string> => {
    if (typeof v === 'string') { if (SHOWN.test(path)) out.set(path, v) }
    else if (Array.isArray(v)) v.forEach((x, i) => at(x, `${path}[${i}]`, out))
    else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) at(x, path ? `${path}.${k}` : k, out)
    return out
  }
  const mine = at(parse(fileText), '', new Map())
  // a starter is YAML only once its name is in: a mark stands for it, and a line holding the mark is the group's
  const MARK = 'portals-starter-name-mark'
  const theirs = starterTexts.map(t => at(parse(t.replaceAll('{{name}}', MARK)), '', new Map()))
  // a board the page leaves out (`undrawn`, by its place in the file) shows none of its words (swarm G1 3)
  const drawn = (p: string): boolean => { const n = /^boards\[(\d+)\]/.exec(p)?.[1]; return n === undefined || !undrawn.has(Number(n)) }
  return [...mine].filter(([p, v]) => drawn(p) && theirs.some(s => s.get(p) === v && !v.includes(MARK))).map(([p]) => p)
}

/** The line a build says while a file still holds its starter's words: how many places and which, never the words. */
export const starterWordsLine = (file: string, places: readonly string[]): string | undefined => places.length === 0 ? undefined
  : `${file} still holds the starter's words in ${places.length} ${places.length === 1 ? 'place' : 'places'}${places.length > 5 ? `, the first five: ${places.slice(0, 5).join(', ')}, and ${places.length - 5} more` : ` (${places.join(', ')})`}: a page shows them as written, so write the group's own before it is published`

/** A starter file's text for `name`, and the account where the group's is drawn from one. */
export function fillStarter(text: string, name: string, account?: string): string {
  const named = text.replaceAll('{{name}}', name)
  return account === undefined ? named : named.replaceAll(YOURS, account)
}
