/**
 * City Building: a scene's hex map in its flags (`flags.sacadia.hexMap`; the shape is in helpers/hexmap.mjs). Reading is
 * anyone's; writing is the GM's (a scene update). Writes go by dotted path, so each touches only what it changes, and a
 * removal uses the v14 deletion operator: an object field's update merges, so writing a trimmed object removes nothing.
 */
import { coerce, emptyHexMap, hexProperties, mapContext, mapStarted, offsetKey, placeHexUpdate, remapHexes, resolveHexes, territories } from '../../helpers/hexmap.mjs';
import { cleanBuilding } from '../../helpers/hex-buildings.mjs';
import { cleanRoad, roadCourses, roadsOf } from '../../helpers/hex-roads.mjs';
import { cityList, cityStats, isCity, resolveCities } from '../../helpers/hex-cities.mjs';
import { changeHexes, resolveTownships, townshipList, townshipStats } from '../../helpers/hex-townships.mjs';
import { deleteKey, replaceWith } from '../../helpers/update-ops.mjs';

const ROOT = 'flags.sacadia.hexMap';

/** The scene's hex map (an empty one when it has none). */
export const hexMapOf = (scene) => foundry.utils.mergeObject(emptyHexMap(), scene?.flags?.sacadia?.hexMap ?? {}, { inplace: false });

/** Whether the scene has a hex map on it yet (a hex placed): the stats button and the map tools show only where it has. */
export const hasHexMap = (scene) => mapStarted(scene?.flags?.sacadia?.hexMap);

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
 * cities and townships as stored, and its grid.
 */
export function mapContextOf(scene) {
  const map = hexMapOf(scene);
  return mapContext(map, { roads: roadCoursesOf(scene), cities: cityList(map), townships: townshipList(map), grid: gridTools(hexGridOf(scene)) });
}

/**
 * A scene's map with every rule run: the hexes first, then the cities, then the townships (helpers/hex-cities.mjs and
 * helpers/hex-townships.mjs say why in that order).
 * @returns {{map: object, context: object, hexes: Map<string, object>, cities: Map<string, object>, townships: Map<string, object>}}
 */
export function resolveMapOf(scene) {
  const map = hexMapOf(scene);
  const context = mapContextOf(scene);
  const hexes = resolveHexes(map, context);
  const cities = resolveCities(map, context, hexes);
  return { map, context, hexes, cities, townships: resolveTownships(map, context, hexes, cities) };
}

/**
 * The hexes an organization holds on the map (its Nexus id), by the owner that counts (a pin, else the rule's): their ids.
 * The owner property is registered only with Augur: Nexus; without it nobody holds any.
 */
export function heldHexes(scene, factionId, ownerKey) {
  if (!factionId) return [];
  return (territories(hexMapOf(scene), ownerKey, mapContextOf(scene)).get(factionId) ?? []).map((h) => h.id);
}

/**
 * Hex ids for cells, placing those with no record yet: their records go into `update`, to be written with the rest.
 * @returns {{idOf: (offset: {i, j}) => string, map: () => object}}  `map` is the map with those hexes in it.
 */
function placing(map, update) {
  const ids = { ...map.ids };
  const hexes = { ...map.hexes };
  const idOf = (o) => {
    const key = offsetKey(o);
    if (ids[key]) return ids[key];
    const hexId = foundry.utils.randomID();
    const patch = placeHexUpdate({ ids }, { i: o.i, j: o.j }, hexId);
    for (const [k, v] of Object.entries(patch)) update[`${ROOT}.${k}`] = v;
    ids[key] = hexId;
    hexes[hexId] = patch[`hexes.${hexId}`];
    return hexId;
  };
  return { idOf, map: () => ({ ...map, ids, hexes }) };
}

/* Registered stats kept on a record (a city's, a township's), at `path` in the scene's flags: base values and pins. */

async function writeStatBase(scene, path, stats, values) {
  const defs = new Map(stats.map((s) => [s.key, s]));
  const update = {};
  for (const [k, v] of Object.entries(values)) if (defs.has(k)) update[`${path}.base.${k}`] = coerce(defs.get(k), v);
  if (Object.keys(update).length) await scene.update(update);
}

async function writeStatPin(scene, path, stats, key, value, kind) {
  const stat = stats.find((s) => s.key === key);
  if (!stat) throw new Error(`no ${kind} stat "${key}"`);
  await scene.update({ [`${path}.pins.${key}`]: coerce(stat, value) });
}

