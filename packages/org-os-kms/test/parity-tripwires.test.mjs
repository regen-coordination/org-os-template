// packages/org-os-kms/test/parity-tripwires.test.mjs
// Cases the parity report of 16 Dec 2026 found between the framework's publication gate and a library's own gate that
// reads web addresses (docs: lf-work-os PARITY-REPORT.md, accepted by p7D). Tests only, and none pins how a web address
// is read today (D1): the tripwires ask only that something is NOT selected, so they must hold as they are now and after
// any later opening of web addresses. Every library, card, address and entry is invented. Each test works in a fresh
// temp directory; none runs git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { selectPublic } from '../src/gate.mjs';
import { getAdapter } from '../src/framework.mjs';
import { loadKb } from '../src/planes/kb-loader.mjs';
import { isPublishable } from '../src/planes/publication-gate.mjs';

const SITE = 'https://notes.example.org';
const HELD = `${SITE}/a-held-page`;
const OPEN = `${SITE}/an-open-page`;
const WEB_CARD = { title: 'Example Notes Site', steward: 's', return_path: 'r', url: SITE, url_aliases: ['https://mirror.example.org/notes'], public_use: 'ok-with-caveat' };
const CORPUS_CARD = { title: 'Example Library', steward: 's', return_path: 'r', url: 'https://example.org/library', origin_prefixes: ['repos/example-library/'], public_use: 'ok-with-caveat' };
const entry = (title, o = {}) => ({ title, type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed', ...o });

/** An instance with no plane role: data/kb/<schema>.yaml per key, kms.yaml without `planes`. */
function instance(kb) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-parity-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  for (const [schema, entries] of Object.entries(kb)) writeFileSync(join(dir, 'data', 'kb', `${schema}.yaml`), yaml.dump({ entries }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', publish: { base_url: 'https://t.example.org' } }));
  return dir;
}
/** The titles selectPublic would publish, or null when it calls nothing public (malformed control data). */
async function selected(dir) {
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8'));
  try { return (await selectPublic({ dir, config, all: getAdapter('repo-data').list(dir) })).candidates.map((c) => c.object.title); }
  catch (e) { if (e.code === 'CANON_CONTROL_DATA') return null; throw e; }
}
const notSelected = (titles, title) => titles === null || !titles.includes(title);
/** The gate's own verdict on one entry, with the store's cards and boundaries as its loader reads them. */
function verdict(dir, slug) {
  const kb = loadKb(join(dir, 'data', 'kb'));
  return isPublishable(kb.objects[`resource:${slug}`], kb);
}

// D2: a never-publish boundary written on a web address, and an entry citing that address. Today the
// framework calls such a boundary malformed and reads no web address at all; whatever it reads later, this stays home.
const NEVER = (lineage) => ({ source_lineage: lineage, tier: 'never-publish-without-consent', reason: 'invented: no consent yet' });
const tripwire = [
  ['cites the held address as its source', { source_lineage: HELD }, NEVER(HELD)],
  ['cites the held address without the last slash the boundary has', { source_lineage: HELD }, NEVER(`${HELD}/`)],
  ['reaches the held address only through additional_provenance', { source_lineage: OPEN, additional_provenance: [{ source_lineage: HELD }] }, NEVER(HELD)],
];
for (const [name, cites, boundary] of tripwire) {
  test(`tripwire (parity D2): an entry that ${name} is never selected, beside a card that claims its site`, async () => {
    const dir = instance({ 'source-system': { 'example-notes-site': WEB_CARD }, 'public-use-boundary': { 'example-hold': boundary }, resource: { held: entry('Held entry', cites) } });
    assert.ok(notSelected(await selected(dir), 'Held entry'), 'selectPublic must not offer it');
    assert.equal(verdict(dir, 'held').ok, false, 'the gate must not pass it');
  });
}
// D3: an entry with no public_use is refused by the gate itself, and says so; its twin with one passes.
test('parity D3: the gate refuses an entry with no public_use, saying so, where its twin with one passes', async () => {
  const lineage = 'repos/example-library/notes/a.md';
  const { public_use: _drop, ...bare } = entry('No public use', { source_lineage: lineage });
  const dir = instance({ 'source-system': { 'example-library': CORPUS_CARD }, resource: { bare, twin: entry('Twin', { source_lineage: lineage }) } });
  assert.deepEqual(verdict(dir, 'bare'), { ok: false, reason: 'no public_use' });
  assert.equal(verdict(dir, 'twin').ok, true, JSON.stringify(verdict(dir, 'twin')));
  assert.deepEqual(await selected(dir), ['Twin']);
});
