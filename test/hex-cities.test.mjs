import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerCityStat, unregisterCityStat, cityStats, isCity, cityList, citiesAt, cityContext, resolveCity, resolveCities }
  from "../module/helpers/hex-cities.mjs";
import { registerBuildingType, unregisterBuildingType, buildingTypes } from "../module/helpers/hex-buildings.mjs";
import { registerHexProperty, unregisterHexProperty, hexProperties, resolveHexes, mapContext, offsetKey } from "../module/helpers/hexmap.mjs";

afterEach(() => {
  for (const s of cityStats()) unregisterCityStat(s.key);
  for (const t of buildingTypes()) unregisterBuildingType(t.key);
  for (const p of hexProperties()) unregisterHexProperty(p.key);
});

const types = () => {
  registerBuildingType("city", { city: true });
  registerBuildingType("town", { city: true });
  registerBuildingType("mine");
};
const map = (hexes, buildings) => ({ ids: Object.fromEntries(Object.entries(hexes).map(([id, h]) => [offsetKey(h), id])), hexes, buildings, roads: {} });
const hex = (i, j, base = {}) => ({ i, j, base, pins: {} });

test("hex cities: stats are registered like hex properties, apart from them", () => {
  registerCityStat("pop", { label: "Pop", min: 0, step: 1 });
  registerCityStat("food", { label: "Food" });
  registerCityStat("walls", { type: "boolean", order: -1 });
  assert.deepEqual(cityStats().map((s) => [s.key, s.type, s.base]), [["walls", "boolean", false], ["pop", "number", 0], ["food", "number", 0]]);
  assert.deepEqual(hexProperties(), [], "the hexes' registry is its own");
  assert.throws(() => registerCityStat("pop.total"), /city stat key "pop.total" must be a plain word/);
});

test("hex cities: a city is a building of a city type; its data is on the building", () => {
  types();
  const m = map({ h1: hex(1, 1), h2: hex(2, 2) }, {
    b1: { hex: "h1", type: "city", name: "Kish", hidden: false, city: { base: { pop: 1200 }, pins: { food: 5 }, location: "loc1" } },
    b2: { hex: "h1", type: "mine", name: "Deepdelve", hidden: false, city: { base: { pop: 9 } } }, // a city once: kept, unread
    b3: { hex: "h2", type: "town", name: "", hidden: true },
    b4: { hex: "h2", type: "tower", name: "Old Watch", hidden: false }, // a type no longer registered
  });
  assert.equal(isCity(m.buildings.b1), true);
  assert.equal(isCity(m.buildings.b2), false);
  assert.equal(isCity(m.buildings.b4), false);
  assert.deepEqual(cityList(m), [
    { id: "b1", hex: "h1", type: "city", name: "Kish", hidden: false, location: "loc1", base: { pop: 1200 }, pins: { food: 5 } },
    { id: "b3", hex: "h2", type: "town", name: "", hidden: true, location: "", base: {}, pins: {} },
  ]);
  assert.deepEqual(citiesAt(m, "loc1").map((c) => c.id), ["b1"]);
  assert.deepEqual(citiesAt(m, ""), [], "no Location, no cities");
  assert.deepEqual(cityList({ ids: {}, hexes: {} }), [], "a map from before buildings has none");
});

test("hex cities: a stat resolves to its base, its rule's value or its pin, and a rule that throws keeps the base", () => {
  types();
  registerCityStat("pop", { min: 0 });
  registerCityStat("food", { derive: ({ base, city }) => base + city.base.pop / 100 });
  registerCityStat("morale", { base: 3, derive: () => { throw new Error("no morale rule yet"); } });
  const city = cityList(map({ h1: hex(1, 1) }, { b1: { hex: "h1", type: "city", city: { base: { pop: 1200, food: 2 }, pins: { pop: 900 } } } }))[0];
  const r = resolveCity(city);
  assert.deepEqual(r.pop, { base: 1200, stored: true, derived: 1200, pinned: true, pin: 900, value: 900, error: null });
  assert.equal(r.food.value, 14);
  assert.deepEqual([r.morale.value, r.morale.error], [3, "no morale rule yet"]);
});

test("hex cities: a stat's rule sees the hexes' values, resolved first, and looks around with the grid", () => {
  types();
  registerHexProperty("farmland", { min: 0 });
  // A hex's farmland doubles beside a river: a rule, so its value isn't its base.
  registerHexProperty("river", { type: "boolean" });
  registerHexProperty("yield", { derive: ({ hex }) => (hex.base.farmland ?? 0) * (hex.base.river ? 2 : 1) });
  // Food: the yield of the city's hex and the hexes beside it.
  registerCityStat("food", { derive: ({ hex, hexes, grid }) => {
    const near = new Set([hex, ...grid.neighbors(hex)].map(offsetKey));
    return hexes.filter((h) => near.has(offsetKey(h))).reduce((n, h) => n + h.values.yield, 0);
  } });
  const m = map({ h1: hex(0, 0, { farmland: 1 }), h2: hex(0, 1, { farmland: 2, river: true }), h3: hex(0, 5, { farmland: 9 }) },
    { b1: { hex: "h1", type: "city", name: "Kish" } });
  const grid = { neighbors: ({ i, j }) => [{ i, j: j - 1 }, { i, j: j + 1 }], distance: (a, b) => Math.abs(a.j - b.j) };
  const ctx = mapContext(m, { cities: cityList(m), grid });
  const hexes = resolveHexes(m, ctx);
  assert.equal(hexes.get("h2").yield.value, 4);
  assert.deepEqual(cityContext(m, ctx, hexes).hexes.find((h) => h.id === "h2").values, { farmland: 2, river: true, yield: 4 });
  const cities = resolveCities(m, ctx, hexes);
  assert.equal(cities.get("b1").food.value, 5, "1 from its own hex, 4 from the river hex beside it, none from far off");
});

test("hex cities: a hex's rule sees the cities as stored, with no stats derived yet", () => {
  types();
  registerCityStat("pop", { derive: () => 999 });
  registerHexProperty("crowded", { type: "boolean", derive: ({ hex, cities }) => cities.some((c) => c.hex === hex.id && (c.base.pop ?? 0) > 100) });
  const m = map({ h1: hex(0, 0), h2: hex(0, 1) }, {
    b1: { hex: "h1", type: "city", city: { base: { pop: 500 } } },
    b2: { hex: "h2", type: "city", city: { base: { pop: 50 } } },
  });
  const hexes = resolveHexes(m, mapContext(m, { cities: cityList(m) }));
  assert.equal(hexes.get("h1").crowded.value, true);
  assert.equal(hexes.get("h2").crowded.value, false, "its base, not the 999 its rule would derive");
});

test("hex cities: a city whose hex is gone still resolves, its rule given no hex", () => {
  types();
  registerCityStat("food", { derive: ({ hex, base }) => (hex ? base + 1 : base) });
  const m = map({}, { b1: { hex: "gone", type: "city", city: { base: { food: 3 } } } });
  const ctx = mapContext(m, { cities: cityList(m) });
  assert.equal(resolveCities(m, ctx, resolveHexes(m, ctx)).get("b1").food.value, 3);
});
