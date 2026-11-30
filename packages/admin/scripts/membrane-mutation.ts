/** The mutation check (spec 2026-11-27 §3.4, test 3): the membrane must be what keeps private items off a page.
 *  In a temporary copy of packages/admin (never the working tree), the one projection line in
 *  server/portal/v2/membrane.ts is replaced with `return raw`; the hostile config suite must then fail. Exits 0
 *  when it does (the membrane is load-bearing), 1 when it still passes (the suite tests nothing), 2 on a setup
 *  fault. Run once per change to the membrane module: `npx tsx scripts/membrane-mutation.ts`. */
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const admin = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LINE = 'return RULES[why](raw) // MEMBRANE: the one projection'
const SUITE = 'tests/portal/v2.hostile.test.ts'

export function mutate(source: string): string {
  if (source.split(LINE).length !== 2) throw new Error(`membrane.ts holds the projection line ${JSON.stringify(LINE)} not exactly once`)
  return source.replace(LINE, 'return raw as object // MEMBRANE: removed by the mutation check')
}

function main(): number {
  const root = mkdtempSync(join(tmpdir(), 'org-os-membrane-mutation-'))
  try {
    const copy = join(root, 'packages', 'admin')
    mkdirSync(copy, { recursive: true })
    // the whole package as it stands, but its installed modules (linked below) and its build output
    for (const p of readdirSync(admin)) {
      if (p === 'node_modules' || p === 'dist' || p.startsWith('.')) continue
      cpSync(join(admin, p), join(copy, p), { recursive: true, filter: s => !/\/node_modules(\/|$)/.test(s) && !/\/app\/dist(\/|$)/.test(s) })
    }
    symlinkSync(join(admin, 'node_modules'), join(copy, 'node_modules'))
    if (existsSync(join(admin, '..', '..', 'node_modules'))) symlinkSync(join(admin, '..', '..', 'node_modules'), join(root, 'node_modules'))
    const file = join(copy, 'server', 'portal', 'v2', 'membrane.ts')
    writeFileSync(file, mutate(readFileSync(file, 'utf8')))
    const r = spawnSync('npx', ['vitest', 'run', SUITE], { cwd: copy, encoding: 'utf8', env: { ...process.env, CI: '1' } })
    const out = `${r.stdout}\n${r.stderr}`
    const tests = /Tests\s+(.*)/.exec(out)?.[1]?.trim() ?? 'no count'
    if (r.status === 0) { console.log(`membrane mutation: the hostile suite still PASSES with the projection removed (${tests}): it tests nothing`); return 1 }
    if (!/failed/.test(tests)) { console.log(`membrane mutation: the suite did not run (${tests})\n${out.slice(-2000)}`); return 2 }
    console.log(`membrane mutation: with the projection removed the hostile suite FAILS, as it must (${tests})`)
    return 0
  } finally { rmSync(root, { recursive: true, force: true }) }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main())
