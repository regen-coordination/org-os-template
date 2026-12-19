// packages/org-os-kms/test/articles.test.mjs — a group's finished articles, published as they are (spec lf-work-os 2026-11-29).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { writeArticles } from '../src/articles/articles.mjs';
import { dispatch, exitCodeFor } from '../src/cli.mjs';
import { OPS } from '../src/ops.mjs';
import * as fw from '../src/framework.mjs';
import { writeStaticSurface } from '../src/static/surface.mjs';
import { toDocument } from '../src/atproto/standard-site.mjs';
import { buildCommons } from '../src/pages/model.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const BASE = { name: 'A group', base_url: 'https://group.example', articles: 'posts', page: 'https://group.example/{slug}/', include: { status: 'published' } };
const put = (dir, files) => { for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), t); } };
const post = (lines, body = 'The article itself.') => `---\n${lines.join('\n')}\n---\n\n${body}\n`;
const ONE = post(['title: Soil first', 'description: Why soil comes first.', 'status: published']);
/** Every folder made here is taken away when the file ends, and only these. */
const made = [];
const folder = (name) => { const dir = mkdtempSync(join(tmpdir(), name)); made.push(dir); return dir; };
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
/** A folder with articles.yaml (JSON is YAML), a kms.yaml that makes it a public plane, and posts. */
function site(posts = { 'soil.md': ONE }, config = {}, more = {}) {
  const dir = folder('kms-articles-');
  const all = { ...BASE, ...config };
  for (const k of Object.keys(all)) if (all[k] === undefined) delete all[k];
  // articles runs only in a public plane (LIBRARY.md section 2): the folder is one on its own, unless a test writes its own kms.yaml.
  put(dir, { 'articles.yaml': JSON.stringify(all), 'kms.yaml': JSON.stringify({ instance: 'a-group', adapter: 'repo-data', target: '.', planes: SOLO_PLANE }), ...Object.fromEntries(Object.entries(posts).map(([p, t]) => [`posts/${p}`, t])), ...more });
  return dir;
}
const run = (dir, o = {}) => writeArticles({ dir, outDir: 'dist', ...o });
const json = (dir, p) => JSON.parse(readFileSync(join(dir, 'dist', p), 'utf8'));
const json2 = (dir, p) => JSON.parse(readFileSync(join(dir, p), 'utf8'));
const notes = (dir) => json(dir, 'api/resource.json').items;
const tree = (dir, at = 'dist') => (existsSync(join(dir, at)) ? readdirSync(join(dir, at), { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => join(e.parentPath ?? e.path, e.name).slice(join(dir, at).length + 1)).sort() : []);
/** Refused, saying `re`, with nothing written. */
async function refuses(dir, re, o) {
  const before = tree(dir).map((p) => [p, readFileSync(join(dir, 'dist', p), 'utf8')]);
  const r = await run(dir, o);
  assert.equal(r.ok, false, 'refused');
  assert.match(r.refused.join('\n'), re);
  assert.deepEqual(tree(dir).map((p) => [p, readFileSync(join(dir, 'dist', p), 'utf8')]), before, 'nothing written, nothing changed');
  return r;
}

test('an article goes out as its title, its summary and the address of its page, and nothing else of it', async () => {
  const dir = site({ 'soil.md': post(['title: Soil first', 'description: Why soil comes first.', 'status: published', 'issue: 12', 'stage: build', 'notes: for us'], 'SECRET BODY') });
  const r = await run(dir);
  assert.deepEqual([r.ok, r.refused], [true, []]);
  assert.deepEqual(notes(dir), [{
    title: 'Soil first', type: 'resource', resource_type: 'article', url: 'https://group.example/soil/', summary: 'Why soil comes first.',
    provenance: { origin: 'https://group.example/soil/' }, public_use: 'source-linked-unreviewed', maturity: 'source-linked', id: 'soil', '@context': 'https://group.example/api/context.jsonld',
  }]);
  for (const p of tree(dir)) assert.doesNotMatch(readFileSync(join(dir, 'dist', p), 'utf8'), /SECRET BODY|for us|"stage"/, p);
});

test('the files are the ones a reader asks for, at the address given', async () => {
  const dir = site();
  await run(dir);
  assert.deepEqual(json(dir, 'api/index.json').endpoints.map((e) => e.path), ['https://group.example/api/resource.json', 'https://group.example/api/resource/{id}.json']);
  assert.equal(json(dir, 'api/index.json').name, 'A group knowledge API');
  assert.equal(json(dir, 'api/resource/soil.json').title, 'Soil first');
  assert.equal(json(dir, '.well-known/knowledge.json').type, 'KnowledgeManifest');
});

test('a home under a path keeps it', async () => {
  const dir = site(undefined, { base_url: 'https://group.example/library' });
  await run(dir);
  assert.equal(json(dir, 'api/index.json').endpoints[0].path, 'https://group.example/library/api/resource.json');
});

test('the subject is read from where the group keeps it, and only when it says where', async () => {
  const posts = { 'soil.md': post(['title: Soil', 'status: published', 'tags:', '  domain: Land']) };
  const said = site(posts, { fields: { subject: 'tags.domain' } });
  await run(said);
  assert.equal(notes(said)[0].domain, 'Land');
  const unsaid = site(posts);
  await run(unsaid);
  assert.ok(!('domain' in notes(unsaid)[0]));
});

test('the group may keep its title and summary under other names', async () => {
  const dir = site({ 'a.md': post(['name: A name', 'blurb: A blurb', 'title: not this', 'status: published']) }, { fields: { title: 'name', summary: 'blurb' } });
  await run(dir);
  assert.deepEqual([notes(dir)[0].title, notes(dir)[0].summary], ['A name', 'A blurb']);
});

test('what the group typed is kept as typed', async () => {
  const dir = site({ 'year.md': post(['title: 1984', 'description: 2026-03-18', 'status: published']), 'yes.md': post(['title: yes', 'description: 1_000', 'status: published']), 'oct.md': post(['title: 0o17', 'description: ~', 'status: published']) });
  await run(dir);
  assert.deepEqual(notes(dir).map((n) => [n.id, n.title, n.summary]), [['oct', '0o17', '~'], ['year', '1984', '2026-03-18'], ['yes', 'yes', '1_000']]);
});

test('an article in a folder has the folder in its id and in its page', async () => {
  const dir = site({ 'start/soil.md': ONE, 'soil.md': ONE });
  await run(dir);
  assert.deepEqual(notes(dir).map((n) => [n.id, n.url]), [['soil', 'https://group.example/soil/'], ['start.soil', 'https://group.example/start/soil/']]);
});

// ── reviewed ──────────────────────────────────────────────────────────────────
const DONE = post(['title: Soil', 'status: published', 'review_done: true', 'reviewed_on: 2026-03-26']);
const RULE = { when: { review_done: 'true' }, by: 'a person', day: 'reviewed_on' };
const stand = (n) => [n.public_use, n.maturity, n.last_reviewed ?? null];
const UNREVIEWED = ['source-linked-unreviewed', 'source-linked', null];

test('without a rule nothing is reviewed, whatever the article says of itself', async () => {
  const dir = site({ 'a.md': post(['title: A', 'status: published', 'review_done: true', 'reviewed: true', 'maturity: reviewed', 'public_use: reviewed-for-guidance', 'last_reviewed: 2026-01-01', 'reviewed_by: someone']) });
  await run(dir);
  assert.deepEqual(stand(notes(dir)[0]), UNREVIEWED);
  assert.ok(!('reviewed_by' in notes(dir)[0]));
});
test('with the group’s rule, an article that meets it is reviewed, with its day', async () => {
  const dir = site({ 'a.md': DONE }, { reviewed: RULE });
  await run(dir);
  assert.deepEqual(stand(notes(dir)[0]), ['reviewed-for-explanation', 'reviewed', '2026-03-26']);
});
test('an article that does not meet the rule is not reviewed and has no day', async () => {
  for (const line of ['review_done: false', 'review_done: "True"', 'review_done: yes', 'other: 1']) {
    const dir = site({ 'a.md': post(['title: Soil', 'status: published', line, 'reviewed_on: 2026-03-26']) }, { reviewed: RULE });
    await run(dir);
    assert.deepEqual(stand(notes(dir)[0]), UNREVIEWED, line);
  }
});
test('every condition of the rule has to be met', async () => {
  const dir = site({ 'a.md': DONE }, { reviewed: { ...RULE, when: { review_done: 'true', factcheck_done: 'true' } } });
  await run(dir);
  assert.deepEqual(stand(notes(dir)[0]), UNREVIEWED);
});
test('a rule that does not say a person did it is refused', async () => {
  for (const by of [undefined, 'an agent', 'A person', 'a person or an agent', true]) await refuses(site({ 'a.md': DONE }, { reviewed: { ...RULE, by } }), /reviewed.*by: a person/);
});
test('a rule with no condition is refused: it would review everything', async () => {
  for (const when of [undefined, {}, 'all', []]) await refuses(site({ 'a.md': DONE }, { reviewed: { ...RULE, when } }), /reviewed.*when/);
});
test('a day that is no day is left out; the note stays reviewed', async () => {
  for (const day of ['soon', '2026-02-31', '', '2999-01-01', '2026-03-26T10:00:00Z', '2026-3-26', '26 March 2026']) {
    const dir = site({ 'a.md': post(['title: Soil', 'status: published', 'review_done: true', `reviewed_on: "${day}"`]) }, { reviewed: RULE });
    await run(dir);
    assert.deepEqual(stand(notes(dir)[0]), ['reviewed-for-explanation', 'reviewed', null], day);
  }
});

test('the day a text was written, changed or put out is not the day a person read it: refused as a review’s day', async () => {
  for (const day of ['last_updated', 'lastUpdated', 'last-updated', 'updated', 'updated_at', 'modified', 'last_modified', 'date', 'created', 'created_at', 'published', 'published_at', 'pubDate', 'LAST_UPDATED', 'meta.updated', 'review.last_updated', 'date.day']) {
    await refuses(site({ 'a.md': DONE }, { reviewed: { ...RULE, day } }), /reviewed\.day.*not the day a person read it/);
  }
  for (const day of ['reviewed_on', 'review_date', 'updated.reviewed_on', 'last_reviewed', 'review.date', 'reviewed.day', 'reviews.first.date']) assert.equal((await run(site({ 'a.md': DONE }, { reviewed: { ...RULE, day } }))).ok, true, day);
});

// ── reviewed, and drafted with AI ─────────────────────────────────────────────
const drafted = (line) => post(['title: Soil', 'status: published', 'review_done: true', 'made_with: model', ...(line ? [line] : [])]);
const BOTH = { reviewed: RULE, ai: { when: { made_with: 'model' } } };
test('an article drafted with AI and reviewed on a day says both, and names nobody', async () => {
  const dir = site({ 'a.md': drafted('reviewed_on: 2026-03-26') }, BOTH);
  assert.deepEqual((await run(dir)).refused, []);
  const [n] = notes(dir);
  assert.deepEqual([...stand(n), n.ai_assisted], ['reviewed-for-explanation', 'reviewed', '2026-03-26', true]);
  assert.ok(!('reviewed_by' in n));
});
test('an article drafted with AI whose review has no day goes out unreviewed, and the report says which', async () => {
  for (const line of [null, 'reviewed_on: soon', 'reviewed_on: 2999-01-01', 'reviewed_on: 2026-03-26T10:00:00Z']) {
    const dir = site({ 'a.md': drafted(line), 'b.md': DONE }, BOTH);
    const r = await run(dir);
    assert.deepEqual(r.refused, [], String(line));
    const [a, b] = notes(dir);
    assert.deepEqual([...stand(a), a.ai_assisted], [...UNREVIEWED, true], String(line));
    assert.deepEqual([...stand(b), b.ai_assisted ?? null], ['reviewed-for-explanation', 'reviewed', '2026-03-26', null], 'without the mark nothing changes');
    assert.deepEqual([r.report.reviewed, r.report.unreviewed, r.report.reviewWithoutDay], [1, 1, ['posts/a.md']], String(line));
  }
});
test('a rule that names no day: an article drafted with AI is unreviewed, another is reviewed', async () => {
  const dir = site({ 'a.md': drafted('reviewed_on: 2026-03-26'), 'b.md': DONE }, { ...BOTH, reviewed: { when: RULE.when, by: RULE.by } });
  const r = await run(dir);
  assert.deepEqual(notes(dir).map(stand), [UNREVIEWED, ['reviewed-for-explanation', 'reviewed', null]]);
  assert.deepEqual(r.report.reviewWithoutDay, ['posts/a.md']);
});
test('every article drafted with AI and none reviewed: the report names none', async () => {
  const r = await run(site({ 'a.md': post(['title: Soil', 'status: published', 'reviewed_on: 2026-03-26']) }, { reviewed: RULE, ai: 'all' }));
  assert.deepEqual([r.report.reviewed, r.report.reviewWithoutDay], [0, []]);
});

// ── AI, authors, licence ──────────────────────────────────────────────────────
test('AI is written only where the group’s file says it', async () => {
  const posts = { 'a.md': post(['title: A', 'status: published', 'made_with: model']), 'b.md': post(['title: B', 'status: published', 'ai_assisted: true']) };
  const of = async (ai) => { const d = site(posts, { ai }); await run(d); return notes(d).map((n) => n.ai_assisted ?? null); };
  assert.deepEqual(await of(undefined), [null, null]);
  assert.deepEqual(await of('all'), [true, true]);
  assert.deepEqual(await of({ when: { made_with: 'model' } }), [true, null]);
});
const BY = post(['title: Soil', 'status: published', 'author: Invented Person']);
test('an author with no choice made is refused, and the sentence does not repeat the name', async () => {
  const r = await refuses(site({ 'a.md': BY }), /posts\/a\.md.*authors: leave-out.*as-written/s);
  assert.doesNotMatch(JSON.stringify(r), /Invented Person/);
});
test('each way of naming an author asks for the choice', async () => {
  for (const line of ['author: X Y', 'authors: [X Y]', 'authors:\n  - name: X Y', 'contributors: X Y', 'harvester: X Y']) await refuses(site({ 'a.md': post(['title: A', 'status: published', line]) }), /authors/);
});
test('an author on an article that does not go out asks nothing', async () => {
  assert.equal((await run(site({ 'a.md': ONE, 'b.md': post(['title: B', 'status: draft', 'author: X Y']) }))).ok, true);
});
// Authors follow the group's own choice, and only in the plain files its own build writes. No schema declares `authors`, so the floor
// drops them everywhere else; the articles path alone keeps them, and only when the group's file says as-written. The five bounds:
const TWO = { 'a.md': BY, 'b.md': post(['title: B', 'status: published', 'authors: [X Y, Z W]']) };
const everyFile = (dir, at = 'dist') => tree(dir, at).map((p) => readFileSync(join(dir, at, p), 'utf8')).join('\n');
test('authors go out as the group wrote them, or not at all', async () => {
  const as = site(TWO, { authors: 'as-written' });
  await run(as);
  assert.deepEqual(notes(as).map((n) => n.authors), [['Invented Person'], ['X Y', 'Z W']]);
  assert.deepEqual(json(as, 'api/resource/a.json').authors, ['Invented Person']);
  const out = site(TWO, { authors: 'leave-out' });
  await run(out);
  assert.doesNotMatch(everyFile(out), /Invented Person|X Y|Z W|"authors"/);
});
/** A note exactly as the as-written file carries it, authors and all, for the paths that must drop them. */
async function written() {
  const dir = site({ 'a.md': BY }, { authors: 'as-written' });
  await run(dir);
  const { '@context': _, ...object } = notes(dir)[0];
  assert.deepEqual(object.authors, ['Invented Person'], 'the note carries a name before it is put anywhere else');
  return { schema: 'resource', ref: 'data/kb/resource.yaml#a', object };
}
test('a note outside the articles path loses its authors, with the same articles.yaml beside it', async () => {
  const item = await written();
  const dir = folder('kms-articles-library-');
  put(dir, { 'articles.yaml': JSON.stringify({ ...BASE, authors: 'as-written' }), 'kms.yaml': JSON.stringify({ instance: 'a-group', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { base_url: 'https://group.example' } }), 'data/kb/resource.yaml': JSON.stringify({ schema_version: '1.0', entries: { a: item.object } }) });
  const r = await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.notEqual(r?.ok, false, JSON.stringify(r));
  assert.equal(json2(dir, 'public/api/resource.json').items[0].title, 'Soil', 'the note itself goes out');
  assert.doesNotMatch(everyFile(dir, 'public'), /Invented Person|"authors"/);
});
test('what is private stays home even where a caller keeps it', async () => {
  const { object } = await written(); const dir = folder('kms-articles-keep-');
  const homeOnly = Object.fromEntries(fw.PRIVATE_FIELDS.map((k) => [k, `HOME ${k}`]));
  await writeStaticSurface({ finder: null, dir, items: [{ schema: 'resource', ref: 'x#a', object: { ...object, ...homeOnly } }], allItems: [], manifest: { objects: {} }, config: { instance: 'g', publish: { base_url: 'https://group.example' } }, keep: ['authors', ...fw.PRIVATE_FIELDS] });
  assert.deepEqual(json2(dir, 'public/api/resource.json').items[0].authors, ['Invented Person']);
  assert.doesNotMatch(everyFile(dir, 'public'), /HOME /);
});
test('authors reach no AT Proto record, no document and no page', async () => {
  const item = await written(); const config = { instance: 'g', publish: { base_url: 'https://group.example' }, atproto: { did: 'did:plc:me', nsid_authority: 'xyz.example.kb' } };
  const shown = {
    record: fw.toRecord(item.object, 'xyz.example.kb.resource', { schema: 'resource' }),
    document: toDocument(item, { did: 'did:plc:me', authority: 'xyz.example.kb', publicationUri: 'at://did:plc:me/site.standard.publication/pub', settings: {} }),
    page: buildCommons({ items: [item], manifest: { objects: {} }, config, now: '2026-12-12T00:00:00Z', mode: 'public' }),
    preview: buildCommons({ items: [item], manifest: { objects: {} }, config, now: '2026-12-12T00:00:00Z', mode: 'preview' }),
  };
  for (const [what, v] of Object.entries(shown)) { assert.match(JSON.stringify(v), /Soil/, `${what} holds the note`); assert.doesNotMatch(JSON.stringify(v), /Invented Person|"authors"/, what); }
});
test('an author written with an email is refused, not published', async () => {
  const r = await refuses(site({ 'a.md': post(['title: A', 'status: published', 'author: X <x@group.example>']) }, { authors: 'as-written' }), /posts\/a\.md.*email/);
  assert.doesNotMatch(JSON.stringify(r), /x@group/);
});
test('an authors choice that is neither is refused', async () => { await refuses(site({ 'a.md': BY }, { authors: 'some' }), /authors/); });
test('an article’s own licence is written as it is', async () => {
  const dir = site({ 'a.md': post(['title: A', 'status: published', 'license: CC BY 4.0']), 'b.md': ONE });
  await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.license ?? null), ['CC BY 4.0', null]);
});
test('licences the repository states are reported with where, never chosen and never written', async () => {
  const dir = site(undefined, {}, { LICENSE: 'MIT License\n\nCopyright (c) 2024\n', 'README.md': '## License\n\n[Creative Commons (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)\n', 'package.json': '{"license":"MIT"}' });
  const r = await run(dir);
  assert.deepEqual(r.report.licences, { stated: [{ where: 'LICENSE', says: 'MIT' }, { where: 'README.md', says: 'CC BY-SA 4.0' }, { where: 'package.json', says: 'MIT' }], agree: false });
  for (const p of tree(dir)) assert.doesNotMatch(readFileSync(join(dir, 'dist', p), 'utf8'), /"MIT"|CC BY-SA|"license"/, p);
});
test('licences that agree are reported so, and still not written', async () => {
  const dir = site(undefined, {}, { LICENSE: 'MIT License\n', 'package.json': '{"license":"MIT"}' });
  assert.equal((await run(dir)).report.licences.agree, true);
  assert.ok(!('license' in notes(dir)[0]));
});
test('none stated is said as none', async () => { assert.deepEqual((await run(site())).report.licences, { stated: [], agree: null }); });

