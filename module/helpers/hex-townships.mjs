/**
 * City Building, phase 6, the pure part: townships. A township is a region an organization runs, with stats of its own
 * (Prosperity and complexity first; the designer's rules can add more). No Foundry here (it runs under node:test);
 * rules/city/ stores townships, draws them, and edits them in their window.
 *
 * A township is a record on the hex map (`flags.sacadia.hexMap.townships`), keyed on a minted id of its own:
 *   townships: { townshipId: { name, faction: nexusFactionId | '', hexes: [hexId, …], base: {}, pins: {} } }
 * Its hexes are its own list, never worked out from who holds them: the GM seeds it from an organization's hexes and
 * then adds and removes hexes as they like. It may be in pieces, and two townships may share a hex. The hexes are ids, so
 * a re-gridded map carries the township along; a hex left without a cell stays in it, undrawn.
 *
 * The order the rules run in: the hexes, then the cities (hex-cities.mjs), then the townships, whose rules see everything
 * in their hexes resolved. The hexes' and cities' rules see the townships as stored.
 */
import { hexList, offsetKey, propertyRegistry, resolveProps, valuesOf } from './hexmap.mjs';
import { cityList } from './hex-cities.mjs';

const STATS = propertyRegistry('township stat');

/**
 * Register a township stat (or replace one with the same key); see hexmap.mjs propertyRegistry for `def`. Its rule is
 * given `{ township, base, hexes, cities, buildings, roads, grid, map }`: the township (as townshipList gives it), its
 * base, what's in it (its hexes, and the cities in them, each with `values`; the buildings in them; the roads crossing
 * them) and `map`, the same lists for the whole map (`{ hexes, cities, buildings, roads, townships }`).
 */
export const registerTownshipStat = (key, def) => STATS.register(key, def);

/** Remove a registered stat (its stored values stay on the townships, unread). */
export const unregisterTownshipStat = (key) => STATS.unregister(key);

/** The registered township stats, in window order. */
export const townshipStats = () => STATS.list();

/** The map's townships, in the order they were made, each with its id, its hexes as ids, and its stats' base and pins. */
export const townshipList = (map) => Object.entries(map?.townships ?? {}).map(([id, t]) => ({
  id, name: t.name ?? '', faction: t.faction ?? '', hexes: [...(t.hexes ?? [])], base: { ...(t.base ?? {}) }, pins: { ...(t.pins ?? {}) },
}));

/** The townships a hex (by its id) is in. */
export const townshipsWith = (map, hexId) => (hexId ? townshipList(map).filter((t) => t.hexes.includes(hexId)) : []);

/** The townships an organization runs (by its Nexus id). */
export const townshipsOf = (map, factionId) => (factionId ? townshipList(map).filter((t) => t.faction === factionId) : []);

/** A township's hex list with hexes added and taken out (ids), each once, in order. */
export function changeHexes(hexes, { add = [], remove = [] } = {}) {
  const out = new Set(hexes);
  for (const id of remove) out.delete(id);
  for (const id of add) out.add(id);
  return [...out];
}

/**
 * What the townships' rules see of the whole map: its hexes and cities resolved (each with `values`), its buildings and
 * roads, its townships as stored, and its grid.
 * @param {object} map
 * @param {object} context  hexmap.mjs mapContext's.
 * @param {Map<string, object>} resolvedHexes  hexmap.mjs resolveHexes's.
 * @param {Map<string, object>} resolvedCities  hex-cities.mjs resolveCities's.
 */
export function townshipContext(map, context, resolvedHexes, resolvedCities) {
  return {
    hexes: hexList(map).map((h) => ({ ...h, values: valuesOf(resolvedHexes.get(h.id)) })),
    cities: cityList(map).map((c) => ({ ...c, values: valuesOf(resolvedCities.get(c.id)) })),
    buildings: context.buildings ?? [], roads: context.roads ?? [], townships: context.townships ?? [], grid: context.grid ?? null,
  };
}

/**
 * One township's stats, resolved (hexmap.mjs resolveProps), from what's in its hexes.
 * @param {object} township  As townshipList gives it.
 * @param {object} [context]  townshipContext's.
 */
export function resolveTownship(township, { hexes = [], cities = [], buildings = [], roads = [], townships = [], grid = null } = {}) {
  const ids = new Set(township.hexes);
  const own = hexes.filter((h) => ids.has(h.id));
  const cells = new Set(own.filter((h) => h.i != null && h.j != null).map(offsetKey));
  return resolveProps(townshipStats(), township, {
    township, hexes: own,
    cities: cities.filter((c) => ids.has(c.hex)),
    buildings: buildings.filter((b) => ids.has(b.hex)),
    roads: roads.filter((r) => r.cells?.some((c) => cells.has(offsetKey(c)))),
    grid, map: { hexes, cities, buildings, roads, townships },
  });
}

/** Every township on the map, resolved (resolveTownship): a Map of its id → its stats. */
export function resolveTownships(map, context, resolvedHexes, resolvedCities) {
  const ctx = townshipContext(map, context, resolvedHexes, resolvedCities);
  return new Map(townshipList(map).map((t) => [t.id, resolveTownship(t, ctx)]));
}
