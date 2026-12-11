// @vitest-environment jsdom
// The window's way in (W1): Knowledge → Across groups. The subjects across libraries and "published lately", read from
// the index; the reading's age said plainly; and the switch between the group's own library and this view.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Across from './Across.tsx'
import { LibrarySwitch } from '../elements/knowledge/LibrarySwitch.tsx'
import { ageNote, dateWords, readLine, subjectHref } from '../elements/knowledge/acrossWords.ts'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import { pathOf } from '../frame/path.ts'
import type { AcrossView, Reading } from '../api.ts'

const READING: Reading = { configured: true, problem: null, readAt: '2026-11-28T06:00:00.000Z', days: 0, state: 'fresh', accounts: 3 }
const note = (title: string, library = 'ReFi DAO') => ({
  uri: `at://did:plc:x/xyz.kb.claimEvidence/${title.length}`, did: 'did:plc:x', library, kind: 'claim evidence', title,
  date: { at: '2026-11-21T06:00:00.000Z', by: 'first-read' as const }, source: null, cites: [], page: null, subject: 'funding-public-goods', cid: null,
})
const view = (over: Partial<AcrossView> = {}): AcrossView => ({
  configured: true, reason: null, instance: 'Hollow Oak Collective', reading: READING,
  subjects: [
    { subject: 'funding-public-goods', own: 4, libraries: [{ name: 'ReFi DAO', count: 220 }], total: 224 },
    { subject: 'carbon-markets', own: 0, libraries: [{ name: 'ReFi DAO', count: 302 }], total: 302 },
  ],
  lately: { ordered: true, items: [note('Recurring funding over one-off grants')] },
  ...over,
})
const show = (v: AcrossView) => {
  fetchRoutes(baseRoutes({ 'GET /api/knowledge/across': v }))
  return renderAt(<Across />, '/c/knowledge/across')
}

describe('the words (pure)', () => {
  it('the reading, in UTC, never "live"', () => {
    expect(readLine(READING, new Date('2026-11-28T07:00:00Z'))).toBe('read by the index on 28 Nov, 06:00 UTC')
    expect(readLine({ ...READING, readAt: null })).toBeNull()
  })
  it('a date says which date it is; a created date is the bare day', () => {
    const now = new Date('2026-11-28T07:00:00Z')
    expect(dateWords({ at: '2026-11-03T10:00:00.000Z', by: 'created' }, now)).toBe('3 Nov')
    expect(dateWords({ at: '2026-09-20', by: 'reviewed' }, now)).toBe('reviewed 20 Sep')
    expect(dateWords({ at: '2026-09-20', by: 'reviewed-ai' }, now)).toBe('its record says reviewed and drafted with AI, 20 Sep')
    expect(dateWords({ at: '2026-11-21T06:00:00.000Z', by: 'first-read' }, now)).toBe('first read 21 Nov')
    expect(dateWords(null)).toBeNull()
  })
  it('a date from another year than now says its year', () => {
    const now = new Date('2026-11-28T02:00:00Z')
    expect(dateWords({ at: '2025-09-20', by: 'reviewed' }, now)).toBe('reviewed 20 Sep 2025')
    expect(dateWords({ at: '2026-09-20', by: 'reviewed' }, now)).toBe('reviewed 20 Sep')
    expect(readLine({ readAt: '2025-12-30T06:00:00.000Z' }, now)).toBe('read by the index on 30 Dec 2025, 06:00 UTC')
  })
  it('warns past 2 days, says why it stops past 14, and says nothing when fresh', () => {
    expect(ageNote(READING)).toBeNull()
    expect(ageNote({ ...READING, days: 5, state: 'warn' })).toBe('The index was last read 5 days ago. What other groups published since then is not here.')
    expect(ageNote({ ...READING, days: 20, state: 'stopped' })).toBe('The index was last read 20 days ago, too long to show other groups’ notes as current. Your own notes are still here; other groups’ come back when the index is read again.')
    expect(ageNote({ ...READING, configured: false, problem: 'No network index is configured.', state: 'unknown', days: null })).toBe('No network index is configured.')
  })
  it('a subject’s address keeps its spelling, slashes and spaces included', () => {
    expect(subjectHref('Climate Finance/EU')).toBe('/c/knowledge/across/Climate%20Finance%2FEU')
  })
})

