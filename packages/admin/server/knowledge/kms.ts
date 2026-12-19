/** The one bridge to org-os-kms. Every route in this lane calls kms's own functions through here and nowhere else
 *  (spec §9, R-35): the canon's files are read by kms's adapter, the gate by kms's `selectPublic`, the page model by
 *  kms's `buildCommons` — never a second reading of `data/kb/*.yaml`.
 *
 *  kms is a sibling package that an instance may not have (kms is replaceable by design). So the import is dynamic and
 *  one module deep: without it, every route in this lane answers `{ configured: false, reason }` and the app shows one
 *  sentence instead of a broken page.
 *
 *  The types below are deliberately loose. Mirroring kms's signatures in TypeScript would be a second copy of kms's
 *  shape — the thing R-35 exists to prevent. */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LIBRARY_PACKAGES, missingPackage } from '../../lib/library-packages.mjs'

/** Where kms's code is. Two places, in this order: the repository this server serves (an org-os checkout carries
 *  `packages/org-os-kms` beside `packages/admin`), and then this package's own sibling — so a server started against
 *  another instance still finds the kms it shipped with. The *data* is always the served repository's. */
export function kmsSrc(repo: string): string {
  const beside = join(repo, 'packages', 'org-os-kms', 'src')
  if (existsSync(join(beside, 'framework.mjs'))) return beside
  return SHIPPED
}

const SHIPPED = fileURLToPath(new URL('../../../org-os-kms/src/', import.meta.url)).replace(/\/$/, '')

/** Whether what kms imports can be found from the instance's copy: js-yaml from it and from the framework beside it, and beside
 *  it the map package its page model loads (a library made before the launcher's choice carried it has none). Asked where
 *  node asks: from a file's real place, so a `packages`, or a package, that is a link counts by what it leads to. */
function depsInstalled(repo: string): boolean {
  if (vendorProblem(repo) !== null) return false
  try {
    const beside = dirname(realpathSync(join(repo, 'packages', 'org-os-kms')))
    return existsSync(join(beside, 'org-os-federation-map', 'src', 'layout.mjs')) && ['org-os-kms', 'toolkit-framework'].every(name => {
      createRequire(join(realpathSync(join(beside, name)), 'src', 'index.mjs')).resolve('js-yaml'); return true
    })
  } catch { return false }
}

/** A library's own kms copy that lacks a package it needs beside it (packages/admin/lib/library-packages.mjs), said as a
 *  sentence, or null: a copy made before the shared AT Proto core joined the list has no packages/atproto-core (line c).
 *  Asked from the copy's real place, as depsInstalled asks. Null where the library carries no kms of its own. */
export function vendorProblem(repo: string): string | null {
  let beside: string
  try { beside = dirname(realpathSync(join(repo, 'packages', 'org-os-kms'))) } catch { return null }
  const gone = LIBRARY_PACKAGES.find(name => !existsSync(join(beside, name)))
  return gone === undefined ? null : missingPackage(gone)
}

/** Where kms's code is read from in this process: the instance's own copy, or, where that copy's one dependency is not
 *  there, the one this Hub shipped with. A library just created has the packages and nothing installed, and it must open.
 *  Only that absence is passed over: a copy broken in any other way says so. Reading only: an operation that writes or
 *  publishes runs `kmsSrc`'s CLI, the instance's own, and `createClient` refuses while this is not it. */
export function kmsReadSrc(repo: string): string {
  const src = kmsSrc(repo)
  return src === SHIPPED || depsInstalled(repo) ? src : SHIPPED
}

/** One load per file, kept: kms's modules are pure, and a route reads the canon on every request.
 *
 *  Loading is `require()` of kms's ESM (Node 22.12+): kms's modules have no top-level await, and this keeps the load
 *  out of a bundler's import transform — a dev server's or a test runner's — which refuses a path outside its own root.
 *  Node's own loader resolves kms's relative imports either way. */
const modules = new Map<string, Promise<unknown>>()
const req = createRequire(import.meta.url)

function load(repo: string, rel: string): Promise<unknown> {
  const path = join(kmsReadSrc(repo), rel)
  let hit = modules.get(path)
  if (!hit) {
    hit = Promise.resolve().then(() => req(path))
    modules.set(path, hit)
    // A module that failed to load must not poison every later request with the same rejection.
    hit.catch(() => modules.delete(path))
  }
  return hit
}

/* eslint-disable @typescript-eslint/no-explicit-any -- kms's own shapes, imported as they are (see the header). */

