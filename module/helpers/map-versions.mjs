/**
 * Map versions: several states of one map kept on its scene and shown one at a time (the wall whole, the wall
 * breached; the inn by day, the inn on fire). A version is the map itself: each level's images, and the walls, lights,
 * sounds and tiles. Tokens, notes, drawings and regions are the play on top of it and belong to no version. Pure: the
 * documents come in as plain objects (`toObject()`), and what to delete and create goes out (rules/map-stage.mjs).
 */

/** The kinds of document a version keeps, by embedded document name. */
export const KINDS = ['Wall', 'AmbientLight', 'AmbientSound', 'Tile'];

/** What a version keeps of each level: its images and how they're fitted. */
export const LEVEL_KEYS = ['background', 'foreground', 'fog', 'textures'];

/** What stays as it is on the map when a document is in both versions: a door stays as open or shut as it stands. */
export const CARRIED = { Wall: ['ds'] };

/**
 * Two plain values the same, whatever order their keys are in. A key that is `undefined` counts as not there: a
 * document's `toObject()` has such keys (a wall's `doorSound`, a light's `name`), and what is kept of it on the scene
 * comes back without them.
 */
export function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) return false;
  return true;
}

/** A document as a version keeps it: without the bookkeeping that changes every time it is made again. */
export function kept(doc) {
  const { _stats, ...rest } = doc;
  return rest;
}

/**
 * A piece the play put on the map, not the map's own: a module's marker (Augur: Nexus), a day's mark from the Travel
 * Ledger. It belongs to no version and a swap leaves it alone.
 */
export const isPlayPiece = (doc) => !!(doc?.flags?.['augur-nexus'] || doc?.flags?.['indy-route'] || doc?.flags?.sacadia?.travelDay);

/**
 * What turns the documents on the map into a version's: those to delete (not in it, or different in it) and those to
 * create (new, or the different ones as the version has them). One that is the same in both is left alone, so nothing
 * that didn't change flickers.
 * @param {object[]} now   the map's documents of one kind
 * @param {object[]} want  the version's
 * @param {object} [options]
 * @param {string[]} [options.carry]  fields the map keeps as they stand when a document is in both (a door's state)
 * @returns {{remove: string[], create: object[]}}
 */
export function swapPlan(now = [], want = [], { carry = [] } = {}) {
  const here = new Map(now.filter((d) => !isPlayPiece(d)).map((d) => [d._id, kept(d)]));
  const remove = new Set(here.keys());
  const create = [];
  for (const raw of want) {
    if (isPlayPiece(raw)) continue;
    const doc = kept(raw);
    const present = here.get(doc._id);
    if (present) for (const key of carry) if (key in present) doc[key] = present[key];
    if (present && same(present, doc)) remove.delete(doc._id);
    else create.push(doc);
  }
  return { remove: [...remove], create };
}

/**
 * What to change on the map's levels to show a version's images: an update for each level the version knows and the
 * map still has, where something differs.
 * @param {Record<string, object>} now   level id → its kept fields, as the map stands
 * @param {Record<string, object>} want  the same, as the version has them
 */
export function levelUpdates(now = {}, want = {}) {
  const out = [];
  for (const [id, level] of Object.entries(want)) {
    if (!now[id]) continue;
    const patch = {};
    for (const key of LEVEL_KEYS) if (key in level && !same(now[id][key], level[key])) patch[key] = level[key];
    if (Object.keys(patch).length) out.push({ _id: id, ...patch });
  }
  return out;
}

/** The versions in the order they're listed: as sorted, then by name. */
export function listVersions(flag = {}) {
  return Object.entries(flag?.list ?? {})
    .map(([id, v]) => ({ id, name: v?.name ?? '', sort: Number(v?.sort) || 0, state: v?.state ?? null }))
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

/** A version by id, or by name (whatever the case): what a macro gives. */
export function findVersion(flag, key) {
  const list = listVersions(flag);
  const wanted = String(key ?? '').trim().toLowerCase();
  return list.find((v) => v.id === key) ?? list.find((v) => v.name.trim().toLowerCase() === wanted) ?? null;
}

/** A name not yet taken: "Version 2", "Version 3"… */
export function freshName(names = [], base = 'Version') {
  const taken = new Set(names.map((n) => String(n).trim().toLowerCase()));
  for (let n = names.length + 1; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

/** Every image a version shows, for loading ahead of the swap. */
export function versionImages(state) {
  const out = new Set();
  for (const level of Object.values(state?.levels ?? {})) for (const key of ['background', 'foreground', 'fog']) if (level?.[key]?.src) out.add(level[key].src);
  for (const tile of state?.Tile ?? []) if (tile?.texture?.src) out.add(tile.texture.src);
  return [...out];
}
