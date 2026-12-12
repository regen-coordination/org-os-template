import { describe, expect, it } from 'vitest'
import { admit, cardOf } from '../../server/portal/v2/membrane.ts'

/** A portal never shows a note's steward, a person or not (p7D, 12 Dec 2026): no rule that admits a note reads the field,
 *  whoever published the record. The knowledge pages, which do show one, are kms's (its stewards-people.test.mjs). */
const WHO = 'Zelda Quillfeather', DAY = '2026-11-20'
const note = { title: 'Local nodes', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: DAY, steward: WHO }
const raw = { member: { name: 'Valley Commons', did: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb' }, collection: 'xyz.example.kb.encyclopediaEntry', uri: 'at://x/y/1', record: note }

describe('a note’s steward is on no portal page', () => {
  it('in a list of the index, on an account, on a tile and on its card', () => {
    const tile = admit('a note of a collection', raw)!
    for (const it of [admit('published to the index', raw), admit('on the account', raw), tile]) { expect(it).not.toBeNull(); expect(JSON.stringify(it)).not.toContain('Quillfeather') }
    expect(cardOf(tile)).toBeDefined(); expect(JSON.stringify(cardOf(tile))).not.toContain('Quillfeather')
  })

  it('in a group’s own library and in a library read as plain files', () => {
    const own = admit('this group’s own library', { note, home: note, href: 'https://a.example/1.json' })
    const plain = admit('published as plain files', { public_use: 'reviewed-for-explanation', steward: WHO, review: 'reviewed', maturity: 'reviewed', short: { title: 'Local nodes', group: 'Valley Commons', date: DAY, link: 'https://a.example/1' } })
    for (const it of [own, plain]) { expect(it).not.toBeNull(); expect(JSON.stringify(it)).not.toContain('Quillfeather') }
  })
})
