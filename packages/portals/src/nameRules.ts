/** The name checks (P3, portals 0.1.0; apart from the reading of a file since 0.2.0, item 4, so a browser checks a pasted
 *  list with the same rules). The command's name check. A page draws no note whose title names somebody who has not said yes, and
 *  no page is written that names one. The Hub reads its instance's people file for that; a group with no Hub hands the
 *  command a list of its own (`--names <file>`): one name a line, a line beginning with `@` a handle, `#` a comment. The
 *  list is the group's and never leaves its machine: nothing of it is written into a page or repeated in a message. Both
 *  checks are the Hub's, with the same rules: the title rule (here, the Hub's titles.ts calls it) and the show rule's page
 *  check. A name of one word is not looked for, as in the Hub: it would refuse ordinary words. */
import { handlesOf, nameFinder, namesOf, pageNameProblems } from './showRule.ts'

/** What the checks read of a people file: the Hub's file, or a list read into its shape. */
export interface PeopleFile { people: { handle: string; title: string; full_name?: string; aliases?: string[] }[]; /** Words that must never show, one word included (0.4.0). */ never?: string[] }
/** Whether a note's title may be drawn. */
export type TitleRule = (title: string | undefined) => boolean

/** A list of names, as a people file: each line a name, a handle where it begins with `@`, and a word that must never
 *  show where it begins with `never:` (0.4.0, ruled 16 Dec 2026: one file, the mark a word). */
export function peopleOfNames(text: string): PeopleFile {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '' && !l.startsWith('#'))
  const isNever = (l: string) => /^never:/i.test(l)
  const never = lines.filter(isNever).map(l => l.replace(/^never:/i, '').trim()).filter(w => w !== '')
  const people = lines.filter(l => !isNever(l)).map(l => (l.startsWith('@') ? { handle: l, title: '' } : { handle: '', title: '', full_name: l }))
  return never.length > 0 ? { people, never } : { people }
}

/** A note's words may be drawn unless they hold a name or a handle from the file, or a word that must never show
 *  (LD-2026-055 item 5). A caller of the one matcher (portals 0.4.0, GATE.md part 1): it keeps no matching of its own. */
/** The one matcher over a group's list (0.4.0): its names, its @handles and its words that must never show. */
export const finderOf = (file: PeopleFile): ((text: string | undefined) => boolean) & { spans: (text: string) => [number, number][]; redact: (text: string, mark: string) => string } => nameFinder({ names: namesOf(file), handles: handlesOf(file), never: file.never ?? [] })

export function titleRuleOf(file: PeopleFile): TitleRule {
  const finds = finderOf(file)
  return title => title !== undefined && !finds(title)
}

/** How many of a list's entries are looked for (a name of more than one word, or a handle), how many are words that must
 *  never show, and how many are left out (a name of one word): counts only, never what they are. */
export function namesCountOf(file: PeopleFile): { looked: number; never: number; left: number } {
  return { looked: namesOf(file).length + handlesOf(file).length, never: (file.never ?? []).length, left: file.people.filter(p => p.handle === '' && !/\s/.test((p.full_name ?? '').trim())).length }
}

/** Where on a drawn page a name from the list stands, by kind of place and how many: its words (each run of text between
 *  tags), links (an href, src, srcset, action or poster) and other attributes. Each piece is read by the page check itself,
 *  so what is counted is what it refuses; a name it finds only across pieces is counted once in the words. Counts only,
 *  never the name (0.3.1, item B). */
export function pagePlacesOf(file: PeopleFile, html: string): { words: number; links: number; other: number } {
  const hit = (piece: string) => pageNameProblems(piece, file, {}).length > 0
  const out = { words: 0, links: 0, other: 0 }
  for (const t of html.split(/<[^>]*>/)) if (t.trim() !== '' && hit(t)) out.words++
  for (const m of html.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g)) if (hit(`<x a="${m[2]}">`)) out[/^(href|src|srcset|action|poster)$/i.test(m[1]!) ? 'links' : 'other']++
  if (out.words + out.links + out.other === 0 && pageNameProblems(html, file, {}).length > 0) out.words = 1
  return out
}

/** Where a name stands on a page, said the one way the command and the Hub say it: kinds of place and how many, never
 *  the name (0.3.1, item B; swarm U, F5). */
export const placesSaid = (at: { words: number; links: number; other: number }): string =>
  [at.words && `in its words (${at.words})`, at.links && `in links (${at.links})`, at.other && `in other attributes (${at.other})`].filter(Boolean).join(', ')

/** What is wrong with a drawn page: a name from the file in its text or an attribute. Says where, never who. */
export function pageProblemsOf(file: PeopleFile, html: string): string[] {
  return pageNameProblems(html, file, {})
}
