import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mapStats, hasStats, statValues, shadeRange, shadeOf, shortNumber, statColumns, makeRoom } from "../module/helpers/hex-stats.mjs";
import { registerHexProperty, unregisterHexProperty, hexProperties, resolveHex } from "../module/helpers/hexmap.mjs";

afterEach(() => { for (const p of hexProperties()) unregisterHexProperty(p.key); });

const hex = (base = {}, pins = {}) => ({ id: "h", i: 1, j: 1, base, pins });

test("hex stats: a property shows on the map when its definition says how, and only a number does", () => {
  registerHexProperty("arable", { map: { icon: "fa-wheat-awn", color: "#a8e05f", shade: "#2f7d1f" } });
  registerHexProperty("note", { type: "string", map: { icon: "fa-note" } });
  registerHexProperty("secret");
  registerHexProperty("walls", { map: { icon: "fa-shield" }, order: -1 });
  registerHexProperty("bare", { map: {} });
  assert.deepEqual(mapStats(hexProperties()).map((d) => [d.key, d.map]), [
    ["walls", { icon: "fa-shield", color: "#ffffff", shade: null }],
    ["arable", { icon: "fa-wheat-awn", color: "#a8e05f", shade: "#2f7d1f" }],
  ]);
});

test("hex stats: a hex has stats when one was set or pinned, even to nothing, or a rule makes one", () => {
  registerHexProperty("arable", { map: { icon: "a" } });
  registerHexProperty("trade", { map: { icon: "b" }, derive: ({ hex: h, base }) => (h.road ? 3 : base) });
  registerHexProperty("owner", { type: "string" });
  const has = (h) => hasStats(mapStats(hexProperties()), resolveHex(h));
  assert.equal(has(hex()), false, "nothing set");
  assert.equal(has(hex({ owner: "red" })), false, "an owner isn't a stat on the map");
  assert.equal(has(hex({ arable: 0 })), true, "set to 0 is set");
  assert.equal(has(hex({}, { trade: 0 })), true, "pinned");
  assert.equal(has({ ...hex(), road: true }), true, "a rule's");
  assert.equal(hasStats(mapStats(hexProperties()), undefined), false);
});

test("hex stats: the values that count, for the stats asked for", () => {
  registerHexProperty("arable", { map: { icon: "a" } });
  registerHexProperty("trade", { map: { icon: "b" } });
  const r = resolveHex(hex({ arable: 2, trade: 1 }, { arable: 5 }));
  assert.deepEqual(statValues(mapStats(hexProperties()), r), [{ key: "arable", value: 5 }, { key: "trade", value: 1 }]);
});

test("hex stats: one stat is shaded from its least to its most", () => {
  assert.deepEqual(shadeRange({}, [2, 5, 3]), { min: 0, max: 5 }, "from 0, not from the lowest");
  assert.deepEqual(shadeRange({}, [-4, 2]), { min: -4, max: 2 });
  assert.deepEqual(shadeRange({ min: 1, max: 10 }, [2, 5]), { min: 1, max: 10 }, "the stat's own bounds");
  assert.deepEqual(shadeRange({}, []), { min: 0, max: 0 });
  assert.deepEqual([0, 2, 4, 9, -1].map((v) => shadeOf(v, { min: 0, max: 4 })), [0, 0.5, 1, 1, 0]);
  assert.equal(shadeOf(0, { min: 0, max: 0 }), 0, "every hex at 0: the palest, not NaN");
});

test("hex stats: numbers are short enough for a hex", () => {
  assert.deepEqual([0, 7, 2.25, 999, 1200, 45000, -1500].map((v) => shortNumber(v)), ["0", "7", "2.3", "999", "1.2K", "45K", "-1.5K"]);
});

test("hex stats: side by side about the middle, closer when there are many", () => {
  assert.deepEqual(statColumns(3, 29, 87), { gap: 29, at: [-29, 0, 29] });
  assert.deepEqual(statColumns(1, 29, 87), { gap: 29, at: [0] });
  assert.deepEqual(statColumns(0, 29, 87).at, []);
  const six = statColumns(6, 29, 87);
  assert.equal(six.gap, 14.5);
  assert.equal(six.at.at(-1) - six.at[0] + six.gap, 87, "never wider than the hex has room for");
});

test("hex stats: the more buildings a hex has, the smaller they're drawn to make room", () => {
  const rooms = [1, 2, 3, 6].map(makeRoom);
  for (let k = 1; k < rooms.length; k++) {
    assert.ok(rooms[k].scale <= rooms[k - 1].scale);
    assert.ok(rooms[k].down >= rooms[k - 1].down);
  }
});
