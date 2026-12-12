// src/config.mjs
// Thin wrapper over the framework's loadConfig: reads <dir>/kms.yaml, validates the keys
// org-os-kms needs, and guarantees an object (never null) so callers can rely on it.
// Declared extension packs are registered here — before any op can run — and exposed as config.packs.
import * as fw from './framework.mjs';
import { loadExtensions } from './extensions.mjs';
import { PEOPLE, peopleNames } from './people.mjs';

export function loadKmsConfig(dir = '.', { packagesDir } = {}) {
  const cfg = fw.loadConfig(dir);
  if (!cfg) throw new Error(`not an initialized instance (no kms.yaml): ${dir}`);
  if (!cfg.adapter) throw new Error('kms.yaml: missing "adapter"');
  // target: "" is a valid value (the instance dir itself), so only reject a truly-absent target
  if (cfg.target === undefined) throw new Error('kms.yaml: missing "target"');
  const packs = loadExtensions(cfg, packagesDir ? { packagesDir } : {});
  // render.fonts defaults to 'house' (the vendored fonts); an explicit 'system' is kept.
  const render = { ...(cfg.render || {}) };
  if (render.fonts === undefined) render.fonts = 'house';
  // The people file's names go with the config, so every surface judges a steward by them (src/stewards.mjs).
  const people = peopleNames(dir, cfg);
  return { peers: {}, connectors: [], publish: {}, extensions: [], ...cfg, render, packs, ...(people ? { [PEOPLE]: people } : {}) };
}
