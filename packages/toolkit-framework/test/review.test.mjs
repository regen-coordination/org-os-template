import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getAdapter } from '../src/storage.mjs';
import { reviewQueue, promote } from '../src/review.mjs';
import { isAwaitingReview } from '../src/util.mjs';

function seed() {
  const kb = mkdtempSync(join(tmpdir(), 'tf-rev-'));
  const a = getAdapter('kb-folder');
  a.store(kb, [{ schema: 'source-system',
    object: { title: 'Raw Wiki', type: 'wiki', steward: 'S', return_path: 'r', maturity: 'raw', ai_assisted: true } }]);
  return { kb, a };
}

test('reviewQueue lists raw / ai_assisted objects', () => {
  const { kb } = seed();
  const q = reviewQueue({ adapter: 'kb-folder', target: kb });
  assert.equal(q.length, 1);
  assert.equal(q[0].object.title, 'Raw Wiki');
});

test('promote to reviewed requires a reviewer, stamps the review, and leaves the AI mark', () => {
  const { kb } = seed();
  const [{ ref }] = reviewQueue({ adapter: 'kb-folder', target: kb });
  assert.throws(() => promote({ adapter: 'kb-folder', target: kb, ref, maturity: 'reviewed' }),
    /--reviewer is required/);
  const { object } = promote({ adapter: 'kb-folder', target: kb, ref, maturity: 'reviewed',
    reviewer: 'steward-a', date: '2026-07-05' });
  assert.equal(object.maturity, 'reviewed');
  assert.equal(object.ai_assisted, true, 'no answer clears it (the operator, 29 Nov): a note an agent drafted and a person checked says both');
  assert.equal(object.last_reviewed, '2026-07-05');
  assert.equal(object.reviewed_by, 'steward-a');
  assert.equal(reviewQueue({ adapter: 'kb-folder', target: kb }).length, 0);
});

test('promote validates the maturity value against K1', () => {
  const { kb } = seed();
  const [{ ref }] = reviewQueue({ adapter: 'kb-folder', target: kb });
  assert.throws(() => promote({ adapter: 'kb-folder', target: kb, ref, maturity: 'canonical', reviewer: 'x' }),
    /not a valid maturity/);
});

test('promote checks invariants BEFORE writing — failed demotion leaves disk untouched', () => {
  const kb = mkdtempSync(join(tmpdir(), 'tf-rev-torn-'));
  const a = getAdapter('kb-folder');
  a.store(kb, [{ schema: 'source-system',
    object: { title: 'Guided Wiki', type: 'wiki', steward: 'S', return_path: 'r',
      maturity: 'reviewed', public_use: 'reviewed-for-guidance', ai_assisted: false } }]);
  const [{ ref }] = getAdapter('kb-folder').list(kb).map((e) => e);
  assert.throws(() => promote({ adapter: 'kb-folder', target: kb, ref, maturity: 'raw' }),
    /would violate invariants — nothing written/);
  const [{ object }] = a.list(kb);
  assert.equal(object.maturity, 'reviewed', 'disk untouched after refused demotion');
});

test('promote rejects refs that are not in this KB (no arbitrary-file writes)', () => {
  const { kb } = seed();
  assert.throws(() => promote({ adapter: 'kb-folder', target: kb, ref: '/tmp/anything.yaml', maturity: 'raw' }),
    /ref not found in this KB/);
});

// No answer clears the AI mark, and only one that is a review dates the note (the operator, 29 Nov).
for (const maturity of ['source-linked', 'draft', 'candidate', 'raw', 'deprecated', 'archived']) test(`promote to ${maturity}: who answered is written, and an agent's text stays an agent's, undated`, () => {
  const { kb } = seed();
  const [{ ref }] = reviewQueue({ adapter: 'kb-folder', target: kb });
  const { object } = promote({ adapter: 'kb-folder', target: kb, ref, maturity, reviewer: 'steward-a', date: '2026-07-05' });
  assert.equal(object.maturity, maturity); assert.equal(object.reviewed_by, 'steward-a');
  assert.equal(object.ai_assisted, true); assert.equal('last_reviewed' in object, false);
  assert.equal(reviewQueue({ adapter: 'kb-folder', target: kb }).length, 1, 'it still waits for a review');
});
for (const maturity of ['field-informed', 'pattern-generating']) test(`promote to ${maturity} is a review, as reviewed is`, () => {
  const { kb } = seed();
  const [{ ref }] = reviewQueue({ adapter: 'kb-folder', target: kb });
  const { object } = promote({ adapter: 'kb-folder', target: kb, ref, maturity, reviewer: 'steward-a', date: '2026-07-05' });
  assert.equal(object.ai_assisted, true); assert.equal(object.last_reviewed, '2026-07-05');
  assert.equal(reviewQueue({ adapter: 'kb-folder', target: kb }).length, 0, 'and it waits no more');
});

const AI = { ai_assisted: true, maturity: 'reviewed', reviewed_by: 'steward-a', last_reviewed: '2026-07-05' };
test('an agent’s note is reviewed when it names who reviewed it and the day: either missing, it still waits', () => {
  for (const maturity of ['reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived']) assert.equal(isAwaitingReview({ ...AI, maturity }), false, maturity);
  for (const maturity of ['raw', 'held', 'draft', 'candidate', 'source-linked', undefined]) assert.equal(isAwaitingReview({ ...AI, maturity }), true, String(maturity));
  for (const last_reviewed of [new Date(0), '2026-01-01']) assert.equal(isAwaitingReview({ ...AI, last_reviewed }), false);
  for (const k of ['reviewed_by', 'last_reviewed']) for (const v of [undefined, null, '', ' ', 3, true, {}, []]) assert.equal(isAwaitingReview({ ...AI, [k]: v }), true, `${k} ${JSON.stringify(v)}`);
  for (const ai_assisted of [false, undefined]) assert.equal(isAwaitingReview({ ai_assisted, maturity: 'draft' }), false, 'a person’s own is as it was');
});

test('its day is a real one that has come; a person’s own note is asked for neither', () => {
  for (const last_reviewed of ['2026-02-31', '2026-13-01', '31/01/2026', 'soon', '2999-01-01', '2026-07-05T10:00:00Z', new Date(NaN), new Date('2999-01-01')]) assert.equal(isAwaitingReview({ ...AI, last_reviewed }), true, String(last_reviewed));
  for (const ai_assisted of [false, undefined, 'true', 1]) for (const maturity of ['reviewed', 'field-informed', 'pattern-generating']) assert.equal(isAwaitingReview({ ai_assisted, maturity }), false, 'as today');
});
