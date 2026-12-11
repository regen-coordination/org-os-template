// What the Hub writes into data/kb/*.yaml is what kms reads: the house writes with yaml (1.2), kms loads with js-yaml, and the
// two read some plain texts differently (a date is a Date to kms, `1_000` a number). Read back here by kms's own js-yaml.
// Seen 29 Nov: a review's day, written plain, made kms refuse a library's whole plan. Pure: no file is written.
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { canonReadDiffers } from '../../lib/workspace/knowledge.mjs'
import { appendEntry, slugOf } from '../../lib/workspace/loading.mjs'
import { applyToText } from '../../server/knowledge/canon-text.ts'

const kmsYaml = createRequire(new URL('../../../toolkit-framework/src/index.mjs', import.meta.url))('js-yaml') as { load: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
const FILE = '# kept by hand\nschema_version: "1.0"\nentries:\n  a:\n    title: A   # its title\n    old: one line\n'
const DATES = ['2026-11-29', '2026-11-29T10:00:00Z', '2026-11-29 10:00:00', '2026-1-9 10:00:00', '2026-11-29t1:00:00.5 +02:00']
const NUMBERS = ['1_000', '1_0.5', '0b11', '-0b1', '0x1f', '0x_1', '0o17', '0o1_7', '017', '+12', '-0', '1.', '.5', '._1', '1e3', '12e03', '1_0e+2', '.inf', '.NaN']
const OTHERS = ['', ' x', 'x ', 'yes', 'no', 'on', 'y', '~', 'null', 'true', 'TRUE', '<<', '=', '1:30', '2026-11', '2026-11-29 spring call', '3 beds rest', 'a: b', '- a', '#x', 'two\nlines', '"q"', 'it’s']
const ALL = [...DATES, ...NUMBERS, ...OTHERS]
const A = (text: string) => kmsYaml.load(text).entries.a

describe('a field set on an entry, as kms reads it', () => {
  it.each(ALL)('%j: a new field, one put in place of another, and one in a list', v => {
    expect(A(applyToText(FILE, 'resource', 'a', { when: v })).when).toBe(v)
    expect(A(applyToText(FILE, 'resource', 'a', { old: v })).old).toBe(v)
    expect(A(applyToText(FILE, 'resource', 'a', { tags: ['x', v] })).tags).toEqual(['x', v])
  })
  it('a number and a yes/no stay what they are, and the line’s comment and the rest of the file stay', () => {
    const out = applyToText(FILE, 'resource', 'a', { count: 1000, part: 0.5, high_risk: true, title: '2026-11-29' })
    expect(A(out)).toEqual({ title: '2026-11-29', old: 'one line', count: 1000, part: 0.5, high_risk: true })
    expect(out.startsWith('# kept by hand\nschema_version: "1.0"\nentries:\n  a:\n    title: "2026-11-29"   # its title\n    old: one line\n')).toBe(true)
  })
  it('plain words are written plain, as before', () => {
    for (const v of ['Beds rest.', 'source-linked', '3 beds rest', 'reviewed-for-explanation']) expect(applyToText(FILE, 'resource', 'a', { old: v })).toContain(`    old: ${v}\n`)
  })
})

describe('a draft taken in, as kms reads it', () => {
  it.each(ALL)('%j: a field, one in a list, and one inside a map, as its value and as its name', v => {
    const got = appendEntry(FILE, 'b', { title: 'B', when: v, tags: [v], provenance: { read: v, ...(v === '' || v === '<<' ? {} : { [v]: 'x' }) } }) as { text: string }
    expect(got.text.startsWith(FILE)).toBe(true)
    const b = kmsYaml.load(got.text).entries.b
    expect(b).toEqual({ title: 'B', when: v, tags: [v], provenance: { read: v, ...(v === '' || v === '<<' ? {} : { [v]: 'x' }) } })
    expect(parse(got.text).entries.b).toEqual(b)
  })
})

// A note titled only by a date ("2026-11-29", as a meeting's note often is) got that date for its key, and from then on every
// edit of its file was refused: the house took a date for a key to be one kms reads as something else, quoted or not.
describe('a note titled only by a date', () => {
  const DAY = '2026-11-29'
  const titled = (text: string | null) => (appendEntry(text, slugOf(DAY, new Set(), {}), { title: DAY, claim: 'Beds rest.' }) as { text: string }).text
  it('is taken in under a key both readers know as the same text', () => {
    const text = titled(FILE)
    const keys = Object.keys(kmsYaml.load(text).entries)
    expect(keys).toHaveLength(2)
    expect(keys).toEqual(Object.keys(parse(text).entries))
    expect(kmsYaml.load(text).entries[keys[1]!].title).toBe(DAY)
    expect(canonReadDiffers(text)).toBeNull()
  })
  it('can be edited afterwards, as can the notes beside it', () => {
    const text = titled(FILE); const key = Object.keys(parse(text).entries)[1]!
    expect(kmsYaml.load(applyToText(text, 'claim-evidence', key, { maturity: 'reviewed' })).entries[key].maturity).toBe('reviewed')
    expect(A(applyToText(text, 'claim-evidence', 'a', { old: 'new line' })).old).toBe('new line')
  })
  it('and another draft can be taken in after it, as the first note of a file or not', () => {
    for (const before of [FILE, null]) expect(appendEntry(titled(before), 'b', { title: 'B' }), String(before)).toHaveProperty('text')
  })
  it.each(['2026-11-29', '2026-11-29T10:00:00Z', '2026-1-9 10:00:00', '2026-11-29t1:00:00.5 +02:00'])('%j as a key, written plain by hand, is a date to kms: refused', key => {
    expect(canonReadDiffers(`entries:\n  ${key}:\n    title: New year\n`)).not.toBeNull()
  })
  it.each(DATES)('%j as a key, quoted by hand, is the same text to both: not refused', key => {
    for (const q of ['"', "'"]) { const t = `entries:\n  ${q}${key}${q}:\n    title: New year\n`; expect(Object.keys(kmsYaml.load(t).entries)).toEqual([key]); expect(canonReadDiffers(t)).toBeNull() }
  })
  it.each(['1_000', '71_e8', '._9502', '+9_.', '0b1_1', '0b11', '-0b1', '+.39', '-.5e54'])('%j as a key, written plain, is another number to kms, or one to one reader only: refused', key => {
    const t = `entries:\n  ${key}:\n    title: A\n`
    expect(Object.keys(kmsYaml.load(t).entries)).not.toEqual(Object.keys(parse(t).entries)) // the two do read it differently
    expect(canonReadDiffers(t)).not.toBeNull()
  })
  it.each(['2026', '017', '1000', 'beds-rest', '3-beds', 'a_b', '_x', 'yes'])('%j as a key is the same to both, and stays', key => {
    const t = `entries:\n  ${key}:\n    title: A\n`
    expect(Object.keys(kmsYaml.load(t).entries)).toEqual(Object.keys(parse(t).entries))
    expect(canonReadDiffers(t)).toBeNull()
  })
  it('beside a plain date for a key, another note is not edited either', () => {
    expect(() => applyToText(`entries:\n  a:\n    title: A\n  ${DAY}:\n    title: B\n`, 'resource', 'a', { title: 'C' })).toThrow()
  })
})
