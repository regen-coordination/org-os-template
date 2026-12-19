// LIB4 (1) / lead F (p7D, 'LIB4, RULED'): an entry whose title or summary is not plain text stays home at export and is
// kept back at publish, counted by its own reason.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { KEPT_NOT_TEXT } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: "2026-01-10", public_use: "ok-with-caveat", caveat: "Read with care.", source_lineage: "repos/ReFi-Barcelona/notes/x.md" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("export: a title that is a list stays home, counted by its own reason", () => {
  const root = makeCanon({ resource: { guide: ok, listed: { ...ok, title: ["Ana Example", "and a 5,000 EUR grant"] } } });
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  const titles = Object.values(yaml.load(fs.readFileSync(path.join(outDir, "data", "kb", "resource.yaml"), "utf8")).entries).map((e) => e.title);
  assert.deepEqual(titles, ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_NOT_TEXT), [{ kind: "resource", reason: KEPT_NOT_TEXT, count: 1 }]);
});
