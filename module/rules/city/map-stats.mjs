/**
 * City Building: stats on the map, for everyone while City Building is on. Two views (helpers/hex-stats.mjs): the tile view
 * shows every hex's stats as symbols and numbers, a city's under its name and (the GM's, like the townships themselves) a
 * township's by its name; the one-stat view shades each hex by one stat and shows its number large. A player sees the
 * stats of every hex that has any, but the ones the GM hid (the inspector's "hide" box), the cities in those, and hidden
 * cities; the GM sees the hidden ones dimmed. Each user turns the stats on and off with a button in the scene controls (the
 * tokens', and the GM's City Building), and chooses the view in a small panel that also says what each symbol means
 * (stats-panel.mjs). The choice is kept in the browser.
 */
import { hexList, hexProperties } from '../../helpers/hexmap.mjs';
import { cityStats } from '../../helpers/hex-cities.mjs';
import { townshipStats } from '../../helpers/hex-townships.mjs';
import { hasStats, mapStats, shadeOf, shadeRange, shortNumber, statColumns, statValues } from '../../helpers/hex-stats.mjs';
import { hexGridOf, resolveMapOf } from './store.mjs';

/** The tile view's name; the one-stat view's is its stat's key. */
export const TILES = 'tiles';

/** The button's name among a control's tools. */
export const STATS_TOOL = 'sacadiaStats';

/* Sizes and places are in a hex of 100px (they scale with the grid), from the hex's centre. */
const TILE = { icon: 15, number: 25, iconY: -15, numberY: 8, step: 29, width: 87 };
/** In a hex with buildings the stats are one line above them. */
const LINE = { icon: 10, number: 17, y: -26, step: 28, width: 84 };
const ALONE = { number: 40, lineNumber: 22, lineY: -28 };
const UNDER = { icon: 11, number: 15, gap: 7 };
const FADED = 0.45; // a stat at 0
const HIDDEN = { alpha: 0.5, icon: 'fa-eye-slash', size: 11, y: -42 };
const SHADE = { alpha: 0.82, pale: '#f7f1df' };
const INK = 0x14100a;
/** Every symbol and number is drawn once at this size and scaled from there. */
const GLYPH = 32;

const Color = () => foundry.utils.Color;

/* ---- what's chosen ------------------------------------------------------------------------------------------------- */

/** Register the user's choices. `onChange(shown)` is called when either changes. */
export function registerStatChoices(onChange) {
  const base = { scope: 'client', config: false };
  game.settings.register('sacadia', 'cityStatsShown', { ...base, type: Boolean, default: true, onChange: () => onChange() });
  game.settings.register('sacadia', 'cityStatsView', { ...base, type: String, default: TILES, onChange: () => onChange() });
}

/** Whether this user has the stats on. */
export const statsShown = () => game.settings.get('sacadia', 'cityStatsShown');
export const showStats = (on) => game.settings.set('sacadia', 'cityStatsShown', !!on);

/** The view chosen: TILES, or the key of the one stat shown (a stat no longer registered falls back to TILES). */
export function statsChoice() {
  const view = game.settings.get('sacadia', 'cityStatsView');
  return mapStats(hexProperties()).some((d) => d.key === view) ? view : TILES;
}
export const chooseStats = (view) => game.settings.set('sacadia', 'cityStatsView', view);

/** The button for a control's tools, pressed while the stats are on. */
export const statsTool = (order) => ({ name: STATS_TOOL, order, title: 'SACADIA.City.StatsTool', icon: 'fa-solid fa-chart-simple', toggle: true,
  active: statsShown(), onChange: (event, active) => { if (active !== statsShown()) showStats(active); } });

/** Press or release the button in every control that has it (the stats went on or off some other way). */
export function syncStatsTool() {
  const on = statsShown();
  for (const c of Object.values(ui.controls?.controls ?? {})) if (c.tools?.[STATS_TOOL]) c.tools[STATS_TOOL].active = on;
  ui.controls?.element?.querySelector(`button.tool[data-tool="${STATS_TOOL}"]`)?.setAttribute('aria-pressed', String(on));
}

/* ---- what a user sees ---------------------------------------------------------------------------------------------- */

/**
 * The stats a user sees on a scene's map.
 * @param {string} [view]  TILES, or the key of one stat.
 * @returns {{view: string, range: {min: number, max: number}|null,
 *   hexes: Array<{id: string, i: number, j: number, x: number, y: number, hidden: boolean, stats: Array<{key: string, value: number}>}>,
 *   cities: Map<string, Array<{key: string, value: number}>>, townships: Map<string, Array<{key: string, value: number}>>}}
 *   `hexes`: each placed hex with stats the user may see, its centre, and the stats in the view. `range`: what the one-stat
 *   view shades over (null in the tile view). `cities` (by their building's id) and `townships` are the tile view's.
 */
