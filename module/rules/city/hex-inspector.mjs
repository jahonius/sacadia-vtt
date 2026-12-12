/**
 * City Building: the hex inspector, the GM's window on one hex (opened by clicking a hex on the hex layer). For each
 * registered property it shows the base (the GM's to set), the value its rule derives, and a pin that overrides the derived
 * value. Below them, the hex's buildings (phase 3): each one's type, name and whether players see it, and a row to add
 * one. Under a city (phase 5), its stats (base, derived and pin, as for the hex) and, with Augur: Nexus, the Location it
 * stands for. Then the roads that cross the hex (phase 4), each to be removed (the road tool lays them). One inspector
 * follows the selected hex. Looking writes nothing: a cell gets its hex record (and stable id) the first time a value is
 * set or pinned, or a building is put in it.
 */
import { coerce, hexList, hexProperties, resolveHex } from '../../helpers/hexmap.mjs';
import { buildingsInHex, buildingType, buildingTypes } from '../../helpers/hex-buildings.mjs';
import { crosses, roadsOf } from '../../helpers/hex-roads.mjs';
import { cityStats, isCity } from '../../helpers/hex-cities.mjs';
import { addBuilding, hexMapOf, hexRecordAt, linkCity, pinCity, pinHex, removeBuilding, removeRoad, resolveMapOf, setCityBase, setHexBase,
  unpinCity, unpinHex, updateBuilding } from './store.mjs';
import { createLocation, location, locations, locationsReady, openLocation } from './locations.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k) => (k ? game.i18n.localize(k) : '');
const fmt = (k, d) => game.i18n.format(k, d);

/**
 * A property's choices for the form, with any value the hex holds that's no longer among them (an organization deleted
 * since) kept as "unknown", so the list shows it and saving another field doesn't clear it.
 */
function choicesFor(prop, held) {
  const list = prop.choices().map((c) => ({ value: String(c.value), label: c.label, color: c.color ?? '' }));
  for (const v of held) {
    if (v === '' || v == null || list.some((c) => c.value === v)) continue;
    list.push({ value: v, label: fmt('SACADIA.City.UnknownChoice', { value: v }), color: '' });
  }
  return list;
}

/** The form's rows for registered properties (a hex's, or a city's stats), as resolved. */
function propRows(props, resolved) {
  return props.map((p) => {
    const r = resolved[p.key];
    const choices = p.choices ? choicesFor(p, [r.base, r.derived, r.pin]) : null;
    const derivedChoice = choices?.find((c) => c.value === r.derived) ?? null;
    return {
      key: p.key, label: loc(p.label), hint: loc(p.hint), type: p.type, min: p.min, max: p.max, step: p.step ?? 'any',
      isNumber: p.type === 'number', isBoolean: p.type === 'boolean', ruled: !!p.derive, ...r,
      pinShown: r.pinned ? r.pin : r.derived,
      choices, hasChoices: !!choices, derivedLabel: derivedChoice ? derivedChoice.label : (choices ? '—' : r.derived), swatch: derivedChoice?.color ?? '',
    };
  });
}

/** Nexus's Locations for a city's list, with the one it stands for kept (as unknown) if Nexus no longer has it. */
function locationChoices(held) {
  const list = locations().map((l) => ({ value: l.id, label: l.kind ? `${l.name} (${l.kind})` : l.name }));
  if (held && !list.some((c) => c.value === held)) list.push({ value: held, label: fmt('SACADIA.City.UnknownChoice', { value: held }) });
  return list;
}

/**
 * Apply a form's changes to registered properties (a hex's, or a city's stats): base values first, then pins on and off.
 * Nothing is written when nothing changed.
 */
async function applyProps(props, resolved, data, { setBase, pin, unpin }) {
  const base = {};
  for (const p of props) {
    if (data.base?.[p.key] === undefined) continue;
    const v = coerce(p, data.base[p.key]);
    if (v !== resolved[p.key].base) base[p.key] = v;
  }
  if (Object.keys(base).length) await setBase(base);
  for (const p of props) {
    const r = resolved[p.key];
    const wantPin = !!data.pinned?.[p.key];
    if (wantPin && !r.pinned) await pin(p.key, data.pin?.[p.key] ?? r.derived);
    else if (wantPin && data.pin?.[p.key] !== undefined && coerce(p, data.pin[p.key]) !== r.pin) await pin(p.key, data.pin[p.key]);
    else if (!wantPin && r.pinned) await unpin(p.key);
  }
}

