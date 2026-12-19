/**
 * City Building: the hex layer. For everyone, while City Building is on, it colors each hex an organization holds (phase 2)
 * and draws the border of each one's territory, showing a player only the organizations Augur: Nexus lets them see; and it
 * draws each building's symbol and name in its hex (phase 3), a hidden one for the GM only, and the roads between them,
 * dashed (phase 4), a road to a hidden building for the GM only; and, while a user has them on, the stats of the hexes,
 * cities and townships (map-stats.mjs). For the GM (scene control "City Building"), while it's
 * active, it also draws the scene's hex grid, marks the hexes that have data, and outlines each township in dashes with
 * its name (phase 6), the one whose window is open filled. With the control's inspect tool a click on a hex selects it
 * and opens the hex inspector; with its road tool, clicks lay a road: on a building to start, on hexes for the road to
 * pass through, on another building to finish (a right-click or Escape drops it); with its township tool, clicks put
 * hexes in the township being painted or take them out (its window's "Paint hexes" starts it; a right-click or Escape
 * stops it); with its paint tool, a click or a drag across hexes sets one property on each (hex-paint.mjs: its palette
 * says which, and to what), and the map shows that property's values while the tool is in hand.
 */
import { territories, offsetKey } from '../../helpers/hexmap.mjs';
import { buildingList, buildingSlots, buildingType } from '../../helpers/hex-buildings.mjs';
import { makeRoom, mapStats } from '../../helpers/hex-stats.mjs';
import { cityStats } from '../../helpers/hex-cities.mjs';
import { bendAt, dashes, smoothPath } from '../../helpers/hex-roads.mjs';
import { townshipList, townshipStats } from '../../helpers/hex-townships.mjs';
import { addRoad, changeTownshipHexes, hasHexMap, hexGridOf, hexIdAt, hexMapOf, mapContextOf, paintHexes, roadCoursesOf } from './store.mjs';
import { HexPaint } from './hex-paint.mjs';
import { OWNER, faction } from './factions.mjs';
import { STATS_TOOL, StatPainter, statView, statsShown, statsTool } from './map-stats.mjs';
import { HexInspector } from './hex-inspector.mjs';
import { TownshipWindow } from './township-window.mjs';
import { StatsPanel } from './stats-panel.mjs';

const OUTLINE = { width: 2, color: 0xf2e6c9, alpha: 0.5 };
const FILLED = { color: 0xd4a53c, alpha: 0.2 };
const SELECTED = { width: 4, color: 0xd4a53c, alpha: 1 };
/** Territories: a band of the organization's color just inside its border, a dark line on the border itself, in a hex of 100px. */
const TERRITORY = { fill: 0.42, band: 8, bandAlpha: 0.95, line: 2.5, lineColor: 0x14100a, lineAlpha: 0.9 };
const BUILDING = { backdrop: 0x1a1208, backdropAlpha: 0.8, ring: 0xd4a53c, hiddenAlpha: 0.45, unknownIcon: 'icons/svg/hazard.svg' };
/** Roads: dark dashes on a pale halo, in a hex of 100px (they scale with the grid). The road being laid is gold. */
const ROAD = { width: 4, halo: 8, color: 0x3a2412, haloColor: 0xf2e6c9, haloAlpha: 0.6, dash: 14, gap: 10, hiddenAlpha: 0.45, step: 8 };

/** How much bigger than in a 100px hex the roads are drawn on a grid. */
const roadScale = (grid) => Math.min(grid.sizeX, grid.sizeY) / 100;

/** Where a road's waypoint is drawn: its hex's middle, moved by where in the hex it sits (`at`, parts of the hex's size). */
function bendPoint(grid, stop) {
  const c = grid.getCenterPoint(stop);
  const [dx, dy] = stop.at ?? [0, 0];
  return { x: c.x + dx * grid.sizeX, y: c.y + dy * grid.sizeY };
}
const DRAFT = { color: 0xd4a53c, alpha: 0.95, cell: { width: 3, color: 0xd4a53c, alpha: 0.8 } };
/** The paint tool: the brush's property on each hex (a choice in its color, a number deeper the higher it is), and the stroke being dragged. */
const PAINT = { color: 0xd4a53c, choice: 0.5, low: 0.15, high: 0.65, stroke: { color: 0xffffff, alpha: 0.35 } };
/** Townships (the GM's, while the layer is active): a border dashed in the organization's color (gold for none) on a pale line, so it reads over a territory's. */
const TOWNSHIP = { width: 3, alpha: 0.95, under: 0xf2e6c9, dash: 10, gap: 6, color: '#d4a53c', open: 0.22, painting: 0.35 };
/** Points as the flat list PIXI's polygons take. */
const flat = (points) => points.flatMap((p) => [p.x, p.y]);
const enabled = () => game.settings.get('sacadia', 'cityBuilding');

