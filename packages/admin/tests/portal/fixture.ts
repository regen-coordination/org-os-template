/** The portal builder's temp instances. kms loads an extension pack from its own sibling directory
 *  (`org-os-kms/src/extensions.mjs` PACKAGES_DIR), and the `org-os-network-map` pack lives in the demo instance, not
 *  beside this repository's kms. So, once per test file, the vendored layout kms documents (its own
 *  `test/vendored-alone.test.mjs`) is built in a temp dir: `packages/{toolkit-framework,org-os-kms,
 *  org-os-federation-map}` copied from this repository (the page model the bridge loads imports the map package), the
 *  fixture's pack copied beside them, `node_modules/js-yaml` linked. Each test then gets a fresh copy of
 *  `tests/fixtures/portal/` whose `packages` is a link to that vendor dir: `kmsSrc(repo)` finds kms there, and kms,
 *  loaded through its real path, finds the pack beside it. Nothing here reads a real vault or the demo instance. */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync } from './made.ts'
import { LIBRARY_PACKAGES } from '../../lib/library-packages.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(HERE, '..', 'fixtures', 'portal')
const PACKAGES = join(HERE, '..', '..', '..')

export const PORTAL_NOW = '2026-11-05T12:00:00Z'
/** The fixture's people file's handles: none may appear in any output. */
export const HANDLES = ['h-q7', 'h-r2', 'h-s3', 'h-t4', 'h-u5', 'h-v6', 'h-w7']

export interface PortalInstance { dir: string; snapshot: () => Record<string, string>; cleanup: () => void }

