// LIB4 (4) / lead H (p7D, 'LIB4, RULED'): an entry naming another account by did, account or viaUri is from elsewhere, so a
// store holding one needs a leave-off list; a url or a web-address lineage alone does not, but where no list was read the
// run says how many entries carry a web address that no list was asked about.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { exportCommons } from "../src/planes/export-commons.mjs";
import { NO_LEAVE_OFF, leaveOffFor, noLeaveOffWeb } from "../src/show.mjs";
import { makeCanon, makeCommons } from "./planes/helpers.mjs";

const OWN = "did:plc:ourownlibrary00000000000", OTHER = "did:plc:anothergroup000000000000";
const own = { title: "A field guide", summary: "How soil is read.", maturity: "reviewed", last_reviewed: "2026-01-10", public_use: "ok-with-caveat", caveat: "Read with care.", source_lineage: "repos/ReFi-Barcelona/notes/x.md" };
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const withOwn = (root) => { const p = path.join(root, "kms.yaml"); const c = yaml.load(fs.readFileSync(p, "utf8")); fs.writeFileSync(p, yaml.dump({ ...c, atproto: { did: OWN } })); return root; };
const noEnv = (fn) => { const was = process.env.ORG_OS_NETWORK_LEAVE_OFF; delete process.env.ORG_OS_NETWORK_LEAVE_OFF; try { return fn(); } finally { if (was !== undefined) process.env.ORG_OS_NETWORK_LEAVE_OFF = was; } };

for (const [field, value] of [["did", OTHER], ["account", OTHER], ["viaUri", `at://${OTHER}/org.example.note/1`]]) {
  test(`export: an entry whose ${field} names another account needs a leave-off list`, () => noEnv(() => {
    const root = withOwn(makeCanon({ resource: { guide: own, theirs: { ...own, title: "Their note", [field]: value } } }));
    assert.throws(() => exportCommons({ root, outDir: makeCommons(), uuid }), /names no leave-off list/);
  }));
}

test("export: the library's own account and a web address alone are its own; the run counts the web addresses", () => noEnv(() => {
  const root = withOwn(makeCanon({ resource: { guide: own, mine: { ...own, title: "Our note", did: OWN }, linked: { ...own, title: "A linked note", url: "https://elsewhere.example/n/1" } } }));
  const r = exportCommons({ root, outDir: makeCommons(), uuid });
  // Two: the linked note, and the canon's source card (its url), which a list, had one been read, would also be asked about.
  assert.equal(r.leave_off, `${NO_LEAVE_OFF}; 2 entries carry a web address that no list was asked about`);
  assert.equal(noLeaveOffWeb(1), `${NO_LEAVE_OFF}; 1 entry carries a web address that no list was asked about`);
  const plain = leaveOffFor(makeCommons(), { atproto: { did: OWN } }, [own, { ...own, did: OWN }], "exported");
  assert.equal(plain.line, NO_LEAVE_OFF, "no web address: the line as before");
}));
