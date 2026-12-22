import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { wallText } from '@org-os/portals/write'
import { checkDraft, openDraft } from '../../server/portal/v2/screen.ts'
import { mkdtempSync } from './made.ts'

/** The Hub's save and every key a portal file's top holds (0.4.2, cold read 042c S1/S2, ruled by p7D on 18 Dec 2026): a key
 *  the reader takes is written back under its own name, so a file holding it can be saved; and a key the screen does not
 *  set is held, so a draft that lacks it or changes it is refused in a sentence, never written without it. The screen
 *  sets copy, theme, opening, leave_off and the boards; the rest are the file's. Every name and address is invented. */
const DID = `did:plc:${'filekeys'.padEnd(24, 'a')}`
const HEAD = `portal: 2\nstarter: network\nabout: "${DID}"\ntheme: linen\ncopy: { title: A commons, headline: H. }\npublish: { url: "https://commons.example/" }\n`
const BOARDS = 'boards:\n  - kind: cards\n    heading: Organisations\n    source: { list: [{ title: Alder Group, text: "Its own words.", href: "https://alder.example/" }] }\n'
// each top key the screen does not set, as the file says it, and as the reader gives it
const KEYS: [string, string, string, unknown, unknown][] = [
  ['own_amounts', 'own_amounts: preview\n', 'ownAmounts', 'preview', undefined],
  ['workings', 'workings: false\n', 'workings', false, undefined],
  ['mode', 'mode: dark\n', 'mode', 'dark', 'light'],
  ['lang', 'lang: en\n', 'lang', 'en', undefined],
  ['listed', 'listed: false\n', 'listed', false, true],
  ['began_from', 'began_from: "https://older.example/"\n', 'beganFrom', 'https://older.example/', 'https://other.example/'],
  ['publication', `publication: "at://${DID}/site.standard.publication/3abcdefghijkl"\n`, 'publication', `at://${DID}/site.standard.publication/3abcdefghijkl`, `at://${DID}/site.standard.publication/3abcdefghijkm`],
]
function repo(file: string) { const r = mkdtempSync(join(tmpdir(), 'portal-fk-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'c.yaml'), file); return r }

describe('every key of a portal file\'s top survives the Hub\'s save', () => {
  it('the engine writes each back under its own name, all at once, and reads it back as made', () => {
    const c = parseWallConfig(HEAD + KEYS.map(k => k[1]).join('') + BOARDS, 'c')
    const text = wallText(c)
    for (const [key] of KEYS) expect(text).toMatch(new RegExp(`^${key}:`, 'm'))
    expect(text).not.toMatch(/^ownAmounts:|^beganFrom:/m)
    expect(parseWallConfig(text, 'c')).toEqual(c)
  })
  for (const [key, line, field, value, other] of KEYS) {
    it(`${key}: a file holding it, opened and saved with another field changed, still holds it`, () => {
      const r = repo(HEAD + line + BOARDS), d = openDraft(r, 'c')
      const saved = checkDraft(r, 'c', { ...d.wall, copy: { ...d.wall.copy, title: 'A commons, renamed' } })
      const back = parseWallConfig(saved.text, 'c') as unknown as Record<string, unknown>
      expect(back[field]).toEqual(value)
      expect(back.copy).toMatchObject({ title: 'A commons, renamed' })
    })
    it(`${key}: a draft that lacks it, or changes it, is refused: it is changed in the file, not on this screen`, () => {
      const r = repo(HEAD + line + BOARDS), d = openDraft(r, 'c')
      const { [field]: _gone, ...without } = d.wall as unknown as Record<string, unknown>
      expect(() => checkDraft(r, 'c', without)).toThrow('is changed in the file, not on this screen')
      if (other !== undefined) expect(() => checkDraft(r, 'c', { ...d.wall, [field]: other })).toThrow('is changed in the file, not on this screen')
    })
  }
})
