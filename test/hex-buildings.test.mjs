import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerBuildingType, unregisterBuildingType, buildingTypes, buildingType, cleanBuilding, buildingList, buildingsInHex,
  buildingSlots } from "../module/helpers/hex-buildings.mjs";
import { registerHexProperty, unregisterHexProperty, hexProperties, resolveHexes, emptyHexMap } from "../module/helpers/hexmap.mjs";

afterEach(() => {
  for (const t of buildingTypes()) unregisterBuildingType(t.key);
  for (const p of hexProperties()) unregisterHexProperty(p.key);
});

test("hex buildings: types are registered with a label and an icon, in registration order unless told otherwise", () => {
  registerBuildingType("mine", { label: "Mine", icon: "icons/svg/cave.svg" });
  registerBuildingType("city", { icon: "icons/svg/city.svg" });
  registerBuildingType("loggingSite", { label: "Logging site", order: -1 });
  assert.deepEqual(buildingTypes().map((t) => t.key), ["loggingSite", "mine", "city"]);
  assert.equal(buildingType("city").label, "city", "the key stands in for a missing label");
  assert.equal(buildingType("loggingSite").icon, "icons/svg/house.svg", "a default icon");
  assert.equal(buildingType("tower"), null);
  assert.throws(() => registerBuildingType("logging.site"), /plain word/);
});

test("hex buildings: a building's data is cleaned: a known type, a trimmed name, a true hidden flag", () => {
  registerBuildingType("mine");
  assert.deepEqual(cleanBuilding({ type: "mine", name: "  Deepdelve ", hidden: "on" }), { type: "mine", name: "Deepdelve", hidden: true });
  assert.deepEqual(cleanBuilding({ name: null }), { name: "" }, "only what's given");
  assert.deepEqual(cleanBuilding({ hidden: false }), { hidden: false });
  assert.throws(() => cleanBuilding({ type: "castle" }), /no building type "castle"/);
});

test("hex buildings: the list keeps its order and finds a hex's buildings by the hex's id", () => {
  const map = { ...emptyHexMap(), buildings: {
    b1: { hex: "h1", type: "mine", name: "Deepdelve", hidden: false },
    b2: { hex: "h2", type: "city", name: "Kish", hidden: false },
    b3: { hex: "h1", type: "loggingSite", name: "", hidden: true },
  } };
  assert.deepEqual(buildingList(map).map((b) => b.id), ["b1", "b2", "b3"]);
  assert.deepEqual(buildingsInHex(map, "h1").map((b) => b.id), ["b1", "b3"]);
  assert.deepEqual(buildingsInHex(map, "h9"), []);
  assert.deepEqual(buildingList({ ids: {}, hexes: {} }), [], "a map from before buildings has none");
});

test("hex buildings: one sits in the middle, two side by side, more on a ring from the top; names keep apart", () => {
  assert.deepEqual(buildingSlots(0, 50), []);
  assert.deepEqual(buildingSlots(1, 50), [{ x: 0, y: 0, above: false }]);
  assert.deepEqual(buildingSlots(2, 50), [{ x: -21, y: 0, above: true }, { x: 21, y: 0, above: false }],
    "one named above, the other beneath: their names don't meet");
  const three = buildingSlots(3, 50);
  assert.equal(three.length, 3);
  assert.deepEqual(three[0], { x: 0, y: -25, above: true }, "the first at the top, named above");
  assert.deepEqual(three.slice(1).map((s) => s.above), [false, false], "the lower two named beneath");
  for (const s of three) assert.ok(Math.abs(Math.hypot(s.x, s.y) - 25) < 0.01, "all on the ring");
});

test("hex buildings: a property's rule sees the map's buildings", () => {
  registerHexProperty("industry", { derive: ({ hex, buildings }) => buildings.filter((b) => b.hex === hex.id && b.type === "mine").length });
  const map = { ids: { "0_0": "h1", "0_1": "h2" }, hexes: { h1: { i: 0, j: 0, base: {}, pins: {} }, h2: { i: 0, j: 1, base: {}, pins: {} } },
    buildings: { b1: { hex: "h1", type: "mine" }, b2: { hex: "h1", type: "mine" }, b3: { hex: "h2", type: "city" } } };
  const r = resolveHexes(map);
  assert.equal(r.get("h1").industry.value, 2);
  assert.equal(r.get("h2").industry.value, 0);
});
