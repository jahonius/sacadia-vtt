import { test } from "node:test";
import assert from "node:assert/strict";
import { roadList, roadsOf, cleanRoad, roadCourse, roadCourses, crosses, dashes, bendAt, smoothPath, BEND_SNAP } from "../module/helpers/hex-roads.mjs";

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

test("hex roads: a waypoint sits where it was put in its hex, tidied; near the middle is the middle", () => {
  assert.deepEqual(bendAt(0.31234, -0.2), [0.312, -0.2]);
  assert.deepEqual(bendAt(0.9, -3), [0.5, -0.5], "never outside the hex");
  assert.deepEqual(bendAt(0.03, 0.03), [0, 0], "close enough to the middle");
  assert.deepEqual(bendAt(BEND_SNAP, 0), [BEND_SNAP, 0]);
  assert.deepEqual(bendAt(undefined, "x"), [0, 0]);
});

test("hex roads: a road keeps where its waypoints sit, one for each, and nothing when they are all in the middle", () => {
  const m = map();
  assert.deepEqual(cleanRoad(m, { from: "mine", to: "city", via: ["hm", "hw"], at: [[0.2, -0.1], [0.01, 0]] }),
    { from: "mine", to: "city", via: ["hm", "hw"], at: [[0.2, -0.1], [0, 0]] });
  assert.deepEqual(cleanRoad(m, { from: "mine", to: "city", via: ["hw"], at: [[0.02, 0.01]] }), { from: "mine", to: "city", via: ["hw"] });
  assert.deepEqual(cleanRoad(m, { from: "mine", to: "city", via: ["hm", "hw"], at: [[0.3, 0.3]] }).at, [[0.3, 0.3], [0, 0]], "one short: the rest in the middle");
  m.roads.r4 = { from: "mine", to: "city", via: ["hm", "hw"], at: [[0.2, -0.1], [0, 0.25]] };
  const listed = roadList(m).find((r) => r.id === "r4");
  assert.deepEqual(listed.at, [[0.2, -0.1], [0, 0.25]]);
  listed.at[0][0] = 9;
  assert.equal(m.roads.r4.at[0][0], 0.2, "a copy");
  assert.equal("at" in roadList(m)[0], false, "an old road has none");
});

test("hex roads: a course's stops say where they sit, each its own, also when a waypoint before them has no cell", () => {
  const m = map();
  m.hexes.hx = { i: 1, j: 1, base: {}, pins: {} };
  m.ids["1_1"] = "hx";
  m.roads.r4 = { from: "mine", to: "city", via: ["hx", "hm", "hw"], at: [[0.4, 0.4], [0, 0], [0, 0.25]] };
  const road = () => roadList(m).find((r) => r.id === "r4");
  assert.deepEqual(roadCourse(m, road(), pathOf).stops, [{ id: "ha", i: 0, j: 0 }, { id: "hx", i: 1, j: 1, at: [0.4, 0.4] }, { id: "hm", i: 0, j: 2 },
    { id: "hw", i: 2, j: 2, at: [0, 0.25] }, { id: "hb", i: 0, j: 4 }]);
  m.hexes.hx = { i: null, j: null, base: {}, pins: {} };
  assert.deepEqual(roadCourse(m, road(), pathOf).stops.slice(1, -1), [{ id: "hm", i: 0, j: 2 }, { id: "hw", i: 2, j: 2, at: [0, 0.25] }]);
});

test("hex roads: the curve passes through every point, turns without corners, and two points stay a straight line", () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  assert.deepEqual(smoothPath(line), line);
  assert.deepEqual(smoothPath([{ x: 5, y: 5 }]), [{ x: 5, y: 5 }]);
  // A right angle, with one leg twice the other.
  const corner = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }];
  const curve = smoothPath(corner, 8);
  assert.deepEqual(curve[0], corner[0]);
  assert.deepEqual(curve.at(-1), corner[2]);
  for (const p of corner) assert.ok(curve.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9), `through ${p.x},${p.y}`);
  const turns = [];
  for (let k = 2; k < curve.length; k++) {
    const a = Math.atan2(curve[k - 1].y - curve[k - 2].y, curve[k - 1].x - curve[k - 2].x);
    const b = Math.atan2(curve[k].y - curve[k - 1].y, curve[k].x - curve[k - 1].x);
    turns.push(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
  }
  assert.ok(Math.max(...turns) < Math.PI / 8, `no corner sharper than a gentle turn (${(Math.max(...turns) * 180 / Math.PI).toFixed(1)}°)`);
  assert.ok(curve.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.ok(curve.every((p) => p.x > -30 && p.x < 130 && p.y > -30 && p.y < 230), "it doesn't swing wide of its points");
  // The same point twice running is one point.
  const doubled = smoothPath([corner[0], corner[1], corner[1], corner[2]], 8);
  assert.ok(doubled.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.equal(doubled.length, curve.length);
  // Finer pieces for a finer step; dashes run along it.
  assert.ok(smoothPath(corner, 4).length > curve.length);
  assert.ok(dashes(curve, 14, 10).length > 8);
});
