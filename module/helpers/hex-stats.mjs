/**
 * City Building: the stats shown on the map, the pure part. A registered stat (a hex's property, a city's or a
 * township's stat) shows there when its definition has a `map` (hexmap.mjs propertyRegistry). There are two views: every
 * stat of every hex as numbers (the tile view), and one stat alone, each hex shaded by its value. No Foundry here (it
 * runs under node:test); rules/city/map-stats.mjs works out what a user sees and draws it.
 */

/** The stats, of those given, that show on the map, in their order. */
export const mapStats = (defs) => defs.filter((d) => d.map);

/**
 * Whether a record has any of the stats given: the GM set or pinned one, or a rule makes one something else than it is on a
 * record nobody has touched. A record without any shows nothing on the map.
 * @param {object[]} defs
 * @param {object} resolved  The record's stats, resolved (hexmap.mjs resolveProps).
 */
export const hasStats = (defs, resolved) => defs.some((d) => {
  const r = resolved?.[d.key];
  return !!r && (r.stored || r.pinned || r.value !== d.base);
});

/** A record's values that count for the stats given: `[{ key, value }]`. */
export const statValues = (defs, resolved) => defs.map((d) => ({ key: d.key, value: resolved[d.key].value }));

/**
 * The range the one-stat view shades over: from the stat's least value (0 unless its `min` says otherwise or a value is
 * lower) to its most (its `max`, else the highest on the map).
 * @param {object} def
 * @param {number[]} values  The values shown.
 * @returns {{min: number, max: number}}
 */
export function shadeRange(def, values) {
  const min = def.min ?? values.reduce((a, v) => Math.min(a, v), 0);
  const max = def.max ?? values.reduce((a, v) => Math.max(a, v), min);
  return { min, max };
}

/** How strongly a value is shaded, from 0 (the palest) to 1. */
export const shadeOf = (value, { min, max }) => (max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0);

/** A value as a hex has room for it: 12, 2.5, 1.2K. */
export function shortNumber(value, lang = 'en') {
  const big = Math.abs(value) >= 1000;
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1, ...(big ? { notation: 'compact' } : {}) }).format(value);
}

/** The places of `n` stats side by side, as offsets from their middle: `step` apart, closer when they'd be wider than `width`. */
export function statColumns(n, step, width) {
  const gap = Math.min(step, width / Math.max(1, n));
  return { gap, at: Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * gap) };
}

/**
 * How a hex's buildings make room for its stats, which go in a row above them: drawn at `scale` about the hex's centre,
 * then moved down by `down` (in a hex of 100).
 * @param {number} n  How many buildings are drawn in the hex.
 */
export function makeRoom(n) {
  if (n <= 1) return { scale: 0.8, down: 8 };
  return n === 2 ? { scale: 0.8, down: 12 } : { scale: 0.55, down: 18 };
}
