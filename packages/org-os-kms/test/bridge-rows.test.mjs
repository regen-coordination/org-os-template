// In a public plane the bridge's rows (data/*.yaml, a public repository's files) follow the same publish selection and the
// plane's public fields as its pages (L2 item 8, from LIB3's F1). In a private library and a canon rows stay as they are.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { OPS } from "../src/ops.mjs";
import { bridge, ROWS_NO_SELECTION } from "../src/registry-bridge.mjs";
import { loadKmsConfig } from "../src/config.mjs";
import { SOLO_PLANE } from "./planes/helpers.mjs";

const GOES = { title: "A Field Guide", type: "resource", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", url: "https://guide.example", notes: "kept at home" };
const INSIDE = { title: "Kept Inside", type: "resource", public_use: "internal-only", maturity: "reviewed", last_reviewed: "2026-01-10", url: "https://inside.example" };
const GATED = { title: "Gated Out", type: "resource", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", url: "https://gated.example" };

function library(planes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-bridge-rows-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: GOES, inside: INSIDE, gated: GATED } }));
  fs.writeFileSync(path.join(dir, "gate.mjs"), 'export function isPublishable(o){ return o.title === "Gated Out" ? { ok: false, reason: "not this one" } : { ok: true }; }');
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "tidepool-library", adapter: "repo-data", target: ".", publish: { gate: "gate.mjs" }, ...(planes ? { planes } : {}) }));
  return dir;
}
const rowsFile = (dir) => path.join(dir, "data", "resources.yaml");
const rows = (dir) => (fs.existsSync(rowsFile(dir)) ? yaml.load(fs.readFileSync(rowsFile(dir), "utf8")).resources : []);

test("a public plane: a row only for what publish selects, cut to the plane's public fields", async () => {
  const dir = library(SOLO_PLANE);
  const res = await OPS.bridge.run({ dir, config: loadKmsConfig(dir) });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(rows(dir).map((r) => r.title), ["A Field Guide"]);
  assert.equal("notes" in rows(dir)[0], false, "a field the plane does not name public stays home");
  const why = Object.fromEntries(res.report.withheld.map((w) => [w.title, w.reason]));
  assert.ok(why["Kept Inside"], "the internal one is withheld, with its reason");
  assert.equal(why["Gated Out"], "not in the publish selection");
});

test("a public plane, bridge() handed no selection: no row is written, and it says so", () => {
  const dir = library(SOLO_PLANE);
  const res = bridge({ dir, config: loadKmsConfig(dir) });
  assert.deepEqual(rows(dir), []);
  assert.equal(res.report.rows, ROWS_NO_SELECTION);
});

for (const [label, planes] of [["a private library", null], ["a canon", { public: { instance: "tidepool-public" } }]]) {
  test(`${label}: rows as they are (control)`, async () => {
    const dir = library(planes);
    const res = await OPS.bridge.run({ dir, config: loadKmsConfig(dir) });
    assert.equal(res.ok, true, JSON.stringify(res.report));
    assert.deepEqual(rows(dir).map((r) => r.title).sort(), ["A Field Guide", "Gated Out", "Kept Inside"]);
    assert.equal(rows(dir).find((r) => r.title === "A Field Guide").notes, "kept at home");
    assert.equal(res.report.rows, undefined);
  });
}
