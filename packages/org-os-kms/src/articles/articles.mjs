// packages/org-os-kms/src/articles/articles.mjs — a group's finished articles as the plain files a commons can read.
// Called by the group's own site build. An article goes out as its title, its summary, its subject and the address of its page;
// its text stays there. Nothing is guessed: what is reviewed, drafted with AI or signed is what the group's file says, and a
// licence said elsewhere in the repository is reported and never written. All or nothing, and only its own files are replaced.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import yaml from 'js-yaml';
import * as fw from '../framework.mjs';
import { siteAddressProblem } from '../static/site-address.mjs';
import { writeStaticSurface } from '../static/surface.mjs';
import { planeRole, findCanon } from '../planes/role.mjs';
import { showContextFor, mayShow, KEPT_NAMED } from '../show.mjs';

const BY = 'org-os-kms articles';
const LIST = 'api/written-by.json';
const MANIFEST = '.well-known/knowledge.json';
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** The front matter keys that name who wrote an article. */
const AUTHOR_KEYS = ['author', 'authors', 'contributor', 'contributors', 'harvester', 'steward'];

/** Names of fields that say when a text was written, changed or put out, and never when a person read it. */
const NOT_A_REVIEW = /^(?:(?:last|date)?(?:updated|modified|changed|edited|created|published|posted|written)(?:at|on|date|time)?|(?:pub|publish|publication|publishing|update|modification|creation|post)(?:date|day|time))$/;
const BARE = /^(?:date|day|time)$/;
/** A bare `date` says it too, unless it stands under a review's own heading (`review.date`). */
const saysWhenWritten = (path) => {
  const names = path.toLowerCase().split('.').map((n) => n.replace(/[^a-z]/g, ''));
  const last = names.pop();
  return NOT_A_REVIEW.test(last) || (BARE.test(last) && !names.some((n) => n.startsWith('review')));
};

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
// Every value as the group typed it: FAILSAFE knows maps, lists and text, so `1984`, `yes` and a date stay text.
const read = (s) => yaml.load(s, { schema: yaml.FAILSAFE_SCHEMA });
const at = (front, path) => path.split('.').reduce((v, k) => (isMap(v) && Object.hasOwn(v, k) ? v[k] : undefined), front);
const lstat = (p) => lstatSync(p, { throwIfNoEntry: false });

// ── the group's file ──────────────────────────────────────────────────────────

const KNOWN = {
  '': ['name', 'base_url', 'articles', 'page', 'include', 'leave_out', 'fields', 'authors', 'reviewed', 'ai'],
  fields: ['title', 'summary', 'subject'], reviewed: ['when', 'by', 'day'], ai: ['when'],
};
/** A condition: one or more front matter fields, each with the one value it has to have. */
const isWhen = (v) => isMap(v) && Object.keys(v).length > 0 && Object.values(v).every((x) => typeof x === 'string');
const meets = (front, when) => Object.entries(when).every(([k, v]) => at(front, k) === v);

/** An article's own address, with {slug} in its path and nowhere else. */
function pageProblem(page) {
  if (!text(page) || page.split('{slug}').length !== 2) return 'page has to be an https address with {slug} in it once';
  const probe = siteAddressProblem(page.replace('{slug}', 'slug'));
  if (probe || new URL(page.replace('{slug}', 'slug')).pathname === new URL(page.replace('{slug}', 'other')).pathname) return 'page has to be an https address of a public host, with {slug} in its path';
  return null;
}

