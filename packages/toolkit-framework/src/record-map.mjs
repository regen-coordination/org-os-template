// packages/toolkit-framework/src/record-map.mjs — the one field map of the types' second edition: what a field of a
// library's file is called in its record, what kind of value it holds there, and the way back. Nothing else spells a
// record's field: the generator, the publish plan, the ingest and the pages all ask here. The files never change.
//
// Pure, and with no imports, like floor-lists.mjs: a page's show rule and the Hub's image take this one file without the
// rest of the toolkit. It is not the floor. A file's entry passes the floor first (publishable.mjs, on the file's names)
// and is mapped after, and a record coming in is mapped first and passes the floor after, so a private field or a steward
// who is a person never reaches a record by this road, nor an undeclared one a file.

/** The editions there are. 1 is the files' own spellings; 2 is this map. */
export const EDITIONS = Object.freeze([1, 2]);

export const camelOf = (s) => s.replace(/[-_]+([a-z0-9])/g, (_, c) => c.toUpperCase());
/** The schema a record's type name is of: `claimEvidence` → `claim-evidence`. */
export const schemaOfName = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// What a value is, in a record. The generator writes each as a Lexicon property and validateRecord holds a record to it.
//   title, line, prose   text, by how long it may be (LIMITS)
//   values               text from an open list of known values, which the schema file holds
//   list                 a list of short texts (subjects: one text in a file is a list of one)
//   addresses            a list of records' addresses (at-uri)
//   address              one address (uri)
//   datetime, uri, did, at-uri   a text with that format
//   ref                  a record's address with its hash (com.atproto.repo.strongRef)
//   block                an object with the fields of its shape (BLOCKS)
//   boolean, integer
const f = (to, as) => Object.freeze({ to, as });
/** A field with no name in a record. */
const DROPPED = null;

/** The header the eleven types share (schemas/frontmatter.yaml), less what the floor holds private. */
export const HEADER = Object.freeze({
  title: f('title', 'title'),
  type: DROPPED, // it repeats the record's own type name; in a source system it means something else (below)
  maturity: f('maturity', 'values'),
  public_use: f('publicUse', 'values'),
  lifecycle_state: f('lifecycleState', 'values'),
  ai_assisted: f('aiAssisted', 'boolean'),
  domain: f('subjects', 'list'),
  function: f('function', 'line'),
  source_lineage: f('sourceLineage', 'prose'),
  steward: f('steward', 'line'),
  last_reviewed: f('lastReviewed', 'datetime'),
  id: f('id', 'line'),
  grc20Id: f('grc20Id', 'line'),
  sourceUri: f('source', 'ref'), // or `sourceUrl`, for an address with no hash (toEdition2)
  viaUri: f('via', 'ref'),
  caveat: f('caveat', 'prose'),
  provenance: f('provenance', 'block'),
  serves: f('serves', 'list'),
  summary_en: f('summaryEn', 'prose'),
  lang: f('lang', 'line'),
  locator: f('locator', 'line'),
  unit_refs: f('unitRefs', 'list'),
  tags: f('tags', 'list'),
  updated: f('updated', 'datetime'),
  description: f('description', 'prose'),
  superseded_by: f('supersededBy', 'line'),
  source_system: f('sourceSystem', 'line'),
});

