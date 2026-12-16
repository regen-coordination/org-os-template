import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nodeReached } from './graph.ts'
import { mkdtempSync } from './made.ts'
import { tmpdir } from 'node:os'
import { starterText } from '../../src/new.ts'

/** 0.2.0, the browser entry (BRIEF-engine-0.2.0-browser.md): a page is drawn in a browser from the published package.
 *  Nothing a browser reaches may import a Node module or use a Node global. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

describe('the draw path reaches nothing of Node (items 1–4)', () => {
  it('the file read, the wall assembled, the page drawn, the names checked: no node: module, no Buffer, no process', () => {
    const { reached, tainted } = nodeReached(ROOT, ['src/shape.ts', 'src/wallCore.ts', 'src/page/draw.ts', 'src/words.ts', 'src/nameRules.ts', 'src/errors.ts'])
    expect(tainted).toEqual([])
    expect(reached).toEqual(expect.arrayContaining(['src/wallCore.ts', 'src/sources/account.ts', 'src/membrane.ts']))
  })

  it('the browser entry, whole: everything it reaches, the reader too (item 5)', () => {
    const { reached, tainted } = nodeReached(ROOT, ['src/browser.ts'])
    expect(tainted).toEqual([])
    expect(reached).toEqual(expect.arrayContaining(['src/browserReader.ts', 'src/readerOf.ts', 'src/wallCore.ts', 'src/page/draw.ts']))
    expect(reached).not.toContain('src/reader.ts')
    expect(reached).not.toContain('src/disk.ts')
  })

  it('the walk is not blind: the Node entry is caught', () => {
    expect(nodeReached(ROOT, ['src/wall.ts']).tainted.join('\n')).toMatch(/node:fs.*src\/disk\.ts/)
  })
})

describe('what a page needs that is not code, through the exports (items 6 and 8)', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { exports: Record<string, string> }
  const filesOf = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap(f => statSync(join(ROOT, dir, f)).isDirectory() ? filesOf(join(dir, f)) : [join(dir, f)])

  it('every file of assets/ (the stylesheets, the globe, each font and its licence) and of starters/ is exported by its own path', () => {
    const files = [...filesOf('assets'), ...filesOf('starters')].map(f => `./${f}`).sort()
    expect(files.length).toBeGreaterThan(20)
    for (const f of files) expect(pkg.exports[f], f).toBe(f)
  })

  it('a starter is filled in a browser as new fills it on disk: the same text for every starter, and for a group drawn from an account', async () => {
    const browser = await import('../../src/browser.ts') as Record<string, unknown>
    const fill = browser.fillStarter as (text: string, name: string, account?: string) => string
    const fileOf = browser.starterFileOf as (starter: string, account?: string) => string
    const repo = mkdtempSync(join(tmpdir(), 'starters-'))
    const cases: [string, string | undefined][] = [['project', undefined], ['group', undefined], ['network', undefined], ['collection', undefined], ['library', undefined], ['group', 'did:plc:abcdefghijklmnopqrstuvwx']]
    for (const [starter, account] of cases) {
      const file = fileOf(starter, account)
      expect(pkg.exports[`./starters/${file}`], file).toBe(`./starters/${file}`)
      expect(fill(readFileSync(join(ROOT, 'starters', file), 'utf8'), 'tide-pool', account), `${starter} ${account ?? ''}`).toBe(starterText(repo, 'tide-pool', starter, account).text)
    }
    expect(() => fileOf('library', 'did:plc:abcdefghijklmnopqrstuvwx')).toThrow(/only the group starter is drawn from an account/)
    expect(() => fileOf('group', 'someone')).toThrow(/an account is a DID/)
    expect(() => fileOf('poster')).toThrow()
  })
})
