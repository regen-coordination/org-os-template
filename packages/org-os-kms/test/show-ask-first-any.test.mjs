// LIB4 (3) / lead G (p7D, 'LIB4, RULED'): an entry whose caveat asks first stays home at export whatever its public_use, since
// the caveat is exported and published on eight schemas.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { KEPT_ASK_FIRST } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: "2026-01-10", public_use: "reviewed-for-explanation", source_lineage: lineage };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("export: a caveat that asks first keeps the entry home, whatever its public_use", () => {
  const root = makeCanon({ "encyclopedia-entry": { guide: ok, garden: { ...ok, title: "A rain garden in the courtyard", caveat: "Ask the keepers before sharing the courtyard address." } } });
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  const titles = Object.values(yaml.load(fs.readFileSync(path.join(outDir, "data", "kb", "encyclopedia-entry.yaml"), "utf8")).entries).map((e) => e.title);
  assert.deepEqual(titles, ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_ASK_FIRST), [{ kind: "encyclopedia-entry", reason: KEPT_ASK_FIRST, count: 1 }]);
});
