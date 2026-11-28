/** The portal builder's temp instances. kms loads an extension pack from its own sibling directory
 *  (`org-os-kms/src/extensions.mjs` PACKAGES_DIR), and the `org-os-network-map` pack lives in the demo instance, not
 *  beside this repository's kms. So, once per test file, the vendored layout kms documents (its own
 *  `test/vendored-alone.test.mjs`) is built in a temp dir: `packages/{toolkit-framework,org-os-kms,
 *  org-os-federation-map}` copied from this repository (the page model the bridge loads imports the map package), the
 *  fixture's pack copied beside them, `node_modules/js-yaml` linked. Each test then gets a fresh copy of
 *  `tests/fixtures/portal/` whose `packages` is a link to that vendor dir: `kmsSrc(repo)` finds kms there, and kms,
 *  loaded through its real path, finds the pack beside it. Nothing here reads a real vault or the demo instance. */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  for (const p of ['toolkit-framework', 'org-os-kms', 'org-os-federation-map']) cpSync(join(PACKAGES, p), join(root, 'packages', p), { recursive: true, filter: skip })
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
