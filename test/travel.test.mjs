import { test } from "node:test";
import assert from "node:assert/strict";
import { METHODS, HEX_TERRAIN, SCENE_WEATHER, WEATHER, dailyHexes, dailySupply, hexesThrough, isLaden, pxPerHex, pathLength, pointAt, sceneWeatherModifier, subpath, terrainModifier } from "../module/helpers/travel.mjs";

test("travel: a day's hexes are the method's speed on that road (p.287)", () => {
  assert.equal(dailyHexes({ method: "foot", road: "offRoad" }), 3);
  assert.equal(dailyHexes({ method: "foot", road: "dirtRoad" }), 4);
  assert.equal(dailyHexes({ method: "lightMount", road: "stoneRoad" }), 7);
  assert.equal(dailyHexes({ method: "heavyCart", road: "dirtRoad" }), 2);
  assert.equal(dailyHexes({ method: "mountRelay", road: "stoneRoad" }), 12);
});

test("travel: pushing it is a hex faster, slow a hex slower (p.286); weather and terrain slow it (p.292)", () => {
  assert.equal(dailyHexes({ method: "foot", road: "dirtRoad", pace: "fast" }), 5);
  assert.equal(dailyHexes({ method: "foot", road: "dirtRoad", pace: "slow" }), 3);
  assert.equal(dailyHexes({ method: "foot", road: "dirtRoad", weather: -1 }), 3, "rain");
  assert.equal(dailyHexes({ method: "foot", road: "offRoad", weather: -1, terrain: -2 }), 0, "rain in a jungle: stuck");
  assert.equal(dailyHexes({ method: "heavyCart", road: "offRoad", terrain: -3 }), 0, "never below 0");
});

test("travel: a laden wagon or heavy cart moves at half speed, rounded up (p.297); a mount isn't a cart", () => {
  assert.ok(isLaden("wagon", 41));
  assert.ok(!isLaden("wagon", 40));
  assert.ok(!isLaden("lightMount", 12));
  assert.equal(dailyHexes({ method: "wagon", road: "stoneRoad", supply: 45 }), 3, "5 halved, rounded up");
});

test("travel: a day eats 1 food and 1 water, as much again for each set of mounts, one more pushing it, no water by fresh water (p.288)", () => {
  assert.deepEqual(dailySupply({ method: "foot" }), { food: 1, water: 1 });
  assert.deepEqual(dailySupply({ method: "lightMount" }), { food: 2, water: 2 });
  assert.deepEqual(dailySupply({ method: "wagon", pace: "fast" }), { food: 3, water: 3 });
  assert.deepEqual(dailySupply({ method: "foot", freshWater: true }), { food: 1, water: 0 });
  assert.equal(METHODS.foot.maxSupply, 5);
});

test("travel: a 4 km hex in canvas pixels, from the scene's grid", () => {
  assert.ok(Math.abs(pxPerHex({ size: 100, distance: 50, units: "km" }) - 8) < 1e-9);
  assert.ok(Math.abs(pxPerHex({ size: 100, distance: 31.07, units: "mi" }) - 8) < 0.01);
  assert.equal(pxPerHex({ size: 100, distance: 5, units: "ft" }), 100, "a grid space is a hex");
});

test("travel: a stretch of a route between two distances along it", () => {
  const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  assert.equal(pathLength(route), 20);
  assert.deepEqual(pointAt(route, 15), { x: 10, y: 5 });
  assert.deepEqual(subpath(route, 5, 15), [{ x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }], "keeps the corner");
  assert.deepEqual(subpath(route, 2, 6), [{ x: 2, y: 0 }, { x: 6, y: 0 }]);
  assert.deepEqual(pointAt(route, 99), { x: 10, y: 10 }, "past the end is the end");
});

test("terrain read off the map: the slowest terrain entered sets the day's speed (p.285)", () => {
  assert.deepEqual(hexesThrough(4, [0, 0, 0, 0]), { hexes: 4, worst: 0, stoppedBy: null }, "open ground all day");
  assert.deepEqual(hexesThrough(4, [0, -1, 0, 0]), { hexes: 3, worst: -1, stoppedBy: 3 }, "hills on the way: a hex fewer");
  assert.deepEqual(hexesThrough(4, [-1, -1, -1, -1]), { hexes: 3, worst: -1, stoppedBy: 3 }, "the same as choosing Hills by hand");
  assert.deepEqual(hexesThrough(4, [-2, -2, -2]), { hexes: 2, worst: -2, stoppedBy: 2 });
  assert.deepEqual(hexesThrough(4, []), { hexes: 4, worst: 0, stoppedBy: null }, "nothing painted ahead is open ground");
});

test("terrain read off the map: the party stops at the edge of what it has no day left for", () => {
  assert.deepEqual(hexesThrough(4, [0, 0, -3, 0]), { hexes: 2, worst: 0, stoppedBy: 2 }, "two open hexes, then the swamp's edge");
  assert.deepEqual(hexesThrough(4, [-3, 0, 0]), { hexes: 1, worst: -3, stoppedBy: 1 }, "from there, one hex a day through it");
  assert.deepEqual(hexesThrough(4, [0, 0, 0, -3]), { hexes: 3, worst: 0, stoppedBy: 3 }, "a swamp at the end of the day isn't entered");
  assert.deepEqual(hexesThrough(3, [-3]), { hexes: 0, worst: 0, stoppedBy: 0 }, "stuck: on foot off roads, a swamp can't be entered");
  assert.deepEqual(hexesThrough(0, [0]), { hexes: 0, worst: 0, stoppedBy: null }, "no speed to begin with");
});

test("every hex terrain slows a day by what the book's table says", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(HEX_TERRAIN).map(([k, t]) => [k, t.modifier])),
    { open: 0, hills: -1, forest: -1, jungle: -2, mountains: -2, swamp: -3 });
  assert.equal(terrainModifier(""), 0);
  assert.equal(terrainModifier("lava"), 0, "a terrain it doesn't know slows nothing");
  assert.equal(terrainModifier("swamp"), -3);
});

test("sceneWeatherModifier: Foundry's weather effects by the book's table (p.291); a module's own is the GM's to judge", () => {
  assert.deepEqual(['', 'leaves', 'fog', 'rain', 'rainStorm', 'snow', 'blizzard'].map(sceneWeatherModifier), [0, 0, -1, -1, -2, -2, -3]);
  assert.equal(sceneWeatherModifier(null), 0);
  assert.equal(sceneWeatherModifier(undefined), 0);
  assert.equal(sceneWeatherModifier('acidRain'), null);
  for (const effect of Object.keys(SCENE_WEATHER)) assert.ok(String(sceneWeatherModifier(effect)) in WEATHER, `${effect}: a weather the ledger lists`);
});
