import { test } from "node:test";
import assert from "node:assert/strict";
import { roadList, roadsOf, cleanRoad, roadCourse, roadCourses, crosses, dashes } from "../module/helpers/hex-roads.mjs";

// A square-ish test grid: the line through the stops steps one cell at a time, columns first.
const pathOf = (stops) => {
  const out = [{ ...stops[0] }];
  for (let k = 1; k < stops.length; k++) {
    let { i, j } = stops[k - 1];
    const to = stops[k];
    while (j !== to.j) { j += Math.sign(to.j - j); out.push({ i, j }); }
    while (i !== to.i) { i += Math.sign(to.i - i); out.push({ i, j }); }
  }
  return out;
};

const map = () => ({
  ids: { "0_0": "ha", "0_4": "hb", "2_2": "hw", "0_2": "hm" },
  hexes: { ha: { i: 0, j: 0, base: {}, pins: {} }, hb: { i: 0, j: 4, base: {}, pins: {} }, hw: { i: 2, j: 2, base: {}, pins: {} },
    hm: { i: 0, j: 2, base: {}, pins: {} }, gone: { i: null, j: null, base: {}, pins: {} } },
  buildings: { mine: { hex: "ha", type: "mine" }, city: { hex: "hb", type: "city" }, lost: { hex: "gone", type: "city" } },
  roads: {
    r1: { from: "mine", to: "city", via: [] },
    r2: { from: "mine", to: "city", via: ["hw"] },
    r3: { from: "mine", to: "lost", via: [] },
  },
});

test("hex roads: the list keeps its order, and a building's roads are those with it at an end", () => {
  assert.deepEqual(roadList(map()).map((r) => r.id), ["r1", "r2", "r3"]);
  assert.deepEqual(roadsOf(map(), "city").map((r) => r.id), ["r1", "r2"]);
  assert.deepEqual(roadsOf(map(), "lost").map((r) => r.id), ["r3"]);
  assert.deepEqual(roadList({ ids: {}, hexes: {} }), [], "a map from before roads has none");
});

test("hex roads: a road joins two different buildings of the map, through hexes of it", () => {
  assert.deepEqual(cleanRoad(map(), { from: "mine", to: "city", via: ["hw"] }), { from: "mine", to: "city", via: ["hw"] });
  assert.throws(() => cleanRoad(map(), { from: "mine", to: "mine" }), /joins two buildings/);
  assert.throws(() => cleanRoad(map(), { from: "mine", to: "tower" }), /no building "tower"/);
  assert.throws(() => cleanRoad(map(), { from: "mine", to: "city", via: ["nowhere"] }), /no hex "nowhere"/);
});

test("hex roads: a course runs through its stops and lists each cell it crosses once", () => {
  const m = map();
  const straight = roadCourse(m, roadList(m)[0], pathOf);
  assert.deepEqual(straight.cells, [0, 1, 2, 3, 4].map((j) => ({ i: 0, j })));
  assert.deepEqual(straight.hexes, ["ha", "hm", "hb"], "the crossed cells that have hex records");
  const bent = roadCourse(m, roadList(m)[1], pathOf);
  assert.deepEqual(bent.stops.map((s) => s.id), ["ha", "hw", "hb"]);
  assert.deepEqual(bent.cells, [{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 0, j: 2 }, { i: 1, j: 2 }, { i: 2, j: 2 }, { i: 2, j: 3 }, { i: 2, j: 4 },
    { i: 1, j: 4 }, { i: 0, j: 4 }]);
  assert.ok(crosses(bent, { i: 2, j: 3 }));
  assert.ok(!crosses(straight, { i: 2, j: 3 }));
});

test("hex roads: a road to a building without a cell can't be laid now; a waypoint without one is passed by", () => {
  const m = map();
  assert.equal(roadCourse(m, roadList(m)[2], pathOf), null);
  assert.deepEqual(roadCourses(m, pathOf).map((c) => c.id), ["r1", "r2"]);
  m.hexes.hw = { i: null, j: null, base: {}, pins: {} };
  assert.deepEqual(roadCourse(m, roadList(m)[1], pathOf).stops.map((s) => s.id), ["ha", "hb"], "straight on without it");
  delete m.buildings.city;
  assert.equal(roadCourse(m, roadList(m)[0], pathOf), null, "an end gone");
});

test("hex roads: dashes run on across corners, a set length with gaps between", () => {
  assert.deepEqual(dashes([{ x: 0, y: 0 }, { x: 25, y: 0 }], 10, 5), [
    [{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 15, y: 0 }, { x: 25, y: 0 }]]);
  // A dash that meets a corner bends with it.
  const bent = dashes([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 10 }], 10, 5);
  assert.deepEqual(bent[0], [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }]);
  assert.deepEqual(bent[1], [{ x: 6, y: 9 }, { x: 6, y: 10 }]);
  assert.deepEqual(dashes([{ x: 0, y: 0 }], 10, 5), [], "a single point draws nothing");
});
