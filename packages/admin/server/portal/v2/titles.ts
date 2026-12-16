/** LD-2026-055 item 5: a library note's title shows on a page unless it matches a name in the people file. The only people
 *  file a build can open is its own instance's (kms.yaml `portal.people`): another group's is on that group's machine, and
 *  is that group's to apply when it publishes. Without a file that can be read no note is drawn: the build is refused. Names
 *  of one word are not looked for (they are ordinary words too), a handle is. No name and no title is repeated in an error. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PortalConfigError } from '../config.ts'
import { peoplePath, readPeople } from '../people.ts'
import { titleRuleOf } from '@org-os/portals/names'

/** Whether a note's title may be drawn, from the instance's people file. The rule itself is the engine's (names.ts), which
 *  the portals command also uses with a group's own list; this reads the instance's file and hands it over. */
export function titleRule(repo: string): (title: string | undefined) => boolean {
  const none = (): never => { throw new PortalConfigError('a board that draws library notes needs the instance\'s people file (kms.yaml portal.people), and it cannot be read: no title can be checked against it') }
  try {
    const rel = peoplePath(repo)
    if (!rel || !existsSync(join(repo, rel))) return none()
    return titleRuleOf(readPeople(repo, rel))
  } catch { return none() }
}

// Whether a title states an amount of money is the show rule's (line c, STEP-C §3: private fields).
export { statesAmount } from '../../../../show-rule/src/private-fields.mjs'
