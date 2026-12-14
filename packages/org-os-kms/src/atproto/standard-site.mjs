// packages/org-os-kms/src/atproto/standard-site.mjs — every published entry ALSO as a standard.site document (docs/CONNECTORS.md §14).
// The <authority>.<schema> record stays the entry (what peers exchange); the site.standard.document is its readable rendering and
// points back at it. One site.standard.publication per commons. Plan (pure) then apply, like publish.mjs. Opt-in: atproto.standard_site.
// Under the types' second edition (AT 4a) it is the entry that names its document, by address, and the document names no entry: each
// can be rewritten without the other, where a hash on either side would have made one change two.
import { createHash } from 'node:crypto';
import * as fw from '../framework.mjs';
import { slugFromRef } from '../manifest.mjs';
import { contentHash } from './publish.mjs';
import { publicViewOf, isClaim } from '../claims.mjs';
import { stewardsFor } from '../stewards.mjs';
import { shownUnmarked } from '../unreviewed.mjs';

export const PUBLICATION = 'site.standard.publication';
export const DOCUMENT = 'site.standard.document';
// Limits from the published lexicons (maxGraphemes / maxLength in UTF-8 bytes).
const LIMITS = { title: [500, 5000], name: [500, 5000], description: [3000, 30000], tag: [128, 1280] };
const MAX_RECORD_BYTES = 1_000_000;
const TID_RE = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;
const LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/; // BCP-47 shape; never defaulted

// Which fields of each framework schema render as the document's description and body. Prose only, in reading order, and
// only fields that survive publicView(). No labels are added between them: a label would have to be in some language.
// A schema not listed here (e.g. an extension pack's) gets a title-only document unless standard_site.fields maps it.
export const FIELD_MAP = Object.freeze({
  'encyclopedia-entry': { description: 'summary', body: ['summary', 'known_tensions'] },
  'concept-lineage': { description: 'short_description', body: ['short_description', 'toolkit_usage', 'adjacent_meanings', 'important_distinctions'] },
  'claim-evidence': { description: 'claim', body: ['claim', 'evidence'] },
  'option-entry': { description: 'use_cases', body: ['use_cases', 'not_for', 'context', 'scale', 'failure_modes'] },
  'implementation-record': { description: 'context', body: ['context', 'what_worked', 'what_failed', 'adaptations', 'what_returns_to_commons'] },
  track: { description: 'starting_context', body: ['audience', 'starting_context', 'outcome'] },
  'source-system': { description: 'what_it_curates', body: ['what_it_curates', 'why_it_matters', 'how_to_credit', 'reuse_conditions'] },
});
const TAG_FIELDS = ['domain', 'function'];

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (s) => { let n = 0; for (const _ of segmenter.segment(s)) n++; return n; };
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const over = (s, [g, b]) => graphemes(s) > g || bytes(s) > b;
// Cut on a grapheme boundary so a letter is never separated from its combining mark; the text itself is not re-normalised.
function truncate(s, [maxG, maxB]) {
  if (!over(s, [maxG, maxB])) return s;
  let out = ''; let n = 0;
  for (const { segment } of segmenter.segment(s)) {
    if (n + 1 > maxG - 1 || bytes(out) + bytes(segment) > maxB - 3) break;
    out += segment; n++;
  }
  return `${out.trimEnd()}…`;
}

// A syntactically valid TID (the lexicons' record-key type) derived from a seed, so re-publishing lands on the same record.
// The 53 timestamp bits are hash bits pinned into 2005–2023: stable, always in the past, and not a real time.
export function tidFor(seed) {
  const h = createHash('sha256').update(String(seed)).digest();
  const ts = (1n << 50n) | (h.readBigUInt64BE(0) >> 15n);
  let v = (ts << 10n) | BigInt(h.readUInt16BE(8) & 0x3ff);
  let out = '';
  for (let i = 0; i < 13; i++) { out = '234567abcdefghijklmnopqrstuvwxyz'[Number(v & 31n)] + out; v >>= 5n; }
  return out;
}

const asText = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).join('\n') : typeof v === 'string' ? v.trim() : '');

