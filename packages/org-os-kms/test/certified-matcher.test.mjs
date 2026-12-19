// LIB4 S3 (p7D, 'LIB4, RULED'; LIBRARY.md section 3 row 7): a Certified update draft passes the one matcher when it is written.
// Posting it stays a person's act; what the draft would carry is read first, as publish reads what goes out. What it keeps
// back is counted by reason, never named, and never written.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import yaml from "js-yaml";
import * as fw from "../src/framework.mjs";
import { resetRegistryBindings } from "../src/bind.mjs";
import { exportUpdateDrafts, CERTIFIED_NAMES_NOT_READ } from "../src/certified/update.mjs";
import { KEPT_AMOUNT, KEPT_NAMED } from "../../show-rule/src/record.mjs";

beforeEach(() => { fw.resetPacks(); resetRegistryBindings(); });
const SUBJECT = "at://did:plc:nodeaaaaaaaaaaaaaaaaaaaa/org.hypercerts.claim.activity/3abc";
const signal = (extra = {}) => ({ title: "Seedlings planted", type: "signal", signal_type: "implementation", public_use: "ok-with-caveat", maturity: "reviewed", last_reviewed: "2026-01-10",
  update_text: "First paragraph of the report.", certified_subject: SUBJECT, consent_atproto: "2026-11-19", ...extra });
function instance(signals, { people = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kms-cert-show-"));
  mkdirSync(join(dir, "data", "kb"), { recursive: true });
  writeFileSync(join(dir, "data", "kb", "signal.yaml"), yaml.dump({ entries: signals }));
  if (people) writeFileSync(join(dir, "people.yaml"), yaml.dump({ people: [{ title: "Marisol Quintero" }] }));
  writeFileSync(join(dir, "kms.yaml"), yaml.dump({ instance: "t", adapter: "repo-data", target: ".", publish: { certified_drafts: true }, ...(people ? { portal: { people: "people.yaml" } } : {}) }));
  return dir;
}
const drafts = (dir) => { const d = join(dir, "renders", "certified-updates"); return existsSync(d) ? readdirSync(d).sort() : []; };
const NOW = "2026-11-20T12:00:00.000Z";

test("a draft whose text names somebody on the list, or whose title states an amount, is not written; counted by reason, never named", async () => {
  const dir = instance({ seedlings: signal(), walk: signal({ title: "A walk", update_text: "We walked with Marisol Quintero." }), grant: signal({ title: "A 5,000 EUR grant" }) });
  const r = await exportUpdateDrafts({ dir, now: NOW });
  assert.equal(r.ok, true);
  assert.deepEqual(drafts(dir), ["seedlings.json"]);
  assert.deepEqual(r.report.kept_back, { [KEPT_AMOUNT]: 1, [KEPT_NAMED]: 1 });
  assert.doesNotMatch(JSON.stringify(r.report), /Marisol|Quintero|walk|grant/i);
  assert.equal(r.report.names, undefined, "names were read");
});

test("with no people file the drafts are written and the run says names were not read", async () => {
  const dir = instance({ seedlings: signal() }, { people: false });
  const r = await exportUpdateDrafts({ dir, now: NOW });
  assert.equal(r.ok, true);
  assert.deepEqual(drafts(dir), ["seedlings.json"]);
  assert.equal(r.report.names, CERTIFIED_NAMES_NOT_READ);
});
