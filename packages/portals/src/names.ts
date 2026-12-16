/** The name checks (nameRules.ts) and the reading of `--names <file>`, which is Node's: the command's whole module, as it
 *  was in 0.1.x. A browser takes the checks from nameRules.ts and never this. */
import { readFileSync } from 'node:fs'
import { peopleOfNames, type PeopleFile } from './nameRules.ts'

export * from './nameRules.ts'

/** Reads `--names <file>`. A list that cannot be read is no check at all, so the build stops. */
export function readNames(path: string): PeopleFile {
  let text: string
  try { text = readFileSync(path, 'utf8') } catch { throw new Error(`the list given with --names cannot be read (${path}): write it first, one name or @handle a line that no title may show; an empty file checks against none`) }
  return peopleOfNames(text)
}

