// src/registry-bridge.mjs
// Bridges the framework's repo-data KB (<target>/data/kb/<schema>.yaml, entries keyed by
// slug) into the live org-os instance registries (data/<registry>.yaml, a top-level list
// keyed by id). Upsert-by-id: idempotent and NON-DESTRUCTIVE (never deletes instance-only
// rows, never clobbers unmapped top-level keys such as a schema_version header). Objects are
// grouped by target file so each registry is read+written once (linear, clean diffs).
// encyclopedia-entry is the markdown special case, written under a generated kb/ subdir so it
// can never overwrite a hand-authored article.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import * as fw from './framework.mjs';
import { registryBindings } from './bind.mjs';
import { cutToPublicFields, loadSharedLexicons, sharedLexiconSchemas } from './pack-publish.mjs';
import { visibilityFloor, scrubUnpublishedRefs } from './visibility.mjs';
import { shownUnmarked } from './unreviewed.mjs';
import { atomicWrite } from './atomic-write.mjs';
import { isClaim, claimFloor, claimView, carryClaim } from './claims.mjs';
import { planPublish } from './atproto/publish.mjs';
import { slugFromRef } from './manifest.mjs';
import { planeRole, regatePublicPlane } from './planes/role.mjs';
import { publicEntryFor, fieldPolicy } from './planes/public-fields.mjs';
import { selectPublic } from './gate.mjs';

// A site page is a publish (LIBRARY.md section 3, row 1): it is written only in a public plane, for what the publish selection
// passes, cut to the plane's public fields. Elsewhere the page branch writes nothing and says why, once; rows are unchanged.
export const PAGES_PRIVATE = 'This library is private: it writes no site page. Its pages are written in its public plane, from what that plane publishes.';
export const PAGES_CANON = 'This instance is a canon: it writes no site page. Its pages are written in its public plane, from what that plane publishes.';
export const ROWS_NO_SELECTION = 'No row was written: in a public plane a row in data/*.yaml is written only for what the publish selection passes, which the bridge command asks (org-os-kms bridge).';
export const PAGES_NO_SELECTION = 'No site page was written: in a public plane a page is written only for what the publish selection passes, which the bridge command asks (org-os-kms bridge).';

// Upsert many objects into one registry file: read once, upsert each by id, write once.
function upsertRegistryMany(absPath, stem, objects) {
  let doc = {};
  if (existsSync(absPath)) doc = yaml.load(readFileSync(absPath, 'utf8')) || {};
  // Prefer the file's existing list key; for a new file fall back to the underscore form of
  // the filename stem (org-os registries key lists as e.g. `source_systems`, not `source-systems`).
  const key = Object.keys(doc).find((k) => Array.isArray(doc[k])) || stem.replace(/-/g, '_');
  if (!Array.isArray(doc[key])) doc[key] = [];
  const results = [];
  for (const obj of objects) {
    const slug = fw.slugify(obj.title || '');
    const id = obj.id || slug;
    const row = { id, ...obj };
    // Match by the current id OR the title slug: a row bridged before the object was minted an id is
    // keyed by the slug, and must migrate slug -> id in place rather than be duplicated.
    const i = doc[key].findIndex((e) => e.id === id || e.id === slug);
    if (i >= 0) doc[key][i] = { ...doc[key][i], ...row };
    else doc[key].push(row);
    results.push({ registry: absPath, key, id, action: i >= 0 ? 'update' : 'insert' });
  }
  atomicWrite(absPath, yaml.dump(doc, { lineWidth: -1 }));
  return results;
}

function writeMarkdownDoc(absPath, obj) {
  const { title = 'Untitled', body = '', ...rest } = obj;
  const fm = yaml.dump(fw.withoutSourceNames({ title, ...rest }), { lineWidth: -1 }).trim(); // the page is the site's: no name of a file kept here
  atomicWrite(absPath, `---\n${fm}\n---\n\n${body}\n`);
  return { doc: absPath };
}

// Markdown pages are the public site (frontmatter carries the object's public fields, in a public plane only: see PAGES_*). Never write one for an
// object the publication floor would refuse for these reasons: still `not-public-yet` (e.g. freshly pulled
// from a peer), `internal-only`, or `held` (retracted at origin / withheld). No declared public_use keeps the
// old behavior. Registry rows are internal state and are not gated. Existing pages are never deleted.
function withholdReason(obj) {
  if (obj.public_use === 'not-public-yet' || obj.public_use === 'internal-only') return obj.public_use;
  if (obj.maturity === 'held') return 'held';
  return null;
}

// Closing runs unattended, so it writes a page only for an entry a person reviewed and whose public use is one that is
// published: an agent's draft, or an entry nobody decided on, gets none. The `bridge` verb keeps withholdReason alone.
function closingWithholds(obj) {
  if (!fw.PUBLISHABLE_PUBLIC_USE.includes(obj.public_use)) return 'no public use that is published';
  return fw.isAwaitingReview(obj) || obj.public_use === 'source-linked-unreviewed' ? 'not reviewed' : null;
}

