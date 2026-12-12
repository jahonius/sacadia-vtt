import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerTownshipStat, unregisterTownshipStat, townshipStats, townshipList, townshipsWith, townshipsOf, changeHexes,
  resolveTownships } from "../module/helpers/hex-townships.mjs";
import { registerCityStat, unregisterCityStat, cityStats, cityList, resolveCities } from "../module/helpers/hex-cities.mjs";
import { registerBuildingType, unregisterBuildingType, buildingTypes } from "../module/helpers/hex-buildings.mjs";
import { registerHexProperty, unregisterHexProperty, hexProperties, resolveHexes, mapContext, offsetKey } from "../module/helpers/hexmap.mjs";

afterEach(() => {
  for (const s of townshipStats()) unregisterTownshipStat(s.key);
  for (const s of cityStats()) unregisterCityStat(s.key);
  for (const t of buildingTypes()) unregisterBuildingType(t.key);
  for (const p of hexProperties()) unregisterHexProperty(p.key);
});

const hex = (i, j, base = {}) => ({ i, j, base, pins: {} });
const mapOf = (hexes, rest = {}) => ({ ids: Object.fromEntries(Object.entries(hexes).filter(([, h]) => h.i != null).map(([id, h]) => [offsetKey(h), id])),
  hexes, buildings: {}, roads: {}, townships: {}, ...rest });
const resolveAll = (map, roads = []) => {
  const ctx = mapContext(map, { cities: cityList(map), townships: townshipList(map), roads });
  const hexes = resolveHexes(map, ctx);
  return resolveTownships(map, ctx, hexes, resolveCities(map, ctx, hexes));
};

test("hex townships: stats are registered apart from the hexes' and the cities'", () => {
  registerTownshipStat("prosperity", { label: "Prosperity" });
  registerTownshipStat("complexity", { min: 0 });
  assert.deepEqual(townshipStats().map((s) => s.key), ["prosperity", "complexity"]);
  assert.deepEqual([hexProperties(), cityStats()], [[], []]);
  assert.throws(() => registerTownshipStat("pros.perity"), /township stat key "pros.perity" must be a plain word/);
});

test("hex townships: the list, the townships a hex is in, and those an organization runs", () => {
  const map = mapOf({ h1: hex(0, 0), h2: hex(0, 1) }, { townships: {
    t1: { name: "Red Hand", faction: "red", hexes: ["h1", "h2"], base: { prosperity: 2 } },
    t2: { name: "The Marches", hexes: ["h2"], pins: { complexity: 4 } },
  } });
  assert.deepEqual(townshipList(map), [
    { id: "t1", name: "Red Hand", faction: "red", hexes: ["h1", "h2"], base: { prosperity: 2 }, pins: {} },
    { id: "t2", name: "The Marches", faction: "", hexes: ["h2"], base: {}, pins: { complexity: 4 } },
  ]);
  assert.deepEqual(townshipsWith(map, "h2").map((t) => t.id), ["t1", "t2"], "two townships may share a hex");
  assert.deepEqual(townshipsWith(map, "h1").map((t) => t.id), ["t1"]);
  assert.deepEqual(townshipsWith(map, null), []);
  assert.deepEqual(townshipsOf(map, "red").map((t) => t.id), ["t1"]);
  assert.deepEqual(townshipsOf(map, ""), [], "no organization runs none");
  assert.deepEqual(townshipList({ ids: {}, hexes: {} }), [], "a map from before townships has none");
});

test("hex townships: hexes added and taken out, each once, keeping their order", () => {
  assert.deepEqual(changeHexes(["h1", "h2"], { add: ["h3", "h1"], remove: ["h2"] }), ["h1", "h3"]);
  assert.deepEqual(changeHexes([], { add: ["h1", "h1"] }), ["h1"]);
  assert.deepEqual(changeHexes(["h1"]), ["h1"]);
});

