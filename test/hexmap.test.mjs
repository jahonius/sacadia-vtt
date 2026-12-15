import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerHexProperty, unregisterHexProperty, hexProperties, coerce, offsetKey, parseOffsetKey, emptyHexMap, resolveHex,
  resolveHexes, placeHexUpdate, remapHexes, territories, mapStarted } from "../module/helpers/hexmap.mjs";

// Each test registers what it needs; clear the registry after it.
afterEach(() => { for (const p of hexProperties()) unregisterHexProperty(p.key); });

const map = (hexes) => ({ ids: Object.fromEntries(Object.entries(hexes).map(([id, h]) => [offsetKey(h), id])), hexes });

test("hexmap: a property is registered with a type and a base, in registration order unless told otherwise", () => {
  registerHexProperty("arableCap", { label: "Arable cap", min: 0 });
  registerHexProperty("note", { type: "string" });
  registerHexProperty("coastal", { type: "boolean", order: -1 });
  assert.deepEqual(hexProperties().map((p) => [p.key, p.type, p.base]), [["coastal", "boolean", false], ["arableCap", "number", 0], ["note", "string", ""]]);
  // Registering again replaces it and keeps its place.
  registerHexProperty("arableCap", { base: 2 });
  assert.deepEqual(hexProperties().map((p) => p.key), ["coastal", "arableCap", "note"]);
  assert.equal(hexProperties()[1].base, 2);
});

test("hexmap: a property key must be a plain word, as it's a key in the scene's flags", () => {
  assert.throws(() => registerHexProperty("trade.access"), /plain word/);
  assert.throws(() => registerHexProperty("1st"), /plain word/);
  assert.throws(() => registerHexProperty("x", { type: "date" }), /unknown type/);
});

test("hexmap: values from a form are coerced to the property's type, numbers kept in range", () => {
  const n = registerHexProperty("defense", { min: 0, max: 5, base: 1 });
  assert.equal(coerce(n, "3"), 3);
  assert.equal(coerce(n, "9"), 5);
  assert.equal(coerce(n, "-2"), 0);
  assert.equal(coerce(n, ""), 1, "an empty field is the base");
  assert.equal(coerce(n, "lots"), 1);
  const b = registerHexProperty("coastal", { type: "boolean" });
  assert.equal(coerce(b, "on"), true);
  assert.equal(coerce(b, undefined), false);
});

test("hexmap: a cell's key round-trips, negative offsets included", () => {
  assert.equal(offsetKey({ i: 3, j: -1 }), "3_-1");
  assert.deepEqual(parseOffsetKey("3_-1"), { i: 3, j: -1 });
  assert.equal(parseOffsetKey("nonsense"), null);
});

test("hexmap: a hex resolves base, derived and pin; the pin is the value that counts", () => {
  registerHexProperty("arableCap", { base: 1 });
  registerHexProperty("tradeAccess", { derive: ({ base }) => base + 2 });
  const blank = resolveHex({ i: 0, j: 0 });
  assert.deepEqual(blank.arableCap, { base: 1, stored: false, derived: 1, pinned: false, pin: null, value: 1, error: null });
  assert.equal(blank.tradeAccess.derived, 2, "a rule runs for a cell with no data too");
  const set = resolveHex({ i: 0, j: 0, base: { arableCap: 4, tradeAccess: 1 }, pins: { tradeAccess: 9 } });
  assert.equal(set.arableCap.value, 4);
  assert.deepEqual([set.tradeAccess.base, set.tradeAccess.derived, set.tradeAccess.pinned, set.tradeAccess.value], [1, 3, true, 9]);
});

test("hexmap: a rule sees the whole map, roads and cities; one that throws keeps the base and says why", () => {
  // Trade access: one per neighbouring hex with data, plus one per road touching it (roads arrive in phase 4).
  registerHexProperty("tradeAccess", {
    derive: ({ hex, hexes, roads }) => hexes.filter((h) => h.id !== hex.id && Math.abs(h.i - hex.i) <= 1 && Math.abs(h.j - hex.j) <= 1).length
      + roads.filter((r) => r.hexes.includes(hex.id)).length,
  });
  registerHexProperty("broken", { base: 7, derive: () => { throw new Error("no rule yet"); } });
  const m = map({ a: { i: 0, j: 0, base: {}, pins: {} }, b: { i: 0, j: 1, base: {}, pins: {} }, c: { i: 5, j: 5, base: {}, pins: {} } });
  const r = resolveHexes(m, { roads: [{ hexes: ["a", "c"] }], cities: [] });
  assert.deepEqual(["a", "b", "c"].map((id) => r.get(id).tradeAccess.value), [2, 1, 1]);
  assert.deepEqual([r.get("a").broken.value, r.get("a").broken.error], [7, "no rule yet"]);
});

