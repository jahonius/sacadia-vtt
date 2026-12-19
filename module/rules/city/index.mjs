/**
 * City Building (an extension in progress; the designer's rules aren't final): hex maps with per-hex properties, faction
 * colors and buildings, and later roads, cities and townships, composed from Augur: Nexus where it can. Phase 1: the
 * hex layer, the per-hex store with stable ids, the property registry with its derivation pipeline, and the inspector.
 * Phase 2: the hexes an organization holds are filled with its color, for everyone who may see it. The organizations are
 * Augur: Nexus's (factions.mjs), so owners need Nexus; the rest works without it. Phase 3: buildings in hexes (a mine, a
 * logging site, a city), each a symbol with a name on the map, for everyone unless hidden. Phase 4: roads between
 * buildings, laid with the GM's road tool through the hexes clicked, drawn dashed; a property's rule sees each road with
 * the cells it crosses. Phase 5: cities (buildings of a city type) with stats, Pop and food first, set and pinned in the
 * inspector like a hex's properties; with Augur: Nexus, each may stand for one of its Locations (locations.mjs), whose
 * dossier then shows the city on its map. Phase 6: townships, regions an organization runs, each a record of its own with
 * its own window (township-window.mjs): its hexes are seeded from the ones the organization holds, then the GM paints more
 * or takes some out; its stats are Prosperity and complexity first. The stats show on the map (map-stats.mjs), for players
 * too, all of them or one at a time, as each user chooses. It's all off until the world setting turns it on (the
 * GM's scene control appears then).
 *
 * Code adds properties with `game.sacadia.city.registerHexProperty(key, { label, type, base, derive, choices })`, city
 * stats with `registerCityStat` and township stats with `registerTownshipStat` (the same shape), and building types with
 * `registerBuildingType(key, { label, icon, city })`. A stat shows on the map when its definition has a `map`
 * (`{ icon, color, shade }`). A hex rule's `derive` gets `{ hex, base, hexes, buildings, roads,
 * cities, townships, grid }`, a city stat's `{ city, base, hex, hexes, buildings, roads, cities, townships, grid }`, a
 * township stat's `{ township, base, hexes, cities, buildings, roads, grid, map }` (helpers/hexmap.mjs, hex-cities.mjs and
 * hex-townships.mjs say what each is).
 */
import { hexProperties, registerHexProperty, resolveHexes, territories, unregisterHexProperty } from '../../helpers/hexmap.mjs';
import { buildingList, buildingTypes, registerBuildingType, unregisterBuildingType } from '../../helpers/hex-buildings.mjs';
import { roadList } from '../../helpers/hex-roads.mjs';
import { citiesAt, cityList, cityStats, registerCityStat, unregisterCityStat } from '../../helpers/hex-cities.mjs';
import { registerTownshipStat, townshipList, townshipStats, townshipsOf, unregisterTownshipStat } from '../../helpers/hex-townships.mjs';
import { addBuilding, addRoad, addTownship, changeTownshipHexes, configureHexGrid, hasHexMap, hexGridOf, hexMapOf, hexRecordAt, linkCity, mapContextOf,
  moveBuilding, paintHexes, pinCity, pinHex, pinTownship, placeHex, removeBuilding, removeRoad, removeTownship, resolveMapOf, roadCoursesOf, setCityBase,
  setHexBase, setHexHidden, setTownshipBase, unpinCity, unpinHex, unpinTownship, updateBuilding, updateTownship } from './store.mjs';
import { HexLayer, buildingView, roadView, territoryView, townshipView } from './hex-layer.mjs';
import { OWNER, faction, factions, loadFactions, nexusActive, registerTownshipAction } from './factions.mjs';
import { loadLocations, location, locations, registerCityAction } from './locations.mjs';
import { HexInspector } from './hex-inspector.mjs';
import { TownshipWindow, seedTownship, townshipName } from './township-window.mjs';
import { showOnMap } from './show.mjs';
import { HexPaint } from './hex-paint.mjs';
import { HEX_TERRAIN } from '../../helpers/travel.mjs';
import { STATS_TOOL, chooseStats, registerStatChoices, showStats, statView, statsChoice, statsShown, statsTool, syncStatsTool } from './map-stats.mjs';
import { StatsPanel } from './stats-panel.mjs';

