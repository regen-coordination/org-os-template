// packages/portals/scripts/sample-snapshot.mjs — writes samples/snapshot/, the invented network snapshot the package
// ships (0.4.1, item I): a network sees its page in a preview before its members publish. Every group, name, record and
// address here is invented, every address on a reserved name (.example). `sample: true` in snapshot.json: taken in a
// preview only, its age not asked; a public build refuses it. Run: node scripts/sample-snapshot.mjs [folder]
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
// the index's own function: the sample's links/state.json is made as the index makes one (0.4.2, one membership rule)
import { networkLinks } from '../src/sources/link-state.js'

const NETWORK = 'org.orgosnetwork'
const READ_AT = '2026-12-17T00:00:00.000Z'
const did = (k) => `did:plc:sample${k}`.padEnd(32, 'a')
const GROUPS = [
  { k: 'kelp', name: 'Kelp Commons', place: { name: 'Tidepool Bay', lat: 38.7, lon: -9.1 }, site: 'https://kelp-commons.example' },
  { k: 'marsh', name: 'Marsh Hall', place: { name: 'Saltmarsh', lat: 41.4, lon: 2.2 }, site: 'https://marsh-hall.example' },
  { k: 'reed', name: 'Reed Library', place: { name: 'Reedbank', lat: -23.5, lon: -46.6 }, site: 'https://reed-library.example' },
  { k: 'brine', name: 'Brine Co-op', place: { name: 'Brinewater', lat: 52.5, lon: 13.4 }, site: 'https://brine-coop.example' },
]
const note = (g, i, title, domain, kind = 'resource') => ({ uri: `at://${did(g)}/xyz.example.kb.${kind}/${i}`, did: did(g), value: { title, domain, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-10', createdAt: '2026-12-01T00:00:00Z' } })

/** The files of the snapshot, by their path in it. */
export function sampleFiles() {
  const files = {
    'certified/groups.json': { readAt: READ_AT, groups: GROUPS.map(g => ({ did: did(g.k), name: g.name, types: ['nonprofit'], place: g.place, site: g.site, short: { link: `https://certified.example/${g.k}` } })) },
    'certified/updates.json': { readAt: READ_AT, updates: [['kelp', '2026-12-15'], ['marsh', '2026-12-12'], ['reed', '2026-12-09'], ['brine', '2026-12-02']].map(([g, d], i) => ({ did: did(g), short: { date: `${d}T10:00:00Z`, link: `https://certified.example/${g}/activity/${i}` } })) },
    'records/notes.json': { collection: 'xyz.example.kb.resource', records: [
      note('kelp', 1, 'Seaweed drying racks', 'tidal farming'), note('kelp', 2, 'A shore survey, month by month', 'tidal farming'),
      note('marsh', 1, 'Keeping a seed bank damp', 'seeds'), note('reed', 1, 'Lending tools by the season', 'tool libraries'),
      note('reed', 2, 'A shelf of local seeds', 'seeds'), note('brine', 1, 'Salt pans as a shared field', 'tidal farming') ] },
    'records/profiles.json': { collection: `${NETWORK}.profile`, records: GROUPS.map(g => ({ uri: `at://${did(g.k)}/${NETWORK}.profile/self`, did: did(g.k), value: { name: g.name, createdAt: '2026-11-20T00:00:00Z' } })) },
    'records/needs.json': { collection: `${NETWORK}.need`, records: [{ uri: `at://${did('marsh')}/${NETWORK}.need/1`, did: did('marsh'), value: { status: 'open', title: 'A dry room for seed jars', createdAt: '2026-12-05T00:00:00Z' } }] },
    'records/offers.json': { collection: `${NETWORK}.offer`, records: [{ uri: `at://${did('reed')}/${NETWORK}.offer/1`, did: did('reed'), value: { status: 'open', title: 'Two seed presses to lend', createdAt: '2026-12-06T00:00:00Z' } }] },
    'records/links.json': { collection: `${NETWORK}.link`, records: [['kelp', 'brine'], ['brine', 'kelp'], ['reed', 'marsh']].map(([a, b], i) => ({ uri: `at://${did(a)}/${NETWORK}.link/${i}`, did: did(a), value: { subject: did(b), relation: 'peerOf', createdAt: '2026-11-25T00:00:00Z' } })) },
  }
  const links = files['records/links.json'].records
  files['links/state.json'] = { readAt: READ_AT, links: networkLinks(new Map(GROUPS.map(g => [did(g.k), { records: links.filter(r => r.did === did(g.k)), readAt: READ_AT }]))) }
  const text = Object.fromEntries(Object.entries(files).map(([p, v]) => [p, JSON.stringify(v, null, 2) + '\n']))
  const sums = Object.fromEntries(Object.entries(text).map(([p, t]) => [p, createHash('sha256').update(t).digest('hex')]))
  text['snapshot.json'] = JSON.stringify({ sample: true, readAt: READ_AT, accounts: GROUPS.map(g => ({ name: g.name, did: did(g.k) })), files: sums }, null, 2) + '\n'
  return text
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'samples', 'snapshot')
  for (const [p, t] of Object.entries(sampleFiles())) { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), t) }
  console.log(`wrote the sample snapshot: ${out}`)
}