/** The group's file, checked. → { config, problems } */
function configOf(dir, name) {
  let c;
  try { c = read(readFileSync(join(dir, name), 'utf8')); } catch { return { problems: [`${name} is missing, or cannot be read as YAML`] }; }
  if (!isMap(c)) return { problems: [`${name} is not a list of settings`] };
  const problems = [];
  for (const [where, keys] of Object.entries(KNOWN)) {
    const part = where === '' ? c : c[where];
    if (isMap(part)) for (const k of Object.keys(part)) if (!keys.includes(k)) problems.push(`${name} has "${where ? `${where}.` : ''}${k}", which this does not know`);
  }
  if (!text(c.name)) problems.push(`${name}: name is missing: what the group's articles are called`);
  const address = siteAddressProblem(c.base_url);
  if (address) problems.push(`${name}: base_url: ${address.replace('publish.base_url', 'it').replace(' in kms.yaml', '')}`);
  const page = pageProblem(c.page);
  if (page) problems.push(`${name}: ${page}`);
  const folder = text(c.articles) ? relative(resolve(dir), resolve(dir, c.articles)) : '';
  // A link anywhere on the way would read what is not the group's.
  const linked = folder.split(sep).some((_, i, parts) => lstat(join(dir, ...parts.slice(0, i + 1)))?.isSymbolicLink());
  if (!folder || folder.startsWith('..') || isAbsolute(c.articles) || linked || !lstat(join(dir, folder))?.isDirectory()) problems.push(`${name}: articles has to be a folder in here`);
  if (c.include !== 'all' && !isWhen(c.include)) problems.push(`${name}: include has to say what goes out: all, or a field and its value`);
  if (c.leave_out !== undefined && !isWhen(c.leave_out)) problems.push(`${name}: leave_out has to say what stays home: a field and its value`);
  if (c.fields !== undefined && !(isMap(c.fields) && Object.values(c.fields).every(text))) problems.push(`${name}: fields has to name front matter fields`);
  if (c.authors !== undefined && !['leave-out', 'as-written'].includes(c.authors)) problems.push(`${name}: authors is leave-out or as-written`);
  if (c.reviewed !== undefined) {
    if (!isMap(c.reviewed) || !isWhen(c.reviewed.when)) problems.push(`${name}: reviewed needs a when: the field and value that say an article was reviewed`);
    if (c.reviewed?.by !== 'a person') problems.push(`${name}: reviewed has to say "by: a person". A review nobody did is not one`);
    if (c.reviewed?.day !== undefined && !text(c.reviewed.day)) problems.push(`${name}: reviewed.day has to name a field`);
    else if (text(c.reviewed?.day) && saysWhenWritten(c.reviewed.day.trim())) problems.push(`${name}: reviewed.day is ${c.reviewed.day.trim()}, which is when the text was written, changed or put out, and not the day a person read it`);
  }
  if (c.ai !== undefined && c.ai !== 'all' && !(isMap(c.ai) && isWhen(c.ai.when))) problems.push(`${name}: ai is all, or a when with a field and its value`);
  return { config: { ...c, folder, fields: { title: 'title', summary: 'description', ...(isMap(c.fields) ? c.fields : {}) } }, problems };
}

// ── the articles ──────────────────────────────────────────────────────────────

/** The folder's articles in one order, and the links that are not followed. */
function find(dir, folder) {
  const files = [], links = [];
  (function walk(rel) {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (/^[._]/.test(e.name)) continue;
      const p = `${rel}/${e.name}`;
      if (e.isSymbolicLink()) links.push(p);
      else if (e.isDirectory()) walk(p);
      else if (e.isFile() && /\.mdx?$/.test(e.name)) files.push(p);
    }
  })(folder.split(sep).join('/'));
  return { files, links };
}

function frontOf(file) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(readFileSync(file, 'utf8'));
  const front = m ? read(m[1]) : {};
  if (!isMap(front ?? {})) throw new Error('not a list of settings');
  return front ?? {};
}

const namesOf = (v) => (Array.isArray(v) ? v.flatMap(namesOf) : isMap(v) ? namesOf(v.name) : text(v) ? [text(v)] : []);
const isPresent = (v) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);

/** One article as it goes out. → { object, reviewWithoutDay } | { problem } */
function noteOf(c, path, front) {
  const slug = path.slice(c.folder.length + 1).replace(/\.mdx?$/, '');
  const id = slug.replaceAll('/', '.');
  if (!ID.test(id)) return { problem: `${path}: its path can be no id: letters, digits, dots, dashes and underscores only` };
  const title = text(at(front, c.fields.title));
  if (!title) return { problem: `${path}: it has no title (${c.fields.title})` };
  const signed = AUTHOR_KEYS.filter((k) => isPresent(front[k]));
  if (signed.length && c.authors === undefined) return { problem: `${path}: it names an author. Say in the settings what to do with them: "authors: leave-out" or "authors: as-written"` };
  const authors = c.authors === 'as-written' ? signed.flatMap((k) => namesOf(front[k])) : [];
  if (authors.some((a) => a.includes('@'))) return { problem: `${path}: an author is written with an email, which is not published` };
  const url = c.page.replace('{slug}', slug);
  const said = c.reviewed !== undefined && meets(front, c.reviewed.when);
  const day = c.reviewed?.day ? fw.reviewDay(text(at(front, c.reviewed.day))) : null;
  const summary = text(at(front, c.fields.summary));
  const subject = c.fields.subject ? text(at(front, c.fields.subject)) : null;
  const licence = text(front.license) ?? text(front.licence);
  const ai = c.ai === 'all' || (c.ai !== undefined && meets(front, c.ai.when));
  // The framework's own rule, for a copy that names nobody: what an agent drafted is reviewed only with the day.
  const reviewed = said && (!ai || fw.namesItsReview({ last_reviewed: day }, { named: false }));
  return { reviewWithoutDay: said && !reviewed, object: {
    title, type: 'resource', resource_type: 'article', url, ...(summary ? { summary } : {}), ...(subject ? { domain: subject } : {}),
    ...(authors.length ? { authors } : {}), ...(licence ? { license: licence } : {}), provenance: { origin: url },
    public_use: reviewed ? 'reviewed-for-explanation' : 'source-linked-unreviewed', maturity: reviewed ? 'reviewed' : 'source-linked',
    ...(reviewed && day ? { last_reviewed: day } : {}), ...(ai ? { ai_assisted: true } : {}), id,
  } };
}

