// `articles` writes public files, so it runs only in a public plane (LIBRARY.md section 2), in every mode, before anything
// is read or written: a folder with no kms.yaml, a private library and a canon are refused, each in one sentence.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { writeArticles } from "../src/articles/articles.mjs";
import { SOLO_PLANE } from "./planes/helpers.mjs";

const NONE = "articles writes public files, which only a library's public plane does: this folder has no kms.yaml. Run it in the public plane (its kms.yaml says planes.role: public).";
const PRIVATE = "This library is private: it publishes nothing itself, articles included. Run articles in its public plane (its kms.yaml says planes.role: public).";
const CANON = "This instance is a canon: it publishes nothing itself, articles included. Run articles in its public plane (tidepool-public).";
const POST = "---\ntitle: Soil first\ndescription: Why soil comes first.\nstatus: published\n---\n\nThe article itself.\n";

function site(kms) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kms-articles-plane-"));
  fs.mkdirSync(path.join(dir, "posts"));
  fs.writeFileSync(path.join(dir, "posts", "soil.md"), POST);
  fs.writeFileSync(path.join(dir, "articles.yaml"), JSON.stringify({ name: "A group", base_url: "https://group.example", articles: "posts", page: "https://group.example/{slug}/", include: { status: "published" } }));
  if (kms) fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "tidepool", adapter: "repo-data", target: ".", ...kms }));
  return dir;
}

for (const [label, kms, sentence] of [["no kms.yaml", null, NONE], ["a private library", {}, PRIVATE], ["a canon", { planes: { public: { instance: "tidepool-public" } } }, CANON]]) {
  for (const dry of [false, true]) {
    test(`articles in ${label} is refused${dry ? " (--dry)" : ""}, with the sentence, and writes nothing`, async () => {
      const dir = site(kms);
      const r = await writeArticles({ dir, outDir: "dist", dry });
      assert.equal(r.ok, false);
      assert.deepEqual(r.refused, [sentence]);
      assert.equal(fs.existsSync(path.join(dir, "dist")), false);
    });
  }
}

test("articles in a public plane writes its files", async () => {
  const dir = site({ planes: SOLO_PLANE });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(fs.existsSync(path.join(dir, "dist", "api", "resource.json")));
});
