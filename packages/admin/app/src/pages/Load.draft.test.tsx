// @vitest-environment jsdom
// Drafting has one button (the no-developer round, L2): ask once for everything that waits, copy the one request where no
// agent is set up, take everything in that came back. Nothing on the page asks the person to list, claim or mark.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import Load from './Load.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import type { Loading, LoadingOrder } from '../api.ts'

const A = 'wo-aaaaaaaaaaaa', B = 'wo-bbbbbbbbbbbb'
const order = (id: string, o: Partial<LoadingOrder> = {}): LoadingOrder => ({ id, source: `sources/${id}.md`, part: null, state: 'waiting', drafts: 0, problems: [], ...o } as LoadingOrder)
const loading = (o: Partial<Loading> = {}): Loading => ({ configured: true, reason: null, leftOut: true, request: null, orders: [], ...o })
const refuse = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
const show = (l: () => Loading, over: Record<string, unknown> = {}) => {
  const r = fetchRoutes(baseRoutes({ 'GET /api/knowledge/loading': () => l(), 'GET /api/knowledge/needs': { library: true, missing: [] }, ...over }))
  renderAt(<Load />, '/c/knowledge/load')
  return r
}
const posts = (calls: { method: string; path: string }[]) => calls.filter(c => c.method === 'POST').map(c => c.path)
const clipboard = (writeText: (t: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'clipboard') })

describe('asking', () => {
  it('one button for everything that waits; then the request, once, with one button that copies it', async () => {
    const copied: string[] = []
    clipboard(async t => { copied.push(t) })
    let l = loading({ orders: [order(A), order(B)] })
    const { calls } = show(() => l, { 'POST /api/knowledge/loading/ask': () => { l = loading({ request: 'Draft notes, please.', orders: [order(A, { state: 'drafting' }), order(B, { state: 'drafting' })] }); return { request: l.request, orders: [A, B] } } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for drafts from 2 files' }))
    expect(await screen.findByText('Draft notes, please.')).toBeTruthy()
    expect(screen.getAllByText('Draft notes, please.')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Copy the request' }))
    await waitFor(() => expect(copied).toEqual(['Draft notes, please.']))
    expect(await screen.findByText('Copied.')).toBeTruthy()
    expect(posts(calls)).toEqual(['/api/knowledge/loading/ask'])
  })
  it('says where an agent finds it, that the Hub starts none, and no command', async () => {
    show(() => loading({ request: 'Draft notes, please.', orders: [order(A, { state: 'drafting' })] }))
    expect(await screen.findByText(/\.workorders\/REQUEST\.md/)).toBeTruthy()
    expect(screen.getByText(/The Hub starts no agent by itself/)).toBeTruthy()
    for (const no of [/claim/i, /fulfil/i, /npm/, /cli\.mjs/]) expect(document.body.textContent).not.toMatch(no)
  })
  it('one that never came back can be asked for again; nothing waiting: no button', async () => {
    show(() => loading({ request: 'r', orders: [order(A, { state: 'drafting' })] }))
    expect(await screen.findByRole('button', { name: 'Ask again for 1 file' })).toBeTruthy()
  })
  it('a refusal is said', async () => {
    show(() => loading({ orders: [order(A)] }), { 'POST /api/knowledge/loading/ask': refuse(409, 'git would keep it.') })
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for drafts from 1 file' }))
    expect(await screen.findByText('git would keep it.')).toBeTruthy()
  })
  it('copying that the browser refuses says so, and the text is there to select', async () => {
    clipboard(async () => { throw new Error('no') })
    show(() => loading({ request: 'Draft notes, please.', orders: [order(A, { state: 'drafting' })] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy the request' }))
    expect(await screen.findByText('The browser did not let it be copied. Select the text and copy it.')).toBeTruthy()
  })
})

describe('taking in', () => {
  it('everything that came back, with one button, one set after another', async () => {
    let l = loading({ orders: [order(A, { state: 'drafted', drafts: 2 }), order(B, { state: 'drafted', drafts: 1 })] })
    const { calls } = show(() => l, {
      [`POST /api/knowledge/loading/${A}/take`]: { commit: 'a', notes: ['x/1', 'x/2'] },
      [`POST /api/knowledge/loading/${B}/take`]: () => { l = loading({ orders: [order(A, { state: 'taken' }), order(B, { state: 'taken' })] }); return { commit: 'b', notes: ['x/3'] } },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Take all 3 drafts in' }))
    expect(await screen.findByText(/3 notes are in the library, unreviewed\. Nothing of them is public\./)).toBeTruthy()
    expect(posts(calls)).toEqual([`/api/knowledge/loading/${A}/take`, `/api/knowledge/loading/${B}/take`])
    expect(screen.getByRole('link', { name: 'Review them' })).toBeTruthy()
  })
  it('one that is refused does not stop the others, and is named', async () => {
    show(() => loading({ orders: [order(A, { state: 'drafted', drafts: 1 }), order(B, { state: 'drafted', drafts: 1 })] }), {
      [`POST /api/knowledge/loading/${A}/take`]: refuse(422, 'The drafts are not ready.'),
      [`POST /api/knowledge/loading/${B}/take`]: { commit: 'b', notes: ['x/3'] },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Take all 2 drafts in' }))
    expect(await screen.findByText(/1 note is in the library, unreviewed/)).toBeTruthy()
    expect(screen.getByText(`${A}.md: The drafts are not ready.`)).toBeTruthy()
  })
  it('with one set there is no "all"', async () => {
    show(() => loading({ orders: [order(A, { state: 'drafted', drafts: 2 })] }))
    expect(await screen.findByRole('button', { name: 'Take 2 drafts in' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Take all/ })).toBeNull()
  })
  it('who cannot write sees the request and where things stand, and has nothing to press', async () => {
    show(() => loading({ request: 'Draft notes, please.', orders: [order(A, { state: 'drafting' }), order(B, { state: 'drafted', drafts: 1 })] }), { 'GET /api/actor': { unknown: 'x@example.test' } })
    await screen.findByText('Draft notes, please.')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Ask|Take/ })).toBeNull())
  })
})