/**
 * The claims the AT plan would withhold (a shared lexicon without claim marks, a record that does not validate): the same decision the
 * static API and the pages follow (ops.mjs, surfaceItems). The plan is pure, so it is asked here, for the claims that clear the floor and
 * have a registry, exactly as publish asks it. With no AT account configured there is no plan and nothing is withheld by it.
 * → Map of `${schema}|${slug}` -> reason.
 */
function planWithheldClaims({ items, bindings, config, shared }) {
  const at = config.atproto;
  const out = new Map();
  if (!(at?.did && at?.pds && at?.nsid_authority)) return out;
  const claims = items.filter(({ schema, object }) => isClaim(object) && bindings[schema] && claimFloor(object, config, schema).ok);
  if (!claims.length) return out;
  const planItems = claims.map(({ schema, object, ref }) => {
    const slug = slugFromRef(ref);
    const cut = carryClaim(object, cutToPublicFields(schema, object));
    return { schema, ref, object: { type: schema, id: slug, ...cut } };
  });
  const plan = planPublish({ items: planItems, all: items, manifest: { version: 1, objects: {} }, did: at.did, authority: at.nsid_authority, edition: at.edition, shared, publishClaims: config.publish?.claims === true, claimPublisher: config.publish?.claim_publisher });
  // A plan refused whole (an edition that is none) judged no claim: none is written, rather than all.
  if (plan.refused) for (const { schema, ref } of planItems) out.set(`${schema}|${slugFromRef(ref)}`, `claim withheld: ${plan.errors[0].errors[0]}`);
  for (const w of plan.withheld) out.set(`${w.type}|${w.slug}`, w.reason);
  return out;
}

/** #12: why the bridge wrote nothing for a kind. */
export const SKIPPED_BY_DESIGN = 'by design: kms keeps this kind as knowledge only, and no registry takes it';
export const SKIPPED_UNKNOWN = 'unknown schema: no loaded schema has this name';

