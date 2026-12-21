// Export runs the canon's own publish.gate, and the one part of `publish.unreviewed: marked` the canon gate's editorial step
// does not cover (L2 item 10, from LIB3's F4). That step passes an entry on `publish: true` or `maturity: reviewed`; the
// unreviewed floor refuses two of those: `publish: true` on an entry nobody reviewed, and a `reviewed` entry an agent
// wrote that names no reviewer and day. Everything else that floor refuses, the canon gate already refuses.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons, exportFromCanon, EXPORT_GATE_NOT_LOADED } from "../../src/planes/export-commons.mjs";
import { makeCanon, makeCommons } from "./helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "Goes", summary: "ok", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const setPublish = (root, publish) => {
  const p = path.join(root, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), publish }));
};
const exported = (dir) => {
  const f = path.join(dir, "data", "kb", "resource.yaml");
  return fs.existsSync(f) ? Object.values(yaml.load(fs.readFileSync(f, "utf8")).entries ?? {}).map((e) => e.title).sort() : [];
};

test("the canon's publish.gate narrows what export sends", async () => {
  const root = makeCanon({ resource: { a: ok, gated: { ...ok, title: "Gated Out" } } });
  fs.writeFileSync(path.join(root, "gate.mjs"), 'export function isPublishable(o){ return o.title === "Gated Out" ? { ok: false, reason: "kept by the canon" } : { ok: true }; }');
  setPublish(root, { gate: "gate.mjs" });
  const outDir = makeCommons();
  const r = await exportFromCanon({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["Goes"]);
  assert.equal(r.counts.goes + r.counts.stays, r.counts.canon);
  assert.ok(r.stays.some((s) => s.kind === "resource" && /publish\.gate/.test(s.reason) && s.count === 1), JSON.stringify(r.stays));
});

test("a canon that names a publish.gate is refused by an export called without it loaded", () => {
  const root = makeCanon({ resource: { a: ok } });
  fs.writeFileSync(path.join(root, "gate.mjs"), "export function isPublishable(){ return { ok: true }; }");
  setPublish(root, { gate: "gate.mjs" });
  const outDir = makeCommons();
  assert.throws(() => exportCommons({ root, outDir, uuid }), (e) => e.message === EXPORT_GATE_NOT_LOADED);
  assert.deepEqual(exported(outDir), [], "nothing was written");
});

test("publish.unreviewed: marked: what the canon gate passes and the floor does not, stays home", async () => {
  const flagged = { ...ok, title: "Flagged Draft", maturity: "draft", publish: true };
  const agent = { ...ok, title: "Agent Wrote It", ai_assisted: true };
  const root = makeCanon({ resource: { a: ok, flagged, agent } });
  setPublish(root, { unreviewed: "marked" });
  const outDir = makeCommons();
  const r = await exportFromCanon({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["Goes"]);
  const notReviewed = r.stays.filter((s) => s.kind === "resource" && /^not reviewed/.test(s.reason)).reduce((t, s) => t + s.count, 0);
  assert.equal(notReviewed, 2, JSON.stringify(r.stays));
});

test("control: without publish.unreviewed the same canon sends both, as before", async () => {
  const root = makeCanon({ resource: { a: ok, flagged: { ...ok, title: "Flagged Draft", maturity: "draft", publish: true }, agent: { ...ok, title: "Agent Wrote It", ai_assisted: true } } });
  const outDir = makeCommons();
  await exportFromCanon({ root, outDir, uuid });
  assert.deepEqual(exported(outDir), ["Agent Wrote It", "Flagged Draft", "Goes"]);
});
