/** A starter's file, filled (0.2.0, item 6): which of starters/ a starter writes, and the text it becomes for a name and,
 *  for a group drawn from an account, that account. `portal new` reads the file from disk and fills it here; a browser
 *  takes the same file through the package's exports (`@org-os/portals/starters/<file>`) and fills it the same way. */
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

/** A starter file's text for `name`, and the account where the group's is drawn from one. */
export function fillStarter(text: string, name: string, account?: string): string {
  const named = text.replaceAll('{{name}}', name)
  return account === undefined ? named : named.replaceAll(YOURS, account)
}
