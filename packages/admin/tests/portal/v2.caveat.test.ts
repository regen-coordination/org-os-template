import { describe, expect, it } from 'vitest'
import { admit, cardOf } from '../../server/portal/v2/membrane.ts'
import { CAVEAT_MARK, CAVEAT_UNWRITTEN } from '../../../show-rule/src/caveat.mjs'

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

  it('its own: cut to 280 in a row; the opened card does not quote it (a card quotes nothing)', () => {
    expect(meta({ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' })).toBe('Valley Commons · Figures from 2024.')
    const long = 'y'.repeat(400)
    expect(meta({ public_use: 'ok-with-caveat', caveat: long })!.split(' · ').pop()!.length).toBe(280)
    expect(cardOf(admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: long }))!)?.caveat).toBeUndefined()
    expect((admit('a note of a collection', rec({ public_use: 'ok-with-caveat', caveat: 'Figures from 2024.' })) as { meta?: string }).meta).not.toContain('Figures')
    expect((admit('a note of a collection', rec({ public_use: 'ok-with-caveat' })) as { meta?: string }).meta).toContain(CAVEAT_MARK)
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