// ── licences: reported, never chosen ──────────────────────────────────────────

const LICENCES = [['CC BY-NC-SA 4.0', /by-nc-sa\/4\.0|CC[ -]BY-NC-SA[ -]4\.0/i], ['CC BY-NC 4.0', /by-nc\/4\.0|CC[ -]BY-NC[ -]4\.0/i], ['CC BY-SA 4.0', /by-sa\/4\.0|CC[ -]BY-SA[ -]4\.0/i], ['CC BY 4.0', /licenses\/by\/4\.0|CC[ -]BY[ -]4\.0/i],
  ['CC0', /\bCC0\b|publicdomain\/zero/i], ['MIT', /\bMIT\b/], ['Apache-2.0', /Apache(?: License)?,?[ -](?:Version )?2\.0/i], ['AGPL-3.0', /\bAGPL|Affero General Public/i], ['GPL-3.0', /\bGPL-?(?:v?3)|GNU General Public License/i]];
const named = (s) => LICENCES.filter(([, re]) => re.test(s)).map(([n]) => n)[0] ?? 'a licence this does not know';

/** What the repository says elsewhere, and where. `agree` is null where nothing is said. */
function licencesIn(dir) {
  const stated = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).filter((x) => x.isFile()).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const body = () => readFileSync(join(dir, e.name), 'utf8');
    if (/^(licen[cs]e|copying)([.-].*)?$/i.test(e.name)) stated.push({ where: e.name, says: named(body()) });
    else if (/^readme(\..*)?$/i.test(e.name)) {
      const part = /^#+[^\n]*licen[cs]e[^\n]*\n([\s\S]*?)(?=^#|(?![\s\S]))/im.exec(body());
      if (part && part[1].trim()) stated.push({ where: e.name, says: named(part[1]) });
    } else if (e.name === 'package.json') {
      let l; try { l = JSON.parse(body()).license; } catch { l = undefined; }
      if (text(l)) stated.push({ where: e.name, says: named(l) === 'a licence this does not know' ? l : named(l) });
    }
  }
  return { stated, agree: stated.length ? new Set(stated.map((s) => s.says)).size === 1 : null };
}

// ── the files ─────────────────────────────────────────────────────────────────

/** Why the output folder cannot be written into, or null; with the files an earlier run wrote. */
function outputOf(dir, outDir) {
  const rel = text(outDir) && !isAbsolute(outDir) ? relative(resolve(dir), resolve(dir, outDir)) : '';
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) return { problem: 'the output has to be a folder in here: --out <folder>' };
  const out = join(dir, rel);
  // A link anywhere on the way would take what is written somewhere else.
  for (let i = 1, parts = rel.split(sep); i <= parts.length; i++) if (lstat(join(dir, ...parts.slice(0, i)))?.isSymbolicLink()) return { problem: `${parts.slice(0, i).join('/')} is a link: nothing is written through one` };
  for (const p of ['api', '.well-known', 'api/resource', LIST, MANIFEST, 'api/index.json', 'api/resource.json', 'api/context.jsonld']) if (lstat(join(out, p))?.isSymbolicLink()) return { problem: `${p} in the output is a link: nothing is written through one` };
  if (!lstat(join(out, LIST))) {
    if (lstat(join(out, 'api'))) return { problem: 'the output has an api folder that this did not write, and it is not touched' };
    if (lstat(join(out, MANIFEST))) return { problem: 'the output has a .well-known/knowledge.json that this did not write, and it is not touched' };
    return { out, before: [] };
  }
  let list;
  try { list = JSON.parse(readFileSync(join(out, LIST), 'utf8')); } catch { list = null; }
  // Only names a run of this could have written: nothing outside, and nothing of the site's.
  const own = (p) => p === MANIFEST || /^api\/(?:index\.json|resource\.json|context\.jsonld|written-by\.json)$/.test(p) || (/^api\/resource\/[^/]+\.json$/.test(p) && ID.test(p.slice(13, -5)));
  if (list?.writtenBy !== BY || !Array.isArray(list.files) || !list.files.every((p) => typeof p === 'string' && own(p))) return { problem: `${LIST} in the output is not a list this wrote` };
  return { out, before: list.files };
}

