// test/amend-excluded.test.mjs — #15 (draft 018), design (A) as p57 ruled on 4 Dec. (1) The accept gate refuses a
// fulfilled order with no record of what the agent assessed but left out: `<wo>/excluded.yaml` ({ excluded: [{ what,
// why }] }, an empty list meaning nothing was left out, on purpose) or the skill's `# assessed-but-excluded` comment
// block in a candidate file. (2) An accepted order not yet stored can be amended back to fulfilled, with a trace that
// names who did it and as what (an agent or a person); a stored order cannot, and nothing changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { prepare, acceptWorkOrder, amendWorkOrder } from '../src/ingest.mjs';
import { loadWorkOrder, transition, saveWorkOrder } from '../src/workorder.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'src', 'cli.mjs');
const FIXTURE = join(here, 'fixtures', 'transcript.md');
const card = () => ({
  schema: 'source-system',
  object: { title: 'Fixture Wiki', type: 'wiki', steward: 'Fixture Collective', url: 'https://fixture-wiki.example.org', return_path: 'pull requests', reuse_conditions: 'CC-BY-SA', update_rhythm: 'monthly', maturity: 'raw', ai_assisted: true, provenance: { origin: 'test/fixtures/transcript.md', transformation: 'synthesized', authorship: 'ai-assisted' } },
});

/** A fulfilled order with one candidate and, if given, its record of what was left out. */
function fulfilled({ excluded, comment } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tf-amend-'));
  const woDir = join(dir, '.workorders');
  const [wo] = prepare({ path: FIXTURE, workOrdersDir: woDir }).created;
  saveWorkOrder(woDir, transition(transition(wo, 'claimed'), 'fulfilled'));
  mkdirSync(join(woDir, wo.id, 'candidates'), { recursive: true });
  writeFileSync(join(woDir, wo.id, 'candidates', 'c1.yaml'), yaml.dump(card()) + (comment ?? ''));
  if (excluded !== undefined) writeFileSync(join(woDir, wo.id, 'excluded.yaml'), typeof excluded === 'string' ? excluded : yaml.dump(excluded));
  return { dir, woDir, id: wo.id };
}
function tree(dir) {
  const out = {};
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else out[p] = readFileSync(p, 'utf8'); } };
  walk(dir); return out;
}
const amendCli = (woDir, id, extra) => spawnSync('node', [cli, 'ingest', 'amend', id, '--dir', woDir, ...extra], { encoding: 'utf8' });

// --- (1) the gate ---------------------------------------------------------------------------------------------------

