/**
 * City Building, phase 5: the Augur: Nexus Locations a city may stand for (helpers/hex-cities.mjs), read and made through
 * Nexus's own API (its `api/locations.js`, which Nexus 1.1 doesn't have: without it, cities have their stats but no
 * Location). A Location's dossier gets an action, for the GM, that shows the city standing for it on its map.
 *
 * Nexus's API loads on `ready`; reading it is synchronous after that. Making a Location needs one of Augur's premium
 * modules in Nexus 1.5.9 and later: Nexus refuses otherwise, and says why.
 */
import { nexusActive } from './factions.mjs';

let api = null;

/** Load Nexus's Locations API (once). Resolves to whether it's there. */
export async function loadLocations() {
  if (api || !nexusActive()) return !!api;
  try {
    api = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/locations.js'));
  } catch (err) {
    console.warn('Sacadia | City Building: Augur: Nexus\'s Locations could not be read, so cities stand for none.', err);
  }
  return !!api;
}

/** Whether cities can stand for Nexus Locations here (Nexus is on and has them). */
export const locationsReady = () => !!api;

/** A Location as City Building uses it: its id, its name, and its kind ("City", "Fortress"…; '' when it has none). */
function summary(entity) {
  return {
    id: entity.id,
    name: String(entity.display?.name || entity.journalEntryName || '').trim() || entity.id,
    kind: String(entity.profile?.kindLabel || '').trim(),
  };
}

/** Nexus's Locations, by name (none before its API loads, or without it). */
export function locations() {
  if (!api) return [];
  return (api.getLocations?.() ?? []).map(summary);
}

/** One Location by its Nexus id, or null (unknown, deleted, or Nexus not loaded). */
export function location(id) {
  if (!api || !id) return null;
  const entity = api.getLocation?.(id);
  return entity ? summary(entity) : null;
}

/**
 * Make a Location in Nexus (at the top of its places: the GM can move it under another there). Returns its id.
 * @param {{name: string, kind?: string}} data
 */
export async function createLocation({ name, kind = '' }) {
  if (!api) throw new Error(game.i18n.localize('SACADIA.City.NoLocations'));
  const entity = await api.createLocation({ display: { name }, profile: { kindId: 'location', kindLabel: kind } });
  return entity.id;
}

/** Open a Location in Nexus (its own view, or its dossier). */
export async function openLocation(id) {
  if (!api || !location(id)) return null;
  return api.openLocation(id);
}

/**
 * Give Nexus's Location dossiers an action, for the GM, on a Location a city stands for: it shows the city on its map
 * (the hex inspector on its hex), its label naming the city's stats.
 * @param {(locationId: string) => Array<{scene: Scene, city: object}>} citiesFor  The cities standing for a Location.
 * @param {(found: {scene: Scene, city: object}) => string} labelFor  The action's label for the first of them.
 * @param {(found: {scene: Scene, city: object}) => *} show  Show it.
 */
export function registerCityAction(citiesFor, labelFor, show) {
  if (!api?.registerLocationAction) return false;
  api.registerLocationAction({
    id: 'sacadia-city',
    moduleId: 'sacadia',
    icon: 'fa-solid fa-city',
    order: 50,
    matches: ({ location: entity, user }) => !!(user?.isGM && entity?.id && citiesFor(entity.id).length),
    label: ({ location: entity }) => labelFor(citiesFor(entity.id)[0]),
    onSelect: ({ location: entity }) => { const found = citiesFor(entity.id)[0]; return found ? show(found) : null; },
  });
  return true;
}
