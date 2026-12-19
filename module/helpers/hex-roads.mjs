/**
 * City Building, phase 4, the pure part: roads between buildings. No Foundry here (it runs under node:test); rules/city/
 * stores them in the scene's flags, lays them with the GM's road tool and draws them dashed.
 *
 * A road lives in the hex map's `roads` (`flags.sacadia.hexMap.roads`), keyed on a minted id of its own:
 *   roads: { roadId: { from: buildingId, to: buildingId, via: [hexId, …], at?: [[dx, dy], …] } }
 * Its ends are buildings and its waypoints are hexes, all by id, so a re-gridded map, or a building moved to another hex,
 * carries it along. Its course (the cells it crosses) is worked out on the current grid each time, never stored.
 *
 * Where in its hex a waypoint sits is `at`, one pair for each of `via`: how far from the hex's middle, as a part of the
 * hex's width and height (so it scales with the grid). A road laid through the middles has no `at`. The rules read the
 * hexes; `at` is only where the line is drawn, and the line is drawn as a curve through its points (`smoothPath`).
 */

/** A waypoint closer to its hex's middle than this (a part of the hex) is the middle. */
export const BEND_SNAP = 0.06;

/**
 * Where in its hex a waypoint sits, tidied: inside the hex, to three places, and the middle itself when it is near
 * enough to it.
 * @returns {[number, number]}
 */
export function bendAt(dx, dy, snap = BEND_SNAP) {
  const tidy = (n) => Math.round(Math.max(-0.5, Math.min(0.5, Number(n) || 0)) * 1000) / 1000;
  const [x, y] = [tidy(dx), tidy(dy)];
  return Math.hypot(x, y) < snap ? [0, 0] : [x, y];
}

/** The map's roads as a list, each with its id, in the order they were laid. */
export const roadList = (map) => Object.entries(map?.roads ?? {}).map(([id, r]) => ({ id, from: r.from, to: r.to, via: [...(r.via ?? [])],
  ...(r.at ? { at: r.at.map((p) => [...p]) } : {}) }));

/** The roads with a building at one end. */
export const roadsOf = (map, buildingId) => roadList(map).filter((r) => r.from === buildingId || r.to === buildingId);

/**
 * A road's data, checked against the map: two different buildings on it, and waypoints that are hexes of it.
 * @returns {{from: string, to: string, via: string[]}}
 */
export function cleanRoad(map, { from, to, via = [], at = [] }) {
  if (!map?.buildings?.[from]) throw new Error(`no building "${from}" to start a road from`);
  if (!map.buildings[to]) throw new Error(`no building "${to}" to end a road at`);
  if (from === to) throw new Error('a road joins two buildings');
  for (const h of via) if (!map.hexes?.[h]) throw new Error(`no hex "${h}" for a road to pass through`);
  const bends = via.map((h, k) => bendAt(at[k]?.[0], at[k]?.[1]));
  return { from, to, via: [...via], ...(bends.some(([x, y]) => x || y) ? { at: bends } : {}) };
}

/**
 * A road's course on the current grid: the hexes it stops at (its ends' hexes, and the waypoints that still have a cell),
 * and every cell it crosses, in order, once each; `hexes` are the ids of those cells that have hex records.
 * @param {object} map
 * @param {{id: string, from: string, to: string, via: string[]}} road  As roadList gives it.
 * @param {(offsets: Array<{i, j}>) => Array<{i, j}>} pathOf  The grid's line through the stops (Foundry's getDirectPath).
 * @returns {object|null}  Null when an end's building is gone or its hex has no cell: such a road isn't drawn, and the
 *   rules don't see it.
 */