// ── what goes out ─────────────────────────────────────────────────────────────
test('only what the group’s rule takes goes out, and the rest is counted by why', async () => {
  const dir = site({ 'a.md': ONE, 'b.md': post(['title: B', 'status: draft']), 'c.md': post(['title: C']), 'd.md': post(['title: D', 'status: published', 'draft: true']), '_e.md': ONE, '.f.md': ONE, '_g/h.md': ONE, 'i.txt': ONE });
  const r = await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.id), ['a']);
  assert.deepEqual(r.report.leftOut, [{ path: 'posts/b.md', why: 'include' }, { path: 'posts/c.md', why: 'include' }, { path: 'posts/d.md', why: 'draft' }]);
  assert.deepEqual([r.report.written, r.report.reviewed, r.report.unreviewed], [1, 0, 1]);
});
test('include: all takes all but drafts', async () => {
  const dir = site({ 'a.md': post(['title: A']), 'b.mdx': post(['title: B']), 'c.md': post(['title: C', 'draft: true']) }, { include: 'all' });
  await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.id), ['a', 'b']);
});
test('all but some: what leave_out names stays home', async () => {
  const posts = { 'a.md': post(['title: A']), 'b.md': post(['title: B', 'status: draft']), 'c.md': post(['title: C', 'status: published']), 'd.md': post(['title: D', 'status: draft', 'kind: note']) };
  const dir = site(posts, { include: 'all', leave_out: { status: 'draft' } });
  const r = await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.id), ['a', 'c']);
  assert.deepEqual(r.report.leftOut, [{ path: 'posts/b.md', why: 'leave_out' }, { path: 'posts/d.md', why: 'leave_out' }]);
  const both = site(posts, { include: 'all', leave_out: { status: 'draft', kind: 'note' } });
  await run(both);
  assert.deepEqual(notes(both).map((n) => n.id), ['a', 'b', 'c'], 'every field of it has to be met');
});
test('leave_out narrows an include too', async () => {
  const dir = site({ 'a.md': ONE, 'b.md': post(['title: B', 'status: published', 'kind: note']) }, { leave_out: { kind: 'note' } });
  await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.id), ['a']);
});
test('a leave_out that says nothing is refused', async () => { for (const leave_out of ['draft', {}, [], { status: {} }, '']) await refuses(site(undefined, { leave_out }), /leave_out/); });
test('a link in the articles is not followed, and is said', async () => {
  const dir = site();
  writeFileSync(join(dir, 'outside.md'), post(['title: Outside', 'status: published']));
  symlinkSync(join(dir, 'outside.md'), join(dir, 'posts', 'out.md'));
  const r = await run(dir);
  assert.deepEqual(notes(dir).map((n) => n.id), ['soil']);
  assert.deepEqual(r.report.leftOut, [{ path: 'posts/out.md', why: 'a link' }]);
});
test('a folder of articles reached through a link is refused', async () => {
  const away = folder('kms-away-');
  put(away, { 'posts/out.md': ONE });
  for (const [at, articles] of [['linked', 'linked/posts'], ['direct', 'direct']]) {
    const dir = site(undefined, { articles });
    symlinkSync(at === 'linked' ? away : join(away, 'posts'), join(dir, at));
    await refuses(dir, /articles/);
  }
});
test('nothing to publish is refused: an empty library withdraws everything', async () => { await refuses(site({ 'a.md': post(['title: A', 'status: draft']) }), /no article/); });

