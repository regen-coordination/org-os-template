// LIB5 K2 (p7D, 'LIB5, RULED'): one 'what goes out'. publicRecordOf gives the public record of an entry (claim fields, a
// gated pack's public_fields, the configured keep); the one matcher reads exactly that, and the static surface and the AT
// record write exactly that. Today the matcher reads fw.publicView alone (no claim fields, no configured field), and the
// static surface writes a field a gated pack keeps home (a need's contact_route). Invented names and hosts only.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import yaml from "js-yaml";
import { publicRecordOf } from "../src/claims.mjs";
import { loadKmsConfig } from "../src/config.mjs";
import { writeStaticSurface } from "../src/static/surface.mjs";
import { planPublish } from "../src/atproto/publish.mjs";
import { selectPublic } from "../src/gate.mjs";
import { KEPT_NAMED } from "../src/show.mjs";
import * as fw from "../src/framework.mjs";

const PUBLISHER = "A Network";
const instance = (extra = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "k2-what-goes-out-"));
  mkdirSync(join(dir, "data", "kb"), { recursive: true });
  writeFileSync(join(dir, "federation.yaml"), yaml.dump({ identity: { name: "k2", type: "PersonalNode" }, peers: [] }));
  writeFileSync(join(dir, "people.yaml"), yaml.dump({ people: [{ title: "Marisol Quintero" }] }));
  writeFileSync(join(dir, "kms.yaml"), yaml.dump({ instance: "k2", adapter: "repo-data", target: ".", extensions: ["org-os-needs-offers"], portal: { people: "people.yaml" },
    publish: { base_url: "https://k2.example", types_opt_in: ["need"], claims: true, claim_publisher: PUBLISHER }, ...extra }));
  return dir;
};
const need = (text = "Seeds for the spring.") => ({ id: "n1", type: "need", title: "A need", public_use: "ok-with-caveat", maturity: "reviewed", subject: "seeds", category: "materials", text, status: "open", visibility: "public", contact_route: "ask the forum" });
const claim = (claimFor = "https://node-a.example") => ({ id: "c1", type: "organization", title: "Node A", public_use: "ok-with-caveat", maturity: "reviewed", url: "https://node-a.example", description: "A cooperative that farms oats.",
  claim_for: claimFor, claim_status: "claimed", claim_node_did: "did:plc:nodeaaaaaaaaaaaaaaaaaaaa", claim_checked_on: "2026-11-18", consent_atproto: "2026-11-19" });
const plain = (blurb = "Oats and rye.") => ({ id: "o1", type: "organization", title: "Node B", public_use: "ok-with-caveat", maturity: "reviewed", url: "https://node-b.example", blurb });
const item = (schema, object) => ({ schema, ref: `data/kb/${schema}.yaml#${object.id}`, object });
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

test("the static surface and the AT record write exactly publicRecordOf's view (a need, a claim)", async () => {
  const dir = instance(); const config = loadKmsConfig(dir);
  for (const [schema, object] of [["need", need()], ["organization", claim()]]) {
    const view = publicRecordOf(object, { schema, publisher: PUBLISHER, stewards: { named: [], people: [] } }).view;
    if (schema === "need") assert.equal("contact_route" in view, false, "a gated pack's field list keeps it home");
    const out = mkdtempSync(join(tmpdir(), "k2-surface-"));
    await writeStaticSurface({ finder: null, dir: out, items: [item(schema, object)], manifest: { version: 1, objects: {} }, config });
    const written = JSON.parse(readFileSync(join(out, "public", "api", schema, `${object.id}.json`), "utf8"));
    assert.deepEqual(without(written, ["@context", "atUri", "cid"]), view, `${schema}: the static surface`);
    const p = planPublish({ items: [item(schema, object)], manifest: { version: 1, objects: {} }, did: "did:plc:me", authority: "k2.example.kb", publishClaims: true, claimPublisher: PUBLISHER });
    assert.equal(p.ok, true, JSON.stringify(p.errors));
    assert.deepEqual(without(p.create[0].record, ["$type"]), view, `${schema}: the AT record`);
  }
});

const kept = async (dir, objects) => {
  const config = loadKmsConfig(dir);
  const sel = await selectPublic({ dir, config, all: objects.map(([s, o]) => item(s, o)) });
  return Object.fromEntries((sel.kept ?? []).map((k) => [k.slug, k.reason]));
};
test("a listed name in a claim field, a pack field and a configured field keeps the entry back; none: nothing kept", async () => {
  const dir = instance({ atproto: { standard_site: { fields: { organization: { description: "blurb" } } } } });
  const named = await kept(dir, [["organization", claim("https://node-a.example/marisol-quintero")], ["need", need("Asked by Marisol Quintero.")], ["organization", plain("With Marisol Quintero.")]]);
  assert.deepEqual(named, { c1: KEPT_NAMED, n1: KEPT_NAMED, o1: KEPT_NAMED });
  assert.deepEqual(await kept(dir, [["organization", claim()], ["need", need()], ["organization", plain()]]), {});
  assert.ok(fw.publicView(plain(), { schema: "organization" }).blurb === undefined, "the configured field is no declared field: only the configured keep carries it");
});
