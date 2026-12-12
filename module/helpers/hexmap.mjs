/**
 * City Building, phase 1, the pure part: a scene's hex map, the registry of hex properties, and the derivation pipeline.
 * No Foundry here (it runs under node:test); rules/city/ wires it to scenes, the canvas and the inspector.
 *
 * A scene's hex map lives in `flags.sacadia.hexMap`:
 *   ids:   { "<i>_<j>": hexId }  which hex sits in which cell now (grid offset → stable id)
 *   hexes: { hexId: { i, j, base: { <property>: value }, pins: { <property>: value } } }
 *   grid:  { size, columns, even }  only when the scene's own grid isn't hexagonal (the overlay is then a grid of its own)
 *   buildings: { buildingId: { hex: hexId, type, name, hidden } }  (phase 3: helpers/hex-buildings.mjs)
 *   roads: { roadId: { from: buildingId, to: buildingId, via: [hexId, …] } }  (phase 4: helpers/hex-roads.mjs)
 * A hex's data keys on its minted id, never on its offset, so a re-sized or re-gridded map re-places the hexes
 * (remapHexes) without orphaning their data. A hex left without a cell keeps its data, with `i` and `j` null.
 *
 * Each property has a stored base (the GM's), a derived value its rule works out from the whole map (the base until there's
 * a rule), and an optional GM pin that overrides the derived value. Properties are registered, never a fixed data model,
 * so the designer's rules can add and change them without migrations.
 */

const PROPERTIES = new Map();
const TYPES = new Set(['number', 'string', 'boolean']);

/**
 * Register a hex property (or replace one with the same key).
 * @param {string} key  A plain word (it's a key in the scene's flags: no dots).
 * @param {object} [def]
 * @param {string} [def.label]  An i18n key or text.
 * @param {string} [def.hint]   An i18n key or text.
 * @param {'number'|'string'|'boolean'} [def.type]
 * @param {*} [def.base]        The base value of a hex nobody has set.
 * @param {number} [def.min] @param {number} [def.max] @param {number} [def.step]  For numbers.
 * @param {(ctx: {hex: object, base: *, hexes: object[], buildings: object[], roads: object[], cities: object[]}) => *} [def.derive]
 *   The rule: the derived value from the hex, its base and the rest of the map. Returning undefined keeps the base.
 * @param {() => Array<{value: string, label: string, color?: string}>} [def.choices]  For strings: what the value may
 *   be (the inspector offers a list). Asked each time, so the list can follow the world (Augur: Nexus's organizations).
 * @param {number} [def.order]  Its place in the inspector (registration order by default).
 */
export function registerHexProperty(key, def = {}) {
  if (!/^[A-Za-z]\w*$/.test(key)) throw new Error(`hex property key "${key}" must be a plain word`);
  const type = def.type ?? 'number';
  if (!TYPES.has(type)) throw new Error(`hex property "${key}": unknown type "${type}"`);
  const base = def.base ?? (type === 'number' ? 0 : type === 'boolean' ? false : '');
  const prop = { key, label: def.label ?? key, hint: def.hint ?? '', type, base, min: def.min, max: def.max, step: def.step,
    derive: typeof def.derive === 'function' ? def.derive : null,
    choices: type === 'string' && typeof def.choices === 'function' ? def.choices : null,
    order: def.order ?? (PROPERTIES.get(key)?.order ?? PROPERTIES.size) };
  PROPERTIES.set(key, prop);
  return prop;
}

/** Remove a registered property (its stored values stay on the maps, unread). */
export const unregisterHexProperty = (key) => PROPERTIES.delete(key);

/** The registered properties, in inspector order. */
export const hexProperties = () => [...PROPERTIES.values()].sort((a, b) => a.order - b.order);

/** A raw value (a form field, a rule's result) as the property's type, numbers kept within min and max. */
export function coerce(prop, raw) {
  if (prop.type === 'boolean') return raw === true || raw === 'true' || raw === 'on' || raw === 1;
  if (prop.type === 'string') return raw == null ? '' : String(raw);
  const n = Number(raw);
  if (raw === '' || raw == null || !Number.isFinite(n)) return prop.base;
  return Math.min(prop.max ?? Infinity, Math.max(prop.min ?? -Infinity, n));
}

/** The key of a cell in the `ids` map. */
export const offsetKey = ({ i, j }) => `${i}_${j}`;

/** A cell's offset back from its key. */
export function parseOffsetKey(key) {
  const [i, j] = String(key).split('_').map(Number);
  return Number.isInteger(i) && Number.isInteger(j) ? { i, j } : null;
}

/** An empty hex map. */
export const emptyHexMap = () => ({ ids: {}, hexes: {}, buildings: {}, roads: {} });

