// Lead D (p7D, 'THE MATCHER AT e9588955'): a plane whose canon is not found, and that does re-gate, reads no people file;
// its dry run says so in its report, and why. A run that applies is refused by the re-gate, as before.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { NAMES_CANON_NOT_FOUND } from "../src/show.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: "repos/ReFi-Barcelona/notes/x.md" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("a dry run in a plane whose canon is not found says names were not read, and why", async () => {
  const root = makeCanon({ resource: { guide: ok } });
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  const nowhere = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kms-nowhere-")), "gone");
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", canon_dir: nowhere }, publish: { base_url: "https://commons.example" } }));
  const res = await OPS.publish.run({ dir: outDir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.report.names, NAMES_CANON_NOT_FOUND, JSON.stringify(res.report));
  assert.match(NAMES_CANON_NOT_FOUND, /names were not read/);
  assert.match(NAMES_CANON_NOT_FOUND, /canon/);
});
