import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseNewArgs, parsePortalArgs } from '../../scripts/portal.ts'
import { newPortal } from '@org-os/portals/new'
import { parseWallConfig } from '@org-os/portals/shape'
import { mkdtempSync } from './made.ts'

describe('portal new', () => {
  it('writes portals/<name>.yaml from the Project starter, and it reads', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    const rel = newPortal(repo, 'seed-bank', 'project')
    expect(rel).toBe('portals/seed-bank.yaml')
    const text = readFileSync(join(repo, rel), 'utf8')
    expect(text).not.toContain('{{')
    const w = parseWallConfig(text, 'seed-bank')
    expect(w.starter).toBe('project')
    expect(w.theme).toBe('linen') // starters open in wall6's look, not plain (Luiz, 7 Dec)
    expect(w.copy.title).toBe('seed-bank')
    expect(w.boards.map(b => b.kind)).toEqual(['offer', 'standing', 'collections', 'build', 'fund', 'runs'])
    expect(w.boards[1]!.source).toEqual({ development: 'seed-bank' })
    expect(text).toMatch(/^# Everything in this file is published with the portal/m)
  })
  it('never writes over a portal', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'seed-bank.yaml'), 'mine')
    expect(() => newPortal(repo, 'seed-bank', 'project')).toThrow('portals/seed-bank.yaml is already there')
    expect(readFileSync(join(repo, 'portals', 'seed-bank.yaml'), 'utf8')).toBe('mine')
  })
  it('writes each of the other starters, and each reads', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    const kinds = { group: ['collections', 'needs', 'networks', 'calls', 'list'], library: ['collections', 'cards', 'links', 'runs', 'list'], network: ['record', 'knows', 'asks', 'globe', 'map', 'runs', 'joining'], collection: ['libraries', 'notes', 'cites', 'collections', 'add'] }
    for (const [starter, boards] of Object.entries(kinds)) {
      const name = `the-${starter}`
      const w = parseWallConfig(readFileSync(join(repo, newPortal(repo, name, starter)), 'utf8'), name)
      expect(w.starter).toBe(starter)
      expect(w.boards.map(b => b.kind)).toEqual(boards)
    }
    expect(readFileSync(join(repo, 'portals', 'the-collection.yaml'), 'utf8')).toContain('subject: "the-collection"')
  })
  it("each starter opens in wall6's look: network in Atlas, collection and library in Meadow, group and project in Linen (Luiz, 7 Dec)", () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    const looks = { network: 'atlas', collection: 'meadow', library: 'meadow', group: 'linen', project: 'linen' }
    for (const [starter, look] of Object.entries(looks)) {
      const name = `look-${starter}`
      expect(parseWallConfig(readFileSync(join(repo, newPortal(repo, name, starter)), 'utf8'), name).theme, starter).toBe(look)
    }
  })
  it("the group, library and project starters open on wall6's boards, in its words, with the members' lock where wall6 has one (Luiz, 7 Dec)", () => {
    const read = (starter: string) => { const repo = mkdtempSync(join(tmpdir(), 'portal-new-')), name = `six-${starter}`, text = readFileSync(join(repo, newPortal(repo, name, starter)), 'utf8'); return { text, w: parseWallConfig(text, name) } }
    const heads = (starter: string) => read(starter).w.boards.map(b => b.heading ?? '')
    expect(heads('group')).toEqual(['What it works on', 'What it needs', 'Its networks', 'Come by', 'For members'])
    expect(heads('library')).toEqual(['Its collections', 'Who keeps it', 'Read it elsewhere', 'What it runs on', 'For members'])
    expect(heads('project')).toEqual(['What it gives a group', 'Where it stands', 'How it works', 'If you build', 'If you fund', 'The other tools'])
    for (const starter of ['group', 'library']) { const lock = read(starter).w.boards.at(-1)!; expect(lock.layer, starter).toBe('member'); expect(lock.locked, starter).toMatch(/\.$/) }
    // what wall6 draws that the engine cannot read yet is named in the file, where it would stand
    expect(read('group').text).toMatch(/# waits for the engine: The record/); expect(read('project').text).toMatch(/# waits for the engine: The record/)
    expect(read('project').text).toMatch(/# waits for the engine: Groups using it/); expect(read('library').text).toMatch(/# waits for the engine: Lately added/)
  })
  it('the group starter, given an account, is drawn from that account alone; it is the group starter still, and no other has one', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-')), did = 'did:plc:abcdefghijklmnopqrstuvwx'
    const text = readFileSync(join(repo, newPortal(repo, 'river', 'group', did)), 'utf8'), w = parseWallConfig(text, 'river')
    expect(w).toMatchObject({ starter: 'group', theme: 'linen', about: did }); expect(text).not.toMatch(/yourgroupsdid|\{\{/)
    expect(w.boards.map(b => [b.kind, Object.keys(b.source)[0]])).toEqual([['collections', 'account'], ['notes', 'account'], ['links', 'account'], ['cards', 'account'], ['needs', 'account']])
    // its reading lists and its datasets, after its notes (line e, phase B)
    expect(w.boards.slice(2, 4).map(b => b.source)).toEqual([{ account: { did, reads: 'reading-lists', limit: 8 } }, { account: { did, reads: 'datasets', limit: 6 } }])
    expect(() => newPortal(repo, 'other', 'library', did)).toThrow('only the group starter'); expect(() => newPortal(repo, 'other', 'group', 'river.example')).toThrow('is a DID')
    expect(existsSync(join(repo, 'portals', 'other.yaml'))).toBe(false)
    expect(parseNewArgs(['river', '--starter', 'group', '--account', did, '--repo', '/r'])).toEqual({ command: 'new', name: 'river', starter: 'group', account: did, repo: '/r' })
    expect(() => parseNewArgs(['river', '--starter', 'network', '--account', did])).toThrow('--account goes with --starter group')
  })
  it('refuses a starter there is none of, and a name a portal cannot have', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    expect(() => newPortal(repo, 'seed-bank', 'shop')).toThrow('no starter "shop"')
    expect(() => newPortal(repo, 'Seed Bank', 'project')).toThrow('lowercase')
    expect(existsSync(join(repo, 'portals', 'Seed Bank.yaml'))).toBe(false)
  })
  it('the command reads new <name> --starter <kind>', () => {
    expect(parseNewArgs(['seed-bank', '--starter', 'project', '--repo', '/tmp/x'])).toEqual({ command: 'new', name: 'seed-bank', starter: 'project', repo: '/tmp/x' })
    expect(() => parseNewArgs(['--starter', 'project'])).toThrow('new needs a portal name')
    expect(() => parseNewArgs(['seed-bank'])).toThrow('--starter')
    // build and publish read as before: `new` is its own command, parsed before them
    expect(() => parsePortalArgs(['new', 'seed-bank'])).toThrow('unknown command "new"')
  })
})

describe('the starter called a shelf until line d is called collection', () => {
  it('typing shelf is refused with the new name, and so is a file that says starter: shelf', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-new-'))
    expect(() => newPortal(repo, 'old-name', 'shelf')).toThrow('the shelf starter is called collection now: --starter collection')
    expect(() => parseWallConfig('portal: 2\nstarter: shelf\ntheme: plain\ncopy: { title: T, headline: H }\nboards:\n  - kind: latest\n    source: { index: {} }\n', 'old')).toThrow('starter "shelf" is called collection now: write starter: collection')
    expect(parseWallConfig(readFileSync(join(repo, newPortal(repo, 'new-name', 'collection')), 'utf8'), 'new-name').copy.eyebrow).toBe('A collection')
  })
})
