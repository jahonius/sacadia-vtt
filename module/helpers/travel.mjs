/**
 * Sacadia's travel rules (rulebook v1.2 pp.284–298), as pure functions the Travel Ledger (apps/travel-ledger.mjs) runs a
 * day at a time. Foundry-free, so they're unit-tested.
 *
 * A day: the method of travel and the road give the base hexes (p.287); the pace adds or takes one (p.286); weather and
 * terrain slow it (p.292: −1 storms and rain, fog, hills, forests; −2 snow or heavy rainfall, jungle, mountain passes; −3
 * blizzards, swamps). At 0 or less the party is stuck in its hex (p.295). A laden wagon or heavy cart moves at half speed,
 * rounded up (p.297). A hex is about 4 km (p.294).
 */

export const HEX_KM = 4;
const MI_PER_KM = 0.621371;

/** Base land travel, hexes a day by road (p.287), and supply (p.288): what it carries, its overladen limit, and what its
 *  mounts eat a day (a set of mounts, 1 food and 1 water). Mount relays aren't in the supply table: they carry a mount's
 *  load, and eat as one set. */
export const METHODS = {
  foot: { hexes: { offRoad: 3, dirtRoad: 4, stoneRoad: 5 }, maxSupply: 5, overladen: 6, mounts: 0, label: 'SACADIA.Travel.Method.Foot' },
  lightMount: { hexes: { offRoad: 5, dirtRoad: 6, stoneRoad: 7 }, maxSupply: 10, overladen: 12, mounts: 1, label: 'SACADIA.Travel.Method.LightMount' },
  wagon: { hexes: { offRoad: 3, dirtRoad: 4, stoneRoad: 5 }, maxSupply: 40, overladen: 48, mounts: 1, cart: true, label: 'SACADIA.Travel.Method.Wagon' },
  heavyCart: { hexes: { offRoad: 1, dirtRoad: 2, stoneRoad: 3 }, maxSupply: 160, overladen: 200, mounts: 1, cart: true, label: 'SACADIA.Travel.Method.HeavyCart' },
  mountRelay: { hexes: { offRoad: 8, dirtRoad: 10, stoneRoad: 12 }, maxSupply: 10, overladen: 12, mounts: 1, label: 'SACADIA.Travel.Method.MountRelay' },
};
export const ROADS = { offRoad: 'SACADIA.Travel.Road.OffRoad', dirtRoad: 'SACADIA.Travel.Road.DirtRoad', stoneRoad: 'SACADIA.Travel.Road.StoneRoad' };

/** Pace (p.286): pushing it is a hex faster and costs a supply more; slow is a hex slower and sees a hex further (p.295). */
export const PACES = {
  slow: { hexes: -1, supply: 0, sightlines: 4, label: 'SACADIA.Travel.Pace.Slow' },
  normal: { hexes: 0, supply: 0, sightlines: 3, label: 'SACADIA.Travel.Pace.Normal' },
  fast: { hexes: 1, supply: 1, sightlines: 2, label: 'SACADIA.Travel.Pace.Fast' },
};

/** What slows a day (p.292), weather and terrain each. */
export const WEATHER = { 0: 'SACADIA.Travel.Weather.Clear', '-1': 'SACADIA.Travel.Weather.Rain', '-2': 'SACADIA.Travel.Weather.Snow', '-3': 'SACADIA.Travel.Weather.Blizzard' };

/**
 * What Foundry's own weather effects (a scene's `weather`) do to a day's travel, by the book's table (p.291): storms,
 * rain and thick fog −1; snow or heavy rainfall −2; blizzards −3. Clear skies and falling leaves slow nothing.
 */
export const SCENE_WEATHER = { '': 0, leaves: 0, fog: -1, rain: -1, rainStorm: -2, snow: -2, blizzard: -3 };

/**
 * The day's weather modifier for a scene's weather effect, or `null` for one the table doesn't cover (a module's own),
 * which leaves the day's weather to the GM.
 * @param {string|null|undefined} effect  the effect's id (`CONFIG.weatherEffects`), '' or nothing for clear skies
 */
export function sceneWeatherModifier(effect) {
  const key = effect ?? '';
  return Object.hasOwn(SCENE_WEATHER, key) ? SCENE_WEATHER[key] : null;
}

/**
 * What a calendar module's weather does to a day's travel, by the same table (p.291). It reads what the weather is,
 * not what it is called, so a weather the GM made up counts too: Calendaria's weather has `precipitation` (`type`:
 * rain, drizzle, snow, sleet, hail; `intensity` 0 to 1), `wind.speed` (0 to 5) and its preset's `id`.
 * A blizzard is −3 (snow at its heaviest). Snow or sleet, or anything else falling hard, is −2. Steady rain or hail,
 * a storm's wind, and fog are −1. A drizzle, a mist or a breeze slows nothing.
 * @param {object|null} weather  Nothing is clear skies.
 */
export function calendarWeatherModifier(weather) {
  if (!weather) return 0;
  const type = weather.precipitation?.type ?? null;
  const falling = type ? Number(weather.precipitation?.intensity) || 0 : 0;
  const wind = Number(weather.wind?.speed) || 0;
  const id = String(weather.id ?? '');
  if (id === 'blizzard' || (type === 'snow' && falling >= 0.9)) return -3;
  if (((type === 'snow' || type === 'sleet') && falling > 0) || falling >= 0.8) return -2;
  if (falling >= 0.5 || wind >= 4 || /fog/.test(id)) return -1;
  return 0;
}
export const TERRAIN = { 0: 'SACADIA.Travel.Terrain.Open', '-1': 'SACADIA.Travel.Terrain.Hills', '-2': 'SACADIA.Travel.Terrain.Jungle', '-3': 'SACADIA.Travel.Terrain.Swamp' };

