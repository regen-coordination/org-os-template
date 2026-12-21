// Export's report adds up to the canon's total (L2 item 6, from the flows on copies): every entry that goes is counted,
// and every one that stays is counted by kind with its reason; source cards and public-use boundaries as control data,
// never published. Before, the cards were in no list, so the numbers did not add up.
import test from "node:test";
import assert from "node:assert/strict";
import { exportCommons } from "../../src/planes/export-commons.mjs";
import { makeCanon, makeCommons } from "./helpers.mjs";

const lineage = "repos/ReFi-Barcelona/notes/x.md";
const ok = { title: "Goes", summary: "ok", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: lineage };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("every entry of the canon is counted once: what goes, and what stays by kind and reason", () => {
  const root = makeCanon({
    resource: { a: ok, b: { ...ok, title: "Also goes" }, raw: { ...ok, title: "Raw", maturity: "raw" }, "no-floor": { ...ok, title: "No floor", public_use: "OK with caveat" } },
    "data-stream": { s: { ...ok, title: "A stream" } },
    "public-use-boundary": { kept: { source_lineage: "repos/ReFi-Barcelona/notes/y.md", tier: "never-publish-without-consent" } },
  });
  const r = exportCommons({ root, outDir: makeCommons(), uuid });
  assert.ok(r.counts && Array.isArray(r.stays), "the report counts what goes and lists what stays");
  // 4 resources + 1 data stream + 1 source card (the helper's) + 1 boundary
  assert.equal(r.counts.canon, 7);
  assert.equal(r.counts.goes, 2);
  assert.equal(r.counts.stays, 5);
  assert.equal(r.counts.goes + r.counts.stays, r.counts.canon, "it adds up");
  const stays = Object.fromEntries(r.stays.map((s) => [`${s.kind} | ${s.reason}`, s.count]));
  assert.equal(stays["source-system | control data, never published"], 1);
  assert.equal(stays["public-use-boundary | control data, never published"], 1);
  assert.equal(stays["resource | maturity is raw"], 1);
  assert.equal(r.stays.reduce((t, s) => t + s.count, 0), r.counts.stays);
  assert.ok(r.stays.every((s) => typeof s.kind === "string" && typeof s.reason === "string" && s.count > 0));
  assert.ok(!JSON.stringify(r.stays).includes("Raw"), "by kind and reason only: no title");
});