export function statView(scene, user = game.user, view = statsChoice()) {
  const grid = hexGridOf(scene);
  const { map, context, hexes, cities, townships } = resolveMapOf(scene);
  const defs = mapStats(hexProperties());
  const one = defs.find((d) => d.key === view) ?? null;
  const out = { view: one ? one.key : TILES, range: null, hexes: [], cities: new Map(), townships: new Map() };
  for (const h of hexList(map)) {
    if (h.i == null || h.j == null || (h.hidden && !user?.isGM)) continue;
    const resolved = hexes.get(h.id);
    if (!hasStats(defs, resolved)) continue;
    const { x, y } = grid.getCenterPoint(h);
    out.hexes.push({ id: h.id, i: h.i, j: h.j, x, y, hidden: !!h.hidden, stats: statValues(one ? [one] : defs, resolved) });
  }
  if (one) {
    out.range = shadeRange(one, out.hexes.map((h) => h.stats[0].value));
    return out;
  }
  const ofCities = mapStats(cityStats());
  for (const c of context.cities) {
    const h = map.hexes[c.hex];
    if (h?.i == null || h?.j == null || ((c.hidden || h.hidden) && !user?.isGM)) continue;
    if (hasStats(ofCities, cities.get(c.id))) out.cities.set(c.id, statValues(ofCities, cities.get(c.id)));
  }
  if (user?.isGM) {
    const ofTownships = mapStats(townshipStats());
    for (const [id, resolved] of townships) if (hasStats(ofTownships, resolved)) out.townships.set(id, statValues(ofTownships, resolved));
  }
  return out;
}

/** Whether a user sees any stats on a scene's map. */
export function anyStats(scene, user = game.user) {
  if (!scene?.flags?.sacadia?.hexMap) return false;
  const v = statView(scene, user, TILES);
  return v.hexes.length > 0 || v.cities.size > 0 || v.townships.size > 0;
}

/** The colors a stat's lowest and highest values are shaded in. */
export function shadeColors({ map: { color, shade } }) {
  const C = Color();
  const deep = shade ? C.from(shade) : C.from(color).mix(C.from('#000000'), 0.55);
  return [C.from(SHADE.pale).mix(deep, 0.12), deep];
}

/* ---- drawing ------------------------------------------------------------------------------------------------------- */

/** A Font Awesome symbol's character and font, read from its style sheet (its class is all a stat gives). */
const symbols = new Map();
function symbol(icon) {
  if (symbols.has(icon)) return symbols.get(icon);
  const el = document.createElement('i');
  el.className = `fa-solid ${icon}`;
  Object.assign(el.style, { position: 'absolute', visibility: 'hidden' });
  document.body.append(el);
  const css = getComputedStyle(el, '::before');
  // The content is quoted, and may be followed by a text for screen readers: "\f3ed" / "".
  const text = css.content.match(/^"((?:[^"\\]|\\.)*)"/)?.[1] ?? '';
  const out = { text, family: css.fontFamily, weight: css.fontWeight };
  el.remove();
  if (text) symbols.set(icon, out);
  return out;
}

/** Symbols' fonts asked for, each once: the map is drawn again when one's in. */
const fonts = new Set();
function needFont({ text, family, weight }, redraw) {
  const font = `${weight} ${GLYPH}px ${family}`;
  if (!text || fonts.has(font + text)) return;
  fonts.add(font + text);
  if (document.fonts.check(font, text)) return;
  document.fonts.load(font, text).then(() => { clearGlyphs(); redraw(); }, () => null);
}

/**
 * The symbols and numbers drawn so far. A map can show thousands, few of them different: each is drawn once, and its
 * texture shared by every sprite that shows it.
 */
const glyphs = new Map();
function clearGlyphs() {
  for (const t of glyphs.values()) t.destroy(true);
  glyphs.clear();
}

function glyph(text, fill, font) {
  const key = `${text}|${fill}|${font.family}`;
  if (!glyphs.has(key)) {
    const style = new PIXI.TextStyle({ fontFamily: font.family, fontWeight: font.weight, fontSize: GLYPH, fill, stroke: INK, strokeThickness: 6,
      lineJoin: 'round', padding: 4 });
    const t = new foundry.canvas.containers.PreciseText(text, style);
    t.texture.baseTexture.mipmap = PIXI.MIPMAP_MODES.ON; // they're shown much smaller when the map is zoomed out
    t.updateText(false);
    glyphs.set(key, t);
  }
  const sprite = new PIXI.Sprite(glyphs.get(key).texture);
  sprite.anchor.set(0.5);
  return sprite;
}

const numberFont = () => ({ family: CONFIG.canvasTextStyle.fontFamily, weight: '700' });

