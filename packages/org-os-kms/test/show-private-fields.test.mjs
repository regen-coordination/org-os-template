// The one matcher in the library, the private-field count (L3 point 6; LIBRARY.md section 4's table: "a private field on
// the record: stripped, the rest published, and counted in the report"). A run's report says, by field, how many of the
// entries that go carried one of the floor's private fields (the show rule's PRIVATE_FIELDS); never which entry, and never
// the field's value. Where none did, the report says nothing of them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { privateFieldCount } from "../src/show.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const day = "2026-01-10";
const plain = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: day, public_use: "ok-with-caveat", source_lineage: lineage };
const noted = { ...plain, title: "A seed list", notes: "SECRET-NOTE-WORDS", tensions: "SECRET-TENSION" };
const reviewed = { ...plain, title: "A path note", notes: "SECRET-OTHER-NOTE", reviewed_by: "steward-a" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const setKms = (dir, patch) => { const p = path.join(dir, "kms.yaml"); const c = yaml.load(fs.readFileSync(p, "utf8")); fs.writeFileSync(p, yaml.dump(patch(c))); };
const plane = (entries) => { const dir = makeCommons(); fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true }); fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries })); setKms(dir, (c) => ({ ...c, planes: { role: "public", regate: false } })); return dir; };

test("the count: by field, how many entries carried it; nothing else", () => {
  assert.deepEqual(privateFieldCount([plain, noted, reviewed]), { notes: 2, reviewed_by: 1, tensions: 1 });
  assert.deepEqual(privateFieldCount([plain]), {});
  assert.deepEqual(privateFieldCount([{ ...plain, notes: "" }]), { notes: 1 }, "a field written empty is still one carried");
});

test("publish says it in its report, by field, never the entry or the value; none, nothing said", async () => {
  const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF;
  try {
    const r = await OPS.publish.run({ dir: plane({ a: plain, b: noted, c: reviewed }), flags: { dry: true }, deps: { env: {} } });
    assert.equal(r.ok, true, JSON.stringify(r.report));
    assert.deepEqual(r.report.private_fields, { notes: 2, reviewed_by: 1, tensions: 1 });
    assert.doesNotMatch(JSON.stringify(r.report), /SECRET|steward-a|A seed list|A path note/);
    const none = await OPS.publish.run({ dir: plane({ a: plain }), flags: { dry: true }, deps: { env: {} } });
    assert.equal("private_fields" in none.report, false);
  } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; }
});

test("export says it in its report, and the plane's copy carries none of them", () => {
  const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF;
  try {
    const root = makeCanon({ resource: { a: plain, b: noted, c: reviewed } });
    const outDir = makeCommons();
    const r = exportCommons({ root, outDir, uuid });
    assert.deepEqual(r.private_fields, { notes: 2, reviewed_by: 1, tensions: 1 });
    assert.doesNotMatch(JSON.stringify(r.private_fields), /SECRET|steward-a/);
    assert.doesNotMatch(fs.readFileSync(path.join(outDir, "data", "kb", "resource.yaml"), "utf8"), /SECRET|steward-a/);
  } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; }
});