/** Each type's own fields, by schema. */
export const TYPES = Object.freeze({
  'encyclopedia-entry': Object.freeze({
    page_type: f('pageType', 'values'), summary: f('summary', 'prose'), audience: f('audience', 'line'), known_tensions: f('knownTensions', 'list'),
    related_concepts: f('relatedConcepts', 'list'), related_resources: f('relatedResources', 'addresses'),
  }),
  'claim-evidence': Object.freeze({ claim: f('claim', 'prose'), evidence: f('evidence', 'prose'), evidence_stance: f('evidenceStance', 'values') }),
  'concept-lineage': Object.freeze({
    short_description: f('shortDescription', 'prose'), source_traditions: f('sourceTraditions', 'list'), toolkit_usage: f('toolkitUsage', 'prose'),
    adjacent_meanings: f('adjacentMeanings', 'list'), important_distinctions: f('importantDistinctions', 'list'), related_concepts: f('relatedConcepts', 'list'),
  }),
  resource: Object.freeze({
    url: f('url', 'uri'), resource_type: f('resourceType', 'line'), is_source_system_candidate: f('isSourceSystemCandidate', 'boolean'),
    toolkit_route: f('toolkitRoute', 'line'), link_status: f('linkStatus', 'values'), original_source: f('originalSource', 'line'), summary: f('summary', 'prose'),
    related_concepts: f('relatedConcepts', 'list'), related_options: f('relatedOptions', 'addresses'), related_resources: f('relatedResources', 'addresses'),
    podcast_episode: f('podcastEpisode', 'line'), commons_page: f('commonsPage', 'line'), license: f('license', 'line'),
  }),
  signal: Object.freeze({ signal_type: f('signalType', 'values'), affected_layer: f('affectedLayer', 'line'), proposed_intervention: f('proposedIntervention', 'values') }),
  'option-entry': Object.freeze({
    category: f('category', 'values'), use_cases: f('useCases', 'prose'), not_for: f('notFor', 'prose'), scale: f('scale', 'line'), context: f('context', 'prose'),
    required_deployment_checks: f('requiredDeploymentChecks', 'list'), common_pairings: f('commonPairings', 'list'), incompatibilities: f('incompatibilities', 'list'),
    failure_modes: f('failureModes', 'list'), related_concepts: f('relatedConcepts', 'list'),
  }),
  organization: Object.freeze({
    org_type: f('orgType', 'line'), url: f('url', 'uri'), is_source_system_candidate: f('isSourceSystemCandidate', 'boolean'), legal_form: f('legalForm', 'line'),
    founded: f('founded', 'line'), governance: f('governance', 'prose'), relation_to_public_administration: f('relationToPublicAdministration', 'prose'),
    evidence: f('evidence', 'prose'), membership: f('membership', 'block'), stage: f('stage', 'line'), status: f('status', 'line'), links: f('links', 'block'),
    place: f('place', 'line'), network_affiliations: f('networkAffiliations', 'list'), part_of: f('partOf', 'line'), scale: f('scale', 'line'),
  }),
  'relationship-record': Object.freeze({
    subject: f('subject', 'line'), predicate: f('predicate', 'line'), object: f('object', 'line'), evidence: f('evidence', 'prose'), scope: f('scope', 'line'),
    confidence: f('confidence', 'values'), direction: f('direction', 'values'),
  }),
  track: Object.freeze({
    audience: f('audience', 'line'), starting_context: f('startingContext', 'prose'), outcome: f('outcome', 'list'), concepts: f('concepts', 'addresses'),
    options: f('options', 'addresses'), deployment_checks: f('deploymentChecks', 'list'), failure_modes: f('failureModes', 'list'),
  }),
  'implementation-record': Object.freeze({
    related_deployment: f('relatedDeployment', 'line'), related_track: f('relatedTrack', 'address'), context: f('context', 'prose'), source_position: f('sourcePosition', 'values'),
    what_worked: f('whatWorked', 'prose'), what_failed: f('whatFailed', 'prose'), adaptations: f('adaptations', 'prose'), what_returns_to_commons: f('whatReturnsToCommons', 'prose'),
    record_type: f('recordType', 'values'), record_stage: f('recordStage', 'values'),
  }),
  'source-system': Object.freeze({
    type: f('systemType', 'values'), url: f('url', 'uri'), what_it_curates: f('whatItCurates', 'prose'), why_it_matters: f('whyItMatters', 'prose'),
    how_to_credit: f('howToCredit', 'prose'), use_type: f('useType', 'line'), reuse_conditions: f('reuseConditions', 'prose'), return_path: f('returnPath', 'prose'),
    url_aliases: f('urlAliases', 'list'), currentness: f('currentness', 'line'), update_rhythm: f('updateRhythm', 'line'), extraction_status: f('extractionStatus', 'line'),
    toolkit_route: f('toolkitRoute', 'line'),
  }),
  'public-use-boundary': Object.freeze({ tier: f('tier', 'values'), title: f('title', 'title'), type: DROPPED, source_lineage: f('sourceLineage', 'prose'), review_type: f('reviewType', 'line') }),
});
/** The one type with no shared header, so with no public use in either edition. */
const NO_HEADER = 'public-use-boundary';