/**
 * What the rules see of the map besides its hexes: its buildings (each with its id and its hex's id); its roads, which
 * need the grid to know the cells they cross, so the caller gives them (rules/city/store.mjs mapContextOf: each road's
 * course, helpers/hex-roads.mjs); and the cities to come (phase 5). `extra` overrides any of them.
 */
export const mapContext = (map, extra = {}) => ({
  buildings: Object.entries(map?.buildings ?? {}).map(([id, b]) => ({ id, ...b })), roads: [], cities: [], ...extra,
});

/**
 * One hex's properties, resolved: for each, the base (stored, or the property's own), the derived value (its rule's, or the
 * base), the pin (the GM's override, if any) and the value that counts (the pin, else the derived value). A rule that throws
 * leaves the base and reports the error, so one bad rule can't break the map.
 * @param {object} hex  A record (`{ id, i, j, base, pins }`), or a blank one for a cell with no data yet.
 * @param {object[]} hexes  Every hex on the map (records with their ids), for rules that look around.
 * @param {object} [context]  The rest of the map (mapContext): buildings, roads, cities.
 */
export function resolveHex(hex, hexes = [], { buildings = [], roads = [], cities = [] } = {}) {
  const out = {};
  for (const p of hexProperties()) {
    const stored = !!hex.base && Object.hasOwn(hex.base, p.key);
    const base = stored ? hex.base[p.key] : p.base;
    let derived = base;
    let error = null;
    if (p.derive) {
      try {
        const v = p.derive({ hex, base, hexes, buildings, roads, cities });
        if (v !== undefined) derived = coerce(p, v);
      } catch (err) { error = err?.message ?? String(err); }
    }
    const pinned = !!hex.pins && Object.hasOwn(hex.pins, p.key);
    out[p.key] = { base, stored, derived, pinned, pin: pinned ? hex.pins[p.key] : null, value: pinned ? hex.pins[p.key] : derived, error };
  }
  return out;
}

/** The map's hex records as a list, each with its id. */
export const hexList = (map) => Object.entries(map?.hexes ?? {}).map(([id, h]) => ({ id, ...h }));

/**
 * Every hex on the map, resolved (resolveHex): a Map of hex id → its properties. The rules see the map's buildings; roads
 * and cities arrive with phases 4 and 5 (empty lists until then), but the pipeline is the one they'll use.
 */
export function resolveHexes(map, context = {}) {
  const hexes = hexList(map);
  const ctx = mapContext(map, context);
  return new Map(hexes.map((h) => [h.id, resolveHex(h, hexes, ctx)]));
}

/**
 * The placed hexes grouped by the value of one property that counts (its pin, else its derived value): a Map of value →
 * hex records, in map order. Hexes without a value ('' or null, false) and unplaced hexes are left out. Faction colors
 * group by `owner`; townships will seed from it.
 * @param {object} map  The scene's hex map.
 * @param {string} key  A registered property.
 */
export function territories(map, key, context = {}) {
  const out = new Map();
  if (!PROPERTIES.has(key)) return out;
  const hexes = hexList(map);
  const ctx = mapContext(map, context);
  for (const h of hexes) {
    if (h.i == null || h.j == null) continue;
    const v = resolveHex(h, hexes, ctx)[key].value;
    if (v === '' || v == null || v === false) continue;
    if (!out.has(v)) out.set(v, []);
    out.get(v).push(h);
  }
  return out;
}

/**
 * The update that puts a new hex record in a cell (paths relative to the hex map). Nothing when the cell has one already.
 * @param {object} map  The scene's hex map.
 * @param {{i: number, j: number}} offset
 * @param {string} id  A freshly minted id.
 */
export function placeHexUpdate(map, { i, j }, id) {
  const key = offsetKey({ i, j });
  if (map?.ids?.[key]) return null;
  return { [`ids.${key}`]: id, [`hexes.${id}`]: { i, j, base: {}, pins: {} } };
}

/**
 * Re-place the hexes after the grid changed: each hex goes to the cell under its old centre. When two land in one cell
 * the first keeps it and the other is left unplaced (its data kept). Hexes already unplaced stay so.
 * @param {object} map
 * @param {(offset: {i, j}) => {x, y}} oldCenter  A cell's centre on the old grid.
 * @param {(point: {x, y}) => {i, j}} newOffset  The cell under a point on the new grid.
 * @returns {{ids: object, moved: Object<string, {i, j}>, unplaced: string[]}}
 */
export function remapHexes(map, oldCenter, newOffset) {
  const ids = {};
  const moved = {};
  const unplaced = [];
  for (const { id, i, j } of hexList(map)) {
    if (i == null || j == null) { unplaced.push(id); continue; }
    const to = newOffset(oldCenter({ i, j }));
    const key = offsetKey(to);
    if (ids[key]) { unplaced.push(id); continue; }
    ids[key] = id;
    moved[id] = { i: to.i, j: to.j };
  }
  return { ids, moved, unplaced };
}
