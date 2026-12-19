// The one matcher in the library, names (LIBRARY.md section 4, p7D's ruling of 19 Dec 2026): an entry whose title, summary
// or body names somebody on the people list, a handle or a never-show word stays home. Read at EXPORT with the canon's
// portal.people (the people file never sits in a plane; an export with none named is refused), and at PUBLISH in a plane
// with its canon's file when it finds its canon; a plane with regate: false says names were read at export only. Each run
// counts what it kept back by reason; nothing it writes or says names the entry or the person.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { EXPORT_NO_PEOPLE, NAMES_AT_EXPORT_ONLY } from "../src/show.mjs";
import { KEPT_NAMED } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
const named = { ...ok, title: "A walk", summary: "With Marisol Quintero, on the coast." };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const withPeople = (root, people) => {
  fs.writeFileSync(path.join(root, "people.yaml"), yaml.dump({ people }));
  const p = path.join(root, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), portal: { people: "people.yaml" } }));
};
const MARISOL = [{ title: "Marisol Quintero", handle: "@mquintero" }];
const exported = (dir) => {
  const f = path.join(dir, "data", "kb", "resource.yaml");
  return fs.existsSync(f) ? Object.values(yaml.load(fs.readFileSync(f, "utf8")).entries ?? {}).map((e) => e.title).sort() : [];
};
const plane = (dir, planes) => {
  const p = path.join(dir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes }));
  return dir;
};

test("export: an entry that names somebody on the canon's people list stays home, counted by reason, never named", () => {
  const root = makeCanon({ resource: { guide: ok, walk: named } });
  withPeople(root, MARISOL);
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_NAMED), [{ kind: "resource", reason: KEPT_NAMED, count: 1 }]);
  assert.doesNotMatch(JSON.stringify(r), /Marisol|Quintero|A walk/);
});

test("export: a canon that names no people file is refused, and nothing is written", () => {
  const root = makeCanon({ resource: { guide: ok } });
  const p = path.join(root, "kms.yaml"); const { portal, ...rest } = yaml.load(fs.readFileSync(p, "utf8"));
  assert.ok(portal, "control: the helper's canon names one"); fs.writeFileSync(p, yaml.dump(rest));
  const outDir = makeCommons();
  assert.throws(() => exportCommons({ root, outDir, uuid }), (e) => e.message === EXPORT_NO_PEOPLE);
  assert.deepEqual(exported(outDir), []);
});

test("publish in a plane: a name added to the canon's list since the export keeps the entry back, counted, never named", async () => {
  const root = makeCanon({ resource: { guide: ok, walk: named } });
  withPeople(root, [{ title: "Somebody Else" }]);
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["A field guide", "A walk"], "control: exported before the name was listed");
  withPeople(root, MARISOL);
  plane(outDir, { role: "public", canon_dir: root });
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(res.report.kept_back, { [KEPT_NAMED]: 1 });
  assert.doesNotMatch(JSON.stringify(res.report), /Marisol|Quintero|A walk/);
});

test("publish in a plane with regate: false: the report says names were read at export only", async () => {
  const root = makeCanon({ resource: { guide: ok } });
  withPeople(root, MARISOL);
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  plane(outDir, { role: "public", regate: false });
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.equal(res.report.names, NAMES_AT_EXPORT_ONLY);
  // L3 point 7's gap, said (p7D): the plane's own two .well-known files are not read for names here.
  assert.match(res.report.names, /\.well-known\/knowledge\.json and \.well-known\/dao\.json are not read for names/);
});