/** The fields inside a block, by its shape (schemas/provenance.yaml, membership.yaml, links.yaml). */
export const BLOCKS = Object.freeze({
  provenance: Object.freeze({ origin: f('origin', 'line'), adapted_from: f('adaptedFrom', 'line'), transformation: f('transformation', 'values'), authorship: f('authorship', 'values') }),
  membership: Object.freeze({ count: f('count', 'integer'), as_of: f('asOf', 'line'), criteria: f('criteria', 'prose') }),
  links: Object.freeze({ x: f('x', 'line'), linkedin: f('linkedin', 'line'), instagram: f('instagram', 'line'), telegram: f('telegram', 'line') }),
});

/** The marks of a claim (kms claims.mjs), which a caller keeps on a record beside the schema's fields. */
const MARKS = Object.freeze({ claim_for: 'claimFor', claim_status: 'claimStatus', claim_node_did: 'claimNodeDid', claim_checked_on: 'claimCheckedOn', publisher: 'publisher' });

/** The fields a record has and a file does not. `card`, `connection` and `account` are in the schema for whoever writes
 *  them later: nothing here does. */
export const RECORD_ONLY = Object.freeze({
  header: Object.freeze({ createdAt: 'datetime', sourceUrl: 'uri', document: 'at-uri' }),
  resource: Object.freeze({ card: 'ref' }),
  organization: Object.freeze({ account: 'did' }),
  'relationship-record': Object.freeze({ subjectUri: 'uri', objectUri: 'uri', connection: 'ref' }),
});

/** What a record must have, beside the header's three: nothing the first edition did not ask for, in a block neither (A14). What is
 *  required can't be let go once a type is published, and what is not can always be filled. */
const REQUIRED = Object.freeze({
  'encyclopedia-entry': ['pageType'], 'claim-evidence': ['claim'], 'concept-lineage': [], resource: [], signal: ['signalType'], 'option-entry': ['category'],
  organization: [], 'relationship-record': ['subject', 'predicate', 'object'], track: ['audience'], 'implementation-record': ['sourcePosition'],
  'source-system': ['steward', 'returnPath'], 'public-use-boundary': ['tier'],
});
const HEADER_REQUIRED = Object.freeze(['title', 'publicUse', 'createdAt']);

/** Limits, in characters as a reader counts them (graphemes), with ten bytes to one, and in items for a list. Once a type
 *  is published its limits can't be changed (docs/LEXICON-RULES.md). */
export const LIMITS = Object.freeze({ title: 300, line: 1000, values: 1000, prose: 10_000, item: 1000, list: 50, addresses: 100, bytesPerGrapheme: 10 });

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const isMapped = (schema) => own(TYPES, schema);
export const MAPPED_TYPES = Object.freeze(Object.keys(TYPES));