test('accept refuses an order with no record of what was left out, says where to write it, and moves nothing', () => {
  const { woDir, id } = fulfilled();
  const res = acceptWorkOrder({ workOrdersDir: woDir, id });
  assert.equal(res.accepted, false);
  assert.match(res.errors.join('\n'), /no record of what was assessed but left out: write .*excluded\.yaml as \{ excluded: \[\{ what, why \}\] \} \(an empty list if nothing was left out\), or the skill's "# assessed-but-excluded" comment block in a candidate file/);
  assert.equal(loadWorkOrder(woDir, id).status, 'fulfilled');
  assert.ok(existsSync(join(woDir, id, 'candidates', 'c1.yaml')));
  assert.ok(!existsSync(join(woDir, id, 'accepted')));
  assert.match(loadWorkOrder(woDir, id).error_notes, /no record of what was assessed but left out/);
});

test('accept takes an order whose excluded.yaml names what was left out and why', () => {
  const { woDir, id } = fulfilled({ excluded: { excluded: [{ what: 'a funding thread', why: 'would need a boundary; left out' }] } });
  assert.equal(acceptWorkOrder({ workOrdersDir: woDir, id }).accepted, true);
});

test('an empty list says nothing was left out, on purpose: accepted', () => {
  const { woDir, id } = fulfilled({ excluded: { excluded: [] } });
  assert.equal(acceptWorkOrder({ workOrdersDir: woDir, id }).accepted, true);
});

test('the skill\'s comment block in a candidate file is a record too: today\'s agents pass', () => {
  const { woDir, id } = fulfilled({ comment: '# assessed-but-excluded:\n#   - personal mentions: personal info, left out\n' });
  assert.equal(acceptWorkOrder({ workOrdersDir: woDir, id }).accepted, true);
});

test('an excluded.yaml that is not a list of { what, why } is refused, with why', () => {
  for (const [bad, said] of [[{ excluded: 'nothing' }, /excluded\.yaml: "excluded" must be a list/], [{ excluded: [{ what: 'x' }] }, /excluded\.yaml: item 1 needs a "what" and a "why"/], ['excluded: [unclosed', /excluded\.yaml: not YAML/]]) {
    const { woDir, id } = fulfilled({ excluded: bad });
    const res = acceptWorkOrder({ workOrdersDir: woDir, id });
    assert.equal(res.accepted, false); assert.match(res.errors.join('\n'), said);
  }
});

// --- (2) amend ------------------------------------------------------------------------------------------------------

test('an accepted order not yet stored goes back to fulfilled, its drafts back to candidates, with a trace; accept takes it again', () => {
  const { woDir, id } = fulfilled({ excluded: { excluded: [] } });
  assert.equal(acceptWorkOrder({ workOrdersDir: woDir, id }).accepted, true);
  const res = amendWorkOrder({ workOrdersDir: woDir, id, by: 'ingest-agent', as: 'agent', why: 'the excluded note was missing a thread', now: () => '2026-12-04T07:30:00.000Z' });
  assert.equal(res.amended, true, JSON.stringify(res.errors));
  const wo = loadWorkOrder(woDir, id);
  assert.equal(wo.status, 'fulfilled');
  assert.deepEqual(wo.amended, [{ at: '2026-12-04T07:30:00.000Z', by: 'ingest-agent', as: 'agent', why: 'the excluded note was missing a thread', files: ['c1.yaml'] }]);
  assert.ok(existsSync(join(woDir, id, 'candidates', 'c1.yaml')));
  assert.deepEqual(readdirSync(join(woDir, id, 'accepted')), []);
  assert.equal(acceptWorkOrder({ workOrdersDir: woDir, id }).accepted, true);
  assert.equal(loadWorkOrder(woDir, id).amended.length, 1, 'the trace stays after the second accept');
});

test('the command line: the trace names who amended and as what; without --by, --as or --why nothing changes', () => {
  for (const as of ['agent', 'person']) {
    const { woDir, id } = fulfilled({ excluded: { excluded: [] } });
    acceptWorkOrder({ workOrdersDir: woDir, id });
    const before = tree(woDir);
    for (const missing of [['--as', as, '--why', 'w'], ['--by', 'x', '--why', 'w'], ['--by', 'x', '--as', as], ['--by', 'x', '--as', 'robot', '--why', 'w']]) {
      const r = amendCli(woDir, id, missing);
      assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /usage: toolkit-framework ingest amend <wo-id> --by <name> --as <agent\|person> --why "<reason>"/);
      assert.deepEqual(tree(woDir), before, 'nothing changed');
    }
    const ok = amendCli(woDir, id, ['--by', 'someone', '--as', as, '--why', 'a field was wrong']);
    assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, new RegExp(`${id} → fulfilled \\(amended by someone, as ${as}\\)`));
    assert.equal(loadWorkOrder(woDir, id).amended[0].as, as);
  }
});

test('amend on a stored order is refused and changes no file', () => {
  const { woDir, id } = fulfilled({ excluded: { excluded: [] } });
  acceptWorkOrder({ workOrdersDir: woDir, id });
  saveWorkOrder(woDir, { ...loadWorkOrder(woDir, id), produced: ['kb/objects/source-system/fixture-wiki.yaml'] });
  const before = tree(woDir);
  const res = amendWorkOrder({ workOrdersDir: woDir, id, by: 'x', as: 'person', why: 'w' });
  assert.equal(res.amended, false);
  assert.match(res.errors.join('\n'), /already stored: a stored object changes through review, not by amending its order/);
  const r = amendCli(woDir, id, ['--by', 'x', '--as', 'person', '--why', 'w']);
  assert.equal(r.status, 1); assert.match(r.stderr, /already stored/);
  assert.deepEqual(tree(woDir), before);
});

test('amend on an order that is not accepted is refused and changes no file', () => {
  const { woDir, id } = fulfilled({ excluded: { excluded: [] } });
  const before = tree(woDir);
  const res = amendWorkOrder({ workOrdersDir: woDir, id, by: 'x', as: 'agent', why: 'w' });
  assert.equal(res.amended, false); assert.match(res.errors.join('\n'), /is "fulfilled", not "accepted"/);
  assert.deepEqual(tree(woDir), before);
});

test('the lifecycle: accepted may go back to fulfilled, and only there', () => {
  const wo = { status: 'accepted' };
  assert.equal(transition(wo, 'fulfilled').status, 'fulfilled');
  for (const next of ['open', 'claimed', 'rejected']) assert.throws(() => transition(wo, next), /illegal work-order transition: accepted →/);
});
