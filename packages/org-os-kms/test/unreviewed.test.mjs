import { publicEntryFor } from '../src/planes/public-fields.mjs';
// packages/org-os-kms/test/unreviewed.test.mjs
// `publish.unreviewed: marked` (new libraries have it): a note no person reviewed is shown only marked unreviewed, wherever
// it is shown; a surface with no place for the mark does not get it. Without the setting nothing changes. Every test works
// in a fresh temp directory; none runs git or reaches a network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { selectPublic } from '../src/gate.mjs';
import { loadKmsConfig } from '../src/config.mjs';
import { getAdapter } from '../src/framework.mjs';
import { slugFromRef } from '../src/manifest.mjs';
import * as unreviewedRules from '../src/unreviewed.mjs';
const { isReviewed, markedOnly, unreviewedFloor, hasOpenLink, asShown } = unreviewedRules;
import { isRiskFlagged } from '../src/planes/publication-gate.mjs';
import { exportUpdateDrafts } from '../src/certified/update.mjs';
import { bridge, bridgeAsync } from '../src/registry-bridge.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
import { writePreview } from '../src/pages/write.mjs';
const ON = { publish: { unreviewed: 'marked' } };
const ATPROTO = { did: 'did:plc:me', handle: 'kc.test', pds: 'https://pds.test', nsid_authority: 'xyz.regencoordination.kb' };
const r = (title, more) => ({ title, type: 'resource', ...more });
const KB = { resource: {
  reviewed: r('Reviewed', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation' }),
  caveat: r('Caveat', { maturity: 'raw', ai_assisted: true, public_use: 'ok-with-caveat' }),
  marked: r('Marked', { maturity: 'raw', ai_assisted: true, public_use: 'source-linked-unreviewed' }),
  human: r('Human draft', { maturity: 'draft', public_use: 'ok-with-caveat' }),
  named: r('Named', { maturity: 'draft', reviewed_by: 'steward-a', public_use: 'ok-with-caveat' }),
  old: r('Old', { maturity: 'deprecated', ai_assisted: true, public_use: 'source-linked-unreviewed' }),
} };
function library(publish, kb = KB, more = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-unreviewed-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  for (const [schema, entries] of Object.entries(kb)) writeFileSync(join(dir, 'data', 'kb', `${schema}.yaml`), yaml.dump({ entries }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { base_url: 'https://t.example', ...publish }, ...more }));
  return dir;
}
async function select(dir) {
  const config = loadKmsConfig(dir);
  const sel = await selectPublic({ dir, config, all: getAdapter('repo-data').list(dir) });
  return { slugs: sel.candidates.map((c) => slugFromRef(c.ref)).sort(), rejected: Object.fromEntries(sel.rejected.map((x) => [x.slug, x.reason])), withheld: sel.withheld };
}