/** The vendor dir: kms, the framework and the pack, as an instance that vendors them lays them out. */
export function makeVendor(): { dir: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'portal-vendor-'))
  const skip = (src: string) => !src.split(sep).some(p => p === 'node_modules' || p === 'test')
  for (const p of LIBRARY_PACKAGES) cpSync(join(PACKAGES, p), join(root, 'packages', p), { recursive: true, filter: skip })
  cpSync(join(FIXTURE, 'packages', 'org-os-network-map'), join(root, 'packages', 'org-os-network-map'), { recursive: true })
  const yamlDir = dirname(createRequire(join(PACKAGES, 'org-os-kms', 'src', 'map.mjs')).resolve('js-yaml/package.json'))
  mkdirSync(join(root, 'node_modules'), { recursive: true })
  symlinkSync(yamlDir, join(root, 'node_modules', 'js-yaml'), 'dir')
  return { dir: root, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

function walk(dir: string, rel: string, out: Record<string, string>): void {
  for (const name of readdirSync(join(dir, rel))) {
    const next = rel ? `${rel}/${name}` : name
    if (next === 'packages') continue // the vendor link, not the instance's own
    if (statSync(join(dir, next)).isDirectory()) walk(dir, next, out)
    else out[next] = readFileSync(join(dir, next), 'utf8')
  }
}

/** A fresh copy of the fixture instance, its `packages` linked to `vendor`. `edit` may change it before the test. */
export function makePortalInstance(vendor: string): PortalInstance {
  const dir = mkdtempSync(join(tmpdir(), 'portal-instance-'))
  cpSync(FIXTURE, dir, { recursive: true, filter: src => !src.startsWith(join(FIXTURE, 'packages')) })
  symlinkSync(join(vendor, 'packages'), join(dir, 'packages'), 'dir')
  return {
    dir,
    snapshot: () => {
      const out: Record<string, string> = {}
      if (existsSync(dir)) walk(dir, '', out)
      return out
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

/** An instance with no kms at all — a DAO instance: a federation file and its registries, no kms.yaml. */
export function makeDaoInstance(): PortalInstance {
  const dir = mkdtempSync(join(tmpdir(), 'portal-dao-'))
  mkdirSync(join(dir, 'data'), { recursive: true })
  cpSync(join(FIXTURE, 'federation.yaml'), join(dir, 'federation.yaml'))
  return { dir, snapshot: () => ({}), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

/** The RC-shaped portal config (spec 2026-11-12 §6.3–§6.4): a people-free portal, organisations on their own yes, a
 *  Tooling view, the `rc` skin. */
export const RC_PORTAL = [
  'centre: organization/x',
  'views: [board, projects, tooling, organisations]',
  'skin: rc',
  'people: none',
  'gate: { organizations: consent }',
  'links:',
  '  - { name: Forum, href: https://forum.example }',
  '',
].join('\n')
/** What the RC canon's people file holds that must never reach a people-free model. */
export const RC_PEOPLE_WORDS = ['Ana', 'Example', 'Brin', 'Lead-B2', 'brin-contact', 'h-a1', 'h-b2']

const RC_COMMON = `    maturity: reviewed\n    last_reviewed: '2026-11-10'\n    public_use: ok-with-caveat\n    source_lineage: repos/test-src/rc.md\n`
const RC_CANON: Record<string, string> = {
  'organization.yaml': `entries:
  x:
    title: Org X
    type: organization
    line: Org X's own line.
    url: https://x.test
    org_consent: 'yes'
    consent_note: 2026-11-10 by email ORG-CONSENT-X
    org_type: network
    contact: https://x.test/forum
    last_checked: '2026-11-01'
${RC_COMMON}  y:
    title: Org Y
    type: organization
    line: Org Y's own line.
    org_consent: unasked
${RC_COMMON}`,
  'project.yaml': `entries:
  p1:
    title: P One
    line: The first project, a tool built here.
    home: x
    tool: true
    status: active
    links:
      - "Site|https://p1.test"
    contact_fallback: the p1 forum
    lead_consent: 'yes'
    consent_note: 2026-11-10 on a call
    last_checked: '2026-11-01'
${RC_COMMON}  p2:
    title: P Two
    line: The second project, at an organisation that has not said yes.
    home: y
    status: active
    lead_consent: 'yes'
    consent_note: 2026-11-10 on a call
${RC_COMMON}  p3:
    title: P Three
    line: An independent project.
    home: independent
    home_name: Independent
    status: active
    lead_consent: 'yes'
    consent_note: 2026-11-10 on a call
${RC_COMMON}`,
  'tool.yaml': `entries:
  gardens:
    title: Gardens
    line: Community pools and conviction voting.
    url: https://gardens.test
    maker: The Gardens makers
    last_checked: '2026-11-02'
${RC_COMMON}  snap:
    title: Snap
    line: Off-chain votes.
    url: https://snap.test
    last_checked: '2026-11-02'
${RC_COMMON}`,
  'relationship-record.yaml': `entries:
  p1--uses--gardens:
    title: P One — uses — Gardens
    subject: project/p1
    predicate: uses
    object: tool/gardens
    evidence: https://p1.test/stack
    direction: directed
${RC_COMMON}  p3--uses--gardens:
    title: P Three — uses — Gardens
    subject: project/p3
    predicate: uses
    object: tool/gardens
    evidence: https://p3.test/stack
    direction: directed
${RC_COMMON}  p2--uses--snap:
    title: P Two — uses — Snap
    subject: project/p2
    predicate: uses
    object: tool/snap
    evidence: https://p2.test/stack
    direction: directed
${RC_COMMON}  x--part-of--y:
    title: Org X — part_of — Org Y
    subject: organization/x
    predicate: part_of
    object: organization/y
    evidence: https://x.test/about
    direction: directed
${RC_COMMON}`,
}
const RC_PEOPLE = `people:
  - handle: h-a1
    title: Ana Example
    full_name: Ana Example
    roles:
      - { on: project/p3, role: lead }
      - { on: project/p1, role: participant }
      - { on: organization/x, role: member }
    consent_status: 'yes'
    consent_note: 2026-11-10 by email
  - handle: h-b2
    title: Brin Lead-B2
    contact: brin-contact@p1.test
    roles:
      - { on: project/p1, role: lead }
      - { on: project/p2, role: lead }
    consent_status: 'yes'
    consent_note: 2026-11-10 by email
`

/** The fixture instance with its canon replaced by the RC-shaped one: organisation `x` (its own yes) and `y`
 *  (unasked); projects `p1` (home x, `tool: true`), `p2` (home y) and `p3` (independent, led by a person who said yes);
 *  the tools `gardens` (used by p1 and p3) and `snap` (used by p2); x `part_of` y. Everything reviewed. The portal
 *  config `RC_PORTAL` is at `portals/rc.yaml`. */
export function makeRcInstance(vendor: string): PortalInstance {
  const inst = makePortalInstance(vendor)
  const kb = join(inst.dir, 'data', 'kb')
  for (const name of readdirSync(kb)) if (name !== 'source-system.yaml') rmSync(join(kb, name))
  for (const [name, body] of Object.entries(RC_CANON)) writeFileSync(join(kb, name), body)
  writeFileSync(join(inst.dir, 'data', 'private', 'people.yaml'), RC_PEOPLE)
  mkdirSync(join(inst.dir, 'portals'), { recursive: true })
  writeFileSync(join(inst.dir, 'portals', 'rc.yaml'), RC_PORTAL)
  return inst
}
