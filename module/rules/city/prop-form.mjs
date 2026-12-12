/**
 * City Building: the parts the hex inspector and the township window share, for records with registered properties (a hex,
 * a city's stats, a township's): the rows their forms show (templates/apps/parts/city-row.hbs), and what a submitted form
 * changes.
 */
import { coerce } from '../../helpers/hexmap.mjs';

export const loc = (k) => (k ? game.i18n.localize(k) : '');
export const fmt = (k, d) => game.i18n.format(k, d);

/** The shared templates, for an application part's `templates` (they're used as partials by path). */
export const PARTIALS = ['systems/sacadia/templates/apps/parts/city-row.hbs', 'systems/sacadia/templates/apps/parts/city-value.hbs'];

/**
 * A list of choices (`{ value, label, color? }`) with the values a record holds that are no longer among them (an
 * organization or a Location deleted since) kept as "unknown", so the form shows them and saving another field doesn't
 * clear them.
 */
export function withUnknown(list, held) {
  const out = [...list];
  for (const v of held) {
    if (v === '' || v == null || out.some((c) => c.value === v)) continue;
    out.push({ value: v, label: fmt('SACADIA.City.UnknownChoice', { value: v }), color: '' });
  }
  return out;
}

/** The form's rows for registered properties, as resolved (helpers/hexmap.mjs resolveProps). */
export function propRows(props, resolved) {
  return props.map((p) => {
    const r = resolved[p.key];
    const choices = p.choices ? withUnknown(p.choices().map((c) => ({ value: String(c.value), label: c.label, color: c.color ?? '' })), [r.base, r.derived, r.pin]) : null;
    const derivedChoice = choices?.find((c) => c.value === r.derived) ?? null;
    return {
      key: p.key, label: loc(p.label), hint: loc(p.hint), type: p.type, min: p.min, max: p.max, step: p.step ?? 'any',
      isNumber: p.type === 'number', isBoolean: p.type === 'boolean', ruled: !!p.derive, ...r,
      pinShown: r.pinned ? r.pin : r.derived,
      choices, hasChoices: !!choices, derivedLabel: derivedChoice ? derivedChoice.label : (choices ? '—' : r.derived), swatch: derivedChoice?.color ?? '',
    };
  });
}

/**
 * Apply a submitted form's changes to a record's registered properties: base values first, then pins on and off. Nothing
 * is written when nothing changed.
 * @param {object[]} props  The properties.
 * @param {object} resolved  As they were (resolveProps).
 * @param {{base?: object, pin?: object, pinned?: object}} data  The form's fields for them, expanded.
 * @param {{setBase: (values: object) => Promise, pin: (key: string, value: *) => Promise, unpin: (key: string) => Promise}} write
 */
export async function applyProps(props, resolved, data, { setBase, pin, unpin }) {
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
