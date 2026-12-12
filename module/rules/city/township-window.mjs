/**
 * City Building, phase 6: a township's window (the GM's), opened from a hex in it (the hex inspector), from its
 * organization's dossier in Augur: Nexus, or with `game.sacadia.city.openTownship`. Its name and organization, its stats
 * (base, derived and pin, as for a hex), what's in it, and its hexes: painted on the map (the hex layer's township tool)
 * or added from the hexes its organization holds. One window follows the township last opened.
 */
import { townshipList, townshipStats } from '../../helpers/hex-townships.mjs';
import { buildingType } from '../../helpers/hex-buildings.mjs';
import { addTownship, changeTownshipHexes, heldHexes, hexGridOf, hexMapOf, pinTownship, removeTownship, resolveMapOf, setTownshipBase,
  unpinTownship, updateTownship } from './store.mjs';
import { OWNER, faction, factions } from './factions.mjs';
import { PARTIALS, applyProps, fmt, loc, propRows, withUnknown } from './prop-form.mjs';
import { showOnMap } from './show.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** A township's name, or what it's called until it has one. */
export const townshipName = (t) => t?.name || loc('SACADIA.City.TownshipUnnamed');

/**
 * Make a township of the hexes an organization holds on a scene's map (its Nexus id), named after it unless given a name.
 * Its hexes are its own from then on: the organization gaining or losing one doesn't change them. Returns its id.
 */
export const seedTownship = (scene, factionId, { name = faction(factionId)?.name ?? '' } = {}) =>
  addTownship(scene, { name, faction: factionId, hexes: heldHexes(scene, factionId, OWNER) });

