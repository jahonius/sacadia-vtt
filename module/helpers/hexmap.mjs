/**
 * City Building, phase 1, the pure part: a scene's hex map, the registry of hex properties, and the derivation pipeline.
 * No Foundry here (it runs under node:test); rules/city/ wires it to scenes, the canvas and the inspector.
 *
 * A scene's hex map lives in `flags.sacadia.hexMap`:
 *   ids:   { "<i>_<j>": hexId }  which hex sits in which cell now (grid offset → stable id)
 *   hexes: { hexId: { i, j, base: { <property>: value }, pins: { <property>: value }, hidden } }  (hidden: players don't see
 *     the hex's stats on the map)
 *   grid:  { size, columns, even }  only when the scene's own grid isn't hexagonal (the overlay is then a grid of its own)
 *   buildings: { buildingId: { hex: hexId, type, name, hidden } }  (phase 3: helpers/hex-buildings.mjs)
 *   roads: { roadId: { from: buildingId, to: buildingId, via: [hexId, …], at?: [[dx, dy], …] } }  (phase 4: helpers/hex-roads.mjs)
 *   townships: { townshipId: { name, faction, hexes: [hexId, …], base, pins } }  (phase 6: helpers/hex-townships.mjs)
 * A hex's data keys on its minted id, never on its offset, so a re-sized or re-gridded map re-places the hexes
 * (remapHexes) without orphaning their data. A hex left without a cell keeps its data, with `i` and `j` null.
 *
 * Each property has a stored base (the GM's), a derived value its rule works out from the whole map (the base until there's
 * a rule), and an optional GM pin that overrides the derived value. Properties are registered, never a fixed data model,
 * so the designer's rules can add and change them without migrations.
 */

const TYPES = new Set(['number', 'string', 'boolean']);

/**
 * A registry of properties, each with a base, a rule and a pin: the hexes' here, the cities' stats in hex-cities.mjs.
 * @param {string} kind  What they're called in errors ("hex property").
 */
export function propertyRegistry(kind) {
  const defs = new Map();
  return {
    /**
     * Register a property (or replace one with the same key).
     * @param {string} key  A plain word (it's a key in the scene's flags: no dots).
     * @param {object} [def]
     * @param {string} [def.label]  An i18n key or text.
     * @param {string} [def.hint]   An i18n key or text.
     * @param {'number'|'string'|'boolean'} [def.type]
     * @param {*} [def.base]        The base value of a record nobody has set.
     * @param {number} [def.min] @param {number} [def.max] @param {number} [def.step]  For numbers.
     * @param {(ctx: object) => *} [def.derive]  The rule: the derived value from the record, its base and the rest of
     *   the map (what it's given is the registry's to say). Returning undefined keeps the base.
     * @param {() => Array<{value: string, label: string, color?: string}>} [def.choices]  For strings: what the value
     *   may be (the inspector offers a list). Asked each time, so the list can follow the world.
     * @param {{icon: string, color?: string, shade?: string}} [def.map]  For numbers: shows the stat on the map (hex-stats.mjs)
     *   by a Font Awesome symbol (`icon`, its class) in a color; `shade` is the color of its highest value where the map is
     *   shaded by it (a hex's only; a dark `color` by default).
     * @param {number} [def.order]  Its place in the inspector (registration order by default).
     */
    register(key, def = {}) {
      if (!/^[A-Za-z]\w*$/.test(key)) throw new Error(`${kind} key "${key}" must be a plain word`);
      const type = def.type ?? 'number';
      if (!TYPES.has(type)) throw new Error(`${kind} "${key}": unknown type "${type}"`);
      const base = def.base ?? (type === 'number' ? 0 : type === 'boolean' ? false : '');
      const prop = { key, label: def.label ?? key, hint: def.hint ?? '', type, base, min: def.min, max: def.max, step: def.step,
        derive: typeof def.derive === 'function' ? def.derive : null,
        choices: type === 'string' && typeof def.choices === 'function' ? def.choices : null,
        map: type === 'number' && def.map?.icon ? { icon: def.map.icon, color: def.map.color ?? '#ffffff', shade: def.map.shade ?? null } : null,
        order: def.order ?? (defs.get(key)?.order ?? defs.size) };
      defs.set(key, prop);
      return prop;
    },
    /** Remove a registered property (its stored values stay on the maps, unread). */
    unregister: (key) => defs.delete(key),
    /** The registered properties, in inspector order. */
    list: () => [...defs.values()].sort((a, b) => a.order - b.order),
    has: (key) => defs.has(key),
  };
}