/** The kms functions this lane calls. Each is kms's own export, untyped here on purpose. */
export interface Kms {
  loadKmsConfig: (dir: string) => any
  getAdapter: (name: string) => any
  selectPublic: (input: { dir: string; config: any; all: any[] }) => Promise<any>
  buildCommons: (input: any) => any
  readReads: (dir: string) => Record<string, any>
  readManifest: (dir: string) => any
  /** Why nothing may be published to `did` from this manifest, or null. An older kms in the instance has no such check. */
  otherAccountReason?: (manifest: any, did: string | null | undefined) => string | null
  /** Why nothing may be published while the people file kms.yaml names cannot be read, or null. An older kms has no such check. */
  peopleProblem?: (config: any) => string | null
  planeRole: (config: any) => string | null
  /** The show rule's reason for an entry kept back for a name. An older kms has no matcher and no such word. */
  keptNamed?: string
  /** The steward's preview line where no leave-off list was read (LIB5 K1). An older kms has none. */
  previewLeaveOffNote?: (n: number) => string
  /** Why a public plane will not write, by its re-gate (publish's own sentence), or null. An older kms has no such check. */
  regateRefusal?: (dir: string, config: any) => string | null
  slugFromRef: (ref: string) => string
  glyphFor: (schema: string, entities?: any) => string
  kindLabel: (schema: string) => string
  maturityMark: (maturity: string) => { shape: string; word: string } | null
  validateObject: (schema: string, object: Record<string, unknown>) => { errors?: string[]; ok?: boolean }
  isAwaitingReview: (object: Record<string, unknown>) => boolean
  /** kms's own review rules, read on an object as an edit would leave it. */
  checkInvariants: (object: Record<string, unknown>) => { ok: boolean; violations: string[] }
  isPublishable: (object: Record<string, unknown>, opts?: { schema?: string; types?: string[] }) => boolean
  publishableTypes: (config: any) => string[]
  /** The floor's public view: what the schema declares, less the private fields. Without a schema, the shared header only. */
  publicView: (object: Record<string, unknown>, opts?: { schema?: string; keep?: string[] }) => Record<string, unknown>
  /** A note as it goes out: traced with no link others can open is a draft, where the library marks (kms's `asShown`). */
  asShown: (object: Record<string, unknown>, config: any, schema?: string) => Record<string, unknown>
  privateFields: readonly string[]
  publishablePublicUse: readonly string[]
  /** kms's own field labels (KI K-14), so a field row is named as the page names it. */
  labelFor: (field: string, opts?: { config?: any; pack?: any }) => string
  /** kms's XRPC client (`atproto/client.mjs`): login, putRecord, deleteRecord. Network N2 publishes the org's own link
   *  records through it (Task 7), always with a guarded `fetchImpl`, never `globalThis.fetch`. */
  createClient: (opts: { pds: string; fetchImpl: (url: string, init: any) => Promise<any> }) => any
}

export type KmsLoad = { ok: true; kms: Kms } | { ok: false; reason: string }

/** Whether this repository carries kms at all. `reason` is the sentence the app shows. */
export function kmsPresence(repo: string): { ok: true } | { ok: false; reason: string } {
  const src = kmsReadSrc(repo)
  if (!existsSync(join(src, 'framework.mjs'))) {
    return { ok: false, reason: 'the KMS is not here (no packages/org-os-kms/src/framework.mjs). Point this repository at org-os-kms to manage a knowledge commons.' }
  }
  if (!existsSync(join(repo, 'kms.yaml'))) {
    return { ok: false, reason: 'the commons is not set up here (no kms.yaml). Setting it up writes one; until then the canon has no path.' }
  }
  return { ok: true }
}

/** kms's functions, or the sentence that says why not. Called once per request; the imports are cached. */
export async function kms(repo: string): Promise<KmsLoad> {
  const present = kmsPresence(repo)
  if (!present.ok) return present
  try {
    const [fw, config, gate, model, reads, manifest, role, icons, labels, client, unreviewed, people, show] = await Promise.all([
      load(repo, 'framework.mjs'),
      load(repo, 'config.mjs'),
      load(repo, 'gate.mjs'),
      load(repo, 'pages/model.mjs'),
      load(repo, 'reads.mjs'),
      load(repo, 'manifest.mjs'),
      load(repo, 'planes/role.mjs'),
      load(repo, 'house/icons.mjs'),
      load(repo, 'pages/labels.mjs'),
      load(repo, 'atproto/client.mjs'),
      // A copy of kms from before this rule has no such module or function, and shows a note as it is.
      load(repo, 'unreviewed.mjs').catch(() => ({})),
      load(repo, 'people.mjs').catch(() => ({})),
      load(repo, 'show.mjs').catch(() => ({})),
    ]) as any[]
    return {
      ok: true,
      kms: {
        loadKmsConfig: config.loadKmsConfig,
        getAdapter: fw.getAdapter,
        selectPublic: gate.selectPublic,
        buildCommons: model.buildCommons,
        readReads: reads.readReads,
        readManifest: manifest.readManifest,
        otherAccountReason: manifest.otherAccountReason,
        peopleProblem: people.peopleProblem,
        planeRole: role.planeRole,
        keptNamed: typeof show.KEPT_NAMED === 'string' ? show.KEPT_NAMED : undefined,
        previewLeaveOffNote: typeof show.previewLeaveOffNote === 'function' ? show.previewLeaveOffNote : undefined,
        regateRefusal: role.regateRefusal,
        slugFromRef: manifest.slugFromRef,
        glyphFor: icons.glyphFor,
        kindLabel: labels.kindLabel,
        maturityMark: (m: string) => labels.MATURITY_MARK?.[m] ?? null,
        validateObject: fw.validateObject,
        isAwaitingReview: fw.isAwaitingReview,
        checkInvariants: fw.checkInvariants,
        isPublishable: fw.isPublishable,
        publishableTypes: fw.publishableTypes,
        publicView: fw.publicView,
        asShown: unreviewed.asShown ?? ((o: Record<string, unknown>) => o),
        privateFields: fw.PRIVATE_FIELDS ?? [],
        publishablePublicUse: fw.PUBLISHABLE_PUBLIC_USE ?? [],
        labelFor: labels.labelFor,
        createClient: kmsReadSrc(repo) === kmsSrc(repo) ? client.createClient
          : () => { throw new Error(vendorProblem(repo) ?? 'This instance’s own knowledge system is not installed yet, so nothing is published from it.') },
      },
    }
  } catch (err) {
    return { ok: false, reason: `the KMS could not be loaded: ${err instanceof Error ? err.message : String(err)}` }
  }
}

/** Read one of kms's modules directly (the writer needs `yaml` handling of its own; T3 does not go through here). */
export const kmsModule = load
