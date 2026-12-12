/**
 * City Building (an extension in progress; the designer's rules aren't final): hex maps with per-hex properties and
 * faction colors, and later buildings, roads, cities and townships, composed from Augur: Nexus where it can. Phase 1: the
 * hex layer, the per-hex store with stable ids, the property registry with its derivation pipeline, and the inspector.
 * Phase 2: the hexes an organization holds are filled with its color, for everyone who may see it. The organizations are
 * Augur: Nexus's (factions.mjs), so owners need Nexus; the rest works without it. It's all off until the world setting
 * turns it on (the GM's scene control appears then).
 *
 * Code adds properties with `game.sacadia.city.registerHexProperty(key, { label, type, base, derive, choices })`.
 */
import { hexProperties, registerHexProperty, resolveHexes, territories, unregisterHexProperty } from '../../helpers/hexmap.mjs';
import { configureHexGrid, hexGridOf, hexMapOf, hexRecordAt, pinHex, placeHex, setHexBase, unpinHex } from './store.mjs';
import { HexLayer, OWNER, territoryView } from './hex-layer.mjs';
import { faction, factions, loadFactions, nexusActive } from './factions.mjs';
import { HexInspector } from './hex-inspector.mjs';

/** The properties the designer named first. Their rules are stubs until the designer's rules arrive; the pipeline is the real one. */
function registerFirstProperties() {
  registerHexProperty('arableCap', { label: 'SACADIA.City.Prop.ArableCap', hint: 'SACADIA.City.Prop.ArableCapHint', min: 0 });
  registerHexProperty('naturalDefense', { label: 'SACADIA.City.Prop.NaturalDefense', hint: 'SACADIA.City.Prop.NaturalDefenseHint', min: 0 });
  // Trade access will grow with the roads touching the hex (phase 4). Until then the rule passes the base through.
  registerHexProperty('tradeAccess', {
    label: 'SACADIA.City.Prop.TradeAccess', hint: 'SACADIA.City.Prop.TradeAccessHint', min: 0,
    derive: ({ base }) => base,
  });
  // Who holds the hex: one of Augur: Nexus's organizations (its id). The GM's to set; no rule decides it yet.
  if (nexusActive()) {
    registerHexProperty(OWNER, {
      label: 'SACADIA.City.Prop.Owner', hint: 'SACADIA.City.Prop.OwnerHint', type: 'string',
      choices: () => factions().map((f) => ({ value: f.id, label: f.name, color: f.color })),
    });
  }
}

/** Draw the hex layer and the inspector again (the map, the setting or an organization changed). */
function redraw(scene) {
  if (!scene || scene === canvas.scene) canvas.sacadiaHexes?.refresh();
  HexInspector.refresh(scene);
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
  CONFIG.Canvas.layers.sacadiaHexes = { layerClass: HexLayer, group: 'interface' };
  registerFirstProperties();

  game.sacadia.city = {
    registerHexProperty,
    unregisterHexProperty,
    hexProperties,
    /** The scene's hex map, and every hex resolved (base, derived, pin, value). */
    hexMap: (scene = canvas.scene) => hexMapOf(scene),
    resolve: (scene = canvas.scene) => resolveHexes(hexMapOf(scene)),
    hexAt: (offset, scene = canvas.scene) => hexRecordAt(scene, offset),
    hexGrid: (scene = canvas.scene) => hexGridOf(scene),
    placeHex: (offset, scene = canvas.scene) => placeHex(scene, offset),
    setHexBase: (offset, values, scene = canvas.scene) => setHexBase(scene, offset, values),
    pinHex: (offset, key, value, scene = canvas.scene) => pinHex(scene, offset, key, value),
    unpinHex: (offset, key, scene = canvas.scene) => unpinHex(scene, offset, key),
    configureHexGrid: (config, scene = canvas.scene) => configureHexGrid(scene, config),
    inspect: (offset, scene = canvas.scene) => HexInspector.open(scene, offset),
    /** Augur: Nexus's organizations ({ id, name, color, visible }), and one by id. */
    factions: () => factions(),
    faction: (id) => faction(id),
    /** Give a hex to an organization (its Nexus id), or '' to no one. */
    setHexOwner: (offset, factionId, scene = canvas.scene) => setHexBase(scene, offset, { [OWNER]: factionId ?? '' }),
    /** Each organization's hexes on the map (a Map of its id → hex records), by the owner that counts. */
    territories: (scene = canvas.scene) => territories(hexMapOf(scene), OWNER),
    /** What a user sees of the territories (organizations they may see, their colors, hexes and borders). */
    territoryView: (scene = canvas.scene, user = game.user) => territoryView(scene, user),
  };

  // The map changed: draw the overlay and the inspector again.
  Hooks.on('updateScene', (scene, changes) => {
    if (foundry.utils.hasProperty(changes, 'flags.sacadia.hexMap') || ('grid' in changes)) redraw(scene);
  });
  // Nexus's organizations load with the world; when one changes (its color, its name, who may see it, or it's gone),
  // its hexes change with it, on every client.
  Hooks.once('ready', async () => { if (await loadFactions()) redraw(); });
  for (const hook of ['augurNexusCampaignEntitiesChanged', 'augurNexusCampaignEntityVisibilityChanged']) {
    Hooks.on(hook, () => redraw());
  }
}
