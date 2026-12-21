// The one matcher in the library, amounts (L3 point 2): an amount in a title keeps the entry back, at export and at publish
// in every plane, a plane that does not re-gate included (it reads no people file, and amounts need none).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { KEPT_AMOUNT } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
const grant = { ...ok, title: "A 50,000 EUR grant for the commons" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const titles = (dir) => Object.values(yaml.load(fs.readFileSync(path.join(dir, "data", "kb", "resource.yaml"), "utf8")).entries ?? {}).map((e) => e.title).sort();

test("export: an amount in a title stays home, counted by reason, never said", () => {
  const root = makeCanon({ resource: { guide: ok, grant } });
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  assert.deepEqual(titles(outDir), ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_AMOUNT), [{ kind: "resource", reason: KEPT_AMOUNT, count: 1 }]);
  assert.doesNotMatch(JSON.stringify(r), /50,000|grant for/);
});

test("publish in a plane with regate: false: an amount in a title is kept back all the same", async () => {
  const outDir = makeCommons();
  fs.mkdirSync(path.join(outDir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(outDir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: ok, grant } }));
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", regate: false } }));
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(res.report.kept_back, { [KEPT_AMOUNT]: 1 });
  assert.doesNotMatch(JSON.stringify(res.report), /50,000|grant for/);
});
