/**
 * City Building: the hex inspector, the GM's window on one hex (opened by clicking a hex on the hex layer). For each
 * registered property it shows the base (the GM's to set), the value its rule derives, and a pin that overrides the derived
 * value. One inspector follows the selected hex. Looking writes nothing: a cell gets its hex record (and stable id) the
 * first time a value is set or pinned.
 */
import { coerce, hexList, hexProperties, resolveHex } from '../../helpers/hexmap.mjs';
import { hexMapOf, hexRecordAt, pinHex, setHexBase, unpinHex } from './store.mjs';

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
  };

  static PARTS = { body: { template: 'systems/sacadia/templates/apps/hex-inspector.hbs' } };

  /** The hex shown: its record (or a blank one), resolved against the whole map. */
  #resolved() {
    const hex = hexRecordAt(this.scene, this.offset);
    return { hex, props: resolveHex(hex, hexList(hexMapOf(this.scene))) };
  }

  async _prepareContext() {
    const { hex, props } = this.#resolved();
    const rows = hexProperties().map((p) => {
      const r = props[p.key];
      const choices = p.choices ? choicesFor(p, [r.base, r.derived, r.pin]) : null;
      const derivedChoice = choices?.find((c) => c.value === r.derived) ?? null;
      return {
        key: p.key, label: loc(p.label), hint: loc(p.hint), type: p.type, min: p.min, max: p.max, step: p.step ?? 'any',
        isNumber: p.type === 'number', isBoolean: p.type === 'boolean', ruled: !!p.derive, ...r,
        pinShown: r.pinned ? r.pin : r.derived,
        choices, hasChoices: !!choices, derivedLabel: derivedChoice ? derivedChoice.label : (choices ? '—' : r.derived), swatch: derivedChoice?.color ?? '',
      };
    });
    return {
      hex, rows, scene: this.scene.name,
      cell: fmt('SACADIA.City.Cell', { i: hex.i, j: hex.j }),
      unplaced: hex.id && hex.i == null,
    };
  }

  _onClose(options) {
    super._onClose(options);
    canvas.sacadiaHexes?.clearSelection();
  }

  /** A change in the form: base values first, then pins on and off. Nothing is written when nothing changed. */
  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const { props } = this.#resolved();
    const base = {};
    for (const p of hexProperties()) {
      if (data.base?.[p.key] === undefined) continue;
      const v = coerce(p, data.base[p.key]);
      if (v !== props[p.key].base) base[p.key] = v;
    }
    if (Object.keys(base).length) await setHexBase(this.scene, this.offset, base);
    for (const p of hexProperties()) {
      const r = props[p.key];
      const wantPin = !!data.pinned?.[p.key];
      if (wantPin && !r.pinned) await pinHex(this.scene, this.offset, p.key, data.pin?.[p.key] ?? r.derived);
      else if (wantPin && data.pin?.[p.key] !== undefined && coerce(p, data.pin[p.key]) !== r.pin) await pinHex(this.scene, this.offset, p.key, data.pin[p.key]);
      else if (!wantPin && r.pinned) await unpinHex(this.scene, this.offset, p.key);
    }
  }
}