async function clearStatPin(scene, path, record, key) {
  if (!Object.hasOwn(record?.pins ?? {}, key)) return;
  await scene.update({ [`${path}.pins.${key}`]: deleteKey() });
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
 * Write to the record of the hex in a cell: values by their path in it (`base.arableCap`, `hidden`). A cell with no record
 * gets one holding them in the same update, so no one ever sees the hex without them. Returns its id.
 */
async function writeHex(scene, offset, values) {
  assertGM();
  const held = hexIdAt(scene, offset);
  const id = held ?? foundry.utils.randomID();
  const patch = held ? {} : placeHexUpdate(hexMapOf(scene), offset, id);
  for (const [k, v] of Object.entries(values)) {
    if (held) patch[`hexes.${id}.${k}`] = v;
    else foundry.utils.setProperty(patch[`hexes.${id}`], k, v);
  }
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
  return writeHex(scene, offset, Object.fromEntries(Object.entries(update).map(([k, v]) => [`base.${k}`, v])));
}

/**
 * Set base values on many hexes in one update (the paint tool): `values` is `{ <property>: value }`, or a function of a
 * cell that gives them (one drawn from a range for each). Cells with no record get one. A cell with no data that's only
 * given what it has anyway is left alone. Returns the ids of the hexes written.
 */
export async function paintHexes(scene, offsets, values) {
  assertGM();
  const props = new Map(hexProperties().map((p) => [p.key, p]));
  const map = hexMapOf(scene);
  const update = {};
  const place = placing(map, update);
  const seen = new Set();
  const out = [];
  for (const o of offsets ?? []) {
    const key = offsetKey(o);
    if (seen.has(key)) continue;
    seen.add(key);
    const given = (typeof values === 'function' ? values(o) : values) ?? {};
    const clean = Object.entries(given).filter(([k]) => props.has(k)).map(([k, v]) => [k, coerce(props.get(k), v)]);
    const held = map.ids[key];
    if (!clean.length || (!held && clean.every(([k, v]) => v === props.get(k).base))) continue;
    const id = place.idOf(o);
    for (const [k, v] of clean) {
      if (held) update[`${ROOT}.hexes.${id}.base.${k}`] = v;
      else update[`${ROOT}.hexes.${id}`].base[k] = v; // its record, placed in this same update
    }
    out.push(id);
  }
  if (Object.keys(update).length) await scene.update(update);
  return out;
}

/** The terrain (a helpers/travel.mjs HEX_TERRAIN key; '' when none is set) of the hex under a point on the scene. */
export function terrainAt(scene, point) {
  const { i, j } = hexGridOf(scene).getOffset(point);
  const h = hexRecordAt(scene, { i, j });
  return String(h.pins?.terrain ?? h.base?.terrain ?? '');
}

/** Whether any hex of the scene's map has a terrain set (the Travel Ledger reads the map only then). */
export const hasTerrain = (scene) => Object.values(scene?.flags?.sacadia?.hexMap?.hexes ?? {}).some((h) => h?.pins?.terrain || h?.base?.terrain);

/** Pin a property of the hex in a cell to a value (the GM's override of its derived value). Returns the hex's id. */
export async function pinHex(scene, offset, key, value) {
  const prop = hexProperties().find((p) => p.key === key);
  if (!prop) throw new Error(`no hex property "${key}"`);
  return writeHex(scene, offset, { [`pins.${key}`]: coerce(prop, value) });
}

/** Take a pin off: the property goes back to its derived value. */
export async function unpinHex(scene, offset, key) {
  assertGM();
  const id = hexIdAt(scene, offset);
  if (!id || !Object.hasOwn(hexMapOf(scene).hexes[id]?.pins ?? {}, key)) return;
  await scene.update({ [`${ROOT}.hexes.${id}.pins.${key}`]: deleteKey() });
}

/**
 * Hide the stats of the hex in a cell from players on the map (and those of the cities in it), or show them; hiding places
 * the hex if need be. Returns its id (null for a cell with no data that's left as it is).
 */
export async function setHexHidden(scene, offset, hidden) {
  assertGM();
  const held = hexIdAt(scene, offset);
  if (!!(held && hexMapOf(scene).hexes[held]?.hidden) === !!hidden) return held;
  return writeHex(scene, offset, { hidden: !!hidden });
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
 * that have no record yet, in the same update). A waypoint may say where in its hex the road passes (`at`: how far
 * from the middle, as a part of the hex's width and height); without it, through the middle. Returns the road's id.
 * @param {{from: string, to: string, via?: Array<{i: number, j: number, at?: [number, number]}>}} road
 */
export async function addRoad(scene, { from, to, via = [] }) {
  assertGM();
  const update = {};
  const place = placing(hexMapOf(scene), update);
  const viaIds = via.map(place.idOf);
  const road = cleanRoad(place.map(), { from, to, via: viaIds, at: via.map((v) => v.at ?? [0, 0]) });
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

const cityPath = (id) => `${ROOT}.buildings.${id}.city`;

/** Set base values of a city's stats (`{ <stat>: value }`); unknown stats are left out. */
export async function setCityBase(scene, id, values) {
  cityBuilding(scene, id);
  await writeStatBase(scene, cityPath(id), cityStats(), values);
}

/** Pin one of a city's stats to a value (the GM's override of its derived value). */
export async function pinCity(scene, id, key, value) {
  cityBuilding(scene, id);
  await writeStatPin(scene, cityPath(id), cityStats(), key, value, 'city');
}

/** Take a pin off: the stat goes back to its derived value. */
export async function unpinCity(scene, id, key) {
  await clearStatPin(scene, cityPath(id), cityBuilding(scene, id).city, key);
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

/* ---- townships (phase 6: helpers/hex-townships.mjs) --------------------------------------------------------------- */

const townshipPath = (id) => `${ROOT}.townships.${id}`;

/** The township a change is for, checked: it's on the map. */
function townshipOf(scene, id) {
  assertGM();
  const t = townshipList(hexMapOf(scene)).find((x) => x.id === id);
  if (!t) throw new Error(`no township "${id}" on this map`);
  return t;
}

/** Hexes given as cells (placed if need be, into `update`) or ids, as ids; an id not on the map is refused. */
function hexIdsFrom(scene, list, update) {
  const place = placing(hexMapOf(scene), update);
  return list.map((h) => {
    if (typeof h !== 'string') return place.idOf(h);
    if (!place.map().hexes[h]) throw new Error(`no hex "${h}" on this map`);
    return h;
  });
}

/**
 * Make a township (`{ name, faction, hexes }`: its name, the Nexus id of the organization that runs it, and its hexes as
 * cells or ids; cells with no record are placed in the same update). Returns its id.
 */
export async function addTownship(scene, { name = '', faction = '', hexes = [] } = {}) {
  assertGM();
  const update = {};
  const id = foundry.utils.randomID();
  update[townshipPath(id)] = { name: String(name).trim(), faction: String(faction ?? ''), hexes: changeHexes([], { add: hexIdsFrom(scene, hexes, update) }),
    base: {}, pins: {} };
  await scene.update(update);
  return id;
}

/** Rename a township, or give it to another organization (its Nexus id; '' for none). */
export async function updateTownship(scene, id, { name, faction } = {}) {
  townshipOf(scene, id);
  const update = {};
  if (name !== undefined) update[`${townshipPath(id)}.name`] = String(name ?? '').trim();
  if (faction !== undefined) update[`${townshipPath(id)}.faction`] = String(faction ?? '');
  if (Object.keys(update).length) await scene.update(update);
}

/** Add hexes to a township and take some out (cells, placed if need be, or ids). Nothing is written when nothing changes. */
export async function changeTownshipHexes(scene, id, { add = [], remove = [] } = {}) {
  const t = townshipOf(scene, id);
  const update = {};
  const hexes = changeHexes(t.hexes, { add: hexIdsFrom(scene, add, update), remove: hexIdsFrom(scene, remove, {}) });
  if (hexes.length === t.hexes.length && hexes.every((h, k) => h === t.hexes[k])) return;
  update[`${townshipPath(id)}.hexes`] = hexes;
  await scene.update(update);
}

/** Take a township off the map (its hexes stay as they are). */
export async function removeTownship(scene, id) {
  townshipOf(scene, id);
  await scene.update({ [townshipPath(id)]: deleteKey() });
}

/** Set base values of a township's stats (`{ <stat>: value }`); unknown stats are left out. */
export async function setTownshipBase(scene, id, values) {
  townshipOf(scene, id);
  await writeStatBase(scene, townshipPath(id), townshipStats(), values);
}

/** Pin one of a township's stats to a value (the GM's override of its derived value). */
export async function pinTownship(scene, id, key, value) {
  townshipOf(scene, id);
  await writeStatPin(scene, townshipPath(id), townshipStats(), key, value, 'township');
}

/** Take a pin off: the stat goes back to its derived value. */
export async function unpinTownship(scene, id, key) {
  await clearStatPin(scene, townshipPath(id), townshipOf(scene, id), key);
}
