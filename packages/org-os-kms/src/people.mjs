// packages/org-os-kms/src/people.mjs — the names in the instance's private people file (kms.yaml `portal.people`), for one
// use: a steward that is one of them never leaves (the floor's F8). Nothing here is written, sent or said; an error names
// the file's place in kms.yaml and never what the file holds.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

/** Where a loaded config carries what `peopleNames` gave. A symbol: no file or report written from a config holds it. */
export const PEOPLE = Symbol.for('org-os-kms.people');

/** Why nothing may be published from this config, or null: the people file it names could not be read. */
export const peopleProblem = (config) => config?.[PEOPLE]?.problem ?? null;

/** The people file kms.yaml names (portal.people), read: null where it names none; else { file } ({ people, never? }) or
 *  { problem }, a sentence that names the file's place in kms.yaml and never what it holds. Shared by the steward rule
 *  (peopleNames) and the one matcher (src/show.mjs). */
export function readPeopleFile(dir, config = {}) {
  const rel = config.portal?.people;
  if (typeof rel !== 'string' || !rel.trim()) return null;
  const none = (why) => ({ problem: `the people file kms.yaml names (portal.people) ${why}` });
  const from = relative(resolve(dir), resolve(dir, rel.trim()));
  if (isAbsolute(rel.trim()) || from === '..' || from.startsWith(`..${sep}`) || isAbsolute(from)) return none('is outside this library');
  const file = join(dir, rel.trim());
  if (!existsSync(file)) return none('is not on this machine');
  let doc;
  try { doc = yaml.load(readFileSync(file, 'utf8')); } catch { return none('cannot be read'); }
  if (!Array.isArray(doc?.people)) return none('holds no list of people');
  if (doc.never !== undefined && !(Array.isArray(doc.never) && doc.never.every((w) => typeof w === 'string'))) return none('holds a never list that is not a list of words');
  return { file: { people: doc.people.filter((p) => p && typeof p === 'object'), never: doc.never ?? [] } };
}

/** → null where kms.yaml names no people file; else { names, problem }: each person's title, full name, aliases and handle,
 *  and a sentence where the file could not be read. A file that is named and not read stops publishing (src/ops.mjs), as it
 *  stops a portal's build: nobody can tell then whether a steward is a person. */
export function peopleNames(dir, config = {}) {
  const read = readPeopleFile(dir, config);
  if (!read) return null;
  if (read.problem) return { names: [], problem: `${read.problem}, so no steward can be compared with the people in it` };
  const { people } = read.file;
  const names = people.flatMap((p) => [p?.title, p?.full_name, p?.handle, ...(Array.isArray(p?.aliases) ? p.aliases : [])])
    .filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim());
  return { names: [...new Set(names)], problem: null };
}
