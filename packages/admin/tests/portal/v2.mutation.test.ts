import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { mutate } from '../../scripts/membrane-mutation.ts'

/** The mutation check can only run while membrane.ts holds its one marked projection line: an edit that loses it
 *  would leave the check with nothing to remove. (The check itself runs once per change to the membrane, by hand:
 *  `npx tsx scripts/membrane-mutation.ts`; it spawns its own suite run in a temporary copy.) */
describe('the membrane mutation check', () => {
  const src = readFileSync(fileURLToPath(new URL('../../server/portal/v2/membrane.ts', import.meta.url)), 'utf8')
  it('finds the one projection line, and removes it', () => {
    const m = mutate(src)
    expect(m).not.toContain('return RULES[why](raw)')
    expect(m).toContain('return raw as object // MEMBRANE: removed by the mutation check')
  })
  it('refuses a membrane without the line, or with it twice', () => {
    expect(() => mutate(src.replace('return RULES[why](raw) // MEMBRANE: the one projection', 'return RULES[why](raw)'))).toThrow('not exactly once')
    expect(() => mutate(`${src}\n// return RULES[why](raw) // MEMBRANE: the one projection`)).toThrow('not exactly once')
  })
})
