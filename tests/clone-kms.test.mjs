import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, existsSync, readFileSync, symlinkSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { KMS_CLOSURE } from "../packages/admin/lib/library-packages.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(__dirname, "..", "scripts", "clone-framework.mjs");
const kmsConfigPath = path.resolve(__dirname, "fixtures", "instance-config-kms.yaml");
const plainConfigPath = path.resolve(__dirname, "fixtures", "instance-config.yaml");

function clone(configPath, extra = []) {
  const dst = mkdtempSync(path.join(tmpdir(), "clone-kms-"));
  rmSync(dst, { recursive: true, force: true });
  const r = spawnSync("node", [scriptPath, "--target", dst, "--config", configPath, "--no-git", ...extra], { encoding: "utf-8" });
  return { dst, r };
}

// A config derived from the kms fixture, written to a temp file.
function variant(mutate) {
  const cfg = yaml.load(readFileSync(kmsConfigPath, "utf-8"));
  mutate(cfg);
  const dir = mkdtempSync(path.join(tmpdir(), "clone-kms-cfg-"));
  const file = path.join(dir, "config.yaml");
  writeFileSync(file, yaml.dump(cfg));
  return { file, dir };
}

test("a config with a kms block yields an instance that is already a knowledge system", () => {
  const { dst, r } = clone(kmsConfigPath);
  try {
    assert.equal(r.status, 0, r.stderr);
    const kms = yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8"));
    // Named by the config, never by the directory the clone happened to land in.
    assert.equal(kms.instance, "test-commons");
    assert.equal(kms.adapter, "repo-data");
    assert.deepEqual(kms.extensions, ["org-os-territory"]);
    assert.deepEqual(kms.store, { on_collision: "merge" });
    assert.equal(kms.self_ref, "data/kb/source-system.yaml#test-commons");
    // Born a federation citizen: the self card exists.
    const cards = yaml.load(readFileSync(path.join(dst, "data/kb/source-system.yaml"), "utf-8"));
    assert.ok(JSON.stringify(cards).includes("test-commons"), "self card missing");
    // The packages the knowledge system needs sit side by side (CONNECTORS §6).
    // kms and what it needs to load, from the one list (packages/admin/lib/library-packages.mjs; line c), and the pack
    for (const p of [...KMS_CLOSURE, "org-os-territory"]) {
      assert.ok(existsSync(path.join(dst, "packages", p, "package.json")), `packages/${p} missing`);
    }
  } finally {
    rmSync(dst, { recursive: true, force: true });
  }
});

