/**
 * City Building: a scene's hex map in its flags (`flags.sacadia.hexMap`; the shape is in helpers/hexmap.mjs). Reading is
 * anyone's; writing is the GM's (a scene update). Writes go by dotted path, so each touches only what it changes, and a
 * removal uses the v14 deletion operator: an object field's update merges, so writing a trimmed object removes nothing.
 */
import { coerce, emptyHexMap, hexProperties, mapContext, offsetKey, placeHexUpdate, remapHexes, resolveHexes } from '../../helpers/hexmap.mjs';
import { cleanBuilding } from '../../helpers/hex-buildings.mjs';
import { cleanRoad, roadCourses, roadsOf } from '../../helpers/hex-roads.mjs';
import { cityList, cityStats, isCity, resolveCities } from '../../helpers/hex-cities.mjs';
import { deleteKey, replaceWith } from '../../helpers/update-ops.mjs';

const ROOT = 'flags.sacadia.hexMap';

/** The scene's hex map (an empty one when it has none). */
export const hexMapOf = (scene) => foundry.utils.mergeObject(emptyHexMap(), scene?.flags?.sacadia?.hexMap ?? {}, { inplace: false });

/**
 * The hex grid the map uses: the scene's own when it's hexagonal; otherwise an overlay grid of the map's own (pointy-top,
 * the scene's grid size, unless the map says otherwise), anchored where the scene's grid is.
 */
export function hexGridOf(scene) {
  if (scene.grid.isHexagonal) return scene.grid;
  const g = scene.flags?.sacadia?.hexMap?.grid ?? {};
  return new foundry.grid.HexagonalGrid({ size: g.size ?? scene.grid.size, columns: !!g.columns, even: !!g.even });
}

/** The roads' courses on a scene's current hex grid (helpers/hex-roads.mjs), each with the cells it crosses. */
export const roadCoursesOf = (scene) => roadCourses(hexMapOf(scene), (stops) => hexGridOf(scene).getDirectPath(stops));

/** The map's grid as the rules use it to look around a hex: the cells beside one, and how many hexes apart two are. */
function gridTools(grid) {
  return {
    neighbors: (o) => grid.getAdjacentOffsets(o).map(({ i, j }) => ({ i, j })),
    distance: (a, b) => foundry.grid.HexagonalGrid.cubeDistance(grid.getCube(a), grid.getCube(b)),
  };
}

/**
 * What the rules see of a scene's map besides its hexes (helpers/hexmap.mjs mapContext): its buildings, its roads, its
 * cities as stored, and its grid.
 */
export function mapContextOf(scene) {
  const map = hexMapOf(scene);
  return mapContext(map, { roads: roadCoursesOf(scene), cities: cityList(map), grid: gridTools(hexGridOf(scene)) });
}

/**
 * A scene's map with every rule run: the hexes first, then the cities (helpers/hex-cities.mjs says why in that order).
 * @returns {{map: object, context: object, hexes: Map<string, object>, cities: Map<string, object>}}
 */
export function resolveMapOf(scene) {
  const map = hexMapOf(scene);
  const context = mapContextOf(scene);
  const hexes = resolveHexes(map, context);
  return { map, context, hexes, cities: resolveCities(map, context, hexes) };
}

/** The id of the hex in a cell, or null when the cell has no data. */
export const hexIdAt = (scene, offset) => hexMapOf(scene).ids[offsetKey(offset)] ?? null;

/** A hex's record with its id, or a blank record for a cell with no data yet (id null). */
export function hexRecordAt(scene, { i, j }) {
  const map = hexMapOf(scene);
  const id = map.ids[offsetKey({ i, j })] ?? null;
  return id ? { id, ...map.hexes[id] } : { id: null, i, j, base: {}, pins: {} };
}

function assertGM() {
  if (!game.user.isGM) throw new Error('Only the GM changes the hex map.');
}

/** Give a cell a hex record (minting its stable id) if it has none. Returns the hex's id. */
export async function placeHex(scene, offset) {
  assertGM();
  const existing = hexIdAt(scene, offset);
  if (existing) return existing;
  const id = foundry.utils.randomID();
  const patch = placeHexUpdate(hexMapOf(scene), offset, id);
  await scene.update(Object.fromEntries(Object.entries(patch).map(([k, v]) => [`${ROOT}.${k}`, v])));
  return id;
}

