// packages/org-os-kms/src/show.mjs — the one matcher in the library (LIBRARY.md section 4, p7D's ruling of 19 Dec 2026).
// mayShow asks the show rule's one verdict (recordProblem) of an entry, last: in selectPublic (publish, the preview, the
// bridge's pages and rows and both .well-known files read its selection), as export's narrow after the canon's own gate
// and floor, and by articles over each article. Names are read with the canon's people file (portal.people): at export,
// and at publish in a plane that finds its canon; the file never sits in a plane. Nothing here writes, sends or says a
// name; a reason is the show rule's, which never says what it found.
import fs from 'node:fs';
import path from 'node:path';
import { recordProblem, thingOf } from '../../show-rule/src/record.mjs';
/** Why an entry is kept back for a name (the show rule's own word), for a caller that refuses rather than drops (the Hub's
 *  people-free portal). */
export { KEPT_NAMED } from '../../show-rule/src/record.mjs';
import { leaveOffOf } from '../../show-rule/src/leave-off.mjs';
import { PRIVATE_FIELDS } from '../../show-rule/src/floor.mjs';
import { fromElsewhere } from './origin.mjs';
import { nameFinder, namesOf, handlesOf } from '../../show-rule/src/private-fields.mjs';
import { loadConfig } from './framework.mjs';
import { readPeopleFile } from './people.mjs';
import { planeRole, findCanon } from './planes/role.mjs';

/** Export refuses a canon that names no people file: an empty file is a list of nobody. */
/** A plane that finds its canon, whose canon names no people file (lead C): export required one, so its absence now is a
 *  refusal, never a silent pass. Said without a final stop: the caller ends the sentence with what it did not do. */
/** A plane that re-gates but does not find its canon (lead D): it reads no people file, and every run says so; a run that
 *  applies is refused by the re-gate (canon-not-found) all the same. */
export { CANON_FROM_ENV } from './planes/role.mjs';
export const NAMES_CANON_NOT_FOUND = 'names were not read: this plane\'s canon was not found (planes.canon_dir), so no people file was read; a run that applies is refused until the canon is found';
export const PLANE_CANON_NO_PEOPLE = 'This plane\'s canon names no people file (kms.yaml portal.people), so no names could be read: what goes out is read for the names of the people in it first. An empty file is a list of nobody';
export const EXPORT_NO_PEOPLE = 'This canon names no people file (kms.yaml portal.people), so nothing was exported: what goes out is read for the names of the people in it first. An empty file is a list of nobody.';
/** A plane that does not re-gate never reads its canon's people file at publish. */
export const NAMES_AT_EXPORT_ONLY = 'names were read at export only: this plane does not re-gate (planes.regate is false), so it never reads its canon\'s people file, and its own .well-known/knowledge.json and .well-known/dao.json are not read for names';

/** The finder over a people file as the library read it ({ people, never }). */
/** Said where no leave-off list was read and none is needed. */
export const NO_LEAVE_OFF = 'no leave-off list was read: every entry here is the library\'s own';
/** The same, where some entries carry a web address no list was asked about (LIB4 lead H): how many. */
export const noLeaveOffWeb = (k) => `${NO_LEAVE_OFF}; ${k} ${k === 1 ? 'entry carries' : 'entries carry'} a web address that no list was asked about`;
const LIST_MAX = 1024 * 1024;
const unreadable = (what) => `the leave-off list can’t be read, or is not one, so nothing was ${what}`;
const planeListInside = (what) => `a public plane's leave-off list (kms.yaml publish.leave_off) must sit outside its folder, which is a public repository, so nothing was ${what}`;
/** Refused: the store holds entries from elsewhere and no list says who asked to be left off. */
export const leaveOffNeeded = (n, what) => `This library holds ${n} ${n === 1 ? 'entry' : 'entries'} from other groups and names no leave-off list (kms.yaml publish.leave_off, or ORG_OS_NETWORK_LEAVE_OFF), so nothing was ${what}: what came from elsewhere is read against who asked to be left off first. A list of nobody is {"dids": []}`;
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };

