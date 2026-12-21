// packages/org-os-kms/test/close.test.mjs
// Closing a session (`lifecycle close`): it runs to its end in a new library, a canon and a published instance, it only
// plans what it would publish, and a step that really fails fails the command. Nothing is ever sent from here: no client
// is made, no network is reached, no id is minted and no public file or manifest is written, whatever kms.yaml says.
// Every test works in a fresh temp directory; none runs git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { runLifecycle } from '../src/executor.mjs';
import { initInstance } from '../src/framework.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const ATPROTO = { did: 'did:plc:me', handle: 'kc.test', pds: 'https://pds.test', nsid_authority: 'xyz.regencoordination.kb' };
const REVIEWED = { title: 'Reviewed', type: 'resource', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-01-10' };

/** A new library, as `init` leaves it, with more settings and entries; a public plane on its own unless settings say otherwise. */
function library(settings = {}, kb = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-close-'));
  initInstance({ dir, name: 'probe', adapter: 'repo-data', target: '.' });
  const p = join(dir, 'kms.yaml');
  writeFileSync(p, yaml.dump({ ...yaml.load(readFileSync(p, 'utf8')), planes: SOLO_PLANE, ...settings }));
  for (const [schema, entries] of Object.entries(kb)) writeFileSync(join(dir, 'data', 'kb', `${schema}.yaml`), yaml.dump({ entries }));
  return dir;
}
/** Closes in this process, with a client and a network that fail the test if anything reaches for them. */
async function close(dir, env = {}) {
  const was = globalThis.fetch;
  const reached = [];
  globalThis.fetch = async (url) => { reached.push(String(url)); throw new Error('closing reached the network'); };
  try {
    const report = await runLifecycle('close', { dir, deps: { env, createClient: () => { reached.push('client'); throw new Error('closing made a client'); } } });
    assert.deepEqual(reached, [], 'nothing was sent');
    return report;
  } finally { globalThis.fetch = was; }
}
const step = (report, op) => report.ran.find((r) => r.op === op);
const ENDS = ['config.load', 'bridge', 'federate.check', 'index.rebuild', 'render.site', 'render.dashboard', 'publish.plan', 'sync.push'];
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args, '--dir', dir], { encoding: 'utf8', env: { PATH: process.env.PATH } });

test('a new library closes to its end: every step ran, and the plan says what it has no address for', async () => {
  const report = await close(library({}, { resource: { r: REVIEWED } }));
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.ran.map((r) => r.op), ENDS);
  assert.deepEqual(report.skills, ['csis-review', 'register-source']);
  assert.equal(step(report, 'publish.plan').report.note, 'the public files are not planned: kms.yaml names no site address (publish.base_url)');
});

test('an address the public files cannot be served at: closing says so in publish’s own words, and is not stopped by it', async () => {
  const report = await close(library({ publish: { base_url: 'http://127.0.0.1:4799' } }, { resource: { r: REVIEWED } }));
  assert.deepEqual(report.errors, []);
  assert.match(step(report, 'publish.plan').report.note, /^the public files are not planned: publish\.base_url .*https address/);
});

test('a canon closes to its end: it publishes nothing itself, so that step is not run, and says what is', async () => {
  const report = await close(library({ planes: { public: { instance: 'pub' } } }));
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.ran.map((r) => r.op), ENDS);
  assert.match(step(report, 'publish.plan').notRun, /^this instance is a canon: it publishes nothing itself\. Run `export` here/);
});