test("kms.instance defaults to a slug of org.name", () => {
  const v = variant((c) => { delete c.kms.instance; });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8")).instance, "test-commons-os");
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("a kms block without the two packages it needs is refused before anything is written", () => {
  const v = variant((c) => { c.packages["org-os-kms"] = false; });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /kms.*org-os-kms/s);
    assert.equal(existsSync(dst), false);
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("a kms block without the shared AT Proto core it reads accounts through is refused before anything is written (line c)", () => {
  const v = variant((c) => { delete c.packages["atproto-core"]; });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /packages\.atproto-core/);
    assert.equal(existsSync(dst), false);
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("an extension that is not an enabled package is refused before anything is written", () => {
  const v = variant((c) => { c.packages["org-os-territory"] = false; });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /org-os-territory/);
    assert.equal(existsSync(dst), false);
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("--dry with a kms block writes nothing", () => {
  const { dst, r } = clone(kmsConfigPath, ["--dry"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(existsSync(dst), false);
});

test("a config with no kms block gets no kms.yaml", () => {
  const { dst, r } = clone(plainConfigPath);
  try {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(existsSync(path.join(dst, "kms.yaml")), false);
  } finally {
    rmSync(dst, { recursive: true, force: true });
  }
});

// — the two planes —

const cli = path.resolve(__dirname, "..", "packages", "org-os-kms", "src", "cli.mjs");
const withPlane = (mutate = () => {}) => variant((c) => {
  c.kms.public_plane = { instance: "test-commons-publico", types_opt_in: ["territorial-unit"] };
  mutate(c);
});

test("a kms.public_plane block yields a canon that names its public plane, and the plane scaffolded beside it", () => {
  const v = withPlane();
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 0, r.stderr);
    const canon = yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8"));
    assert.deepEqual(canon.planes, { public: { instance: "test-commons-publico" } });
    const planeDir = path.join(dst, "repos", "test-commons-publico");
    const plane = yaml.load(readFileSync(path.join(planeDir, "kms.yaml"), "utf-8"));
    assert.equal(plane.instance, "test-commons-publico");
    assert.equal(plane.self_ref, "data/kb/source-system.yaml#test-commons-publico");
    // The plane loads the same packs as the canon, and publishes only the types it opts into.
    assert.deepEqual(plane.extensions, ["org-os-territory"]);
    assert.deepEqual(plane.publish.types_opt_in, ["territorial-unit"]);
    // The canon's own card is private and claims its own checkout — what the gate requires of every card.
    const self = yaml.load(readFileSync(path.join(dst, "data/kb/source-system.yaml"), "utf-8")).entries["test-commons"];
    assert.equal(self.container_role, "self");
    assert.equal(self.public_use, "internal-only");
    assert.deepEqual(self.origin_prefixes, ["repos/test-commons/"]);
    // The plane's own card is published as it stands, so it is born in a public shape.
    const card = yaml.load(readFileSync(path.join(planeDir, "data/kb/source-system.yaml"), "utf-8")).entries;
    assert.deepEqual(Object.keys(card), ["test-commons-publico"]);
    assert.equal(card["test-commons-publico"].public_use, "ok-with-caveat");
    assert.equal(card["test-commons-publico"].title, "test-commons-os");
    assert.equal(card["test-commons-publico"].maturity, undefined);
    assert.equal(card["test-commons-publico"].notes, undefined);
    // It is a projection: it says so, names its canon, and names no public plane of its own.
    assert.deepEqual(plane.planes, { role: "public", canon: "test-commons" });
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("a freshly cloned pair exports and re-gates cleanly: nothing to publish, nothing wrong", () => {
  const v = withPlane();
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 0, r.stderr);
    const run = (verb) => spawnSync("node", [cli, verb, "--dir", dst], { encoding: "utf-8" });
    // The one matcher (L3) reads the canon's people file at export: the clone scaffolds an empty one in the canon, named in
    // its kms.yaml, and none in the plane's folder (a plane is a public repository).
    assert.equal(yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8")).portal.people, "people.yaml");
    assert.deepEqual(yaml.load(readFileSync(path.join(dst, "people.yaml"), "utf-8")), { people: [] });
    const planeDir = path.join(dst, "repos", "test-commons-publico");
    assert.equal(existsSync(path.join(planeDir, "people.yaml")), false);
    assert.equal(yaml.load(readFileSync(path.join(planeDir, "kms.yaml"), "utf-8")).portal, undefined);
    const exported = run("export");
    assert.equal(exported.status, 0, exported.stderr + exported.stdout);
    assert.deepEqual(JSON.parse(exported.stdout).written, []);
    const validated = run("validate");
    assert.equal(validated.status, 0, validated.stderr + validated.stdout);
    assert.equal(JSON.parse(validated.stdout).ok, true);
    // The roles hold from day one: the canon will not publish, and its plane re-gates clean.
    const refused = run("publish");
    assert.equal(refused.status, 1);
    assert.equal(JSON.parse(refused.stdout).report.refused, "canon");
    const planned = spawnSync("node", [cli, "publish", "--dir", path.join(dst, "repos", "test-commons-publico")], { encoding: "utf-8" });
    assert.equal(planned.status, 0, planned.stderr + planned.stdout);
    assert.deepEqual(JSON.parse(planned.stdout).report.regate, { status: "clean" });
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("the public plane is its own repository: the canon's genesis commit does not contain it", () => {
  const v = withPlane();
  const dst = mkdtempSync(path.join(tmpdir(), "clone-kms-git-"));
  rmSync(dst, { recursive: true, force: true });
  try {
    const r = spawnSync("node", [scriptPath, "--target", dst, "--config", v.file], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const tracked = spawnSync("git", ["ls-files"], { cwd: dst, encoding: "utf-8" }).stdout.split("\n");
    assert.ok(tracked.includes("kms.yaml"), "the canon's kms.yaml is not in the genesis commit");
    assert.equal(tracked.some((f) => f.startsWith("repos/test-commons-publico/")), false);
    assert.ok(existsSync(path.join(dst, "repos", "test-commons-publico", ".git")), "the public plane is not a repository of its own");
    assert.equal(spawnSync("git", ["status", "--porcelain"], { cwd: dst, encoding: "utf-8" }).stdout, "");
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

test("a public plane named like the canon, or with a path in its name, is refused before anything is written", () => {
  for (const bad of ["test-commons", "../elsewhere", "a/b", ""]) {
    const v = withPlane((c) => { c.kms.public_plane.instance = bad; });
    const { dst, r } = clone(v.file);
    try {
      assert.equal(r.status, 1, `"${bad}" was accepted`);
      assert.match(r.stderr, /public_plane/);
      assert.equal(existsSync(dst), false);
    } finally {
      rmSync(dst, { recursive: true, force: true });
      rmSync(v.dir, { recursive: true, force: true });
    }
  }
});

test("a new library shows an unreviewed note only when marked; its public plane is not given the setting", () => {
  const plain = clone(kmsConfigPath);
  const planeCfg = variant((c) => { c.kms.public_plane = { instance: "test-public" }; });
  const withPlane = clone(planeCfg.file);
  try {
    assert.equal(plain.r.status, 0, plain.r.stderr);
    assert.deepEqual(yaml.load(readFileSync(path.join(plain.dst, "kms.yaml"), "utf-8")).publish, { unreviewed: "marked" });
    assert.equal(withPlane.r.status, 0, withPlane.r.stderr);
    assert.deepEqual(yaml.load(readFileSync(path.join(withPlane.dst, "kms.yaml"), "utf-8")).publish, { unreviewed: "marked" });
    const plane = yaml.load(readFileSync(path.join(withPlane.dst, "repos", "test-public", "kms.yaml"), "utf-8"));
    assert.equal("unreviewed" in plane.publish, false);
  } finally {
    for (const d of [plain.dst, withPlane.dst, planeCfg.dir]) rmSync(d, { recursive: true, force: true });
  }
});

test("a new library has no site of its own, and leaves its public files out of git; its public plane and an instance with no library are not told so", () => {
  const lib = clone(kmsConfigPath);
  const plain = clone(plainConfigPath);
  const planeCfg = variant((c) => { c.kms.public_plane = { instance: "test-public" }; });
  const withPlane = clone(planeCfg.file);
  const ignored = (dir, p) => spawnSync("git", ["-C", dir, "check-ignore", "-q", "--", p]).status === 0;
  try {
    assert.equal(lib.r.status, 0, lib.r.stderr);
    assert.equal(yaml.load(readFileSync(path.join(lib.dst, "kms.yaml"), "utf-8")).render.site, false);
    for (const d of [lib.dst, plain.dst]) spawnSync("git", ["-C", d, "init", "-q"]);
    assert.equal(ignored(lib.dst, "public/index.html"), true);
    assert.equal(ignored(lib.dst, "docs/public/x.md"), false);
    assert.equal(ignored(plain.dst, "public/index.html"), false);
    const plane = yaml.load(readFileSync(path.join(withPlane.dst, "repos", "test-public", "kms.yaml"), "utf-8"));
    assert.notEqual(plane.render?.site, false);
  } finally {
    for (const d of [lib.dst, plain.dst, withPlane.dst, planeCfg.dir]) rmSync(d, { recursive: true, force: true });
  }
});

test("a new library leaves added files and drafts out of git; an instance with no library is not given the lines", () => {
  const lib = clone(kmsConfigPath);
  const plain = clone(plainConfigPath);
  const ignored = (dir, p) => spawnSync("git", ["-C", dir, "check-ignore", "-q", "--", p]).status === 0;
  try {
    assert.equal(lib.r.status, 0, lib.r.stderr);
    assert.equal(plain.r.status, 0, plain.r.stderr);
    for (const d of [lib.dst, plain.dst]) spawnSync("git", ["-C", d, "init", "-q"]);
    for (const p of ["sources/spring call.md", ".workorders/wo-0123456789ab.yaml", "sources/", ".workorders/"]) assert.equal(ignored(lib.dst, p), true, p);
    for (const p of ["data/kb/resource.yaml", "data/sources.yaml", "docs/sources/x.md", "knowledge/sources/x.md"]) assert.equal(ignored(lib.dst, p), false, p);
    assert.doesNotMatch(readFileSync(path.join(plain.dst, ".gitignore"), "utf-8"), /^\/sources\//m);
  } finally {
    for (const d of [lib.dst, plain.dst]) rmSync(d, { recursive: true, force: true });
  }
});

// The public-side clone scaffolds a card for the group's own shared notes, commented (L4; p7D, "THE PLANE AND A PACK'S
// FIELDS, RULED", finding 1): the newcomer takes the "# " off a few lines instead of learning a card's shape first. Until
// it is uncommented, nothing of the group's own goes; once it is, a need under it goes with what the pack lists of it.
test("a public-side clone scaffolds a commented card for the group's shared notes; until it is uncommented nothing of them goes", () => {
  const v = withPlane((c) => {
    c.packages["org-os-needs-offers"] = true;
    c.kms.extensions = ["org-os-needs-offers"];
    c.kms.public_plane.types_opt_in = ["need"];
  });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 0, r.stderr);
    const cardsPath = path.join(dst, "data", "kb", "source-system.yaml");
    const text = readFileSync(cardsPath, "utf-8");
    // Commented: the canon's store holds its own card only.
    assert.deepEqual(Object.keys(yaml.load(text).entries), ["test-commons"]);
    const lines = text.split("\n");
    const at = lines.indexOf("  # test-commons-shared:");
    assert.ok(at > 0, `the commented card is in the file:\n${text}`);
    assert.ok(lines.slice(0, at).some((l) => l.startsWith("  # ") && l.includes("repos/test-commons-shared/")), "a comment above it says what it is for");
    // A need of the group's own, under that folder.
    writeFileSync(path.join(dst, "data", "kb", "need.yaml"), yaml.dump({ entries: { shelves: {
      title: "Shelves for the seed library", subject: "shelves", category: "Tools and tech", text: "Two or three sturdy shelves.",
      status: "open", visibility: "public", public_use: "ok-with-caveat", maturity: "reviewed", last_reviewed: "2026-12-19",
      source_lineage: "repos/test-commons-shared/needs.md", contact_route: "ask at the Thursday market stall" } } }));
    const exportOnce = () => spawnSync("node", [cli, "export", "--dir", dst], { encoding: "utf-8" });
    const before = exportOnce();
    assert.equal(before.status, 0, before.stderr + before.stdout);
    assert.deepEqual(JSON.parse(before.stdout).written, [], "the card still commented: nothing of the group's own goes");
    // Take the "# " off the card's own lines (from its name to the end of the block).
    for (let i = at; i < lines.length && lines[i].startsWith("  # "); i++) lines[i] = "  " + lines[i].slice(4);
    writeFileSync(cardsPath, lines.join("\n"));
    const card = yaml.load(readFileSync(cardsPath, "utf-8")).entries["test-commons-shared"];
    assert.equal(card.public_use, "ok-with-caveat");
    assert.deepEqual(card.origin_prefixes, ["repos/test-commons-shared/"]);
    const after = exportOnce();
    assert.equal(after.status, 0, after.stderr + after.stdout);
    assert.deepEqual(JSON.parse(after.stdout).written, ["data/kb/need.yaml"]);
    const sent = readFileSync(path.join(dst, "repos", "test-commons-publico", "data", "kb", "need.yaml"), "utf-8");
    assert.ok(sent.includes("Two or three sturdy shelves."), "the need's text goes");
    assert.ok(!sent.includes("Thursday market"), "its contact_route stays home");
  } finally {
    rmSync(dst, { recursive: true, force: true });
    rmSync(v.dir, { recursive: true, force: true });
  }
});

// The pages' own words, tried as a reader would (p7D's 'THE FIVE, RULED', 21 Dec 2026).
const page = (file) => readFileSync(path.resolve(__dirname, "..", "docs", file), "utf-8");

test("docs/SETUP-PATHS.md's own example of a config with a kms block clones", () => {
  const text = page("SETUP-PATHS.md").split("\n### An instance born as a knowledge system\n")[1];
  const example = text?.match(/```yaml\n([\s\S]*?)```/);
  assert.ok(example, "the section shows an example");
  const { packages, kms } = yaml.load(example[1]);
  const v = variant((c) => { c.packages = packages; c.kms = kms; });
  const { dst, r } = clone(v.file);
  try {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8")).instance, kms.instance);
    assert.ok(existsSync(path.join(dst, "repos", kms.public_plane.instance, "kms.yaml")), "its public plane is beside it");
  } finally { rmSync(dst, { recursive: true, force: true }); rmSync(v.dir, { recursive: true, force: true }); }
});

test("docs/KMS.md's steps for an existing instance: with the packages it names vendored, init makes a library", () => {
  const text = page("KMS.md");
  const bullet = text.match(/^- \*\*Packages\.\*\* (.*?)vendored/m);
  assert.ok(bullet, "the page names the packages to vendor");
  const named = [...bullet[1].matchAll(/`packages\/([a-z-]+)`/g)].map((m) => m[1]);
  const init = text.match(/^2\. \*\*In an existing instance\.\*\* .*?`node (packages\/org-os-kms\/src\/cli\.mjs init --name) <instance>`/m);
  assert.ok(init, "the page names the command");
  const root = path.resolve(__dirname, "..");
  const { dst, r } = clone(plainConfigPath);
  try {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(existsSync(path.join(dst, "packages", "org-os-kms")), false, "an instance with no library yet");
    for (const p of named) cpSync(path.join(root, "packages", p), path.join(dst, "packages", p), { recursive: true, filter: (f) => path.basename(f) !== "node_modules" });
    symlinkSync(path.join(root, "node_modules"), path.join(dst, "node_modules"), "dir"); // js-yaml, as `npm install` gives an instance
    const made = spawnSync("node", [...init[1].split(" "), "my-commons"], { cwd: dst, encoding: "utf-8" });
    assert.equal(made.status, 0, made.stderr || made.stdout);
    assert.equal(yaml.load(readFileSync(path.join(dst, "kms.yaml"), "utf-8")).instance, "my-commons");
  } finally { rmSync(dst, { recursive: true, force: true }); }
});