/** The leave-off list in force, judged: ORG_OS_NETWORK_LEAVE_OFF first (the Hub's own, outside every repository), else the
 *  file kms.yaml publish.leave_off names, relative to the library, which in a public plane must sit outside its folder (a
 *  canon is private and may hold it). Named and not read, it refuses. None named: where `objects` holds any entry from
 *  elsewhere (src/origin.mjs) it refuses; otherwise it says no list was read. `what` ends the sentences ('published',
 *  'exported'). Returns { leaveOff, line } or { problem }. */
/** The leave-off list in force, with `also` (a file: the keeper's own list the Hub keeps on its screen, handed by the
 *  Hub's portal build alone, LIB5 K1 as changed) joined to the library's own: off where either says off, asked where
 *  either asks. A list was read if either is there; the keeper's list named and unreadable refuses, as the library's. */
export function leaveOffFor(dir, config, objects, what, also) {
  const own = ownLeaveOffFor(dir, config, objects, what);
  if (typeof also !== 'string' || also === '') return own;
  let keeper = null;
  try { const st = fs.statSync(also); if (st.isFile() && st.size <= LIST_MAX) keeper = leaveOffOf(JSON.parse(fs.readFileSync(also, 'utf8'))); } catch { /* the sentence below */ }
  if (!keeper) return { problem: unreadable(what) };
  if (own.leaveOff) return { leaveOff: { answer: (t) => { const a = own.leaveOff.answer(t), b = keeper.answer(t); return a === 'off' || b === 'off' ? 'off' : a === 'ask' || b === 'ask' ? 'ask' : 'no'; } } };
  // the library's own list named and unreadable (or inside a plane): refused as before; none of its own: the keeper's is read
  if (own.problem && own.none === undefined) return own;
  return { leaveOff: keeper };
}
function ownLeaveOffFor(dir, config, objects, what) {
  const named = process.env.ORG_OS_NETWORK_LEAVE_OFF;
  let file;
  if (typeof named === 'string' && named !== '') file = path.resolve(named);
  else if (config?.publish?.leave_off !== undefined) {
    const rel = config.publish.leave_off;
    if (typeof rel !== 'string' || rel === '') return { problem: unreadable(what) };
    file = path.resolve(dir, rel);
    if (planeRole(config) === 'public') {
      const at = real(file) ?? path.join(real(path.dirname(file)) ?? path.dirname(file), path.basename(file));
      const home = real(dir) ?? path.resolve(dir);
      if (at === home || at.startsWith(home + path.sep)) return { problem: planeListInside(what) };
    }
  } else {
    const n = objects.filter((o) => fromElsewhere(o, config)).length;
    if (n) return { problem: leaveOffNeeded(n, what), none: n };
    // A web address alone is no sign of elsewhere (lead H), but no list was asked about it: say how many carry one.
    const web = objects.filter((o) => thingOf(o ?? {}).sites.length > 0).length;
    return { leaveOff: null, line: web ? noLeaveOffWeb(web) : NO_LEAVE_OFF, none: 0, web };
  }
  try {
    const st = fs.statSync(file);
    if (st.isFile() && st.size <= LIST_MAX) { const list = leaveOffOf(JSON.parse(fs.readFileSync(file, 'utf8'))); if (list) return { leaveOff: list }; }
  } catch { /* the one sentence below */ }
  return { problem: unreadable(what) };
}

/** What the steward's preview says on its index where no leave-off list was read: how many entries are from other groups. */
/** What the steward's preview index says of what the one matcher keeps back (L3 correction iii): how many, by reason;
 *  null where it keeps nothing. @param {Record<string, number>} by */
export function previewKeptNote(by) {
  const parts = Object.entries(by).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!parts.length) return null;
  const n = parts.reduce((t, [, c]) => t + c, 0);
  return `Kept back from publishing by the one matcher: ${n} ${n === 1 ? 'entry' : 'entries'} (${parts.map(([why, c]) => `${c} · ${why}`).join('; ')}). Each one's page says why.`;
}

