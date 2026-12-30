/** The page-file words of an own look (0.5.0): `theme: own` with its sheet and fonts, its subjects, its sentence and its
 *  words. What the file says is read strictly, and none of it is read in a page of the six looks. Everything is invented. */
import { describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import { parseWallConfig } from '../../src/shape.ts'
import { publishedArrangement } from '../../src/arrangement.ts'
import { wallText } from '../../src/write.ts'

const FILE = `portal: 2
starter: library
theme: own
look: { sheet: look.css, fonts: [{ file: serif.woff2, licence: OFL-1.1, text: OFL-Serif.txt }] }
copy: { title: Tidepool, headline: What we keep., description: One person's library. }
publish: { url: "https://tidepool.example" }
subjects:
  - { id: funding, label: Funding what we share, phrase: funding what we share, lead: Ways to pay. }
  - { id: open-web, label: The open web, ready: false }
opening: subjects
sentence: { lead: I keep notes on, between: ",", last: ", and", pair: and, end: "." }
words: { ai_reviewed: "Drafted with AI, reviewed by me", sources: Fontes, known_tensions: What goes wrong }
boards:
  - { kind: cards, id: exploring, heading: Exploring, source: { list: [{ title: One, text: A line., href: "https://elsewhere.example/" }] } }
  - { kind: library, id: library, heading: Library, lead: All of it., source: { library: { own: true, limit: 50 } } }
audience: public
`
type Doc = Record<string, any>
const doc = (f: (d: Doc) => void): string => { const d = parse(FILE) as Doc; f(d); return stringify(d) }
const read = (text: string) => parseWallConfig(text, 'home')
const bad = (f: (d: Doc) => void, why: RegExp) => expect(() => read(doc(f))).toThrow(why)

describe('the file of a page with its own look', () => {
  it('is read: its sheet, fonts, subjects, sentence and words', () => {
    const w = read(FILE)
    expect(w.theme).toBe('own')
    expect(w.look).toEqual({ sheet: 'look.css', fonts: [{ file: 'serif.woff2', licence: 'OFL-1.1', text: 'OFL-Serif.txt' }] })
    expect(w.subjects).toEqual([{ id: 'funding', label: 'Funding what we share', phrase: 'funding what we share', lead: 'Ways to pay.' }, { id: 'open-web', label: 'The open web', phrase: 'The open web', ready: false }])
    expect(w.opening).toBe('subjects')
    expect(w.sentence).toEqual({ lead: 'I keep notes on', between: ',', last: ', and', pair: 'and', end: '.' })
    expect(w.words).toEqual({ ai_reviewed: 'Drafted with AI, reviewed by me', sources: 'Fontes', known_tensions: 'What goes wrong' })
    expect(w.boards.map(b => b.id)).toEqual(['exploring', 'library'])
  })
  it('a page needs only its sheet and a board', () => { expect(() => read(doc(d => { delete d.subjects; delete d.opening; delete d.sentence; delete d.words; delete d.look.fonts }))).not.toThrow() })
  it('is written back as it was read', () => { const w = read(FILE); expect(parseWallConfig(wallText(w), 'home')).toEqual(w) })

  it('the sheet and the fonts are files of the page\'s own folder, by their names alone', () => {
    bad(d => { delete d.look }, /look/)
    for (const s of ['../look.css', 'a/look.css', 'look.txt', '/look.css', 'https://elsewhere.example/look.css', '.css']) bad(d => { d.look.sheet = s }, /look\.sheet/)
    for (const s of ['../serif.woff2', 'serif.ttf', 'a/b.woff2']) bad(d => { d.look.fonts[0].file = s }, /look\.fonts\[0\]\.file/)
    bad(d => { d.look.fonts[0].text = '../OFL.txt' }, /look\.fonts\[0\]\.text/)
    bad(d => { delete d.look.fonts[0].licence }, /licence/)
    bad(d => { d.look.fonts[0].licence = 'All rights reserved' }, /OFL-1\.1, Apache-2\.0, MIT, CC0-1\.0/)
    bad(d => { d.look.fonts.push({ ...d.look.fonts[0] }) }, /twice/)
    bad(d => { d.look.script = 'a.js' }, /unknown key "script"/)
  })
  it('a subject has an id that is part of an address, once, and words', () => {
    for (const id of ['Funding', 'a b', '', '-a', 'a/b', 'ação']) bad(d => { d.subjects[0].id = id }, /subjects\[0\]\.id/)
    bad(d => { d.subjects[1].id = 'funding' }, /twice/)
    bad(d => { delete d.subjects[0].label }, /subjects\[0\]\.label/)
    bad(d => { d.subjects[1].ready = 'no' }, /subjects\[1\]\.ready/)
    bad(d => { d.subjects = [] }, /subjects/)
  })
  it('the opening as a sentence needs its subjects and its words', () => {
    bad(d => { delete d.subjects }, /opening: subjects/)
    bad(d => { delete d.sentence }, /sentence/)
    bad(d => { delete d.opening }, /sentence/)
    bad(d => { delete d.sentence.lead }, /sentence\.lead/)
    expect(read(doc(d => { delete d.sentence.pair })).sentence).toEqual({ lead: 'I keep notes on', between: ',', last: ', and', end: '.' })
  })
  it('words are only those the engine draws', () => { bad(d => { d.words.steward = 'x' }, /unknown key "steward"/); bad(d => { d.words.sources = '' }, /words\.sources/) })
  it('a board has an id of its own, once', () => { bad(d => { d.boards[1].id = 'exploring' }, /twice/); bad(d => { d.boards[1].id = 'A b' }, /boards\[1\]\.id/); bad(d => { d.boards[1].id = 'main' }, /boards\[1\]\.id/) })

  it('it draws four kinds of board, and a list item has a title, a text and an address', () => {
    bad(d => { d.boards[0].kind = 'globe' }, /library, cards, links, list/)
    bad(d => { d.boards.push({ ...d.boards[1], id: 'again' }) }, /one library/)
    bad(d => { d.boards[1].source.library.subjects = 5 }, /subjects/)
    bad(d => { d.boards[1].source = { library: { name: 'other', limit: 5 } } }, /own: true/)
    bad(d => { d.boards[0].source.list[0].read = '2026-12-01' }, /title, text and href/)
    bad(d => { d.boards[0].source.list[0].image = 'a.png' }, /title, text and href/)
    for (const k of ['variant', 'layer', 'page', 'way']) bad(d => { d.boards[0][k] = k === 'page' ? true : k === 'layer' ? 'member' : k === 'variant' ? 'cards' : 'x' }, /own look/)
  })
  it('what an own look does not draw is refused, never dropped in silence', () => {
    bad(d => { d.audience = 'members' }, /public/)
    bad(d => { d.mode = 'dark' }, /mode/)
    bad(d => { d.copy.eyebrow = 'x' }, /eyebrow/)
    bad(d => { d.copy.accent = 'keep' }, /accent/)
    bad(d => { d.about = 'did:plc:abcdefghijklmnopqrstuvwx'; d.shelves = [{ name: 'a', notes: [{ title: 'a', library: 'b', how: 'site', read: '2026-12-01' }] }] }, /shelves/)
  })
  it('none of it is read in another theme', () => {
    for (const k of ['look', 'subjects', 'sentence', 'words']) {
      const only = doc(d => { d.theme = 'linen'; d.boards = [{ kind: 'cards', source: { list: [{ title: 'One' }] } }]; delete d.opening; for (const x of ['look', 'subjects', 'sentence', 'words']) if (x !== k) delete d[x] })
      expect(() => read(only), k).toThrow(new RegExp(`${k}.*theme: own`))
    }
    bad(d => { d.theme = 'linen'; d.boards = [{ kind: 'cards', id: 'a', source: { list: [{ title: 'One' }] } }]; for (const x of ['look', 'subjects', 'sentence', 'words', 'opening']) delete d[x] }, /theme: own/)
  })
  it('the arrangement a page carries says nothing of its subjects, the ones held back least of all, nor of its own look', () => {
    const text = publishedArrangement(read(FILE)), a = parse(text) as Doc
    expect(text).not.toMatch(/funding|open-web|open web|look\.css|serif|^sentence:|Drafted|\bid:|theme: own/im)
    expect(['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']).toContain(a.theme)
    expect(() => parseWallConfig(text, 'home')).not.toThrow()
  })
})
