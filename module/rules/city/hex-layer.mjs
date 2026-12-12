/**
 * City Building: the hex layer. For everyone, while City Building is on, it colors each hex an organization holds (phase 2)
 * and draws the border of each one's territory, showing a player only the organizations Augur: Nexus lets them see; and it
 * draws each building's symbol and name in its hex (phase 3), a hidden one for the GM only. For the GM (scene control
 * "City Building"), while it's active, it also draws the scene's hex grid, marks the hexes that have data, and a click on
 * a hex selects it and opens the hex inspector.
 */
import { territories } from '../../helpers/hexmap.mjs';
import { buildingList, buildingSlots, buildingType } from '../../helpers/hex-buildings.mjs';
import { hexGridOf, hexMapOf } from './store.mjs';
import { faction } from './factions.mjs';
import { HexInspector } from './hex-inspector.mjs';

const OUTLINE = { width: 2, color: 0xf2e6c9, alpha: 0.5 };
const FILLED = { color: 0xd4a53c, alpha: 0.2 };
const SELECTED = { width: 4, color: 0xd4a53c, alpha: 1 };
const TERRITORY = { fill: 0.3, border: 4, borderAlpha: 0.9 };
const BUILDING = { backdrop: 0x1a1208, backdropAlpha: 0.8, ring: 0xd4a53c, hiddenAlpha: 0.45, unknownIcon: 'icons/svg/hazard.svg' };
/** The property whose value is a hex's owner (registered when Augur: Nexus is active). */
export const OWNER = 'owner';
/** Points as the flat list PIXI's polygons take. */
const flat = (points) => points.flatMap((p) => [p.x, p.y]);
const enabled = () => game.settings.get('sacadia', 'cityBuilding');

/**
 * What a user sees of the scene's territories: for each organization they may see, its color, its hexes and the edges
 * of its territory (each a pair of points: a hex's side whose neighbour has another owner, or none).
 * @returns {Array<{id: string, name: string, color: string, hexes: object[], edges: Array<[{x, y}, {x, y}]>}>}
 */
export function territoryView(scene, user = game.user) {
  const grid = hexGridOf(scene);
  const map = hexMapOf(scene);
  const groups = territories(map, OWNER);
  const ownerOf = new Map();
  for (const [id, hexes] of groups) for (const h of hexes) ownerOf.set(`${h.i}_${h.j}`, id);
  const out = [];
  for (const [id, hexes] of groups) {
    const f = faction(id, user);
    if (!f?.visible) continue;
    const edges = [];
    for (const h of hexes) {
      const c = grid.getCenterPoint(h);
      const v = grid.getVertices(h);
      for (let k = 0; k < v.length; k++) {
        const a = v[k];
        const b = v[(k + 1) % v.length];
        // The neighbour across this side: the centre mirrored through the side's midpoint.
        const n = grid.getOffset({ x: a.x + b.x - c.x, y: a.y + b.y - c.y });
        if (ownerOf.get(`${n.i}_${n.j}`) !== id) edges.push([a, b]);
      }
    }
    out.push({ ...f, hexes, edges });
  }
  return out;
}

