/**
 * Who rolls a save card's check.
 *
 * A card can name the creatures it is for (`data-targets` on its Roll Save button: the tokens targeted when the ability
 * was used, the creature a zone or an aura caught, the target an attack hit). Such a card rolls only for those
 * creatures, and each of them once: a player rolls for the ones they own, the GM for any of them. A card that names
 * nobody (an ability used with nothing targeted) is open, as every card once was: it rolls for the clicker's selected
 * token, or a player's own character.
 *
 * Pure: creatures are keys (actor UUIDs); the caller resolves them, asks, and warns.
 */

/**
 * Decide who rolls.
 * @param {object} o
 * @param {string[]} [o.targets]   the creatures the card names, in card order (empty: an open card)
 * @param {string[]} [o.owned]     of `targets`, those the clicking user may roll for
 * @param {string[]} [o.selected]  the tokens the user has selected, in selection order
 * @param {string}   [o.character] a player's assigned character ('' for none)
 * @param {string[]} [o.rolled]    creatures that have already rolled this check
 * @param {string}   [o.caster]    whoever the check is against ('' if nobody)
 * @param {boolean}  [o.isGM]
 * @returns {{roll:string} | {ask:string[], strays?:string[], again?:boolean, own?:boolean} | {refuse:'notYours'|'done'|'nobody', who?:string[]}}
 *   `roll`: this creature rolls. `ask`: the user picks one of these (`strays`: selected creatures the card doesn't name,
 *   offered to the GM; `again`: they have all rolled already; `own`: the only candidate is the caster itself).
 *   `refuse`: nobody rolls, and why (`who`: the creatures that have already rolled).
 */
export function chooseSaver({ targets = [], owned = [], selected = [], character = '', rolled = [], caster = '', isGM = false } = {}) {
  const fresh = (keys) => keys.filter((k) => !rolled.includes(k));
  if (targets.length) {
    const mine = targets.filter((k) => owned.includes(k));
    if (!mine.length) return { refuse: 'notYours' };
    // A selected target settles it.
    const picked = selected.filter((k) => mine.includes(k));
    if (picked.length) {
      const next = fresh(picked)[0];
      if (next) return { roll: next };
      return isGM ? { ask: [picked[0]], again: true } : { refuse: 'done', who: picked };
    }
    // The GM may roll for a creature the card missed: a token they have selected, but never the caster.
    const strays = isGM ? selected.filter((k) => !targets.includes(k) && k !== caster) : [];
    const left = fresh(mine);
    if (!left.length && !strays.length) return isGM ? { ask: mine, again: true } : { refuse: 'done', who: mine };
    if (left.length === 1 && !strays.length) return { roll: left[0] };
    return { ask: left, strays };
  }
  // An open card: the clicker's selected tokens, and a player's own character.
  const pool = [...new Set([...selected, ...(isGM ? [] : [character])].filter(Boolean))];
  if (!pool.length) return { refuse: 'nobody' };
  // The caster doesn't check against its own ability unless it is all there is, and then only when asked.
  const others = pool.filter((k) => k !== caster);
  if (!others.length) return { ask: pool, own: true };
  const left = fresh(others);
  if (!left.length) return isGM ? { ask: others, again: true } : { refuse: 'done', who: others };
  // One candidate rolls; with several (a player's siege engine selected and their own character), they choose.
  return others.length === 1 ? { roll: left[0] } : { ask: left };
}

/**
 * The ` data-targets="…"` attribute for a Roll Save button that is for these creatures (actors, token documents, or their
 * UUIDs); empty when there are none, which leaves the card open.
 */
export function forCreatures(...creatures) {
  const value = targetsValue(creatures.flat().map((c) => (typeof c === 'string' ? c : c?.uuid)));
  return value ? ` data-targets="${value}"` : '';
}

/** The `data-targets` value for a Roll Save button: the UUIDs of the creatures it is for. */
export function targetsValue(uuids) {
  return [...new Set((uuids ?? []).filter(Boolean))].join(',');
}

/**
 * Whether a check's DC is kept from the players. An enemy's Check DC is the GM's to know: the card asks for the roll,
 * and the dice say pass or fail. A card can say so itself (`flag` '1' hides it, '0' shows it); otherwise the number is
 * hidden when the check is against a creature no player owns. A card with no caster carries a rule's own number.
 * @param {object} o
 * @param {string} [o.flag]         the card's own word ('' for none)
 * @param {{type:string, playerOwned:boolean}|null} [o.caster]  whoever the check is against, if they can be found
 * @param {boolean} [o.casterNamed] the card names a caster (found or not)
 * @param {string} [o.casterPc]     what the card recorded of its caster: '1' a player's character, '0' not
 */
export function dcSecret({ flag = '', caster = null, casterNamed = false, casterPc = '' } = {}) {
  if (flag === '1') return true;
  if (flag === '0') return false;
  if (caster) return caster.type !== 'character' && !caster.playerOwned;
  return casterNamed && casterPc === '0';
}

/**
 * A Roll Save button's label without its DC: "Roll Save (Check DC 15 · Finesse)" → "Roll Save (Finesse)", and
 * "Roll Save (Check DC 15)" → "Roll Save". `dcLabel` is the localized "Check DC".
 */
export function labelWithoutDc(text, dcLabel) {
  const dc = new RegExp(`${String(dcLabel).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*-?\\d+(\\s*·\\s*)?`);
  return String(text ?? '').replace(dc, '').replace(/\s*\(\s*\)/, '');
}

/** Read a button's `data-targets` back into UUIDs. */
export function parseTargets(value) {
  return String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}
