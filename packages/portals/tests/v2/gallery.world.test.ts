/** The gallery's invented world (boards library, step 2): every source the engine has reads something from it, through
 *  the engine's own readers, and nothing of it is real: every host is under .example, no working type name is written in
 *  it, it states no amount, and the names list it ships catches none of its words. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { openWorld, WORLD_DIR } from '../../gallery/world.ts'
import { readAccountDatasets, readAccountNotes, readAccountReadingLists, readAccount } from '../../src/sources/account.ts'
import { readCalendar } from '../../src/sources/calendar.ts'
import { readRepository } from '../../src/sources/repository.ts'
import { DISK } from '../../src/disk.ts'
import { titleRuleOf } from '../../src/nameRules.ts'
import { NETWORK, statesAmount } from '../../src/showRule.ts'
import { WORDS } from '../../src/words.ts'

const world = openWorld()
afterAll(() => world.close())
const files = (dir: string): string[] => readdirSync(dir).flatMap((f: string) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })
const GALLERY = fileURLToPath(new URL('../../gallery/', import.meta.url))
const reading = { words: WORDS.en, fetch: world.fetch, reader: world.reader }

describe('the invented world', () => {
  it('is read from the files the package ships, and its day is fixed', () => {
    expect(WORLD_DIR.startsWith(GALLERY)).toBe(true)
    expect(world.now).toBe(Date.parse(world.day))
    const again = openWorld()
    try { expect(again.snapshotSums).toEqual(world.snapshotSums) } finally { again.close() }
  })

  it('names no host that is not under .example, and no working type name', () => {
    for (const f of files(GALLERY)) {
      const text = readFileSync(f, 'utf8'), rel = relative(GALLERY, f)
      expect(text.toLowerCase().includes('orgos'), rel).toBe(false)
      expect(text.includes(NETWORK), rel).toBe(false)
      if (!rel.startsWith('world/')) continue
      for (const [, host] of text.matchAll(/https?:\/\/([^/\s"'<>)]+)/g)) expect(host!.endsWith('.example'), `${rel}: ${host}`).toBe(true)
    }
  })

  it('states no amount, and its names list catches none of its words', () => {
    const may = titleRuleOf(world.names)
    expect(world.names.people.length).toBeGreaterThan(0)
    for (const f of files(WORLD_DIR)) for (const line of readFileSync(f, 'utf8').split('\n')) {
      // the names list itself, and a picture: its bytes are no words
      if (f.endsWith('names.txt') || f.endsWith('.png')) continue
      expect(statesAmount(line), `${f}: ${line}`).toBe(false)
      expect(may(line), `${f}: ${line}`).toBe(true)
    }
  })
})

describe('every source reads it', () => {
  it('the index: members, ties, topics, newest notes, asks, a group\'s networks, libraries', () => {
    const r = world.index
    expect(r('members', { limit: 50 }).length).toBeGreaterThanOrEqual(5)
    expect(r('map', { limit: 50 }).filter(i => i.caption === 'edge').length).toBeGreaterThanOrEqual(3)
    expect(r('knows', { limit: 50 }).length).toBeGreaterThanOrEqual(3)
    expect(r('latest', { limit: 50 }).length).toBeGreaterThanOrEqual(6)
    expect(new Set(r('asks', { limit: 50 }).map(i => i.title)).size).toBe(2)
    expect(r('networks', { limit: 50, member: world.group.did }).length).toBeGreaterThanOrEqual(1)
    expect(r('libraries', { limit: 50 }).length).toBeGreaterThanOrEqual(3)
    expect(r('collections', { limit: 50 }).length).toBeGreaterThanOrEqual(6)
  })

  it('the snapshot: groups with a point each, their updates, and a library read as plain files', () => {
    const groups = world.index.certified!('groups', 50)
    expect(groups.length).toBeGreaterThanOrEqual(4)
    for (const g of groups) expect(g.at, g.title).toBeDefined()
    expect(world.index.certified!('updates', 50).length).toBeGreaterThanOrEqual(4)
    expect(world.index.library!(world.library, 50).length).toBeGreaterThanOrEqual(3)
  })

  it('the group\'s own account: its notes, reading lists, datasets and needs', async () => {
    expect((await readAccountNotes(world.group.did, reading)).length).toBeGreaterThanOrEqual(6)
    const lists = await readAccountReadingLists(world.group.did, reading)
    expect(lists.flatMap(l => l.links).length).toBeGreaterThanOrEqual(3)
    expect((await readAccountDatasets(world.group.did, reading)).datasets.length).toBeGreaterThanOrEqual(2)
    expect((await readAccount({ did: world.group.did, collection: `${NETWORK}.need`, limit: 10 }, reading)).length).toBeGreaterThanOrEqual(1)
  })

  it('a repository, a calendar far ahead, and co-fund\'s funders, pools and calls', async () => {
    expect(await readRepository(world.repository, world.reader, { fetch: world.fetch })).toHaveLength(3)
    // counted from the world's own day, as every gallery build is (0.4.1): what is coming then, and never the past one
    const events = await readCalendar(world.calendar, world.reader, { fetch: world.fetch }, new Date(world.day))
    expect(events.length).toBeGreaterThanOrEqual(3)
    for (const e of events) { expect(e.date! >= world.day.slice(0, 10), e.title).toBe(true); expect(e.title).not.toMatch(/never drawn/) }
    for (const show of ['funders', 'pools', 'calls'] as const) expect(world.funding({ show, limit: 10 }).length, show).toBeGreaterThanOrEqual(1)
  })

  it('the instance\'s own files: its standing, its library by subject, its other portals', () => {
    expect(DISK.readDevelopment(world.repo, world.project).word).toBeDefined()
    const own = DISK.readOwnLibrary(world.repo, Infinity, WORDS.en, { subjects: true })
    expect(own.length).toBeGreaterThanOrEqual(8)
    expect(new Set(own.flatMap(i => i.subjects ?? [])).size).toBeGreaterThanOrEqual(3)
    expect(DISK.readPortals(world.repo, world.siblings, 'gallery')).toHaveLength(world.siblings.length)
  })
})