describe('Across groups', () => {
  it('the head: what it is, the accounts the index reads, and when it read them', async () => {
    show(view())
    expect(await screen.findByText(/beside what Hollow Oak Collective knows/)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'Across groups' })).toBeTruthy()
    expect(screen.getByText(/the index reads 3 accounts/)).toBeTruthy()
    expect(screen.getByText(/read by the index on 28 Nov, 06:00 UTC/)).toBeTruthy()
  })

  it('the subjects in the order the answer gives, each with yours and the libraries’ counts, each a link to its shelf', async () => {
    show(view())
    const subjects = await screen.findByRole('region', { name: 'Subjects' })
    const links = within(subjects).getAllByRole('link')
    expect(links.map(l => l.textContent)).toEqual([expect.stringContaining('funding-public-goods'), expect.stringContaining('carbon-markets')])
    expect(links[0]!.getAttribute('href')).toBe('/c/knowledge/across/funding-public-goods')
    expect(within(subjects).getByText('4 yours · ReFi DAO 220')).toBeTruthy()
    expect(within(subjects).getByText('ReFi DAO 302')).toBeTruthy()
  })

  it('published lately: each note with its group and honest date', async () => {
    show(view())
    const lately = await screen.findByRole('region', { name: 'Published lately' })
    expect(within(lately).getByText('Recurring funding over one-off grants')).toBeTruthy()
    expect(within(lately).getByText('ReFi DAO')).toBeTruthy()
    expect(within(lately).getByText('first read 21 Nov')).toBeTruthy()
  })

  it('no order to give: says so, and lists none', async () => {
    show(view({ lately: { ordered: false, items: [] } }))
    const lately = await screen.findByRole('region', { name: 'Published lately' })
    expect(within(lately).getByText(/can’t tell which of these is newest yet/)).toBeTruthy()
    expect(within(lately).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('an old reading warns; a stopped one says why, and lately is gone', async () => {
    show(view({ reading: { ...READING, days: 20, state: 'stopped' }, lately: { ordered: true, items: [] } }))
    expect(await screen.findByText(/too long to show other groups’ notes as current/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Published lately' })).toBeNull()
  })

  it('no canon here: one sentence', async () => {
    show(view({ configured: false, reason: 'This repository has no kms.yaml.', subjects: [], lately: { ordered: true, items: [] } }))
    expect(await screen.findByText('This repository has no kms.yaml.')).toBeTruthy()
  })
})

describe('the switch', () => {
  it('Your library | Across groups, the current one pressed; the other goes there', async () => {
    const { loc } = renderAt(<LibrarySwitch at="yours" />, '/c/knowledge')
    const group = screen.getByRole('group', { name: 'Library' })
    expect(within(group).getByRole('button', { name: 'Your library' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(group).getByRole('button', { name: 'Across groups' }))
    expect(loc.history?.at(-1)).toBe('/c/knowledge/across')
  })
})

describe('the path', () => {
  it('Across groups sits under the knowledge page, and a subject under it, spelled as it is', () => {
    expect(pathOf('/c/knowledge/across', {}).at(-1)).toEqual({ label: 'Across groups', href: '/c/knowledge/across' })
    const subject = pathOf('/c/knowledge/across/Climate%20Finance%2FEU', {})
    expect(subject.at(-2)).toEqual({ label: 'Across groups', href: '/c/knowledge/across' })
    expect(subject.at(-1)!.label).toBe('Climate Finance/EU')
  })
})