/**
 * What a user sees of the scene's buildings: each in a placed hex (a hidden one for the GM only), where it's drawn (its
 * hex's centre and its slot among the hex's buildings), its symbol and its name.
 * @returns {Array<{id: string, hex: string, type: string, name: string, hidden: boolean, icon: string, known: boolean,
 *   x: number, y: number, above: boolean, slots: number}>}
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
        known: !!type, x: c.x + slots[k].x, y: c.y + slots[k].y, above: slots[k].above, slots: list.length });
    });
  }
  return out;
}

export class HexLayer extends foundry.canvas.layers.InteractionLayer {
  static get layerOptions() {
    return foundry.utils.mergeObject(super.layerOptions, { name: 'sacadiaHexes', zIndex: 150 });
  }

  /** The GM's control, when City Building is on in this world. */
  static prepareSceneControls() {
    if (!game.user.isGM || !game.settings.get('sacadia', 'cityBuilding')) return null;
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
      },
    };
  }

  /** The selected hex's offset, or null. */
  selected = null;

  /**
   * The graphics: the territories (everyone's), the grid and the hexes with data (the GM's), the buildings (everyone's),
   * the selection on top.
   */
  #territory = null;
  #grid = null;
  #buildings = null;
  #names = null;
  #selection = null;
  /** Symbols asked for, each once: the layer is drawn again when one's in (one that fails is left out, not retried). */
  #requested = new Set();

  async _draw() {
    this.#territory = this.addChild(new PIXI.Graphics());
    this.#grid = this.addChild(new PIXI.Graphics());
    this.#buildings = this.addChild(new PIXI.Container());
    this.#names = this.addChild(new PIXI.Container()); // over every symbol, so none hides a name
    this.#selection = this.addChild(new PIXI.Graphics());
    this.selected = null;
    this.refresh();
  }

  async _tearDown(options) {
    this.#territory = this.#grid = this.#buildings = this.#names = this.#selection = null;
    return super._tearDown(options);
  }

  _activate() { this.refresh(); }

  _deactivate() { this.refresh(); }

  /** How many hex outlines the overlay last drew (for tests and the curious). */
  drawnCells = 0;

  /** The territories last drawn, as territoryView gave them (for tests and the curious). */
  drawnTerritories = [];

  /** The buildings last drawn, as buildingView gave them (for tests and the curious). */
  drawnBuildings = [];

  /** Draw everything again from the scene's hex map. */
  refresh() {
    const t = this.#territory;
    if (!t || t.destroyed) return;
    for (const g of [t, this.#grid, this.#selection]) g.clear();
    for (const c of [...this.#buildings.removeChildren(), ...this.#names.removeChildren()]) c.destroy({ children: true });
    this.drawnCells = 0;
    this.drawnTerritories = [];
    this.drawnBuildings = [];
    if (!canvas.scene || !enabled()) return;
    const grid = hexGridOf(canvas.scene);

    this.drawnTerritories = territoryView(canvas.scene);
    for (const { color, hexes } of this.drawnTerritories) {
      const c = foundry.utils.Color.from(color);
      for (const h of hexes) t.beginFill(c, TERRITORY.fill).drawPolygon(flat(grid.getVertices(h))).endFill();
    }
    for (const { color, edges } of this.drawnTerritories) {
      t.lineStyle({ width: TERRITORY.border, color: foundry.utils.Color.from(color), alpha: TERRITORY.borderAlpha });
      for (const [a, b] of edges) t.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }

    this.#drawBuildings(grid);

    if (!this.active) return;
    const g = this.#grid;
    const map = hexMapOf(canvas.scene);
    for (const id of Object.values(map.ids)) {
      const h = map.hexes[id];
      if (h?.i == null) continue;
      g.beginFill(FILLED.color, FILLED.alpha).drawPolygon(flat(grid.getVertices(h))).endFill();
    }
    g.lineStyle(OUTLINE);
    const [i0, j0, i1, j1] = grid.getOffsetRange(canvas.dimensions.sceneRect);
    for (let i = i0; i < i1; i++) {
      for (let j = j0; j < j1; j++) { g.drawPolygon(flat(grid.getVertices({ i, j }))); this.drawnCells++; }
    }
    if (this.selected) this.#selection.lineStyle(SELECTED).drawPolygon(flat(grid.getVertices(this.selected)));
  }

  /** Each building's symbol on a dark disc, its name beneath it or above (buildingSlots). */
  #drawBuildings(grid) {
    this.drawnBuildings = buildingView(canvas.scene);
    const r = Math.min(grid.sizeX, grid.sizeY) / 2;
    for (const b of this.drawnBuildings) {
      const size = Math.round(r * (b.slots === 1 ? 0.8 : 0.5));
      const mark = this.#buildings.addChild(new PIXI.Container());
      mark.position.set(b.x, b.y);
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
      if (!b.name) continue;
      const style = CONFIG.canvasTextStyle.clone();
      style.fontSize = Math.max(12, Math.round(r * (b.slots === 1 ? 0.3 : 0.22)));
      const label = this.#names.addChild(new foundry.canvas.containers.PreciseText(b.name, style));
      label.alpha = mark.alpha;
      label.anchor.set(0.5, b.above ? 1 : 0);
      label.position.set(b.x, b.above ? b.y - size / 2 - 6 : b.y + size / 2 + 6);
    }
  }

  /** The offset of the hex under a point on the canvas. */
  offsetAt(point) {
    const { i, j } = hexGridOf(canvas.scene).getOffset(point);
    return { i, j };
  }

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

  _onClickLeft(event) {
    if (!game.user.isGM) return;
    this.select(this.offsetAt(event.getLocalPosition(canvas.stage)));
  }
}
