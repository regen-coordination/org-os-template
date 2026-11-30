// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderAt } from '../test/render.tsx'
import { TrayOp } from './TrayOp.tsx'

/** The tray is a place a change is saved from: what saving takes away is said on the op there too (30 Nov). */
const SAID = 'A person reviewed this note as it was. Saving other words takes that review away, and the note waits for a person again.'
const NOTE = { maturity: 'reviewed', ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: '2026-11-28', claim: 'One.' }
const show = (record: string, before: Record<string, unknown>, set: Record<string, unknown>) =>
  renderAt(<ul><TrayOp op={{ op: 'update', record, set, base: 'b', before } as never} record="Seed swap notes" onRemove={() => {}} /></ul>)

describe('the words of an agent’s note a person reviewed, in the tray', () => {
  it('said on its op', () => { show('knowledge:claim-evidence/seed-swap-notes', NOTE, { claim: 'Two.' }); expect(screen.getByText(SAID)).toBeTruthy() })
  it.each([
    ['where it stands', 'knowledge:claim-evidence/a', NOTE, { public_use: 'internal-only' }], ['a review of them', 'knowledge:claim-evidence/a', NOTE, { claim: 'Two.', reviewed_by: 'member-b', last_reviewed: '2026-11-29' }],
    ['a note without the mark', 'knowledge:claim-evidence/a', { ...NOTE, ai_assisted: false }, { claim: 'Two.' }], ['another collection’s record', 'projects:a', NOTE, { claim: 'Two.' }],
  ])('%s: nothing is said', (_n, record, before, set) => { show(record, before, set); expect(screen.queryByText(SAID)).toBeNull() })
})
