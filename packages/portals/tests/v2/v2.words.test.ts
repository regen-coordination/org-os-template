import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { transformWithEsbuild } from 'vite'
import { parseWallConfig } from '@org-os/portals/shape'
import { LANGS, WORDS, wordsOf } from '@org-os/portals/words'
import { DEFAULT_HEADINGS, FROM_A_TEST } from '@org-os/portals/model'

/** The language step (line d; p7D 15 Dec 2026, 06:09 UTC): the engine's words are in one module, a file picks them with
 *  `lang`, and a language it has none in is refused by name. Everything here is invented. */
const file = (top = '') => parseWallConfig(`portal: 2\nstarter: project\ntheme: linen\n${top}copy: { title: T, headline: H. }\nboards:\n  - { kind: links, source: { list: [{ title: A, href: "https://a.example" }] } }\n`, 'x')

describe('a portal file\'s language', () => {
  it('lang: en is read, and kept', () => { expect(file('lang: en\n').lang).toBe('en') })
  it('none named is English, and the file says nothing of it', () => { expect(file()).not.toHaveProperty('lang'); expect(wordsOf(undefined)).toBe(WORDS.en) })
  it('one the engine has no words in is refused, naming it and the languages it has', () => {
    expect(() => file('lang: pt\n')).toThrow(`lang "pt": the engine has no words in it yet; it has ${LANGS.join(', ')}`)
    expect(() => file('lang: 7\n')).toThrow('lang')
    expect(() => wordsOf('pt')).toThrow('"pt"')
  })
  it('the model\'s headings and the test account\'s words are the English entry\'s, for their importers', () => {
    expect(DEFAULT_HEADINGS).toBe(WORDS.en.headings); expect(FROM_A_TEST).toBe(WORDS.en.fromATest)
  })
})

/** What is not a word, though it is a literal in a page's code, each with why. */
const NOT_WORDS: Record<string, string> = {
  currentColor: 'an SVG paint value',
  Escape: 'the name of a key, compared with the one pressed',
}
/** The literals a page's source still names, after its JSX is made into calls (so a text between tags is a literal too):
 *  those with a capitalised word or two plain words in them, but a class name and what NOT_WORDS lists. */
async function wordsIn(path: string): Promise<string[]> {
  const { code } = await transformWithEsbuild(readFileSync(new URL(path, import.meta.url), 'utf8'), path, { loader: 'tsx', jsx: 'automatic', legalComments: 'none' })
  const body = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^import .*$/gm, '')
  const found: string[] = []
  for (const m of body.matchAll(/(className:\s*)?(?:"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g)) {
    if (m[1]) continue
    const pieces = m[2] !== undefined ? [m[2]] : m[3]!.split(/\$\{[^}]*\}/)
    for (const p of pieces) if (!Object.hasOwn(NOT_WORDS, p) && (/[A-Z][a-z]/.test(p) || p.split(/\s+/).filter(t => /^[A-Za-z]{2,}$/.test(t)).length >= 2)) found.push(p)
  }
  return found
}

describe('every word a page draws is in words.ts', () => {
  it.each(['../../src/page/WallPage.tsx', '../../src/page/PortalTop.tsx', '../../src/page/words.tsx'])('%s names none of its own', async path => {
    expect(await wordsIn(path)).toEqual([])
  })
  it('and the check finds one that is put back', async () => {
    const { code } = await transformWithEsbuild('export const W = () => <b className="wall-x">Waiting</b>', 'x.tsx', { loader: 'tsx', jsx: 'automatic' })
    expect(code).toContain('"Waiting"'); expect(code).toContain('"wall-x"')
  })
})

describe('the list of the words (docs/PORTAL-WORDS.md)', () => {
  const list = readFileSync(new URL('../../../../docs/PORTAL-WORDS.md', import.meta.url), 'utf8')
  const names = (v: unknown, path: string): string[] => typeof v === 'string' || typeof v === 'function' ? [path] : Array.isArray(v) ? v.flatMap((x, i) => names(x, `${path}.${i}`)) : Object.entries(v as object).flatMap(([k, x]) => names(x, path ? `${path}.${k}` : k))
  it('names every one of the English entry\'s, each on a line of its own', () => {
    const missing = names(WORDS.en, '').filter(n => !list.includes(`| \`${n}\` |`))
    expect(missing).toEqual([])
  })
})
