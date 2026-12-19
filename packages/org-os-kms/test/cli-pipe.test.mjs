// A failing run's report, read through a pipe, is never cut: the command sets its exit code and lets its output drain
// (a report longer than a pipe's 64 KB buffer was cut at 65,536 bytes when the command exited at once).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const CLI = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));

function canonWithFullPlane(n) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kms-cli-pipe-"));
  fs.mkdirSync(path.join(root, "data", "kb"), { recursive: true });
  fs.mkdirSync(path.join(root, "plane", "data", "kb"), { recursive: true });
  fs.writeFileSync(path.join(root, "kms.yaml"), yaml.dump({ instance: "tidepool", adapter: "repo-data", target: ".", planes: { public: { instance: "tidepool-public", dir: "plane" } } }));
  fs.writeFileSync(path.join(root, "plane", "kms.yaml"), yaml.dump({ instance: "tidepool-public", adapter: "repo-data", target: ".", planes: { role: "public", canon: "tidepool" } }));
  const entries = {};
  for (let i = 0; i < n; i++) entries[`note-${i}`] = { title: `Note ${i}`, summary: "s", maturity: "reviewed", public_use: "ok-with-caveat" };
  fs.writeFileSync(path.join(root, "plane", "data", "kb", "resource.yaml"), yaml.dump({ entries }));
  return root;
}

test("a failing report longer than 64 KB, read through a pipe, arrives whole, and the exit code still says it failed", async () => {
  const dir = canonWithFullPlane(1500);
  const child = spawn(process.execPath, [CLI, "validate", "--dir", dir], { stdio: ["ignore", "pipe", "pipe"] });
  const chunks = [];
  child.stdout.on("data", (c) => chunks.push(c));
  const code = await new Promise((resolve) => child.on("close", resolve));
  const out = Buffer.concat(chunks).toString("utf8");
  assert.equal(code, 1);
  assert.ok(out.length > 65536, `longer than one pipe buffer: ${out.length}`);
  const report = JSON.parse(out);
  assert.equal(report.ok, false);
  assert.ok(report.errors.length >= 1500, `${report.errors.length} errors`);
});