test('publish.apply, an account and a password: closing still only plans, names the command, and writes nothing of it', async () => {
  const dir = library({ atproto: ATPROTO, publish: { apply: true, base_url: 'https://t.example' } }, { resource: { r: REVIEWED } });
  const before = readFileSync(join(dir, 'data/kb/resource.yaml'), 'utf8');
  const report = await close(dir, { ATPROTO_APP_PASSWORD: 'pw' });
  assert.deepEqual(report.errors, []);
  const { report: plan } = step(report, 'publish.plan');
  assert.equal(plan.ready, 1);
  assert.equal(plan.command, 'org-os-kms publish --apply');
  assert.equal(plan.note, 'publish.apply is set, but closing never sends: run the command when you mean to.');
  assert.equal(plan.plan.atproto.status, 'planned');
  assert.equal(readFileSync(join(dir, 'data/kb/resource.yaml'), 'utf8'), before, 'no id was minted');
  assert.equal(existsSync(join(dir, 'public')), false);
  assert.equal(existsSync(join(dir, 'data/kms-published.json')), false);
});

test('the same instance, from the command line: exit 0, and the same nothing', () => {
  const dir = library({ atproto: ATPROTO, publish: { apply: true, base_url: 'https://t.example' } }, { resource: { r: REVIEWED } });
  const r = cli(dir, 'lifecycle', 'close');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).ran.at(-2).op, 'publish.plan');
  assert.equal(existsSync(join(dir, 'public')), false);
});

test('a real failure exits 1 and is named: no settings, a registry that cannot be read, malformed control data', () => {
  const none = mkdtempSync(join(tmpdir(), 'kms-close-none-'));
  const a = cli(none, 'lifecycle', 'close');
  assert.equal(a.status, 1);
  assert.match(a.stdout, /config\.load: not an initialized instance/);

  const broken = library({}, { resource: { r: REVIEWED } });
  writeFileSync(join(broken, 'data', 'resources.yaml'), 'resources: [unclosed');
  const b = cli(broken, 'lifecycle', 'close');
  assert.equal(b.status, 1);
  assert.match(b.stdout, /bridge: reported failure/);

  const control = library({ planes: null }, { 'source-system': { c: { title: 'C', origin_prefixes: ['nonsense'], public_use: 'ok-with-caveat' } } });
  const c = cli(control, 'lifecycle', 'close');
  assert.equal(c.status, 1);
  assert.match(c.stdout, /publish\.plan: reported failure/);
  assert.match(c.stdout, /canon-control-data/);
});

test('initialize is as it was: its steps, and exit 0', () => {
  const r = cli(library(), 'lifecycle', 'initialize');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).ran.map((x) => x.op), ['config.load', 'index.rebuild', 'review.list', 'render.dashboard', 'render.site']);
});

const PAGES = 'src/content/docs/kb';
const entry = (title, more) => ({ title, type: 'encyclopedia-entry', page_type: 'concept', body: 'b', ...more });
const ENTRIES = { 'encyclopedia-entry': {
  reviewed: entry('Reviewed', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation' }),
  drafted: entry('Drafted', { maturity: 'raw', ai_assisted: true, public_use: 'ok-with-caveat' }),
  marked: entry('Marked', { maturity: 'raw', ai_assisted: true, public_use: 'source-linked-unreviewed' }),
  silent: entry('Silent', { maturity: 'reviewed', last_reviewed: '2026-01-10' }),
  inside: entry('Inside', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'internal-only' }),
} };
const pages = (dir) => ['reviewed', 'drafted', 'marked', 'silent', 'inside'].filter((s) => existsSync(join(dir, PAGES, `${s}.md`)));

test('closing writes a site page only for a reviewed entry that may be shown, and says why it left the others', async () => {
  const dir = library({}, ENTRIES);
  const report = await close(dir);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(pages(dir), ['reviewed']);
  assert.deepEqual(Object.fromEntries(step(report, 'bridge').report.withheld.map((w) => [w.title, w.reason])),
    // L2 item 8: in a plane a row follows the publish selection, so the library's own card (not opted in) is left too
    { Drafted: 'not reviewed', Marked: 'not reviewed', Silent: 'no public use that is published', Inside: 'internal-only', probe: 'not reviewed' }); // L3 point 5: the library's own card (raw, drafted by init) carries a review and has none
});