export function roadCourse(map, road, pathOf) {
  const ends = [map?.buildings?.[road.from], map?.buildings?.[road.to]];
  if (!ends[0] || !ends[1]) return null;
  const at = (id) => {
    const h = map.hexes?.[id];
    return h && h.i != null && h.j != null ? { id, i: h.i, j: h.j } : null;
  };
  const [a, b] = [at(ends[0].hex), at(ends[1].hex)];
  if (!a || !b) return null;
  // A waypoint off its hex's middle carries where it sits (`at`); one in the middle is as it always was.
  const bend = (stop, k) => {
    const [x, y] = road.at?.[k] ?? [0, 0];
    return stop && (x || y) ? { ...stop, at: [x, y] } : stop;
  };
  const stops = [a, ...road.via.map((id, k) => bend(at(id), k)).filter(Boolean), b];
  const cells = [];
  const seen = new Set();
  for (const { i, j } of pathOf(stops.map(({ i, j }) => ({ i, j })))) {
    const key = `${i}_${j}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cells.push({ i, j });
  }
  const hexes = cells.map(({ i, j }) => map.ids?.[`${i}_${j}`]).filter(Boolean);
  return { ...road, stops, cells, hexes };
}

/** Every road's course (roadCourse), leaving out those that can't be laid now. */
export const roadCourses = (map, pathOf) => roadList(map).map((r) => roadCourse(map, r, pathOf)).filter(Boolean);

/**
 * A curve through every one of the points given, as a polyline close enough to draw: a centripetal Catmull-Rom spline,
 * which passes through each point, turns without corners and never loops back on itself however unevenly the points
 * are spaced. Two points are the straight line between them.
 * @param {Array<{x, y}>} points
 * @param {number} [step=8]  About how long each piece of the polyline is.
 * @returns {Array<{x, y}>}
 */
export function smoothPath(points, step = 8) {
  // Points on top of each other would divide by nothing: one of each run is enough.
  const pts = points.filter((p, k) => k === 0 || Math.hypot(p.x - points[k - 1].x, p.y - points[k - 1].y) > 1e-6).map((p) => ({ x: p.x, y: p.y }));
  if (pts.length < 3) return pts;
  const knot = (a, b) => Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y));
  // The ends are doubled outwards, so the curve leaves and arrives along its first and last stretch.
  const mirror = (a, b) => ({ x: 2 * a.x - b.x, y: 2 * a.y - b.y });
  const all = [mirror(pts[0], pts[1]), ...pts, mirror(pts.at(-1), pts.at(-2))];
  const out = [pts[0]];
  for (let k = 1; k < all.length - 2; k++) {
    const [p0, p1, p2, p3] = [all[k - 1], all[k], all[k + 1], all[k + 2]];
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const pieces = Math.max(2, Math.min(48, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / Math.max(1, step))));
    const mix = (a, b, ta, tb, t) => ({ x: (a.x * (tb - t) + b.x * (t - ta)) / (tb - ta), y: (a.y * (tb - t) + b.y * (t - ta)) / (tb - ta) });
    for (let n = 1; n <= pieces; n++) {
      if (n === pieces) { out.push({ x: p2.x, y: p2.y }); break; }
      const t = t1 + ((t2 - t1) * n) / pieces;
      const a1 = mix(p0, p1, t0, t1, t);
      const a2 = mix(p1, p2, t1, t2, t);
      const a3 = mix(p2, p3, t2, t3, t);
      const b1 = mix(a1, a2, t0, t2, t);
      const b2 = mix(a2, a3, t1, t3, t);
      out.push(mix(b1, b2, t1, t2, t));
    }
  }
  return out;
}

/** Whether a road's course crosses a cell. */
export const crosses = (course, { i, j }) => course.cells.some((c) => c.i === i && c.j === j);

/**
 * A polyline cut into dashes, `dash` long with `gap` between, the pattern running on across its corners: each dash is a
 * short polyline of its own (two points, or more where it turns a corner).
 * @param {Array<{x, y}>} points
 * @returns {Array<Array<{x, y}>>}
 */
export function dashes(points, dash, gap) {
  const out = [];
  let on = true;
  let left = dash; // what's left of the current dash or gap
  for (let k = 1; k < points.length; k++) {
    const [p, q] = [points[k - 1], points[k]];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    let t = 0;
    while (t < length) {
      const step = Math.min(left, length - t);
      const a = { x: p.x + ((q.x - p.x) * t) / length, y: p.y + ((q.y - p.y) * t) / length };
      const b = { x: p.x + ((q.x - p.x) * (t + step)) / length, y: p.y + ((q.y - p.y) * (t + step)) / length };
      if (on) {
        // Join a dash that runs on across a corner.
        const last = out.at(-1);
        if (last && t === 0 && left < dash) last.push(b);
        else out.push([a, b]);
      }
      t += step;
      left -= step;
      if (left <= 1e-9) { on = !on; left = on ? dash : gap; }
    }
  }
  return out;
}
