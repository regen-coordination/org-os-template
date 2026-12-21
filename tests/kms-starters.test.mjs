// The library's starters (L4; p7D's 'THE L4 LINE, RULED' and the starters ruling of 19 Dec 2026): two shipped clone
// configs under packages/org-os-kms/starters/, each with a quickstart in docs/KMS.md, each run here to its end as a
// newcomer runs it: line for line as the page writes it, from a fresh copy of this repository with nothing installed, and
// in the library with the library's OWN command and packages, never this repository's (0.3.0's private quickstart passed
// on this repository's command and failed on the library's; p7D's 'ACT 3, RULED', 21 Dec 2026). The private one ends in a
// refused publish that shows its sentence, the one the quickstart quotes. Neither quickstart signs in to anything.
// The copy holds what is committed, like the clone itself. Invented names only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import yaml from "js-yaml";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LIBRARY_PACKAGES } from "../packages/admin/lib/library-packages.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
/** The lines of a section's one bash block, as written. */
const lines = (text) => {
  const m = text.match(/```bash\n([\s\S]*?)```/);
  assert.ok(m, "the quickstart has a bash block");
  return m[1].split("\n").filter((l) => l.trim());
};
/** The commands among them, comments dropped. */
const commands = (text) => lines(text).map((l) => l.replace(/(^|\s+)#.*$/, "").trim()).filter(Boolean);
/** The section's quoted answers (markdown blockquotes), one per quote. */
const quotes = (text) => [...text.matchAll(/^> (.+)$/gm)].map((m) => m[1]);
/** The kms command lines of a quickstart, as [verb, ...args]. */
const kmsLines = (cmds) => cmds.filter((c) => c.includes("org-os-kms/src/cli.mjs")).map((c) => c.split("org-os-kms/src/cli.mjs")[1].trim().split(/\s+/));

/** Only what a newcomer's shell has: nothing this run was given by npm or by the test runner. npm reads its own cache
 *  first, so a run on a machine that has the packages asks the network for nothing. */
const ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_|NODE_|INIT_CWD$)/i.test(k))),
  npm_config_prefer_offline: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false",
};

/** Run a quickstart's bash block line by line in one shell session's folder, from a fresh copy of this repository.
 *  A line that is only a comment is a step done by hand: `byHand` holds one function per such line, by its first words.
 *  @returns {{ home: string, ran: { line: string, status: number, stdout: string, stderr: string, cwd: string }[] }} */
function follow(text, byHand = {}) {
  const home = realpathSync(mkdtempSync(path.join(tmpdir(), "kms-starter-")));
  const copy = spawnSync("git", ["clone", "-q", "--depth", "1", pathToFileURL(ROOT).href, path.join(home, "org-os")], { encoding: "utf-8" });
  assert.equal(copy.status, 0, copy.stderr);
  const at = path.join(home, "at");
  let cwd = path.join(home, "org-os");
  const ran = [];
  const left = new Set(Object.keys(byHand));
  for (const line of lines(text)) {
    if (line.startsWith("#")) {
      const step = Object.keys(byHand).find((k) => line.startsWith(k));
      assert.ok(step, `a step done by hand this test does not know: ${line}`);
      byHand[step](cwd);
      left.delete(step);
      continue;
    }
    const r = spawnSync("bash", ["-c", `${line}\ns=$?; pwd > "${at}"; exit $s`], { cwd, env: ENV, encoding: "utf-8" });
    ran.push({ line, status: r.status, stdout: r.stdout, stderr: r.stderr, cwd });
    cwd = readFileSync(at, "utf-8").trim();
    if (r.status !== 0) break; // a newcomer stops at the first line that fails
  }
  if (ran.at(-1).status === 0) assert.deepEqual([...left], [], "every step done by hand was met");
  return { home, ran };
}
/** What a line said, for a failure's message. */
const said = (r) => `${r.line}\nexit ${r.status}\n${(r.stderr + r.stdout).slice(-1500)}`;

test("the starters folder holds the two starters, and no other", () => {
  assert.deepEqual(readdirSync(STARTERS).sort(), ["private.yaml", "public-side.yaml"]);
});

test("every starter lists every package a library vendors: the one list, the map package its pages are drawn with included", () => {
  for (const file of readdirSync(STARTERS)) {
    const { packages } = yaml.load(readFileSync(path.join(STARTERS, file), "utf-8"));
    assert.deepEqual(LIBRARY_PACKAGES.filter((p) => packages[p] !== true), [], `${file} leaves out`);
  }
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
  const { home, ran } = follow(text);
  try {
    const last = ran.at(-1);
    for (const r of ran.slice(0, -1)) assert.equal(r.status, 0, said(r));
    assert.ok(last.line.includes("publish --dry"), `the first line that fails is the last one, the refused publish: ${said(last)}`);
    const library = last.cwd;
    assert.equal(library, path.join(home, "my-library"), "the kms steps run in the library, on its own command");
    const preview = ran.at(-2);
    assert.ok(JSON.parse(preview.stdout).report.files > 0, "the preview wrote its pages");
    assert.ok(existsSync(path.join(library, "renders", "preview", "index.html")), "renders/preview/index.html, as the quickstart says");
    assert.equal(last.status, 1, "a private library's publish is refused");
    const report = JSON.parse(last.stdout).report;
    assert.equal(report.refused, "private-library");
    assert.ok(quotes(text).includes(report.reason), `the quickstart quotes the sentence the command shows: ${report.reason}`);
  } finally { rmSync(home, { recursive: true, force: true }); }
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
  const { home, ran } = follow(text, {
    // The card, as the quickstart says: take the "# " off its lines.
    "# In data/kb/source-system.yaml, take the \"# \" off the lines of the a-library-shared card.": (library) => {
      const cardsPath = path.join(library, "data", "kb", "source-system.yaml");
      const cards = readFileSync(cardsPath, "utf-8").split("\n");
      const at = cards.indexOf("  # a-library-shared:");
      assert.ok(at > 0, "the clone wrote the commented card the quickstart names");
      for (let i = at; i < cards.length && cards[i].startsWith("  # "); i++) cards[i] = "  " + cards[i].slice(4);
      writeFileSync(cardsPath, cards.join("\n"));
    },
    "# Write the need below into data/kb/need.yaml.": (library) => writeFileSync(path.join(library, "data", "kb", "need.yaml"), need[1]),
  });
  try {
    for (const r of ran) assert.equal(r.status, 0, said(r));
    assert.equal(ran.length, cmds.length, "every line ran");
    const [exported, publish] = ran.slice(-2);
    const library = exported.cwd;
    assert.equal(library, path.join(home, "my-library"), "the kms steps run in the library, on its own command");
    assert.deepEqual(JSON.parse(exported.stdout).written, ["data/kb/need.yaml"]);
    const plane = path.join(library, "repos", "a-library-public");
    const sent = yaml.load(readFileSync(path.join(plane, "data", "kb", "need.yaml"), "utf-8")).entries;
    const one = Object.values(sent);
    assert.equal(one.length, 1);
    assert.equal(one[0].text, yaml.load(need[1]).entries["seed-shelves"].text, "the need's text goes");
    assert.equal("contact_route" in one[0], false, "its contact_route stays home");
    const report = JSON.parse(publish.stdout).report;
    assert.equal(report.dry, true);
    assert.equal(report.regate?.status, "clean");
    assert.equal(report.atproto?.status, "not-configured", "no account: nothing was sent");
  } finally { rmSync(home, { recursive: true, force: true }); }
});
