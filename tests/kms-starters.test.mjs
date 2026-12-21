// The library's starters (L4; p7D's 'THE L4 LINE, RULED' and the starters ruling of 19 Dec 2026): two shipped clone
// configs under packages/org-os-kms/starters/, each with a quickstart in docs/KMS.md, each run here to its end through
// the clone. The private one ends in a refused publish that shows its sentence, the one the quickstart quotes. Neither
// quickstart signs in to anything. Invented names only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import yaml from "js-yaml";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLONE = path.join(ROOT, "scripts", "clone-framework.mjs");
const CLI = path.join(ROOT, "packages", "org-os-kms", "src", "cli.mjs");
const STARTERS = path.join(ROOT, "packages", "org-os-kms", "starters");
const DOC = readFileSync(path.join(ROOT, "docs", "KMS.md"), "utf-8");

/** The text of a `### <heading>` section of docs/KMS.md, up to the next heading. */
function section(heading) {
  const at = DOC.indexOf(`\n### ${heading}\n`);
  assert.ok(at >= 0, `docs/KMS.md has no section "### ${heading}"`);
  const rest = DOC.slice(at + heading.length + 6);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
}
/** The commands of a section's one bash block, comments dropped. */
const commands = (text) => {
  const m = text.match(/```bash\n([\s\S]*?)```/);
  assert.ok(m, "the quickstart has a bash block");
  return m[1].split("\n").map((l) => l.replace(/\s+#.*$/, "").trim()).filter((l) => l && !l.startsWith("#"));
};
/** The section's quoted answers (markdown blockquotes), one per quote. */
const quotes = (text) => [...text.matchAll(/^> (.+)$/gm)].map((m) => m[1]);
/** The kms command lines of a quickstart, as [verb, ...args]. */
const kmsLines = (cmds) => cmds.filter((c) => c.includes("org-os-kms/src/cli.mjs")).map((c) => c.split("org-os-kms/src/cli.mjs")[1].trim().split(/\s+/));

function clone(config) {
  const dst = mkdtempSync(path.join(tmpdir(), "kms-starter-"));
  rmSync(dst, { recursive: true, force: true });
  const r = spawnSync(process.execPath, [CLONE, "--target", dst, "--config", config, "--no-git"], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return dst;
}
const run = (args, dir) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf-8" });

test("the starters folder holds the two starters, and no other", () => {
  assert.deepEqual(readdirSync(STARTERS).sort(), ["private.yaml", "public-side.yaml"]);
});

test("neither quickstart signs in to anything: no --apply, no account, no password", () => {
  for (const heading of ["A private library", "A library with a public side"]) {
    for (const c of commands(section(heading))) assert.doesNotMatch(c, /--apply|login|password|app[-_ ]password|handle/i, `${heading}: ${c}`);
  }
});

test("a private library: cloned from its starter, its quickstart runs to its end, a refused publish that shows its sentence", () => {
  const text = section("A private library");
  const cmds = commands(text);
  assert.ok(cmds.some((c) => c.includes("packages/org-os-kms/starters/private.yaml")), "the quickstart clones the shipped starter");
  assert.deepEqual(kmsLines(cmds), [["render", "pages", "--preview"], ["publish", "--dry"]], "the quickstart's two kms steps, in order");
  const dst = clone(path.join(STARTERS, "private.yaml"));
  try {
    const preview = run(["render", "pages", "--preview"], dst);
    assert.equal(preview.status, 0, preview.stderr + preview.stdout);
    assert.ok(JSON.parse(preview.stdout).report.files > 0, "the preview wrote its pages");
    assert.ok(existsSync(path.join(dst, "renders", "preview", "index.html")), "renders/preview/index.html, as the quickstart says");
    const publish = run(["publish", "--dry"], dst);
    assert.equal(publish.status, 1, "a private library's publish is refused");
    const report = JSON.parse(publish.stdout).report;
    assert.equal(report.refused, "private-library");
    assert.ok(quotes(text).includes(report.reason), `the quickstart quotes the sentence the command shows: ${report.reason}`);
  } finally { rmSync(dst, { recursive: true, force: true }); }
});

test("a library with a public side: cloned from its starter, its quickstart runs to its end, a dry publish that sends nothing", () => {
  const text = section("A library with a public side");
  const cmds = commands(text);
  assert.ok(cmds.some((c) => c.includes("packages/org-os-kms/starters/public-side.yaml")), "the quickstart clones the shipped starter");
  assert.deepEqual(kmsLines(cmds), [["export"], ["publish", "--dry", "--dir", "repos/a-library-public"]], "the quickstart's two kms steps, in order");
  // It names the one command that would send, and does not run it.
  assert.ok(text.includes("publish --apply --dir repos/a-library-public"), "the quickstart names the command that would send");
  const need = text.match(/```yaml\n([\s\S]*?)```/);
  assert.ok(need, "the quickstart shows the need to write");
  const dst = clone(path.join(STARTERS, "public-side.yaml"));
  try {
    // The card, as the quickstart says: take the "# " off its lines.
    const cardsPath = path.join(dst, "data", "kb", "source-system.yaml");
    const lines = readFileSync(cardsPath, "utf-8").split("\n");
    const at = lines.indexOf("  # a-library-shared:");
    assert.ok(at > 0, "the clone wrote the commented card the quickstart names");
    for (let i = at; i < lines.length && lines[i].startsWith("  # "); i++) lines[i] = "  " + lines[i].slice(4);
    writeFileSync(cardsPath, lines.join("\n"));
    writeFileSync(path.join(dst, "data", "kb", "need.yaml"), need[1]);
    const exported = run(["export"], dst);
    assert.equal(exported.status, 0, exported.stderr + exported.stdout);
    assert.deepEqual(JSON.parse(exported.stdout).written, ["data/kb/need.yaml"]);
    const plane = path.join(dst, "repos", "a-library-public");
    const sent = yaml.load(readFileSync(path.join(plane, "data", "kb", "need.yaml"), "utf-8")).entries;
    const one = Object.values(sent);
    assert.equal(one.length, 1);
    assert.equal(one[0].text, yaml.load(need[1]).entries["seed-shelves"].text, "the need's text goes");
    assert.equal("contact_route" in one[0], false, "its contact_route stays home");
    const publish = run(["publish", "--dry"], plane);
    assert.equal(publish.status, 0, publish.stderr + publish.stdout);
    const report = JSON.parse(publish.stdout).report;
    assert.equal(report.dry, true);
    assert.equal(report.regate?.status, "clean");
    assert.equal(report.atproto?.status, "not-configured", "no account: nothing was sent");
  } finally { rmSync(dst, { recursive: true, force: true }); }
});
