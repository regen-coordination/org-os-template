// test/store-report.test.mjs — #13 part (a) (draft 019): `store` said "stored N objects", counting what it was given,
// whether each was written new, was already there, took a key of its own beside an object of the same title, or was
// merged into it. Now its line says each apart, and names every object that took its own key or was merged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import yaml from 'js-yaml';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

/** A fresh folder whose work orders hold, each, one accepted object titled `Same Title` (and one `Other`). */
function batch(notes, cfg) {
  const dir = mkdtempSync(join(tmpdir(), 'tf-store-report-'));
  const wo = join(dir, '.workorders');
  notes.forEach((note, i) => {
    const id = `wo-00000000000${i + 1}`;
    mkdirSync(join(wo, id, 'accepted'), { recursive: true });
    writeFileSync(join(wo, `${id}.yaml`), yaml.dump({ id, title: id, type: 'work-order', status: 'accepted' }));
    writeFileSync(join(wo, id, 'accepted', 'a.yaml'), yaml.dump({ schema: 'resource', object: { title: 'Same Title', type: 'resource', notes: note, work_order: id } }));
    if (i === 0) writeFileSync(join(wo, id, 'accepted', 'b.yaml'), yaml.dump({ schema: 'resource', object: { title: 'Other', type: 'resource', work_order: id } }));
  });
  if (cfg) writeFileSync(join(dir, 'kms.yaml'), yaml.dump(cfg));
  return dir;
}
const store = (dir, adapter) => execFileSync('node', [cli, 'store', '--dir', '.workorders', '--adapter', adapter, '--target', 'kb'], { cwd: dir, encoding: 'utf8' });

for (const adapter of ['repo-data', 'kb-folder']) {
  test(`[${adapter}] two objects of one title: store says one took a key of its own, and names it`, () => {
    const out = store(batch(['first', 'second']), adapter);
    assert.match(out, /^stored 3 objects via \S+ → kb: 2 new, 1 with a key of its own beside an object of the same title\n/);
    assert.match(out, /\n {2}own key: resource {2}\S*same-title-[0-9a-f]{8}\S*\n?$/);
  });

  test(`[${adapter}] storing again what is stored: store says so`, () => {
    const dir = batch(['first']);
    store(dir, adapter);
    const wo = join(dir, '.workorders', 'wo-000000000001.yaml');
    writeFileSync(wo, yaml.dump({ id: 'wo-000000000001', title: 'x', type: 'work-order', status: 'accepted' })); // not produced: read again
    assert.match(store(dir, adapter), /^stored 2 objects via \S+ → kb: 2 the same as already stored\n?$/);
  });
}

test('[repo-data, merge] the second is merged: store says so, and names it', () => {
  const out = store(batch(['first', 'second'], { store: { on_collision: 'merge' } }), 'repo-data');
  assert.match(out, /^stored 3 objects via repo-data → kb: 2 new, 1 merged into an object of the same title\n {2}merged: resource {2}\S+#same-title\n?$/);
});

test('nothing to store: the line is as before', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tf-store-report-'));
  assert.match(store(dir, 'repo-data'), /^stored 0 objects via repo-data → kb\n$/);
});
