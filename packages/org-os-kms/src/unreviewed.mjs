// packages/org-os-kms/src/unreviewed.mjs — `publish.unreviewed: marked` (kms.yaml; the clone writes it in a new library):
// a note no person reviewed is shown only when it says so (public_use: source-linked-unreviewed), and only on a surface
// that carries that mark. A floor: it narrows what the others let through, and no instance gate can widen it. Off where
// the setting is absent, so an existing library is as it was until its owners turn it on.
import * as fw from './framework.mjs';
import { packPublishRules } from './pack-publish.mjs';
import { planeRole } from './planes/role.mjs';
import { isRiskFlagged } from './planes/publication-gate.mjs';
import { reviewMarkOf } from '../../show-rule/src/record.mjs';

/** The one public use that says, wherever the entry is drawn, that nobody has reviewed it. */
export const MARKED = 'source-linked-unreviewed';
/** The mark's word. */
export const UNREVIEWED = 'Unreviewed';

const REVIEWED = new Set(['reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived']);

/** What a page says of one that names no source a reader can open: the mark's own sentence says it points to its sources. */
export const NO_SOURCE = 'Unreviewed. No one has reviewed this entry yet, and it names no source you can open.';

/** Where a note names its source. Read after the public projection, so a link in a field that stays home is none. */
const SOURCES = ['source_lineage', 'url', 'sourceUri', 'original_source', 'evidence', 'provenance'];
const ADDRESS = /(?<![\w.+-])https?:\/\/[^\s"'<>)\]]+(?:\][^\s"'<>)]*)?/gi;
const RECORD = /(?<![\w.+-])at:\/\/did:[a-z]+:[A-Za-z0-9._:%-]+\/[A-Za-z0-9.-]+\/[A-Za-z0-9._:~-]+/;
const opens = (s) => {
  let u; try { u = new URL(s); } catch { return false; }
  const host = u.hostname.replace(/\.$/, '').toLowerCase();
  return !u.username && !u.password && /^[^\s[\]:]+\.[a-z][a-z0-9-]*[a-z0-9]$/.test(host) && !/\.(local|localhost|internal|lan|home|test|invalid|onion)$/.test(host);
};
const linkIn = (v) => (typeof v === 'string' ? RECORD.test(v) || (v.match(ADDRESS) ?? []).some(opens)
  : v !== null && typeof v === 'object' && Object.values(v).some(linkIn));
/** Whether a note, as it goes out, names a source that other people can open: a public address, or a record's. Read on the
 *  floor's projection for the note's schema. A caller with no schema to give is read as before the floor turned (every field
 *  but the private ones), so that a note is never made a draft for a link its schema would have let out. */
export const hasOpenLink = (object, schema) => {
  const o = schema ? fw.publicView(object, { schema }) : beforeTheTurn(object);
  return SOURCES.some((k) => linkIn(o[k]));
};
// The floor as it read before line c, for a caller with no schema: every field but the private ones, provenance less its
// surfaced_by (the block's own private key), machine paths cut.
function beforeTheTurn(object) {
  const o = Object.fromEntries(Object.entries(object ?? {}).filter(([k]) => !fw.PRIVATE_FIELDS.includes(k)));
  if (o.provenance && typeof o.provenance === 'object' && !Array.isArray(o.provenance)) { const { surfaced_by: _s, ...rest } = o.provenance; o.provenance = rest; }
  return fw.withoutSourceNames(o);
}

/** A note as it goes out. "Traced to its source" needs a link other people can open: without one, where the library marks, it goes
 *  out as a draft. The library's own object keeps the answer. */
export function asShown(object, config, schema) {
  const shown = markedOnly(config) && object.maturity === 'source-linked' && !hasOpenLink(object, schema) ? { ...object, maturity: 'draft' } : object;
  return withReviewDay(shown, { named: planeRole(config) !== 'public' });
}

/** The maturities of a note that was reviewed, and of one withdrawn from use since. */
const ONCE_REVIEWED = [...fw.REVIEW_MATURITIES, 'deprecated', 'archived'];

/** An agent's note that is not a review, or is said to be one by a library that does not say who, or when: its copy carries no
 *  day, so whoever reads it reads it as unreviewed (a reader goes by the day: the name stays home). Any other note is as it
 *  is. A public plane's copies hold no name (`named: false`): there the day is enough. */
export function withReviewDay(object, { named = true } = {}) {
  if (object.ai_assisted !== true || object.last_reviewed === undefined) return object;
  // Written plain by hand it is a date to YAML; a copy has it as the day, which is what a reader asks.
  if (ONCE_REVIEWED.includes(object.maturity) && fw.namesItsReview(object, { named })) return object.last_reviewed instanceof Date ? { ...object, last_reviewed: fw.reviewDay(object.last_reviewed) } : object;
  const { last_reviewed: _day, ...rest } = object;
  return rest;
}

/** What a copy says of its review, as any reader reads it: 'both' for an agent's note of a review's maturity with a day,
 *  'unreviewed' for one without; null for every other note. */
export const agentsReview = (o) => (o.ai_assisted !== true || !fw.REVIEW_MATURITIES.includes(o.maturity) ? null : fw.namesItsReview(o, { named: false }) ? 'both' : 'unreviewed');
/** The words (lf-work-os LD-2026-066). They speak of the record: they do not say the review is ours. */
export const bothWord = (word) => `Its record says ${word.toLowerCase()} and drafted with AI`;
export const UNREVIEWED_CAVEAT = 'Unreviewed. No one has reviewed this entry yet.';

/** Whether this library shows an unreviewed note only when marked. A value that is not understood is an error: read as
 *  "off" it would publish what its owner meant to hold back. */
export function markedOnly(config) {
  const v = config?.publish?.unreviewed;
  if (v === undefined) return false;
  if (v !== 'marked') throw new Error(`kms.yaml: publish.unreviewed is ${JSON.stringify(v)}: the only value is "marked"`);
  return true;
}

/** Whether a person reviewed it: not in the review queue (raw, held, or an agent's draft), and a maturity a review gives.
 *  A named reviewer is not enough: they may have answered "a draft", or "traced to its source". */
export function isReviewed(object, config) {
  // A public plane's copies hold no name, for the export took it out: there the day answers.
  if (fw.isAwaitingReview(object, { named: planeRole(config) !== 'public' })) return false;
  return REVIEWED.has(object.maturity);
}

/** Whether an entry may be shown at all under the setting. → { ok: true } | { ok: false, reason } */
export function unreviewedFloor(object, schema, config, rulesOf = packPublishRules) {
  if (!markedOnly(config) || isReviewed(object, config)) return { ok: true };
  // High risk (funding, health, people, places): not on an agent's word, nor on an answer that is not Reviewed, marked or not.
  if (isRiskFlagged(object.high_risk)) return { ok: false, reason: 'not reviewed, and marked high risk' };
  if (object.public_use !== MARKED) return { ok: false, reason: `not reviewed: it may be shown only as ${MARKED}` };
  // A deprecated entry's page says so in place of the mark.
  if (object.maturity === 'deprecated') return { ok: false, reason: 'not reviewed, and deprecated' };
  // A gated pack's record is cut to its declared fields, or mapped onto a shared lexicon: the mark may not be among them.
  if (rulesOf(schema)) return { ok: false, reason: 'not reviewed: its public record has no place for the mark' };
  return { ok: true };
}

/** The same question for a surface that cannot draw the mark at all (a standard.site document, a Certified draft, the
 *  sources in knowledge.json, a site page): an entry that carries a review (the show rule's reviewMarkOf: a maturity
 *  written, ai_assisted, or one of the six note kinds) goes there only with a real one, setting or not (L3 point 5). One
 *  a person reviewed and an agent drafted has a real review and goes, as it did under the setting; one that carries none
 *  (a card, an organization) is as it was. */
export function shownUnmarked(object, config, schema) {
  const mark = reviewMarkOf(object, schema);
  if (mark === null) return !markedOnly(config) || (isReviewed(object, config) && object.public_use !== MARKED);
  return mark !== 'unreviewed' && isReviewed(object, config);
}