/**
 * What a user sees of the scene's territories: for each organization they may see, its color, its hexes and the edges
 * of its territory (each a pair of points: a hex's side whose neighbour has another owner, or none), with the band inside
 * each edge (four points).
 * @returns {Array<{id: string, name: string, color: string, hexes: object[], edges: Array<[{x, y}, {x, y}]>, bands: Array<Array<{x, y}>>}>}
 */
export function territoryView(scene, user = game.user) {
  const grid = hexGridOf(scene);
  const map = hexMapOf(scene);
  const groups = territories(map, OWNER, mapContextOf(scene));
  const ownerOf = new Map();
  for (const [id, hexes] of groups) for (const h of hexes) ownerOf.set(`${h.i}_${h.j}`, id);
  const out = [];
  for (const [id, hexes] of groups) {
    const f = faction(id, user);
    if (!f?.visible) continue;
    const bands = [];
    const edges = borderOf(grid, hexes, (n) => ownerOf.get(offsetKey(n)) !== id, bands);
    out.push({ ...f, hexes, edges, bands });
  }
  return out;
}

/**
 * The sides of some hexes whose neighbour isn't one of them (each a pair of points): the border around them. Given
 * `bands`, it's filled with the strip just inside each side (four points), each meeting the next one's without a gap: at a
 * corner the border turns at, both end on the line to the hex's centre; where it goes on along the next hex, on the side
 * the two hexes share.
 */
function borderOf(grid, hexes, outside, bands = null) {
  const edges = [];
  const depth = TERRITORY.band / 100 * Math.min(grid.sizeX, grid.sizeY) / Math.sin(Math.PI / 3);
  const toward = (p, q) => { const d = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: p.x + (q.x - p.x) * depth / d, y: p.y + (q.y - p.y) * depth / d }; };
  for (const h of hexes) {
    const c = grid.getCenterPoint(h);
    const v = grid.getVertices(h);
    // Whether each side is on the border. The neighbour across a side: the centre mirrored through the side's midpoint.
    const open = v.map((a, k) => { const b = v[(k + 1) % v.length]; return outside(grid.getOffset({ x: a.x + b.x - c.x, y: a.y + b.y - c.y })); });
    for (let k = 0; k < v.length; k++) {
      if (!open[k]) continue;
      const [before, after] = [(k + v.length - 1) % v.length, (k + 1) % v.length];
      const [a, b] = [v[k], v[after]];
      edges.push([a, b]);
      bands?.push([a, b, toward(b, open[after] ? c : v[(k + 2) % v.length]), toward(a, open[before] ? c : v[before])]);
    }
  }
  return edges;
}

/**
 * The scene's townships as the GM's layer draws them: each with its organization's color (gold for none), its placed
 * hexes, its border's sides, and where its name goes (the centre of the hex nearest the middle of them all; null when none
 * has a cell).
 * @returns {Array<{id: string, name: string, faction: string, color: string, hexes: object[], edges: Array<[{x, y}, {x, y}]>, label: {x, y}|null}>}
 */
export function townshipView(scene) {
  const grid = hexGridOf(scene);
  const map = hexMapOf(scene);
  return townshipList(map).map((t) => {
    const hexes = t.hexes.map((id) => ({ id, ...map.hexes[id] })).filter((h) => h.i != null && h.j != null);
    const cells = new Set(hexes.map(offsetKey));
    const centres = hexes.map((h) => { const c = grid.getCenterPoint(h); return { x: c.x, y: c.y }; });
    const mid = { x: centres.reduce((n, c) => n + c.x, 0) / (centres.length || 1), y: centres.reduce((n, c) => n + c.y, 0) / (centres.length || 1) };
    const label = centres.reduce((best, c) => (!best || Math.hypot(c.x - mid.x, c.y - mid.y) < Math.hypot(best.x - mid.x, best.y - mid.y) ? c : best), null);
    return { id: t.id, name: t.name, faction: t.faction, color: faction(t.faction)?.color ?? TOWNSHIP.color, hexes,
      edges: borderOf(grid, hexes, (n) => !cells.has(offsetKey(n))), label };
  });
}

/**
 * What a user sees of the scene's buildings: each in a placed hex (a hidden one for the GM only), where it's drawn (its
 * hex's centre and its slot among the hex's buildings), its symbol and its name.
 * @returns {Array<{id: string, hex: string, type: string, name: string, hidden: boolean, icon: string, known: boolean,
 *   x: number, y: number, cx: number, cy: number, above: boolean, slots: number}>}  (cx, cy: its hex's centre)
 */