/** Write a group's articles as the plain files a commons reads.
 *  → { ok, refused: [a sentence each], report: { written, reviewed, unreviewed, reviewWithoutDay, leftOut, licences } } */
// articles writes public files, so it runs only in a public plane (LIBRARY.md section 2): elsewhere it is refused, dry or not,
// before anything is read or written.
export const ARTICLES_NO_LIBRARY = "articles writes public files, which only a library's public plane does: this folder has no kms.yaml. Run it in the public plane (its kms.yaml says planes.role: public).";
/** Where the plane reads no people file (planes.regate is false, or its canon is not found): articles are written here,
 *  never exported from a canon, so nobody read them for names. The rest of the one matcher is still asked. */
export const ARTICLES_CANON_NOT_FOUND = 'this public plane cannot find its canon (planes.canon_dir), so no people file can be read and articles writes nothing. Set planes.canon_dir to the canon, or planes.regate: false to publish from the plane alone';
export const ARTICLES_NAMES_NOT_READ = 'names were not read: this plane reads no people file (planes.regate is false, or its canon is not found), and articles are written here, not exported from a canon';
export const ARTICLES_PRIVATE = 'This library is private: it publishes nothing itself, articles included. Run articles in its public plane (its kms.yaml says planes.role: public).';
function notAPlane(dir) {
  const file = join(dir, 'kms.yaml');
  if (!existsSync(file)) return ARTICLES_NO_LIBRARY;
  let cfg;
  try { cfg = yaml.load(readFileSync(file, 'utf8')); } catch { return 'kms.yaml cannot be read as YAML, so this folder is not known to be a public plane: articles writes nothing.'; }
  let role;
  try { role = planeRole(cfg); } catch (e) { return `${e.message}: articles writes nothing.`; }
  if (role === 'public') return null;
  return role === 'canon' ? `This instance is a canon: it publishes nothing itself, articles included. Run articles in its public plane (${cfg.planes.public.instance}).` : ARTICLES_PRIVATE;
}

