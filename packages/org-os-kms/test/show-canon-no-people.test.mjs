// Lead C (p7D, 'THE MATCHER AT e9588955'): a plane that finds its canon, whose canon names no people file, refuses at
// publish in one sentence, never passes names silently. Export required the file; its absence later is a refusal.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { writeArticles } from "../src/articles/articles.mjs";
import { PLANE_CANON_NO_PEOPLE } from "../src/show.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: "repos/ReFi-Barcelona/notes/x.md" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const dropPeople = (root) => { const p = path.join(root, "kms.yaml"); const { portal, ...rest } = yaml.load(fs.readFileSync(p, "utf8")); assert.ok(portal, "control"); fs.writeFileSync(p, yaml.dump(rest)); };

function planeAfterExport() {
  const root = makeCanon({ resource: { guide: ok } });
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", canon_dir: root }, publish: { base_url: "https://commons.example" } }));
  dropPeople(root);
  return outDir;
}

for (const dry of [true, false]) {
  test(`publish in a plane whose canon names no people file is refused in one sentence${dry ? " (--dry)" : ""}`, async () => {
    const dir = planeAfterExport();
    const res = await OPS.publish.run({ dir, flags: { dry }, deps: { env: {} } });
    assert.equal(res.ok, false, JSON.stringify(res.report));
    assert.equal(res.report.refused, "people-file");
    assert.equal(res.report.reason, `${PLANE_CANON_NO_PEOPLE}. Nothing was published.`);
  });
}

test("articles in a plane whose canon names no people file is refused, nothing written", async () => {
  const dir = planeAfterExport();
  fs.mkdirSync(path.join(dir, "posts"));
  fs.writeFileSync(path.join(dir, "posts", "soil.md"), "---\ntitle: Soil first\ndescription: A short note.\nstatus: published\n---\n\nThe article.\n");
  fs.writeFileSync(path.join(dir, "articles.yaml"), JSON.stringify({ name: "A group", base_url: "https://group.example", articles: "posts", page: "https://group.example/{slug}/", include: { status: "published" } }));
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, false);
  assert.match(r.refused.join(" "), new RegExp(PLANE_CANON_NO_PEOPLE.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(fs.existsSync(path.join(dir, "dist")), false);
});