test('reviewed is a person’s: not awaiting review, and a maturity a review gives; a named reviewer alone is not one (they may have answered otherwise)', () => {
  for (const maturity of ['reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived']) assert.equal(isReviewed({ maturity }), true, maturity);
  for (const maturity of ['raw', 'held', 'draft', 'candidate', 'source-linked', undefined]) assert.equal(isReviewed({ maturity }), false, String(maturity));
  for (const maturity of ['draft', 'candidate', 'source-linked', undefined]) assert.equal(isReviewed({ maturity, reviewed_by: 'steward-a', last_reviewed: '2026-11-29' }), false, String(maturity));
  assert.equal(isReviewed({ maturity: 'reviewed', ai_assisted: true, reviewed_by: 'steward-a' }), false);
  assert.equal(isReviewed({ maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-29' }), false);
  assert.equal(isReviewed({ maturity: 'reviewed', ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: '2026-11-29' }), true);
  assert.equal(isReviewed({ maturity: 'source-linked', ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: '2026-11-29' }), false);
  assert.equal(isReviewed({ maturity: 'raw', reviewed_by: 'steward-a' }), false);
});

test('off unless the setting says marked; any other value is an error, never a silent off', () => {
  assert.equal(markedOnly({}), false);
  assert.equal(markedOnly({ publish: {} }), false);
  assert.equal(markedOnly(ON), true);
  for (const bad of [true, false, 'yes', 'Marked', null, '']) assert.throws(() => markedOnly({ publish: { unreviewed: bad } }), /publish\.unreviewed .* the only value is "marked"/);
});

test('without the setting, the selection is what it was', async () => {
  assert.deepEqual((await select(library({}))).slugs, ['caveat', 'human', 'marked', 'named', 'old', 'reviewed']);
});

test('with it, an unreviewed note is selected only as marked, and each one left out says why', async () => {
  const got = await select(library({ unreviewed: 'marked' }));
  assert.deepEqual(got.slugs, ['marked', 'reviewed']);
  const only = 'not reviewed: it may be shown only as source-linked-unreviewed';
  assert.deepEqual(got.rejected, { caveat: only, human: only, named: only, old: 'not reviewed, and deprecated' });
  assert.equal(got.withheld.unreviewed, 4);
});

test('a setting that is not understood publishes nothing, and says why', async () => {
  const dir = library({ unreviewed: 'yes' });
  await assert.rejects(() => OPS.publish.run({ dir, flags: {}, deps: { env: {} } }), /publish\.unreviewed/);
  assert.equal(existsSync(join(dir, 'public')), false);
});

test('a pack’s shared record has no place for the mark, so an unreviewed one is withheld whatever its public use', () => {
  const rules = () => ({ publish_requires: {}, public_fields: [] });
  assert.deepEqual(unreviewedFloor(KB.resource.marked, 'need', ON, rules), { ok: false, reason: 'not reviewed: its public record has no place for the mark' });
  assert.deepEqual(unreviewedFloor(KB.resource.reviewed, 'need', ON, rules), { ok: true });
});

const PAGES = { unreviewed: 'marked', pages: true };
const LINKED = { resource: { ...KB.resource,
  sourced: r('Sourced', { maturity: 'source-linked', public_use: 'source-linked-unreviewed', source_lineage: 'https://example.org/report' }),
  // related_options, not related_resources: a resource declares the first (line c: an undeclared ref field never leaves, so no related row).
  reviewed: r('Reviewed', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation', related_options: ['sourced'] }) } };
async function published(publish, kb = LINKED, more = {}) {
  const dir = library(publish, kb, { render: { fonts: 'system' }, ...more });
  const res = await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  const read = (p) => readFileSync(join(dir, 'public', p), 'utf8');
  const id = (slug) => yaml.load(readFileSync(join(dir, 'data/kb/resource.yaml'), 'utf8')).entries[slug].id;
  return { dir, read, id, page: (slug) => read(`k/resource/${id(slug)}.html`) };
}
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const rowsOf = (html, title) => [...html.matchAll(/<(li|tr)\b[^>]*>[\s\S]*?<\/\1>/g)].map((m) => text(m[0])).filter((t) => t.includes(title));

test('the mark is drawn in every list: the index, the kind page, and a related row', async () => {
  const p = await published(PAGES);
  for (const html of [p.read('index.html'), p.read('k/resource/index.html')]) {
    for (const title of ['Sourced', 'Marked']) {
      const rows = rowsOf(html, title);
      assert.ok(rows.length >= 2, `${title}: a list row and a table row`);
      for (const row of rows) assert.match(row, /Unreviewed/, row);
    }
    for (const row of rowsOf(html, 'Reviewed').filter((t) => !/Sourced|Marked/.test(t))) assert.doesNotMatch(row, /Unreviewed/);
  }
  const related = rowsOf(p.page('reviewed'), 'Sourced');
  assert.ok(related.length > 0, 'the reviewed entry’s page lists it');
  for (const row of related) assert.match(row, /Unreviewed/, row);
});

test('the entry’s own page says it in words, and the API object carries it', async () => {
  const p = await published(PAGES);
  assert.match(text(p.page('sourced')), /Source-linked, not yet reviewed\. This entry points to its sources, but no one has reviewed it yet\./);
  assert.match(text(p.page('sourced')), /Maturity Unreviewed/);
  for (const path of ['api/resource.json', `api/resource/${p.id('marked')}.json`]) assert.match(p.read(path), /"public_use": "source-linked-unreviewed"/);
  for (const title of ['Caveat', 'Human draft', 'Named', 'Old']) assert.ok(!p.read('api/resource.json').includes(title), title);
});

test('search says it beside the title', async () => {
  const rows = JSON.parse((await published(PAGES)).read('_kms/search.json'));
  assert.match(JSON.stringify(rows.find((x) => x.t === 'Sourced')), /Unreviewed/);
  assert.doesNotMatch(JSON.stringify(rows.find((x) => x.t === 'Reviewed')), /Unreviewed/);
});

// L3 point 5 (p7D, 'POINT 5, RULED'): the mark is the show rule's, drawn wherever no real review is, setting or not.
test('without the setting, the mark is drawn too: every list, the page and search, wherever no real review is', async () => {
  const p = await published({ pages: true });
  for (const html of [p.read('index.html'), p.read('k/resource/index.html')]) {
    for (const title of ['Sourced', 'Marked']) { const rows = rowsOf(html, title); assert.ok(rows.length >= 2, title); for (const row of rows) assert.match(row, /Unreviewed/, row); }
    for (const row of rowsOf(html, 'Reviewed').filter((t) => !/Sourced|Marked/.test(t))) assert.doesNotMatch(row, /Unreviewed/);
  }
  const rows = JSON.parse(p.read('_kms/search.json'));
  assert.match(JSON.stringify(rows.find((x) => x.t === 'Sourced')), /Unreviewed/);
  assert.doesNotMatch(JSON.stringify(rows.find((x) => x.t === 'Reviewed')), /Unreviewed/);
  assert.match(text(p.page('sourced')), /Maturity Unreviewed/);
});

test('standard.site, which has no place for the mark, gets only what a person reviewed', async () => {
  const ss = { atproto: { ...ATPROTO, standard_site: { enabled: true, publication: { name: 'T', url: 'https://t.example' }, url: 'https://t.example', name: 'T' } } };
  const plan = async (publish) => {
    const dir = library(publish, LINKED, ss);
    const { report } = await OPS.publish.run({ dir, flags: { dry: true }, deps: { env: { ATPROTO_APP_PASSWORD: 'pw' }, createClient: () => { throw new Error('no client'); } } });
    assert.equal(report.standard_site.status, 'planned', JSON.stringify(report.standard_site));
    return { entries: report.atproto.created, documents: report.standard_site.created };
  };
  assert.deepEqual(await plan({ unreviewed: 'marked' }), { entries: 3, documents: 1 });
  // L3 point 5: without the setting too, a document (no place for the mark) is written only for a real review.
  assert.deepEqual(await plan({}), { entries: 7, documents: 1 });
});

test('a Certified draft is written only from a reviewed signal', async () => {
  const signal = (title, more) => ({ title, type: 'signal', signal_type: 'implementation', update_text: 'We planted.', publisher: 'node', certified_subject: 'at://did:plc:node/org.hypercerts.claim.activity/1', ...more });
  const kb = { signal: { a: signal('A', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation' }), b: signal('B', { maturity: 'raw', ai_assisted: true, public_use: 'source-linked-unreviewed' }) } };
  const drafts = async (publish) => (await exportUpdateDrafts({ dir: library({ certified_drafts: true, ...publish }, kb), now: '2026-11-28T12:00:00Z' })).report;
  // L3 point 5: without the setting too, only the reviewed signal is written, and the other says why.
  const off = await drafts({});
  assert.equal(off.written.length, 1);
  assert.equal(off.skipped[0].reason, 'not reviewed: a Certified update has no place for the mark');
  const on = await drafts({ unreviewed: 'marked' });
  assert.equal(on.written.length, 1);
  assert.equal(on.skipped[0].reason, 'not reviewed: a Certified update has no place for the mark');
});

test('knowledge.json names only the sources a person reviewed', async () => {
  const card = (title, more) => ({ title, steward: 's', return_path: 'r', url: 'https://c.example', ...more });
  const kb = { 'source-system': { a: card('Reviewed card', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'ok-with-caveat' }), b: card('Raw card', { maturity: 'raw', public_use: 'source-linked-unreviewed' }) } };
  const sources = async (publish) => {
    const dir = library({ types_opt_in: ['source-system'], stewards: ['s'], ...publish }, kb);
    await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
    return JSON.parse(readFileSync(join(dir, 'public/.well-known/knowledge.json'), 'utf8')).sources.map((s) => s.title);
  };
  // L3 point 5: without the setting too, a card with a maturity written goes there only with a real review.
  assert.deepEqual(await sources({}), ['Reviewed card']);
  assert.deepEqual(await sources({ unreviewed: 'marked' }), ['Reviewed card']);
});

test('the bridge verb writes no site page for an unreviewed entry, and says so', async () => {
  const entry = (title, more) => ({ title, type: 'encyclopedia-entry', page_type: 'concept', ...more });
  const kb = { 'encyclopedia-entry': { a: entry('A', { maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'ok-with-caveat' }), b: entry('B', { maturity: 'raw', ai_assisted: true, public_use: 'source-linked-unreviewed' }), c: entry('C', { maturity: 'draft' }) } };
  const run = async (publish) => { const dir = library(publish, kb); return (await bridgeAsync({ dir, config: loadKmsConfig(dir) })).report; };
  // a page is written only for what publish selects (LIBRARY.md section 3, row 1): C has no public use, so it has none
  // L3 point 5: without the setting too, a site page (no place for the mark) is written only for a real review.
  const off = await run({});
  assert.deepEqual(off.docs.map((d) => d.split('/').at(-1)), ['a.md']);
  assert.deepEqual(off.withheld.filter((w) => w.title === 'B').map((w) => w.reason), ['not reviewed']);
  const on = await run({ unreviewed: 'marked' });
  assert.deepEqual(on.docs.map((d) => d.split('/').at(-1)), ['a.md']);
  assert.deepEqual(on.withheld.map((w) => [w.title, w.reason]), [['B', 'not reviewed'], ['C', 'not reviewed']]);
});

// A note marked high risk (funding, health, people, places) does not go out on an agent's word or a half answer.
const RISK = [true, 'true', 'yes', 'funding', 1, 0, {}, ['x']];
test('marked high risk and not reviewed: withheld, whatever its public use, with the reason', async () => {
  for (const high_risk of RISK) {
    assert.equal(isRiskFlagged(high_risk), true);
    for (const public_use of ['source-linked-unreviewed', 'ok-with-caveat']) assert.deepEqual(unreviewedFloor({ maturity: 'source-linked', public_use, high_risk }, 'resource', ON), { ok: false, reason: 'not reviewed, and marked high risk' }, JSON.stringify(high_risk));
  }
  for (const high_risk of [false, 'false', ' FALSE ', null, undefined]) assert.deepEqual(unreviewedFloor({ maturity: 'source-linked', public_use: 'source-linked-unreviewed', high_risk }, 'resource', ON), { ok: true }, JSON.stringify(high_risk));
});
test('marked high risk and reviewed by a person: it goes out, and the flag stays home', async () => {
  const p = await published(PAGES, { resource: { safe: r('A funding claim', { maturity: 'reviewed', public_use: 'reviewed-for-explanation', high_risk: true }), risky: r('An unread funding claim', { maturity: 'source-linked', public_use: 'source-linked-unreviewed', high_risk: true }) } });
  const all = p.read('api/resource.json');
  assert.match(all, /"A funding claim"/); assert.doesNotMatch(all, /An unread funding claim|high_risk/);
  assert.doesNotMatch(p.read('index.html') + p.read('_kms/search.json'), /An unread funding claim/);
});
test('without the setting, a high-risk note is as it was: an existing library changes when its owners say so', async () => {
  const dir = library({}, { resource: { risky: r('R', { maturity: 'source-linked', public_use: 'source-linked-unreviewed', high_risk: true }) } });
  assert.deepEqual((await select(dir)).slugs, ['risky']);
});

// "Traced to its source" needs a link that other people can open (the operator, 29 Nov). The library keeps the answer; what goes out
// says unreviewed, and does not say source-linked.
const LINK = 'https://example.org/report';
test('a link others can open: a public address, or a record’s, wherever a note names its source', () => {
  for (const ok of [LINK, 'http://example.org/a', `Report, ${LINK}, p. 3`, `<${LINK}>`, 'at://did:plc:abc/xyz.kb.claim/1', 'at://did:web:a.org/xyz.kb.claim/1', 'https://a.example.org:8443/x?y=1#z'])
    for (const o of [{ source_lineage: ok }, { url: ok }, { sourceUri: ok }, { evidence: ok }, { original_source: ok }, { provenance: { origin: ok } }, { provenance: { adapted_from: ok } }, { provenance: { all: [{ url: ok }] } }]) assert.equal(hasOpenLink({ title: 'T', ...o }), true, JSON.stringify(o));
});
test('not one: nothing named, a file, this machine or a private network, a password in it, or a field that stays home', () => {
  for (const no of [undefined, null, '', 'A book, 1999', 'repos/toolkit/a.md', 'sources/call.md', '/Users/x/call.md', 'http://localhost/a', 'http://localhost:4000', 'https://intranet/a', 'http://127.0.0.1/a', 'http://192.168.1.4/a', 'http://10.0.0.2/a', 'http://[::1]/a', 'https://a.local/x', 'https://a.localhost/', 'https://a.internal/x', 'https://a.lan/x', 'https://u:p@example.org/', 'https://u@example.org/', 'https://', 'https://.', 'ftp://example.org/a', 'file:///a.example/x', 'at://handle.example', 'at://did:plc:abc', 'xhttps://', 'mailto:a@example.org'])
    for (const o of [{ source_lineage: no }, { url: no }, { provenance: { origin: no } }]) assert.equal(hasOpenLink({ title: 'T', ...o }), false, JSON.stringify(o));
  for (const o of [{ notes: LINK }, { additional_provenance: [{ url: LINK }] }, { provenance: { surfaced_by: LINK } }, { claim: LINK }, { title: LINK }]) assert.equal(hasOpenLink(o), false, JSON.stringify(o));
});
test('what is shown: source-linked with no such link is a draft, where the library marks; nothing else changes, and the library’s own object never', () => {
  const o = { title: 'T', maturity: 'source-linked', public_use: 'source-linked-unreviewed', reviewed_by: 'a', ai_assisted: true };
  const before = structuredClone(o);
  assert.deepEqual(asShown(o, ON), { ...o, maturity: 'draft' }); assert.deepEqual(o, before);
  assert.equal(asShown(o, {}), o, 'a library without the setting is as it was');
  const linked = { ...o, source_lineage: LINK }; assert.equal(asShown(linked, ON), linked);
  for (const maturity of ['raw', 'draft', 'candidate', 'reviewed', 'field-informed', 'deprecated', 'held', undefined]) { const x = { ...o, maturity }; assert.equal(asShown(x, ON), x, String(maturity)); }
});
const TRACED = { resource: {
  bare: r('Bare', { maturity: 'source-linked', public_use: 'source-linked-unreviewed', source_lineage: 'sources/call.md' }),
  open: r('Open', { maturity: 'source-linked', public_use: 'source-linked-unreviewed', source_lineage: LINK }),
  lead: r('Lead', { maturity: 'raw', ai_assisted: true, public_use: 'source-linked-unreviewed' }),
} };
test('published: the public file and the pages of a note with nothing to open say unreviewed and not source-linked; the library keeps the answer', async () => {
  const p = await published(PAGES, TRACED);
  assert.equal(JSON.parse(p.read(`api/resource/${p.id('bare')}.json`)).maturity, 'draft');
  assert.equal(JSON.parse(p.read(`api/resource/${p.id('open')}.json`)).maturity, 'source-linked');
  assert.equal(JSON.parse(p.read('api/resource.json')).items.find((x) => x.title === 'Bare').maturity, 'draft');
  for (const slug of ['bare', 'lead']) {
    const page = text(p.page(slug));
    assert.match(page, /Unreviewed\. No one has reviewed this entry yet, and it names no source you can open\./, slug);
    assert.doesNotMatch(page.replaceAll('source-linked-unreviewed', ''), /source[- ]linked/i, slug);
  }
  assert.match(text(p.page('open')), /Source-linked, not yet reviewed\. This entry points to its sources/);
  for (const row of [...rowsOf(p.read('index.html'), 'Bare'), ...rowsOf(p.read('k/resource/index.html'), 'Bare')]) assert.doesNotMatch(row, /source[- ]linked/i);
  assert.equal(yaml.load(readFileSync(join(p.dir, 'data/kb/resource.yaml'), 'utf8')).entries.bare.maturity, 'source-linked');
});
test('an account’s record says the same', async () => {
  const dir = library({ unreviewed: 'marked' }, TRACED, { atproto: ATPROTO }); const sent = [];
  const client = () => ({ login: async () => ({}), putRecord: async (x) => { sent.push(x); return { uri: `at://did:plc:me/${x.collection}/${x.rkey}`, cid: 'c' }; }, deleteRecord: async () => ({}) });
  const res = await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient: client, env: { ATPROTO_APP_PASSWORD: 'pw' } } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  const by = Object.fromEntries(sent.filter((x) => x.record?.title).map((x) => [x.record.title, x.record.maturity]));
  assert.deepEqual(by, { Bare: 'draft', Open: 'source-linked', Lead: 'raw' });
});
test('without the setting: as it was', async () => {
  const p = await published({ pages: true }, TRACED);
  assert.equal(JSON.parse(p.read(`api/resource/${p.id('bare')}.json`)).maturity, 'source-linked');
  assert.match(text(p.page('bare')), /Source-linked, not yet reviewed\./);
});

// No answer clears the AI mark (the operator, 29 Nov): what an agent drafted and a person reviewed goes out saying both.
test('an agent’s note that a person reviewed goes out as reviewed, and says it was drafted with AI: the file, the record and the page', async () => {
  const both = { maturity: 'reviewed', ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: '2026-11-29', public_use: 'reviewed-for-explanation' };
  const kb = { resource: { both: r('Both', both), own: r('Own', { ...both, ai_assisted: false }), unnamed: r('Unnamed', { ...both, reviewed_by: undefined }), undated: r('Undated', { ...both, last_reviewed: undefined }) } };
  for (const x of Object.values(kb.resource)) for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
  // A private library's selection (what its preview draws) keeps back the one with no reviewer named and the one with no day.
  // It publishes nothing itself; the plane it publishes from holds no names, for the export took them out, so there the day is
  // enough and only the undated one stays home.
  assert.deepEqual((await select(library(PAGES, kb, { planes: null }))).slugs, ['both', 'own']);
  const p = await published(PAGES, kb);
  const items = Object.fromEntries(JSON.parse(p.read('api/resource.json')).items.map((x) => [x.title, x]));
  assert.deepEqual(Object.keys(items).sort(), ['Both', 'Own', 'Unnamed']);
  assert.equal(items.Both.maturity, 'reviewed'); assert.equal(items.Both.ai_assisted, true); assert.equal('reviewed_by' in items.Both, false);
  // Never reviewed alone, anywhere it is drawn: the index, its kind's page, a related row, its own page (LD-2026-066's words).
  const both2 = /Its record says reviewed and drafted with AI/;
  for (const f of ['index.html', 'k/resource/index.html']) {
    const rows = rowsOf(p.read(f), 'Both'); assert.ok(rows.length >= 2, f);
    for (const row of rows) assert.match(row, both2, row);
    for (const row of rowsOf(p.read(f), 'Own')) { assert.doesNotMatch(row, both2); assert.match(row, /Reviewed/); }
  }
  const page = text(p.page('both')); assert.match(page, /Maturity Its record says reviewed and drafted with AI/); assert.match(page, /Its record says reviewed and drafted with AI\. Reviewed for explanation\./);
  assert.doesNotMatch(text(p.page('own')), both2); assert.match(text(p.page('own')), /Maturity Reviewed/);
  const related = await published(PAGES, { resource: { ...kb.resource, own: r('Own', { ...both, ai_assisted: false, related_options: ['both'] }) } });
  const rel = rowsOf(related.page('own'), 'Both'); assert.ok(rel.length > 0); for (const row of rel) assert.match(row, both2);
});

test('in a private library, an agent’s note without who or day is unreviewed wherever its preview draws it', async () => {
  for (const maturity of ['reviewed', 'field-informed', 'pattern-generating']) for (const half of [{}, { reviewed_by: 'steward-a' }, { last_reviewed: '2026-11-29' }, { reviewed_by: 'steward-a', last_reviewed: '2999-01-01' }]) {
    const dir = library({ pages: true }, { resource: { a: r('Alpha', { maturity, ai_assisted: true, public_use: 'ok-with-caveat', ...half }) } }, { planes: null, render: { fonts: 'system' } });
    const report = await writePreview({ dir });
    assert.equal(report.ok, true, JSON.stringify(report));
    const out = join(dir, 'renders', 'preview'); const read = (f) => readFileSync(join(out, f), 'utf8');
    const own = readdirSync(join(out, 'k', 'resource')).filter((f) => f !== 'index.html');
    assert.equal(own.length, 1, JSON.stringify(half));
    assert.match(text(read(join('k', 'resource', own[0]))), /Maturity Unreviewed/, JSON.stringify(half));
    const rows = rowsOf(read('index.html'), 'Alpha'); assert.ok(rows.length > 0);
    // the preview's own list of what awaits a review names it as awaiting; every other row says Unreviewed
    for (const t of rows) { assert.match(t, /Unreviewed|Awaiting review/, t); assert.doesNotMatch(t, /Its record says/); }
  }
});
test('in any library, one with both says so in each of the three maturities, and a person’s own is as it was', async () => {
  for (const [maturity, word, own] of [['reviewed', 'reviewed', 'Reviewed'], ['field-informed', 'field-informed', 'Field-informed'], ['pattern-generating', 'pattern', 'Pattern']]) {
    const p = await published({ pages: true }, { resource: { a: r('Alpha', { maturity, ai_assisted: true, public_use: 'reviewed-for-guidance', reviewed_by: 'steward-a', last_reviewed: '2026-11-29' }), b: r('Beta', { maturity, last_reviewed: '2026-01-10', public_use: 'reviewed-for-guidance' }) } });
    for (const t of [text(p.page('a')), ...rowsOf(p.read('index.html'), 'Alpha')]) assert.match(t, new RegExp(`Its record says ${word} and drafted with AI`), t);
    assert.match(text(p.page('b')), new RegExp(`Maturity ${own}`)); for (const t of rowsOf(p.read('index.html'), 'Beta')) assert.doesNotMatch(t, /drafted with AI|Unreviewed/);
  }
});
test('a public plane holds no names, for the export took them out: there the day is enough, and it goes out as it came', () => {
  const o = { maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-29', public_use: 'reviewed-for-explanation' }; const plane = { ...ON, planes: { role: 'public' } };
  assert.equal(asShown(o, plane), o); assert.equal(unreviewedFloor(o, 'resource', plane).ok, true);
  assert.equal(unreviewedFloor(o, 'resource', ON).ok, false); assert.deepEqual(asShown(o, ON), Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'last_reviewed')));
  assert.equal(unreviewedFloor({ ...o, last_reviewed: undefined }, 'resource', plane).ok, false);
});
test('the canon’s export asks for the name: without it the copy has no day, with it the day and never the name', () => {
  const o = { title: 'T', maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-29', public_use: 'ok-with-caveat' };
  assert.equal('last_reviewed' in publicEntryFor('resource', o), false);
  const named = publicEntryFor('resource', { ...o, reviewed_by: 'steward-a' }); assert.equal(named.last_reviewed, '2026-11-29'); assert.equal('reviewed_by' in named, false);
  assert.equal(publicEntryFor('resource', { ...o, ai_assisted: false }).last_reviewed, '2026-11-29');
});
test('files written straight (a group’s finished articles): no name is asked for', async () => {
  const dir = library({}); const { writeStaticSurface } = await import('../src/static/surface.mjs');
  const o = { id: 'a1', title: 'Article', type: 'resource', maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-29', public_use: 'ok-with-caveat' };
  await writeStaticSurface({ finder: null, dir, items: [{ schema: 'resource', ref: 'x#article', object: o }], manifest: { objects: {} }, config: loadKmsConfig(dir) });
  assert.equal(JSON.parse(readFileSync(join(dir, 'public/api/resource.json'), 'utf8')).items[0].last_reviewed, '2026-11-29');
});

test('a day written plain by hand is a date to kms: the copy of an agent’s note has it as a day, as every reader asks', async () => {
  const o = { title: 'T', maturity: 'reviewed', ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: new Date('2026-07-05T00:00:00Z'), public_use: 'reviewed-for-explanation' };
  assert.equal(asShown(o, {}).last_reviewed, '2026-07-05'); assert.equal(publicEntryFor('resource', o).last_reviewed, '2026-07-05'); assert.ok(o.last_reviewed instanceof Date);
  const dir = library({ pages: true }, { resource: { a: r('Alpha', { ...o, title: 'Alpha', last_reviewed: '2026-07-05' }) } }, { render: { fonts: 'system' } });
  const f = join(dir, 'data/kb/resource.yaml'); writeFileSync(f, readFileSync(f, 'utf8').replace(/last_reviewed: ['"]?2026-07-05['"]?/, 'last_reviewed: 2026-07-05'));
  assert.ok(yaml.load(readFileSync(f, 'utf8')).entries.a.last_reviewed instanceof Date, 'kms reads a date');
  await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.equal(JSON.parse(readFileSync(join(dir, 'public/api/resource.json'), 'utf8')).items[0].last_reviewed, '2026-07-05');
});

// 30 Nov, the breaks: an address is one only with its own scheme, not one that ends as it does.
for (const no of ['xhttps://example.org/a', 'shttp://example.org/a', 'web+https://example.org/a', 'a.https://example.org/a', 'a-https://example.org/a', '_https://example.org/a', 'xat://did:plc:abc/app.example.x/1', 'web+at://did:plc:abc/app.example.x/1']) test(`no link others can open: ${no}`, () => {
  for (const o of [{ source_lineage: no }, { url: no }, { sourceUri: no }, { evidence: `see ${no}` }, { provenance: { origin: no } }]) assert.equal(hasOpenLink({ title: 'T', ...o }), false, JSON.stringify(o));
});

// 30 Nov, the breaks: the Hub and a dry run hand the pages the library's own objects, and the pages draw them as they go out.
for (const mode of ['public', 'preview']) for (const [what, object] of [
  ['traced, and it names no link others can open', { title: 'Alpha', type: 'resource', id: 'a1', ai_assisted: true, maturity: 'source-linked', public_use: 'source-linked-unreviewed', source_lineage: 'A book, 1999' }],
  ['said to be reviewed, and nobody is named', { title: 'Alpha', type: 'resource', id: 'a1', ai_assisted: true, maturity: 'reviewed', public_use: 'ok-with-caveat', last_reviewed: '2026-07-05' }],
]) test(`the pages draw a note as it goes out, whoever hands it to them (${mode}): ${what}`, async () => {
  const { buildCommons } = await import('../src/pages/model.mjs');
  const of = (o) => { const items = [{ schema: 'resource', ref: 'data/kb/resource.yaml#alpha', object: o }]; return buildCommons({ items, allItems: items, manifest: { objects: {} }, config: ON, now: '2026-11-30T00:00:00Z', mode }); };
  const shown = asShown(object, ON); assert.notDeepEqual(shown, object, 'it goes out other than it is kept');
  assert.deepEqual(of(object).entries, of(shown).entries);
});

// The seed and the orchestrator, 29 Nov 22:49: an agent's draft that was reviewed once kept the old day in its public copy.
const ONCE = { ai_assisted: true, reviewed_by: 'steward-a', last_reviewed: '2026-07-05' };
for (const [name, config] of [['a library', {}], ['a public plane', { planes: { role: 'public' } }]]) for (const maturity of ['raw', 'draft', 'candidate', 'source-linked', undefined]) {
  test(`the copy of an agent’s note that is not a review (${maturity}) carries no review’s day: ${name}`, () => {
    const x = { ...ONCE, maturity, public_use: 'ok-with-caveat' }; const before = structuredClone(x);
    assert.equal('last_reviewed' in asShown(x, config), false); assert.deepEqual(x, before);
  });
}
for (const maturity of ['raw', 'draft', 'candidate', 'source-linked', undefined]) test(`nor the entry made of it for the public (${maturity})`, () => {
  assert.equal('last_reviewed' in publicEntryFor('resource', { title: 'T', ...ONCE, maturity, public_use: 'ok-with-caveat' }), false);
});
test('nor one that goes out with a draft’s word put in its place', () => {
  const shown = asShown({ ...ONCE, maturity: 'source-linked', public_use: 'source-linked-unreviewed' }, ON);
  assert.equal(shown.maturity, 'draft'); assert.equal('last_reviewed' in shown, false);
});
test('published, its copy has no day and its own file keeps it', async () => {
  const p = await published({ pages: true }, { resource: { a: r('Alpha', { ...ONCE, maturity: 'draft', public_use: 'ok-with-caveat' }) } });
  assert.equal('last_reviewed' in JSON.parse(p.read('api/resource.json')).items[0], false);
  assert.equal(yaml.load(readFileSync(join(p.dir, 'data/kb/resource.yaml'), 'utf8')).entries.a.last_reviewed, '2026-07-05');
});
for (const maturity of ['reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived']) test(`the day stays on a review, and on one withdrawn from use since (${maturity})`, () => {
  assert.equal(asShown({ ...ONCE, maturity }, {}).last_reviewed, '2026-07-05');
  assert.equal(asShown({ ...ONCE, reviewed_by: undefined, maturity }, { planes: { role: 'public' } }).last_reviewed, '2026-07-05', 'a public plane holds no name');
});
for (const maturity of ['deprecated', 'archived']) test(`one withdrawn (${maturity}) that names nobody carries none`, () => {
  assert.equal('last_reviewed' in asShown({ ...ONCE, maturity, reviewed_by: undefined }, {}), false);
});
test('and every note without the AI mark is the object it was', () => {
  for (const ai_assisted of [false, undefined, 'true']) for (const maturity of ['draft', 'source-linked', 'reviewed', undefined]) { const x = { ...ONCE, ai_assisted, maturity, reviewed_by: undefined }; assert.equal(asShown(x, {}), x); }
});

