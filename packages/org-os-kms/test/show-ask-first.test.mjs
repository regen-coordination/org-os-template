// The one matcher in the library, the ask-first caveat (L3 point 3): an entry whose caveat asks to be asked first stays
// home, at export and at publish in every plane; a long caveat is published whole.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { KEPT_ASK_FIRST } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", caveat: "Read with care.", source_lineage: lineage };
const asks = { ...ok, title: "Seed lists", caveat: "Ask the keepers before sharing it." };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const titles = (dir) => Object.values(yaml.load(fs.readFileSync(path.join(dir, "data", "kb", "resource.yaml"), "utf8")).entries ?? {}).map((e) => e.title).sort();

test("export: an entry whose caveat asks first stays home, counted, its caveat never said", () => {
  const root = makeCanon({ resource: { guide: ok, seeds: asks } });
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  assert.deepEqual(titles(outDir), ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_ASK_FIRST), [{ kind: "resource", reason: KEPT_ASK_FIRST, count: 1 }]);
  assert.doesNotMatch(JSON.stringify(r), /keepers before|Seed lists/);
});

test("publish in a plane with regate: false: the ask-first entry is kept back all the same", async () => {
  const outDir = makeCommons();
  fs.mkdirSync(path.join(outDir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(outDir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: ok, seeds: asks } }));
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", regate: false } }));
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(res.report.kept_back, { [KEPT_ASK_FIRST]: 1 });
});