test("hexmap: placing a hex mints its record once; a cell with one already is left alone", () => {
  const m = emptyHexMap();
  assert.deepEqual(placeHexUpdate(m, { i: 2, j: 3 }, "abc"), { "ids.2_3": "abc", "hexes.abc": { i: 2, j: 3, base: {}, pins: {} } });
  m.ids["2_3"] = "abc";
  assert.equal(placeHexUpdate(m, { i: 2, j: 3 }, "xyz"), null);
});

test("hexmap: a re-grid re-places hexes by their old centres and keeps every hex's data", () => {
  const m = map({ a: { i: 0, j: 0, base: { x: 1 }, pins: {} }, b: { i: 0, j: 1, base: {}, pins: {} }, c: { i: 4, j: 4, base: {}, pins: {} } });
  m.hexes.d = { i: null, j: null, base: { x: 2 }, pins: {} }; // already unplaced
  // Old cells are 100px; the new grid halves the scale, so (0,0)→(0,0), (0,1)→(0,0) too, (4,4)→(2,2).
  const oldCenter = ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 });
  const newOffset = ({ x, y }) => ({ i: Math.floor(y / 200), j: Math.floor(x / 200) });
  const { ids, moved, unplaced } = remapHexes(m, oldCenter, newOffset);
  assert.deepEqual(ids, { "0_0": "a", "2_2": "c" });
  assert.deepEqual(moved, { a: { i: 0, j: 0 }, c: { i: 2, j: 2 } });
  assert.deepEqual(unplaced.sort(), ["b", "d"], "b lost its cell to a; d stays unplaced");
  assert.equal(m.hexes.a.base.x, 1, "remapping only reports; the data is untouched");
});

test("hexmap: a string property can offer choices, asked afresh each time; other types can't", () => {
  let factions = [{ value: "red", label: "Red Hand", color: "#c03030" }];
  registerHexProperty("owner", { type: "string", choices: () => factions });
  registerHexProperty("arableCap", { choices: () => [{ value: "1", label: "one" }] });
  const [owner, cap] = ["owner", "arableCap"].map((k) => hexProperties().find((p) => p.key === k));
  assert.deepEqual(owner.choices(), factions);
  factions = [...factions, { value: "blue", label: "Blue Lantern" }];
  assert.equal(owner.choices().length, 2);
  assert.equal(cap.choices, null, "a number takes no choices");
  assert.equal(coerce(owner, "red"), "red", "the value is kept as it is (a choice gone since stays readable)");
});

test("hexmap: territories group the placed hexes by the value that counts, pins included", () => {
  registerHexProperty("owner", { type: "string" });
  const m = map({
    a: { i: 0, j: 0, base: { owner: "red" }, pins: {} },
    b: { i: 0, j: 1, base: { owner: "red" }, pins: {} },
    c: { i: 1, j: 0, base: { owner: "red" }, pins: { owner: "blue" } }, // the pin wins
    d: { i: 1, j: 1, base: {}, pins: {} }, // no owner
    e: { i: 2, j: 2, base: { owner: "" }, pins: {} }, // cleared
  });
  m.hexes.f = { i: null, j: null, base: { owner: "red" }, pins: {} }; // unplaced: no cell to color
  const t = territories(m, "owner");
  assert.deepEqual([...t.keys()], ["red", "blue"]);
  assert.deepEqual(t.get("red").map((h) => h.id), ["a", "b"]);
  assert.deepEqual(t.get("blue").map((h) => [h.id, h.i, h.j]), [["c", 1, 0]]);
  assert.equal(territories(m, "nothing").size, 0, "an unregistered property has no territories");
});

test("a map is started once a hex is placed, and not before", () => {
  assert.equal(mapStarted(undefined), false);
  assert.equal(mapStarted(emptyHexMap()), false);
  assert.equal(mapStarted({ grid: { size: 120 }, ids: {} }), false, "a grid chosen is not a map yet");
  assert.equal(mapStarted({ ...emptyHexMap(), hexes: { h1: { base: {} } } }), true);
});
