// Lead B (p7D, 'THE MATCHER AT e9588955'): mayShow hands the finder as it was given. A caller that forgot the show context,
// or a context without a finder, gets the show rule's own refusal, never 'names read elsewhere'. A caller that means no
// names were read says null.
import test from "node:test";
import assert from "node:assert/strict";
import { mayShow } from "../src/show.mjs";

const entry = { title: "With Marisol Quintero" };

test("mayShow without a context throws, never passes", () => {
  assert.throws(() => mayShow(entry, undefined, entry), /finder/);
});

test("mayShow with a context that names no finder throws, never passes", () => {
  assert.throws(() => mayShow(entry, {}, entry), /finder/);
  assert.throws(() => mayShow(entry, { leaveOff: null }, entry), /finder/);
});

test("a context that says null passes names, and still asks the rest", () => {
  assert.equal(mayShow(entry, { finder: null }, entry), null);
  assert.notEqual(mayShow({ title: "A 50,000 EUR grant" }, { finder: null }), null);
});
