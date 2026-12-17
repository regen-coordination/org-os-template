/** The name checks (nameRules.ts) and the reading of `--names <file>`, which is Node's: the command's whole module, as it
 *  was in 0.1.x. A browser takes the checks from nameRules.ts and never this. */
import { readFileSync } from 'node:fs'
import { entriesHitOf, entriesSaid, pagePlacesOf, pageProblemsOf, peopleOfNames, placesSaid, type PeopleFile } from './nameRules.ts'

export * from './nameRules.ts'

/** Reads `--names <file>`. A list that cannot be read is no check at all, so the build stops. */
export function readNames(path: string): PeopleFile {
  let text: string
  try { text = readFileSync(path, 'utf8') } catch { throw new Error(`the list given with --names cannot be read (${path}): write it first, one name or @handle a line that nothing the build writes may show, and a line never: <word> for a word that must never show; an empty file checks against none`) }
  return peopleOfNames(text)
}

/** The command's page check over the group's list (0.3.1, item B; 0.4.0, the gate): it throws, saying which file and which
 *  kind of place and how many, never the name, and that nothing is written. `where` says the file as a reader finds it. */
export const pageCheckOf = (people: PeopleFile, where: (file: string) => string = f => `site/${f}`) => (text: string, file = 'portal.html'): void => {
  if (pageProblemsOf(people, text).length === 0) return
  throw new Error(`a page would name somebody on the names list: ${where(file)}, ${placesSaid(pagePlacesOf(people, text))}${entriesSaid(entriesHitOf(people, text), 'the list\'s', 'line', 'lines')}. Nothing is written. Change the words or the link that holds the name, or leave the board that draws it out of the file, and build again.`)
}