// One entry → its plan-time document record. `publishedAt`, `updatedAt` and the strongRef's cid are stamped at apply.
/** The fields a library names in its own Standard.site settings for a schema (its field map, tag fields, language field).
 *  They pass the floor as the caller's own (`keep`), never when PRIVATE_FIELDS names them: private wins (line c, F5). Nor
 *  `authors`: a person's name goes out only in a group's own plain article files, never on a record or a page (the maintainer, 12 Dec). */
export function configuredFields(schema, settings = {}) {
  const m = settings?.fields?.[schema] || {};
  const named = [m.description, ...[m.body ?? []].flat(), ...[settings?.tag_fields ?? []].flat(), settings?.language_field];
  return [...new Set(named.filter((f) => typeof f === 'string' && f && f !== AUTHORS && !fw.PRIVATE_FIELDS.includes(f)))];
}
const AUTHORS = 'authors';
/** Where a library's Standard.site settings name authors, which is refused above: the publish report says so. */
export function authorsNamedIn(settings) {
  const names = (...v) => v.flat().includes(AUTHORS);
  return [
    ...Object.entries(settings?.fields ?? {}).filter(([, m]) => names(m?.description, m?.body ?? [])).map(([schema]) => `fields.${schema}`),
    ...(names(settings?.tag_fields ?? []) ? ['tag_fields'] : []), ...(names(settings?.language_field) ? ['language_field'] : []),
  ];
}

export function toDocument({ schema, object, ref }, { did, authority, publicationUri, settings = {}, stewards, edition = 1 }) {
  const slug = slugFromRef(ref);
  const o = publicViewOf(object, { schema, keep: configuredFields(schema, settings), stewards });
  if (typeof o.title !== 'string' || !o.title.trim()) return { skipped: 'no title: a document needs one' };
  const errors = []; let warning;
  const map = { ...(FIELD_MAP[schema] || {}), ...(settings.fields?.[schema] || {}) };
  const record = { $type: DOCUMENT, site: publicationUri, title: o.title };
  if (over(o.title, LIMITS.title)) errors.push(`title exceeds ${LIMITS.title[0]} graphemes`);

  const pattern = settings.paths?.[schema] ?? settings.paths?.default;
  if (pattern) record.path = encodeURI(pattern).replace(/%7B(slug|id|schema)%7D/g, (_, k) => encodeURIComponent({ slug, id: object.id, schema }[k]));
  else warning = `no path pattern for ${schema}: the document has no web URL and cannot be verified`;

  const description = asText(o[map.description]);
  if (description) record.description = truncate(description, LIMITS.description);
  const body = (map.body || []).map((f) => asText(o[f])).filter(Boolean).join('\n\n');
  if (body) record.textContent = body;

  const tags = [];
  for (const f of settings.tag_fields || TAG_FIELDS) for (const raw of [o[f]].flat()) {
    const t = typeof raw === 'string' ? raw.trim().replace(/^#+/, '').trim() : '';
    if (!t || tags.includes(t)) continue;
    if (over(t, LIMITS.tag)) errors.push(`tag exceeds ${LIMITS.tag[0]} graphemes: ${truncate(t, [24, 240])}`); else tags.push(t);
  }
  if (tags.length) record.tags = tags;

  // The lexicon has no language field; `langs` (BCP-47, as in app.bsky.feed.post) is what other writers use. Omitted when unknown.
  const lang = (settings.language_field && o[settings.language_field]) || settings.language;
  if (lang) {
    const langs = [lang].flat();
    if (langs.every((l) => typeof l === 'string' && LANG_RE.test(l))) record.langs = langs; else errors.push(`language is not a BCP-47 tag: ${JSON.stringify(lang)}`);
  }

  if (edition !== 2) record.content = { $type: `${authority}.entryRef`, entry: { uri: `at://${did}/${fw.nsidFor(schema, authority)}/${object.id}` }, schema };
  if (bytes(JSON.stringify(record)) > MAX_RECORD_BYTES) errors.push('document exceeds 1 MB');
  return { record, errors, warning };
}

function publicationRecord(config, errors) {
  const s = config.atproto.standard_site;
  const name = s.title ?? s.name;
  if (typeof name !== 'string' || !name.trim()) errors.push('title is required (the publication name)');
  else if (over(name, LIMITS.name)) errors.push(`title exceeds ${LIMITS.name[0]} graphemes`);
  const url = (s.url ?? config.publish?.base_url ?? '').replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+/.test(url)) errors.push('url is required (an http(s) site base URL; falls back to publish.base_url)');
  if (s.language !== undefined && ![s.language].flat().every((l) => typeof l === 'string' && LANG_RE.test(l))) errors.push(`language is not a BCP-47 tag: ${JSON.stringify(s.language)}`);
  for (const [k, p] of Object.entries(s.paths || {})) if (typeof p !== 'string' || !p.startsWith('/')) errors.push(`paths.${k}: a path pattern must start with "/"`);
  if (s.publication_rkey !== undefined && !TID_RE.test(String(s.publication_rkey))) errors.push('publication_rkey must be a TID (13 base32-sortable characters)');
  const record = { $type: PUBLICATION, url, name };
  if (typeof s.description === 'string' && s.description.trim()) record.description = truncate(s.description.trim(), LIMITS.description);
  if (typeof s.show_in_discover === 'boolean') record.preferences = { showInDiscover: s.show_in_discover };
  return record;
}