const loc = (k) => game.i18n.localize(k);

/** The properties the designer named first. Their rules are stubs until the designer's rules arrive; the pipeline is the real one. */
function registerFirstProperties() {
  registerHexProperty('arableCap', { label: 'SACADIA.City.Prop.ArableCap', hint: 'SACADIA.City.Prop.ArableCapHint', min: 0,
    map: { icon: 'fa-wheat-awn', color: '#a8e05f', shade: '#2f7d1f' } });
  registerHexProperty('naturalDefense', { label: 'SACADIA.City.Prop.NaturalDefense', hint: 'SACADIA.City.Prop.NaturalDefenseHint', min: 0,
    map: { icon: 'fa-shield-halved', color: '#9fd0ff', shade: '#1f4f9a' } });
  // Trade access may grow with the roads through the hex (each rule sees them, with the cells they cross), but the
  // designer hasn't said how; until then the rule passes the base through.
  registerHexProperty('tradeAccess', {
    label: 'SACADIA.City.Prop.TradeAccess', hint: 'SACADIA.City.Prop.TradeAccessHint', min: 0,
    derive: ({ base }) => base,
    map: { icon: 'fa-scale-balanced', color: '#ffd75e', shade: '#b06a00' },
  });
  // What the land is: the Travel Ledger reads it along the party's route for what slows the day (helpers/travel.mjs).
  registerHexProperty('terrain', {
    label: 'SACADIA.City.Prop.Terrain', hint: 'SACADIA.City.Prop.TerrainHint', type: 'string',
    choices: () => Object.entries(HEX_TERRAIN).map(([value, t]) => ({ value, color: t.color,
      label: t.modifier ? `${loc(t.label)} (${String(t.modifier).replace('-', '−')})` : loc(t.label) })),
  });
  // Who holds the hex: one of Augur: Nexus's organizations (its id). The GM's to set; no rule decides it yet.
  if (nexusActive()) {
    registerHexProperty(OWNER, {
      label: 'SACADIA.City.Prop.Owner', hint: 'SACADIA.City.Prop.OwnerHint', type: 'string',
      choices: () => factions().map((f) => ({ value: f.id, label: f.name, color: f.color })),
    });
  }
}

/** The building types the designer named first. */
function registerFirstBuildingTypes() {
  registerBuildingType('mine', { label: 'SACADIA.City.Building.Mine', icon: 'icons/svg/cave.svg' });
  registerBuildingType('loggingSite', { label: 'SACADIA.City.Building.LoggingSite', icon: 'icons/svg/oak.svg' });
  registerBuildingType('city', { label: 'SACADIA.City.Building.City', icon: 'icons/svg/city.svg', city: true });
}

/** The city stats the designer named first. No rules yet: each is the GM's base until the designer's rules arrive. */
function registerFirstCityStats() {
  registerCityStat('pop', { label: 'SACADIA.City.Stat.Pop', hint: 'SACADIA.City.Stat.PopHint', min: 0, step: 1, map: { icon: 'fa-users' } });
  registerCityStat('food', { label: 'SACADIA.City.Stat.Food', hint: 'SACADIA.City.Stat.FoodHint', map: { icon: 'fa-utensils', color: '#ffb870' } });
}

/** The township stats the designer named first. No rules yet: each is the GM's base until the designer's rules arrive. */
function registerFirstTownshipStats() {
  registerTownshipStat('prosperity', { label: 'SACADIA.City.Stat.Prosperity', hint: 'SACADIA.City.Stat.ProsperityHint',
    map: { icon: 'fa-gem', color: '#ffd75e' } });
  registerTownshipStat('complexity', { label: 'SACADIA.City.Stat.Complexity', hint: 'SACADIA.City.Stat.ComplexityHint', min: 0,
    map: { icon: 'fa-sitemap', color: '#d8c4ff' } });
}

