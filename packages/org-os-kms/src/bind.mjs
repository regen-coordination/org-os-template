// @org-os/kms — binds @regen-commons/toolkit-framework into org-os.
// It is BOTH a module (this code) AND an org-os profile (ships the framework pre-loaded
// as the default knowledge system). Replaceable: another host can bind the framework
// differently (a plain CLI, a SaaS, another OS) without touching the framework.
//
// (Imports the sibling framework package by relative path; the package.json declares the
//  @regen-commons/toolkit-framework dependency for published/workspace installs.)
import { listSchemas } from './framework.mjs';
import { resetPackPublish } from './pack-publish.mjs';

/** Framework schema -> the org-os registry file it populates (instance-side output). */
export const REGISTRY_BINDINGS = {
  resource: 'data/resources.yaml',
  'source-system': 'data/source-systems.yaml',
  'option-entry': 'data/option-library.yaml',
  track: 'data/tracks.yaml',
  deployment: 'data/deployments.yaml',
  'implementation-record': 'data/implementation-memory.yaml',
  'evolution-record': 'data/evolution-log.yaml',
  signal: 'data/signals.yaml',
  'contribution-record': 'data/contributions.yaml',
  'encyclopedia-entry': 'src/content/docs/kb/',
};

// Extension packs bind their OWN schemas to registries. The core map above is never mutated or overridden.
const packBindings = new Map(); // schema -> { pack, path }

export function registerRegistryBindings(packName, map = {}) {
  for (const [schema, path] of Object.entries(map)) {
    if (Object.hasOwn(REGISTRY_BINDINGS, schema)) throw new Error(`pack binding for "${schema}" (${packName}) collides with core`);
    const prev = packBindings.get(schema);
    if (prev && prev.pack !== packName) throw new Error(`pack binding for "${schema}" (${packName}) collides with pack ${prev.pack}`);
    packBindings.set(schema, { pack: packName, path });
  }
}

/** Core bindings plus the loaded packs'. */
export function registryBindings() {
  const out = { ...REGISTRY_BINDINGS };
  for (const [schema, { path }] of packBindings) out[schema] = path;
  return out;
}

export function resetRegistryBindings() { packBindings.clear(); resetPackPublish(); }

/** org-os session lifecycle -> ordered framework op-names (resolved by src/ops.mjs). */
export const LIFECYCLE_BINDINGS = {
  initialize: ['config.load', 'index.rebuild', 'review.list', 'render.dashboard', 'render.site'],
  // close ends with publish.plan, never publish: closing a session sends nothing (src/ops.mjs).
  close: ['config.load', 'csis-review', 'bridge', 'emit-contributions', 'federate.check', 'index.rebuild', 'render.site', 'render.dashboard', 'publish.plan', 'sync.push'],
};

/** Group framework objects by their target org-os registry. */
export function toOrgOsRegistries(objects = []) {
  const out = {};
  const bindings = registryBindings();
  for (const o of objects) {
    const target = bindings[o.type] || 'data/misc.yaml';
    (out[target] ||= []).push(o);
  }
  return out;
}

/**
 * The profile manifest: an org-os instance with the toolkit-framework pre-loaded as the
 * default knowledge system. Instantiating this profile yields a running knowledge commons.
 */
export function profileManifest() {
  return {
    profile: 'org-os-kms',
    default_knowledge_system: '@regen-commons/toolkit-framework',
    schemas: listSchemas(),
    registry_bindings: registryBindings(),
    lifecycle_bindings: LIFECYCLE_BINDINGS,
    federation: 'RegenOS — upstream/downstream + self-qualifying adoption',
    replaceable: true,
  };
}
