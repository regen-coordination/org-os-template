import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { openIndex } from '../../src/sources/index.ts'
import { listFiles } from '../../src/site.ts'
import { sampleFiles } from '../../scripts/sample-snapshot.mjs'
import { mkdtempSync } from './made.ts'

/** 0.4.1, item I (p7D, 17 Dec 2026): the invented sample snapshot the package ships at samples/snapshot/. Marked
 *  `sample: true`: taken in a preview only, its age not asked; a public build refuses it, whatever else is given. */
const SAMPLE = join(import.meta.dirname, '..', '..', 'samples', 'snapshot')
const LATER = Date.parse('2031-06-01T00:00:00Z')
const io = (cwd: string) => { const said = { out: [] as string[], err: [] as string[] }; const it: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd, now: () => '2026-12-17T00:00:00.000Z' }; return { io: it, said } }
const folder = async () => {
  const d = mkdtempSync(join(tmpdir(), 'portals-sample-'))
  expect(await run(['new', 'tidepool', '--starter', 'network'], io(d).io)).toBe(0)
  writeFileSync(join(d, 'names.txt'), ''); writeFileSync(join(d, 'off.json'), JSON.stringify({ dids: [], sites: [] }))
  return d
}
const pages = (out: string) => listFiles(out).filter(f => f.endsWith('.html')).map(f => readFileSync(join(out, f), 'utf8'))
const all = (out: string) => listFiles(out).map(f => readFileSync(join(out, f), 'utf8')).join('\n')

describe('the sample snapshot', () => {
  it('is made by its script, never written twice: the folder is exactly what the script makes', () => {
    const made = sampleFiles() as Record<string, string>
    expect(listFiles(SAMPLE).sort()).toEqual(Object.keys(made).sort())
    for (const [p, t] of Object.entries(made)) expect(readFileSync(join(SAMPLE, p), 'utf8'), p).toBe(t)
  })
  it('(2) every address in it is on a reserved name (.example)', () => {
    const hosts = listFiles(SAMPLE).flatMap(f => [...readFileSync(join(SAMPLE, f), 'utf8').matchAll(/https?:\/\/([^/"\s]+)/g)].map(m => m[1]!))
    expect(hosts.length).toBeGreaterThan(0)
    expect(hosts.filter(h => !h.endsWith('.example'))).toEqual([])
  })
  it('(1) is taken in a preview, its age not asked; an unmarked copy keeps the 14-day rule, in a preview too', () => {
    expect(openIndex(SAMPLE, { now: LATER }).sample).toBe(true)
    expect(() => openIndex(SAMPLE, { now: LATER }).certified?.('groups', 10)).not.toThrow()
    const plain = mkdtempSync(join(tmpdir(), 'portals-plain-')); cpSync(SAMPLE, plain, { recursive: true })
    const meta = JSON.parse(readFileSync(join(plain, 'snapshot.json'), 'utf8')); delete meta.sample
    writeFileSync(join(plain, 'snapshot.json'), JSON.stringify(meta))
    const ix = openIndex(plain, { now: LATER })
    expect(ix.sample).toBeUndefined()
    expect(() => ix.certified?.('groups', 10)).toThrow(/days old; at most 14/)
  })
  it('(3) a preview of the network starter draws from it, every page carrying the preview\'s own mark once, nothing extra', async () => {
    const d = await folder(), { io: o, said } = io(d)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json', '--index', SAMPLE, '--preview'], o), said.err.join('\n')).toBe(0)
    const out = join(d, 'out', 'site')
    expect(all(out)).toContain('Kelp Commons')
    for (const html of pages(out)) expect(html.split('wall-preview-mark').length - 1).toBe(1)
    expect(all(out)).not.toMatch(/\bsample\b/i)
  })
  it('(1) a public build refuses it in one sentence, whatever else is given, and writes nothing', async () => {
    const d = await folder(), { io: o, said } = io(d)
    const f = join(d, 'portals', 'tidepool.yaml'); writeFileSync(f, readFileSync(f, 'utf8').replace('# leave_off: "https://…"', 'leave_off: "https://tidepool.example/leave-off"'))
    expect(readFileSync(f, 'utf8')).toContain('leave_off: "https://tidepool.example/leave-off"')
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json', '--index', SAMPLE], o)).toBe(1)
    expect(said.err.join('\n')).toContain('is a sample: it shows how a page looks, in a preview; a public page is built from the network\'s own snapshot')
    expect(existsSync(join(d, 'out'))).toBe(false)
  })
  it('(2) the names check runs over it like any other: a listed name from it is in no file of the preview', async () => {
    const d = await folder(); writeFileSync(join(d, 'names.txt'), 'Marsh Hall\n')
    const { io: o } = io(d)
    await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json', '--index', SAMPLE, '--preview'], o)
    if (existsSync(join(d, 'out', 'site'))) expect(all(join(d, 'out', 'site'))).not.toContain('Marsh Hall')
  })
})
