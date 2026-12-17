import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** 0.4.0, GATE.md's proofs: every module of the build path is read, and one that writes a file (writeFileSync, cpSync,
 *  appendFileSync, renameSync, mkdirSync, unlinkSync) outside the list below fails this test by its name, so a new writer
 *  is a decision. The list is exact: a module that stops writing leaves it too. Each says why it may write. */
const PACKAGES = fileURLToPath(new URL('../../..', import.meta.url))
const WRITES = /\b(writeFileSync|cpSync|appendFileSync|renameSync|mkdirSync|unlinkSync)\(/
const MAY_WRITE: Record<string, string> = {
  'portals/src/gateWrite.ts': 'the gate\'s own write: the whole set, after the gate, into a fresh folder moved into place in one move',
  'portals/src/new.ts': 'one portal file: the group\'s own words, not a built page',
  'portals/src/beginFrom.ts': 'one portal file: the group\'s own words, not a built page',
  'portals/src/tile/snapshot.ts': 'a tile, after its command gated what it packs, into a fresh folder moved into place in one move',
  'portals/src/build.ts': 'the Hub\'s build of a look, into the fresh folder the Hub\'s gate reads before any of it is moved into place',
  'portals/src/site.ts': 'the Hub\'s build of a look, into the fresh folder the Hub\'s gate reads before any of it is moved into place',
  'portals/src/look.ts': 'the Hub\'s build of a look, into the fresh folder the Hub\'s gate reads before any of it is moved into place',
  'admin/server/portal/site.ts': 'every Hub build, into a fresh folder its gate reads before the one move into out',
  'admin/server/portal/v2/targets/githubPages.ts': 'the GitHub Pages stage, into a fresh folder its gate reads before the one move',
  'admin/server/portal/v2/screenBuild.ts': 'the screen keeps a build the dry run already gated: its page, its zip and its marker',
  'admin/server/portal/v2/leaveOffList.ts': 'the keeper\'s leave-off list: the keeper\'s own words, not a built page',
}
const walk = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|mts|mjs)$/.test(n) ? [p] : [] })

describe('no module of the build path writes a file outside the gate, but those named', () => {
  it('the modules that write are exactly the list, each with its reason', () => {
    const modules = [...walk(join(PACKAGES, 'portals', 'src')), ...walk(join(PACKAGES, 'admin', 'server', 'portal')), join(PACKAGES, 'admin', 'scripts', 'portal.ts')]
    const writing = modules.filter(p => readFileSync(p, 'utf8').split('\n').some(l => WRITES.test(l))).map(p => relative(PACKAGES, p)).sort()
    expect(writing).toEqual(Object.keys(MAY_WRITE).sort())
  })
})
