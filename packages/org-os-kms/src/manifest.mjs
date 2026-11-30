// src/manifest.mjs — the publish manifest: what this instance has on its publication plane.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';

export const MANIFEST_PATH = 'data/kms-published.json';

export function readManifest(dir) {
  const p = join(dir, MANIFEST_PATH);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { version: 1, objects: {} };
}

export function writeManifest(dir, manifest) {
  const p = join(dir, MANIFEST_PATH);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(manifest, null, 2) + '\n');
  return p;
}

const accountIn = (uri) => /^at:\/\/(did:[^/\s]+)\//.exec(typeof uri === 'string' ? uri : '')?.[1] ?? null;

/** The accounts a manifest's records are on: the one it names, and any its own addresses name (a manifest from before it named one
 *  has only those; more than one means an account was changed under it). Empty when nothing is published. */
export function accountsOf(manifest) {
  const { publication, documents } = manifest.standardSite ?? {};
  const records = [...Object.values(manifest.objects ?? {}), ...Object.values(documents ?? {}), ...(publication ? [publication] : [])];
  if (records.length === 0 && !manifest.orphans?.length) return [];
  return [...new Set([manifest.did ?? null, ...records.map((r) => accountIn(r?.atUri))].filter(Boolean))].sort();
}

/** Why nothing may be published to `did` from this manifest, in a sentence, or null. Its unchanged notes would be skipped as
 *  already published, so the new account would be without them and nobody would be told. */
export function otherAccountReason(manifest, did) {
  const on = accountsOf(manifest);
  if (!did || on.every((a) => a === did)) return null;
  const aside = `data/kms-published.${on.filter((a) => a !== did).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
  return `the record of what is published (${MANIFEST_PATH}) is of ${on.length > 1 ? 'notes on more than one account' : 'notes on another account'} (${on.join(', ')}), and kms.yaml names ${did}. Nothing was published. If the account in kms.yaml is a mistake, put the old one back. If the library is moving, rename that file to ${aside} and publish twice: the second run writes the links between notes. What is on the old account stays there until it is removed with that account's own password.`;
}

export function slugIndex(manifest) {
  const ix = new Map();
  for (const e of Object.values(manifest.objects)) { if (!ix.has(e.slug)) ix.set(e.slug, []); ix.get(e.slug).push(e); }
  return ix;
}

export function slugFromRef(ref) {
  const i = ref.lastIndexOf('#');
  return i >= 0 ? ref.slice(i + 1) : basename(ref, extname(ref));
}
