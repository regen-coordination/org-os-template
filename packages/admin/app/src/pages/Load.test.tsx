// @vitest-environment jsdom
// Loading a library from the Hub (library L4): add files, give your agent what to do, take the drafts in. The page says
// where the files stay, that the Hub starts no agent, and that everything arrives unreviewed.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import Load from './Load.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import { ViewAsProvider } from '../viewAs/ViewAs.tsx'
import type { Loading, LoadingOrder } from '../api.ts'

const order = (o: Partial<LoadingOrder> = {}): LoadingOrder => ({ id: 'wo-0123456789ab', source: 'sources/spring call.md', part: null, state: 'waiting', drafts: 0, problems: [], ask: 'Draft notes from sources/spring call.md.', ...o })
const loading = (o: Partial<Loading> = {}): Loading => ({ configured: true, reason: null, leftOut: true, orders: [], ...o })
const refuse = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
const show = (l: Loading | (() => Loading), over: Record<string, unknown> = {}) => {
  const r = fetchRoutes(baseRoutes({ 'GET /api/knowledge/loading': typeof l === 'function' ? () => l() : l, ...over }))
  renderAt(<Load />, '/c/knowledge/load')
  return r
}
const file = (name: string, text: string) => Object.assign(new File([text], name), { text: async () => text })
const row = async (title: string) => (await screen.findByRole('heading', { level: 3, name: title })).closest('article')!

