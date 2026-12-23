import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { drawn } from '../../src/sources/guards/drawn.ts'
import { BOARD_READ_MS, LATE, boardMinute } from '../../src/sources/guards/minute.ts'
import { NOT_SIGNED_IN, PROFILE, noProfileIn, profileBars, profileBarSaid, type ProfileRead } from '../../src/sources/guards/profile.ts'
import * as minute from '../../src/sources/guards/minute.ts'

/** p7D, "FOUR RULINGS" (C), 23 Dec 2026: the parts that guard are one module each, used by the Writing, News and Photos
 *  boards alike, so a cure lands once: the drawn-text function, the board's minute (its hard stop and its LATE marker) and
 *  the profile check (M1). The picture cleaner is one module already (pictureClean.ts, through siteCore's picturesOver).
 *  Every account here is invented. */
const SRC = fileURLToPath(new URL('../../src', import.meta.url))
const source = (f: string) => readFileSync(join(SRC, f), 'utf8')
const BOARDS = ['sources/writing.ts', 'sources/news.ts', 'sources/photos.ts', 'sources/books.ts']

describe('one module for each guard, the four boards on it', () => {
  it.each(BOARDS)('%s keeps no copy of its own: it imports drawn, the minute and the profile check', f => {
    const s = source(f)
    expect(s).not.toMatch(/const drawn\s*=/)
    expect(s).not.toMatch(/const within\s*=/)
    expect(s).not.toMatch(/Symbol\('late'\)/)
    expect(s).not.toMatch(/describeRepo/)
    expect(s).toMatch(/from '\.\/guards\/drawn\.ts'/)
    expect(s).toMatch(/from '\.\/guards\/minute\.ts'/)
    expect(s).toMatch(/from '\.\/guards\/profile\.ts'/)
  })
  // p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): the self-label check is a fourth shared guard; no board keeps a
  // copy of any of the four, and the words for what the profile check bars come from its module, so 'late' is said as late
  it.each(BOARDS)('%s keeps no copy of the self-label check, nor of the profile check\'s words: it imports both', f => {
    const s = source(f)
    expect(s).not.toMatch(/const labelled\s*=|function labelled\b/)
    expect(s).not.toMatch(/Array\.isArray\(v\.values\) && v\.values\.length === 0/)
    expect(s).toMatch(/import \{[^}]*\blabelled\b[^}]*\} from '\.\/guards\/labelled\.ts'/)
    expect(s).not.toMatch(/function drawn\b|function boardMinute\b|function profileBars\b|function noProfileIn\b/)
    expect(s).not.toMatch(/'!no-unauthenticated'/)
    // the words in a string of its own, not in a comment that tells what the check does
    expect(s).not.toMatch(/['`][^'`\n]*asks not to be shown to people who are not signed in/)
    expect(s).not.toMatch(/['`][^'`\n]*profile could not be read/)
    expect(s).not.toMatch(/const LATE_SAID\s*=/)
    expect(s).toMatch(/import \{[^}]*\bprofileBarSaid\b[^}]*\} from '\.\/guards\/profile\.ts'/)
  })
  it('the picture cleaner stays one module, reached through picturesOver', () => {
    expect(source('siteCore.ts')).toMatch(/from '\.\/pictureClean\.ts'/)
    for (const f of BOARDS) expect(source(f)).not.toMatch(/pictureClean/)
  })
})

describe('drawn: a text as a page draws it', () => {
  it.each([
    ['runs of whitespace made one space, the ends trimmed', '  Rock\n\n pools\tat dawn ', 'Rock pools at dawn'],
    ['a turning mark taken out', 'Rock\u202epools', 'Rockpools'],
    ['a control character taken out', 'Rock\u0007 pools', 'Rock pools'],
  ])('%s', (_what, text, out) => { expect(drawn(text)).toBe(out) })
  it.each([
    ['nothing but spaces', '  \n\t '],
    ['nothing but what cannot be seen', '\u200b\u200d'],
    ['not a string', 42],
    ['empty', ''],
  ])('%s: nothing', (_what, v) => { expect(drawn(v)).toBeUndefined() })
})

describe('labelled: whether a record carries a self-label (the fourth guard)', () => {
  // asked of the module where it is used, so the rest of this file still runs before it is made
  const labelled = async (v: unknown): Promise<boolean> => (await import('../../src/sources/guards/labelled.ts')).labelled(v)
  it.each([
    ['a list of labels', { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'graphic-media' }] }],
    ['labels in a shape no type gives', 'graphic-media'],
    ['an object with no list', {}],
  ])('%s: labelled', async (_what, v) => { expect(await labelled(v)).toBe(true) })
  it.each([
    ['none', undefined],
    ['null', null],
    ['an empty list of them', { $type: 'com.atproto.label.defs#selfLabels', values: [] }],
  ])('%s: not labelled', async (_what, v) => { expect(await labelled(v)).toBe(false) })
})

describe('the profile check\'s words: one wording on every board', () => {
  it('hidden and unread name the profile as the board\'s sentence has it', () => {
    expect(profileBarSaid('hidden')).toBe('its profile asks not to be shown to people who are not signed in')
    expect(profileBarSaid('unread')).toBe('its profile could not be read')
    expect(profileBarSaid('hidden', 'the account\'s profile')).toBe('the account\'s profile asks not to be shown to people who are not signed in')
    expect(profileBarSaid('unread', 'its account\'s profile')).toBe('its account\'s profile could not be read')
  })
  it('late is said as the board\'s minute says it, whatever names the profile', () => {
    expect(profileBarSaid('late')).toBe('the board\'s time to read ran out')
    expect(profileBarSaid('late', 'the account\'s profile')).toBe('the board\'s time to read ran out')
    expect((minute as Record<string, unknown>).LATE_SAID).toBe('the board\'s time to read ran out')
  })
})