export function buildingView(scene, user = game.user) {
  const grid = hexGridOf(scene);
  const map = hexMapOf(scene);
  const r = Math.min(grid.sizeX, grid.sizeY) / 2;
  const byHex = new Map();
  for (const b of buildingList(map)) {
    const h = map.hexes[b.hex];
    if (h?.i == null || h?.j == null || (b.hidden && !user?.isGM)) continue;
    if (!byHex.has(b.hex)) byHex.set(b.hex, { h, list: [] });
    byHex.get(b.hex).list.push(b);
  }
  const out = [];
  for (const { h, list } of byHex.values()) {
    const c = grid.getCenterPoint(h);
    const slots = buildingSlots(list.length, r);
    list.forEach((b, k) => {
      const type = buildingType(b.type);
      out.push({ id: b.id, hex: b.hex, type: b.type, name: b.name ?? '', hidden: !!b.hidden, icon: type?.icon ?? BUILDING.unknownIcon,
        known: !!type, x: c.x + slots[k].x, y: c.y + slots[k].y, cx: c.x, cy: c.y, above: slots[k].above, slots: list.length });
    });
  }
  return out;
}

/**
 * What a user sees of the scene's roads: each between two buildings they see (so a road to a hidden building is the GM's
 * only, and dimmed), as the points it passes through (its ends' symbols, and its waypoints where they sit in their
 * hexes), the curve drawn through those points, and the cells it crosses.
 * @param {object[]} [buildings]  The buildings as buildingView gives them to this user, if already at hand.
 * @returns {Array<{id: string, from: string, to: string, hidden: boolean, points: Array<{x, y}>, curve: Array<{x, y}>, cells: Array<{i, j}>}>}
 */
export function roadView(scene, user = game.user, buildings = buildingView(scene, user)) {
  const grid = hexGridOf(scene);
  const at = new Map(buildings.map((b) => [b.id, b]));
  const out = [];
  for (const course of roadCoursesOf(scene)) {
    const [a, b] = [at.get(course.from), at.get(course.to)];
    if (!a || !b) continue;
    const via = course.stops.slice(1, -1).map((s) => bendPoint(grid, s));
    const points = [{ x: a.x, y: a.y }, ...via, { x: b.x, y: b.y }];
    out.push({ id: course.id, from: course.from, to: course.to, hidden: a.hidden || b.hidden,
      points, curve: smoothPath(points, ROAD.step * roadScale(grid)), cells: course.cells });
  }
  return out;
}

/** Draw polylines as dashes (helpers/hex-roads.mjs dashes) on a Graphics, in the line style it has. */
function drawDashes(g, points, dash, gap) {
  for (const d of dashes(points, dash, gap)) {
    g.moveTo(d[0].x, d[0].y);
    for (const p of d.slice(1)) g.lineTo(p.x, p.y);
  }
}

export class HexLayer extends foundry.canvas.layers.InteractionLayer {
  static get layerOptions() {
    return foundry.utils.mergeObject(super.layerOptions, { name: 'sacadiaHexes', zIndex: 150 });
  }

  /**
   * The GM's control, when City Building is on in this world. Inspect and the paint tool are always there: a value set
   * with either starts a map. The road and township tools and the stats button need a map, and show once the scene has one.
   */
  static prepareSceneControls() {
    if (!game.user.isGM || !game.settings.get('sacadia', 'cityBuilding')) return null;
    const mapped = hasHexMap(canvas?.scene);
    return {
      name: 'sacadiaHexes',
      order: 20,
      title: 'SACADIA.City.Control',
      layer: 'sacadiaHexes',
      icon: 'fa-solid fa-city',
      onChange: (event, active) => { if (active) canvas.sacadiaHexes?.activate(); },
      activeTool: 'inspect',
      tools: {
        inspect: { name: 'inspect', order: 1, title: 'SACADIA.City.Inspect', icon: 'fa-solid fa-magnifying-glass-location' },
        ...(mapped ? {
          road: { name: 'road', order: 2, title: 'SACADIA.City.RoadTool', icon: 'fa-solid fa-route',
            onChange: (event, active) => { if (!active) canvas.sacadiaHexes?.cancelRoad(); } },
          township: { name: 'township', order: 3, title: 'SACADIA.City.TownshipTool', icon: 'fa-solid fa-paintbrush',
            onChange: (event, active) => canvas.sacadiaHexes?._onTownshipTool(active) },
        } : {}),
        // Painting starts a map as well as Inspect does: it's there from the first.
        paint: { name: 'paint', order: 4, title: 'SACADIA.City.PaintTool', icon: 'fa-solid fa-fill-drip',
          onChange: (event, active) => canvas.sacadiaHexes?._onPaintTool(active) },
        ...(mapped ? { [STATS_TOOL]: statsTool(5) } : {}),
      },
    };
  }

  /** The selected hex's offset, or null. */
  selected = null;

  /**
   * The road the GM is laying with the road tool: the building it starts at, the cells clicked for it to pass through,
   * and where the pointer is. Null when none is.
   * @type {{from: string, via: Array<{i, j, at?: [number, number]}>, pointer: {x, y}}|null}
   */
  roadDraft = null;

