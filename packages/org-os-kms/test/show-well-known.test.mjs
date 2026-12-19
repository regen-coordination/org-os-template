// The one matcher in the library, the two .well-known files (L3 point 7; LIBRARY.md section 3, row 4): dao.json (copied
// as it is) and knowledge.json (the plane's own, carried through) pass the matcher as text before they are written; a hit
// refuses the run, before anything is written or put, and names the file, never what it found. Only knowledge.json's
// known keys are carried.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { OPS } from "../src/ops.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: "2026-01-10", public_use: "ok-with-caveat", source_lineage: lineage };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const MARISOL = [{ title: "Marisol Quintero", handle: "@mquintero" }];
function pair() {
  const root = makeCanon({ resource: { guide: ok } });
  fs.writeFileSync(path.join(root, "people.yaml"), yaml.dump({ people: MARISOL }));
  const k = path.join(root, "kms.yaml");
  fs.writeFileSync(k, yaml.dump({ ...yaml.load(fs.readFileSync(k, "utf8")), portal: { people: "people.yaml" } }));
  const outDir = makeCommons();
  exportCommons({ root, outDir, uuid });
  const p = path.join(outDir, "kms.yaml");
  const c = yaml.load(fs.readFileSync(p, "utf8"));
  fs.writeFileSync(p, yaml.dump({ ...c, planes: { role: "public", canon_dir: root }, publish: { ...(c.publish ?? {}), base_url: "https://commons.example" } }));
  fs.mkdirSync(path.join(outDir, ".well-known"), { recursive: true });
  return outDir;
}
const put = (dir, file, data) => fs.writeFileSync(path.join(dir, ".well-known", file), typeof data === "string" ? data : JSON.stringify(data, null, 2));
const publish = (dir, flags = {}) => OPS.publish.run({ dir, flags, deps: { env: {} } });
const written = (dir, file) => path.join(dir, "public", ".well-known", file);

test("dao.json that names somebody on the list refuses the run, names the file, never the name; nothing is written", async () => {
  const dir = pair();
  put(dir, "dao.json", { name: "A seed library", contact: "Marisol Quintero" });
  for (const flags of [{ dry: true }, {}]) {
    const r = await publish(dir, flags);
    assert.equal(r.ok, false, JSON.stringify(flags));
    assert.equal(r.report.refused, "well-known");
    assert.match(r.report.reason, /\.well-known\/dao\.json/);
    assert.doesNotMatch(JSON.stringify(r.report), /Marisol|Quintero|mquintero/);
  }
  assert.equal(fs.existsSync(path.join(dir, "public")), false, "nothing was written");
});

test("the plane's own knowledge.json that names somebody in a key it carries refuses the run the same way", async () => {
  const dir = pair();
  put(dir, "knowledge.json", { type: "KnowledgeManifest", domains: [], sources: [{ title: "Notes kept by Marisol Quintero", url: "https://notes.example" }] });
  const r = await publish(dir, { dry: true });
  assert.equal(r.ok, false);
  assert.equal(r.report.refused, "well-known");
  assert.match(r.report.reason, /\.well-known\/knowledge\.json/);
  assert.doesNotMatch(JSON.stringify(r.report), /Marisol|Quintero/);
});

test("only knowledge.json's known keys are carried: a key the surface does not know never reaches the public file", async () => {
  const dir = pair();
  put(dir, "knowledge.json", { type: "KnowledgeManifest", domains: [], sources: [], team: ["Marisol Quintero"], internal_notes: "kept at home" });
  const r = await publish(dir);
  assert.equal(r.ok, true, JSON.stringify(r.report));
  const km = JSON.parse(fs.readFileSync(written(dir, "knowledge.json"), "utf8"));
  assert.equal("team" in km, false); assert.equal("internal_notes" in km, false);
  assert.equal(km.type, "KnowledgeManifest");
});

test("control: two files with nothing listed in them are written as before", async () => {
  const dir = pair();
  put(dir, "dao.json", { name: "A seed library" });
  put(dir, "knowledge.json", { type: "KnowledgeManifest", domains: [], sources: [{ title: "A shared wiki", url: "https://wiki.example" }] });
  const r = await publish(dir);
  assert.equal(r.ok, true, JSON.stringify(r.report));
  assert.equal(JSON.parse(fs.readFileSync(written(dir, "dao.json"), "utf8")).name, "A seed library");
  assert.deepEqual(JSON.parse(fs.readFileSync(written(dir, "knowledge.json"), "utf8")).sources.map((s) => s.title), ["A shared wiki"]);
});

// LIB4 S1 (p7D, 'LIB4, RULED'): the two files are read as parsed values through the one walker, not as escaped text, so a
// name written with JSON escapes, or split by an escaped quote, is still found.
test("dao.json naming somebody with JSON escapes refuses the run as plainly as one written out", async () => {
  for (const text of ['{ "name": "A seed library", "contact": "Marisol Qu\\u0069ntero" }', '{ "name": "A seed library", "contact": "\\"Marisol Quintero\\"" }']) {
    const dir = pair();
    put(dir, "dao.json", text);
    const r = await publish(dir, { dry: true });
    assert.equal(r.ok, false, text);
    assert.equal(r.report.refused, "well-known", text);
    assert.doesNotMatch(JSON.stringify(r.report), /Marisol|Quintero/);
  }
});
