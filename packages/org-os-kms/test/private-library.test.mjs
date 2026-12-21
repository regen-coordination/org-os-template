// A library with no plane role is a private library: it publishes nothing itself, in any mode, before anything is
// listed, minted or written (LIBRARY.md section 2). Closing runs no publish plan there either, and says why. And the one
// door left, a public plane that sets planes.regate: false, says in every run's report that it did not re-gate.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { OPS } from "../src/ops.mjs";
import { makeCommons, readTree } from "./planes/helpers.mjs";

const SENTENCE = "This library is private: it publishes nothing itself. To publish, name a public plane in kms.yaml, run `export` here, then `publish` in the plane.";
const REGATE_OFF = "published without re-gating against a canon: planes.regate is false";
const ATPROTO = { did: "did:plc:me", handle: "kc.test", pds: "https://pds.test", nsid_authority: "xyz.example.kb" };
const reviewed = { title: "Verbete", summary: "ok", maturity: "reviewed", public_use: "ok-with-caveat", last_reviewed: "2026-01-05", reviewed_by: "a steward" };

function library(planes) {
  const dir = makeCommons("tidepool-library");
  const cfg = yaml.load(fs.readFileSync(path.join(dir, "kms.yaml"), "utf8"));
  cfg.atproto = ATPROTO;
  cfg.publish = { base_url: "https://library.tidepool.example/" };
  if (planes) cfg.planes = planes;
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump(cfg));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { v: reviewed } }));
  return dir;
}
const clientLog = [];
const deps = { env: { ATPROTO_APP_PASSWORD: "pw" }, createClient: () => { clientLog.push("client"); return {
  async login() { return { did: "did:plc:me" }; },
  async putRecord(op) { return { uri: `at://did:plc:me/${op.collection}/${op.rkey}`, cid: "c" }; },
  async deleteRecord() {},
}; } };

for (const flags of [{}, { dry: true }, { apply: true }]) {
  test(`a private library refuses publish ${JSON.stringify(flags)}, with the sequence, before anything is listed, minted or written`, async () => {
    const dir = library(null);
    const before = readTree(dir);
    clientLog.length = 0;
    const res = await OPS.publish.run({ dir, flags, deps });
    assert.equal(res.ok, false);
    assert.equal(res.report.refused, "private-library");
    assert.equal(res.report.reason, SENTENCE);
    assert.deepEqual(readTree(dir), before, "nothing written");
    assert.deepEqual(clientLog, [], "no client made");
  });
}

test("no setting turns the refusal off: publish.apply and publish.unreviewed in kms.yaml change nothing", async () => {
  const dir = library(null);
  const file = path.join(dir, "kms.yaml");
  const cfg = yaml.load(fs.readFileSync(file, "utf8"));
  cfg.publish = { ...cfg.publish, apply: true, unreviewed: "marked" };
  fs.writeFileSync(file, yaml.dump(cfg));
  const res = await OPS.publish.run({ dir, flags: { apply: true }, deps });
  assert.equal(res.report.refused, "private-library");
});

test("closing a private library runs no publish plan: a step not run, with the sentence, not a failure", async () => {
  const dir = library(null);
  const res = await OPS["publish.plan"].run({ dir, deps });
  assert.equal(res.ok, true);
  assert.equal(res.notRun, SENTENCE);
});

test("closing a private library still reads its control data: malformed cards are a failure it names, as before", async () => {
  const dir = library(null);
  fs.writeFileSync(path.join(dir, "data", "kb", "source-system.yaml"), yaml.dump({ entries: { c: { title: "C", origin_prefixes: ["nonsense"], public_use: "ok-with-caveat" } } }));
  const res = await OPS["publish.plan"].run({ dir, deps });
  assert.equal(res.ok, false);
  assert.equal(res.report.plan.refused, "canon-control-data");
  assert.ok(res.report.plan.errors.length > 0);
});

for (const flags of [{}, { dry: true }, { apply: true }]) {
  test(`a public plane with planes.regate: false says so in its report ${JSON.stringify(flags)}`, async () => {
    const dir = library({ role: "public", canon: "tidepool-canon", regate: false });
    const res = await OPS.publish.run({ dir, flags, deps });
    assert.equal(res.ok, true, JSON.stringify(res.report));
    assert.equal(res.report.regate.status, "disabled");
    assert.equal(res.report.regate.line, REGATE_OFF);
  });
}

test("a plane that re-gates carries no such line", async () => {
  const dir = library({ role: "public", canon: "tidepool-canon" });
  const res = await OPS.publish.run({ dir, flags: { dry: true }, deps });
  assert.equal(res.report.regate?.line, undefined);
});