// ── refusals ──────────────────────────────────────────────────────────────────
test('one bad article refuses the whole run, named by its path', async () => {
  for (const bad of ['---\ntitle: [\nstatus: published\n---\n', post(['status: published']), post(['title: ""', 'status: published']), post(['title: {a: b}', 'status: published']), post(['title: A', 'title: B', 'status: published']), post(['title: !!js/function x', 'status: published'])]) {
    await refuses(site({ 'good.md': ONE, 'bad.md': bad }, { include: bad.startsWith('---\ntitle: [') ? 'all' : BASE.include }), /posts\/bad\.md/);
  }
});
test('every bad article is named at once', async () => {
  const r = await refuses(site({ 'a.md': post(['status: published']), 'b.md': post(['status: published']) }), /posts\/a\.md/);
  assert.match(r.refused.join('\n'), /posts\/b\.md/);
});
test('two articles with one id are refused, also when only capitals differ', async () => {
  await refuses(site({ 'a.md': ONE, 'a.mdx': ONE }), /posts\/a\.md.*posts\/a\.mdx|posts\/a\.mdx.*posts\/a\.md/s);
  await refuses(site({ 'x/b.md': ONE, 'x.b.md': ONE }), /same id/);
  await refuses(site({ 'a/Soil.md': ONE, 'A.soil.md': ONE }), /same id/);
});
test('a path that can be no id is refused', async () => { for (const p of ['a b.md', 'é.md', 'a,b.md']) await refuses(site({ [p]: ONE }), /posts\/.*id/); });
test('a key nobody knows is refused, at each level', async () => {
  for (const c of [{ inculde: 'all' }, { fields: { titel: 'x' } }, { reviewed: { ...RULE, days: 'x' } }, { ai: { if: {} } }]) await refuses(site(undefined, c), /does not know/);
});
test('what has to be said and is not, is refused', async () => {
  for (const k of ['name', 'base_url', 'articles', 'page', 'include']) await refuses(site(undefined, { [k]: undefined }), new RegExp(k));
  for (const include of ['some', {}, [], { status: {} }, true]) await refuses(site(undefined, { include }), /include/);
});
test('an address that is not a public https one is refused', async () => {
  for (const base_url of ['http://group.example', 'https://localhost', 'https://127.0.0.1', 'https://u:p@group.example', 'https://group.example/?x']) await refuses(site(undefined, { base_url }), /base_url/);
  for (const page of ['http://group.example/{slug}', 'https://group.example/', 'https://{slug}.example', 'javascript:{slug}', 'https://u:p@group.example/{slug}']) await refuses(site(undefined, { page }), /page/);
});
test('a folder of articles or an output outside the folder is refused', async () => {
  for (const articles of ['../x', '/etc', '.', 'nowhere']) await refuses(site(undefined, { articles }), /articles/);
  const away = folder('kms-away-'); put(away, { 'a.md': ONE });
  const real = site();
  for (const articles of [join('..', away.split('/').pop()), join(real, 'posts')]) { writeFileSync(join(real, 'articles.yaml'), JSON.stringify({ ...BASE, articles })); await refuses(real, /articles/); }
  const inside = site(); const r = await run(inside, { outDir: join(inside, 'dist') });
  assert.equal(r.ok, false); assert.match(r.refused.join(), /out/); assert.deepEqual(tree(inside), []);
  for (const outDir of ['../out', '/tmp/x', '.', '']) { const r = await run(site(), { outDir }); assert.equal(r.ok, false); assert.match(r.refused.join(), /out/); }
});
test('a missing or unreadable articles.yaml is refused', async () => {
  const none = site(); const r = await run(none, { config: 'other.yaml' });
  assert.equal(r.ok, false); assert.match(r.refused.join(), /other\.yaml/);
  await refuses(site(undefined, {}, { 'articles.yaml': 'a: [' }), /articles\.yaml/);
  await refuses(site(undefined, {}, { 'articles.yaml': '- a' }), /articles\.yaml/);
});

