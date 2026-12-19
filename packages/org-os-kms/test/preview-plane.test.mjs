// The steward's preview holds the whole library, internal titles included, so it never sits where a plane publishes from
// (LIBRARY.md section 3, row 2): `render pages --preview` is refused in a public plane; `validate` (run in the canon) and
// `publish` (run in the plane) both fail while the plane holds a renders/preview folder; every preview page says it is a
// preview and asks not to be indexed. A private library and a canon keep their preview, on their own machine.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { OPS } from "../src/ops.mjs";
import { dispatch, exitCodeFor } from "../src/cli.mjs";
import { writePreview } from "../src/pages/write.mjs";
import { validateCommons } from "../src/planes/validate-commons.mjs";
import { makeCommons, readTree, SOLO_PLANE } from "./planes/helpers.mjs";

const PREVIEW_IN_PLANE = "This library is a public plane: it writes no preview, which holds what it does not publish. Write the preview in the canon or the private library it comes from.";
const PLANE_HOLDS_PREVIEW = "The public plane holds a renders/preview folder: a preview holds what the plane does not publish. Remove that folder from the plane; the preview is written in the canon.";
const NOINDEX = '<meta name="robots" content="noindex, nofollow">';
const BAND = "Preview — not published.";
const reviewed = { title: "Seed Library", summary: "ok", maturity: "reviewed", public_use: "ok-with-caveat", last_reviewed: "2026-01-05", reviewed_by: "a steward" };
const inside = { title: "Kept Inside", summary: "ok", maturity: "reviewed", public_use: "internal-only", last_reviewed: "2026-01-05", reviewed_by: "a steward" };

function library(planes) {
  const dir = makeCommons("tidepool-library");
  const cfg = yaml.load(fs.readFileSync(path.join(dir, "kms.yaml"), "utf8"));
  cfg.publish = { base_url: "https://library.tidepool.example/" };
  if (planes) cfg.planes = planes; else delete cfg.planes;
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump(cfg));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { seed: reviewed, kept: inside } }));
  return dir;
}
const pagesIn = (dir) => fs.readdirSync(path.join(dir, "renders", "preview"), { recursive: true }).filter((p) => p.endsWith(".html"));

test("render pages --preview in a public plane is refused, with the sentence, and writes nothing", async () => {
  const dir = library(SOLO_PLANE);
  const before = readTree(dir);
  const res = await writePreview({ dir });
  assert.equal(res.ok, false);
  assert.equal(res.report.refused, "public-plane");
  assert.equal(res.report.reason, PREVIEW_IN_PLANE);
  assert.deepEqual(readTree(dir), before);
  const cli = await dispatch(["render", "pages", "--preview", "--dir", dir]);
  assert.equal(exitCodeFor("render", cli), 1, "the command fails, it does not only say so");
  assert.equal(fs.existsSync(path.join(dir, "renders")), false);
});

for (const [label, planes] of [["a private library", null], ["a canon", { public: { instance: "tidepool-public" } }]]) {
  test(`${label} writes its preview, and every page says it is one and asks not to be indexed`, async () => {
    const dir = library(planes);
    const res = await writePreview({ dir });
    assert.equal(res.ok, true, JSON.stringify(res));
    const pages = pagesIn(dir);
    assert.ok(pages.length >= 3, `index, a kind page and the entries: ${pages}`);
    for (const p of pages) {
      const html = fs.readFileSync(path.join(dir, "renders", "preview", p), "utf8");
      assert.equal(html.split(NOINDEX).length - 1, 1, `${p} asks once not to be indexed`);
      assert.ok(html.indexOf(NOINDEX) < html.indexOf("</head>"), `${p}: in the head`);
      assert.ok(html.includes(BAND), `${p} says it is a preview`);
    }
  });
}

test("a public page does not ask not to be indexed", async () => {
  const { renderIndex } = await import("../src/pages/render-index.mjs");
  const html = renderIndex({ entries: [], kinds: [], instance: "tidepool" }, { preview: false, json: false });
  assert.equal(html.includes('name="robots"'), false);
});

function canonWithPlane() {
  const root = library({ public: { instance: "tidepool-public", dir: "plane" } });
  const plane = path.join(root, "plane");
  fs.mkdirSync(path.join(plane, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(plane, "kms.yaml"), yaml.dump({ instance: "tidepool-public", adapter: "repo-data", target: ".", planes: { role: "public", canon: "tidepool-library" } }));
  return { root, plane };
}

test("validate in the canon fails while its plane holds a renders/preview folder, and passes without it", () => {
  const { root, plane } = canonWithPlane();
  assert.equal(validateCommons({ root }).ok, true, "control: a plane with no preview");
  fs.mkdirSync(path.join(plane, "renders", "preview"), { recursive: true });
  fs.writeFileSync(path.join(plane, "renders", "preview", "index.html"), "<p>x</p>");
  const res = validateCommons({ root });
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes(PLANE_HOLDS_PREVIEW), JSON.stringify(res.errors));
});

for (const flags of [{}, { dry: true }, { apply: true }]) {
  test(`publish ${JSON.stringify(flags)} in a plane that holds a renders/preview folder is refused, before anything is written`, async () => {
    const dir = library(SOLO_PLANE);
    fs.mkdirSync(path.join(dir, "renders", "preview"), { recursive: true });
    fs.writeFileSync(path.join(dir, "renders", "preview", "index.html"), "<p>x</p>");
    const before = readTree(dir);
    const res = await OPS.publish.run({ dir, flags, deps: { env: {}, createClient: () => { throw new Error("no client"); } } });
    assert.equal(res.ok, false);
    assert.equal(res.report.refused, "preview-in-plane");
    assert.equal(res.report.reason, PLANE_HOLDS_PREVIEW);
    assert.deepEqual(readTree(dir), before);
  });
}

test("control: publish --dry in a plane with no renders/preview folder is not refused for it", async () => {
  const dir = library(SOLO_PLANE);
  const res = await OPS.publish.run({ dir, flags: { dry: true }, deps: { env: {}, createClient: () => { throw new Error("no client"); } } });
  assert.notEqual(res.report?.refused, "preview-in-plane", JSON.stringify(res.report));
});
