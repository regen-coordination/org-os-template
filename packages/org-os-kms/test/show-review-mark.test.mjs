// The review mark in the library (L3 point 5): an entry that carries a review (a maturity written, ai_assisted, or one of
// the six note kinds) and has no real one is drawn Unreviewed on the library's pages, setting or not; the surfaces that
// draw no mark (standard.site documents, Certified updates, knowledge.json's sources, the bridge's site pages) take only
// an entry with a real review (one an agent drafted and a person reviewed is one). Cards and organizations are as they were.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { shownUnmarked } from "../src/unreviewed.mjs";
import { writePreview } from "../src/pages/write.mjs";
import { PREVIEW_FOLDER } from "../src/planes/preview-folder.mjs";

const day = "2026-01-10";
const reviewed = { title: "A field guide", maturity: "reviewed", last_reviewed: day, public_use: "ok-with-caveat" };
const draft = { title: "A rough note", maturity: "draft", public_use: "ok-with-caveat" };
const archived = { ...reviewed, title: "An old guide", maturity: "archived" };
const noMaturity = { title: "A bare note", public_use: "ok-with-caveat" };
const both = { ...reviewed, title: "A helped guide", ai_assisted: true, reviewed_by: "steward-a" }; // outside a public plane an agent's note names who reviewed it
const card = { title: "A card", public_use: "ok-with-caveat" };
const config = {}; // no publish.unreviewed setting

test("a surface that draws no mark takes only a real review, setting or not; a card is as it was", () => {
  assert.equal(shownUnmarked(reviewed, config, "resource"), true);
  assert.equal(shownUnmarked(draft, config, "resource"), false);
  assert.equal(shownUnmarked(archived, config, "resource"), false);
  assert.equal(shownUnmarked(noMaturity, config, "resource"), false, "a note kind with no maturity written");
  assert.equal(shownUnmarked(both, config, "resource"), true, "reviewed by a person and drafted with AI: a real review, as under the setting");
  assert.equal(shownUnmarked(card, config, "source-system"), true);
});

test("the library's pages draw Unreviewed wherever no real review is, setting or not", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-review-mark-"));
  fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: reviewed, rough: draft, old: archived, bare: noMaturity } }));
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "t", adapter: "repo-data", target: "." }));
  const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF;
  try { assert.equal((await writePreview({ dir, now: "2026-12-19T00:00:00Z" })).ok, true); } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; }
  // Pages are named by the entry's id: each is found by its title.
  const folder = path.join(dir, PREVIEW_FOLDER, "k", "resource");
  const pages = fs.readdirSync(folder).filter((f) => f !== "index.html").map((f) => fs.readFileSync(path.join(folder, f), "utf8"));
  const page = (title) => { const found = pages.filter((h) => h.includes(`<title>Preview · ${title}`) || h.includes(`>${title}</h1>`)); assert.equal(found.length, 1, title); return found[0]; };
  assert.doesNotMatch(page(reviewed.title), />Unreviewed</);
  for (const e of [draft, archived, noMaturity]) assert.match(page(e.title), />Unreviewed</, e.title);
});
