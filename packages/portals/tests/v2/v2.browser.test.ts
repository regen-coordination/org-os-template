import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nodeReached } from './graph.ts'

/** 0.2.0, the browser entry (BRIEF-engine-0.2.0-browser.md): a page is drawn in a browser from the published package.
 *  Nothing a browser reaches may import a Node module or use a Node global. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

describe('the draw path reaches nothing of Node (items 1–4)', () => {
  it('the file read, the wall assembled, the page drawn, the names checked: no node: module, no Buffer, no process', () => {
    const { reached, tainted } = nodeReached(ROOT, ['src/shape.ts', 'src/wallCore.ts', 'src/page/draw.ts', 'src/words.ts', 'src/nameRules.ts', 'src/errors.ts'])
    expect(tainted).toEqual([])
    expect(reached).toEqual(expect.arrayContaining(['src/wallCore.ts', 'src/sources/account.ts', 'src/membrane.ts']))
  })
})