// Where the publication's verification file goes under the site root: /.well-known/site.standard.publication[/<path of the url>].
export function wellKnownPath(url) {
  const path = new URL(url).pathname.replace(/\/+$/, '');
  return `.well-known/${PUBLICATION}${path}`;
}

/** Each entry's document, by id → its address, for the entry's own record (edition 2). A document's key is worked out from the entry's
 *  id, so its address is known before it is written. With no plan to go by (the setting is off, or not valid) nothing about documents
 *  is written, so the ones already there are still each entry's. */
export function documentAddresses(plan, manifest, did) {
  const there = Object.entries(manifest.standardSite?.documents ?? {});
  if (!plan?.ok) return new Map(there.map(([id, d]) => [id, `at://${did}/${DOCUMENT}/${d.rkey}`]));
  const kept = new Set(plan.skip);
  return new Map([...there.filter(([id]) => kept.has(id)).map(([id, d]) => [id, d.rkey]), ...[...plan.create, ...plan.update].map((op) => [op.id, `${op.rkey}-${String(op.hash).slice(0, 8)}`])].map(([id, rkey]) => [id, `at://${did}/${DOCUMENT}/${rkey}`]));
}

export function planStandardSite({ items, entryPlan, manifest, did, authority, config, edition = 1 }) {
  const settings = config.atproto.standard_site;
  const previous = { publication: manifest.standardSite?.publication ?? null, documents: manifest.standardSite?.documents ?? {} };
  const plan = { ok: true, errors: [], publication: null, create: [], update: [], delete: [], skip: [], withheld: [], warnings: [], previous };
  const fail = () => ({ ...plan, ok: false, publication: null, create: [], update: [], delete: [], skip: [] });

  const configErrors = [];
  const pubRecord = publicationRecord(config, configErrors);
  if (configErrors.length) { plan.errors.push({ config: 'atproto.standard_site', errors: configErrors }); return fail(); }
  const pubRkey = settings.publication_rkey || previous.publication?.rkey || tidFor(`${did}/${PUBLICATION}`);
  const pubHash = contentHash(pubRecord);
  const samePub = previous.publication?.rkey === pubRkey;
  plan.publication = { action: !samePub ? 'create' : previous.publication.hash === pubHash ? 'skip' : 'update', collection: PUBLICATION, rkey: pubRkey, record: pubRecord, hash: pubHash,
    ...(samePub && previous.publication.hash !== pubHash ? { swapRecord: previous.publication.cid } : {}) };
  const publicationUri = `at://${did}/${PUBLICATION}/${pubRkey}`;

  const entryChanged = new Set([...entryPlan.create, ...entryPlan.update].map((op) => op.id));
  const entryWithheld = new Map((entryPlan.withheld ?? []).map((w) => [w.id, w.reason]));
  const stewards = stewardsFor(config, items); // F8, as the entry plan judged it
  const seen = new Set();
  for (const item of items) {
    const id = item.object.id; const slug = slugFromRef(item.ref);
    // An entry its own plan withheld (F9's steward, F7's switch) has no document either.
    if (entryWithheld.has(id) && !isClaim(item.object)) { plan.withheld.push({ id, slug, reason: entryWithheld.get(id) }); continue; }
    // …nor a place to say nobody reviewed it (publish.unreviewed: marked); the same withholding.
    if (!shownUnmarked(item.object, config)) { plan.withheld.push({ id, slug, reason: 'not reviewed: a site.standard.document has no place for the mark' }); continue; }
    // A site.standard.document has no claim marks (claim_for, claim_status, publisher): a claim's document would read as the
    // instance's own page about itself. Withheld with a reason, like an entry with no title; a document published earlier is deleted below.
    if (isClaim(item.object)) { plan.withheld.push({ id, slug, reason: 'claim withheld: a site.standard.document carries no claim marks, so it would read as the instance\'s own page' }); continue; }
    const { record, errors, warning, skipped } = toDocument(item, { did, authority, publicationUri, settings, stewards, edition });
    if (skipped) { plan.withheld.push({ id, slug, reason: skipped }); continue; }
    if (errors.length) { plan.errors.push({ slug, errors }); continue; }
    if (warning) plan.warnings.push({ slug, warning });
    seen.add(id);
    const hash = contentHash(record);
    const prev = previous.documents[id];
    const op = { id, slug, collection: DOCUMENT, rkey: prev?.rkey || tidFor(id), record, hash };
    if (!prev) plan.create.push(op);
    // The document also follows its entry: a new entry version means a new strongRef, even when the rendering is unchanged.
    // Edition 2's holds no reference to its entry, so it is rewritten only when its own words change.
    else if (prev.hash === hash && (edition === 2 || (!entryChanged.has(id) && prev.entryCid === manifest.objects[id]?.cid))) plan.skip.push(id);
    else plan.update.push({ ...op, swapRecord: prev.cid });
  }
  for (const [id, prev] of Object.entries(previous.documents)) if (!seen.has(id)) plan.delete.push({ id, slug: prev.slug, collection: DOCUMENT, rkey: prev.rkey });
  return plan.errors.length ? fail() : plan;
}