/** Every city, on every scene, that stands for a Nexus Location (none while City Building is off). */
function citiesFor(locationId) {
  if (!game.settings.get('sacadia', 'cityBuilding')) return [];
  return game.scenes.contents.filter((s) => s.flags?.sacadia?.hexMap?.buildings)
    .flatMap((scene) => citiesAt(hexMapOf(scene), locationId).map((city) => ({ scene, city })));
}

/** Every township, on every scene, that an organization runs (none while City Building is off). */
function townshipsFor(factionId) {
  if (!game.settings.get('sacadia', 'cityBuilding')) return [];
  return game.scenes.contents.filter((s) => s.flags?.sacadia?.hexMap?.townships)
    .flatMap((scene) => townshipsOf(hexMapOf(scene), factionId).map((township) => ({ scene, township })));
}

/** Stats in a line ("Pop 1,200 · Food 40"): the registered ones, and their values as resolved. */
function statsLine(defs, stats = {}) {
  const shown = (v) => (typeof v === 'number' ? v.toLocaleString(game.i18n.lang) : typeof v === 'boolean' ? (v ? '✓' : '—') : String(v ?? ''));
  return defs.map((s) => `${loc(s.label)} ${shown(stats[s.key]?.value)}`).join(' · ');
}

/** Show a city on its map, for the GM: its scene viewed, the hex control on, the inspector on its hex. */
async function showCity(id, scene = canvas.scene) {
  if (!game.user.isGM || !game.settings.get('sacadia', 'cityBuilding')) return null;
  const city = cityList(hexMapOf(scene)).find((c) => c.id === id);
  const h = city && hexMapOf(scene).hexes[city.hex];
  if (h?.i == null || h?.j == null) return ui.notifications.warn(loc('SACADIA.City.NotOnMap'));
  await showOnMap(scene, hexGridOf(scene).getCenterPoint(h));
  return canvas.sacadiaHexes?.select({ i: h.i, j: h.j });
}

/** Show a township on its map, for the GM, with its window open. */
async function showTownship(id, scene = canvas.scene) {
  if (!game.user.isGM || !game.settings.get('sacadia', 'cityBuilding')) return null;
  return TownshipWindow.show(scene, id);
}

/** What an organization's dossier calls its townships: the one, with its stats, or their names when there are several. */
function townshipsLabel(found) {
  if (found.length > 1) return game.i18n.format('SACADIA.City.NexusTownships', { names: found.map((f) => townshipName(f.township)).join(', ') });
  const [{ scene, township }] = found;
  return game.i18n.format('SACADIA.City.NexusTownship',
    { name: townshipName(township), stats: statsLine(townshipStats(), resolveMapOf(scene).townships.get(township.id)) });
}

/** Show the township an organization runs; when it runs several, the GM chooses which. */
async function chooseTownship(found) {
  let k = 0;
  if (found.length > 1) {
    const picked = await foundry.applications.api.DialogV2.wait({
      window: { title: 'SACADIA.City.Townships' }, classes: ['sacadia-dialog'], rejectClose: false,
      content: `<p>${loc('SACADIA.City.ChooseTownship')}</p>`,
      buttons: found.map(({ scene, township }, n) => ({ action: `t${n}`, label: `${townshipName(township)} (${scene.name})`, icon: 'fa-solid fa-flag' })),
    });
    k = /^t\d+$/.test(picked ?? '') ? Number(picked.slice(1)) : -1;
  }
  const f = found[k];
  return f ? showTownship(f.township.id, f.scene) : null;
}

