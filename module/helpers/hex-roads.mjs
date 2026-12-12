/**
 * City Building, phase 4, the pure part: roads between buildings. No Foundry here (it runs under node:test); rules/city/
 * stores them in the scene's flags, lays them with the GM's road tool and draws them dashed.
 *
 * A road lives in the hex map's `roads` (`flags.sacadia.hexMap.roads`), keyed on a minted id of its own:
 *   roads: { roadId: { from: buildingId, to: buildingId, via: [hexId, …] } }
 * Its ends are buildings and its waypoints are hexes, all by id, so a re-gridded map, or a building moved to another hex,
 * carries it along. Its course (the cells it crosses) is worked out on the current grid each time, never stored.
 */

/** The map's roads as a list, each with its id, in the order they were laid. */
export const roadList = (map) => Object.entries(map?.roads ?? {}).map(([id, r]) => ({ id, from: r.from, to: r.to, via: [...(r.via ?? [])] }));

/** The roads with a building at one end. */
export const roadsOf = (map, buildingId) => roadList(map).filter((r) => r.from === buildingId || r.to === buildingId);

/**
 * A road's data, checked against the map: two different buildings on it, and waypoints that are hexes of it.
 * @returns {{from: string, to: string, via: string[]}}
 */
export function cleanRoad(map, { from, to, via = [] }) {
  if (!map?.buildings?.[from]) throw new Error(`no building "${from}" to start a road from`);
  if (!map.buildings[to]) throw new Error(`no building "${to}" to end a road at`);
  if (from === to) throw new Error('a road joins two buildings');
  for (const h of via) if (!map.hexes?.[h]) throw new Error(`no hex "${h}" for a road to pass through`);
  return { from, to, via: [...via] };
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
  const stops = [a, ...road.via.map(at).filter(Boolean), b];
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
