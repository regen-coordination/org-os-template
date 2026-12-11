// @vitest-environment node
/** The Commons view (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A4), rendered as the portal build
 *  renders it: on the server, read without script. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { Commons, CommonsBoard } from './Commons.tsx'
import type { PortalCommons } from './commons.model.ts'

const RID = 'orn:koi-net.node:test-commons+e223f8b7'
const LIVE: PortalCommons = {
  name: 'Test Commons', site: 'https://knowledge.example', readAt: '2026-11-16T12:00:00.000Z',
  total: 2708, typed: 1481,
  origins: [{ name: 'Airtable', count: 866 }, { name: 'Blog', count: 215 }, { name: 'Podcast', count: 84 }, { name: 'Registry & topics', count: 62 }],
  types: [{ name: 'claim-evidence', count: 341 }, { name: 'resource', count: 628 }],
  koi: { status: 'live', address: 'https://koi.example/koi-net', rid: RID, admission: 'allowlist', peers: 0, checkedAt: '2026-11-16T12:00:00.000Z' },
  atproto: { did: 'did:plc:test', records: 1607, lexicons: ['xyz.example.kb.resource', 'xyz.example.kb.signal'], stage: 'development' },
  mcp: { endpoint: 'https://knowledge.example/mcp', tools: ['search_commons', 'get_page'] },
  api: { address: 'https://knowledge.example/api/index.json', readers: 'Steward login' },
  peers: [{ name: 'Regen KOI', line: 'their coordinator', state: 'proposed' }, { name: 'AT Proto apps', line: 'read the records directly', state: 'running' }],
  asks: [{ title: 'The coordinator edge', text: 'Its node RID and the handshake URL.' }, { title: 'Which types', text: 'All, or only some.' }],
  next: [{ title: 'Connect to Regen KOI', text: 'Once the answers are in.', label: 'next' }],
}
const SNAPSHOT: PortalCommons = { ...LIVE, koi: { status: 'snapshot', address: null, rid: null, admission: null, peers: null, checkedAt: null } }

const text = (html: string) => html.replace(/<wbr\/?>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ')
const page = (c: PortalCommons, extra: Partial<Parameters<typeof Commons>[0]> = {}) => renderToString(<Commons commons={c} {...extra} />)
/** The part of the HTML inside the element carrying `attr`, to its first closing `tag`. */
const part = (html: string, attr: string, tag: string) => {
  const at = html.indexOf(attr)
  return at < 0 ? '' : html.slice(at, html.indexOf(`</${tag}>`, at))
}

describe('the board: sources → the commons → ways in → peers', () => {
  const board = () => renderToString(<CommonsBoard commons={LIVE} />)

  it('lists every source with its count, and the commons with its total and typed objects', () => {
    const t = text(board())
    for (const s of LIVE.origins) expect(t).toContain(`${s.name} ${s.count.toLocaleString('en-US')}`)
    expect(t).toContain('2,708')
    expect(t).toContain('1,481 typed')
  })

  it('names each way in with what can be said of it today', () => {
    const t = text(board())
    expect(t).toContain('KOI node Live · allowlist')
    expect(t).toContain('AT Proto Development identity')
    expect(t).toContain('MCP Personal token')
    expect(t).toContain('JSON API Steward login')
  })

  it('draws a proposed peer as proposed, apart from a running one', () => {
    const html = board()
    expect(html).toMatch(/data-state="proposed"[^>]*>[\s\S]*?Regen KOI/)
    expect(html).toMatch(/data-state="running"[^>]*>[\s\S]*?AT Proto apps/)
  })
})

describe('the KOI node: a status is never guessed', () => {
  it('live: says Live and shows the node’s address, RID, access and peers', () => {
    const koi = text(part(page(LIVE), 'id="commons-way-koi"', 'section'))
    expect(koi).toContain('Live')
    expect(koi).toContain('https://koi.example/koi-net')
    expect(koi).toContain(RID)
    expect(koi).toContain('allowlist · 0 peers')
  })

  it('shows the node’s address as an ID, not a link: koi-net answers POSTs, and a click would only get a 404', () => {
    const koi = part(page(LIVE), 'id="commons-way-koi"', 'section')
    expect(koi).not.toContain('href="https://koi.example/koi-net"')
    expect(koi).toContain('<code class="commons-id">https:<wbr/>/<wbr/>/<wbr/>koi.<wbr/>example/<wbr/>koi-net</code>')
  })

  it('breaks an ID only after its separators, never inside a word', () => {
    const koi = part(page(LIVE), 'id="commons-way-koi"', 'section')
    expect(koi).toContain('orn:<wbr/>koi-net.<wbr/>node:<wbr/>test-commons+<wbr/>e223f8b7')
  })

  it('not read: a snapshot, never Live, and what was not read says so', () => {
    const html = page(SNAPSHOT)
    const koi = text(part(html, 'id="commons-way-koi"', 'section'))
    expect(koi).toContain('Snapshot · health not read')
    expect(koi).not.toContain('Live')
    expect(koi).toContain('not read at build')
    expect(text(renderToString(<CommonsBoard commons={SNAPSHOT} />))).toContain('KOI node Snapshot · health not read')
  })
})

