import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** 9b (DESIGN-the-engine-moves, amended 16 Dec 2026, 02:48Z): the engine reaches the show rule through one seam file,
 *  src/showRule.ts, the only file of the engine's source that imports a path leaving the engine's folder. The switch to a
 *  name then happens once, in that file, when a registry exists. */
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

describe('the engine reaches the show rule through one seam', () => {
  it('exactly one source file imports a path that leaves the engine\'s folder: src/showRule.ts, and only into the show rule', () => {
    const out = leaving()
    expect([...new Set(out.map(l => l.split(':')[0]))]).toEqual(['src/showRule.ts'])
    expect(out.every(l => /: \.\.\/\.\.\/show-rule\/src\/[a-z-]+\.mjs$/.test(l))).toBe(true)
  })
})
