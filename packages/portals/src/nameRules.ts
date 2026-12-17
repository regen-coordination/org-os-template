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
/** Whether a note's title may be drawn; `where` says which entries of the list a text holds, as a refusal says them. */
export type TitleRule = ((title: string | undefined) => boolean) & { where?: (text: string) => string }

/** A list of names, as a people file: each line a name, a handle where it begins with `@`, and a word that must never
 *  show where it begins with `never:` (0.4.0, ruled 16 Dec 2026: one file, the mark a word). */
export function peopleOfNames(text: string): PeopleFile {
  const lines = text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), at: i + 1 })).filter(({ l }) => l !== '' && !l.startsWith('#'))
  const isNever = (l: string) => /^never:/i.test(l)
  const nevers = lines.filter(x => isNever(x.l)).map(x => ({ w: x.l.replace(/^never:/i, '').trim(), at: x.at })).filter(x => x.w !== '')
  const kept = lines.filter(x => !isNever(x.l))
  const people = kept.map(({ l }) => (l.startsWith('@') ? { handle: l, title: '' } : { handle: '', title: '', full_name: l }))
  const file: PeopleFile = nevers.length > 0 ? { people, never: nevers.map(x => x.w) } : { people }
  entryLines.set(file, [...kept.map(x => x.at), ...nevers.map(x => x.at)])
  return file
}

/** Each entry's line in the names file it was read from, people first then never words, in the file's own order. */
const entryLines = new WeakMap<PeopleFile, number[]>()

/** Which entries of a list a text holds, each asked alone: their lines in a names file, or their places in a people file
 *  (the first is 1), never their words. A refusal says them so a group can tell which line of its own list to look at. */
export function entriesHitOf(file: PeopleFile, text: string): number[] {
  const lines = entryLines.get(file), at = (i: number) => lines?.[i] ?? i + 1, hit: number[] = []
  file.people.forEach((p, i) => { if (pageProblemsOf({ people: [p] }, text).length > 0) hit.push(at(i)) })
  ;(file.never ?? []).forEach((w, j) => { if (pageProblemsOf({ people: [], never: [w] }, text).length > 0) hit.push(at(file.people.length + j)) })
  return hit.sort((a, b) => a - b)
}

/** The places said in a refusal: ` (the list's line 4)`, ` (the people file's entries 2 and 5)`; nothing if none. */
export function entriesSaid(at: number[], whose: string, one: string, many: string): string {
  if (at.length === 0) return ''
  const list = at.length === 1 ? String(at[0]) : `${at.slice(0, -1).join(', ')} and ${at.at(-1)}`
  return ` (${whose} ${at.length === 1 ? one : many} ${list})`
}

/** A note's words may be drawn unless they hold a name or a handle from the file, or a word that must never show
 *  (LD-2026-055 item 5). A caller of the one matcher (portals 0.4.0, GATE.md part 1): it keeps no matching of its own. */
/** The one matcher over a group's list (0.4.0): its names, its @handles and its words that must never show. */
export const finderOf = (file: PeopleFile): ((text: string | undefined) => boolean) & { spans: (text: string) => [number, number][]; redact: (text: string, mark: string) => string } => nameFinder({ names: namesOf(file), handles: handlesOf(file), never: file.never ?? [] })

export function titleRuleOf(file: PeopleFile): TitleRule {
  const finds = finderOf(file)
  return Object.assign((title: string | undefined) => title !== undefined && !finds(title), { where: (text: string) => entriesWhere(file, text) })
}

/** Which entries of a list a text holds, as a refusal says them: a names file by its lines, a people file by its entries
 *  (0.4.1: a caveat's refusal says it too). */
export function entriesWhere(file: PeopleFile, text: string): string {
  return entryLines.has(file) ? entriesSaid(entriesHitOf(file, text), 'the list\'s', 'line', 'lines') : entriesSaid(entriesHitOf(file, text), 'the people file\'s', 'entry', 'entries')
}

/** How many of a list's entries are looked for (a name of more than one word, or a handle), how many are words that must
 *  never show, and how many are left out (a name of one word): counts only, never what they are. */
export function namesCountOf(file: PeopleFile): { looked: number; never: number; left: number } {
  return { looked: namesOf(file).length + handlesOf(file).length, never: (file.never ?? []).length, left: file.people.filter(p => p.handle === '' && !/\s/.test((p.full_name ?? '').trim())).length }
}

/** The line a build or a tile says of the list it was checked against: counts only, never what the list holds. `what` is
 *  what was checked ('titles and pages' for a build, 'pages' for a tile). */
export function namesCheckedLine(file: PeopleFile, what: string): string {
  const { looked, never, left } = namesCountOf(file)
  const words = never > 0 ? ` and ${never} ${never === 1 ? 'word' : 'words'} that must never show,` : ''
  return `${what} checked against ${looked} ${looked === 1 ? 'name' : 'names'}${words} from --names${left > 0 ? `; ${left} left out, as a name of one word is not looked for` : ''}`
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
