// The steward's preview shows what the one matcher keeps back and why (L3, correction iii): counts by reason on the
// index, the reason on the entry's own page. It is the steward's own view (never published): there an entry's title
// is drawn as it is; the public side never draws a kept entry at all.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { writePreview } from "../src/pages/write.mjs";
import { PREVIEW_FOLDER } from "../src/planes/preview-folder.mjs";
import { KEPT_NAMED, KEPT_AMOUNT } from "../../show-rule/src/record.mjs";

const day = "2026-01-10";
const note = (title, more = {}) => ({ title, maturity: "reviewed", last_reviewed: day, public_use: "ok-with-caveat", summary: "A short note.", ...more });

function library(entries) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-preview-kept-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries }));
  fs.writeFileSync(path.join(dir, "people.yaml"), yaml.dump({ people: [{ title: "Marisol Quintero" }] }));
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "t", adapter: "repo-data", target: ".", portal: { people: "people.yaml" }, render: { fonts: "system" } }));
  return dir;
}
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
async function preview(entries) {
  const dir = library(entries);
  const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF;
  try { assert.equal((await writePreview({ dir, now: "2026-12-19T00:00:00Z" })).ok, true); } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; }
  const out = path.join(dir, PREVIEW_FOLDER);
  const folder = path.join(out, "k", "resource");
  const pages = fs.readdirSync(folder).filter((f) => f !== "index.html").map((f) => text(fs.readFileSync(path.join(folder, f), "utf8")));
  return { index: text(fs.readFileSync(path.join(out, "index.html"), "utf8")), page: (title) => { const p = pages.filter((h) => h.includes(` ${title} `)); assert.equal(p.length, 1, title); return p[0]; } };
}

test("the index counts what the matcher keeps back, by reason; each kept entry's page says why", async () => {
  const p = await preview({ guide: note("A field guide"), walk: note("A walk", { summary: "With Marisol Quintero, on the coast." }), money: note("We raised 5,000 euros") });
  assert.match(p.index, /Kept back from publishing by the one matcher: 2 entries/);
  assert.ok(p.index.includes(`1 · ${KEPT_NAMED}`), p.index.slice(0, 600));
  assert.ok(p.index.includes(`1 · ${KEPT_AMOUNT}`));
  assert.match(p.page("A walk"), new RegExp(`Kept back from publishing\\. ${KEPT_NAMED.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.match(p.page("We raised 5,000 euros"), /Kept back from publishing\./);
  assert.doesNotMatch(p.page("A field guide"), /Kept back from publishing/);
});

test("nothing kept back: the index says nothing of it", async () => {
  const p = await preview({ guide: note("A field guide") });
  assert.doesNotMatch(p.index, /Kept back from publishing/);
});
