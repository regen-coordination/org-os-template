// src/ingest.mjs — both ends of seam 1's CLI side: `prepare` sends work out
// (classify → chunk → emit idempotent work orders) and `acceptWorkOrder` takes
// results back in (validate candidates, stamp lineage, atomic accept). The
// semantic half between the two is the agent's (skills/ingest).
import {
  readFileSync, readdirSync, statSync, existsSync, writeFileSync, mkdirSync, renameSync,
} from 'node:fs';
import { join, extname, relative } from 'node:path';
import yaml from 'js-yaml';
import {
  makeWorkOrder, saveWorkOrder, loadWorkOrders, loadWorkOrder, transition,
} from './workorder.mjs';
import { validateObject, checkInvariants, listSchemas, loadSchema, schemaFields } from './index.mjs';

const CHUNK_MAX = 24000; // chars — best-effort split at heading, then paragraph boundaries; keeps one work order comfortably in an agent's working set
const INGESTIBLE = new Set(['.md', '.markdown', '.txt', '.csv']);

export function classifySource(path, content) {
  const ext = extname(path).toLowerCase();
  if (ext === '.csv') return 'csv-crosswalk';
  const lines = content.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length && lines.every((l) => /^https?:\/\/\S+$/.test(l))) return 'url-list';
  // transcript heuristic: several "Speaker: …" lines
  const speakerLines = lines.filter((l) => /^[A-Z][\w .'-]{1,30}:\s/.test(l)).length;
  if (speakerLines >= 3) return 'transcript';
  if (ext === '.md' || ext === '.markdown') return 'document';
  return 'unknown';
}

/** Split oversized markdown at `## ` boundaries, falling back to paragraph
 * boundaries when a single section alone exceeds max; returns [{ text, chunk }]
 * (chunk null when whole). Lossless: parts rejoin to the original content. */
export function chunkContent(content, max = CHUNK_MAX) {
  if (content.length <= max) return [{ text: content, chunk: null }];
  // Heading split first; any section still over max is re-split at paragraph
  // boundaries (after a blank-line run — lookaround keeps separators, so the
  // pieces rejoin losslessly). A single paragraph over max stays whole.
  const sections = content
    .split(/(?=\n## )/)
    .flatMap((s) => (s.length > max ? s.split(/(?<=\n\n)(?!\n)/) : [s]));
  const parts = [];
  let buf = '';
  for (const s of sections) {
    if (buf && buf.length + s.length > max) { parts.push(buf); buf = ''; }
    buf += s;
  }
  if (buf) parts.push(buf);
  if (parts.length === 1) return [{ text: parts[0], chunk: null }];
  return parts.map((text, i) => ({ text, chunk: `${i + 1}/${parts.length}` }));
}

/** Suggested extraction targets per source type (the deep-intake menu). */
export function suggestSchemas(sourceType) {
  const base = {
    transcript: ['source-system', 'resource', 'concept-lineage', 'signal', 'claim-evidence'],
    document: ['resource', 'encyclopedia-entry', 'concept-lineage', 'claim-evidence'],
    'csv-crosswalk': ['resource', 'source-system'],
    'url-list': ['resource', 'source-system'],
    directory: ['resource'],
    unknown: ['resource'],
  };
  return base[sourceType] || base.unknown;
}

export function defaultInstructions(sourceType) {
  return `Deep intake (${sourceType}): one shared thing becomes many entries. ` +
    `Follow skills/ingest — identify the whole, decompose into typed candidate objects, ` +
    `capture source-system return paths, apply high-risk triggers, assign honest K1 state ` +
    `(maturity: raw, ai_assisted: true), preserve provenance. Write candidates to ` +
    `.workorders/<id>/candidates/*.yaml as { schema, object }.`;
}

function* walkFiles(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const p = join(root, entry.name);
    if (entry.isDirectory()) yield* walkFiles(p);
    else if (INGESTIBLE.has(extname(entry.name).toLowerCase())) yield p;
  }
}

/** Scan a file or directory → emit work orders. Idempotent: an order whose id
 * (source path + content hash + chunk) already exists is skipped, never duplicated. */
export function prepare({ path, workOrdersDir }) {
  if (!existsSync(path)) throw new Error(`source not found: ${path}`);
  const files = statSync(path).isDirectory() ? [...walkFiles(path)] : [path];
  const existing = new Set(loadWorkOrders(workOrdersDir).map((w) => w.id));
  const created = [];
  const skipped = [];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const sourceType = classifySource(file, content);
    const sourcePath = statSync(path).isDirectory() ? relative(path, file) : file;
    for (const { text, chunk } of chunkContent(content)) {
      const wo = makeWorkOrder({
        sourcePath, content: text, sourceType, chunk,
        targetSchemas: suggestSchemas(sourceType),
        instructions: defaultInstructions(sourceType),
      });
      if (existing.has(wo.id)) { skipped.push(sourcePath); continue; }
      saveWorkOrder(workOrdersDir, wo);
      created.push(wo);
    }
  }
  return { created, skipped };
}

/** Load an order's candidate files: .workorders/<id>/candidates/*.yaml, each { schema, object }.
 * Keys are picked EXPLICITLY (never spread) so a candidate document cannot inject
 * `file` (path traversal) or `parse_error` — the agent controls only schema + object.
 * A file that fails to parse comes back as { file, parse_error } — never throws,
 * so the accept gate can turn agent-written garbage into error_notes, not a crash. */
export function loadCandidates(workOrdersDir, id) {
  const dir = join(workOrdersDir, id, 'candidates');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((file) => {
    try {
      const doc = yaml.load(readFileSync(join(dir, file), 'utf8'));
      return { file, schema: doc?.schema, object: doc?.object };
    } catch (e) {
      return { file, parse_error: e.message };
    }
  });
}

/**
 * The accept gate (seam 1, CLI side). Validates EVERY candidate:
 *  - declared schema exists + object validates against it
 *  - mechanical invariants hold (checkInvariants)
 *  - born-rules for KB-content schemas (those carrying `maturity`):
 *    ai_assisted === true (or false with provenance.authorship 'human-authored'),
 *    maturity === 'raw', provenance.origin present
 * Then stamps lineage (work_order id + source_lineage) — provenance is
 * structural, not trusted from the agent. ATOMIC: any invalid candidate →
 * nothing moves, order keeps status, error_notes = the retry instructions.
 */
export function acceptWorkOrder({ workOrdersDir, id }) {
  const wo = loadWorkOrder(workOrdersDir, id);
  if (wo.status !== 'fulfilled') {
    return { accepted: false, errors: [`work order ${id} is "${wo.status}", not "fulfilled"`], objects: [] };
  }
  const candidates = loadCandidates(workOrdersDir, id);
  if (!candidates.length) return { accepted: false, errors: [`no candidates found for ${id}`], objects: [] };

  // #15: what the agent assessed but left out is recorded, or the order is not taken (silence reads like a miss).
  const errors = [...excludedRecordProblems(workOrdersDir, id)];
  // Candidates may only target entry/mixin schemas — structural schemas
  // (core-entities, kernel-profile, …) have no `fields` and would validate
  // vacuously; work-order is pipeline state; frontmatter is the abstract base.
  const all = new Set(listSchemas());
  const known = new Set(listSchemas().filter((n) => {
    if (n === 'work-order' || n === 'frontmatter') return false; // pipeline state / abstract base
    const s = loadSchema(n);
    return Boolean(s.fields && Object.keys(s.fields).length);    // entry/mixin schemas only
  }));
  for (const c of candidates) {
    const where = (msg) => `${c.file}: ${msg}`;
    if (c.parse_error) { errors.push(where(`invalid YAML — ${c.parse_error}`)); continue; }
    if (!c.schema || !all.has(c.schema)) { errors.push(where(`unknown schema "${c.schema}"`)); continue; }
    if (!known.has(c.schema)) { errors.push(where(`not an ingestible schema "${c.schema}"`)); continue; }
    if (!c.object || typeof c.object !== 'object') { errors.push(where('missing object')); continue; }
    const v = validateObject(c.schema, c.object);
    if (!v.valid) errors.push(...v.errors.map(where));
    const inv = checkInvariants(c.object);
    if (!inv.ok) errors.push(...inv.violations.map(where));
    if ('maturity' in schemaFields(c.schema)) { // KB-content schema → born-rules
      // ai_assisted records who wrote the words. Agent-drafted text is ai_assisted: true. Text a person wrote in
      // the source (e.g. a glossary definition carried verbatim) may be ai_assisted: false, but only when the
      // candidate declares it — provenance.authorship: human-authored — so the claim is explicit and auditable.
      if (c.object.ai_assisted === false) {
        if (c.object.provenance?.authorship !== 'human-authored') {
          errors.push(where('ai_assisted: false requires provenance.authorship: human-authored'));
        }
      } else if (c.object.ai_assisted !== true) {
        errors.push(where('candidates must set ai_assisted: true (agent-drafted) or false with provenance.authorship: human-authored'));
      }
      if (c.object.maturity !== 'raw') errors.push(where('maturity must be "raw" at accept — promotion is review-promote\'s job'));
      if (c.object.reviewed_by !== undefined || c.object.last_reviewed !== undefined) errors.push(where('a draft does not say who reviewed it, or when: that is the reviewer\'s to write'));
      if (!c.object.provenance?.origin) errors.push(where('provenance.origin is required (Principle 1)'));
    }
  }
  if (errors.length) {
    saveWorkOrder(workOrdersDir, { ...wo, error_notes: errors.join('\n') });
    return { accepted: false, errors, objects: [] };
  }

  const acceptedDir = join(workOrdersDir, id, 'accepted');
  mkdirSync(acceptedDir, { recursive: true });
  const objects = [];
  for (const c of candidates) {
    // The agent MAY refine source_lineage (e.g. per-chunk page/section refs);
    // work_order is the tamper-proof link back to the order the CLI stamps itself.
    const object = { ...c.object, work_order: id, source_lineage: c.object.source_lineage || wo.source_path };
    writeFileSync(join(acceptedDir, c.file), yaml.dump({ schema: c.schema, object }));
    renameSync(join(workOrdersDir, id, 'candidates', c.file), join(workOrdersDir, id, 'candidates', `.${c.file}.done`));
    objects.push({ schema: c.schema, object });
  }
  // Strip stale error_notes from earlier failed attempts — the accepted order is clean.
  const { error_notes: _stale, ...clean } = wo;
  saveWorkOrder(workOrdersDir, transition(clean, 'accepted'));
  return { accepted: true, errors: [], objects };
}

/**
 * #15 (draft 018): the order's record of what was assessed but left out, or why it is missing or malformed. The record
 * is `<wo>/excluded.yaml` = { excluded: [{ what, why }] } (an empty list says nothing was left out, on purpose), or the
 * ingest skill's `# assessed-but-excluded` comment block in a candidate file, read as text (YAML drops comments).
 * @returns {string[]} problems; empty when the record is there and well-formed
 */
export function excludedRecordProblems(workOrdersDir, id) {
  const p = join(workOrdersDir, id, 'excluded.yaml');
  if (existsSync(p)) {
    let doc;
    try { doc = yaml.load(readFileSync(p, 'utf8')); } catch (e) { return [`excluded.yaml: not YAML — ${e.message.split('\n')[0]}`]; }
    const list = doc?.excluded;
    if (!Array.isArray(list)) return ['excluded.yaml: "excluded" must be a list of { what, why } (an empty list if nothing was left out)'];
    const said = (v) => typeof v === 'string' && v.trim() !== '';
    return list.map((it, i) => (it && said(it.what) && said(it.why) ? null : `excluded.yaml: item ${i + 1} needs a "what" and a "why"`)).filter(Boolean);
  }
  const dir = join(workOrdersDir, id, 'candidates');
  const commented = existsSync(dir) && readdirSync(dir).filter((f) => f.endsWith('.yaml'))
    .some((f) => /^\s*#\s*assessed-but-excluded\b/m.test(readFileSync(join(dir, f), 'utf8')));
  if (commented) return [];
  return [`no record of what was assessed but left out: write ${p} as { excluded: [{ what, why }] } (an empty list if nothing was left out), or the skill's "# assessed-but-excluded" comment block in a candidate file`];
}

/**
 * #15 (draft 018): an accepted order that `store` has not yet written goes back to `fulfilled`, its accepted drafts back
 * into candidates/ for the agent to mend and accept again. It keeps a trace in the order: when, who, as what (an agent
 * or a person) and why. Who may amend: whoever may accept, an agent too (the maintainer's choice; the alternative is a
 * person only). A stored order is refused: a stored object changes through review, not by amending its order.
 */
export function amendWorkOrder({ workOrdersDir, id, by, as, why, now = () => new Date().toISOString() }) {
  const wo = loadWorkOrder(workOrdersDir, id);
  const no = (msg) => ({ amended: false, errors: [msg], files: [] });
  if (wo.status !== 'accepted') return no(`work order ${id} is "${wo.status}", not "accepted"`);
  if (wo.produced) return no(`work order ${id} is already stored: a stored object changes through review, not by amending its order`);
  if (!by || !['agent', 'person'].includes(as) || !why) return no('amend needs who (by), as what (agent or person), and why');
  const accepted = join(workOrdersDir, id, 'accepted');
  const candidates = join(workOrdersDir, id, 'candidates');
  const files = existsSync(accepted) ? readdirSync(accepted).filter((f) => f.endsWith('.yaml')).sort() : [];
  mkdirSync(candidates, { recursive: true });
  for (const f of files) renameSync(join(accepted, f), join(candidates, f));
  saveWorkOrder(workOrdersDir, { ...transition(wo, 'fulfilled'), amended: [...(wo.amended || []), { at: now(), by, as, why, files }] });
  return { amended: true, errors: [], files };
}
