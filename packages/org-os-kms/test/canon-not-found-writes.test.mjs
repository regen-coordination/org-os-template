// LIB4 (2) / lead E, the library's half (p7D, 'LIB4, RULED'): a public plane that re-gates and does not find its canon never
// writes with names unread. Every run that would write a file (publish's static surface, the bridge's pages and rows) is
// refused, not only --apply; a dry run plans and says names were not read. The Hub's copy names the canon's real path in
// ORG_OS_KMS_CANON (read only by findCanon, which still asks that the canon name this plane), and the report says so.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { loadKmsConfig } from "../src/config.mjs";
import { NAMES_CANON_NOT_FOUND, CANON_FROM_ENV } from "../src/show.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: "2026-01-10", public_use: "ok-with-caveat", source_lineage: "repos/ReFi-Barcelona/notes/x.md" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).sort() : []);

function lostPlane() {
  const root = makeCanon({ resource: { guide: ok } });
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  const nowhere = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kms-nowhere-")), "gone");
  const p = path.join(outDir, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { role: "public", canon_dir: nowhere }, publish: { base_url: "https://commons.example" } }));
  return { root, dir: outDir };
}
const withEnv = async (value, f) => { const was = process.env.ORG_OS_KMS_CANON; if (value === undefined) delete process.env.ORG_OS_KMS_CANON; else process.env.ORG_OS_KMS_CANON = value; try { return await f(); } finally { if (was === undefined) delete process.env.ORG_OS_KMS_CANON; else process.env.ORG_OS_KMS_CANON = was; } };

test("publish without --dry in a plane whose canon is not found is refused, and writes nothing", async () => withEnv(undefined, async () => {
  const { dir } = lostPlane();
  const before = files(dir);
  const res = await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.equal(res.ok, false, JSON.stringify(res.report));
  assert.equal(res.report.refused, "regate");
  assert.deepEqual(files(dir), before);
}));

test("the bridge in a plane whose canon is not found is refused, and writes no page and no row", async () => withEnv(undefined, async () => {
  const { dir } = lostPlane();
  const before = files(dir);
  const res = await OPS.bridge.run({ dir, config: loadKmsConfig(dir) });
  assert.equal(res.ok, false, JSON.stringify(res));
  assert.deepEqual(files(dir), before);
}));

test("a dry run there plans, and says names were not read", async () => withEnv(undefined, async () => {
  const { dir } = lostPlane();
  const res = await OPS.publish.run({ dir, flags: { dry: true }, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.equal(res.report.names, NAMES_CANON_NOT_FOUND);
}));

test("ORG_OS_KMS_CANON names the canon's real path: the plane finds it, and the report says where from", async () => {
  const { root, dir } = lostPlane();
  const res = await withEnv(root, () => OPS.publish.run({ dir, flags: { dry: true }, deps: { env: {} } }));
  assert.equal(res.report.regate?.status, "clean", JSON.stringify(res.report));
  assert.equal(res.report.regate?.canon, CANON_FROM_ENV);
  assert.equal(res.report.names, undefined);
});

test("ORG_OS_KMS_CANON naming a folder whose canon does not name this plane finds nothing", async () => {
  const { dir } = lostPlane();
  const other = makeCanon({ resource: {} });
  const p = path.join(other, "kms.yaml");
  fs.writeFileSync(p, yaml.dump({ ...yaml.load(fs.readFileSync(p, "utf8")), planes: { public: { instance: "another-plane" } } }));
  const res = await withEnv(other, () => OPS.publish.run({ dir, flags: { dry: true }, deps: { env: {} } }));
  assert.equal(res.report.regate?.status, "canon-not-found");
});