test('a page already there is left as it is: closing deletes nothing and rewrites no unreviewed one', async () => {
  const dir = library({}, ENTRIES);
  mkdirSync(join(dir, PAGES), { recursive: true });
  writeFileSync(join(dir, PAGES, 'drafted.md'), 'hand kept\n');
  await close(dir);
  assert.equal(readFileSync(join(dir, PAGES, 'drafted.md'), 'utf8'), 'hand kept\n');
});

test('the bridge verb writes a page for what publish selects, and (L3 point 5) only for a real review, setting or not', () => {
  const dir = library({}, ENTRIES);
  assert.equal(cli(dir, 'bridge').status, 0);
  assert.deepEqual(pages(dir), ['reviewed']);
});

// The no-developer round, L3: what closing leaves in files git keeps.
const MARKS = { publish: { unreviewed: 'marked' } };
const MIXED = {
  signal: { raw: { title: 'A raw signal', type: 'signal', signal_type: 'implementation', maturity: 'raw', ai_assisted: true, public_use: 'ok-with-caveat' }, ok: { title: 'A reviewed signal', type: 'signal', signal_type: 'implementation', maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation' } },
  'encyclopedia-entry': { e: { title: 'A reviewed page', type: 'encyclopedia-entry', page_type: 'concept', maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation' } },
};
const kept = (dir, f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');

test('where the library marks, closing copies no row nobody reviewed, and says which it left; its own card is one of them', async () => {
  const dir = library(MARKS, MIXED);
  const report = await close(dir);
  assert.deepEqual(report.errors, []);
  assert.match(kept(dir, 'data/signals.yaml'), /A reviewed signal/);
  assert.doesNotMatch(kept(dir, 'data/signals.yaml'), /A raw signal/);
  assert.equal(existsSync(join(dir, 'data/source-systems.yaml')), false);
  assert.deepEqual(step(report, 'bridge').report.withheld.filter((w) => w.reason === 'not reviewed').map((w) => w.title).sort(), ['A raw signal', 'probe']);
});

test('marked to be shown unreviewed is for the surfaces that carry the mark: a row is not one', async () => {
  const dir = library(MARKS, { signal: { m: { title: 'A marked signal', type: 'signal', signal_type: 'implementation', maturity: 'source-linked', public_use: 'source-linked-unreviewed' } } });
  await close(dir);
  assert.doesNotMatch(kept(dir, 'data/signals.yaml'), /A marked signal/);
});

test('without the setting too (L3 point 5), closing copies no row nobody reviewed', async () => {
  const dir = library({}, MIXED);
  await close(dir);
  assert.match(kept(dir, 'data/signals.yaml'), /A reviewed signal/);
  assert.doesNotMatch(kept(dir, 'data/signals.yaml'), /A raw signal/);
});

test('render.site: false — a library with no site of its own: no page and no index is written for one, and closing says so', async () => {
  const dir = library({ ...MARKS, render: { site: false } }, MIXED);
  const report = await close(dir);
  assert.deepEqual(report.errors, []);
  assert.equal(existsSync(join(dir, 'src')), false);
  assert.match(step(report, 'render.site').notRun, /no site/);
  assert.ok(step(report, 'bridge').report.withheld.some((w) => w.title === 'A reviewed page' && /no site/.test(w.reason)));
  assert.match(kept(dir, 'data/signals.yaml'), /A reviewed signal/);
});

test('without it, or with any other value, both are written as before', async () => {
  for (const render of [undefined, { site: true }, { site: 'no' }]) {
    const dir = library(render ? { render } : {}, MIXED);
    await close(dir);
    assert.ok(existsSync(join(dir, 'src/data/kms-index.json')), JSON.stringify(render));
    assert.ok(existsSync(join(dir, 'src/content/docs/kb/a-reviewed-page.md')), JSON.stringify(render));
  }
});
