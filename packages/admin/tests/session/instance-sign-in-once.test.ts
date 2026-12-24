import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 0.7.8: one answer of GET /api/session is made from one reading of house/sign-in.yaml, so an edit that lands between two
// readings can never give a card with one version's ways and the other's words.
vi.mock('node:fs', async original => {
  const fs = await original<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) }
})
const { signInCard } = await import('../../server/session/instanceSignIn.ts')

let repo = ''
afterEach(() => rmSync(repo, { recursive: true, force: true }))

describe('signInCard', () => {
  it('reads the file once', () => {
    repo = mkdtempSync(join(tmpdir(), 'sign-in-once-'))
    mkdirSync(join(repo, 'house'))
    writeFileSync(join(repo, 'house', 'sign-in.yaml'), 'offer: [email]\nhelp: { text: Hi }\n')
    vi.mocked(readFileSync).mockClear()
    expect(signInCard(repo, ['email', 'atproto'])).toEqual({ offer: ['email'], help: { text: 'Hi' } })
    expect(vi.mocked(readFileSync).mock.calls.filter(([p]) => String(p).endsWith('sign-in.yaml'))).toHaveLength(1)
  })
})