/**
 * A record's properties, resolved: for each, the base (stored, or the property's own), the derived value (its rule's, or
 * the base), the pin (the GM's override, if any) and the value that counts (the pin, else the derived value). A rule that
 * throws leaves the base and reports the error, so one bad rule can't break the map.
 * @param {object[]} props  The registry's properties (its `list()`).
 * @param {{base?: object, pins?: object}} record
 * @param {object} args  What each rule is given, besides its `base`.
 */
export function resolveProps(props, record, args) {
  const out = {};
  for (const p of props) {
    const stored = !!record.base && Object.hasOwn(record.base, p.key);
    const base = stored ? record.base[p.key] : p.base;
    let derived = base;
    let error = null;
    if (p.derive) {
      try {
        const v = p.derive({ ...args, base });
        if (v !== undefined) derived = coerce(p, v);
      } catch (err) { error = err?.message ?? String(err); }
    }
    const pinned = !!record.pins && Object.hasOwn(record.pins, p.key);
    out[p.key] = { base, stored, derived, pinned, pin: pinned ? record.pins[p.key] : null, value: pinned ? record.pins[p.key] : derived, error };
  }
  return out;
}

/** Just the values that count, from resolved properties: `{ <property>: value }`. */
export const valuesOf = (resolved) => Object.fromEntries(Object.entries(resolved ?? {}).map(([k, r]) => [k, r.value]));

const HEX = propertyRegistry('hex property');

/**
 * Register a hex property (or replace one with the same key); see propertyRegistry for `def`. A hex property's rule is
 * given `{ hex, base, hexes, buildings, roads, cities, townships, grid }` (mapContext): the hex, its base, every hex
 * record on the map, and the rest of the map.
 */
export const registerHexProperty = (key, def) => HEX.register(key, def);

/** Remove a registered property (its stored values stay on the maps, unread). */
export const unregisterHexProperty = (key) => HEX.unregister(key);

/** The registered properties, in inspector order. */
export const hexProperties = () => HEX.list();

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
export const emptyHexMap = () => ({ ids: {}, hexes: {}, buildings: {}, roads: {}, townships: {} });

/**
 * Whether a scene's map has been started: a hex has been placed. Buildings, roads, cities and townships all stand on
 * hexes, so nothing else needs asking. The tools that only make sense on a map are offered only then.
 */
export const mapStarted = (map) => Object.keys(map?.hexes ?? {}).length > 0;

/**
 * What the rules see of the map besides its hexes, all given by the caller but the buildings (rules/city/store.mjs
 * mapContextOf gives the rest): the buildings (each with its id and its hex's id); the roads, which need the grid to know
 * the cells they cross (each road's course, helpers/hex-roads.mjs); the cities (helpers/hex-cities.mjs cityList: their
 * stored data, base and pins, never their derived stats, which are worked out from the hexes); the townships, as stored
 * too (helpers/hex-townships.mjs townshipList); and `grid`, the map's grid for rules that look around a hex
 * (`neighbors(offset)`, `distance(a, b)` in hexes; null when not given). `extra` overrides any of them.
 */
export const mapContext = (map, extra = {}) => ({
  buildings: Object.entries(map?.buildings ?? {}).map(([id, b]) => ({ id, ...b })), roads: [], cities: [], townships: [], grid: null, ...extra,
});

/**
 * One hex's properties, resolved (resolveProps).
 * @param {object} hex  A record (`{ id, i, j, base, pins }`), or a blank one for a cell with no data yet.
 * @param {object[]} hexes  Every hex on the map (records with their ids), for rules that look around.
 * @param {object} [context]  The rest of the map (mapContext): buildings, roads, cities, townships, grid.
 */
export function resolveHex(hex, hexes = [], context = {}) {
  return resolveProps(hexProperties(), hex, { buildings: [], roads: [], cities: [], townships: [], grid: null, ...context, hex, hexes });
}

/** The map's hex records as a list, each with its id. */
export const hexList = (map) => Object.entries(map?.hexes ?? {}).map(([id, h]) => ({ id, ...h }));

/**
 * Every hex on the map, resolved (resolveHex): a Map of hex id → its properties. The rules see the map's buildings, and
 * whatever else of the map the caller gives (mapContext: roads, cities, grid).
 */
export function resolveHexes(map, context = {}) {
  const hexes = hexList(map);
  const ctx = mapContext(map, context);
  return new Map(hexes.map((h) => [h.id, resolveHex(h, hexes, ctx)]));
}

/**
 * The placed hexes grouped by the value of one property that counts (its pin, else its derived value): a Map of value →
 * hex records, in map order. Hexes without a value ('' or null, false) and unplaced hexes are left out. Faction colors
 * group by `owner`; townships are seeded from it.
 * @param {object} map  The scene's hex map.
 * @param {string} key  A registered property.
 */
export function territories(map, key, context = {}) {
  const out = new Map();
  if (!HEX.has(key)) return out;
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
