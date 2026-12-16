import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { INDEX_MADE, openIndex } from '../../src/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** The commons pilot (p7D, 16 Dec 2026): the README and the refusal for a missing index named two different commands, in
 *  a place neither runs. Both now say the one sentence: the portals repository's root, index:rebuild, then index:snapshot. */
describe('where an index is made, said one way', () => {
  it('the refusal for a missing index and the README say the same sentence', () => {
    expect(INDEX_MADE).toBe("in the portals repository, at its root, `npm run index:rebuild` makes the network's index and `npm run index:snapshot` then a snapshot of it")
    expect(() => openIndex(mkdtempSync(join(tmpdir(), 'portals-noindex-')))).toThrow(INDEX_MADE)
    const readme = readFileSync(join(import.meta.dirname, '..', '..', 'README.dist.md'), 'utf8').replace(/\s+/g, ' ')
    expect(readme).toContain(INDEX_MADE)
    expect(readme).not.toMatch(/in its `index\/` folder/)
  })
})