// `entries` = the manifest objects as they stand AFTER the entry apply: a document is only written for an entry that is on the PDS.
export async function applyStandardSite(plan, { client, did, entries, now = () => new Date().toISOString() }) {
  if (!plan.ok) throw new Error('applyStandardSite called with a failed plan');
  const { previous } = plan;
  const state = { publication: previous.publication, documents: {} };
  const out = { applied: { publication: 'skipped', created: 0, updated: 0, deleted: 0 }, failures: [], state };
  const pub = plan.publication;
  if (pub.action !== 'skip') {
    try {
      const { uri, cid } = await client.putRecord({ repo: did, collection: pub.collection, rkey: pub.rkey, record: pub.record, swapRecord: pub.swapRecord });
      state.publication = { rkey: pub.rkey, atUri: uri, cid, hash: pub.hash, url: pub.record.url };
      out.applied.publication = pub.action === 'create' ? 'created' : 'updated';
    } catch (e) {
      // No publication, no documents: they would point at a record that is not there.
      out.failures.push({ id: 'publication', error: e.message }); state.documents = previous.documents; out.applied.publication = 'failed';
      return out;
    }
  }
  for (const id of plan.skip) state.documents[id] = previous.documents[id];
  for (const [kind, ops] of [['created', plan.create], ['updated', plan.update]]) {
    for (const op of ops) {
      const prev = previous.documents[op.id];
      try {
        const entry = entries[op.id];
        if (!entry?.atUri || !entry?.cid) throw new Error('the entry record is not published');
        const publishedAt = prev?.publishedAt ?? now();
        const { content } = op.record;
        const record = { ...op.record, ...(content ? { content: { ...content, entry: { uri: entry.atUri, cid: entry.cid } } } : {}), publishedAt, ...(prev ? { updatedAt: now() } : {}) };
        const { uri, cid } = await client.putRecord({ repo: did, collection: op.collection, rkey: op.rkey, record, swapRecord: op.swapRecord });
        state.documents[op.id] = { slug: op.slug, rkey: op.rkey, atUri: uri, cid, hash: op.hash, ...(content ? { entryCid: entry.cid } : {}), publishedAt };
        out.applied[kind]++;
      } catch (e) { out.failures.push({ id: op.id, error: e.message }); if (prev) state.documents[op.id] = prev; }
    }
  }
  for (const op of plan.delete) {
    try { await client.deleteRecord({ repo: did, collection: op.collection, rkey: op.rkey }); out.applied.deleted++; }
    catch (e) { out.failures.push({ id: op.id, error: e.message }); state.documents[op.id] = previous.documents[op.id]; }
  }
  return out;
}
