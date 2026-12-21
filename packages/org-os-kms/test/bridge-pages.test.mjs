// A site page the bridge writes is a publish (LIBRARY.md section 3, row 1): only in a public plane, and only for what the
// publish selection (selectPublic) passes, cut to the plane's public fields. In a private library and in a canon the page
// branch writes nothing and says why; there its rows in data/*.yaml are written as before (in a plane they follow the selection too: bridge-rows.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { OPS } from "../src/ops.mjs";
import { SOLO_PLANE } from "./planes/helpers.mjs";

const PRIVATE_PAGES = "This library is private: it writes no site page. Its pages are written in its public plane, from what that plane publishes.";
const CANON_PAGES = "This instance is a canon: it writes no site page. Its pages are written in its public plane, from what that plane publishes.";
const ENTRY = { title: "Soil Commons", type: "encyclopedia-entry", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", summary: "What a soil commons is.", scratch_note: "kept at home" };
const LEFT = { title: "Left Out", type: "encyclopedia-entry", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", summary: "An instance gate refuses this one." };
const ROW = { title: "A Field Guide", type: "resource", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", url: "https://guide.example" };

function library(planes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-bridge-pages-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "encyclopedia-entry.yaml"), yaml.dump({ entries: { soil: ENTRY, left: LEFT } }));
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: ROW } }));
  fs.writeFileSync(path.join(dir, "gate.mjs"), 'export function isPublishable(o){ return o.title === "Left Out" ? { ok: false, reason: "not this one" } : { ok: true }; }');
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "tidepool-library", adapter: "repo-data", target: ".", publish: { gate: "gate.mjs" }, ...(planes ? { planes } : {}) }));
  return dir;
}
const pages = (dir) => { const d = path.join(dir, "src", "content", "docs", "kb"); return fs.existsSync(d) ? fs.readdirSync(d).sort() : []; };
const rows = (dir) => yaml.load(fs.readFileSync(path.join(dir, "data", "resources.yaml"), "utf8")).resources;

for (const [role, planes, sentence] of [["a private library", null, PRIVATE_PAGES], ["a canon", { public: { instance: "tidepool-public" } }, CANON_PAGES]]) {
  test(`${role}: the bridge writes no site page and says why; its rows are written as before`, async () => {
    const dir = library(planes);
    const res = await OPS.bridge.run({ dir, config: (await import("../src/config.mjs")).loadKmsConfig(dir) });
    assert.equal(res.ok, true, JSON.stringify(res.report));
    assert.deepEqual(pages(dir), []);
    assert.deepEqual(res.report.docs, []);
    assert.equal(res.report.pages, sentence);
    assert.deepEqual(rows(dir).map((r) => [r.title, r.url]), [["A Field Guide", "https://guide.example"]]);
  });
}

test("a public plane: a page only for what the publish selection passes, and only its public fields", async () => {
  const dir = library(SOLO_PLANE);
  const res = await OPS.bridge.run({ dir, config: (await import("../src/config.mjs")).loadKmsConfig(dir) });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(pages(dir), ["soil-commons.md"], "the entry the instance gate refuses has no page");
  const page = fs.readFileSync(path.join(dir, "src", "content", "docs", "kb", "soil-commons.md"), "utf8");
  assert.match(page, /summary: What a soil commons is\./);
  assert.doesNotMatch(page, /scratch_note|kept at home/, "a field outside the public fields stays home");
  assert.ok(res.report.withheld.some((w) => w.title === "Left Out"), "the refused one is named in the report");
  assert.deepEqual(rows(dir).map((r) => r.title), ["A Field Guide"]);
});

test("a public plane through the plain bridge function, with no selection handed in: no page, and it says why", async () => {
  const { bridge } = await import("../src/registry-bridge.mjs");
  const dir = library(SOLO_PLANE);
  const res = bridge({ dir, config: (await import("../src/config.mjs")).loadKmsConfig(dir) });
  assert.deepEqual(pages(dir), []);
  assert.match(res.report.pages, /publish selection/);
  // L2 item 8: in a plane a row is a publish too, so with no selection none is written either
  assert.equal(fs.existsSync(path.join(dir, "data", "resources.yaml")), false);
  assert.match(res.report.rows, /publish selection/);
});