export function bridge(ctx) {
  const { dir, config } = ctx;
  const items = fw.getAdapter(config.adapter).list(join(dir, config.target));
  // #12: `skipped` names every kind the bridge wrote nothing for; `skippedWhy` says why: a kind kms knows (a loaded schema)
  // that no registry takes is kept as knowledge only by design; any other name is an unknown schema.
  const report = { bridged: [], docs: [], withheld: [], skipped: [], skippedWhy: {}, errors: [] };
  const known = new Set(fw.listSchemas());
  const byRegistry = new Map(); // registryPath -> [{ schema, object, ref }]
  const bindings = registryBindings();
  const planWithheld = planWithheldClaims({ items, bindings, config, shared: ctx.shared ?? {} });
  const role = planeRole(config);
  const pagesRefused = role === null ? PAGES_PRIVATE : role === 'canon' ? PAGES_CANON : ctx.selected instanceof Set ? null : PAGES_NO_SELECTION;
  const policy = role === 'public' ? fieldPolicy(config.publish) : null;

  for (const { schema, object, ref } of items) {
    const registry = bindings[schema];
    if (!registry) {
      if (!report.skipped.includes(schema)) { report.skipped.push(schema); report.skippedWhy[schema] = known.has(schema) ? SKIPPED_BY_DESIGN : SKIPPED_UNKNOWN; }
      continue;
    }
    // A claim about a node (src/claims.mjs) is written nowhere without the node's consent date, publish.claims on and a publisher:
    // data/*.yaml are tracked and a markdown page under src/content/docs/kb/ is the public site. Same floor as publish.
    const claim = claimFloor(object, config, schema);
    if (!claim.ok) { report.withheld.push({ schema, title: object.title, reason: claim.reason }); continue; }
    const byPlan = isClaim(object) ? planWithheld.get(`${schema}|${slugFromRef(ref)}`) : undefined;
    if (byPlan) { report.withheld.push({ schema, title: object.title, reason: byPlan }); continue; }
    if (registry.endsWith('/')) {
      if (pagesRefused) { report.pages = pagesRefused; continue; }
      // publish.unreviewed: marked — a page here is the site's own to draw, so it may drop the mark: reviewed entries only.
      const reason = (config.render?.site === false ? 'this library has no site of its own' : null) ?? withholdReason(object) ?? (shownUnmarked(object, config, schema) ? null : 'not reviewed') ?? (ctx.event === 'close' ? closingWithholds(object) : null);
      if (reason) { report.withheld.push({ schema, title: object.title, reason }); continue; }
      if (!ctx.selected.has(ref)) { report.withheld.push({ schema, title: object.title, reason: 'not in the publish selection' }); continue; }
      try {
        const slug = fw.slugify(object.title || 'untitled');
        const shown = publicEntryFor(schema, object, policy); // the plane's public fields, as publish writes them
        report.docs.push(writeMarkdownDoc(join(dir, registry, `${slug}.md`), isClaim(object) ? claimView(carryClaim(object, shown), config.publish?.claim_publisher, schema) : shown).doc);
      } catch (e) { report.errors.push(`${schema}: ${e.message}`); }
      continue;
    }
    // publish.unreviewed: marked — a row in data/*.yaml carries no mark, is tracked, and generators read it: reviewed entries only.
    if (!shownUnmarked(object, config, schema)) { report.withheld.push({ schema, title: object.title, reason: 'not reviewed' }); continue; }
    // A type of a visibility-gated pack never reaches a registry row unless it clears its floor, and then only as its
    // declared public_fields: data/*.yaml are tracked and read by generators, so a canon-only field (contact_route,
    // intro_wanted) must not be written there (docs/CONNECTORS.md §3).
    let row = object;
    if (cutToPublicFields(schema, object) !== object) {
      const floor = visibilityFloor(object, schema);
      row = floor.ok ? carryClaim(object, cutToPublicFields(schema, object)) : null;
      if (!row) { report.withheld.push({ schema, title: object.title, reason: floor.ok ? 'undeclared' : 'visibility' }); continue; }
    }
    // A consented claim is the instance's record about a node: cut to its allow-list, never the whole object (contact, claimed_by,
    // notes, the consent date and superseded_by stay home). Same cut as the record, the static API and the pages.
    // In a public plane a row is a publish too (L2 item 8): data/*.yaml is a public repository's file, so a row is written
    // only for what the publish selection passes, cut to the plane's public fields. Asked last, as on the page branch, so a
    // more particular reason (not reviewed, visibility) is the one said. Elsewhere rows are as they were.
    if (role === 'public') {
      if (!(ctx.selected instanceof Set)) { report.rows = ROWS_NO_SELECTION; continue; }
      if (!ctx.selected.has(ref)) { report.withheld.push({ schema, title: object.title, reason: 'not in the publish selection' }); continue; }
      row = carryClaim(object, publicEntryFor(schema, row, policy));
    }
    if (isClaim(object)) row = claimView(row, config.publish?.claim_publisher, schema);
    if (!byRegistry.has(registry)) byRegistry.set(registry, []);
    byRegistry.get(registry).push({ schema, object: row, ref, registry });
  }
  // A row's refs never name an object that did not itself become a row (spec 6.3): data/*.yaml are tracked and read by generators.
  const written = scrubUnpublishedRefs([...byRegistry.values()].flat(), items);
  byRegistry.clear();
  for (const it of written) { if (!byRegistry.has(it.registry)) byRegistry.set(it.registry, []); byRegistry.get(it.registry).push(it.object); }

  for (const [registry, objects] of byRegistry) {
    try {
      const stem = registry.replace(/^data\//, '').replace(/\.yaml$/, '');
      report.bridged.push(...upsertRegistryMany(join(dir, registry), stem, objects));
    } catch (e) { report.errors.push(`${registry}: ${e.message}`); }
  }
  return { ok: report.errors.length === 0, report };
}

/**
 * True when the AT plan's withhold decision for a claim needs a shared lexicon: the canon holds a claim of a schema that lives in one.
 * Only then must the bridge be run through bridgeAsync; every other canon bridges synchronously, as before.
 */
export function bridgeNeedsSharedLexicons({ dir, config }) {
  const shared = sharedLexiconSchemas(config?.packs ?? []);
  if (!shared.size || !(config.atproto?.did && config.atproto?.pds && config.atproto?.nsid_authority)) return false;
  return fw.getAdapter(config.adapter).list(join(dir, config.target)).some(({ schema, object }) => shared.has(schema) && isClaim(object));
}

/** `bridge`, with the loaded packs' shared lexicons, which the AT plan's withhold decision needs, and in a public plane the
 *  publish selection its site pages are written from. */
export const BRIDGE_CANON_NOT_FOUND = 'this public plane cannot find its canon (planes.canon_dir), so no people file can be read and the bridge writes no page and no row. Set planes.canon_dir to the canon, or planes.regate: false to publish from the plane alone';

export async function bridgeAsync(ctx) {
  const shared = await loadSharedLexicons(ctx.config?.packs ?? []);
  if (planeRole(ctx.config) !== 'public') return bridge({ ...ctx, shared });
  // A plane that re-gates and cannot find its canon writes no page and no row: names would go unread (lead E).
  if (regatePublicPlane(ctx.dir, ctx.config).status === 'canon-not-found') return { ok: false, report: { refused: 'regate', reason: BRIDGE_CANON_NOT_FOUND } };
  const { candidates } = await selectPublic({ dir: ctx.dir, config: ctx.config, all: fw.getAdapter(ctx.config.adapter).list(join(ctx.dir, ctx.config.target)) });
  return bridge({ ...ctx, shared, selected: new Set(candidates.map((c) => c.ref)) });
}
