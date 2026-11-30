// kms/portal-gate.mjs — the instance gate (kms.yaml publish.gate). The canon's own gate is the floor and runs
// first; this can only narrow it. A project, call, idea or proposal reaches the public plane only with BOTH the
// subject's recorded yes and the operator's review; an opportunity, a document, a fund or a tool needs the review only, and a document
// whose access is not `open` (a group-only link) is always refused. A relationship-record (a connection between a
// project and a project or an organisation, R28) needs the review and both of its ends public under this same gate,
// the framework floor included: a connection never names an entry that is not itself public. Other types pass
// unchanged.
// A missing consent field means `unasked`. `consent_note` is a framework private field and is never published.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPublishable as canonGate } from '../packages/org-os-kms/src/planes/publication-gate.mjs';
import { getAdapter, loadConfig, PUBLISHABLE_PUBLIC_USE } from '../packages/org-os-kms/src/framework.mjs';

const CONSENT_FIELD = { project: 'lead_consent', call: 'host_consent', idea: 'proposer_consent', proposal: 'proposer_consent' };
const REVIEW_ONLY = new Set(['opportunity', 'document', 'fund', 'tool', 'relationship-record']);
const REF = /^([a-z][a-z-]*)\/([a-z0-9][a-z0-9._-]*)$/;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// The canon's entries, by `<type>/<slug>`, read once per gate context (kms builds one context per selection, so a
// long-running Hub reads the canon fresh on each build). The canon is the instance this gate file belongs to.
const canonByContext = new WeakMap();
function canonIndex(ctx) {
  const key = ctx && typeof ctx === 'object' ? ctx : canonIndex;
  let index = canonByContext.get(key);
  if (!index) {
    const config = loadConfig(ROOT) ?? {};
    index = new Map();
    for (const { schema, ref, object } of getAdapter(config.adapter ?? 'repo-data').list(join(ROOT, String(config.target ?? '.')))) {
      index.set(`${schema}/${ref.slice(ref.lastIndexOf('#') + 1)}`, { ...object, type: object.type ?? schema });
    }
    if (key !== canonIndex) canonByContext.set(key, index);
  }
  return index;
}

/** Why one end of a relationship is not public, or null when it is: it must be a `<type>/<slug>` of this canon that
 *  the framework floor (a publishable public_use, not held) and this gate both let through. */
function endRefusal(ref, ctx) {
  const m = REF.exec(String(ref ?? ''));
  if (!m) return `${ref ?? 'missing'} is not a <type>/<slug> ref`;
  const end = canonIndex(ctx).get(ref);
  if (!end) return `${ref} is not in this canon`;
  if (end.type === 'relationship-record') return `${ref} is itself a relationship`;
  if (!PUBLISHABLE_PUBLIC_USE.includes(end.public_use) || end.maturity === 'held') return `${ref} is held back by the framework floor (public_use ${end.public_use ?? 'missing'})`;
  const v = isPublishable({ ...end, slug: m[2] }, ctx);
  const ok = typeof v === 'boolean' ? v : Boolean(v?.ok);
  return ok ? null : `${ref}: ${(typeof v === 'object' && v?.reason) || 'refused'}`;
}
const blank = (v) => typeof v !== 'string' || v.trim() === '';

export function isPublishable(obj, ctx) {
  const floor = canonGate(obj, ctx);
  const type = obj?.type;
  const consentField = CONSENT_FIELD[type];
  if (!consentField && !REVIEW_ONLY.has(type)) return floor;

  const reasons = [];
  if (obj.maturity !== 'reviewed' || blank(obj.last_reviewed)) {
    reasons.push(`not reviewed: needs maturity reviewed and last_reviewed (maturity is ${obj.maturity ?? 'missing'})`);
  }
  // Fail closed: only an `open` document publishes; `group`, a missing value or anything else is refused.
  if (type === 'document' && obj.access !== 'open') {
    reasons.push(obj.access === 'group' ? 'group-only document' : `access is ${obj.access ?? 'missing'}: only an open document publishes`);
  }
  if (type === 'relationship-record') {
    // The framework publishes `evidence`: only an http(s) URL may stand there (a citation is additional_provenance).
    if (obj.evidence !== undefined && !/^https?:\/\/\S+$/.test(String(obj.evidence))) reasons.push('evidence is not an http(s) url: a text citation never publishes');
    for (const end of ['subject', 'object']) {
      const why = endRefusal(obj[end], ctx);
      if (why) reasons.push(`an end is not public: ${end} ${why}`);
    }
  }
  if (consentField) {
    if (obj[consentField] !== 'yes') reasons.push(`no consent: ${consentField} is ${obj[consentField] ?? 'unasked'}`);
    else if (blank(obj.consent_note)) reasons.push('consent recorded without a consent_note (date and channel)');
    if (obj.withdrawn !== undefined && obj.withdrawn !== null && obj.withdrawn !== false) {
      reasons.push(`consent withdrawn (${obj.withdrawn})`);
    }
  }
  // The floor's refusal stands whatever this adds; for these types the review and consent state is appended to
  // its reason, so the operator sees what is missing in one line.
  if (!floor?.ok) return { ok: false, reason: [floor?.reason, ...reasons].filter(Boolean).join('; ') };
  return reasons.length ? { ok: false, reason: reasons.join('; ') } : floor;
}
