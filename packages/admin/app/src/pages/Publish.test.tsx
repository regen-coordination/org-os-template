// @vitest-environment jsdom
// Close and publish (the no-developer round, L3): what would go out, the address, one button, one download, one check.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Publish from './Publish.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import { ViewAsProvider } from '../viewAs/ViewAs.tsx'

const P = '/api/knowledge/publication'
const view = (o: Record<string, unknown> = {}) => ({
  seen: 'abc', address: { value: 'https://library.alder.example', problem: null }, folder: 'public', leftOut: true, refused: null, sends: false,
  may: { direct: true, sentence: 'Applies directly.' }, written: null,
  goes: [
    { record: 'knowledge:claim-evidence/held', title: 'Read and held', kind: 'Claim', mark: null, standing: 'new' },
    { record: 'knowledge:claim-evidence/traced', title: 'Traced', kind: 'Claim', mark: 'Unreviewed', standing: 'there' },
  ],
  leaves: [], stays: [{ title: 'Only a draft', kind: 'Claim', why: 'not reviewed: it may be shown only as source-linked-unreviewed' }], ...o,
})
const refuse = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
const show = (v: unknown, over: Record<string, unknown> = {}) => {
  const r = fetchRoutes(baseRoutes({ [`GET ${P}`]: typeof v === 'function' ? v : () => v, 'GET /api/knowledge/needs': { library: true, missing: [] }, ...over }))
  renderAt(<Publish />, '/c/knowledge/publish')
  return r
}
const row = async (title: string) => (await screen.findByText(title)).closest('li')!
const BUTTON = 'Close and write the public files'

describe('what would go out', () => {
  it('each note, the unreviewed one marked, what is new said; what stays home and why', async () => {
    show(view())
    expect(within(await row('Read and held')).getByText('New')).toBeTruthy()
    expect(within(await row('Read and held')).queryByText('Unreviewed')).toBeNull()
    expect(within(await row('Traced')).getByText('Unreviewed')).toBeTruthy()
    expect(within(await row('Only a draft')).getByText(/not reviewed/)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Goes out' })).toBeTruthy(); expect(screen.getByRole('region', { name: 'Stays home' })).toBeTruthy()
  })
  it('says that nothing is sent anywhere, and which folder it ends in', async () => {
    show(view())
    expect(await screen.findByText(/Nothing is sent anywhere/)).toBeTruthy(); expect(screen.getByText(/the folder public/)).toBeTruthy()
  })
  it('one that leaves is named', async () => { show(view({ leaves: [{ title: 'Old note' }] })); expect(within(await row('Old note')).getByText('No longer goes out')).toBeTruthy() })
  it('nothing to go out: said, and there is no button', async () => {
    show(view({ goes: [], refused: 'Nothing may go out yet.' }))
    expect(await screen.findByText('Nothing may go out yet.')).toBeTruthy(); expect(screen.queryByRole('button', { name: BUTTON })).toBeNull()
  })
})

describe('one button', () => {
  it('sends what was shown and nothing else, says what was written, and then offers the download and the check', async () => {
    let v = view()
    const { calls } = show(() => v, { [`POST ${P}`]: () => { v = view({ written: { files: 11, at: '2026-11-29' } }); return { files: 11, commit: 'abc1234', sent: false } } })
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }))
    expect(await screen.findByText('11 files are in the folder public. Nothing was sent.')).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST')).toEqual([{ method: 'POST', path: P, body: { seen: 'abc' } }])
    const link = await screen.findByRole('link', { name: 'Download the files' })
    expect(link.getAttribute('href')).toBe(`${P}/zip`); expect(link.hasAttribute('download')).toBe(true)
    expect(screen.getByRole('button', { name: 'Check the address' })).toBeTruthy()
  })
  it('a refusal is said, and what would go out is read again', async () => {
    const { calls } = show(view(), { [`POST ${P}`]: refuse(409, 'What would go out has changed since it was shown.') })
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }))
    expect(await screen.findByText('What would go out has changed since it was shown.')).toBeTruthy()
    expect(calls.filter(c => c.path === P && c.method === 'GET').length).toBeGreaterThan(1)
  })
  it('who may not: the rule’s sentence in place of the button', async () => {
    show(view({ may: { direct: false, sentence: 'The maintainer decides.' } }))
    expect(await screen.findByText('The maintainer decides.')).toBeTruthy(); expect(screen.queryByRole('button', { name: BUTTON })).toBeNull()
  })
  it('previewing as Public: nothing of it', async () => {
    fetchRoutes(baseRoutes({ [`GET ${P}`]: view() })); renderAt(<ViewAsProvider initial={{ as: 'public' }}><Publish /></ViewAsProvider>, '/c/knowledge/publish')
    expect(await screen.findByText('What a group publishes is decided by its members.')).toBeTruthy(); expect(screen.queryByText('Only a draft')).toBeNull()
  })
})

describe('the address', () => {
  it('none set: asked for here, and the button waits for it', async () => {
    let v = view({ address: { value: null, problem: 'publish.base_url is required' } })
    const { calls } = show(() => v, { [`POST ${P}/address`]: () => { v = view(); return { address: 'https://library.alder.example' } } })
    const input = await screen.findByLabelText('The address these files will be served at')
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull()
    fireEvent.change(input, { target: { value: 'https://library.alder.example' } }); fireEvent.click(screen.getByRole('button', { name: 'Save the address' }))
    expect(await screen.findByRole('button', { name: BUTTON })).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([{ address: 'https://library.alder.example' }])
    expect(document.body.textContent).not.toMatch(/base_url|kms\.yaml/)
  })
  it('refused: why, and what was typed stays', async () => {
    show(view({ address: { value: null, problem: 'x' } }), { [`POST ${P}/address`]: refuse(422, 'It has to start with https://.') })
    const input = await screen.findByLabelText('The address these files will be served at') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'http://x' } }); fireEvent.click(screen.getByRole('button', { name: 'Save the address' }))
    expect(await screen.findByText('It has to start with https://.')).toBeTruthy(); expect(input.value).toBe('http://x')
  })
})

describe('check the address', () => {
  const written = view({ written: { files: 11, at: '2026-11-29' } })
  it('asks before it reaches the network by being pressed, and says what it found', async () => {
    const { calls } = show(written, { [`POST ${P}/check`]: { ok: true, lines: ['The files at https://library.alder.example are the same as the ones written here.'] } })
    await screen.findByRole('button', { name: 'Check the address' })
    expect(calls.some(c => c.path === `${P}/check`)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Check the address' }))
    expect(await screen.findByText(/are the same as the ones written here/)).toBeTruthy()
  })
  it('each thing wrong is a line of its own', async () => {
    show(written, { [`POST ${P}/check`]: { ok: false, lines: ['.well-known/knowledge.json is not there.', 'api/claim-evidence.json is not what was written.'] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Check the address' }))
    expect(await screen.findByText('.well-known/knowledge.json is not there.')).toBeTruthy(); expect(screen.getByText('api/claim-evidence.json is not what was written.')).toBeTruthy()
  })
  it('before anything is written there is nothing to check or download', async () => {
    show(view()); await screen.findByRole('button', { name: BUTTON })
    expect(screen.queryByRole('button', { name: 'Check the address' })).toBeNull(); expect(screen.queryByRole('link', { name: 'Download the files' })).toBeNull()
  })
})
