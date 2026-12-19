// The one matcher in the library, the leave-off list (L3 point 4). The list in force: ORG_OS_NETWORK_LEAVE_OFF first, else
// the file kms.yaml publish.leave_off names (outside a plane's folder; a canon is private and may hold it). Read at export
// and at publish in every plane; 'off' and 'ask' both keep an entry back, counted apart; a list named and unreadable
// refuses. With no list named: where the store holds an entry from elsewhere (src/origin.mjs) the run is refused; where
// every entry is the library's own, the run says no list was read.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { selectPublic } from "../src/gate.mjs";
import { fromElsewhere } from "../src/origin.mjs";
import { NO_LEAVE_OFF, noLeaveOffWeb } from "../src/show.mjs";
import { KEPT_LEFT_OFF, KEPT_ASK_LEFT_OFF } from "../../show-rule/src/record.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const LISTED = "did:plc:leftoffgroup0000000000";
const lineage = "repos/ReFi-Barcelona/notes/x.md";
const own = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
const theirs = { ...own, title: "Their seed list", sourceUri: `at://${LISTED}/org.example.note/1` };
const near = { ...own, title: "A nearby page", url: "https://grove.example/notes/soil", sourceUri: "https://grove.example/notes/soil.json" };
const other = { ...own, title: "Another group's note", sourceUri: "https://elsewhere.example/n/1" };
const LIST = { dids: [LISTED], sites: ["https://grove.example/notes"] };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const titles = (dir) => { const f = path.join(dir, "data", "kb", "resource.yaml"); return fs.existsSync(f) ? Object.values(yaml.load(fs.readFileSync(f, "utf8")).entries ?? {}).map((e) => e.title).sort() : []; };
const setKms = (dir, patch) => { const p = path.join(dir, "kms.yaml"); const c = yaml.load(fs.readFileSync(p, "utf8")); fs.writeFileSync(p, yaml.dump(patch(c))); };
const withEnv = async (value, fn) => { const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; if (value === undefined) delete process.env.ORG_OS_NETWORK_LEAVE_OFF; else process.env.ORG_OS_NETWORK_LEAVE_OFF = value; try { return await fn(); } finally { if (was === undefined) delete process.env.ORG_OS_NETWORK_LEAVE_OFF; else process.env.ORG_OS_NETWORK_LEAVE_OFF = was; } };
const outside = (list) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "leave-off-")); const f = path.join(d, "leave-off.json"); fs.writeFileSync(f, typeof list === "string" ? list : JSON.stringify(list)); return f; };
const plane = (entries, kms = {}) => { const dir = makeCommons(); fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true }); fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries })); setKms(dir, (c) => ({ ...c, planes: { role: "public", regate: false }, ...kms, publish: { ...(c.publish ?? {}), ...(kms.publish ?? {}) } })); return dir; };
const publish = (dir) => OPS.publish.run({ dir, flags: { dry: true }, deps: { env: {} } });

test("from elsewhere, one test: a sourceUri that is not an at:// record of the library's own account", () => {
  const config = { atproto: { did: "did:plc:ourownlibrary00000000000" } };
  assert.equal(fromElsewhere(own, config), false);
  assert.equal(fromElsewhere({ sourceUri: "at://did:plc:ourownlibrary00000000000/org.example.note/1" }, config), false);
  assert.equal(fromElsewhere(theirs, config), true);
  assert.equal(fromElsewhere(other, config), true);
  assert.equal(fromElsewhere({ sourceUri: "" }, config), false);
});

test("export: a list in the canon keeps back the listed and the near, counted apart, nothing said", () => withEnv(undefined, () => {
  const root = makeCanon({ resource: { guide: own, seeds: theirs, nearby: near } });
  fs.writeFileSync(path.join(root, "leave-off.json"), JSON.stringify(LIST));
  setKms(root, (c) => ({ ...c, publish: { ...(c.publish ?? {}), leave_off: "leave-off.json" } }));
  const outDir = makeCommons();
  const r = exportCommons({ root, outDir, uuid });
  assert.deepEqual(titles(outDir), ["A field guide"]);
  assert.deepEqual(r.stays.filter((s) => s.reason === KEPT_LEFT_OFF || s.reason === KEPT_ASK_LEFT_OFF).map((s) => [s.reason, s.count]).sort(),
    [[KEPT_ASK_LEFT_OFF, 1], [KEPT_LEFT_OFF, 1]].sort());
  assert.doesNotMatch(JSON.stringify(r), /leftoffgroup|grove\.example|seed list|nearby page/i);
}));

