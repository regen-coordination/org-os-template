// ITEM (J) (p7D, 'ITEM (J)'): every verb of org-os-kms that can write refuses a flag it does not know, naming the flag
// and nothing else, exit non-zero, nothing written; --dry-run is the same as --dry on every verb with a dry mode; a flag
// that takes no value refuses one (a value would turn --dry into a run that writes).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { dispatch, exitCodeFor, flagsFor } from "../src/cli.mjs";
import { makeCommons, readTree } from "./planes/helpers.mjs";

const own = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", public_use: "ok-with-caveat", source_lineage: "repos/x/notes/x.md" };
const plane = () => {
  const dir = makeCommons(); fs.mkdirSync(path.join(dir, "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data", "kb", "resource.yaml"), yaml.dump({ entries: { guide: own } }));
  const p = path.join(dir, "kms.yaml"); const c = yaml.load(fs.readFileSync(p, "utf8"));
  fs.writeFileSync(p, yaml.dump({ ...c, planes: { role: "public", regate: false }, publish: { base_url: "https://t.example" } }));
  return dir;
};
const tree = (dir) => JSON.stringify(readTree(dir));

test("publish --dry-run is a dry run: nothing written; without it, the plan run writes public/", async () => {
  const dry = plane(), before = tree(dry);
  const r = await dispatch(["publish", "--dir", dry, "--dry-run"]);
  assert.equal(r.error, undefined);
  assert.equal(r.report?.dry, true);
  assert.equal(tree(dry), before);
  const wet = plane();
  await dispatch(["publish", "--dir", wet]);
  assert.equal(fs.existsSync(path.join(wet, "public")), true, "the control: a plan run writes the static files");
});

test("publish --aply refuses, naming the flag only, exit 1, nothing written", async () => {
  const dir = plane(), before = tree(dir);
  const r = await dispatch(["publish", "--dir", dir, "--aply"]);
  assert.equal(r.error, "publish: unknown flag --aply");
  assert.equal(exitCodeFor("publish", r), 1);
  assert.equal(tree(dir), before);
});

test("a flag that takes no value refuses one: --dry yes is not a run that writes", async () => {
  const dir = plane(), before = tree(dir);
  const r = await dispatch(["publish", "--dir", dir, "--dry", "yes"]);
  assert.equal(r.error, "publish: --dry takes no value");
  assert.equal(tree(dir), before);
});

// One test per writing verb (and subcommand): an unknown flag refuses before anything runs.
const WRITING = [
  ["lifecycle", "initialize"], ["lifecycle", "close"], ["bridge"], ["render", "map"], ["render", "map", "html"], ["render", "pages"],
  ["render", "site"], ["federate", "add"], ["federate", "check"], ["federate", "contribute"], ["federate", "frontier"], ["promote"],
  ["init"], ["publish"], ["ingest"], ["claims", "reconcile"], ["certified", "draft"], ["export"], ["articles"],
];
for (const argv of WRITING) {
  test(`${argv.join(" ")}: an unknown flag refuses, nothing written`, async () => {
    const dir = plane(), before = tree(dir);
    const r = await dispatch([...argv, "--dir", dir, "--zz-unknown"]);
    assert.equal(r.error, `${argv[0]}: unknown flag --zz-unknown`);
    assert.equal(exitCodeFor(argv[0], r), 1);
    assert.equal(tree(dir), before);
  });
}

test("--dry-run is --dry on every verb with a dry mode; the flags each writing verb takes", () => {
  for (const [verb, sub] of [["publish"], ["ingest"], ["claims", "reconcile"], ["articles"]]) {
    assert.deepEqual(flagsFor(verb, sub, { "dry-run": true }).flags.dry, true, `${verb} ${sub ?? ""}`);
  }
  assert.equal(flagsFor("export", undefined, { "dry-run": true }).error, "export: unknown flag --dry-run");
  assert.equal(flagsFor("publish", undefined, { dir: ".", dry: true, apply: true }).error, undefined);
  assert.equal(flagsFor("validate", undefined, { anything: true }).error, undefined, "validate writes nothing: not asked");
});
