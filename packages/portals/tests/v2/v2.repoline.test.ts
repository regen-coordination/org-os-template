import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildLine, run, type Io } from '@org-os/portals/cli'
import { mkdtempSync } from './made.ts'

/** The quickstart's two --repo surprises (0.4.2 item 4, ruled by p7D on 18 Dec 2026): the line `new` prints quotes a --repo
 *  folder, so a path with a space, a quote or a dollar sign is the same folder when the line is run as printed; and the
 *  README says where a --repo starter's file is written, as `new` says the path it wrote and that nothing is committed. */
const ODD = "our dir/it's $HOME"
/** What a POSIX shell reads as the argument after --repo in a printed line. */
const repoOf = (line: string) => execFileSync('sh', ['-c', `set -- ${line.replace(/^portals build /, '')}; while [ "$#" -gt 0 ]; do if [ "$1" = --repo ]; then printf %s "$2"; fi; shift; done`], { encoding: 'utf8' })
const io = (cwd: string) => { const said = { out: [] as string[], err: [] as string[] }; const it: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd }; return { io: it, said } }

describe('a --repo folder in the line new prints', () => {
  it('is quoted, so that a shell reads it back as the same folder: a space, a quote and a dollar sign', () => {
    const { line } = buildLine('our-page', 'project', { repo: ODD })
    expect(repoOf(line)).toBe(ODD)
  })
  it('a plain folder stays as it was written', () => {
    expect(buildLine('our-page', 'project', { repo: 'our-org' }).line).toContain('--repo our-org ')
    expect(repoOf(buildLine('our-page', 'project', { repo: 'our-org' }).line)).toBe('our-org')
  })
  it('new writes the file into the --repo folder, says that path and that nothing is committed, and its line reads that folder', async () => {
    const here = mkdtempSync(join(tmpdir(), 'portals-repoline-')), repo = join(here, ODD)
    mkdirSync(join(repo, 'data'), { recursive: true })
    const { io: o, said } = io(here)
    expect(await run(['new', 'our-page', '--starter', 'project', '--repo', ODD], o)).toBe(0)
    const file = join(repo, 'portals', 'our-page.yaml')
    expect(existsSync(file)).toBe(true)
    // said from where the command ran, the --repo folder as it was given
    expect(said.out).toContain(`wrote ${join(ODD, 'portals', 'our-page.yaml')}: nothing is committed`)
    const line = said.out[said.out.indexOf('build it with:') + 1]!.trim()
    expect(repoOf(line)).toBe(ODD)
  })
  it('the README says where a --repo starter\'s file is written', () => {
    const readme = readFileSync(new URL('../../README.dist.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(readme).toContain('with `--repo <folder>`, in that folder: `<folder>/portals/our-page.yaml`')
    expect(readme).toContain('says the path it wrote and that nothing is committed')
  })
})
