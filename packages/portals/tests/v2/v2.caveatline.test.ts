import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { peopleOfNames, titleRuleOf } from '@org-os/portals/names'
import type { AccountReader } from '@org-os/portals/sources/account'
import { mkdtempSync } from './made.ts'

/** A caveat's refusal names the list's line it met, by its number, never its words (0.4.1, swarm A3 (2), ruled). */
const offline = (() => { throw new Error('the engine fetched') }) as unknown as typeof fetch
const repo = () => mkdtempSync(join(tmpdir(), 'portals-caveatline-'))
const shelves = (caveat: string) => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'Soil', notes: [{ title: 'Soil notes', library: 'Example Library', how: 'site', read: '2026-11-28', href: 'https://library.example.org/soil' }, { title: 'Clay notes', library: 'Example Library', how: 'site', read: '2026-11-28', href: 'https://library.example.org/clay', caveat }] }])}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`, 'x')
const deps = (names: WallDeps['names']): WallDeps => ({ fetch: offline, reader: {} as AccountReader, leaveOff: { dids: [], sites: [] }, names })
const LIST = '# who is not to be shown\nWren Marlowe\n\nAda Quillfeather\n@tamsin.example\nnever: Saltmarsh\n'
const refusal = async (caveat: string, names: WallDeps['names']) => { try { await buildWall(repo(), shelves(caveat), deps(names)); return '' } catch (e) { return (e as Error).message } }

describe('a caveat refused for a listed name says which line of the list it met', () => {
  const people = peopleOfNames(LIST)
  it('a name: the list\'s line by its number in the file, the note by its place, never the words', async () => {
    const said = await refusal('Read with Ada Quillfeather.', () => titleRuleOf(people))
    expect(said).toContain('portals/x.yaml: shelves 1, note 2: a note\'s caveat names somebody on the names list (the list\'s line 4): it is not shown')
    expect(said).not.toMatch(/quillfeather|ada/i)
  })
  it('a handle and a never word, each its own line; two at once say both', async () => {
    expect(await refusal('Asked @tamsin.example first.', () => titleRuleOf(people))).toContain('(the list\'s line 5)')
    expect(await refusal('From the saltmarsh beds.', () => titleRuleOf(people))).toContain('(the list\'s line 6)')
    const both = await refusal('Wren Marlowe and @tamsin.example.', () => titleRuleOf(people))
    expect(both).toContain('(the list\'s lines 2 and 5)')
    expect(both).not.toMatch(/wren|marlowe|tamsin|saltmarsh/i)
  })
  it('a people file (the Hub\'s) says its entry by its place', async () => {
    const hub = { people: [{ handle: '', title: '', full_name: 'Wren Marlowe' }, { handle: '', title: '', full_name: 'Ada Quillfeather' }] }
    expect(await refusal('Read with Ada Quillfeather.', () => titleRuleOf(hub))).toContain('(the people file\'s entry 2)')
  })
  it('an amount is its own refusal, and a check handed in with no list of its own names no line', async () => {
    expect(await refusal('Bought for 400 euros.', () => titleRuleOf(people))).toContain('portals/x.yaml: shelves 1, note 2: a note\'s caveat states an amount: it is not shown')
    const bare = await refusal('Read with Ada Quillfeather.', () => t => !/quillfeather/i.test(t ?? ''))
    expect(bare).toContain('a note\'s caveat names somebody on the names list: it is not shown')
  })
  it('a caveat the list lets through builds', async () => {
    await expect(buildWall(repo(), shelves('Read from one farm only.'), deps(() => titleRuleOf(people)))).resolves.toBeDefined()
  })
})
