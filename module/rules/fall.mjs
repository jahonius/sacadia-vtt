/**
 * A fall (book p.245): Prone, and Bludgeoning damage from how far and the faller's size.
 *
 * `game.sacadia.fall(token, { feet })` is the Gamemaster's way to run one from a macro; the Breach's wall uses it for
 * whoever stood on the stretch that came down, and the sheet's Drop quotes its dice when a Drop goes too far.
 */
import { fallDamage } from '../helpers/height.mjs';
import { applyConditionDeltas, conditionImmune } from '../helpers/conditions.mjs';
import { zoneDamage } from './saves.mjs';

/** The book's dice for this creature falling `feet` ('' when the fall is too short to hurt). */
export function fallFormula(actor, feet) {
  return fallDamage({ feet, sizeIndex: actor?.system?.sizeIndex ?? 3, monster: actor?.type !== 'character', ladder: CONFIG.SACADIA.diceLadder }).formula;
}

/**
 * Make a creature fall: it lands Prone and takes the fall's damage (rolled on a card, applied through its DR).
 * @param {Token|TokenDocument|Actor} target
 * @param {object} [o]
 * @param {number} [o.feet]      How far it falls.
 * @param {string|null} [o.formula]  Damage to roll instead of the book's; '' or null for none.
 * @param {boolean} [o.prone]    False to leave it standing.
 * @returns {Promise<{formula: string, damage: number, prone: boolean}|null>} What the fall did: HP lost (temporary HP
 *   included) and whether it gave Prone. Null without a creature.
 */
export async function fall(target, { feet = 0, formula = undefined, prone = true } = {}) {
  const doc = target?.document ?? target;
  const actor = doc?.actor ?? (doc?.documentName === 'Actor' ? doc : null);
  if (!actor) return null;
  let dice = formula === undefined ? fallFormula(actor, feet) : String(formula ?? '').trim();
  if (dice && !Roll.validate(dice)) {
    ui.notifications.warn(game.i18n.format('SACADIA.Fall.BadFormula', { formula: dice, name: doc.name }));
    dice = '';
  }
  const hp = () => (actor.system.health?.value ?? 0) + (actor.system.health?.temp ?? 0);
  const before = hp();
  const gaveProne = !!prone && !actor.statuses?.has('prone') && !conditionImmune(actor, 'prone');
  if (gaveProne) await applyConditionDeltas(actor, [{ condition: 'prone', amount: 1 }]);
  if (dice) {
    await zoneDamage({ target: { name: doc.name, actor, uuid: doc.uuid }, formula: dice, damageType: 'bludgeoning',
      label: game.i18n.format(feet > 0 ? 'SACADIA.Fall.Label' : 'SACADIA.Fall.LabelBare', { feet }) });
  }
  return { formula: dice, damage: Math.max(0, before - hp()), prone: gaveProne };
}
