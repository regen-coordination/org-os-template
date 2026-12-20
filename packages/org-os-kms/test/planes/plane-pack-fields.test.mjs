// The plane and a pack's fields (L4; p7D's "THE PLANE AND A PACK'S FIELDS, RULED", 19 Dec 2026): one list, the pack's.
// The canon-to-plane projection and the plane's re-gate read a loaded gated pack's public_fields for that pack's types,
// through the same rule K2's 'what goes out' reads (packPublishRules): a need's subject, category, text, status and
// visibility go; a field of the pack's type that is not on its list (contact_route) stays home, with no re-gate error;
// no hand list in the plane. A pack not loaded, or not gated, gives nothing: its types' fields are held as before.
// Before, the plane's allowlist read the framework's list and the plane's own publish.public_fields only: a need went
// out saying nothing, and the re-gate refused it. Invented names only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../../src/planes/export-commons.mjs";
import { validateCommons } from "../../src/planes/validate-commons.mjs";
import { regatePublicPlane } from "../../src/planes/role.mjs";
import { unexpectedDrops, allowedKeysFor } from "../../src/planes/public-fields.mjs";
import { resetPackPublish } from "../../src/pack-publish.mjs";
import { loadKmsConfig } from "../../src/config.mjs";
import { planPublish } from "../../src/atproto/publish.mjs";
import { writeStaticSurface } from "../../src/static/surface.mjs";
import { OPS } from "../../src/ops.mjs";
import { KEPT_NAMED } from "../../src/show.mjs";
import { makeCanon, makeCommons, readTree } from "./helpers.mjs";

const PLANE = "regenerant-catalunya-commons";
const PACK = "org-os-needs-offers";
const ROUTE = "ask at the Thursday market stall";
const NEED = { title: "Shelves for the seed library", type: "need", subject: "shelves", category: "Tools and tech", text: "Two or three sturdy shelves for the jars.", status: "open", visibility: "public",
  public_use: "ok-with-caveat", maturity: "reviewed", last_reviewed: "2026-12-19", source_lineage: "repos/ReFi-Barcelona/notes/needs.md", contact_route: ROUTE, intro_wanted: true };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

/** A canon holding one need (the pack on), and its plane under repos/ (the pack on, need opted in). */
function pair(need = NEED, { people = [] } = {}) {
  resetPackPublish();
  const root = makeCanon({ need: { shelves: need } });
  const kp = path.join(root, "kms.yaml");
  fs.writeFileSync(kp, yaml.dump({ ...yaml.load(fs.readFileSync(kp, "utf8")), extensions: [PACK] }));
  fs.writeFileSync(path.join(root, "people.yaml"), yaml.dump({ people: people.map((title) => ({ title })) }));
  const plane = makeCommons(PLANE, path.join(root, "repos", PLANE), { extensions: [PACK], types_opt_in: ["need"] });
  const pp = path.join(plane, "kms.yaml");
  fs.writeFileSync(pp, yaml.dump({ ...yaml.load(fs.readFileSync(pp, "utf8")), planes: { role: "public", canon: "lf-work" } }));
  return { root, plane };
}
const planeNeed = (plane) => Object.values(yaml.load(fs.readFileSync(path.join(plane, "data", "kb", "need.yaml"), "utf8")).entries)[0];

test("a need goes to the plane with what the pack lists of it, and the re-gate passes it: no hand list", () => {
  const { root, plane } = pair();
  const r = exportCommons({ root, outDir: plane, uuid });
  assert.deepEqual(r.written, ["data/kb/need.yaml"]);
  const sent = planeNeed(plane);
  for (const k of ["subject", "category", "text", "status", "visibility"]) assert.equal(sent[k], NEED[k], `${k} goes`);
  assert.equal("contact_route" in sent, false, "contact_route stays home");
  assert.equal("intro_wanted" in sent, false, "intro_wanted stays home");
  const v = validateCommons({ root, outDir: plane });
  assert.deepEqual(v.errors ?? [], [], "the re-gate passes it, with no field to add by hand");
  assert.equal(v.ok, true);
});

test("the matcher reads what export sends of a need: a listed name in its text keeps it back", () => {
  const { root, plane } = pair({ ...NEED, text: "Marisol Quintero has the shelves." }, { people: ["Marisol Quintero"] });
  const r = exportCommons({ root, outDir: plane, uuid });
  assert.deepEqual(r.written, []);
  assert.ok(r.stays.some((s) => s.kind === "need" && s.reason === KEPT_NAMED), JSON.stringify(r.stays));
});