// ── in somebody's build folder ────────────────────────────────────────────────
test('what the site built is left as it was', async () => {
  const dir = site(undefined, {}, { 'dist/index.html': 'site', 'dist/.well-known/security.txt': 'sec', '.well-known/dao.json': '{"a":1}' });
  await run(dir);
  assert.equal(readFileSync(join(dir, 'dist/index.html'), 'utf8'), 'site');
  assert.equal(readFileSync(join(dir, 'dist/.well-known/security.txt'), 'utf8'), 'sec');
  assert.ok(!existsSync(join(dir, 'dist/.well-known/dao.json')), 'brings nothing of the repository along');
});
test('an api folder or a manifest that is not its own is refused, untouched', async () => {
  await refuses(site(undefined, {}, { 'dist/api/search.json': 'theirs' }), /api.*not/);
  await refuses(site(undefined, {}, { 'dist/.well-known/knowledge.json': '{}' }), /knowledge\.json.*not/);
  await refuses(site(undefined, {}, { 'dist/.well-known/knowledge.json': '{}' }), /knowledge\.json.*not/, { dry: true });
});
test('run again it removes its own old files and nothing else', async () => {
  const dir = site({ 'a.md': ONE, 'b.md': ONE });
  await run(dir);
  writeFileSync(join(dir, 'dist/api/theirs.json'), 'theirs');
  writeFileSync(join(dir, 'posts/b.md'), post(['title: B', 'status: draft']));
  assert.equal((await run(dir)).ok, true);
  assert.ok(!existsSync(join(dir, 'dist/api/resource/b.json')));
  assert.ok(existsSync(join(dir, 'dist/api/resource/a.json')));
  assert.equal(readFileSync(join(dir, 'dist/api/theirs.json'), 'utf8'), 'theirs');
});
test('a file of the site’s own, where an article would now go, is refused and kept', async () => {
  const dir = site({ 'a.md': ONE });
  await run(dir);
  writeFileSync(join(dir, 'dist/api/resource/b.json'), 'theirs');
  writeFileSync(join(dir, 'posts/b.md'), ONE);
  await refuses(dir, /api\/resource\/b\.json.*not/);
});
test('run twice on the same articles it writes the same bytes', async () => {
  const dir = site({ 'b.md': ONE, 'a/c.md': ONE });
  await run(dir); const one = tree(dir).map((p) => [p, readFileSync(join(dir, 'dist', p), 'utf8')]);
  await run(dir); assert.deepEqual(tree(dir).map((p) => [p, readFileSync(join(dir, 'dist', p), 'utf8')]), one);
});
test('a refused second run leaves the first one’s files', async () => {
  const dir = site();
  await run(dir);
  writeFileSync(join(dir, 'posts/bad.md'), post(['status: published']));
  await refuses(dir, /posts\/bad\.md/);
  assert.equal(notes(dir).length, 1);
});
test('it never writes or removes through a link', async () => {
  const away = folder('kms-away-');
  for (const at of ['dist', 'dist/api', 'dist/.well-known', 'dist/api/resource']) {
    const dir = site();
    mkdirSync(dirname(join(dir, at)), { recursive: true });
    symlinkSync(away, join(dir, at));
    const r = await run(dir);
    assert.equal(r.ok, false, at); assert.match(r.refused.join(), /link/, at);
    assert.deepEqual(readdirSync(away), [], at);
  }
});
test('its own list cannot send it outside', async () => {
  const dir = site(undefined, {}, { 'keep.txt': 'mine' });
  await run(dir);
  const at = join(dir, 'dist/api/written-by.json');
  for (const bad of ['../keep.txt', 'api/../../keep.txt', join(dir, 'keep.txt'), 'index.html']) {
    writeFileSync(join(dir, 'dist/index.html'), 'site');
    writeFileSync(at, JSON.stringify({ ...JSON.parse(readFileSync(at, 'utf8')), files: [...JSON.parse(readFileSync(at, 'utf8')).files, bad] }));
    assert.equal((await run(dir)).ok, false, bad);
    assert.equal(readFileSync(join(dir, 'keep.txt'), 'utf8'), 'mine'); assert.equal(readFileSync(join(dir, 'dist/index.html'), 'utf8'), 'site');
    writeFileSync(at, JSON.stringify({ writtenBy: 'org-os-kms articles', files: tree(dir).filter((p) => /^(api|\.well-known)\//.test(p)) }));
  }
});

// ── the command ───────────────────────────────────────────────────────────────
test('the command writes, and --dry only says', async () => {
  const dir = site();
  const dry = await dispatch(['articles', '--dir', dir, '--out', 'dist', '--dry']);
  assert.deepEqual([dry.ok, dry.report.written, existsSync(join(dir, 'dist'))], [true, 1, false]);
  const r = await dispatch(['articles', '--dir', dir, '--out', 'dist']);
  assert.deepEqual([r.ok, notes(dir).length, exitCodeFor('articles', r)], [true, 1, 0]);
});
test('a refusal fails the build that called it', async () => {
  const r = await dispatch(['articles', '--dir', site({ 'a.md': post(['status: published']) }), '--out', 'dist']);
  assert.notEqual(exitCodeFor('articles', r), 0);
});
test('the command asks for an output folder and knows its flags', async () => {
  for (const args of [[], ['--out'], ['--out', 'dist', '--aply'], ['--out', 'dist', 'extra'], ['--out', 'dist', '--config'], ['--out', 'dist', '--dry', 'yes']]) { const r = await dispatch(['articles', '--dir', site(), ...args]); assert.ok(r.error || r.ok === false, args.join(' ')); assert.notEqual(exitCodeFor('articles', r), 0); }
});