/** Draw the hex layer, the stats panel, the inspector and the township window again (the map, the setting or an organization changed). */
function redraw(scene) {
  if (!scene || scene === canvas.scene) {
    canvas.sacadiaHexes?.refresh();
    StatsPanel.sync();
  }
  HexInspector.refresh(scene);
  TownshipWindow.refresh(scene);
}

/** Called from the system's init hook. */
export function registerCityBuilding() {
  game.settings.register('sacadia', 'cityBuilding', {
    name: 'SACADIA.Settings.CityBuilding.Name',
    hint: 'SACADIA.Settings.CityBuilding.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
    // The control set is prepared once; prepare it again so the control comes and goes without a reload. Turned off while
    // the GM is on it, the controls move to the tokens' first (they can't stay on a control that's gone).
    onChange: (on) => {
      if (!ui.controls) return;
      const leaving = !on && ui.controls.control?.name === 'sacadiaHexes';
      ui.controls.render({ reset: true, ...(leaving ? { control: 'tokens' } : {}) });
      redraw();
    },
  });
  // The stats went on or off, or another view was chosen: this user's map, panel and button follow.
  registerStatChoices(() => {
    syncStatsTool();
    canvas.sacadiaHexes?.refresh();
    StatsPanel.sync({ asked: statsShown() });
  });
  // Everyone's button, with the tokens' tools (the GM's City Building control has it too), on a scene that has a hex
  // map: on a battle map it was one more button that did nothing.
  Hooks.on('getSceneControlButtons', (controls) => {
    if (controls.tokens?.tools && game.settings.get('sacadia', 'cityBuilding') && hasHexMap(canvas?.scene)) controls.tokens.tools[STATS_TOOL] = statsTool(20);
  });
  Hooks.on('canvasReady', () => { StatsPanel.sync(); });
  CONFIG.Canvas.layers.sacadiaHexes = { layerClass: HexLayer, group: 'interface' };
  registerFirstProperties();
  registerFirstBuildingTypes();
  registerFirstCityStats();
  registerFirstTownshipStats();

  game.sacadia.city = {
    registerHexProperty,
    unregisterHexProperty,
    hexProperties,
    /** The scene's hex map, and every hex resolved (base, derived, pin, value). */
    hexMap: (scene = canvas.scene) => hexMapOf(scene),
    resolve: (scene = canvas.scene) => resolveHexes(hexMapOf(scene), mapContextOf(scene)),
    hexAt: (offset, scene = canvas.scene) => hexRecordAt(scene, offset),
    hexGrid: (scene = canvas.scene) => hexGridOf(scene),
    placeHex: (offset, scene = canvas.scene) => placeHex(scene, offset),
    setHexBase: (offset, values, scene = canvas.scene) => setHexBase(scene, offset, values),
    /** Set base values on many hexes at once (`{ <property>: value }`, or a function of the cell giving them). Returns their ids. */
    paintHexes: (offsets, values, scene = canvas.scene) => paintHexes(scene, offsets, values),
    /** The paint tool's brush: `brush({ key, value, to })` chooses what a click or a drag sets (`to`: a number's range). */
    brush: (patch) => { if (patch) HexPaint.set(patch); return { ...HexPaint.brush }; },
    pinHex: (offset, key, value, scene = canvas.scene) => pinHex(scene, offset, key, value),
    unpinHex: (offset, key, scene = canvas.scene) => unpinHex(scene, offset, key),
    /** Hide a hex's stats from players on the map (and those of the cities in it), or show them. */
    setHexHidden: (offset, hidden, scene = canvas.scene) => setHexHidden(scene, offset, hidden),
    /** What a user sees of the stats on the map, in a view: 'tiles' for all of them, or one hex stat's key. */
    statView: (scene = canvas.scene, user = game.user, view = statsChoice()) => statView(scene, user, view),
    /** Turn this user's stats on the map on or off, and choose the view. */
    showStats: (on = true) => showStats(on),
    chooseStats: (view) => chooseStats(view),
    configureHexGrid: (config, scene = canvas.scene) => configureHexGrid(scene, config),
    inspect: (offset, scene = canvas.scene) => HexInspector.open(scene, offset),
    /** Augur: Nexus's organizations ({ id, name, color, visible }), and one by id. */
    factions: () => factions(),
    faction: (id) => faction(id),
    /** Give a hex to an organization (its Nexus id), or '' to no one. */
    setHexOwner: (offset, factionId, scene = canvas.scene) => setHexBase(scene, offset, { [OWNER]: factionId ?? '' }),
    /** Each organization's hexes on the map (a Map of its id → hex records), by the owner that counts. */
    territories: (scene = canvas.scene) => territories(hexMapOf(scene), OWNER, mapContextOf(scene)),
    /** What a user sees of the territories (organizations they may see, their colors, hexes and borders). */
    territoryView: (scene = canvas.scene, user = game.user) => territoryView(scene, user),
    registerBuildingType,
    unregisterBuildingType,
    buildingTypes,
    /** The map's buildings ({ id, hex, type, name, hidden }), in the order they were added. */
    buildings: (scene = canvas.scene) => buildingList(hexMapOf(scene)),
    /** Put a building ({ type, name, hidden }) in the hex in a cell. Returns its id. */
    addBuilding: (offset, data, scene = canvas.scene) => addBuilding(scene, offset, data),
    updateBuilding: (id, patch, scene = canvas.scene) => updateBuilding(scene, id, patch),
    moveBuilding: (id, offset, scene = canvas.scene) => moveBuilding(scene, id, offset),
    removeBuilding: (id, scene = canvas.scene) => removeBuilding(scene, id),
    /** What a user sees of the buildings (hidden ones for the GM only), where each is drawn. */
    buildingView: (scene = canvas.scene, user = game.user) => buildingView(scene, user),
    /** The map's roads ({ id, from, to, via }: building ids at the ends, hex ids between), in the order they were laid. */
    roads: (scene = canvas.scene) => roadList(hexMapOf(scene)),
    /** Each road's course on the current grid: the hexes it stops at and every cell it crosses (as the rules see them). */
    roadCourses: (scene = canvas.scene) => roadCoursesOf(scene),
    /** Lay a road from one building to another (their ids) through the hexes in the cells given. Returns its id. */
    // (A waypoint is a cell `{ i, j }`; with `at: [dx, dy]`, where in the hex the road passes: parts of its width and height from the middle.)
    addRoad: (from, to, via = [], scene = canvas.scene) => addRoad(scene, { from, to, via }),
    removeRoad: (id, scene = canvas.scene) => removeRoad(scene, id),
    /** What a user sees of the roads (one to a hidden building for the GM only), the points each is drawn through. */
    roadView: (scene = canvas.scene, user = game.user) => roadView(scene, user),
    registerCityStat,
    unregisterCityStat,
    cityStats,
    /** The map's cities as stored ({ id, hex, type, name, hidden, location, base, pins }; the id is the building's). */
    cities: (scene = canvas.scene) => cityList(hexMapOf(scene)),
    /** Every city's stats resolved (base, derived, pin, value): a Map of its id → its stats. */
    resolveCities: (scene = canvas.scene) => resolveMapOf(scene).cities,
    setCityBase: (id, values, scene = canvas.scene) => setCityBase(scene, id, values),
    pinCity: (id, key, value, scene = canvas.scene) => pinCity(scene, id, key, value),
    unpinCity: (id, key, scene = canvas.scene) => unpinCity(scene, id, key),
    /** Say which Augur: Nexus Location (its id; '' for none) a city stands for. */
    linkCity: (id, locationId, scene = canvas.scene) => linkCity(scene, id, locationId, { name: location(locationId)?.name }),
    /** Augur: Nexus's Locations ({ id, name, kind }), for cities to stand for. */
    locations: () => locations(),
    /** Show a city on its map (the GM's): the inspector on its hex. */
    showCity: (id, scene = canvas.scene) => showCity(id, scene),
    registerTownshipStat,
    unregisterTownshipStat,
    townshipStats,
    /** The map's townships as stored ({ id, name, faction, hexes, base, pins }; hexes as ids), in the order they were made. */
    townships: (scene = canvas.scene) => townshipList(hexMapOf(scene)),
    /** Every township's stats resolved (base, derived, pin, value): a Map of its id → its stats. */
    resolveTownships: (scene = canvas.scene) => resolveMapOf(scene).townships,
    /** Make a township ({ name, faction, hexes }: hexes as cells or ids). Returns its id. */
    addTownship: (data, scene = canvas.scene) => addTownship(scene, data),
    /** Make a township of the hexes an organization holds (its Nexus id). Returns its id. */
    seedTownship: (factionId, data = {}, scene = canvas.scene) => seedTownship(scene, factionId, data),
    updateTownship: (id, patch, scene = canvas.scene) => updateTownship(scene, id, patch),
    /** Put hexes in a township and take some out ({ add, remove }: cells or ids). */
    changeTownshipHexes: (id, changes, scene = canvas.scene) => changeTownshipHexes(scene, id, changes),
    removeTownship: (id, scene = canvas.scene) => removeTownship(scene, id),
    setTownshipBase: (id, values, scene = canvas.scene) => setTownshipBase(scene, id, values),
    pinTownship: (id, key, value, scene = canvas.scene) => pinTownship(scene, id, key, value),
    unpinTownship: (id, key, scene = canvas.scene) => unpinTownship(scene, id, key),
    /** The townships as the GM's layer draws them (their colors, placed hexes and borders). */
    townshipView: (scene = canvas.scene) => townshipView(scene),
    /** Open a township's window, or show it on its map with its window open (the GM's). */
    openTownship: (id, scene = canvas.scene) => TownshipWindow.open(scene, id),
    showTownship: (id, scene = canvas.scene) => showTownship(id, scene),
  };

  // The map changed: draw the overlay and the inspector again.
  Hooks.on('updateScene', (scene, changes) => {
    if (!foundry.utils.hasProperty(changes, 'flags.sacadia.hexMap') && !('grid' in changes)) return;
    redraw(scene);
    // The map's first hex, or its last one gone: the tools that need a map come and go with it (Foundry prepares the
    // controls once per scene). A GM on a tool that's going moves to Inspect.
    if (scene !== canvas.scene || !ui.controls?.controls || !game.settings.get('sacadia', 'cityBuilding')) return;
    if (!!ui.controls.controls.tokens?.tools?.[STATS_TOOL] === hasHexMap(scene)) return;
    // (Inspect and the paint tool are there with or without a map.)
    const stranded = ui.controls.control?.name === 'sacadiaHexes' && !['inspect', 'paint'].includes(ui.controls.tool?.name);
    ui.controls.render({ reset: true, ...(stranded ? { control: 'sacadiaHexes', tool: 'inspect' } : {}) });
  });
  // Nexus's organizations load with the world; when one changes (its color, its name, who may see it, or it's gone),
  // its hexes change with it, on every client.
  Hooks.once('ready', async () => {
    const [orgs, places] = await Promise.all([loadFactions(), loadLocations()]);
    // A Location a city stands for: its dossier shows the GM the city, and its stats.
    if (places) registerCityAction(citiesFor, ({ scene, city }) => game.i18n.format('SACADIA.City.NexusAction',
      { name: city.name || scene.name, stats: statsLine(cityStats(), resolveMapOf(scene).cities.get(city.id)) }), ({ scene, city }) => showCity(city.id, scene));
    // An organization that runs a township: its dossier opens it.
    if (orgs) registerTownshipAction(townshipsFor, townshipsLabel, chooseTownship);
    if (orgs || places) redraw();
  });
  for (const hook of ['augurNexusCampaignEntitiesChanged', 'augurNexusCampaignEntityVisibilityChanged']) {
    Hooks.on(hook, () => redraw());
  }
}
