// The command answers --help, -h and no verb with a short usage: each verb on its own line, and where the two starters
// are (p7D, "p7W's FOUR LEADS, RULED", lead 2). Help exits 0; no verb is a mistake and exits 1, with the same usage.
// Nothing is read or written: the usage is plain text, not a report.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));
const VERBS = ["lifecycle", "bridge", "render", "federate", "promote", "init", "publish", "ingest", "export", "validate", "claims", "certified", "articles"];

function run(args) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "kms-cli-help-"));
  try {
    const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
    return { ...r, wrote: fs.readdirSync(cwd) };
  } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
}

for (const flag of ["--help", "-h"]) {
  test(`${flag}: the usage on standard output, exit 0, nothing written`, () => {
    const r = run([flag]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.wrote, []);
    assert.match(r.stdout, /^Usage: org-os-kms <verb>/m);
    assert.doesNotMatch(r.stdout, /^\s*[{[]/, "plain text, not a report");
  });
}

test("--help names every verb, each at the start of its own line, once", () => {
  const { stdout } = run(["--help"]);
  for (const v of VERBS) assert.equal((stdout.match(new RegExp(`^  ${v}\\b`, "gm")) || []).length, 1, v);
});

test("--help says where the two starters are: the repository's packages/org-os-kms/starters/, used with its clone, not in this package", () => {
  const { stdout } = run(["--help"]);
  assert.match(stdout, /packages\/org-os-kms\/starters\//);
  assert.match(stdout, /clone/);
  assert.match(stdout, /not in this package/);
});

test("no verb: the same usage on standard error, exit 1", () => {
  const r = run([]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^Usage: org-os-kms <verb>/m);
  assert.equal(r.stdout, "");
  assert.equal(run(["--help"]).stdout.trim(), r.stderr.trim());
});

test("an unknown verb is still refused as before, exit 1", () => {
  const r = run(["nonsense"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /unknown verb: nonsense/);
});
