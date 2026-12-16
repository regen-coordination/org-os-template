/** The name checks (P3, portals 0.1.0; apart from the reading of a file since 0.2.0, item 4, so a browser checks a pasted
 *  list with the same rules). The command's name check. A page draws no note whose title names somebody who has not said yes, and
 *  no page is written that names one. The Hub reads its instance's people file for that; a group with no Hub hands the
 *  command a list of its own (`--names <file>`): one name a line, a line beginning with `@` a handle, `#` a comment. The
 *  list is the group's and never leaves its machine: nothing of it is written into a page or repeated in a message. Both
 *  checks are the Hub's, with the same rules: the title rule (here, the Hub's titles.ts calls it) and the show rule's page
 *  check. A name of one word is not looked for, as in the Hub: it would refuse ordinary words. */
import { handlesOf, nameHits, namesOf, pageNameProblems } from './showRule.ts'

/** What the checks read of a people file: the Hub's file, or a list read into its shape. */
export interface PeopleFile { people: { handle: string; title: string; full_name?: string; aliases?: string[] }[] }
/** Whether a note's title may be drawn. */
export type TitleRule = (title: string | undefined) => boolean

/** A list of names, as a people file: each line a name, or a handle where it begins with `@`. */
export function peopleOfNames(text: string): PeopleFile {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '' && !l.startsWith('#'))
  return { people: lines.map(l => (l.startsWith('@') ? { handle: l, title: '' } : { handle: '', title: '', full_name: l })) }
}

const plain = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** A text percent-decoded, as a reader's browser shows an address; a sequence that does not decode is kept as written. */
const decoded = (s: string): string => { try { return decodeURIComponent(s) } catch { return s.replace(/%[0-9a-f]{2}/gi, m => { try { return decodeURIComponent(m) } catch { return m } }) } }

/** A note's words may be drawn unless they hold a name from the file (LD-2026-055 item 5). ONE matcher with the page check
 *  (swarm U, F1, p7D 16 Dec 2026): the show rule's own nameHits, which finds a name with its words apart, joined by a hyphen
 *  or an underscore, or run together as a slug writes it; asked of the text as written and percent-decoded (F6). Besides,
 *  and only ever stricter: a name in either order, a name with its accents taken off, and a handle. */
export function titleRuleOf(file: PeopleFile): TitleRule {
  const names = namesOf(file), both = [...names, ...names.map(n => n.trim().split(/\s+/).reverse().join(' '))]
  const check = { phrases: both, deny: [] as string[], allow: [] as string[] }
  const loose = [...both, ...handlesOf(file)].map(plain).filter(n => n.trim() !== '')
  const finds = (t: string) => nameHits({ t: t.normalize('NFC') }, check).length > 0 || loose.some(n => plain(t).includes(n))
  return title => title !== undefined && ![title, decoded(title)].some(finds)
}

/** How many of a list's entries are looked for (a name of more than one word, or a handle) and how many are left out (a name
 *  of one word): counts only, never what they are. */
export function namesCountOf(file: PeopleFile): { looked: number; left: number } {
  return { looked: namesOf(file).length + handlesOf(file).length, left: file.people.filter(p => p.handle === '' && !/\s/.test((p.full_name ?? '').trim())).length }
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