export class TownshipWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The one window. */
  static #app = null;

  /** Open the window on a township of a scene (the GM's). */
  static async open(scene, id) {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.City.GMOnly'));
    if (!townshipList(hexMapOf(scene)).some((t) => t.id === id)) return null;
    const app = (this.#app ??= new this());
    if (canvas.sacadiaHexes?.painting && canvas.sacadiaHexes.painting !== id) await canvas.sacadiaHexes.leavePainting(); // another's
    app.scene = scene;
    app.townshipId = id;
    await app.render({ force: true, window: { title: app.title } });
    canvas.sacadiaHexes?.refresh(); // the township fills on the map while its window is open
    return app;
  }

  /** Show a township on its map (the GM's): the map moves to one of its hexes, and its window opens. */
  static async show(scene, id) {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.City.GMOnly'));
    const map = hexMapOf(scene);
    const t = townshipList(map).find((x) => x.id === id);
    if (!t) return null;
    const first = t.hexes.map((h) => map.hexes[h]).find((h) => h?.i != null && h?.j != null);
    await showOnMap(scene, first && hexGridOf(scene).getCenterPoint(first));
    if (!first) ui.notifications.warn(loc('SACADIA.City.TownshipNowhere'));
    return this.open(scene, id);
  }

  /** Draw the window again if it's showing a township of this scene (the map changed), or of any when none is given. */
  static refresh(scene) {
    const app = this.#app;
    if (!app?.rendered || (scene && app.scene !== scene)) return;
    if (!app.#township) app.close();
    else app.render({ window: { title: app.title } });
  }

  /** The open window, if any. */
  static get current() { return this.#app?.rendered ? this.#app : null; }

  /** The township whose window is open on a scene (its id), or null. */
  static openOn(scene) {
    const app = this.#app;
    return app?.rendered && app.scene === scene ? app.townshipId : null;
  }

  scene = null;
  townshipId = null;

  static DEFAULT_OPTIONS = {
    id: 'sacadia-township',
    classes: ['sacadia-dialog', 'sacadia-hexes'],
    tag: 'form',
    window: { icon: 'fa-solid fa-flag', resizable: true },
    position: { width: 540, height: 'auto' },
    form: { handler: TownshipWindow.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    actions: { paint: TownshipWindow.#onPaint, addHeld: TownshipWindow.#onAddHeld, show: TownshipWindow.#onShow, remove: TownshipWindow.#onRemove },
  };

  static PARTS = { body: { template: 'systems/sacadia/templates/apps/township.hbs', templates: PARTIALS } };

  get title() {
    return this.#township ? fmt('SACADIA.City.TownshipTitle', { name: townshipName(this.#township) }) : loc('SACADIA.City.Townships');
  }

  get #township() {
    return this.scene ? townshipList(hexMapOf(this.scene)).find((t) => t.id === this.townshipId) ?? null : null;
  }

  /** The organization's hexes that aren't in the township yet (their ids). */
  #unheld(t) {
    const own = new Set(t.hexes);
    return heldHexes(this.scene, t.faction, OWNER).filter((id) => !own.has(id));
  }

  async _prepareContext() {
    const t = this.#township;
    if (!t) return {}; // removed while this redraw waited its turn: the window is about to close
    const { map, townships } = resolveMapOf(this.scene);
    const own = new Set(t.hexes);
    const placed = t.hexes.filter((id) => map.hexes[id]?.i != null && map.hexes[id]?.j != null).length;
    const buildings = Object.entries(map.buildings).filter(([, b]) => own.has(b.hex));
    const orgs = factions();
    return {
      t, rows: propRows(townshipStats(), townships.get(t.id) ?? {}), hasRows: townshipStats().length > 0,
      orgs: withUnknown(orgs.map((f) => ({ value: f.id, label: f.name })), [t.faction]), hasOrgs: orgs.length > 0 || !!t.faction,
      hexes: fmt('SACADIA.City.TownshipHexes', { n: t.hexes.length }), unplaced: t.hexes.length - placed,
      unplacedText: fmt('SACADIA.City.TownshipUnplaced', { n: t.hexes.length - placed }),
      // What's in it, by name: "Kish (City), Deepdelve (Mine)".
      contents: buildings.map(([, b]) => {
        const type = loc(buildingType(b.type)?.label) || b.type;
        return b.name ? `${b.name} (${type})` : type;
      }).join(', '),
      unheld: this.#unheld(t).length, painting: canvas.sacadiaHexes?.painting === t.id,
    };
  }

  _onClose(options) {
    super._onClose(options);
    if (canvas.sacadiaHexes?.painting === this.townshipId) canvas.sacadiaHexes.leavePainting();
    canvas.sacadiaHexes?.refresh();
  }

  /** A change in the form: the name and organization, then the stats' base values and pins. */
  static async #onSubmit(event, form, formData) {
    const t = this.#township;
    if (!t) return;
    const data = foundry.utils.expandObject(formData.object);
    const patch = {};
    if (data.name !== undefined && String(data.name).trim() !== t.name) patch.name = data.name;
    if (data.faction !== undefined && data.faction !== t.faction) patch.faction = data.faction;
    if (Object.keys(patch).length) await updateTownship(this.scene, t.id, patch);
    await applyProps(townshipStats(), resolveMapOf(this.scene).townships.get(t.id) ?? {}, data, {
      setBase: (values) => setTownshipBase(this.scene, t.id, values),
      pin: (key, value) => pinTownship(this.scene, t.id, key, value),
      unpin: (key) => unpinTownship(this.scene, t.id, key),
    });
  }

  /** Start painting the township's hexes on the map, or stop. */
  static async #onPaint() {
    const layer = canvas.sacadiaHexes;
    if (layer?.painting === this.townshipId) return layer.leavePainting();
    if (canvas.scene !== this.scene) await this.scene.view();
    await canvas.sacadiaHexes?.paintTownship(this.townshipId);
  }

  /** Add the hexes the township's organization holds and the township doesn't have yet. */
  static async #onAddHeld() {
    const t = this.#township;
    if (t) await changeTownshipHexes(this.scene, t.id, { add: this.#unheld(t) });
  }

  /** Show the township on its map. */
  static async #onShow() {
    await TownshipWindow.show(this.scene, this.townshipId);
  }

  /** Take the township off the map, once the GM confirms. */
  static async #onRemove() {
    const t = this.#township;
    if (!t) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'SACADIA.City.RemoveTownship' },
      content: `<p>${fmt('SACADIA.City.RemoveTownshipConfirm', { name: foundry.utils.escapeHTML(townshipName(t)) })}</p>`,
    });
    if (ok) await removeTownship(this.scene, t.id);
  }
}