export class HexInspector extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The one inspector. */
  static #app = null;

  /** Open the inspector on a hex of a scene (the GM's). */
  static open(scene, offset) {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.City.GMOnly'));
    const app = (this.#app ??= new this());
    app.scene = scene;
    app.offset = { i: offset.i, j: offset.j };
    return app.render({ force: true });
  }

  /** Draw the inspector again if it's showing a hex of this scene (the map changed), or of any scene when none is given. */
  static refresh(scene) {
    if (this.#app?.rendered && (!scene || this.#app.scene === scene)) this.#app.render();
  }

  /** The open inspector, if any. */
  static get current() { return this.#app?.rendered ? this.#app : null; }

  scene = null;
  offset = null;

  static DEFAULT_OPTIONS = {
    id: 'sacadia-hex-inspector',
    classes: ['sacadia-dialog', 'sacadia-hexes'],
    tag: 'form',
    window: { title: 'SACADIA.City.Inspector', icon: 'fa-solid fa-city', resizable: true },
    position: { width: 540, height: 'auto' },
    form: { handler: HexInspector.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    actions: { addBuilding: HexInspector.#onAddBuilding, removeBuilding: HexInspector.#onRemoveBuilding, removeRoad: HexInspector.#onRemoveRoad,
      openLocation: HexInspector.#onOpenLocation, newLocation: HexInspector.#onNewLocation },
  };

  static PARTS = { body: { template: 'systems/sacadia/templates/apps/hex-inspector.hbs' } };

  /**
   * The hex shown: its record (or a blank one), resolved against the whole map; its buildings, the cities' stats, and the
   * roads crossing it.
   */
  #resolved() {
    const { map, context, hexes, cities } = resolveMapOf(this.scene);
    const hex = hexRecordAt(this.scene, this.offset);
    // A cell with no record yet isn't among the map's hexes: it's resolved on its own.
    const props = (hex.id && hexes.get(hex.id)) || resolveHex(hex, hexList(map), context);
    return { hex, map, props, cities, buildings: hex.id ? buildingsInHex(map, hex.id) : [],
      roads: context.roads.filter((r) => crosses(r, this.offset)) };
  }

  /** What a building is called: its name, or its type's. */
  static #buildingName(b) {
    return b?.name || loc(buildingType(b?.type)?.label) || b?.type || '?';
  }

  async _prepareContext() {
    const { hex, map, props, cities, buildings, roads } = this.#resolved();
    const types = buildingTypes().map((t) => ({ key: t.key, label: loc(t.label) }));
    const nexus = locationsReady();
    // A city's stats, and the Location it stands for (with Nexus).
    const cityOf = (b) => {
      if (!isCity(b)) return null;
      const held = b.city?.location ?? '';
      return { rows: propRows(cityStats(), cities.get(b.id) ?? {}), hasRows: cityStats().length > 0, nexus,
        location: held, locations: nexus ? locationChoices(held) : [], linked: !!(nexus && location(held)) };
    };
    return {
      hex, rows: propRows(hexProperties(), props), scene: this.scene.name,
      // A building of a type no longer registered keeps it (shown as unknown), so saving its name doesn't change it.
      buildings: buildings.map((b) => ({ ...b, icon: buildingType(b.type)?.icon ?? 'icons/svg/hazard.svg', city: cityOf(b),
        types: buildingType(b.type) ? types : [...types, { key: b.type, label: fmt('SACADIA.City.UnknownChoice', { value: b.type }) }] })),
      types,
      roads: roads.map((r) => {
        const [a, b] = [map.buildings[r.from], map.buildings[r.to]];
        return { id: r.id, from: HexInspector.#buildingName(a), to: HexInspector.#buildingName(b), hidden: !!(a?.hidden || b?.hidden) };
      }),
      cell: fmt('SACADIA.City.Cell', { i: hex.i, j: hex.j }),
      unplaced: hex.id && hex.i == null,
    };
  }

  _onClose(options) {
    super._onClose(options);
    canvas.sacadiaHexes?.clearSelection();
  }

  /**
   * A change in the form: the hex's base values and pins, then the buildings' types, names and hidden flags, then the
   * cities' stats and Locations. Nothing is written when nothing changed. (The new building's fields wait for its Add
   * button.)
   */
  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const { props, cities, buildings } = this.#resolved();
    const { scene, offset } = this;
    await applyProps(hexProperties(), props, data, {
      setBase: (values) => setHexBase(scene, offset, values),
      pin: (key, value) => pinHex(scene, offset, key, value),
      unpin: (key) => unpinHex(scene, offset, key),
    });
    for (const b of buildings) {
      const d = data.buildings?.[b.id];
      if (!d) continue;
      const patch = {};
      if (d.type !== undefined && d.type !== b.type && buildingType(d.type)) patch.type = d.type;
      if (d.name !== undefined && String(d.name).trim() !== (b.name ?? '')) patch.name = d.name;
      if (d.hidden !== undefined && !!d.hidden !== !!b.hidden) patch.hidden = !!d.hidden;
      if (Object.keys(patch).length) await updateBuilding(scene, b.id, patch);
    }
    for (const b of buildings) {
      const d = data.cities?.[b.id];
      // A city whose type changed in this same submit isn't one any more: its fields wait, unread.
      if (!d || !isCity(b) || !isCity({ type: data.buildings?.[b.id]?.type ?? b.type })) continue;
      await applyProps(cityStats(), cities.get(b.id) ?? {}, d, {
        setBase: (values) => setCityBase(scene, b.id, values),
        pin: (key, value) => pinCity(scene, b.id, key, value),
        unpin: (key) => unpinCity(scene, b.id, key),
      });
      const held = b.city?.location ?? '';
      if (d.location !== undefined && d.location !== held) await linkCity(scene, b.id, d.location, { name: location(d.location)?.name });
    }
  }

  /** Add a building of the type chosen, with the name typed, to the hex. */
  static async #onAddBuilding() {
    const type = this.element.querySelector('[name="newBuilding.type"]')?.value;
    const name = this.element.querySelector('[name="newBuilding.name"]')?.value ?? '';
    if (!buildingType(type)) return;
    await addBuilding(this.scene, this.offset, { type, name });
  }

  /** Take a building off the map, once the GM confirms. */
  static async #onRemoveBuilding(event, target) {
    const id = target.closest('[data-building-id]')?.dataset.buildingId;
    const b = this.#resolved().buildings.find((x) => x.id === id);
    if (!b) return;
    const name = foundry.utils.escapeHTML(HexInspector.#buildingName(b));
    const roads = roadsOf(hexMapOf(this.scene), id).length;
    const linked = isCity(b) && location(b.city?.location);
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'SACADIA.City.RemoveBuilding' },
      content: `<p>${fmt('SACADIA.City.RemoveBuildingConfirm', { name })}</p>`
        + (roads ? `<p>${fmt('SACADIA.City.RemoveBuildingRoads', { n: roads })}</p>` : '')
        + (linked ? `<p>${fmt('SACADIA.City.RemoveBuildingLocation', { location: foundry.utils.escapeHTML(linked.name) })}</p>` : ''),
    });
    if (ok) await removeBuilding(this.scene, id);
  }

  /** Take a road off the map, once the GM confirms. */
  static async #onRemoveRoad(event, target) {
    const id = target.closest('[data-road-id]')?.dataset.roadId;
    const map = hexMapOf(this.scene);
    const road = map.roads?.[id];
    if (!road) return;
    const [from, to] = [road.from, road.to].map((b) => foundry.utils.escapeHTML(HexInspector.#buildingName(map.buildings[b])));
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'SACADIA.City.RemoveRoad' },
      content: `<p>${fmt('SACADIA.City.RemoveRoadConfirm', { from, to })}</p>`,
    });
    if (ok) await removeRoad(this.scene, id);
  }

  /** Open the Location a city stands for in Augur: Nexus. */
  static async #onOpenLocation(event, target) {
    const id = target.closest('[data-building-id]')?.dataset.buildingId;
    const held = hexMapOf(this.scene).buildings[id]?.city?.location;
    if (held) await openLocation(held);
  }

  /**
   * Make a Location in Augur: Nexus for a city (named after it, of its type's kind) and link the two. Nexus may refuse
   * (making one needs a premium Augur module in Nexus 1.5.9 and later): it says why.
   */
  static async #onNewLocation(event, target) {
    const id = target.closest('[data-building-id]')?.dataset.buildingId;
    const b = hexMapOf(this.scene).buildings[id];
    if (!b || !isCity(b)) return;
    const kind = loc(buildingType(b.type)?.label);
    const name = b.name || kind;
    try {
      const made = await createLocation({ name, kind });
      await linkCity(this.scene, id, made, { name });
    } catch (err) {
      ui.notifications.error(fmt('SACADIA.City.NewLocationFailed', { error: err?.message ?? String(err) }));
    }
  }
}
