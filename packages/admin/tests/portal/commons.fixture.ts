/** A small commons checkout for the Commons reader's tests, and its node's /health. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { mkdtempSync } from './made.ts'

function put(root: string, rel: string, body: unknown) {
  const file = join(root, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body))
}

/** A small commons checkout: 10 objects on the node (4 typed), 5 records on AT Proto (one more than the node's typed
 *  ones: an object with no page), two MCP tools. */
export function commons(): string {
  const root = mkdtempSync(join(tmpdir(), 'commons-'))
  put(root, 'app/public/.well-known/koi-manifest.json', {
    node: 'test-commons', status: 'a snapshot', node_url: null, object_count: 10,
    by_sensor: { airtable: 3, blog: 2, kb: 4, topics: 1 },
  })
  put(root, 'app/public/.well-known/knowledge.json', {
    type: 'KnowledgeManifest', did: 'did:plc:test',
    exchange: { published_domains: ['xyz.example.kb.resource', 'xyz.example.kb.signal'], subscribed_domains: [] },
  })
  put(root, 'app/public/api/index.json', { name: 'test API', endpoints: [] })
  put(root, 'app/public/api/resource.json', { count: 3, items: [1, 2, 3].map(i => ({ id: `r${i}`, atUri: `at://did:plc:test/xyz.example.kb.resource/r${i}` })) })
  put(root, 'app/public/api/signal.json', { count: 3, items: [{ id: 's1', atUri: 'at://did:plc:test/xyz.example.kb.signal/s1' }, { id: 's2', atUri: 'at://did:plc:test/xyz.example.kb.signal/s2' }, { id: 's3' }] })
  put(root, 'app/src/lib/mcp/core.mjs', "export const TOOL_DEFS = [\n  def('search_commons', 'Search.', {}),\n  def('get_page', 'Read one page.', {}),\n]\n")
  return root
}

export const HEALTH = {
  status: 'ok', node_rid: 'orn:koi-net.node:test-commons+abc', base_url: 'https://koi.example/koi-net', access: 'allowlist', peers: 0,
  objects: 11, last_scan: { by_sensor: { airtable: { published: 3 }, blog: { published: 3 }, kb: { published: 4 }, topics: { published: 1 } } },
}