/** Draws a map's stats into a container, scaled to its grid. */
export class StatPainter {
  /**
   * @param {PIXI.Container} container
   * @param {object} view  statView's.
   * @param {number} k  How much bigger than 100px the grid's hexes are.
   * @param {() => void} redraw  Draws the map again (a symbol's font came in).
   */
  constructor(container, view, k, redraw) {
    Object.assign(this, { container, view, k, redraw });
  }

  #icon(icon, color, size, x, y, alpha = 1, parent = this.container) {
    const s = symbol(icon);
    if (!s.text) return null;
    needFont(s, this.redraw);
    return this.#put(glyph(s.text, color, s), size, x, y, alpha, Infinity, parent);
  }

  #number(value, size, x, y, { alpha = 1, width = Infinity, parent = this.container, full = false } = {}) {
    const text = full ? value.toLocaleString(game.i18n.lang) : shortNumber(value, game.i18n.lang);
    return this.#put(glyph(text, '#ffffff', numberFont()), size, x, y, alpha, width, parent);
  }

  /** Put a glyph at a size (a font size), no wider than `width`. */
  #put(sprite, size, x, y, alpha, width, parent) {
    const scale = (size * this.k) / GLYPH;
    sprite.scale.set(Math.min(scale, width / (sprite.texture.width || 1)));
    sprite.position.set(x, y);
    sprite.alpha = alpha;
    return parent.addChild(sprite);
  }

  /** Shade each hex by the one stat shown, on the graphics given (nothing in the tile view). */
  shade(graphics, grid) {
    const { range, hexes, view } = this.view;
    if (!range) return;
    const [pale, deep] = shadeColors(hexProperties().find((d) => d.key === view));
    for (const h of hexes) {
      graphics.beginFill(pale.mix(deep, shadeOf(h.stats[0].value, range)), h.hidden ? SHADE.alpha * HIDDEN.alpha : SHADE.alpha)
        .drawPolygon(grid.getVertices(h).flatMap((p) => [p.x, p.y])).endFill();
    }
  }

  /** Each hex's numbers: all its stats, or the one. `built` has the ids of the hexes with buildings drawn in them. */
  hexes(built) {
    const defs = new Map(mapStats(hexProperties()).map((d) => [d.key, d.map]));
    const { k } = this;
    for (const h of this.view.hexes) {
      const crowded = built.has(h.id);
      const tile = this.container.addChild(new PIXI.Container());
      tile.position.set(h.x, h.y);
      if (h.hidden) tile.alpha = HIDDEN.alpha;
      if (h.hidden) this.#icon(HIDDEN.icon, '#ffffff', HIDDEN.size, 0, HIDDEN.y * k, 1, tile);
      if (this.view.range) {
        const [size, y] = crowded ? [ALONE.lineNumber, ALONE.lineY] : [ALONE.number, 0];
        this.#number(h.stats[0].value, size, 0, y * k, { width: TILE.width * k, parent: tile });
        continue;
      }
      const at = crowded ? LINE : TILE;
      const { gap, at: places } = statColumns(h.stats.length, at.step, at.width);
      const fit = gap / at.step; // more stats than fit at full size: all smaller
      h.stats.forEach(({ key, value }, n) => {
        const { icon, color } = defs.get(key);
        const alpha = value ? 1 : FADED;
        const x = places[n];
        if (crowded) {
          this.#icon(icon, color, at.icon * fit, (x - gap * 0.25) * k, at.y * k, alpha, tile);
          this.#number(value, at.number * fit, (x + gap * 0.22) * k, at.y * k, { alpha, width: gap * 0.5 * k, parent: tile });
        } else {
          this.#icon(icon, color, at.icon * fit, x * k, at.iconY * k, alpha, tile);
          this.#number(value, at.number * fit, x * k, at.numberY * k, { alpha, width: gap * 0.95 * k, parent: tile });
        }
      });
    }
  }

  /**
   * A city's or a township's stats in a line: each symbol with its number.
   * @param {object[]} defs  Their definitions.
   * @param {Array<{key: string, value: number}>} stats
   * @param {number} [scale]
   * @returns {PIXI.Container}  Its left end at x 0 and its middle at y 0; not placed yet.
   */
  line(defs, stats, scale = 1) {
    const { k } = this;
    const out = this.container.addChild(new PIXI.Container());
    let x = 0;
    const add = (sprite) => {
      if (!sprite) return;
      sprite.position.x = x + sprite.width / 2;
      x += sprite.width;
    };
    for (const { key, value } of stats) {
      const { icon, color } = defs.find((d) => d.key === key).map;
      if (x) x += UNDER.gap * k * scale;
      add(this.#icon(icon, color, UNDER.icon * scale, 0, 0, 1, out));
      add(this.#number(value, UNDER.number * scale, 0, 0, { parent: out, full: true }));
    }
    return out;
  }
}
