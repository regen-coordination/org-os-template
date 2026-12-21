// The steward's preview says what the leave-off list did (L3 point 4, p7D's condition (b)): where none was read, its index
// says so and how many entries are from other groups. A canon's or a private library's selection draws without a list;
// this is where it says that it did. Only on the index, never on a public page.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { writePreview } from "../src/pages/write.mjs";
import { PREVIEW_FOLDER } from "../src/planes/preview-folder.mjs";

const own = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat" };
const theirs = (n) => ({ ...own, title: `Their note ${n}`, sourceUri: `https://elsewhere.example/n/${n}` });
const library = (entries, kms = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-preview-lo-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries }));
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "t", adapter: "repo-data", target: ".", ...kms }));
  return dir;
};
const index = (dir) => fs.readFileSync(path.join(dir, PREVIEW_FOLDER, "index.html"), "utf8");
const withoutEnv = async (fn) => { const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF; try { return await fn(); } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; } };

test("no list read: the preview's index says so, and how many entries are from other groups", () => withoutEnv(async () => {
  const dir = library({ guide: own, a: theirs(1), b: theirs(2) });
  const r = await writePreview({ dir, now: "2026-12-19T00:00:00Z" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(index(dir), /No leave-off list was read\. 2 entries here are from other groups/);
  const one = library({ guide: own, a: theirs(1) });
  await writePreview({ dir: one, now: "2026-12-19T00:00:00Z" });
  assert.match(index(one), /No leave-off list was read\. 1 entry here is from other groups/);
}));

test("no list read and all its own: the index says that; a list read: it says nothing of it", () => withoutEnv(async () => {
  const mine = library({ guide: own });
  await writePreview({ dir: mine, now: "2026-12-19T00:00:00Z" });
  assert.match(index(mine), /No leave-off list was read\. Every entry here is the library(?:'|&#39;|&#x27;)s own\./);
  const list = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lo-")), "leave-off.json");
  fs.writeFileSync(list, JSON.stringify({ dids: [] }));
  const listed = library({ guide: own, a: theirs(1) }, { publish: { leave_off: list } });
  await writePreview({ dir: listed, now: "2026-12-19T00:00:00Z" });
  assert.doesNotMatch(index(listed), /leave-off list/i);
}));
