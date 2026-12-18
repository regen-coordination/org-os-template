import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { openIndex } from '../../src/sources/index.ts'
import { listFiles } from '../../src/site.ts'
import { sampleFiles } from '../../scripts/sample-snapshot.mjs'
import { SAMPLE_SNAPSHOT_SHA256 } from '../../src/indexMade.ts'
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
    // the command reads the snapshot's age by its own clock: years after the sample was made, it is still taken (swarm F3, 2)
    o.now = () => new Date(LATER).toISOString()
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
    // the build must happen for the check to mean anything (swarm F3, 1): Marsh Hall is left out, the rest is drawn
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json', '--index', SAMPLE, '--preview'], o)).toBe(0)
    expect(all(join(d, 'out', 'site'))).toContain('Kelp Commons')
    expect(all(join(d, 'out', 'site'))).not.toContain('Marsh Hall')
  })
  it('its ties are the index\'s states, as the index writes them (0.4.2): two groups both name each other, one names another alone', () => {
    const ties = openIndex(SAMPLE, { now: Date.parse('2026-12-18T00:00:00Z') })('map', { limit: 50 }).filter(i => i.caption === 'edge').map(i => [i.title, i.text, i.meta])
    expect(ties).toEqual([['Kelp Commons', 'Brine Co-op', 'both published'], ['Reed Library', 'Marsh Hall', 'one side published']])
  })
  it('the exemption is the shipped sample\'s alone, by the sha256 of its snapshot.json (SWARM F3, RULED)', () => {
    expect(createHash('sha256').update(readFileSync(join(SAMPLE, 'snapshot.json'))).digest('hex')).toBe(SAMPLE_SNAPSHOT_SHA256)
  })
  it('a snapshot marked sample by hand is held to 14 days, in a preview too, and says why', () => {
    const marked = mkdtempSync(join(tmpdir(), 'portals-marked-')); cpSync(SAMPLE, marked, { recursive: true })
    const meta = JSON.parse(readFileSync(join(marked, 'snapshot.json'), 'utf8')); meta.accounts = meta.accounts.slice(1)
    writeFileSync(join(marked, 'snapshot.json'), JSON.stringify(meta))
    expect(meta.sample).toBe(true)
    const ix = openIndex(marked, { now: LATER })
    expect(ix.sample).toBeUndefined()
    expect(() => ix.certified?.('groups', 10)).toThrow(/days old; at most 14\. It says it is a sample, but it is not this package's sample, so its age is asked as any snapshot's/)
  })
})
