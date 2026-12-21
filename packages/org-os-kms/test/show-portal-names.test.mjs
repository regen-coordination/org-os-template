// HELD ENTRIES IN A PORTAL BUILD, RULED (p7D): the Hub hands a portal's own names.allow and names.deny to the one matcher
// for that portal's build; nothing else passes them (publish, export, bridge, articles).
import test from "node:test";
import assert from "node:assert/strict";
import { finderOf } from "../src/show.mjs";

const file = { people: [{ title: "Marisol Quintero" }], never: [] };
test("the portal's allow clears a listed name, and its deny is a word that never shows; none given, as before", () => {
  assert.equal(finderOf(file)("With Marisol Quintero."), true);
  assert.equal(finderOf(file, { allow: ["Marisol Quintero"] })("With Marisol Quintero."), false);
  assert.equal(finderOf(file)("Near Bluehollow."), false);
  assert.equal(finderOf(file, { deny: ["Bluehollow"] })("Near Bluehollow."), true);
  assert.equal(finderOf(file, {})("With Marisol Quintero."), true);
});
