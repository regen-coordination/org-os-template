import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyPairSync } from 'node:crypto'
import { Hono } from 'hono'
import { makeFixtureRepo } from '../fixtures.ts'
import { openPrivateStore, type PrivateStore } from '../../server/private/store.ts'
import { clientMetadata, hubName, mountAtproto, readAtprotoConfig, type AtprotoConfig } from '../../server/session/atproto.ts'

// The name a person reads on their account's consent page is the Hub they are signing in to: its instance's own name,
// never another organisation's. No network here.

const cleanup: string[] = []
const open: PrivateStore[] = []
afterEach(() => {
  for (const s of open.splice(0)) s.close()
  for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true })
})
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'consent-name-')); cleanup.push(d); return d }
const named = (federation: string | null) => { const d = temp(); if (federation !== null) writeFileSync(join(d, 'federation.yaml'), federation); return d }
const configAt = (origin: string): AtprotoConfig => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const read = readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: JSON.stringify(privateKey.export({ format: 'jwk' })) }, { hosted: true, origin })
  if (!('config' in read) || !read.config) throw new Error('expected a config')
  return read.config
}

describe('the Hub’s name on the consent page', () => {
  it('two Hubs: each says its own instance’s name', () => {
    const at = (name: string, host: string) => clientMetadata(configAt(`https://${host}`), hubName(named(`identity:\n  name: ${name}\n`), `https://${host}`)).client_name
    expect(at('Orchard Circle', 'orchard.example')).toBe('Orchard Circle Hub')
    expect(at('Tide Library', 'tide.example')).toBe('Tide Library Hub')
  })

  it('a Hub whose name already ends in Hub does not say it twice', () =>
    expect(hubName(named('identity:\n  name: Orchard Hub\n'), 'https://orchard.example')).toBe('Orchard Hub'))

  it('an instance with no name, or no readable federation.yaml, says the address people typed', () => {
    for (const f of [null, '', 'identity: {}\n', 'identity:\n  name: "  "\n', 'identity:\n  name: 7\n', 'identity: [\n']) {
      expect(hubName(named(f), 'https://hub.orchard.example:8443')).toBe('hub.orchard.example:8443')
    }
  })

  it('a name is one line of plain words, and short', () => {
    expect(hubName(named('identity:\n  name: "Orchard\\n  Circle\\u0007\\u202Eevil"\n'), 'https://orchard.example')).toBe('Orchard Circle evil Hub')
    const long = hubName(named(`identity:\n  name: ${'a'.repeat(300)}\n`), 'https://orchard.example')
    expect(long).toBe(`${'a'.repeat(80)} Hub`)
  })

  it('a local (loopback) client carries no name: its metadata is never served', () => {
    const read = readAtprotoConfig({}, { hosted: false, origin: 'http://localhost:4419' }) as { config: AtprotoConfig }
    expect(clientMetadata(read.config, 'Orchard Circle Hub')).not.toHaveProperty('client_name')
  })

  it('the metadata a Hub serves names its own repository, and follows it when it is renamed', async () => {
    const repo = makeFixtureRepo(); cleanup.push(repo)
    writeFileSync(join(repo, 'federation.yaml'), 'identity:\n  name: Orchard Circle\n')
    const store = await openPrivateStore(repo, { dir: temp() }); open.push(store)
    const app = new Hono()
    mountAtproto(app, { repo, config: configAt('https://orchard.example'), store, hosted: true, personOf: () => null })
    const served = async () => ((await (await app.request('/oauth/client-metadata.json')).json()) as { client_name: string }).client_name
    expect(await served()).toBe('Orchard Circle Hub')
    writeFileSync(join(repo, 'federation.yaml'), 'identity:\n  name: Tide Library\n')
    expect(await served()).toBe('Tide Library Hub')
  })

  it('the sign-in module names no organisation in what it serves', () => {
    const code = readFileSync(new URL('../../server/session/atproto.ts', import.meta.url), 'utf8').split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n')
    expect(code).not.toMatch(/ReFi DAO/)
  })
})