  /** The township being painted with the township tool (its id), or null. */
  painting = null;

  /** The cells a drag with the paint tool has crossed so far (their keys → offsets), or null when none is under way. */
  stroke = null;

  /**
   * The graphics: the territories (everyone's), the grid and the hexes with data (the GM's), the territories' borders over
   * those, the roads, buildings and stats (everyone's), the road being laid and the selection on top.
   */
  #territory = null;
  #grid = null;
  #borders = null;
  #townships = null;
  #roads = null;
  #buildings = null;
  #names = null;
  #stats = null;
  #draft = null;
  #selection = null;
  /** Symbols asked for, each once: the layer is drawn again when one's in (one that fails is left out, not retried). */
  #requested = new Set();

  async _draw() {
    this.#territory = this.addChild(new PIXI.Graphics());
    this.#grid = this.addChild(new PIXI.Graphics());
    this.#borders = this.addChild(new PIXI.Graphics()); // over the grid's outlines, which would hide them
    this.#townships = this.addChild(new PIXI.Graphics());
    this.#roads = this.addChild(new PIXI.Graphics());
    this.#buildings = this.addChild(new PIXI.Container());
    this.#names = this.addChild(new PIXI.Container()); // over every symbol, so none hides a name
    this.#stats = this.addChild(new PIXI.Container());
    this.#draft = this.addChild(new PIXI.Graphics());
    this.#selection = this.addChild(new PIXI.Graphics());
    this.selected = null;
    this.refresh();
  }

  async _tearDown(options) {
    this.cancelRoad();
    this.painting = null;
    this.#territory = this.#grid = this.#borders = this.#townships = this.#roads = this.#buildings = this.#names = this.#stats = this.#draft = this.#selection = null;
    return super._tearDown(options);
  }

  _activate() {
    this.refresh();
    StatsPanel.sync();
  }

  _deactivate() {
    this.cancelRoad();
    this.stopPainting();
    this.stroke = null;
    HexPaint.shut();
    this.refresh();
    StatsPanel.sync();
  }

  /** How many hex outlines the overlay last drew (for tests and the curious). */
  drawnCells = 0;

  /** The territories last drawn, as territoryView gave them (for tests and the curious). */
  drawnTerritories = [];

  /** The buildings last drawn, as buildingView gave them (for tests and the curious). */
  drawnBuildings = [];

  /** The roads last drawn, as roadView gave them (for tests and the curious). */
  drawnRoads = [];

  /** The stats last drawn, as map-stats.mjs statView gave them (null while they're off). */
  drawnStats = null;

  /** The townships last drawn, as townshipView gave them (none while the layer isn't active). */
  drawnTownships = [];