/**
 * Set base values on the hex in a cell (`{ <property>: value }`), placing it first if need be. Returns its id (null when a
 * cell with no data was only given the values it has anyway: that records nothing).
 */
export async function setHexBase(scene, offset, values) {
  const props = new Map(hexProperties().map((p) => [p.key, p]));
  const update = {};
  for (const [k, v] of Object.entries(values)) if (props.has(k)) update[k] = coerce(props.get(k), v);
  if (!Object.keys(update).length) return hexIdAt(scene, offset);
  if (!hexIdAt(scene, offset) && Object.entries(update).every(([k, v]) => v === props.get(k).base)) return null;
  const id = await placeHex(scene, offset);
  await scene.update(Object.fromEntries(Object.entries(update).map(([k, v]) => [`${ROOT}.hexes.${id}.base.${k}`, v])));
  return id;
}

/** Pin a property of the hex in a cell to a value (the GM's override of its derived value). Returns the hex's id. */
export async function pinHex(scene, offset, key, value) {
  const prop = hexProperties().find((p) => p.key === key);
  if (!prop) throw new Error(`no hex property "${key}"`);
  const id = await placeHex(scene, offset);
  await scene.update({ [`${ROOT}.hexes.${id}.pins.${key}`]: coerce(prop, value) });
  return id;
}

/** Take a pin off: the property goes back to its derived value. */
export async function unpinHex(scene, offset, key) {
  assertGM();
  const id = hexIdAt(scene, offset);
  if (!id || !Object.hasOwn(hexMapOf(scene).hexes[id]?.pins ?? {}, key)) return;
  await scene.update({ [`${ROOT}.hexes.${id}.pins.${key}`]: deleteKey() });
}

/**
 * Change the overlay grid of a scene whose own grid isn't hexagonal (`{ size, columns, even }`), re-placing every hex in
 * the cell under its old centre (helpers/hexmap.mjs remapHexes). Returns the ids left without a cell; their data is kept.
 */
export async function configureHexGrid(scene, config) {
  assertGM();
  if (scene.grid.isHexagonal) throw new Error('This scene has a hex grid of its own: change it in the scene\'s settings.');
  const before = hexGridOf(scene);
  const grid = { size: Math.max(10, Number(config.size) || scene.grid.size), columns: !!config.columns, even: !!config.even };
  const after = new foundry.grid.HexagonalGrid(grid);
  const { ids, moved, unplaced } = remapHexes(hexMapOf(scene), (o) => before.getCenterPoint(o), (p) => after.getOffset(p));
  const update = { [`${ROOT}.grid`]: grid, [`${ROOT}.ids`]: replaceWith(ids) };
  for (const [id, o] of Object.entries(moved)) Object.assign(update, { [`${ROOT}.hexes.${id}.i`]: o.i, [`${ROOT}.hexes.${id}.j`]: o.j });
  for (const id of unplaced) Object.assign(update, { [`${ROOT}.hexes.${id}.i`]: null, [`${ROOT}.hexes.${id}.j`]: null });
  await scene.update(update);
  return unplaced;
}

/* ---- buildings (phase 3: helpers/hex-buildings.mjs) ---------------------------------------------------------------- */

/** Put a building in the hex in a cell (`{ type, name, hidden }`), placing the hex first if need be. Returns its id. */
export async function addBuilding(scene, offset, data) {
  assertGM();
  const building = cleanBuilding({ name: '', hidden: false, ...data });
  if (!building.type) throw new Error('a building needs a type');
  const hex = await placeHex(scene, offset);
  const id = foundry.utils.randomID();
  await scene.update({ [`${ROOT}.buildings.${id}`]: { hex, ...building } });
  return id;
}

/** Change a building's type, name or whether players see it. */
export async function updateBuilding(scene, id, patch) {
  assertGM();
  if (!hexMapOf(scene).buildings[id]) throw new Error(`no building "${id}" on this map`);
  const changes = cleanBuilding(patch);
  if (!Object.keys(changes).length) return;
  await scene.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [`${ROOT}.buildings.${id}.${k}`, v])));
}

/** Move a building to the hex in another cell (placing it if need be). */
export async function moveBuilding(scene, id, offset) {
  assertGM();
  if (!hexMapOf(scene).buildings[id]) throw new Error(`no building "${id}" on this map`);
  const hex = await placeHex(scene, offset);
  await scene.update({ [`${ROOT}.buildings.${id}.hex`]: hex });
}