export const previewLeaveOffNote = (n) => n === 0
  ? 'No leave-off list was read. Every entry here is the library\'s own.'
  : `No leave-off list was read. ${n} ${n === 1 ? 'entry here is' : 'entries here are'} from other groups: publishing or exporting ${n === 1 ? 'it' : 'them'} needs one named (kms.yaml publish.leave_off).`;

/** The private-field count (L3 point 6): by field, how many of these entries carry one of the floor's private fields
 *  (the show rule's PRIVATE_FIELDS), which every surface strips. Never which entry, never the value; {} where none do. */
export function privateFieldCount(objects) {
  const by = {};
  for (const o of objects) for (const k of PRIVATE_FIELDS) if (o && Object.hasOwn(o, k)) by[k] = (by[k] ?? 0) + 1;
  return Object.fromEntries(Object.entries(by).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
/** `portal`: a portal's own names.allow and names.deny, handed by the Hub for that portal's build only (HELD ENTRIES IN A
 *  PORTAL BUILD, RULED); publish, export, bridge and articles pass none. */
export const finderOf = (file, portal = {}) => nameFinder({ names: namesOf(file), handles: handlesOf(file), never: [...(file.never ?? []), ...(portal.deny ?? [])], allow: portal.allow ?? [] });

/** The show context of one library directory and its config, for selectPublic: a canon or a private library reads its own
 *  people file; a plane reads its canon's, where it finds its canon, and with regate: false reads none and says so.
 *  → { finder } | { finder: null, line? } | { problem } */
export function showContextFor(dir, config, objects = [], portal = {}) {
  const names = namesContextFor(dir, config, portal);
  const lo = leaveOffFor(dir, config, objects, 'published', portal.leaveOff);
  return { ...names, ...(lo.problem ? { leaveOffProblem: lo.problem } : { leaveOff: lo.leaveOff, ...(lo.line ? { leaveOffLine: lo.line } : {}) }), ...(lo.none !== undefined ? { leaveOffNone: lo.none } : {}) };
}
function namesContextFor(dir, config, portal = {}) {
  let home = dir, homeConfig = config;
  if (planeRole(config) === 'public') {
    if (config.planes?.regate === false) return { finder: null, line: NAMES_AT_EXPORT_ONLY };
    const canon = findCanon(dir, config);
    if (!canon) return { finder: null, line: NAMES_CANON_NOT_FOUND };
    home = canon; homeConfig = loadConfig(canon) ?? {};
    // Export required the canon's people file; a canon that names none now refuses (lead C).
    if (!readPeopleFile(home, homeConfig)) return { problem: PLANE_CANON_NO_PEOPLE };
  }
  const read = readPeopleFile(home, homeConfig);
  if (!read) return { finder: null };
  if (read.problem) return { problem: read.problem };
  // The never-show words alone, for what goes out as written where a group set that (an article's authors, LIB5 K4).
  return { finder: finderOf(read.file, portal), neverFinder: nameFinder({ names: [], handles: [], never: [...(read.file.never ?? []), ...(portal.deny ?? [])] }) };
}

/** For export: the canon's own people file, required. Throws EXPORT_NO_PEOPLE where none is named. */
export function exportShowContext(root, canonConfig, objects = []) {
  const read = readPeopleFile(root, canonConfig);
  if (!read) throw new Error(EXPORT_NO_PEOPLE);
  if (read.problem) throw new Error(`${read.problem}, so nothing was exported`);
  const lo = leaveOffFor(root, canonConfig, objects, 'exported');
  if (lo.problem) throw new Error(lo.problem);
  return { finder: finderOf(read.file), leaveOff: lo.leaveOff, ...(lo.line ? { leaveOffLine: lo.line } : {}) };
}

/** Why `object` stays home, or null. `shown` is what will go out of it (the caller's strip and field cut): names are read
 *  in every string of it (lead A). The finder is handed as given (lead B): a context with `finder: null` (no people file
 *  read, said by the caller) passes names and asks the rest; no context, or one that names no finder, throws. */
export function mayShow(object, ctx, shown) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError('mayShow needs the show context (showContextFor or exportShowContext), with its finder or finder: null');
  return recordProblem(object, { finder: ctx.finder, shown, leaveOff: ctx.leaveOff ?? null });
}
