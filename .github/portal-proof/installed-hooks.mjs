// NEVER MERGE: the resolve hook installed.mjs registers (P8). See installed.mjs.
import { appendFileSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = process.env.PROOF_REPO, NM = process.env.PROOF_NM, LOG = process.env.PROOF_LOG;
if (!REPO || !NM || !LOG) throw new Error('installed-hooks: PROOF_REPO, PROOF_NM and PROOF_LOG must be set');

/** The installed file for a source file, or undefined for a file the proof does not redirect. */
function twin(path) {
  const rel = relative(REPO, path).split(sep).join('/');
  let m;
  if ((m = /^packages\/show-rule\/src\/([\w-]+\.mjs)$/.exec(rel))) return join(NM, '@org-os/show-rule', m[1]);
  if ((m = /^packages\/toolkit-framework\/src\/(floor-lists\.mjs|record-map\.mjs)$/.exec(rel))) return join(NM, '@org-os/show-rule/floor', m[1]);
  if (rel === 'packages/atproto-core/src/reader.mjs') return join(NM, '@org-os/atproto-core/reader.mjs');
  return undefined;
}

export async function resolve(specifier, context, next) {
  const r = await next(specifier, context);
  if (!r.url.startsWith('file:')) return r;
  const path = fileURLToPath(r.url);
  const to = twin(path);
  if (to === undefined) return r;
  if (!existsSync(to)) throw new Error(`installed-hooks: ${relative(REPO, path)} has no installed twin (${to})`);
  appendFileSync(LOG, `${relative(REPO, path)} -> ${relative(NM, to)}\n`);
  return { ...r, url: pathToFileURL(to).href };
}

/** Every installed module the tests load, however they reached it (through a redirection, or the installed files' own
 *  relative imports), is written to the log too, as `loaded <path>`. */
export async function load(url, context, next) {
  if (url.startsWith('file:')) {
    const path = fileURLToPath(url);
    if (path.startsWith(NM + sep)) appendFileSync(LOG, `loaded ${relative(NM, path)}\n`);
  }
  return next(url, context);
}
