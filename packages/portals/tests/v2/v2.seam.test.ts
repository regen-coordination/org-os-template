import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** 9b (DESIGN-the-engine-moves, amended 16 Dec 2026, 02:48Z): the engine reaches the show rule through one seam file,
 *  src/showRule.ts, the only file of the engine's source that imports a path leaving the engine's folder. The switch to a
 *  name then happens once, in that file, when a registry exists. The portals command added the second and last (P1,
 *  portals 0.1.0): src/core.ts, into the shared AT Proto core, for the command's own account reader. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
function leaving(): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(tsx?|mjs|js)$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g))
        if (m[1]!.startsWith('.') && !resolve(dirname(p), m[1]!).startsWith(ROOT + sep)) out.push(`${relative(ROOT, p)}: ${m[1]}`)
    }
  }
  walk(join(ROOT, 'src'))
  return out
}

describe('the engine reaches the show rule and the core through one seam each', () => {
  it('exactly two source files import a path that leaves the engine\'s folder: src/showRule.ts into the show rule, src/core.ts into the core', () => {
    const out = leaving()
    expect([...new Set(out.map(l => l.split(':')[0]))].sort()).toEqual(['src/core.ts', 'src/showRule.ts'])
    expect(out.filter(l => l.startsWith('src/showRule.ts:')).every(l => /: \.\.\/\.\.\/show-rule\/src\/[a-z-]+\.mjs$/.test(l))).toBe(true)
    expect(out.filter(l => l.startsWith('src/core.ts:'))).toEqual(['src/core.ts: ../../atproto-core/src/reader.mjs'])
  })
})