describe('what’s inside: both numbers, and why they differ', () => {
  it('says the node’s objects and AT Proto’s records, and how many typed objects are only in the API', () => {
    const t = text(page(LIVE))
    expect(t).toContain('2,708 objects on the KOI node')
    expect(t).toContain('1,607 records on AT Proto')
    expect(t).toContain('126 typed objects have no page')
  })

  it('says nothing about a gap there isn’t', () => {
    expect(text(page({ ...LIVE, atproto: { ...LIVE.atproto, records: 1481 } }))).not.toContain('have no page')
  })

  it('lists the API’s types with their counts', () => {
    const t = text(page(LIVE))
    expect(t).toContain('628 resource')
    expect(t).toContain('341 claim-evidence')
  })
})

describe('the other ways in', () => {
  it('AT Proto: the DID, the records, the lexicons, the stage', () => {
    const t = text(part(page(LIVE), 'id="commons-way-atproto"', 'section'))
    for (const s of ['did:plc:test', '1,607 records', 'xyz.example.kb.resource', 'xyz.example.kb.signal', 'Development identity']) expect(t).toContain(s)
  })

  it('MCP: the endpoint and its tools', () => {
    const t = text(part(page(LIVE), 'id="commons-way-mcp"', 'section'))
    for (const s of ['https://knowledge.example/mcp', '2 read-only tools', 'search_commons', 'get_page']) expect(t).toContain(s)
  })

  it('the JSON API: its index and who can read it', () => {
    const t = text(part(page(LIVE), 'id="commons-way-api"', 'section'))
    expect(t).toContain('https://knowledge.example/api/index.json')
    expect(t).toContain('Steward login')
  })
})

describe('commons.css', () => {
  const css = readFileSync(new URL('../design/css/commons.css', import.meta.url), 'utf8')
  const source = readFileSync(new URL('./Commons.tsx', import.meta.url), 'utf8')
  const sheetClasses = new Set([...css.matchAll(/\.(commons-[a-z-]+)/g)].map(m => m[1]))

  it('styles every commons- class the view draws', () => {
    const drawn = [...new Set([...source.matchAll(/className="([^"]+)"/g)].flatMap(m => m[1]!.split(' ')).filter(c => c.startsWith('commons-')))]
    expect(drawn.length).toBeGreaterThan(10)
    for (const c of drawn) expect(sheetClasses.has(c), c).toBe(true)
  })

  it('lets IDs and lines wrap anywhere, so a node RID never pushes a phone-width page sideways', () => {
    for (const rule of ['.commons-id', '.commons-line']) expect(css).toMatch(new RegExp(`\\${rule} \\{[^}]*overflow-wrap: anywhere`))
  })

  it('never breaks an ID mid-word on a wide page (no word-break: break-all)', () => {
    expect(css).not.toContain('break-all')
  })

  it('gives the pill radius to pills only: boxes are cards, not ovals', () => {
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(m => m[2]!.includes('--radius-chip'))
    expect(rules.length).toBeGreaterThan(0)
    for (const m of rules) expect(m[1]!.trim(), m[1]).toMatch(/pill/)
  })

  it('takes house tokens only: no literal colour', () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })
})

describe('the sections', () => {
  it('numbers the four sections in order, with the asks in theirs, in order', () => {
    const html = page(LIVE)
    const ids = [...html.matchAll(/<section class="portal-sec" id="([^"]+)"/g)].map(m => m[1])
    expect(ids).toEqual(['commons-inside', 'commons-ways', 'commons-asks', 'commons-next'])
    const asks = text(part(html, 'id="commons-asks"', 'section'))
    expect(asks.indexOf('The coordinator edge')).toBeLessThan(asks.indexOf('Which types'))
    expect(text(part(html, 'id="commons-next"', 'section'))).toContain('next Connect to Regen KOI')
  })

  it('leaves out the asks and the next steps when the config has none', () => {
    const html = page({ ...LIVE, asks: [], next: [] })
    expect(html).not.toContain('id="commons-asks"')
    expect(html).not.toContain('id="commons-next"')
  })

  it('takes the config’s names and leads over the defaults', () => {
    const t = text(page(LIVE, { names: { asks: 'With Regen KOI' }, leads: { asks: 'What connecting needs.' } }))
    expect(t).toContain('With Regen KOI')
    expect(t).toContain('What connecting needs.')
  })
})