test("hex townships: a stat's rule sees what's in its hexes, resolved, and the whole map apart", () => {
  registerBuildingType("city", { city: true });
  registerBuildingType("mine");
  registerHexProperty("arable", { derive: ({ hex: h }) => (h.base.fields ?? 0) * 2 });
  registerCityStat("pop", { min: 0 });
  // Prosperity: the farmland's value of its hexes plus each of its cities' Pop in hundreds.
  registerTownshipStat("prosperity", { derive: ({ hexes, cities }) => hexes.reduce((n, h) => n + h.values.arable, 0)
    + cities.reduce((n, c) => n + c.values.pop / 100, 0) });
  // Complexity: its buildings and the roads that cross it, and how many townships the map has.
  registerTownshipStat("complexity", { derive: ({ buildings, roads, map: whole }) => buildings.length + roads.length + whole.townships.length * 10 });
  const map = mapOf({ h1: hex(0, 0, { fields: 1 }), h2: hex(0, 1, { fields: 2 }), h3: hex(0, 5, { fields: 9 }), h4: hex(null, null, { fields: 50 }) }, {
    buildings: { b1: { hex: "h1", type: "city", city: { base: { pop: 300 } } }, b2: { hex: "h3", type: "city", city: { base: { pop: 900 } } },
      b3: { hex: "h2", type: "mine" } },
    townships: { t1: { name: "Near", hexes: ["h1", "h2", "h4"] }, t2: { name: "Far", hexes: ["h3"] } },
  });
  const roads = [{ id: "r1", from: "b1", to: "b3", cells: [{ i: 0, j: 0 }, { i: 0, j: 1 }] }, { id: "r2", from: "b1", to: "b2", cells: [{ i: 0, j: 0 }, { i: 0, j: 5 }] }];
  const r = resolveAll(map, roads);
  assert.equal(r.get("t1").prosperity.value, 2 * 1 + 2 * 2 + 2 * 50 + 3, "its hexes' values (one unplaced counts), and its city's Pop");
  assert.equal(r.get("t2").prosperity.value, 18 + 9);
  assert.equal(r.get("t1").complexity.value, 2 + 2 + 20, "two buildings, two roads through it, two townships on the map");
  assert.equal(r.get("t2").complexity.value, 1 + 1 + 20);
});

test("hex townships: base, rule and pin resolve as they do for hexes, and a rule that throws keeps the base", () => {
  registerTownshipStat("prosperity", { derive: ({ base, township }) => base + township.hexes.length });
  registerTownshipStat("complexity", { base: 1, derive: () => { throw new Error("not decided"); } });
  const map = mapOf({ h1: hex(0, 0) }, { townships: { t1: { hexes: ["h1"], base: { prosperity: 3 }, pins: { complexity: 7 } } } });
  const r = resolveAll(map).get("t1");
  assert.deepEqual([r.prosperity.base, r.prosperity.derived, r.prosperity.value], [3, 4, 4]);
  assert.deepEqual([r.complexity.base, r.complexity.value, r.complexity.error], [1, 7, "not decided"]);
});

test("hex townships: the hexes' and cities' rules see townships as stored", () => {
  registerBuildingType("city", { city: true });
  registerHexProperty("governed", { type: "boolean", derive: ({ hex: h, townships }) => townships.some((t) => t.hexes.includes(h.id)) });
  registerCityStat("order", { derive: ({ city, townships }) => townships.filter((t) => t.hexes.includes(city.hex)).length });
  const map = mapOf({ h1: hex(0, 0), h2: hex(0, 1) }, {
    buildings: { b1: { hex: "h1", type: "city" } }, townships: { t1: { name: "Near", hexes: ["h1"] } },
  });
  const ctx = mapContext(map, { cities: cityList(map), townships: townshipList(map) });
  const hexes = resolveHexes(map, ctx);
  assert.equal(hexes.get("h1").governed.value, true);
  assert.equal(hexes.get("h2").governed.value, false);
  assert.equal(resolveCities(map, ctx, hexes).get("b1").order.value, 1);
});
