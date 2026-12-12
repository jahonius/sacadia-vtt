/**
 * City Building, phase 2: the organizations that hold hexes are Augur: Nexus's (the `augur-nexus` module), read through
 * its own API: their names, colors (`display.color`, the one Nexus uses for its own map labels) and who may see them.
 * Without Nexus there are no owners: the property isn't registered and no hex is colored (owners stored earlier stay).
 *
 * Nexus's API loads on `ready`; reading it is synchronous after that, so the canvas and the inspector can ask freely.
 * Reading needs nothing premium: only making organizations does, in Nexus 1.5.9 and later.
 */
const NEXUS = 'augur-nexus';
/** Nexus's own color for an organization without a valid one (FactionEntityModel.getAccent). */
const NEXUS_DEFAULT_COLOR = '#83c95f';

let api = null;

export const nexusActive = () => game.modules.get(NEXUS)?.active === true;

/** Load Nexus's organizations API (once). Resolves to whether it's there. */
export async function loadFactions() {
  if (api || !nexusActive()) return !!api;
  try {
    api = await import(foundry.utils.getRoute(`modules/${NEXUS}/scripts/api/factions.js`));
  } catch (err) {
    console.warn('Sacadia | City Building: Augur: Nexus\'s organizations could not be read, so hexes have no owners.', err);
  }
  return !!api;
}

/** An organization as City Building uses it. `visible`: whether this user may see it (Nexus's player visibility). */
function summary(entity, user) {
  const color = String(entity.display?.color ?? '').trim();
  return {
    id: entity.id,
    name: String(entity.display?.name || entity.journalEntryName || '').trim() || entity.id,
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : NEXUS_DEFAULT_COLOR,
    visible: !!(user?.isGM || api.canUserSeeFaction?.(entity, user)),
  };
}

/** Nexus's organizations, by name (none before its API loads, or without it). */
export function factions(user = game.user) {
  if (!api) return [];
  return (api.getFactions?.() ?? []).map((e) => summary(e, user));
}

/** One organization by its Nexus id, or null (unknown, deleted, or Nexus not loaded). */
export function faction(id, user = game.user) {
  if (!api || !id) return null;
  const entity = api.getFaction?.(id);
  return entity ? summary(entity, user) : null;
}
