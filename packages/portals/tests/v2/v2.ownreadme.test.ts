/** The README's words on a page with its own look, held to what the engine draws (0.5.0): its example is a file the engine
 *  reads and builds, and its contract names every class and data attribute a page has, and none that no page has. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { FONT_LICENCES, OWN_WORDS } from '../../src/ownFile.ts'
import { built, ROOT } from './ownLibrary.ts'

const readme = readFileSync(join(ROOT, 'README.dist.md'), 'utf8')
const section = readme.slice(readme.indexOf('## A page with its own look'), readme.indexOf('## What the command refuses'))
const contract = section.slice(section.indexOf('### What your sheet may rely on'))
const example = /```yaml\n([\s\S]*?)```/.exec(section)![1]!

describe('the README on a page with its own look', () => {
  it('its example builds as written', async () => {
    const b = await built({ file: d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, parse(example)) } })
    expect(b.read('index.html').replace(/<[^>]+>/g, '')).toContain('I keep notes on funding what we share and making things.')
    expect(b.all()).not.toContain('Living systems')
  })
  it('names every class and data attribute the pages have, and none that no page has', async () => {
    const pages = [await built(), await built({ preview: true })].flatMap(b => b.paths.filter(p => p.endsWith('.html')).map(b.read)).join('\n')
    const drawn = new Set([...[...pages.matchAll(/ class="([^"]+)"/g)].flatMap(m => m[1]!.split(' ')), ...[...pages.matchAll(/ (data-[a-z]+)=/g)].map(m => m[1]!)])
    const table = contract.slice(contract.indexOf('| On |'), contract.indexOf('`data-subjects` holds the ids'))
    const said = new Set([...[...table.matchAll(/`[a-z0-9]*\.([a-z-]+)`/g)].map(m => m[1]!), ...[...table.matchAll(/`(data-[a-z]+)/g)].map(m => m[1]!)])
    expect([...drawn].sort()).toEqual([...said].sort())
  })
  it('names every word the file may give and every licence a font may have', () => {
    for (const w of [...OWN_WORDS, ...FONT_LICENCES]) expect(section, w).toContain(w)
  })
})
