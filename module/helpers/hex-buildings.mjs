/**
 * City Building, phase 3, the pure part: buildings on the hex map (a mine, a logging site, a city), each with a type, a
 * name the map shows, and whether players see it. No Foundry here (it runs under node:test); rules/city/ stores them in
 * the scene's flags and draws them.
 *
 * A building lives in the hex map's `buildings` (`flags.sacadia.hexMap.buildings`), keyed on a minted id of its own:
 *   buildings: { buildingId: { hex: hexId, type, name, hidden, city? } }
 * It sits in a hex by the hex's id, never its offset, so a re-gridded map carries it along; a hex left without a cell
 * keeps its buildings, undrawn. Roads (phase 4) key on the building's id. A building of a city type (phase 5) keeps its
 * stats and its Augur: Nexus Location in `city` (helpers/hex-cities.mjs).
 *
 * Types are registered, like hex properties: the designer's rules can add them without migrations.
 */

const TYPES = new Map();

/**
 * Register a building type (or replace one with the same key).
 * @param {string} key  A plain word (it's stored on each building).
 * @param {object} [def]
 * @param {string} [def.label]  An i18n key or text.
 * @param {string} [def.icon]   The symbol on the map: an image path (Foundry's `icons/svg/…` are white on clear).
 * @param {boolean} [def.city]  Whether a building of this type is a city: it has the city stats (Pop, food…) and may
 *   stand for a Location in Augur: Nexus (helpers/hex-cities.mjs).
 * @param {number} [def.order]  Its place in the lists (registration order by default).
 */
export function registerBuildingType(key, def = {}) {
  if (!/^[A-Za-z]\w*$/.test(key)) throw new Error(`building type "${key}" must be a plain word`);
  const type = { key, label: def.label ?? key, icon: def.icon ?? 'icons/svg/house.svg', city: def.city === true,
    order: def.order ?? (TYPES.get(key)?.order ?? TYPES.size) };
  TYPES.set(key, type);
  return type;
}

/** Remove a registered type (buildings of it stay on the maps, shown as unknown). */
export const unregisterBuildingType = (key) => TYPES.delete(key);

/** The registered building types, in list order. */
export const buildingTypes = () => [...TYPES.values()].sort((a, b) => a.order - b.order);

/** A registered building type, or null. */
export const buildingType = (key) => TYPES.get(key) ?? null;

/** A building's data as stored: a known type, a trimmed name, hidden or not. Fields not given are left out. */
export function cleanBuilding(data = {}) {
  const out = {};
  if (data.type !== undefined) {
    if (!TYPES.has(data.type)) throw new Error(`no building type "${data.type}"`);
    out.type = data.type;
  }
  if (data.name !== undefined) out.name = String(data.name ?? '').trim();
  if (data.hidden !== undefined) out.hidden = data.hidden === true || data.hidden === 'true' || data.hidden === 'on';
  return out;
}

/** The map's buildings as a list, each with its id, in the order they were added. */
export const buildingList = (map) => Object.entries(map?.buildings ?? {}).map(([id, b]) => ({ id, ...b }));

/** The buildings in one hex (by the hex's id). */
export const buildingsInHex = (map, hexId) => buildingList(map).filter((b) => b.hex === hexId);

/**
 * Where each of `n` buildings sits in its hex, as offsets from the hex's centre (`r` is about the hex's inner radius), and
 * whether its name goes above it (else beneath): one in the middle, named beneath; two side by side, the first named above
 * and the second beneath, so their names never meet; more on a ring starting at the top, each named away from the centre.
 * @returns {Array<{x: number, y: number, above: boolean}>}
 */
export function buildingSlots(n, r) {
  if (n <= 0) return [];
  if (n === 1) return [{ x: 0, y: 0, above: false }];
  if (n === 2) return [{ x: -r * 0.42, y: 0, above: true }, { x: r * 0.42, y: 0, above: false }];
  const ring = r * 0.5;
  return Array.from({ length: n }, (_, k) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
    const y = Math.round(ring * Math.sin(a) * 100) / 100;
    return { x: Math.round(ring * Math.cos(a) * 100) / 100, y, above: y < 0 };
  });
}