  /** Draw everything again from the scene's hex map. */
  refresh() {
    const t = this.#territory;
    if (!t || t.destroyed) return;
    for (const g of [t, this.#grid, this.#borders, this.#townships, this.#roads, this.#draft, this.#selection]) g.clear();
    for (const c of [...this.#buildings.removeChildren(), ...this.#names.removeChildren(), ...this.#stats.removeChildren()]) c.destroy({ children: true });
    this.drawnCells = 0;
    this.drawnTerritories = [];
    this.drawnBuildings = [];
    this.drawnRoads = [];
    this.drawnTownships = [];
    this.drawnStats = null;
    if (!canvas.scene || !enabled()) { this.cancelRoad(); return; }
    const grid = hexGridOf(canvas.scene);

    const stats = this.drawnStats = statsShown() ? statView(canvas.scene) : null;
    const painter = stats ? new StatPainter(this.#stats, stats, HexLayer.#scale(grid), () => this.refresh()) : null;
    // Shaded by one stat, the hexes are that stat's: the territories keep their borders only.
    const shaded = !!stats?.range;
    painter?.shade(t, grid);

    this.drawnTerritories = territoryView(canvas.scene);
    if (!shaded) for (const { color, hexes } of this.drawnTerritories) {
      const c = foundry.utils.Color.from(color);
      for (const h of hexes) t.beginFill(c, TERRITORY.fill).drawPolygon(flat(grid.getVertices(h))).endFill();
    }
    const borders = this.#borders;
    for (const { color, bands } of this.drawnTerritories) {
      const c = foundry.utils.Color.from(color);
      for (const band of bands) borders.beginFill(c, TERRITORY.bandAlpha).drawPolygon(flat(band)).endFill();
    }
    borders.lineStyle({ width: TERRITORY.line * HexLayer.#scale(grid), color: TERRITORY.lineColor, alpha: TERRITORY.lineAlpha,
      cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    for (const { edges } of this.drawnTerritories) for (const [a, b] of edges) borders.moveTo(a.x, a.y).lineTo(b.x, b.y);

    this.drawnBuildings = buildingView(canvas.scene);
    this.drawnRoads = roadView(canvas.scene, game.user, this.drawnBuildings);
    this.#drawRoads(grid);
    this.#drawBuildings(grid, painter);
    painter?.hexes(new Set(this.drawnBuildings.map((b) => b.hex)));
    // A road being laid to a building that's gone (removed meanwhile) is dropped.
    if (this.roadDraft && !this.drawnBuildings.some((b) => b.id === this.roadDraft.from)) this.cancelRoad();
    this.#drawDraft();

    if (!this.active) return;
    const g = this.#grid;
    const map = hexMapOf(canvas.scene);
    // A hex in a territory is marked by its color already: gold over that would only muddy it.
    const held = new Set(this.drawnTerritories.flatMap((x) => x.hexes.map(offsetKey)));
    const brushing = ui.controls?.tool?.name === 'paint';
    if (brushing) this.#drawBrush(g, grid, map);
    else if (!shaded) for (const id of Object.values(map.ids)) {
      const h = map.hexes[id];
      if (h?.i == null || held.has(offsetKey(h))) continue;
      g.beginFill(FILLED.color, FILLED.alpha).drawPolygon(flat(grid.getVertices(h))).endFill();
    }
    g.lineStyle(OUTLINE);
    const [i0, j0, i1, j1] = grid.getOffsetRange(canvas.dimensions.sceneRect);
    for (let i = i0; i < i1; i++) {
      for (let j = j0; j < j1; j++) { g.drawPolygon(flat(grid.getVertices({ i, j }))); this.drawnCells++; }
    }
    this.#drawTownships(grid, painter);
    if (this.selected) this.#selection.lineStyle(SELECTED).drawPolygon(flat(grid.getVertices(this.selected)));
  }

  /** How much bigger than in a 100px hex the roads are drawn on this grid. */
  static #scale(grid) { return roadScale(grid); }

  /**
   * The paint tool's view: each hex filled by the base value it holds of the brush's property (a choice in its color, a
   * number in gold, deeper the higher it is, a box that's ticked in gold), and the stroke being dragged in white.
   */
  #drawBrush(g, grid, map) {
    const prop = HexPaint.property;
    if (!prop) return;
    const placed = Object.values(map.ids).map((id) => map.hexes[id]).filter((h) => h?.i != null);
    const colors = prop.choices ? new Map(prop.choices().map((c) => [String(c.value), c.color])) : null;
    const values = placed.map((h) => Number(h.base?.[prop.key])).filter((n) => Number.isFinite(n));
    const [min, max] = [Math.min(...values), Math.max(...values)];
    for (const h of placed) {
      const v = h.base?.[prop.key];
      if (v === undefined || v === '' || v === false || v === null) continue;
      let [color, alpha] = [PAINT.color, PAINT.choice];
      if (colors) color = colors.get(String(v)) ? foundry.utils.Color.from(colors.get(String(v))) : PAINT.color;
      else if (prop.type === 'number') alpha = max > min ? PAINT.low + ((v - min) / (max - min)) * (PAINT.high - PAINT.low) : PAINT.high;
      g.beginFill(color, alpha).drawPolygon(flat(grid.getVertices(h))).endFill();
    }
    for (const o of this.stroke?.values() ?? []) g.beginFill(PAINT.stroke.color, PAINT.stroke.alpha).drawPolygon(flat(grid.getVertices(o))).endFill();
  }

  /** Each road dashed, every halo first so no road's halo covers another's dashes. */
  #drawRoads(grid) {
    const g = this.#roads;
    const k = HexLayer.#scale(grid);
    const line = { cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND };
    for (const halo of [true, false]) {
      for (const r of this.drawnRoads) {
        const alpha = r.hidden ? ROAD.hiddenAlpha : 1;
        g.lineStyle(halo ? { ...line, width: ROAD.halo * k, color: ROAD.haloColor, alpha: ROAD.haloAlpha * alpha }
          : { ...line, width: ROAD.width * k, color: ROAD.color, alpha });
        drawDashes(g, r.curve, ROAD.dash * k, ROAD.gap * k);
      }
    }
  }

  /** Each township's border in dashes of its color, and its name; the one whose window is open (or being painted) filled. */
  #drawTownships(grid, painter) {
    if (!game.user.isGM) return;
    const g = this.#townships;
    const k = HexLayer.#scale(grid);
    const open = TownshipWindow.openOn(canvas.scene);
    this.drawnTownships = townshipView(canvas.scene);
    // The township being painted was removed: there's nothing to paint any more.
    if (this.painting && !this.drawnTownships.some((t) => t.id === this.painting)) this.painting = null;
    for (const t of this.drawnTownships) {
      const color = foundry.utils.Color.from(t.color);
      const fill = this.painting === t.id ? TOWNSHIP.painting : open === t.id ? TOWNSHIP.open : 0;
      if (fill) for (const h of t.hexes) g.beginFill(color, fill).drawPolygon(flat(grid.getVertices(h))).endFill();
      g.lineStyle({ width: TOWNSHIP.width * k, color: TOWNSHIP.under, alpha: TOWNSHIP.alpha });
      for (const [a, b] of t.edges) g.moveTo(a.x, a.y).lineTo(b.x, b.y);
      g.lineStyle({ width: TOWNSHIP.width * k, color, alpha: TOWNSHIP.alpha });
      for (const e of t.edges) drawDashes(g, e, TOWNSHIP.dash * k, TOWNSHIP.gap * k);
      g.lineStyle(0);
      if (!t.label || !t.name) continue;
      const style = CONFIG.canvasTextStyle.clone();
      style.fontSize = Math.max(12, Math.round(20 * k));
      style.fontStyle = 'italic';
      style.fill = color.mix(foundry.utils.Color.from('#ffffff'), 0.55).css; // paler: it's over its organization's own color
      const label = this.#names.addChild(new foundry.canvas.containers.PreciseText(t.name, style));
      label.anchor.set(0.5, 1);
      label.position.set(t.label.x, t.label.y - 0.36 * Math.min(grid.sizeX, grid.sizeY));
      const stats = painter?.view.townships.get(t.id);
      if (!stats) continue;
      // Its stats follow its name, the two together in the middle.
      const line = painter.line(mapStats(townshipStats()), stats, 1.25);
      const gap = 6 * k;
      const width = line.width;
      label.position.x -= (width + gap) / 2;
      line.position.set(label.x + label.width / 2 + gap, label.y - label.height / 2);
    }
  }

  /** The road being laid: from its building through the points clicked so far to the pointer, as the curve it will be, their cells outlined. */
  #drawDraft() {
    const g = this.#draft;
    if (!g || g.destroyed) return;
    g.clear();
    const d = this.roadDraft;
    const start = d && this.drawnBuildings.find((b) => b.id === d.from);
    if (!start) return;
    const grid = hexGridOf(canvas.scene);
    const k = HexLayer.#scale(grid);
    g.lineStyle(DRAFT.cell);
    for (const o of d.via) g.drawPolygon(flat(grid.getVertices(o)));
    const points = [{ x: start.x, y: start.y }, ...d.via.map((o) => bendPoint(grid, o)), d.pointer];
    g.lineStyle({ width: ROAD.width * k, color: DRAFT.color, alpha: DRAFT.alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    drawDashes(g, smoothPath(points, ROAD.step * k), ROAD.dash * k, ROAD.gap * k);
  }

  /**
   * Each building's symbol on a dark disc, its name beneath it or above (buildingSlots), and a city's stats under its name
   * (after it, where the hex has other buildings too). In a hex whose stats show, the buildings make room for them (hex-stats.mjs makeRoom).
   */
  #drawBuildings(grid, painter) {
    const r = Math.min(grid.sizeX, grid.sizeY) / 2;
    const stats = painter?.view;
    const crowded = new Set(stats ? [...stats.hexes.map((h) => h.id), ...this.drawnBuildings.filter((b) => stats.cities.has(b.id)).map((b) => b.hex)] : []);
    for (const b of this.drawnBuildings) {
      const room = crowded.has(b.hex) ? makeRoom(b.slots) : { scale: 1, down: 0 };
      const x = b.cx + (b.x - b.cx) * room.scale;
      const y = b.cy + (b.y - b.cy) * room.scale + (room.down * r) / 50;
      const small = b.slots === 1 ? 1 : room.scale; // one building's name keeps its size
      const size = Math.round(r * (b.slots === 1 ? 0.8 : 0.5) * room.scale);
      const mark = this.#buildings.addChild(new PIXI.Container());
      mark.position.set(x, y);
      mark.alpha = b.hidden ? BUILDING.hiddenAlpha : 1;
      mark.addChild(new PIXI.Graphics()).beginFill(BUILDING.backdrop, BUILDING.backdropAlpha)
        .lineStyle({ width: 2, color: BUILDING.ring, alpha: 0.9 }).drawCircle(0, 0, size / 2 + 4).endFill();
      const texture = foundry.canvas.getTexture(b.icon);
      if (texture) {
        const icon = mark.addChild(new PIXI.Sprite(texture));
        icon.anchor.set(0.5);
        icon.width = icon.height = size * 0.78;
      } else if (!this.#requested.has(b.icon)) {
        this.#requested.add(b.icon);
        foundry.canvas.loadTexture(b.icon).then((tex) => { if (tex) this.refresh(); }, () => null);
      }
      const line = stats?.cities.has(b.id) ? painter.line(mapStats(cityStats()), stats.cities.get(b.id), small) : null;
      const width = line?.width ?? 0;
      const gap = 4 * (r / 50);
      const alone = b.slots === 1;
      const way = b.above ? -1 : 1;
      let edge = y + way * (size / 2 + 6); // the name's side nearest the disc
      let end = x - width / 2; // where the stats start
      if (line) line.alpha = b.hidden || stats.hexes.some((h) => h.id === b.hex && h.hidden) ? BUILDING.hiddenAlpha : 1;
      if (b.name) {
        const style = CONFIG.canvasTextStyle.clone();
        style.fontSize = Math.max(12 * small, Math.round(r * (b.slots === 1 ? 0.3 : 0.22) * small));
        const label = this.#names.addChild(new foundry.canvas.containers.PreciseText(b.name, style));
        label.alpha = mark.alpha;
        label.anchor.set(0.5, b.above ? 1 : 0);
        label.position.set(x, edge);
        if (line && alone) edge += label.height * 0.85 + line.height / 2; // under its text, without the room around it
        else if (line) {
          label.position.x -= (width + gap) / 2;
          end = label.x + label.width / 2 + gap;
          edge += (way * label.height) / 2;
        }
      } else if (line) edge += (way * line.height) / 2;
      line?.position.set(end, edge);
    }
  }

  /** The offset of the hex under a point on the canvas. */
  offsetAt(point) {
    const { i, j } = hexGridOf(canvas.scene).getOffset(point);
    return { i, j };
  }

  /** The building drawn nearest a point in the hex under it, or null when that hex has none. */
  buildingAt(point) {
    const hex = hexIdAt(canvas.scene, this.offsetAt(point));
    let best = null;
    let near = Infinity;
    for (const b of this.drawnBuildings) {
      const d = Math.hypot(b.x - point.x, b.y - point.y);
      if (b.hex === hex && d < near) [best, near] = [b, d];
    }
    return best;
  }

  /**
   * A click with the road tool, at a point on the canvas. With no road being laid, a click on a building starts one there.
   * Then a click on another building finishes the road there (and records it), and a click anywhere else is a point for
   * the road to pass through: the hex it is in, and where in that hex it is, so the road bends where it was clicked (a
   * click on its own building does nothing). A click near a hex's middle is the middle, and so is any click with
   * `centre` (Shift held).
   * @param {{x: number, y: number}} point
   * @param {object} [options]
   * @param {boolean} [options.centre=false]  Pass through the middle of the hex, wherever in it the click was.
   * @returns {Promise<string|null>}  The new road's id when the click finished one.
   */
  async roadClick(point, { centre = false } = {}) {
    if (!game.user.isGM || !canvas.scene) return null;
    const building = this.buildingAt(point);
    const draft = this.roadDraft;
    if (!draft) {
      if (!building) {
        ui.notifications.info(game.i18n.localize('SACADIA.City.RoadStart'));
        return null;
      }
      this.roadDraft = { from: building.id, via: [], pointer: { x: point.x, y: point.y } };
      canvas.stage.on('pointermove', this.#onPointerMove);
      this.#drawDraft();
      return null;
    }
    if (building?.id === draft.from) return null;
    if (building) {
      this.cancelRoad();
      try {
        return await addRoad(canvas.scene, { from: draft.from, to: building.id, via: draft.via });
      } catch (err) {
        ui.notifications.error(err.message);
        return null;
      }
    }
    const offset = this.offsetAt(point);
    const grid = hexGridOf(canvas.scene);
    const middle = grid.getCenterPoint(offset);
    const at = centre ? [0, 0] : bendAt((point.x - middle.x) / grid.sizeX, (point.y - middle.y) / grid.sizeY);
    const last = draft.via.at(-1);
    const [lx, ly] = last?.at ?? [0, 0];
    // The same spot twice is one point; another spot in the same hex is another bend.
    if (!last || last.i !== offset.i || last.j !== offset.j || lx !== at[0] || ly !== at[1]) {
      draft.via.push(at[0] || at[1] ? { i: offset.i, j: offset.j, at } : offset);
    }
    draft.pointer = { x: point.x, y: point.y };
    this.#drawDraft();
    return null;
  }

  /** Drop the road being laid, if any. Returns whether there was one. */
  cancelRoad() {
    if (!this.roadDraft) return false;
    this.roadDraft = null;
    canvas.stage?.off('pointermove', this.#onPointerMove);
    if (this.#draft && !this.#draft.destroyed) this.#draft.clear();
    return true;
  }

  /** The road being laid follows the pointer. */
  #onPointerMove = (event) => {
    if (!this.roadDraft) return;
    this.roadDraft.pointer = event.getLocalPosition(canvas.stage);
    this.#drawDraft();
  };

  /** Select a hex and open the inspector on it. */
  select(offset) {
    this.selected = offset;
    this.refresh();
    return HexInspector.open(canvas.scene, offset);
  }

  /** Clear the selection (the inspector closed). */
  clearSelection() {
    this.selected = null;
    this.refresh();
  }

  /**
   * Paint a township's hexes: the township tool takes the clicks until painting stops (its window's "Paint hexes" starts
   * and stops it).
   */
  async paintTownship(id) {
    if (!game.user.isGM) return;
    this.painting = id;
    if (ui.controls.control?.name === 'sacadiaHexes' && ui.controls.tool?.name === 'township') this.refresh();
    else await ui.controls.activate({ control: 'sacadiaHexes', tool: 'township' });
    TownshipWindow.refresh(canvas.scene);
  }

  /** Stop painting, if painting. Returns whether it was. */
  stopPainting() {
    if (!this.painting) return false;
    this.painting = null;
    this.refresh();
    TownshipWindow.refresh(canvas.scene);
    return true;
  }

  /** Stop painting and go back to the inspect tool (leaving the township tool is what stops it). */
  async leavePainting() {
    if (this.painting) await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
  }

  /** The township tool was chosen or left: leaving it stops the painting; chosen with nothing to paint, it says how. */
  _onTownshipTool(active) {
    if (!active) this.stopPainting();
    else if (!this.painting) ui.notifications.info(game.i18n.localize('SACADIA.City.PaintHow'));
  }

  /** The paint tool was chosen or left: its palette opens and closes with it, and the map shows what it paints. */
  _onPaintTool(active) {
    if (active) HexPaint.open();
    else {
      this.stroke = null;
      HexPaint.shut();
    }
    this.refresh();
  }

  /**
   * Paint cells with the brush (hex-paint.mjs): each gets the brush's value for its property, or one drawn from its
   * range. Returns the ids of the hexes written.
   * @param {Array<{i: number, j: number}>} offsets
   */
  async paintCells(offsets) {
    if (!game.user.isGM || !canvas.scene || !HexPaint.property) return [];
    return paintHexes(canvas.scene, offsets, () => HexPaint.values());
  }

  /** A drag with the paint tool crosses these cells: every one between the last point and this is in the stroke. */
  #strokeTo(point) {
    const offset = this.offsetAt(point);
    const last = this.stroke.size ? [...this.stroke.values()].at(-1) : null;
    const cells = last ? hexGridOf(canvas.scene).getDirectPath([last, offset]) : [offset];
    for (const { i, j } of cells) this.stroke.set(offsetKey({ i, j }), { i, j });
  }

  _canDragLeftStart(user, event) {
    return user.isGM && ui.controls.tool?.name === 'paint';
  }

  /** The click that began the drag painted the first cell already: the stroke takes the rest. */
  _onDragLeftStart(event) {
    this.stroke = new Map();
    this.#strokeTo(event.interactionData.origin);
    this.#strokeTo(event.interactionData.destination);
    this.refresh();
  }

  _onDragLeftMove(event) {
    if (!this.stroke) return;
    const before = this.stroke.size;
    this.#strokeTo(event.interactionData.destination);
    if (this.stroke.size !== before) this.refresh();
  }

  _onDragLeftDrop(event) {
    if (!this.stroke) return;
    const [, ...rest] = this.stroke.values();
    this.stroke = null;
    this.paintCells(rest).catch((err) => ui.notifications.error(err.message)).finally(() => this.refresh());
  }

  _onDragLeftCancel() {
    if (!this.stroke) return;
    this.stroke = null;
    this.refresh();
  }

  /** A click with the township tool: the hex goes in the township being painted, or comes out of it. */
  async paintClick(point) {
    if (!game.user.isGM || !canvas.scene) return;
    if (!this.painting) {
      ui.notifications.info(game.i18n.localize('SACADIA.City.PaintHow'));
      return;
    }
    const offset = this.offsetAt(point);
    const id = hexIdAt(canvas.scene, offset);
    const inIt = !!id && townshipList(hexMapOf(canvas.scene)).find((t) => t.id === this.painting)?.hexes.includes(id);
    await changeTownshipHexes(canvas.scene, this.painting, inIt ? { remove: [id] } : { add: [offset] });
  }

  _onClickLeft(event) {
    if (!game.user.isGM) return;
    const point = event.getLocalPosition(canvas.stage);
    const tool = ui.controls.tool?.name;
    if (tool === 'road') this.roadClick(point, { centre: !!event.shiftKey });
    else if (tool === 'township') this.paintClick(point).catch((err) => ui.notifications.error(err.message));
    else if (tool === 'paint') this.paintCells([this.offsetAt(point)]).catch((err) => ui.notifications.error(err.message));
    else this.select(this.offsetAt(point));
  }

  /** A right-click drops the road being laid, or stops the painting (back to the inspect tool). */
  _onClickRight() { this.#dismiss(); }

  /** So does Escape (and then it does nothing else). */
  _onDismissKey() { return this.#dismiss(); }

  #dismiss() {
    if (this.cancelRoad()) return true;
    if (ui.controls.tool?.name === 'paint') {
      ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
      return true;
    }
    if (!this.painting) return false;
    this.leavePainting();
    return true;
  }
}
