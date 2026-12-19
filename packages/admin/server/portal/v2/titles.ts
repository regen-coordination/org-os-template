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
  // true for every case: notes, records and an account's display name are all checked against it; it says what to add
  // (0.4.3, p7D's ruling 3). An empty file is a list of nobody, and passes
  const none = (): never => { throw new PortalConfigError('a board here draws words people wrote (notes, or an account\'s display name), which are checked against this instance\'s people file (kms.yaml portal.people) before they are drawn, and it cannot be read: add the file; an empty one is a list of nobody.') }
  try {
    const rel = peoplePath(repo)
    if (!rel || !existsSync(join(repo, rel))) return none()
    return titleRuleOf(readPeople(repo, rel))
  } catch { return none() }
}

// Whether a title states an amount of money is the show rule's (line c, STEP-C §3: private fields).
export { statesAmount } from '../../../../show-rule/src/private-fields.mjs'