/**
 * What a hex's terrain is, for the map (City Building's Terrain property), and what each slows a day by (p.291: "Hilly
 * regions, forests" −1; "Jungle, mountain passes" −2; "Swamps" −3). A hex with none set is open ground.
 */
export const HEX_TERRAIN = {
  open: { modifier: 0, label: 'SACADIA.Travel.HexTerrain.Open', color: '#d6d38a' },
  hills: { modifier: -1, label: 'SACADIA.Travel.HexTerrain.Hills', color: '#b98a4e' },
  forest: { modifier: -1, label: 'SACADIA.Travel.HexTerrain.Forest', color: '#4f9a4a' },
  jungle: { modifier: -2, label: 'SACADIA.Travel.HexTerrain.Jungle', color: '#17705a' },
  mountains: { modifier: -2, label: 'SACADIA.Travel.HexTerrain.Mountains', color: '#8f8a9c' },
  swamp: { modifier: -3, label: 'SACADIA.Travel.HexTerrain.Swamp', color: '#55688f' },
};

/** What a hex's terrain slows a day by (0 for open ground, none set, or a terrain this doesn't know). */
export const terrainModifier = (key) => HEX_TERRAIN[key]?.modifier ?? 0;

/**
 * A day's hexes through terrain read off the map, a hex at a time. The book (p.285, "Half on, Half off"): "If a single
 * day's travel transitions between regions with different speeds of basic travel, you travel at the slowest speed of
 * different traversed terrain types. This does not count the hex tile players start on each day." So the party enters
 * the next hex while the hexes entered so far, that one included, still leave it the speed to: it stops at the edge of
 * a swamp it has no day left for, and crosses it at a swamp's speed from there.
 * @param {number} speed    The hexes the day covers on open ground (dailyHexes with no terrain: the weather is in it).
 * @param {number[]} ahead  What each hex ahead along the route slows a day by (0 to −3), nearest first; open past its end.
 * @returns {{hexes: number, worst: number, stoppedBy: number|null}} The hexes covered; the slowest terrain entered; and
 *   the index in `ahead` of the hex whose terrain stopped the day short (null when nothing did).
 */
export function hexesThrough(speed, ahead = []) {
  let worst = 0;
  let hexes = 0;
  let stoppedBy = null;
  const reach = Math.max(0, Math.floor(Number(speed) || 0));
  for (let k = 0; k < reach; k++) {
    const slowest = Math.min(worst, Math.min(0, Number(ahead[k]) || 0));
    if (k + 1 > reach + slowest) { stoppedBy = k; break; }
    worst = slowest;
    hexes = k + 1;
  }
  return { hexes, worst, stoppedBy };
}

/** The day's Check DC for travel roles (p.293). */
export const DIFFICULTY = { simple: 12, easy: 16, medium: 20, hard: 24, extreme: 28 };

/** Is the party's cart or wagon laden: carrying more supply than it holds (p.297)? */
export function isLaden(method, supply) {
  const m = METHODS[method];
  return !!m?.cart && supply > m.maxSupply;
}

/**
 * The hexes a day's travel covers.
 * @param {{method: string, road: string, pace?: string, weather?: number, terrain?: number, supply?: number}} day
 * @returns {number} 0 when the party is stuck
 */
export function dailyHexes({ method, road, pace = 'normal', weather = 0, terrain = 0, supply = 0 }) {
  const m = METHODS[method];
  if (!m) return 0;
  let hexes = (m.hexes[road] ?? m.hexes.offRoad) + (PACES[pace]?.hexes ?? 0);
  if (isLaden(method, supply)) hexes = Math.ceil(hexes / 2);
  return Math.max(0, hexes + Number(weather || 0) + Number(terrain || 0));
}

/**
 * What a day eats (p.288): the party 1 food and 1 water, each set of mounts as much again, one more of each when pushing
 * it, and no water along fresh water.
 * @returns {{food: number, water: number}}
 */
export function dailySupply({ method, pace = 'normal', freshWater = false }) {
  const each = 1 + (METHODS[method]?.mounts ?? 0) + (PACES[pace]?.supply ?? 0);
  return { food: each, water: freshWater ? 0 : each };
}

/**
 * Canvas pixels in one hex, from the scene's grid: a scene measured in miles or km converts; any other unit counts one
 * grid space as one hex.
 */
export function pxPerHex({ size, distance, units }) {
  const u = String(units ?? '').toLowerCase();
  if (/^(mi|mile|miles)$/.test(u)) return (HEX_KM * MI_PER_KM / distance) * size;
  if (/^(km|kilometers?|kilometres?)$/.test(u)) return (HEX_KM / distance) * size;
  return size;
}

/** A polyline's total length. */
export function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

/** The point `at` along a polyline. */
export function pointAt(points, at) {
  let left = Math.max(0, at);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len) {
      const t = len ? left / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= len;
  }
  return { ...points[points.length - 1] };
}

/** The stretch of a polyline between two distances along it: its two ends and the corners between. */
export function subpath(points, from, to) {
  const out = [pointAt(points, from)];
  let at = 0;
  for (let i = 1; i < points.length; i++) {
    at += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (at > from && at < to) out.push({ ...points[i] });
  }
  out.push(pointAt(points, to));
  return out;
}
