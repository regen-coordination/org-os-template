// @vitest-environment jsdom
// Connect (the window, W3): pointing to another group's note from this library's view of a subject. It stays theirs; the
// pointer is stored in the group's own files through the tray; nothing is published. Then "Connected into your view".
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Shelf from './Shelf.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes, changeView } from '../test/data.ts'
import { readConnections } from '../../../lib/workspace/connected.mjs'
import type { ConnectedRow, Reading, ShelfView, TheirNote } from '../api.ts'

const PATH = 'knowledge/connected.yaml'
const READING: Reading = { configured: true, problem: null, readAt: '2026-11-28T06:00:00.000Z', days: 0, state: 'fresh', accounts: 3 }
const theirs = (rkey: string, title: string, o: Partial<TheirNote> = {}): TheirNote => ({
  uri: `at://did:plc:riverbendeeeeeeeeeeeeeee/org.river.kb.claimEvidence/${rkey}`, did: 'did:plc:riverbendeeeeeeeeeeeeeee', library: 'Riverbend Commons', kind: 'claim evidence',
  title, date: { at: '2026-11-03', by: 'reviewed' }, source: null, cites: [], page: null, subject: 'funding-public-goods', cid: `bafy-${rkey}`,
  connectable: true, connected: false, ...o,
})
const OPEN = theirs('a', 'Recurring funding over one-off grants')
const QUIET = theirs('q', 'A quiet note', { library: 'Quiet Cove', connectable: false, why: 'Quiet Cove asks not to be connected.' })
const DONE = theirs('d', 'Already pointed to', { connected: true })
const FILE_TEXT = `- subject: "${DONE.uri}"\n  seen: bafy-old\n  shelf: funding-public-goods\n  by: steward-a\n  at: "2026-11-20T00:00:00Z"\n`
const row = (o: Partial<ConnectedRow>): ConnectedRow => ({ subject: DONE.uri, shelf: 'funding-public-goods', note: null, by: 'steward-a', at: '2026-11-20T00:00:00Z', seen: 'bafy-old', state: 'current', library: 'Riverbend Commons', theirs: DONE, ...o })
const view = (over: Partial<ShelfView> = {}): ShelfView => ({
  configured: true, reason: null, instance: 'Hollow Oak Collective', reading: READING, subject: 'funding-public-goods',
  yours: [], theirs: [{ library: 'Riverbend Commons', notes: [OPEN, DONE] }, { library: 'Quiet Cove', notes: [QUIET] }], lines: [],
  connected: [row({})], file: { text: FILE_TEXT, base: 'f'.repeat(40) }, ...over,
})
function tray(held: unknown[] = []) {
  const ops = [...held]
  const v = () => changeView({ ops: ops as never, classes: ops.length ? ['workspace'] : [] })
  return {
    'GET /api/changes': () => v(),
    'POST /api/changes/ops': (init: RequestInit | undefined) => {
      for (const o of (JSON.parse(String(init?.body)) as { ops: { path?: string }[] }).ops) {
        const at = ops.findIndex(x => (x as { path?: string }).path === o.path)
        if (at >= 0) ops[at] = o; else ops.push(o)
      }
      return v()
    },
  }
}
const show = (v: ShelfView, t = tray()) => {
  const r = fetchRoutes(baseRoutes({ 'GET /api/knowledge/across/funding-public-goods': v, ...t }))
  renderAt(<Shelf subject="funding-public-goods" />, '/c/knowledge/across/funding-public-goods')
  return r
}
const others = () => screen.findByRole('region', { name: 'Other groups' })
const rowOf = (within_: HTMLElement, title: string) => within(within_).getByText(title).closest('li')!
const stagedTexts = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter(c => c.method === 'POST' && c.path === '/api/changes/ops').map(c => (c.body as { ops: { op: string; path: string; text: string; base: string | null }[] }).ops[0]!)

