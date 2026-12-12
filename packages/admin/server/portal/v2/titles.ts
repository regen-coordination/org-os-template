/** LD-2026-055 item 5: a library note's title shows on a page unless it matches a name in the people file. The only people
 *  file a build can open is its own instance's (kms.yaml `portal.people`): another group's is on that group's machine, and
 *  is that group's to apply when it publishes. Without a file that can be read no note is drawn: the build is refused. Names
 *  of one word are not looked for (they are ordinary words too), a handle is. No name and no title is repeated in an error. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PortalConfigError } from '../config.ts'
import { handlesOf, namesOf, peoplePath, readPeople } from '../people.ts'

const plain = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** Whether a note's title may be drawn, from the instance's people file. */
export function titleRule(repo: string): (title: string | undefined) => boolean {
  const none = (): never => { throw new PortalConfigError('a board that draws library notes needs the instance\'s people file (kms.yaml portal.people), and it cannot be read: no title can be checked against it') }
  let names: string[]
  try {
    const rel = peoplePath(repo)
    if (!rel || !existsSync(join(repo, rel))) return none()
    const file = readPeople(repo, rel)
    // a name in the other order is the same name
    names = [...namesOf(file).flatMap(n => [n, n.trim().split(/\s+/).reverse().join(' ')]), ...handlesOf(file)].map(plain).filter(n => n.trim() !== '')
  } catch { return none() }
  return title => title !== undefined && !names.some(n => plain(title).includes(n))
}

// Whether a title states an amount of money is the show rule's (line c, STEP-C §3: private fields).
export { statesAmount } from '../../../../show-rule/src/private-fields.mjs'
