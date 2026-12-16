import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

/** What a module imports that a browser has not: a `node:` module, the `Buffer` or `process` globals, and a bare import of
 *  a Node builtin. Each module reachable from the entries by a value import (an `import type` carries nothing at run time)
 *  is read; the answer names the module and the way it was reached. */
export function nodeReached(root: string, entries: string[]): { reached: string[]; tainted: string[] } {
  const seen = new Map<string, string | null>(), out: string[] = []
  const todo: [string, string | null][] = entries.map(e => [resolve(root, e), null])
  const specs = (t: string) => [
    ...[...t.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[\s\S]*?\sfrom\s*)?['"]([^'"\n]+)['"]/g)].map(m => m[1]!),
    ...[...t.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]!),
  ]
  const BUILTIN = /^(fs|path|os|crypto|url|child_process|module|stream|buffer|util|net|http|https|zlib|worker_threads|process)(\/|$)/
  while (todo.length) {
    const [f, from] = todo.pop()!
    if (seen.has(f)) continue
    seen.set(f, from)
    const text = readFileSync(f, 'utf8'), bad: string[] = []
    for (const s of specs(text)) {
      if (s.startsWith('node:') || BUILTIN.test(s)) bad.push(s)
      else if (s.startsWith('.')) { const p = resolve(dirname(f), s); if (existsSync(p)) todo.push([p, f]) }
    }
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''")
    if (/\bBuffer\b/.test(code)) bad.push('Buffer')
    if (/\bprocess\s*\./.test(code)) bad.push('process')
    if (bad.length) { const way: string[] = []; for (let x: string | null | undefined = f; x; x = seen.get(x)) way.unshift(relative(root, x)); out.push(`${[...new Set(bad)].join(', ')}: ${way.join(' > ')}`) }
  }
  return { reached: [...seen.keys()].map(f => relative(root, f)).sort(), tainted: out.sort() }
}