/** A file's field in a record: `{ to, as }`; null for one that has no name there; undefined for one this map does not know. */
export function recordField(schema, field) {
  const type = isMapped(schema) ? TYPES[schema] : undefined;
  if (type && own(type, field)) return type[field];
  if (schema !== NO_HEADER && own(HEADER, field)) return HEADER[field];
  return undefined;
}
/** The fields only a record has, for a schema: `{ name: as }`. */
export const recordOnly = (schema) => ({ ...(schema === NO_HEADER ? {} : RECORD_ONLY.header), ...(own(RECORD_ONLY, schema) && schema !== 'header' ? RECORD_ONLY[schema] : {}) });
/** The names a record of a schema must have; undefined for a schema this map does not know (an extension pack's). */
export const requiredOf = (schema) => (!isMapped(schema) ? undefined : schema === NO_HEADER ? [...REQUIRED[schema]] : [...HEADER_REQUIRED, ...REQUIRED[schema]]);
export const HEADER_NEEDS = HEADER_REQUIRED;

/** The fields of a schema that hold other records' addresses: `[file name, 'addresses' | 'address']` each. */
export const addressFields = (schema) => (isMapped(schema) ? Object.entries(TYPES[schema]).filter(([, m]) => m?.as === 'addresses' || m?.as === 'address').map(([k, m]) => [k, m.as]) : []);

/** A field's name in a record, whoever declared it: the map's, a claim's mark, or (an extension pack's) its own in camelCase. */
export function nameOf(schema, field) {
  const m = recordField(schema, field);
  if (m === null) return null;
  return m ? m.to : own(MARKS, field) ? MARKS[field] : camelOf(field);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?Z$/;
const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
/** A file's date in a record: a bare day is that day at 00:00 UTC, the same on every run. Anything else stays as written,
 *  and validateRecord says where it is no date. */
export const dateTimeOf = (v) => (v instanceof Date ? (Number.isNaN(v.getTime()) ? String(v) : v.toISOString()) : typeof v === 'string' && DAY.test(v.trim()) ? `${v.trim()}T00:00:00.000Z` : v);
/** And back: that moment is the day again. */
const dayOf = (v) => { const m = typeof v === 'string' ? MIDNIGHT.exec(v) : null; return m ? m[1] : v; };

const text = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : v);
/** A value as a record holds it, or undefined for one that says nothing: an empty text is not published. */
function outward(v, as, field) {
  if (blank(v)) return undefined;
  if (as === 'datetime') return dateTimeOf(v);
  if (as === 'list' || as === 'addresses') { const l = [v].flat().filter((x) => !blank(x)).map(text); return l.length ? l : undefined; }
  if (as === 'block') {
    // a block this map does not know is an extension pack's: its inside stays as the pack spells it
    if (typeof v !== 'object' || Array.isArray(v) || !own(BLOCKS, field)) return v;
    const shape = BLOCKS[field]; const out = {};
    for (const [k, x] of Object.entries(v)) { const m = shape[k]; if (!m) continue; const y = outward(x, m.as, k); if (y !== undefined) out[m.to] = y; }
    return Object.keys(out).length ? out : undefined;
  }
  return as === 'boolean' || as === 'integer' ? v : text(v);
}

/**
 * What the floor let out of a file's entry (its public view, in the file's names) as an edition-2 record's fields, without
 * `$type`. `createdAt` and `document` are the caller's: no file holds them. `hashes` (address → hash) is what turns an
 * address into a reference that can be checked: an origin whose hash nobody has goes out as `sourceUrl`, which a reader
 * marks unverified, and a peer copy's address with no hash does not go out. `ends` holds the addresses of a relationship's
 * two ends, where they have one; its words stay as they are.
 */
export function toEdition2(view, { schema, createdAt, document, hashes, ends } = {}) {
  const out = {};
  const hashOf = (uri) => (typeof hashes?.get === 'function' ? hashes.get(uri) : undefined);
  for (const [k, v] of Object.entries(view)) {
    const m = recordField(schema, k);
    if (m === null) continue;
    if (m && m.as === 'ref') {
      if (blank(v)) continue;
      const cid = hashOf(v);
      if (cid) out[m.to] = { uri: v, cid };
      else if (m.to === 'source') out.sourceUrl = v;
      continue;
    }
    const y = outward(v, m ? m.as : Array.isArray(v) ? 'list' : v && typeof v === 'object' && !(v instanceof Date) ? 'block' : typeof v === 'number' ? 'integer' : 'line', k);
    if (y !== undefined) out[nameOf(schema, k)] = y;
  }
  if (createdAt !== undefined) out.createdAt = createdAt;
  if (document !== undefined) out.document = document;
  if (schema === 'relationship-record') for (const k of ['subjectUri', 'objectUri']) if (ends?.[k]) out[k] = ends[k];
  return out;
}

