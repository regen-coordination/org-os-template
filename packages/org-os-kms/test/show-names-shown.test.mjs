// Lead A in the library (p7D, 'THE MATCHER AT e9588955'): names are read in every string of what goes out, never in three
// fields only. Export reads the entry as the plane will carry it; publish reads what it publishes; articles reads the
// article as written, its authors left out where the group set 'as-written'. A name in a private field, which never
// leaves, keeps nothing back.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { writeArticles } from "../src/articles/articles.mjs";
import { KEPT_NAMED } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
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

test("export: a name in any field the plane carries keeps the entry home; a name in a private field does not", () => {
  const root = makeCanon({ resource: {
    guide: ok,
    english: { ...ok, title: "In English", summary_en: "Walked with Marisol Quintero." },
    caveat: { ...ok, title: "With a caveat", caveat: "Shared by @mquintero, keep it in context." },
    serves: { ...ok, title: "Who it serves", serves: ["farmers", "Marisol Quintero"] },
    private: { ...ok, title: "Read by a steward", notes: "Checked with Marisol Quintero." },
  } });
  withPeople(root, MARISOL);
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["A field guide", "Read by a steward"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_NAMED), [{ kind: "resource", reason: KEPT_NAMED, count: 3 }]);
  assert.doesNotMatch(JSON.stringify(r), /Marisol|Quintero|mquintero/);
});

test("publish in a plane: a name in a published field beyond the title, summary and body keeps the entry back", async () => {
  const root = makeCanon({ resource: { guide: ok, english: { ...ok, title: "In English", summary_en: "Walked with Marisol Quintero." } } });
  withPeople(root, [{ title: "Somebody Else" }]);
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["A field guide", "In English"], "control: exported before the name was listed");
  withPeople(root, MARISOL);
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", canon_dir: root } }));
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(res.report.kept_back, { [KEPT_NAMED]: 1 });
});

test("articles: a name in an article's subject keeps it back; an author on the list goes, as the group set", async () => {
  const root = makeCanon({ resource: {} });
  withPeople(root, MARISOL);
  const dir = fs.mkdtempSync(path.join(path.dirname(root), "kms-articles-shown-"));
  fs.mkdirSync(path.join(dir, "posts"));
  const post = (title, more) => `---\ntitle: ${title}\ndescription: A short note.\nstatus: published\n${more}---\n\nThe article itself.\n`;
  fs.writeFileSync(path.join(dir, "posts", "soil.md"), post("Soil first", "theme: soil\n"));
  fs.writeFileSync(path.join(dir, "posts", "walk.md"), post("A walk", "theme: Marisol Quintero\n"));
  fs.writeFileSync(path.join(dir, "posts", "seed.md"), post("Seed keeping", "theme: seeds\nauthor: Marisol Quintero\n"));
  fs.writeFileSync(path.join(dir, "articles.yaml"), JSON.stringify({ name: "A group", base_url: "https://group.example", articles: "posts", page: "https://group.example/{slug}/", include: { status: "published" }, authors: "as-written", fields: { subject: "theme" } }));
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "regenerant-catalunya-commons", adapter: "repo-data", target: ".", planes: { role: "public", canon_dir: root } }));
  const r = await writeArticles({ dir, outDir: "dist", dry: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.report.written, 2);
  assert.deepEqual(r.report.kept_back, { [KEPT_NAMED]: 1 });
});
