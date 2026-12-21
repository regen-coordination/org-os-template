// packages/org-os-kms/src/static/surface.mjs — the non-AT-Proto publication target. Projected, allowlisted, absolute URLs, merged manifest.
import { namesIn } from '../../../show-rule/src/record.mjs';
import { shownUnmarked } from '../unreviewed.mjs';
import { mkdirSync, writeFileSync, copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import yaml from 'js-yaml';
import * as fw from '../framework.mjs';
import { publicRecordOf, claimFloor } from '../claims.mjs';
import { withheldReason } from '../floor-report.mjs';
import { stewardsFor } from '../stewards.mjs';
import { removePublicPages } from '../pages/owned.mjs';
import { loadDrawing } from '../drawing.mjs';
import { readReads } from '../reads.mjs';
import { siteAddressProblem } from './site-address.mjs';

// Never add extensions.yaml here: it is GENERATED below from the instance's packs, never copied from a hand-authored root file.
const WELL_KNOWN_ALLOW = ['dao.json'];
// Geo pointers anyone may read. Everything else under `geo:` (author_space — a personal space —, space_kind, property/type ids, vocabularies) is apply-only config.
const GEO_PUBLIC = new Set(['network', 'space', 'parent_space']);
const publicGeo = (g) => { if (!g || typeof g !== 'object') return undefined; const out = Object.fromEntries(Object.entries(g).filter(([k]) => GEO_PUBLIC.has(k))); return Object.keys(out).length ? out : undefined; };

// knowledge.json's known keys (L3 point 7): what the surface writes, and the manifest's own words. Any other key in the
// plane's own file stays home.
export const KNOWLEDGE_KEYS = Object.freeze(['@context', 'type', 'name', 'description', 'domains', 'sources', 'did', 'geo', 'exchange']);

/** The .well-known/knowledge.json this surface writes for these items: the plane's own file (its known keys only), its
 *  did and public geo, the domains it publishes, and the source cards the surface selected. One composer, read by the
 *  write and by the check below. */
export function knowledgeManifestOf({ dir, items, config }) {
  const rootKm = join(dir, '.well-known', 'knowledge.json');
  const own = existsSync(rootKm) ? JSON.parse(readFileSync(rootKm, 'utf8')) : { '@context': 'https://www.daostar.org/schemas', type: 'KnowledgeManifest', domains: [], sources: [] };
  const km = Object.fromEntries(Object.entries(own && typeof own === 'object' && !Array.isArray(own) ? own : {}).filter(([k]) => KNOWLEDGE_KEYS.includes(k)));
  const schemas = [...new Set(items.map((i) => i.schema))].sort();
  const stewards = stewardsFor(config, items);
  const authority = config.atproto?.nsid_authority;
  // Who this instance reads (peer DIDs / source base_urls) is disclosed only on an explicit `publish.disclose_subscriptions: true`.
  const subscribed = config.publish?.disclose_subscriptions !== true ? [] : (config.connectors || []).flatMap((c) => c.name === 'atproto' ? (c.config?.peers || []) : c.config?.base_url ? [c.config.base_url] : []);
  // The cards come from what the surface selected (items), never the whole store (L2 item 9): a card the instance gate
  // refused, or a held one, is in no public file. A claim-marked card would put its steward, a person, here: same floor.
  const cards = items.filter((i) => fw.publishableTypes(config).includes('source-system') && i.schema === 'source-system' && fw.PUBLISHABLE_PUBLIC_USE.includes(i.object.public_use) && claimFloor(i.object, config, i.schema).ok && shownUnmarked(i.object, config, i.schema))
    .map((i) => publicRecordOf(i.object, { schema: i.schema, publisher: config.publish?.claim_publisher, stewards }))
    // F8 and F9 here too: a source whose steward names a person, or nobody who goes out, is not listed.
    .filter((p) => !withheldReason(p, 'source-system', config.publish?.require_caveat === true))
    .map(({ view }) => ({ title: view.title, url: view.url, steward: view.steward }));
  // What the instance's own file lists stays; a steward in it is judged as any other.
  const listed = (km.sources || []).map((s) => { if (!s || typeof s !== 'object' || s.steward === undefined || fw.stewardAllowed(s.steward, stewards)) return s; const { steward: _home, ...rest } = s; return rest; });
  const sources = [...listed];
  for (const c of cards) if (!sources.some((s) => s.title === c.title)) sources.push(c);
  return { ...km, did: config.atproto?.did ?? km.did, geo: publicGeo(config.geo ?? km.geo), exchange: { published_domains: authority ? schemas.map((s) => fw.nsidFor(s, authority)) : [], subscribed_domains: subscribed }, sources };
}

/** The two .well-known files through the one matcher (L3 point 7), read as values through the show rule's walker (LIB4 S1):
 *  knowledge.json as it would be written and dao.json as it is copied, parsed, so an escaped name is still found; a dao.json
 *  that does not parse is read as its text. A hit is a sentence naming the file, never what it found; null where neither holds one, or
 *  where no people file is read here (the run's report says so). */
export function wellKnownProblem({ dir, items, config, finder }) {
  if (typeof finder !== 'function') return null;
  const values = [['.well-known/knowledge.json', knowledgeManifestOf({ dir, items, config })]];
  const dao = join(dir, '.well-known', 'dao.json');
  if (existsSync(dao)) { const text = readFileSync(dao, 'utf8'); let v; try { v = JSON.parse(text); } catch { v = text; } values.push(['.well-known/dao.json', v]); }
  for (const [file, value] of values) if (namesIn(value, finder)) return `${file} would carry a name on this library's people list, or a word it must never show, so nothing was published: take it out of the library's own ${file}, or out of the entry it lists`;
  return null;
}

// `keep`: fields no schema declares that the caller lets into these plain files. Only the articles path passes it (authors, where the
// group's own file says as-written: LD-2026-062); the private fields stay home whatever it holds.
// Async: with publish.pages: true it loads the pages (and through them the map package) first, before anything is
// written, so a missing map package fails the surface plainly and leaves the output folder as it was (R-38).
export async function writeStaticSurface({ dir, outDir = 'public', items, allItems = items, manifest, config, keep = [], finder }) {
  // No default finder (LIB5 K8, as the wrapper since lead B): a caller says what it read, its finder or null outright.
  if (finder === undefined) throw new TypeError('writeStaticSurface needs the show context: its finder, or null where no people file is read. Nothing was written.');
  const problem = siteAddressProblem(config.publish?.base_url);
  if (problem) throw new Error(problem);
  const baseUrl = config.publish.base_url.replace(/\/$/, '');
  if (typeof outDir !== 'string' || !outDir || isAbsolute(outDir)) throw new Error('outDir must be a relative path inside dir');
  const rel = relative(resolve(dir), resolve(dir, outDir));
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error('outDir must be a relative path inside dir');
  // The two .well-known files pass the matcher as text before anything is written (L3 point 7); publish asked first.
  const wellKnown = wellKnownProblem({ dir, items, config, finder });
  if (wellKnown) throw Object.assign(new Error(wellKnown), { code: 'WELL_KNOWN' });
  const pages = config.publish?.pages === true ? await loadDrawing('pages', 'publish.pages') : null;
  const CONTEXT = `${baseUrl}/api/context.jsonld`;
  const out = join(dir, outDir); const files = [];
  // This function owns the api/ subtree: drop stale entries (unpublished / opted-out / deleted objects) before rewriting.
  rmSync(join(out, 'api'), { recursive: true, force: true });
  const write = (rel, data) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, JSON.stringify(data, null, 2) + '\n'); files.push(rel); };

  write('api/context.jsonld', fw.toJsonLdContext(undefined, { packs: (config.packs || []).map((p) => p.name) }));
  const bySchema = new Map();
  const stewards = stewardsFor(config, items); // F8: a steward goes out only as an organisation that goes out or a listed role
  for (const { schema, object } of items) {
    const m = manifest.objects[object.id];
    const entry = { ...publicRecordOf(object, { schema, publisher: config.publish?.claim_publisher, keep, stewards }).view, '@context': CONTEXT, ...(m ? { atUri: m.atUri, cid: m.cid } : {}) }; // @context last: an object's own can never override the absolute URL
    if (!bySchema.has(schema)) bySchema.set(schema, []);
    bySchema.get(schema).push(entry);
  }
  const schemas = [...bySchema.keys()].sort();
  for (const s of schemas) {
    const entries = bySchema.get(s);
    write(`api/${s}.json`, { '@context': CONTEXT, type: s, count: entries.length, items: entries });
    for (const e of entries) write(`api/${s}/${e.id}.json`, e);
  }
  write('api/index.json', {
    name: `${config.instance || 'org-os-kms'} knowledge API`,
    description: 'Static, read-only JSON-LD over the published knowledge objects of this instance. Entries carry atUri when published to AT Proto.',
    endpoints: schemas.flatMap((s) => [{ path: `${baseUrl}/api/${s}.json`, description: `All ${s} entries.` }, { path: `${baseUrl}/api/${s}/{id}.json`, description: `One ${s} by id.` }]),
    access: { readOnly: true, authentication: 'none' },
  });

  write('.well-known/knowledge.json', knowledgeManifestOf({ dir, items, config }));

  // Extension packs: publish this instance's Layer-B set (type names + maps_to_core only — no instance data) so a peer can
  // run federateCheck({ extensionsPath }) against it. Keyed on THIS instance's packs, never on the process-wide registry,
  // and written only when there are packs so a pack-less surface is unchanged.
  if (config.packs?.length) {
    mkdirSync(join(out, '.well-known'), { recursive: true });
    writeFileSync(join(out, '.well-known', 'extensions.yaml'), yaml.dump({ entities: fw.extensionEntities({ packs: config.packs.map((p) => p.name) }) }));
    files.push('.well-known/extensions.yaml');
  } else rmSync(join(out, '.well-known', 'extensions.yaml'), { force: true });

  for (const f of WELL_KNOWN_ALLOW) {
    const src = join(dir, '.well-known', f);
    if (existsSync(src)) { mkdirSync(join(out, '.well-known'), { recursive: true }); copyFileSync(src, join(out, '.well-known', f)); files.push(`.well-known/${f}`); }
  }
  // Pages are opt-in. Either way, drop what an earlier pages run wrote (only if its marker is there); write them again when asked.
  if (pages) {
    let reads = {};
    let reads_warning;
    try { reads = readReads(dir); } catch (e) { reads = {}; reads_warning = `data/kms-reads.json not read: ${e.message}`; } // pages still written, without "read N d ago"
    files.push(...pages.writePublicPages({ out, items, allItems, manifest, config, reads }));
    return reads_warning ? { files, reads_warning } : { files };
  } else removePublicPages(out);
  return { files };
}
