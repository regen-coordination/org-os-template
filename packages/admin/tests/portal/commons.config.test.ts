/** A portal config's `commons:` block (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A1), read as
 *  strictly as the rest of the config: an unknown key, a bad value or a bad shape is an error that names the file and
 *  what's wrong; nothing falls back to a guess. */
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { parseCommonsBlock } from '../../server/portal/commons.config.ts'
import { PortalConfigError } from '../../server/portal/config.ts'

const FILE = 'portals/river-commons.yaml'
const block = (yaml: string) => parseCommonsBlock(parse(yaml), FILE)
const FULL = `
name: River Knowledge Commons
root: commons
site: https://knowledge.river.example/
koi_health: https://koi.river.example/health
koi_rid: orn:koi-net.node:river+abc
atproto_stage: development
site_readers: Steward login
peers:
  - { name: Upstream KOI, line: their coordinator, state: proposed }
  - { name: AT Proto apps, line: read the records directly, state: running }
asks:
  - { title: The coordinator edge, text: Its node RID and the handshake URL. }
next:
  - { title: Connect, text: Once the answers are in., label: next }
`

describe('parseCommonsBlock', () => {
  it('reads a full block into the reader’s input, the root left relative for the caller to resolve', () => {
    expect(block(FULL)).toEqual({
      name: 'River Knowledge Commons', root: 'commons', site: 'https://knowledge.river.example',
      koiHealth: 'https://koi.river.example/health', koiRid: 'orn:koi-net.node:river+abc', atprotoStage: 'development', siteReaders: 'Steward login',
      peers: [{ name: 'Upstream KOI', line: 'their coordinator', state: 'proposed' }, { name: 'AT Proto apps', line: 'read the records directly', state: 'running' }],
      asks: [{ title: 'The coordinator edge', text: 'Its node RID and the handshake URL.' }],
      next: [{ title: 'Connect', text: 'Once the answers are in.', label: 'next' }],
    })
  })

  it('needs only a name, a root and a site', () => {
    expect(block('{ name: N, root: commons, site: https://s.example }')).toEqual({ name: 'N', root: 'commons', site: 'https://s.example', peers: [], asks: [], next: [] })
  })

  const refuses: [string, string, RegExp][] = [
    ['not a mapping', '[1, 2]', /commons must be a mapping/],
    ['an unknown key', '{ name: N, root: c, site: https://s.example, colour: red }', /commons: unknown key "colour"/],
    ['no name', '{ root: c, site: https://s.example }', /commons\.name is required/],
    ['no root', '{ name: N, site: https://s.example }', /commons\.root is required/],
    ['an absolute root', '{ name: N, root: /home/x/commons, site: https://s.example }', /commons\.root must be a path inside the repository/],
    ['a root that climbs out', '{ name: N, root: ../commons, site: https://s.example }', /commons\.root must be a path inside the repository/],
    ['a site that is not https', '{ name: N, root: c, site: http://s.example }', /commons\.site must be an https URL/],
    ['a health address that is not https', '{ name: N, root: c, site: https://s.example, koi_health: http://k.example/health }', /commons\.koi_health must be an https URL/],
    ['a RID that is not a KOI node', '{ name: N, root: c, site: https://s.example, koi_rid: orn:other:x }', /commons\.koi_rid must be orn:koi-net\.node:/],
    ['an unknown stage', '{ name: N, root: c, site: https://s.example, atproto_stage: beta }', /commons\.atproto_stage must be one of development, production, unset/],
    ['an unknown peer state', '{ name: N, root: c, site: https://s.example, peers: [{ name: P, line: l, state: maybe }] }', /commons\.peers\[0\]\.state must be one of proposed, running/],
    ['a peer with an unknown key', '{ name: N, root: c, site: https://s.example, peers: [{ name: P, line: l, state: running, url: x }] }', /commons\.peers\[0\]: unknown key "url"/],
    ['an ask without text', '{ name: N, root: c, site: https://s.example, asks: [{ title: T }] }', /commons\.asks\[0\]\.text is required/],
    ['an empty ask title', "{ name: N, root: c, site: https://s.example, asks: [{ title: '  ', text: t }] }", /commons\.asks\[0\]\.title must be a non-empty string/],
    ['next steps that are not a list', '{ name: N, root: c, site: https://s.example, next: soon }', /commons\.next must be a list/],
  ]
  for (const [what, yaml, why] of refuses) {
    it(`refuses ${what}, naming the file`, () => {
      expect(() => block(yaml)).toThrow(PortalConfigError)
      expect(() => block(yaml)).toThrow(new RegExp(`^${FILE.replace(/[.]/g, '\\.')}: ${why.source}`))
    })
  }
})
