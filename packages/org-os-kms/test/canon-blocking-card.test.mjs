// packages/org-os-kms/test/canon-blocking-card.test.mjs
// A card whose own mark is a decision that blocks (high_risk, or a public_use that does not go out) is canon control
// data even when it claims no corpus path (p7D's ruling, 16 Dec 2026, on the parity report's finding). Before, a library
// whose card said internal-only but named only a web address had "no control data", and its entries went out on the
// floors alone. Now its control data is linted, and where the framework cannot tell which entries sit under the card it
// refuses the whole selection. A card with no public_use (unassessed: a peer's card, a garden's own) is as before.
// Every card, address and entry is invented. Each test works in a fresh temp directory; none runs git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { selectPublic } from '../src/gate.mjs';
import { getAdapter } from '../src/framework.mjs';

const SITE = 'https://notes.example.org';
const CARD = { title: 'Example Notes Site', steward: 's', return_path: 'r', url: SITE };
const ENTRY = { title: 'An entry', type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed', source_lineage: `${SITE}/an-open-page` };

/** An instance with no plane role and no boundary: one card, one entry citing an address on the card's site. */
function instance(card) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-blocking-card-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  writeFileSync(join(dir, 'data', 'kb', 'source-system.yaml'), yaml.dump({ entries: { 'example-notes-site': card } }));
  writeFileSync(join(dir, 'data', 'kb', 'resource.yaml'), yaml.dump({ entries: { entry: ENTRY } }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', publish: { base_url: 'https://t.example.org' } }));
  return dir;
}
const select = (dir) => selectPublic({ dir, config: yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8')), all: getAdapter('repo-data').list(dir) });

for (const [name, mark] of [['internal-only', { public_use: 'internal-only' }], ['high_risk', { public_use: 'ok-with-caveat', high_risk: true }]]) {
  test(`a card marked ${name} that names only a web address: nothing is selected, and the refusal names the card`, async () => {
    await assert.rejects(select(instance({ ...CARD, ...mark })), (e) => e.code === 'CANON_CONTROL_DATA' && /example-notes-site/.test(e.message) && !e.message.includes('An entry'));
  });
}

for (const [name, mark] of [['no public_use (unassessed)', {}], ['ok-with-caveat', { public_use: 'ok-with-caveat' }]]) {
  test(`control: a card with ${name} that names only a web address is no control data, as before; the entry is selected on the floors`, async () => {
    const sel = await select(instance({ ...CARD, ...mark }));
    assert.deepEqual(sel.canonGate, { status: 'not-applied', reason: 'no source-system card claims or holds a corpus path' });
    assert.deepEqual(sel.candidates.map((c) => c.object.title), ['An entry']);
  });
}
