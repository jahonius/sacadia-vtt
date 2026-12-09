/**
 * Lay a submitted form over what's stored, for lists of objects (an ability's activities and modifiers). Foundry replaces
 * a whole array on update, so a form that shows only some of an entry's fields would reset the rest to their defaults:
 * saving Rending Bite's AP cost dropped the Power Check that resists its Hemorrhage. Entries are added and removed by
 * the sheet's buttons, never by the form, so the stored list decides how many there are.
 * @param {*} stored     the source value
 * @param {*} submitted  the form's value: lists may be arrays or objects keyed by index
 * @returns {*}
 */
export function overStored(stored, submitted) {
  if (submitted === undefined) return stored;
  if (Array.isArray(stored)) {
    if (!submitted || typeof submitted !== 'object') return stored;
    // A list of plain values (a multi-select) is the form's to replace.
    if (Array.isArray(submitted) && !stored.some((v) => v && typeof v === 'object')) return submitted;
    return stored.map((v, i) => overStored(v, submitted[i]));
  }
  if (stored && typeof stored === 'object' && submitted && typeof submitted === 'object') {
    const out = { ...stored };
    for (const [k, v] of Object.entries(submitted)) out[k] = overStored(stored[k], v);
    return out;
  }
  return submitted;
}