/** Take a building off the map, and the roads that end at it (a road needs both its ends). */
export async function removeBuilding(scene, id) {
  assertGM();
  const map = hexMapOf(scene);
  if (!map.buildings[id]) return;
  const update = { [`${ROOT}.buildings.${id}`]: deleteKey() };
  for (const r of roadsOf(map, id)) update[`${ROOT}.roads.${r.id}`] = deleteKey();
  await scene.update(update);
}

/* ---- roads (phase 4: helpers/hex-roads.mjs) ----------------------------------------------------------------------- */

/**
 * Lay a road from one building to another (their ids), through the hexes in the cells given as waypoints (placing those
 * that have no record yet, in the same update). Returns the road's id.
 * @param {{from: string, to: string, via?: Array<{i: number, j: number}>}} road
 */
export async function addRoad(scene, { from, to, via = [] }) {
  assertGM();
  const map = hexMapOf(scene);
  // The waypoints' hexes, new ones noted in copies (the map read may share objects with the scene's own data).
  const ids = { ...map.ids };
  const hexes = { ...map.hexes };
  const update = {};
  const viaIds = via.map((o) => {
    const key = offsetKey(o);
    if (ids[key]) return ids[key];
    const hexId = foundry.utils.randomID();
    const patch = placeHexUpdate({ ids }, o, hexId);
    for (const [k, v] of Object.entries(patch)) update[`${ROOT}.${k}`] = v;
    ids[key] = hexId;
    hexes[hexId] = patch[`hexes.${hexId}`];
    return hexId;
  });
  const road = cleanRoad({ ...map, ids, hexes }, { from, to, via: viaIds });
  const id = foundry.utils.randomID();
  update[`${ROOT}.roads.${id}`] = road;
  await scene.update(update);
  return id;
}

/** Take a road off the map. */
export async function removeRoad(scene, id) {
  assertGM();
  if (!hexMapOf(scene).roads?.[id]) return;
  await scene.update({ [`${ROOT}.roads.${id}`]: deleteKey() });
}

/* ---- cities (phase 5: helpers/hex-cities.mjs) --------------------------------------------------------------------- */

/** The building a city's change is for, checked: it's on the map, and it's a city. */
function cityBuilding(scene, id) {
  assertGM();
  const b = hexMapOf(scene).buildings[id];
  if (!b) throw new Error(`no building "${id}" on this map`);
  if (!isCity(b)) throw new Error(`"${b.name || id}" isn't a city`);
  return b;
}

/** Set base values of a city's stats (`{ <stat>: value }`); unknown stats are left out. */
export async function setCityBase(scene, id, values) {
  cityBuilding(scene, id);
  const stats = new Map(cityStats().map((s) => [s.key, s]));
  const update = {};
  for (const [k, v] of Object.entries(values)) if (stats.has(k)) update[`${ROOT}.buildings.${id}.city.base.${k}`] = coerce(stats.get(k), v);
  if (Object.keys(update).length) await scene.update(update);
}

/** Pin one of a city's stats to a value (the GM's override of its derived value). */
export async function pinCity(scene, id, key, value) {
  cityBuilding(scene, id);
  const stat = cityStats().find((s) => s.key === key);
  if (!stat) throw new Error(`no city stat "${key}"`);
  await scene.update({ [`${ROOT}.buildings.${id}.city.pins.${key}`]: coerce(stat, value) });
}

/** Take a pin off: the stat goes back to its derived value. */
export async function unpinCity(scene, id, key) {
  const b = cityBuilding(scene, id);
  if (!Object.hasOwn(b.city?.pins ?? {}, key)) return;
  await scene.update({ [`${ROOT}.buildings.${id}.city.pins.${key}`]: deleteKey() });
}

/**
 * Say which Augur: Nexus Location a city stands for (its id; '' for none). `name`, if given, becomes the building's name
 * when it has none yet (the Location's), in the same update.
 */
export async function linkCity(scene, id, locationId, { name } = {}) {
  const b = cityBuilding(scene, id);
  const update = { [`${ROOT}.buildings.${id}.city.location`]: String(locationId ?? '') };
  if (name && !b.name) update[`${ROOT}.buildings.${id}.name`] = String(name).trim();
  await scene.update(update);
}
