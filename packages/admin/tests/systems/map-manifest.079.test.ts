import { describe, it, expect } from 'vitest'
import { ALL_READ, hosted, put, world } from '../workspace/file-reads.079.fixtures.ts'

// GET /api/systems/map/manifest reads data/systems.yaml, so it asks the reader first (0.7.9): a member the `files` section
// keeps from that file is answered as in a house with no Systems. repos.manifest.json is every member's to read.
const KEPT = '  files:\n    default: members\n    paths: { data/systems.yaml: "role:steward" }\n'
const repoWithMap = (files: string | null) => {
  const repo = world(files)
  put(repo, 'repos.manifest.json', JSON.stringify({ repositories: [{ name: 'one', url: 'https://github.com/example-org/one' }, { name: 'two', url: 'https://github.com/example-org/two' }] }))
  put(repo, 'data/systems.yaml', 'schema_version: "2.0"\nsystems:\n  - { id: one, kind: repo, name: One, url: "https://github.com/example-org/one" }\n')
  return repo
}
const PATH = '/api/systems/map/manifest'

describe('GET /api/systems/map/manifest', () => {
  it('a member kept from data/systems.yaml is answered as in a house with no Systems', async () => {
    const h = await hosted(repoWithMap(KEPT))
    const none = repoWithMap(KEPT)
    put(none, 'data/systems.yaml', 'schema_version: "2.0"\nsystems: []\n')
    const empty = await hosted(none)
    const lead = await (await h.ask(PATH, h.lead)).text()
    expect(lead).toBe(await (await empty.ask(PATH, empty.steward)).text())
    expect((JSON.parse(lead) as { imports: { name: string }[] }).imports.map(i => i.name)).toEqual(['one', 'two'])
    expect((await (await h.ask(PATH, h.steward)).json() as { imports: { name: string }[] }).imports.map(i => i.name)).toEqual(['two'])
  })
  it('a member who reads it, or a house with no files section: the repositories no System names yet', async () => {
    for (const files of [null, ALL_READ]) {
      const h = await hosted(repoWithMap(files))
      expect((await (await h.ask(PATH, h.lead)).json() as { imports: { name: string }[] }).imports.map(i => i.name)).toEqual(['two'])
    }
  })
})
