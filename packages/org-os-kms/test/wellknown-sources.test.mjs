// .well-known/knowledge.json's source cards are built from what the surface selected, not from the whole store (L2 item 9,
// from LIB3's F2): a card the instance gate refuses, or a held one, is in no public file, this one included.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { OPS } from "../src/ops.mjs";
import { SOLO_PLANE } from "./planes/helpers.mjs";

const card = (title, more = {}) => ({ title, type: "source-system", url: `https://${title.toLowerCase().replace(/ /g, "-")}.example`, steward: "Tidepool Library", public_use: "reviewed-for-explanation", maturity: "reviewed", last_reviewed: "2026-01-10", ...more });

function plane() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-wellknown-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "source-system.yaml"), yaml.dump({ entries: { shown: card("Shown Source"), gated: card("Gated Source"), held: card("Held Source", { maturity: "held" }) } }));
  fs.writeFileSync(path.join(dir, "gate.mjs"), 'export function isPublishable(o){ return o.title === "Gated Source" ? { ok: false, reason: "not this one" } : { ok: true }; }');
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "tidepool-public", adapter: "repo-data", target: ".", planes: SOLO_PLANE,
    publish: { base_url: "https://library.tidepool.example/", gate: "gate.mjs", types_opt_in: ["source-system"], stewards: ["Tidepool Library"] } }));
  return dir;
}

test("a plane's knowledge.json lists only the source cards the surface selected", async () => {
  const dir = plane();
  const res = await OPS.publish.run({ dir, flags: {}, deps: { env: {}, createClient: () => { throw new Error("no client"); } } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  const km = JSON.parse(fs.readFileSync(path.join(dir, "public", ".well-known", "knowledge.json"), "utf8"));
  const titles = km.sources.map((s) => s.title).sort();
  assert.ok(titles.includes("Shown Source"), `control: the selected card is listed (${titles})`);
  assert.equal(titles.includes("Gated Source"), false, "the instance gate refused it");
  assert.equal(titles.includes("Held Source"), false, "a held card never passes");
});
