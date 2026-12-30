/** What a page's file says of an own look (0.5.0, `theme: own`): its sheet and fonts, its subjects, the opening as a
 *  sentence, and the words of a few lines. shape.ts reads the rest of the file, and hands this its own readers, so a
 *  refusal is said the one way. This module reaches nothing of Node. */

/** The licences a page's own font may be under: free ones, each shipped with its text. */
export const FONT_LICENCES = ['OFL-1.1', 'Apache-2.0', 'MIT', 'CC0-1.0'] as const
export interface OwnFont { file: string; licence: typeof FONT_LICENCES[number]; /** The licence's own text, a file beside the font: it goes out with it. */ text: string }
/** The files of `portals/<name>/` a page is dressed in. */
export interface OwnLook { sheet: string; fonts: OwnFont[] }
/** A subject the page may show. Its `id` is the library's own word for it, and part of its page's address. */
export interface OwnSubject { id: string; label: string; /** How the opening's sentence says it; its label where it names none. */ phrase: string; lead?: string; /** Left out of the page, by name, until its keeper says so. */ ready?: false }
/** The opening's sentence around its subjects: "<lead> a<between> b<last> c<end>"; `pair` stands between two. */
export interface OwnSentence { lead: string; between: string; last: string; pair?: string; end: string }
/** The parts an item's page draws under a heading of their own, by the library's own name for each. */
export const OWN_PARTS = ['known_tensions', 'toolkit_usage', 'adjacent_meanings', 'important_distinctions', 'evidence', 'not_for', 'context', 'scale', 'failure_modes'] as const
export type OwnPart = typeof OWN_PARTS[number]
export const OWN_WORDS = ['ai_reviewed', 'reviewed', 'sources', ...OWN_PARTS] as const
export type OwnWords = Partial<Record<typeof OWN_WORDS[number], string>>

/** The kinds of board an own look draws. `library` is the file's word for the wall of the library's own notes. */
export const OWN_BOARDS = ['library', 'cards', 'links', 'list'] as const
export const OWN_KEYS = ['look', 'subjects', 'sentence', 'words'] as const
export const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
/** Ids a page's own parts have, or a board has where its file names none. */
export const taken = (id: string): boolean => id === 'main' || /^board-\d+$/.test(id)

export interface OwnParts { look: OwnLook; subjects?: OwnSubject[]; sentence?: OwnSentence; words?: OwnWords }
interface Readers {
  bad: (why: string) => never
  show: (v: unknown) => string
  mapping: (v: unknown, at: string, keys: string[]) => Record<string, any>
  text1: (v: unknown, at: string) => string
  oneOf: <T extends string>(v: unknown, all: readonly T[], at: string) => T
}

const FONT = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*\.woff2$/, SHEET = /^[A-Za-z0-9][A-Za-z0-9_-]*\.css$/, TEXT = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*\.txt$/

export function readOwnFile(top: Record<string, any>, r: Readers): OwnParts {
  const { bad, show, mapping, text1, oneOf } = r
  const list = (v: unknown, at: string): unknown[] => { if (!Array.isArray(v) || v.length === 0) bad(`${at} must be a list with at least one entry, not ${show(v)}`); return v as unknown[] }
  // one line of text: a page's words are drawn on one
  const line = (v: unknown, at: string, most: number): string => { const s = text1(v, at).trim(); if (/[\r\n]/.test(s) || s.length > most) bad(`${at} must be one line of at most ${most} characters`); return s }

  if (top.look === undefined) bad('theme: own needs look: its sheet, a file of the page\'s own folder')
  const l = mapping(top.look, 'look', ['sheet', 'fonts'])
  const sheet = text1(l.sheet, 'look.sheet'); if (!SHEET.test(sheet)) bad(`look.sheet ${show(sheet)} must be a .css file's name alone: it is read from the page's own folder`)
  const fonts = l.fonts === undefined ? [] : list(l.fonts, 'look.fonts').map((v, i): OwnFont => {
    const at = `look.fonts[${i}]`, f = mapping(v, at, ['file', 'licence', 'text'])
    const file = text1(f.file, `${at}.file`); if (!FONT.test(file)) bad(`${at}.file ${show(file)} must be a .woff2 file's name alone: it is read from the page's own folder`)
    const licence = oneOf(f.licence, FONT_LICENCES, `${at}.licence`)
    const text = text1(f.text, `${at}.text`); if (!TEXT.test(text)) bad(`${at}.text ${show(text)} must be a .txt file's name alone: the licence's own text, which goes out beside the font`)
    return { file, licence, text }
  })
  fonts.forEach((f, i) => { if (fonts.slice(0, i).some(x => x.file === f.file)) bad(`look.fonts: ${show(f.file)} is there twice`) })

  const subjects = top.subjects === undefined ? undefined : list(top.subjects, 'subjects').map((v, i): OwnSubject => {
    const at = `subjects[${i}]`, s = mapping(v, at, ['id', 'label', 'phrase', 'lead', 'ready'])
    const id = typeof s.id === 'string' ? s.id : bad(`${at}.id must be the library's own word for the subject, not ${show(s.id)}`)
    if (!ID.test(id) || id.length > 60) bad(`${at}.id ${show(id)} must be lowercase letters, digits and hyphens: it is part of the subject's address`)
    const label = line(s.label, `${at}.label`, 80), phrase = s.phrase === undefined ? label : line(s.phrase, `${at}.phrase`, 120)
    if (s.ready !== undefined && typeof s.ready !== 'boolean') bad(`${at}.ready ${show(s.ready)} must be true or false`)
    return { id, label, phrase, ...(s.lead !== undefined ? { lead: text1(s.lead, `${at}.lead`).trim() } : {}), ...(s.ready === false ? { ready: false as const } : {}) }
  })
  if (subjects && subjects.length > 50) bad('subjects: 50 at most')
  subjects?.forEach((s, i) => { if (subjects.slice(0, i).some(x => x.id === s.id)) bad(`subjects: ${show(s.id)} is there twice`) })

  if (top.opening !== undefined && top.opening !== 'subjects') bad(`opening ${show(top.opening)}: an own look opens with its headline, or with opening: subjects`)
  if (top.opening === 'subjects' && !subjects) bad('opening: subjects needs subjects: the ones the sentence is made of')
  if (top.opening === 'subjects' && top.sentence === undefined) bad('opening: subjects needs sentence: the words around the subjects (lead, between, last, end)')
  if (top.opening !== 'subjects' && top.sentence !== undefined) bad('sentence is drawn only with opening: subjects')
  let sentence: OwnSentence | undefined
  if (top.sentence !== undefined) {
    const s = mapping(top.sentence, 'sentence', ['lead', 'between', 'last', 'pair', 'end']), w = (k: string) => line(s[k], `sentence.${k}`, 200)
    sentence = { lead: w('lead'), between: w('between'), last: w('last'), ...(s.pair !== undefined ? { pair: w('pair') } : {}), end: w('end') }
  }
  let words: OwnWords | undefined
  if (top.words !== undefined) {
    const w = mapping(top.words, 'words', [...OWN_WORDS]); words = {}
    for (const k of OWN_WORDS) if (w[k] !== undefined) words[k] = line(w[k], `words.${k}`, 120)
  }
  return { look: { sheet, fonts }, ...(subjects ? { subjects } : {}), ...(sentence ? { sentence } : {}), ...(words ? { words } : {}) }
}