describe('the board\'s minute: one deadline over every read, a hard stop', () => {
  it('a minute by default', () => { expect(BOARD_READ_MS).toBe(60_000) })
  it('a read within what is left of it is stopped at it, and gives LATE', async () => {
    const m = boardMinute({ budgetMs: 50 })
    let aborted = false
    const got = await m.within(signal => new Promise(resolve => { signal.addEventListener('abort', () => { aborted = true; setTimeout(() => resolve('late answer'), 0) }) }))
    expect(got).toBe(LATE); expect(aborted).toBe(true)
  })
  it('past it, nothing is asked', async () => {
    let t = 0, asked = 0
    const m = boardMinute({ budgetMs: 100, clock: () => t })
    expect(await m.within(async () => { asked++; return 1 })).toBe(1)
    t = 100
    expect(await m.within(async () => { asked++; return 2 })).toBe(LATE)
    expect(asked).toBe(1)
  })
  it('the build\'s own signal stops a read too', async () => {
    const stop = new AbortController(), m = boardMinute({ budgetMs: 10_000, signal: stop.signal })
    let seen: AbortSignal | undefined
    const p = m.within(signal => { seen = signal; return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped')))) })
    stop.abort()
    await expect(p).rejects.toThrow('stopped')
    expect(seen!.aborted).toBe(true)
  })
})

describe('the profile check (M1): hidden, unread, or nothing that bars', () => {
  const DID = 'did:plc:guardsaccountaaaaaaaaaaa'
  const reads = (answers: Record<string, ProfileRead | Error>) => {
    const asked: string[] = []
    const read = async (method: string, query: Record<string, string>): Promise<ProfileRead> => {
      asked.push(`${method} ${new URLSearchParams(query)}`)
      const a = answers[method]
      if (a instanceof Error) throw a
      return a ?? { problem: 'not here', status: 501 }
    }
    return { read, asked }
  }
  const GET = 'com.atproto.repo.getRecord', DESCRIBE = 'com.atproto.repo.describeRepo'
  it('reads the profile record, rkey self, on the account', async () => {
    const { read, asked } = reads({ [GET]: { json: { value: { $type: PROFILE } } } })
    expect(await profileBars(DID, read)).toBeUndefined()
    expect(asked).toEqual([`${GET} ${new URLSearchParams({ repo: DID, collection: PROFILE, rkey: 'self' })}`])
  })
  it('a profile carrying the self-label !no-unauthenticated: hidden', async () => {
    const { read } = reads({ [GET]: { json: { value: { $type: PROFILE, labels: { values: [{ val: NOT_SIGNED_IN }] } } } } })
    expect(await profileBars(DID, read)).toBe('hidden')
  })
  it.each([
    ['a 502', { [GET]: { problem: 'Not read: its server answered 502.', status: 502 } }],
    ['no status at all', { [GET]: { problem: 'Not read: its server could not be read.' } }],
    ['an answer that is not an object', { [GET]: { json: ['not', 'a', 'record'] } }],
    ['a read that throws', { [GET]: new Error('down') }],
    ['a 400, and describeRepo lists the profile collection', { [GET]: { problem: 'x', status: 400 }, [DESCRIBE]: { json: { collections: [PROFILE, 'social.grain.gallery'] } } }],
    ['a 400, and describeRepo fails', { [GET]: { problem: 'x', status: 400 }, [DESCRIBE]: { problem: 'y', status: 502 } }],
    ['a 400, and describeRepo answers no list of strings', { [GET]: { problem: 'x', status: 400 }, [DESCRIBE]: { json: { collections: [1, 2] } } }],
  ] as [string, Record<string, ProfileRead | Error>][])('%s: unread', async (_what, answers) => {
    expect(await profileBars(DID, reads(answers).read)).toBe('unread')
  })
  it('a 400, and describeRepo lists collections without the profile\'s: no profile, nothing bars', async () => {
    const { read, asked } = reads({ [GET]: { problem: 'x', status: 400 }, [DESCRIBE]: { json: { collections: ['social.grain.gallery'] } } })
    expect(await profileBars(DID, read)).toBeUndefined()
    expect(asked[1]).toBe(`${DESCRIBE} ${new URLSearchParams({ repo: DID })}`)
  })
  it('the minute ran out on either read: late, which a board may say as it says its own minute', async () => {
    expect(await profileBars(DID, reads({ [GET]: LATE }).read)).toBe('late')
    expect(await profileBars(DID, reads({ [GET]: { problem: 'x', status: 400 }, [DESCRIBE]: LATE }).read)).toBe('late')
  })
  it('noProfileIn: only a list of strings without the profile\'s collection', () => {
    expect(noProfileIn({ collections: [] })).toBe(true)
    expect(noProfileIn({ collections: ['a.b.c'] })).toBe(true)
    expect(noProfileIn({ collections: [PROFILE] })).toBe(false)
    expect(noProfileIn({})).toBe(false)
    expect(noProfileIn(null)).toBe(false)
  })
})
