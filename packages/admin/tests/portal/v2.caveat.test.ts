import { describe, expect, it } from 'vitest'
import { admit, cardOf, caveatUnwritten } from '../../server/portal/v2/membrane.ts'
import { CAVEAT_MARK, CAVEAT_UNWRITTEN, CAVEAT_WRITTEN } from '../../../show-rule/src/caveat.mjs'

/** A note shared with a caveat (LD-2026-081 item 14; p7D, 12 Dec 2026 05:21 UTC): in a row or on a tile, its own caveat
 *  cut to a row's length or the short mark; where it is opened, its own in full or the standard sentence; a caveat that
 *  says to ask first means it is not drawn. Every name is invented. */
const KB = 'xyz.example.kb.encyclopediaEntry', DAY = '2026-11-20'
const member = { name: 'Valley Commons', did: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb' }
const rec = (record: Record<string, unknown>) => ({ member, collection: KB, uri: `at://x/${KB}/1`, record: { title: 'Local nodes', maturity: 'reviewed', last_reviewed: DAY, ...record } })
const meta = (r: Record<string, unknown>) => (admit('published to the index', rec(r)) as { meta?: string } | null)?.meta

describe('a note shared with a caveat', () => {
  it('none written: the short mark in a row, the standard sentence where it is opened', () => {
    expect(meta({ public_use: 'ok-with-caveat' })).toBe(`Valley Commons · ${CAVEAT_MARK}`)
    expect(cardOf(admit('a note of a collection', rec({ public_use: 'ok-with-caveat' }))!)?.caveat).toBe(CAVEAT_UNWRITTEN)
  })

  it('its own: cut to 280 in a row; on its card, \'with a caveat\' and none of its words (a card quotes nothing)', () => {
    expect(meta({ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' })).toBe('Valley Commons · Figures from 2024.')
    const long = 'y'.repeat(400)
    expect(meta({ public_use: 'ok-with-caveat', caveat: long })!.split(' · ').pop()!.length).toBe(280)
    expect(cardOf(admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: long }))!)?.caveat).toBe(CAVEAT_WRITTEN)
    const tile = (admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' })) as { meta?: string }).meta!
    expect(tile).toContain(CAVEAT_WRITTEN); expect(tile).not.toContain('Figures')
    expect(JSON.stringify(cardOf(admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' }))!))).not.toContain('Figures')
  })

  it('none written, on a tile: no mark; its board says it once, with the count (p7D, 12 Dec 14:59 UTC), and the note where it is opened', () => {
    const own = { public_use: 'ok-with-caveat', title: 'Local nodes', maturity: 'reviewed', last_reviewed: DAY }
    const tiles = [admit('a note of a collection', rec({ public_use: 'ok-with-caveat' }))!, admit('this group’s own library', { note: own, home: own, href: 'https://a.example/1.json' })!,
      admit('published as plain files', { ...own, review: 'reviewed', short: { title: 'Local nodes', group: 'Valley Commons', date: DAY, link: 'https://a.example/1' } })!]
    for (const t of tiles) { expect((t as { meta?: string }).meta ?? '').not.toContain('caveat'); expect(caveatUnwritten(t)).toBe(true) }
    for (const o of [{ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' }, { public_use: 'reviewed-for-explanation' }]) expect(caveatUnwritten(admit('a note of a collection', rec(o))!)).toBe(false)
    expect(caveatUnwritten({ meta: CAVEAT_MARK })).toBe(false)
  })

  it('one that says to ask first: not drawn at all', () => {
    expect(admit('published to the index', rec({ public_use: 'ok-with-caveat', caveat: 'Ask the group before sharing.' }))).toBeNull()
    expect(admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: 'Ask the group before sharing.' }))).toBeNull()
  })

  it('a note not shared with a caveat says nothing of one', () => {
    expect(meta({ public_use: 'reviewed-for-explanation', caveat: 'Figures from 2024.' })).toBe('Valley Commons')
    expect(cardOf(admit('a note of a collection', rec({ public_use: 'reviewed-for-explanation' }))!)?.caveat).toBeUndefined()
  })
})
