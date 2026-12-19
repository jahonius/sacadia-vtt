/**
 * City Building: the paint tool's palette (the GM's), open while the tool is in hand. It says what a click or a drag on
 * the map sets: one registered hex property and a base value for it. A number may be given as a range, and each hex
 * painted then gets a value drawn from it. The hex layer shows the property's values on the map while the tool is
 * active, so what's painted is seen.
 */
import { coerce, hexProperties } from '../../helpers/hexmap.mjs';
import { loc } from './prop-form.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * A value drawn from a range for one hex: a whole number when both ends are, to two places otherwise.
 * @param {number} from @param {number} to @param {() => number} [random]
 */
export function drawFrom(from, to, random = Math.random) {
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  if (Number.isInteger(lo) && Number.isInteger(hi)) return lo + Math.floor(random() * (hi - lo + 1));
  return Math.round((lo + random() * (hi - lo)) * 100) / 100;
}

export class HexPaint extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The one palette. */
  static #app = null;

  /** What the brush sets: a property's key, its value, and for a number the range's other end ('' for none). */
  static brush = { key: 'terrain', value: '', to: '' };

  /** The open palette, if any. */
  static get current() { return this.#app?.rendered ? this.#app : null; }

  /** The property the brush paints (the first registered one when the brush's is gone). */
  static get property() {
    const props = hexProperties();
    return props.find((p) => p.key === this.brush.key) ?? props[0] ?? null;
  }

  /** Choose what the brush sets (the palette's own form does; so can code). Another property starts with no value. */
  static set(patch = {}) {
    const key = patch.key ?? this.brush.key;
    const fresh = key !== this.brush.key;
    this.brush = { key, value: patch.value ?? (fresh ? '' : this.brush.value), to: patch.to ?? (fresh ? '' : this.brush.to) };
    this.current?.render();
    canvas.sacadiaHexes?.refresh();
  }

  /** The values a painted hex gets (`{ <property>: value }`): the brush's, or one drawn from its range. */
  static values() {
    const prop = this.property;
    if (!prop) return {};
    const { value, to } = this.brush;
    if (prop.type === 'number' && to !== '' && to != null && Number.isFinite(Number(to)) && Number(to) !== Number(value)) {
      return { [prop.key]: drawFrom(coerce(prop, value), coerce(prop, to)) };
    }
    return { [prop.key]: coerce(prop, value) };
  }

  static open() {
    if (!game.user.isGM) return null;
    this.#app ??= new this();
    return this.#app.render({ force: true });
  }

  static shut() { return this.current?.close({ sacadiaKeep: true }); }

  static DEFAULT_OPTIONS = {
    id: 'sacadia-hex-paint',
    classes: ['sacadia-dialog', 'sacadia-hexes', 'sacadia-hex-paint'],
    tag: 'form',
    window: { title: 'SACADIA.City.Brush.Title', icon: 'fa-solid fa-fill-drip', resizable: false },
    position: { width: 300, height: 'auto', left: 110, top: 110 },
    form: { handler: HexPaint.#onSubmit, submitOnChange: true, closeOnSubmit: false },
  };

  static PARTS = { body: { template: 'systems/sacadia/templates/apps/hex-paint.hbs' } };

  async _prepareContext() {
    const prop = HexPaint.property;
    const { value, to } = HexPaint.brush;
    const choices = prop?.choices ? prop.choices().map((c) => ({ value: String(c.value), label: c.label, color: c.color ?? '' })) : null;
    return {
      props: Object.fromEntries(hexProperties().map((p) => [p.key, loc(p.label)])), key: prop?.key ?? '',
      hint: loc(prop?.hint), value, to, choices, hasChoices: !!choices,
      swatch: choices?.find((c) => c.value === String(value))?.color ?? '',
      isNumber: prop?.type === 'number', isBoolean: prop?.type === 'boolean', min: prop?.min, max: prop?.max, step: prop?.step ?? 'any',
    };
  }

  static #onSubmit(event, form, formData) {
    const data = formData.object;
    // Another property chosen: the field still holds the last one's value, which means nothing for this one.
    if (data.key !== HexPaint.brush.key) HexPaint.set({ key: data.key, value: '', to: '' });
    else HexPaint.set({ key: data.key, value: data.value ?? '', to: data.to ?? '' });
  }

  /** Escape closes windows, but this one is the tool's: it stays while the tool is in hand. */
  async close(options = {}) {
    if (options.closeKey) return this;
    return super.close(options);
  }

  /** Closed by hand, the tool goes back to Inspect. */
  _onClose(options) {
    super._onClose(options);
    if (!options.sacadiaKeep && ui.controls?.control?.name === 'sacadiaHexes' && ui.controls.tool?.name === 'paint') {
      ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
    }
  }
}
