// packages/org-os-kms/src/stewards.mjs — the lists the floor's F8 judges a steward by (line c, commit 3).
// A steward leaves only when it is the title of an organisation entry that itself goes out, or a name the library lists
// under publish.stewards in kms.yaml (a role, "Field steward"); never a name in a people list: the caller's, or the
// instance's own people file, which a loaded config carries (src/people.mjs). A person listed as a steward stays home.
import { PEOPLE } from './people.mjs';

/** `items` are the entries going out ({ schema, object }); `people` is a list of people's names; the config's own, unless the caller has one. */
export function stewardsFor(config = {}, items = [], people = config?.[PEOPLE]?.names ?? []) {
  const titles = items.filter((it) => it?.schema === 'organization' && typeof it.object?.title === 'string').map((it) => it.object.title);
  const listed = Array.isArray(config?.publish?.stewards) ? config.publish.stewards.filter((s) => typeof s === 'string') : [];
  return { named: [...titles, ...listed], people: Array.isArray(people) ? people : [] };
}
