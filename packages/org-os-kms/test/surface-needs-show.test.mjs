// LIB5 K8 (p7D, 'LIB5, RULED'): writeStaticSurface refuses a missing show context, as the wrapper (mayShow) does since lead
// B: no default null finder. A caller says what it read: the finder, or null where no people file is read.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeStaticSurface } from "../src/static/surface.mjs";

const config = { instance: "a-group", publish: { base_url: "https://group.example" } };
test("writeStaticSurface with no finder given refuses, nothing written", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-surface-show-"));
  await assert.rejects(writeStaticSurface({ dir, items: [], allItems: [], manifest: { version: 1, objects: {} }, config }), /show context/);
  assert.equal(fs.existsSync(path.join(dir, "public")), false);
});
test("finder: null said outright writes (a caller that reads no people file says so)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-surface-show-"));
  await writeStaticSurface({ dir, items: [], allItems: [], manifest: { version: 1, objects: {} }, config, finder: null });
  assert.equal(fs.existsSync(path.join(dir, "public")), true);
});
