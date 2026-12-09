/**
 * A zone effect (helpers/zones.mjs) to and from the fields of its editor (sheets/zone-config.mjs). Pure, so it's unit-tested.
 */

/**
 * The form's fields → a zone effect, over the one stored.
 * @param {object} effect  the stored effect
 * @param {object} f       the form: { affects, onEnter, onTurnStart, once, damage, damageType, avoid, trait, dc, condition,
 *                         level, insideStatus, attackDisadvantage }
 */
export function zoneEffect(effect, f) {
  const out = { ...effect };
  const put = (k, v, blank = '') => { if (v === blank || v == null) delete out[k]; else out[k] = v; };
  put('affects', f.affects);
  // These two are on unless switched off.
  put('onEnter', f.onEnter ? null : false);
  put('onTurnStart', f.onTurnStart ? null : false);
  put('once', f.once || null);
  put('attackDisadvantage', f.attackDisadvantage || null);
  put('insideStatus', f.insideStatus);
  const damage = String(f.damage ?? '').trim();
  const avoidable = !!f.trait && f.avoid !== 'always';
  put('damage', avoidable ? '' : damage);
  put('damageType', damage ? f.damageType : '');
  put('dc', f.trait ? f.dc : null);
  if (f.trait) {
    const check = { ...effect?.check, trait: f.trait };
    if (avoidable && damage) Object.assign(check, { damage, onSuccess: f.avoid === 'half' ? 'half' : 'none' });
    else { delete check.damage; delete check.onSuccess; }
    const rest = (effect?.check?.inflict ?? []).slice(1);
    const inflict = [...(f.condition ? [{ ...effect?.check?.inflict?.[0], condition: f.condition, level: Math.max(1, Number(f.level) || 1) }] : []), ...rest];
    if (inflict.length) check.inflict = inflict; else delete check.inflict;
    out.check = check;
  } else delete out.check;
  return out;
}

/** A stored effect → the form's fields. */
export function zoneForm(effect = {}, { hasCaster = false } = {}) {
  const check = effect.check ?? null;
  const first = check?.inflict?.[0];
  return {
    affects: effect.affects ?? (hasCaster ? 'enemies' : 'all'), onEnter: effect.onEnter !== false, onTurnStart: effect.onTurnStart !== false, once: !!effect.once,
    damage: effect.damage ?? check?.damage ?? '', damageType: effect.damageType ?? '',
    avoid: check?.damage && !effect.damage ? (check.onSuccess === 'half' ? 'half' : 'negates') : 'always',
    trait: check?.trait ?? '', dc: effect.dc ?? null, condition: first?.condition ?? '', level: first?.level ?? 1,
    insideStatus: effect.insideStatus ?? '', attackDisadvantage: !!effect.attackDisadvantage,
  };
}
