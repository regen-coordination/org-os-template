// The one matcher in the library, articles (L3 point 8; LIBRARY.md section 3, row 7): articles is a publish and asks the
// one matcher for each article, as publish does for each entry. What it keeps back is counted by reason, never named, and
// written nowhere. Authors as written are excepted where the group set that (the verdict reads an article's title and
// summary, never its authors). A people file named and unreadable refuses; a plane that reads none says so.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { writeArticles, ARTICLES_NAMES_NOT_READ } from "../src/articles/articles.mjs";
import { KEPT_NAMED, KEPT_AMOUNT } from "../../show-rule/src/record.mjs";
import { makeCanon, SOLO_PLANE } from "./planes/helpers.mjs";

const post = (title, more = "") => `---\ntitle: ${title}\ndescription: A short note.\nstatus: published\n${more}---\n\nThe article itself.\n`;
const MARISOL = [{ title: "Marisol Quintero", handle: "@mquintero" }];

function site({ people = MARISOL, planes, posts = { soil: post("Soil first"), walk: post("A walk with Marisol Quintero"), money: post("We raised 5,000 euros"), signed: post("Seed keeping", "author: Marisol Quintero\n") } } = {}) {
  const root = makeCanon({ resource: {} });
  if (people !== undefined) {
    fs.writeFileSync(path.join(root, "people.yaml"), typeof people === "string" ? people : yaml.dump({ people }));
    const k = path.join(root, "kms.yaml");
    fs.writeFileSync(k, yaml.dump({ ...yaml.load(fs.readFileSync(k, "utf8")), portal: { people: "people.yaml" } }));
  }
  const dir = fs.mkdtempSync(path.join(path.dirname(root), "kms-articles-show-"));
  fs.mkdirSync(path.join(dir, "posts"));
  for (const [slug, body] of Object.entries(posts)) fs.writeFileSync(path.join(dir, "posts", `${slug}.md`), body);
  fs.writeFileSync(path.join(dir, "articles.yaml"), JSON.stringify({ name: "A group", base_url: "https://group.example", articles: "posts", page: "https://group.example/{slug}/", include: { status: "published" }, authors: "as-written" }));
  fs.writeFileSync(path.join(dir, "kms.yaml"), yaml.dump({ instance: "regenerant-catalunya-commons", adapter: "repo-data", target: ".", planes: planes ?? { role: "public", canon_dir: root } }));
  return dir;
}
const titles = (dir) => JSON.parse(fs.readFileSync(path.join(dir, "dist", "api", "resource.json"), "utf8")).items.map((i) => i.title).sort();

for (const dry of [true, false]) {
  test(`articles keeps back an article that names somebody on the list or states an amount, counted, never named${dry ? " (--dry)" : ""}`, async () => {
    const dir = site();
    const r = await writeArticles({ dir, outDir: "dist", dry });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.report.written, 2);
    assert.deepEqual(r.report.kept_back, { [KEPT_AMOUNT]: 1, [KEPT_NAMED]: 1 });
    assert.doesNotMatch(JSON.stringify(r), /Quintero|A walk|5,000|raised/);
    if (dry) assert.equal(fs.existsSync(path.join(dir, "dist")), false);
    else {
      assert.deepEqual(titles(dir), ["Seed keeping", "Soil first"]);
      const files = fs.readdirSync(path.join(dir, "dist"), { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(dir, "dist", f), "utf8")).join("\n");
      assert.doesNotMatch(files, /A walk|5,000/);
      assert.match(files, /"authors": \[\s*"Marisol Quintero"\s*\]/, "an author as written goes out with the article: the group set that");
    }
  });
}

test("every article kept back: nothing to publish, refused, nothing written", async () => {
  const dir = site({ posts: { walk: post("A walk with Marisol Quintero") } });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, false);
  assert.match(r.refused.join(" "), /no article to publish/);
  assert.equal(fs.existsSync(path.join(dir, "dist")), false);
});

test("a people file named and unreadable refuses, nothing written", async () => {
  const dir = site({ people: "people: [unclosed" });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, false);
  assert.equal(fs.existsSync(path.join(dir, "dist")), false);
});

test("a plane that reads no people file says names were not read, and still asks the rest", async () => {
  const dir = site({ planes: SOLO_PLANE });
  const r = await writeArticles({ dir, outDir: "dist", dry: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.report.names, ARTICLES_NAMES_NOT_READ);
  assert.deepEqual(r.report.kept_back, { [KEPT_AMOUNT]: 1 }, "the amount is still read");
  assert.equal(r.report.written, 3);
});

// LIB5 K4 (p7D, 'LIB5, RULED'): an author as written goes where the group set that, EXCEPT a name or word the people file
// says never shows (its `never:` list), which keeps the article back, counted, never named.
test("an author as written goes, except a word the people file says never shows: that article is kept back, counted", async () => {
  const people = yaml.dump({ people: MARISOL, never: ["Bluehollow"] });
  const dir = site({ people, posts: { signed: post("Seed keeping", "author: Marisol Quintero\n"), never: post("Reed beds", "author: Bluehollow Collective\n") } });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.report.kept_back, { [KEPT_NAMED]: 1 });
  assert.deepEqual(titles(dir), ["Seed keeping"]);
  assert.doesNotMatch(JSON.stringify(r), /Bluehollow|Reed beds/);
});

// LIB5 K5 (p7D, 'LIB5, RULED'), as lead E did for publish and the bridge: a plane that names a canon it cannot find
// refuses a writing articles run (names would go unread); a dry run plans and says so; only planes.regate: false writes
// with names unread, and says so.
test("a plane whose canon is not found refuses a writing articles run, nothing written; dry says names were not read", async () => {
  const dir = site({ planes: { role: "public", canon_dir: "../no-such-canon-here" } });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, false);
  assert.match(r.refused.join(" "), /cannot find its canon/);
  assert.equal(fs.existsSync(path.join(dir, "dist")), false);
  const dry = await writeArticles({ dir, outDir: "dist", dry: true });
  assert.equal(dry.ok, true, JSON.stringify(dry));
  assert.equal(dry.report.names, ARTICLES_NAMES_NOT_READ);
});
test("planes.regate: false writes with names unread, and says so", async () => {
  const dir = site({ planes: SOLO_PLANE });
  const r = await writeArticles({ dir, outDir: "dist" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.report.names, ARTICLES_NAMES_NOT_READ);
  assert.equal(fs.existsSync(path.join(dir, "dist")), true);
});
