/** The boards library held to the model (boards library, step 4): a kind, a variant or a source the engine has and the
 *  library does not say, or the other way round, fails here; and docs/BOARDS.md is the one the library's data writes,
 *  never written by hand. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boardsDoc, BOARDS_DOC } from '../../gallery/doc.ts'
import { libraryOf, readLibrary } from '../../gallery/build.ts'
import { BOARD_KINDS, LOOK_THEMES, variantsOf, type BoardKind } from '../../src/model.ts'
import { SOURCE_KINDS, SOURCES_OF } from '../../src/shape.ts'

const text = readFileSync(new URL('../../gallery/boards.yaml', import.meta.url), 'utf8')
const lib = readLibrary()

describe('the library and the model', () => {
  it('has every kind of the model once, and no other', () => {
    expect(lib.families.flatMap(f => f.kinds).sort()).toEqual([...BOARD_KINDS].sort())
    expect(Object.keys(lib.boards).sort()).toEqual([...BOARD_KINDS].sort())
  })

  it('refuses a file with a kind missing, a kind the model has not, or a kind twice', () => {
    expect(() => readLibrary(text.replace('kinds: [runs]', 'kinds: []'))).toThrow(/missing: runs/)
    expect(() => readLibrary(text.replace('kinds: [runs]', 'kinds: [runs, sundial]'))).toThrow(/not a kind: sundial/)
    expect(() => readLibrary(text.replace('kinds: [runs]', 'kinds: [runs, map]'))).toThrow(/twice: map/)
  })

  it('says, of each kind, every source the engine lets it read, and none it does not', () => {
    for (const kind of BOARD_KINDS) expect(lib.boards[kind]!.reads.map(r => r.source).sort(), kind).toEqual([...SOURCES_OF[kind]].sort())
    expect([...new Set(Object.values(lib.boards).flatMap(b => b.reads.map(r => r.source)))].sort()).toEqual([...SOURCE_KINDS].sort())
  })

  it('gives each kind, in each look, the engine\'s variants, the first the one it opens with', () => {
    const kinds = libraryOf(lib, [...LOOK_THEMES])
    for (const k of kinds) for (const look of LOOK_THEMES) expect(k.variants[look], `${k.kind} ${look}`).toEqual([...variantsOf(k.kind as BoardKind, look)])
  })
})

describe('docs/BOARDS.md', () => {
  it('is the one the library\'s data writes (npm run gallery:doc)', () => {
    expect(readFileSync(BOARDS_DOC, 'utf8')).toBe(boardsDoc())
  })

  it('names every kind, each of its sources and each of its variants', () => {
    const doc = boardsDoc()
    for (const kind of BOARD_KINDS) {
      const section = doc.split(`\n### `).find(s => s.split('\n')[0]!.includes(`— \`${kind}\``))
      expect(section, kind).toBeDefined()
      for (const s of SOURCES_OF[kind]) expect(section, `${kind}: ${s}`).toContain(`\`${s}\``)
      for (const look of LOOK_THEMES) for (const v of variantsOf(kind, look)) expect(section, `${kind}: ${v}`).toContain(v)
    }
  })
})

describe('docs/ADDING-A-BOARD.md', () => {
  const page = readFileSync(new URL('../../docs/ADDING-A-BOARD.md', import.meta.url), 'utf8')
  const at = (rel: string) => new URL(`../../${rel}`, import.meta.url)

  it('names only files that are there', () => {
    const named = [...page.matchAll(/`((?:src|tests|gallery|starters|docs)\/[^`<>\s]+)`/g)].map(m => m[1]!)
    expect(named.length).toBeGreaterThan(10)
    for (const rel of named) expect(existsSync(at(rel)), rel).toBe(true)
  })

  it('points to each name in the file that holds it', () => {
    const where: Record<string, string> = {
      BOARD_KINDS: 'src/model.ts', VARIANTS_OF: 'src/model.ts', LOOK_VARIANTS: 'src/model.ts', Why: 'src/model.ts',
      SOURCES_OF: 'src/shape.ts', ACCOUNT_READS: 'src/shape.ts', PAGED: 'src/shape.ts', MEMBER_KINDS: 'src/shape.ts',
      headings: 'src/words.ts', RULES_IN: 'src/membrane.ts', admit: 'src/membrane.ts',
      WRITTEN_SOURCES: 'src/wallCore.ts', noteMayShow: 'src/wallCore.ts', TEXT_FIRST: 'src/page/WallPage.tsx',
    }
    for (const [name, rel] of Object.entries(where)) {
      expect(page, name).toContain(`\`${name}\``)
      expect(readFileSync(at(rel), 'utf8'), `${name} in ${rel}`).toMatch(new RegExp(`\\b${name}\\b`))
    }
  })
})
