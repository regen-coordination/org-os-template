// packages/org-os-kms/src/show.mjs — the one matcher in the library (LIBRARY.md section 4, p7D's ruling of 19 Dec 2026).
// mayShow asks the show rule's one verdict (recordProblem) of an entry, last: in selectPublic (publish, the preview, the
// bridge's pages and rows and both .well-known files read its selection), as export's narrow after the canon's own gate
// and floor, and by articles over each article. Names are read with the canon's people file (portal.people): at export,
// and at publish in a plane that finds its canon; the file never sits in a plane. Nothing here writes, sends or says a
// name; a reason is the show rule's, which never says what it found.
import { recordProblem } from '../../show-rule/src/record.mjs';
import { nameFinder, namesOf, handlesOf } from '../../show-rule/src/private-fields.mjs';
import { loadConfig } from './framework.mjs';
import { readPeopleFile } from './people.mjs';
import { planeRole, findCanon } from './planes/role.mjs';

/** Export refuses a canon that names no people file: an empty file is a list of nobody. */
export const EXPORT_NO_PEOPLE = 'This canon names no people file (kms.yaml portal.people), so nothing was exported: what goes out is read for the names of the people in it first. An empty file is a list of nobody.';
/** A plane that does not re-gate never reads its canon's people file at publish. */
export const NAMES_AT_EXPORT_ONLY = 'names were read at export only: this plane does not re-gate (planes.regate is false), so it never reads its canon\'s people file';

/** The finder over a people file as the library read it ({ people, never }). */
export const NO_LEAVE_OFF = 'stub';
export const finderOf = (file) => nameFinder({ names: namesOf(file), handles: handlesOf(file), never: file.never ?? [] });

/** The show context of one library directory and its config, for selectPublic: a canon or a private library reads its own
 *  people file; a plane reads its canon's, where it finds its canon, and with regate: false reads none and says so.
 *  → { finder } | { finder: null, line? } | { problem } */
export function showContextFor(dir, config) {
  let home = dir, homeConfig = config;
  if (planeRole(config) === 'public') {
    if (config.planes?.regate === false) return { finder: null, line: NAMES_AT_EXPORT_ONLY };
    const canon = findCanon(dir, config);
    if (!canon) return { finder: null };
    home = canon; homeConfig = loadConfig(canon) ?? {};
  }
  const read = readPeopleFile(home, homeConfig);
  if (!read) return { finder: null };
  if (read.problem) return { problem: read.problem };
  return { finder: finderOf(read.file) };
}

/** For export: the canon's own people file, required. Throws EXPORT_NO_PEOPLE where none is named. */
export function exportShowContext(root, canonConfig) {
  const read = readPeopleFile(root, canonConfig);
  if (!read) throw new Error(EXPORT_NO_PEOPLE);
  if (read.problem) throw new Error(`${read.problem}, so nothing was exported`);
  return { finder: finderOf(read.file) };
}

/** Why `object` stays home, or null. Without a finder here (no people file read) names are not asked, and the caller
 *  says why; every other point is asked all the same. */
export function mayShow(object, ctx) {
  return recordProblem(object, { finder: ctx?.finder ?? null });
}