test("a need's contact_route is in none of four places: the plane's file, its records, its static surface, its pages", async () => {
  const { root, plane } = pair();
  exportCommons({ root, outDir: plane, uuid });
  // 1. the plane's file
  assert.ok(!fs.readFileSync(path.join(plane, "data", "kb", "need.yaml"), "utf8").includes(ROUTE), "the plane's file");
  // 2. its records, as publish would make them from the plane
  const object = { ...planeNeed(plane), type: "need" }; // as the store loader gives it (the file keeps no type)
  const items = [{ schema: "need", ref: "data/kb/need.yaml#shelves", object }];
  const p = planPublish({ items, manifest: { version: 1, objects: {} }, did: "did:plc:planeexample", authority: "plane.example.kb" });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.ok(p.create.length > 0, "a record is planned");
  assert.ok(!JSON.stringify(p.create).includes(ROUTE), "its records");
  // 3. its static surface
  const cfg = yaml.load(fs.readFileSync(path.join(plane, "kms.yaml"), "utf8"));
  fs.writeFileSync(path.join(plane, "kms.yaml"), yaml.dump({ ...cfg, publish: { ...cfg.publish, base_url: "https://plane.example" } }));
  const config = loadKmsConfig(plane);
  const surface = path.join(plane, "surface-out");
  await writeStaticSurface({ finder: null, dir: surface, items, manifest: { version: 1, objects: {} }, config });
  const written = readTree(surface);
  assert.ok(Object.keys(written).some((f) => f.endsWith(path.join("need", `${object.id ?? "shelves"}.json`)) || f.includes("need")), `the need was written (${Object.keys(written).join(", ")})`);
  for (const [f, text] of Object.entries(written)) assert.ok(!text.includes(ROUTE), `its static surface: ${f}`);
  // 4. its pages: the bridge in the plane, then every file the plane holds
  const res = await OPS.bridge.run({ dir: plane, config });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  for (const [f, text] of Object.entries(readTree(plane))) assert.ok(!text.includes(ROUTE), `the plane's ${f}`);
});

test("a pack not loaded, or not gated, gives nothing: its types' fields are held as before", () => {
  resetPackPublish();
  // No pack loaded: a need's own fields are not on the plane's list, and the re-gate's alarm names them, as before.
  assert.equal(allowedKeysFor("need").has("text"), false);
  assert.deepEqual(unexpectedDrops("need", NEED).sort(), ["category", "contact_route", "intro_wanted", "status", "subject", "text", "visibility"]);
  // A type of no gated pack: an unlisted field is still an alarm.
  assert.deepEqual(unexpectedDrops("resource", { title: "A guide", url: "https://guide.example", novel_field: "x" }), ["novel_field"]);
});

// A hand list must never widen a pack (p7D, "DISK 8 GB" line, the side question ruled): a plane's publish.public_fields or
// "*" naming a field of a gated pack's type that the pack keeps home is refused at validate and at publish (its re-gate),
// in one sentence naming the field and the pack. A hand list naming a field the pack's list already has is no widening.
const WIDENS = (key, field, type) => `This plane's publish.public_fields.${key} names ${field}, which the ${PACK} pack keeps home for a ${type}: a hand list cannot widen a pack's type (the pack's own public_fields decide what of it goes).`;
function withHandList(plane, list) {
  const pp = path.join(plane, "kms.yaml"); const c = yaml.load(fs.readFileSync(pp, "utf8"));
  fs.writeFileSync(pp, yaml.dump({ ...c, publish: { ...(c.publish ?? {}), public_fields: list } }));
}

for (const [label, list, key] of [["the pack's type named", { need: ["contact_route"] }, "need"], ['"*"', { "*": ["contact_route"] }, '"*"']]) {
  test(`a hand list that widens a pack's type (${label}) is refused at validate and at publish, naming the field and the pack`, () => {
    const { root, plane } = pair();
    exportCommons({ root, outDir: plane, uuid });
    withHandList(plane, list);
    const sentence = WIDENS(key, "contact_route", "need");
    const v = validateCommons({ root, outDir: plane });
    assert.equal(v.ok, false);
    assert.ok(v.errors.includes(sentence), JSON.stringify(v.errors));
    const r = regatePublicPlane(plane, loadKmsConfig(plane));
    assert.equal(r.status, "failed");
    assert.ok(r.errors.includes(sentence), JSON.stringify(r.errors));
    assert.ok(!fs.readFileSync(path.join(plane, "data", "kb", "need.yaml"), "utf8").includes(ROUTE), "and nothing of it went");
  });
}

test("a hand list naming a field the pack's list already has is no widening: validate passes", () => {
  const { root, plane } = pair();
  exportCommons({ root, outDir: plane, uuid });
  withHandList(plane, { need: ["text"] });
  const v = validateCommons({ root, outDir: plane });
  assert.deepEqual(v.errors ?? [], []);
  assert.equal(v.ok, true);
});
