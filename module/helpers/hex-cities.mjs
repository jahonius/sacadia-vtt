/**
 * City Building, phase 5, the pure part: cities. A city is a building of a city type (registerBuildingType's `city`), with
 * stats (Pop and food first; the designer's rules can add more) and, with Augur: Nexus, the Location it stands for. No
 * Foundry here (it runs under node:test); rules/city/ stores them, shows them in the hex inspector and links them to Nexus.
 *
 * A city's data lives on its building (`flags.sacadia.hexMap.buildings.<id>.city`):
 *   city: { base: { <stat>: value }, pins: { <stat>: value }, location: nexusLocationId | '' }
 * Stats are registered like hex properties: each has a base (the GM's), a derived value its rule works out, and a pin.
 * A building whose type stops being a city keeps its city data, unread, so changing the type back loses nothing; a
 * building removed takes it along.
 *
 * The order the rules run in: the hexes first (their rules see the cities as stored: cityList, base and pins), then the
 * cities (their rules see every hex's values, resolved). So a hex rule may count the cities near it, and a city's food may
 * sum the farmland around it, with neither waiting on the other.
 */
import { hexList, propertyRegistry, resolveProps, valuesOf } from './hexmap.mjs';
import { buildingType } from './hex-buildings.mjs';

const STATS = propertyRegistry('city stat');

/**
 * Register a city stat (or replace one with the same key); see hexmap.mjs propertyRegistry for `def`. Its rule is given
 * `{ city, base, hex, hexes, buildings, roads, cities, townships, grid }`: the city (as cityList gives it), its base, its
 * hex and every hex on the map (each record with `values`, its properties' values that count; `hex` is null when the
 * city's hex is gone), and the rest of the map (hexmap.mjs mapContext).
 */
export const registerCityStat = (key, def) => STATS.register(key, def);

/** Remove a registered stat (its stored values stay on the cities, unread). */
export const unregisterCityStat = (key) => STATS.unregister(key);

/** The registered city stats, in inspector order. */
export const cityStats = () => STATS.list();

/** Whether a building is a city (its type is a registered city type). */
export const isCity = (building) => !!buildingType(building?.type)?.city;

/**
 * The map's cities, in the order their buildings were added: each with its building's id, hex, type, name and hidden
 * flag, and its city data (the Nexus Location it stands for, '' for none; its stats' base values and pins).
 */
export function cityList(map) {
  return Object.entries(map?.buildings ?? {}).filter(([, b]) => isCity(b)).map(([id, b]) => ({
    id, hex: b.hex, type: b.type, name: b.name ?? '', hidden: !!b.hidden,
    location: b.city?.location ?? '', base: { ...(b.city?.base ?? {}) }, pins: { ...(b.city?.pins ?? {}) },
  }));
}

/** The cities on the map that stand for a Nexus Location (by its id). */
export const citiesAt = (map, locationId) => (locationId ? cityList(map).filter((c) => c.location === locationId) : []);

/**
 * What the cities' rules see: the map's context (hexmap.mjs mapContext) with every hex carrying the values that count.
 * @param {object} map
 * @param {object} context  mapContext's.
 * @param {Map<string, object>} resolvedHexes  hexmap.mjs resolveHexes's: hex id → its properties.
 */
export function cityContext(map, context, resolvedHexes) {
  return { ...context, hexes: hexList(map).map((h) => ({ ...h, values: valuesOf(resolvedHexes.get(h.id)) })) };
}

/**
 * One city's stats, resolved (hexmap.mjs resolveProps): for each, the base, the derived value, the pin and the value that
 * counts.
 * @param {object} city  As cityList gives it.
 * @param {object} [context]  cityContext's.
 */
export function resolveCity(city, context = {}) {
  const hexes = context.hexes ?? [];
  const hex = hexes.find((h) => h.id === city.hex) ?? null;
  return resolveProps(cityStats(), city, { buildings: [], roads: [], cities: [], townships: [], grid: null, ...context, city, hex, hexes });
}

/** Every city on the map, resolved (resolveCity): a Map of its id → its stats. */
export function resolveCities(map, context, resolvedHexes) {
  const ctx = cityContext(map, context, resolvedHexes);
  return new Map(cityList(map).map((c) => [c.id, resolveCity(c, ctx)]));
}