test("export: no list named and an entry from elsewhere: refused, nothing written; all its own: it goes and says so", () => withEnv(undefined, () => {
  const root = makeCanon({ resource: { guide: own, other } });
  const outDir = makeCommons();
  assert.throws(() => exportCommons({ root, outDir, uuid }), /names no leave-off list/);
  assert.deepEqual(titles(outDir), []);
  const mine = makeCanon({ resource: { guide: own } });
  const r = exportCommons({ root: mine, outDir: makeCommons(), uuid });
  // LIB4 lead H: the canon's source card carries a url, which no list was asked about, and the line now counts it.
  assert.equal(r.leave_off, noLeaveOffWeb(1));
  assert.ok(r.leave_off.startsWith(NO_LEAVE_OFF));
}));

test("export: a list named and unreadable refuses", () => withEnv(undefined, () => {
  const root = makeCanon({ resource: { guide: own } });
  fs.writeFileSync(path.join(root, "leave-off.json"), "{ broken");
  setKms(root, (c) => ({ ...c, publish: { ...(c.publish ?? {}), leave_off: "leave-off.json" } }));
  assert.throws(() => exportCommons({ root, outDir: makeCommons(), uuid }), /leave-off list can.t be read, or is not one/);
}));

test("publish in a plane: the named list wins over kms.yaml, keeps back, counted apart", () => withEnv(outside(LIST), async () => {
  const dir = plane({ guide: own, seeds: theirs, nearby: near }, { publish: { leave_off: "../no-such-list.json" } });
  const res = await publish(dir);
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(res.report.kept_back, { [KEPT_LEFT_OFF]: 1, [KEPT_ASK_LEFT_OFF]: 1 });
}));

test("publish in a plane: a list inside the plane's own folder is refused (a plane is a public repository)", () => withEnv(undefined, async () => {
  const dir = plane({ guide: own });
  fs.writeFileSync(path.join(dir, "leave-off.json"), JSON.stringify(LIST));
  setKms(dir, (c) => ({ ...c, publish: { ...(c.publish ?? {}), leave_off: "leave-off.json" } }));
  const res = await publish(dir);
  assert.equal(res.ok, false);
  assert.equal(res.report.refused, "leave-off");
  assert.match(res.report.reason, /outside/);
}));

test("publish in a plane: no list and an entry from elsewhere is refused; all its own, it says no list was read", () => withEnv(undefined, async () => {
  const refused = await publish(plane({ guide: own, other }));
  assert.equal(refused.ok, false);
  assert.equal(refused.report.refused, "leave-off");
  assert.match(refused.report.reason, /names no leave-off list/);
  const mine = await publish(plane({ guide: own }));
  assert.equal(mine.ok, true, JSON.stringify(mine.report));
  assert.equal(mine.report.leave_off, NO_LEAVE_OFF);
}));

// Guards written with the fix (they pass on the stub too): the refusal is where things leave. A private library's selection
// (the steward's own preview reads it) draws without a list, and closing there says its publish step did not run.
test("a private library holding an entry from elsewhere and no list: its selection draws, closing says not run", () => withEnv(undefined, async () => {
  const dir = plane({ guide: own, other });
  setKms(dir, (c) => { const { planes: _p, ...rest } = c; return rest; });
  const config = yaml.load(fs.readFileSync(path.join(dir, "kms.yaml"), "utf8"));
  const all = [own, other].map((object, i) => ({ schema: "resource", ref: `x#${i}`, object }));
  const sel = await selectPublic({ dir, config, all });
  assert.equal(sel.kept.length, 0);
  const closing = await OPS["publish.plan"].run({ dir });
  assert.equal(closing.ok, true, JSON.stringify(closing));
  assert.ok(closing.notRun);
}));