export async function writeArticles({ dir = '.', outDir, config: name = 'articles.yaml', dry = false } = {}) {
  const refuse = (...refused) => ({ ok: false, refused, report: null });
  const outside = notAPlane(dir);
  if (outside) return refuse(outside);
  const { config: c, problems } = configOf(dir, name);
  const output = outputOf(dir, outDir);
  if (output.problem) problems.push(output.problem);
  if (problems.length) return refuse(...problems);

  const { files, links } = find(dir, c.folder);
  const leftOut = links.map((path) => ({ path, why: 'a link' }));
  const notes = [];
  for (const path of files) {
    let front;
    try { front = frontOf(join(dir, path)); } catch { problems.push(`${path}: its front matter cannot be read`); continue; }
    if (c.include !== 'all' && !meets(front, c.include)) { leftOut.push({ path, why: 'include' }); continue; }
    if (c.leave_out !== undefined && meets(front, c.leave_out)) { leftOut.push({ path, why: 'leave_out' }); continue; }
    if (text(front.draft) === 'true') { leftOut.push({ path, why: 'draft' }); continue; }
    const { object, problem, reviewWithoutDay } = noteOf(c, path, front);
    if (problem) problems.push(problem); else notes.push({ path, object, reviewWithoutDay });
  }
  // Two that differ only in capitals are one file on many machines.
  const byId = new Map();
  for (const n of notes) byId.set(n.object.id.toLowerCase(), [...(byId.get(n.object.id.toLowerCase()) ?? []), n.path]);
  for (const paths of byId.values()) if (paths.length > 1) problems.push(`${paths.join(' and ')}: they have the same id`);
  for (const { path, object } of notes) { const v = fw.validateObject('resource', object); if (!v.valid) problems.push(`${path}: it does not make a valid note`); }
  if (problems.length) return refuse(...problems);
  // The one matcher, for each article, as publish asks it for each entry (L3 point 8). It reads an article's title and
  // summary, never its authors: as written, they go where the group set that. What it keeps back is counted, never named.
  const show = showContextFor(dir, fw.loadConfig(dir) ?? {}, notes.map((n) => n.object));
  if (show.problem) return refuse(`${show.problem}. Nothing was written.`);
  if (show.leaveOffProblem) return refuse(show.leaveOffProblem);
  const keptBack = {};
  // Names are read in every string of the article as written (lead A), its authors left out: as written, they go where
  // the group set that.
  const shownOf = ({ authors, ...rest }) => rest;
  // An author as written still never carries a word the people file says never shows (LIB5 K4): that article is kept back.
  const neverIn = (o) => typeof show.neverFinder === 'function' && (Array.isArray(o.authors) ? o.authors : []).some((a) => typeof a === 'string' && show.neverFinder(a));
  for (let i = notes.length - 1; i >= 0; i--) { const why = mayShow(notes[i].object, show, shownOf(notes[i].object)) ?? (neverIn(notes[i].object) ? KEPT_NAMED : null); if (why) { keptBack[why] = (keptBack[why] ?? 0) + 1; notes.splice(i, 1); } }
  if (notes.length === 0) return refuse('there is no article to publish: an empty library would withdraw everything');

  notes.sort((a, b) => (a.object.id < b.object.id ? -1 : 1));
  leftOut.sort((a, b) => (a.path < b.path ? -1 : 1));
  const reviewed = notes.filter((n) => n.object.maturity === 'reviewed').length;
  const report = { written: notes.length, reviewed, unreviewed: notes.length - reviewed, reviewWithoutDay: notes.filter((n) => n.reviewWithoutDay).map((n) => n.path), leftOut, licences: licencesIn(dir),
    ...(Object.keys(keptBack).length ? { kept_back: Object.fromEntries(Object.entries(keptBack).sort(([a], [b]) => (a < b ? -1 : 1))) } : {}),
    ...(typeof show.finder === 'function' ? {} : { names: ARTICLES_NAMES_NOT_READ }), ...(show.leaveOffLine ? { leave_off: show.leaveOffLine } : {}) };
  if (dry) return { ok: true, refused: [], report };
  // A plane that names a canon it cannot find writes nothing, as publish and the bridge (lead E, LIB5 K5): names would go
  // unread. Only planes.regate: false writes with names unread, and says so (`names` above).
  const planeConfig = fw.loadConfig(dir) ?? {};
  if (planeConfig.planes?.regate !== false && !findCanon(dir, planeConfig)) return refuse(ARTICLES_CANON_NOT_FOUND);

  // The one writer of these files writes them in a folder of its own, which holds nothing of the repository; then they are moved.
  const stage = mkdtempSync(join(tmpdir(), 'kms-articles-out-'));
  try {
    const items = notes.map(({ object }) => ({ schema: 'resource', ref: `resource#${object.id}`, object }));
    const { files: made } = await writeStaticSurface({ dir: stage, outDir: 'public', items, allItems: [], manifest: { objects: {} }, config: { instance: c.name.trim(), publish: { base_url: c.base_url } }, keep: c.authors === 'as-written' ? ['authors'] : [], finder: show.finder ?? null });
    const list = [...made, LIST].sort();
    const { out, before } = output;
    for (const p of list) if (!before.includes(p) && existsSync(join(out, p))) return refuse(`${p} is in the output and this did not write it: it is not touched`);
    for (const p of [...before, ...list]) if (lstat(join(out, p))?.isSymbolicLink()) return refuse(`${p} in the output is a link: nothing is written through one`);
    const put = (p, body) => { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), body); };
    // The list first, with the old and the new: a run that stops half way is still known for its own.
    put(LIST, `${JSON.stringify({ writtenBy: BY, files: [...new Set([...before, ...list])].sort() }, null, 2)}\n`);
    for (const p of made) put(p, readFileSync(join(stage, 'public', p)));
    for (const p of before) if (!list.includes(p)) rmSync(join(out, p), { force: true });
    put(LIST, `${JSON.stringify({ writtenBy: BY, files: list }, null, 2)}\n`);
  } finally { rmSync(stage, { recursive: true, force: true }); }
  return { ok: true, refused: [], report };
}