describe('what the library needs', () => {
  it('missing: the page says so, with one button that brings it, and then says nothing of it', async () => {
    let missing = ['argparse', 'js-yaml']
    const { calls } = show(loading(), {
      'GET /api/knowledge/needs': () => ({ library: true, missing }),
      'POST /api/knowledge/needs': () => { missing = []; return { brought: ['argparse', 'js-yaml'], missing: [], why: null } },
    })
    expect(await screen.findByText('This library is missing something it needs to work on its own.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Put it in place' }))
    await waitFor(() => expect(screen.queryByText(/missing something it needs/)).toBeNull())
    expect(calls.filter(c => c.method === 'POST').map(c => c.path)).toEqual(['/api/knowledge/needs'])
  })
  it('refused: why, in the Hub’s words', async () => {
    show(loading(), { 'GET /api/knowledge/needs': { library: true, missing: ['js-yaml'] }, 'POST /api/knowledge/needs': { brought: [], missing: ['js-yaml'], why: 'node_modules is a link to somewhere else, so the Hub does not write there.' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Put it in place' }))
    expect(await screen.findByText('node_modules is a link to somewhere else, so the Hub does not write there.')).toBeTruthy()
  })
  it('nothing missing: nothing is said', async () => {
    show(loading(), { 'GET /api/knowledge/needs': { library: true, missing: [] } })
    await screen.findByLabelText('Add files')
    expect(screen.queryByText(/missing something it needs/)).toBeNull()
  })
})

describe('adding files', () => {
  it('says where they stay, what may be added, and that the Hub starts no agent', async () => {
    show(loading())
    expect(await screen.findByText(/They stay on this machine, out of git/)).toBeTruthy()
    expect(screen.getByText(/The Hub starts no agent/)).toBeTruthy()
    const input = screen.getByLabelText('Add files') as HTMLInputElement
    expect(input.multiple).toBe(true); expect(input.accept).toBe('.md,.markdown,.txt,.csv')
  })

  it('sends each file’s name and text, and says what was added, what was there, and what was refused and why', async () => {
    const { calls } = show(loading(), { 'POST /api/knowledge/sources': { added: ['a.md'], already: ['b.txt'], refused: ['"c.md" is empty. Nothing was added.'] } })
    fireEvent.change(await screen.findByLabelText('Add files'), { target: { files: [file('a.md', 'A'), file('b.txt', 'B'), file('c.md', '')] } })
    expect(await screen.findByText('Added: a.md.')).toBeTruthy()
    expect(screen.getByText('Already here: b.txt.')).toBeTruthy()
    expect(screen.getByText('"c.md" is empty. Nothing was added.')).toBeTruthy()
    expect(calls.find(c => c.method === 'POST')!.body).toEqual({ files: [{ name: 'a.md', text: 'A' }, { name: 'b.txt', text: 'B' }, { name: 'c.md', text: '' }] })
  })

  it('a refusal of the whole is said', async () => {
    show(loading(), { 'POST /api/knowledge/sources': refuse(409, 'sources is a link to somewhere else.') })
    fireEvent.change(await screen.findByLabelText('Add files'), { target: { files: [file('a.md', 'A')] } })
    expect(await screen.findByText(/sources is a link/)).toBeTruthy()
  })

  it('a file over 1 MB is refused before it is read, with its name; nothing is sent for it', async () => {
    const { calls } = show(loading())
    const big = file('big.md', 'x'); Object.defineProperty(big, 'size', { value: 1024 * 1024 + 1 })
    fireEvent.change(await screen.findByLabelText('Add files'), { target: { files: [big] } })
    expect(await screen.findByText(/"big\.md" is over 1 MB/)).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST')).toEqual([])
  })

  it('where git would keep the files: no way to add, and the two lines that fix it', async () => {
    show(loading({ leftOut: false }))
    expect(await screen.findByText(/Git would keep added files here/)).toBeTruthy()
    expect(screen.getByText(/sources\/ and \.workorders\/ in \.gitignore/)).toBeTruthy()
    expect(screen.queryByLabelText('Add files')).toBeNull()
  })
})

describe('what is waiting', () => {
  it('each file, where it stands, and what to give the agent', async () => {
    show(loading({ orders: [order(), order({ id: 'wo-aaaaaaaaaaaa', source: 'sources/long.md', part: '1/2', state: 'drafting' })] }))
    const one = await row('spring call.md')
    expect(within(one).getByText('Waiting for your agent')).toBeTruthy()
    expect(within(one).getByText('Draft notes from sources/spring call.md.')).toBeTruthy()
    expect(within(await row('long.md, part 1 of 2')).getByText('Being drafted')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Take/ })).toBeNull()
  })

  it('drafts are taken in one set at a time, and say where they went; the review page is next', async () => {
    let l = loading({ orders: [order({ state: 'drafted', drafts: 2 })] })
    const { calls } = show(() => l, { 'POST /api/knowledge/loading/wo-0123456789ab/take': () => { l = loading({ orders: [order({ state: 'taken', drafts: 2 })] }); return { commit: 'abc', notes: ['claim-evidence/a', 'claim-evidence/b'] } } })
    fireEvent.click(within(await row('spring call.md')).getByRole('button', { name: 'Take 2 drafts in' }))
    expect(await screen.findByText(/2 notes are in the library, unreviewed\. Nothing of them is public\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Review them' }).getAttribute('href')).toBe('/c/knowledge/review')
    expect(within(await row('spring call.md')).getByText('Taken in')).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST')).toHaveLength(1)
  })

  it('drafts the gate refused say why, for the agent to mend', async () => {
    show(loading({ orders: [order({ state: 'drafted', drafts: 1, problems: ['00.yaml: provenance.origin is required'] })] }))
    expect(within(await row('spring call.md')).getByText('00.yaml: provenance.origin is required')).toBeTruthy()
  })

  it('a refusal to take in is said, and the drafts stay', async () => {
    show(loading({ orders: [order({ state: 'drafted', drafts: 1 })] }), { 'POST /api/knowledge/loading/wo-0123456789ab/take': refuse(403, 'Not taken in: the maintainer decides. Nothing was written.') })
    fireEvent.click(await screen.findByRole('button', { name: 'Take 1 draft in' }))
    expect(await screen.findByText(/the maintainer decides/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Take 1 draft in' })).toBeTruthy()
  })
})

describe('who sees it', () => {
  it('previewing as Public: nothing of it', async () => {
    fetchRoutes(baseRoutes({ 'GET /api/knowledge/loading': loading({ orders: [order()] }) }))
    renderAt(<ViewAsProvider initial={{ as: 'public' }}><Load /></ViewAsProvider>, '/c/knowledge/load')
    expect(await screen.findByText('What a group loads is its own.')).toBeTruthy()
    expect(screen.queryByText(/spring call/)).toBeNull()
  })
  it('who cannot write sees where things stand, and adds and takes nothing', async () => {
    show(loading({ orders: [order({ state: 'drafted', drafts: 1 })] }), { 'GET /api/actor': { unknown: 'x@example.test' } })
    await row('spring call.md')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Take/ })).toBeNull())
    expect(screen.queryByLabelText('Add files')).toBeNull()
  })
  it('no library: one sentence', async () => {
    show(loading({ configured: false, reason: 'the commons is not set up here', leftOut: false }))
    expect(await screen.findByText(/not set up here/)).toBeTruthy()
    expect(screen.queryByText(/Git would keep/)).toBeNull()
  })
})
