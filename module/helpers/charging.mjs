/**
 * Charging (book p.184): "When you make an attack with a charging weapon, increase the damage dice done by this attack
 * by one type for every 1X advantage you apply to that attack (to a maximum of 6X advantage)". Crossbows alone charge.
 *
 * The table's reading (owner, 2026-12-15): what counts is the advantage left on the roll once disadvantage has cancelled
 * its share, whatever gave it: the AP of a Consistent Roll, Height, an ability, what the player added by hand. One
 * source is set apart by its own text, Whitewarden's Blessing (p.63: "Charging weapons do not increase in damage from
 * this ability"): its levels come off before the count (`system.bonuses.unchargedAdvantage`, which its grant fills).
 */

/** The most advantage that charges. */
export const CHARGING_MAX = 6;

/**
 * The dice types Charging adds to an attack.
 * @param {object} o
 * @param {number} o.advantage    The attack's net advantage: every source, less its disadvantage (may be negative).
 * @param {number} [o.uncharged]  Levels of that advantage that don't charge (Whitewarden's Blessing).
 * @returns {number} 0 to {@link CHARGING_MAX}
 */
export function chargingSteps({ advantage = 0, uncharged = 0 } = {}) {
  const net = Math.round(Number(advantage) || 0) - Math.max(0, Math.round(Number(uncharged) || 0));
  return Math.max(0, Math.min(CHARGING_MAX, net));
}

/**
 * Whether a weapon charges: its type is one of the charging ones (`CONFIG.SACADIA.chargingWeapons`).
 * @param {string} weaponType
 * @param {string[]} [charging]
 */
export const chargesByType = (weaponType, charging = ['crossbow']) => !!weaponType && charging.includes(weaponType);