describe('connect', () => {
  it('a note that may be connected offers Connect; the panel says, in four lines, what happens', async () => {
    show(view())
    fireEvent.click(within(rowOf(await others(), OPEN.title)).getByRole('button', { name: 'Connect' }))
    const panel = await screen.findByRole('region', { name: 'Connect' })
    expect(within(panel).getByText('It stays Riverbend Commons’s: your library keeps a pointer to it, not a copy.')).toBeTruthy()
    expect(within(panel).getByText('Stored in your group’s files (knowledge/connected.yaml), through your change.')).toBeTruthy()
    expect(within(panel).getByText('Seen by your members, in this collection.')).toBeTruthy()
    expect(within(panel).getByText('Nothing is published.')).toBeTruthy()
  })

  it('Add to my change stages one file op on the connections file, built on the file as it stands, with the note', async () => {
    const { calls } = show(view())
    fireEvent.click(within(rowOf(await others(), OPEN.title)).getByRole('button', { name: 'Connect' }))
    const panel = await screen.findByRole('region', { name: 'Connect' })
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Why it belongs here (optional)' }), { target: { value: 'the cheapest round anyone has run' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Add to my change' }))
    expect(await screen.findByText(/Staged in your change/)).toBeTruthy()
    const [op] = stagedTexts(calls)
    expect(op).toMatchObject({ op: 'file', path: PATH, base: 'f'.repeat(40) })
    expect(op!.text.startsWith(FILE_TEXT)).toBe(true)
    const added = readConnections(op!.text).entries.find(e => e.subject === OPEN.uri)!
    expect(added).toMatchObject({ seen: 'bafy-a', shelf: 'funding-public-goods', note: 'the cheapest round anyone has run', by: 'steward-a' })
  })

  it('a second Connect before applying builds on the staged file, not on the trunk’s', async () => {
    const staged = { op: 'file', path: PATH, text: `${FILE_TEXT}- subject: "${QUIET.uri}"\n  seen: null\n  shelf: funding-public-goods\n  by: steward-a\n  at: "2026-11-28T00:00:00Z"\n`, base: 'f'.repeat(40) }
    const { calls } = show(view(), tray([staged]))
    fireEvent.click(within(rowOf(await others(), OPEN.title)).getByRole('button', { name: 'Connect' }))
    fireEvent.click(within(await screen.findByRole('region', { name: 'Connect' })).getByRole('button', { name: 'Add to my change' }))
    await screen.findByText(/Staged in your change/)
    const [op] = stagedTexts(calls)
    expect(op!.base).toBe('f'.repeat(40))
    expect(readConnections(op!.text).entries.map(e => e.subject)).toEqual([DONE.uri, QUIET.uri, OPEN.uri])
  })

  it('a group that asks not to be connected: no Connect, the reason instead', async () => {
    show(view())
    const quiet = rowOf(await others(), QUIET.title)
    expect(within(quiet).queryByRole('button', { name: 'Connect' })).toBeNull()
    expect(within(quiet).getByText('Quiet Cove asks not to be connected. Read it on their side.')).toBeTruthy()
  })

  it('a note already connected says so, and offers no second Connect', async () => {
    show(view())
    const done = rowOf(await others(), DONE.title)
    expect(within(done).queryByRole('button', { name: 'Connect' })).toBeNull()
    expect(within(done).getByText('Connected')).toBeTruthy()
  })
})

describe('connected into your view', () => {
  const section = () => screen.findByRole('region', { name: 'Connected into your view' })

  it('a current pointer: theirs, with its origin; Remove the pointer stages the file without it', async () => {
    const { calls } = show(view())
    const s = await section()
    expect(within(s).getByText(DONE.title)).toBeTruthy()
    fireEvent.click(within(s).getByRole('button', { name: 'Remove the pointer' }))
    await screen.findByText(/Staged in your change/)
    const [op] = stagedTexts(calls)
    expect(readConnections(op!.text).entries).toEqual([])
  })

  it('changed since: a quiet mark, and Mark as seen stages the new version', async () => {
    const { calls } = show(view({ connected: [row({ state: 'changed' })] }))
    const s = await section()
    expect(within(s).getByText('changed since you connected')).toBeTruthy()
    fireEvent.click(within(s).getByRole('button', { name: 'Mark as seen' }))
    await screen.findByText(/Staged in your change/)
    expect(readConnections(stagedTexts(calls)[0]!.text).entries[0]!.seen).toBe('bafy-d')
  })

  // Who is no longer read may have asked to be left off, so nothing here says who: no name, no account, no title, nor the words a
  // member kept beside it (the operator's orchestrator, 30 Nov).
  it.each([['withdrawn', 'Withdrawn: the index no longer holds it (read 28 Nov).'], ['not-read', 'Not read: the index is too old to say.']])('%s: said so, when it was kept and by whom, and nothing that says whose it is', async (state, words) => {
    const r = row({ state: state as never, theirs: null, note: 'the seed library across the river', library: 'did:plc:riverbend' }); const { calls } = show(view({ connected: [r] }))
    const s = await section()
    expect(within(s).getByText(words)).toBeTruthy(); expect(within(s).getByText('Kept by steward-a, 20 Nov')).toBeTruthy()
    for (const no of [r.subject, r.subject.split('/')[2]!, 'did:plc', 'Riverbend', DONE.title, 'across the river']) expect(s.outerHTML, no).not.toContain(no)
    fireEvent.click(within(s).getByRole('button', { name: 'Remove the pointer' })); await screen.findByText(/Staged in your change/); expect(readConnections(stagedTexts(calls)[0]!.text).entries).toEqual([])
  })

  it('their owner now asks not to be connected; not read when the index is too old', async () => {
    show(view({ connected: [row({ state: 'nobody', theirs: null, library: 'Quiet Cove' }), row({ subject: OPEN.uri, state: 'not-read', theirs: null })] }))
    const s = await section()
    expect(within(s).getByText('Quiet Cove now asks not to be connected, so it is no longer drawn here.')).toBeTruthy()
    expect(within(s).getByText('Not read: the index is too old to say.')).toBeTruthy()
  })

  it('no pointers: no section', async () => {
    show(view({ connected: [] }))
    await others()
    expect(screen.queryByRole('region', { name: 'Connected into your view' })).toBeNull()
  })
})