// ---- reading a record, whichever edition it is ----
// Until AT 4b every reader takes both editions. The first edition's spellings are the files' own, and this is the one place
// that tells the two apart. AT 4b deletes it: the branch for edition 1 in readRecord, and editionOf.

const there = (r, k) => r[k] !== undefined && r[k] !== null;
/**
 * Which edition a record is: 2 when it says `publicUse`, 1 when it says `public_use` or neither, and null when it says
 * both, which nobody can read. Never told by the type's authority: each library holds its own. The one type with no public
 * use at all is told by the fields the two editions spell differently.
 */
export function editionOf(record, schema) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const [olds, news] = schema === NO_HEADER ? [['source_lineage', 'review_type'], ['sourceLineage', 'reviewType']] : [['public_use'], ['publicUse']];
  const one = olds.some((k) => there(record, k)); const two = news.some((k) => there(record, k));
  return one && two ? null : two ? 2 : 1;
}

/**
 * A record in the file's own names, whichever edition it is: `{ edition, object, unverified }`, or null when it can't be
 * told. `fields` names what the schema of an extension pack declares, so its fields come back too. An edition-2 field
 * nobody declares is left out. `unverified` names the addresses that came with no hash, for a page to say so. What comes
 * back has not passed the floor.
 */
export function readRecord(record, schema, { fields = [] } = {}) {
  const edition = editionOf(record, schema);
  if (edition === null) return null;
  const { $type: _type, ...said } = record;
  if (edition === 1) return { edition, object: said, unverified: ['sourceUri', 'viaUri'].filter((k) => typeof said[k] === 'string' && said[k].startsWith('at://')) };
  const object = {}; const unverified = [];
  const known = { ...(schema === NO_HEADER ? {} : HEADER), ...(isMapped(schema) ? TYPES[schema] : {}) };
  for (const k of fields) if (!own(known, k)) known[k] = f(nameOf(schema, k), 'line');
  for (const [k, to] of Object.entries(MARKS)) if (!own(known, k)) known[k] = f(to, 'line');
  for (const [k, m] of Object.entries(known)) {
    if (m === null || !own(said, m.to)) continue;
    const v = said[m.to];
    if (v === undefined || v === null) continue;
    if (m.as === 'ref') { if (typeof v?.uri === 'string') { object[k] = v.uri; if (typeof v.cid !== 'string' || !v.cid) unverified.push(k); } }
    else if (m.as === 'datetime') object[k] = dayOf(v);
    else if (k === 'domain') object[k] = Array.isArray(v) && v.length === 1 ? v[0] : v;
    else if (m.as === 'block' && typeof v === 'object' && !Array.isArray(v)) {
      object[k] = {};
      for (const [inner, n] of Object.entries(BLOCKS[k] ?? {})) if (there(v, n.to)) object[k][inner] = v[n.to];
    } else object[k] = v;
  }
  // the AI mark is never cleared: one spelled the old way in a new record still counts, though nothing else so spelled does
  if (said.ai_assisted === true) object.ai_assisted = true;
  if (object.sourceUri === undefined && schema !== NO_HEADER && typeof said.sourceUrl === 'string') { object.sourceUri = said.sourceUrl; if (said.sourceUrl.startsWith('at://')) unverified.push('sourceUri'); }
  // a file's `type` is its schema, and a record's is its own type name
  if (object.type === undefined && typeof schema === 'string') object.type = schema;
  return { edition, object, unverified };
}
