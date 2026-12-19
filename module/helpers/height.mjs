/**
 * Height (book p.254) and the two basic actions that change how high a creature stands, as pure functions.
 *
 * The book: "Creatures that have Height gain 1X Advantage to all attacks … their feet must be above the top of the
 * head of their targets when standing still." The table plays it as standing higher than the target's base, whatever
 * the target's size (owner's ruling, 2026-12-15), and by 5ft or more (2026-12-16). So Height is read two ways:
 *
 * - **from elevation,** wherever either token has one: the attacker's stands `feet` or more above its target's.
 *   Elevation then decides alone: a defender on a wall top has no Height over a demon that has climbed up beside it,
 *   whatever the wall's zone says.
 * - **from the condition** (a Height zone, or the status set by hand), on a map that doesn't use elevation (both
 *   tokens at 0, or no token to read): it counts unless the target has Height too (both are up there).
 *
 * Low Ground ("Creatures do not get advantage to hit you when they have height advantage") takes either away.
 */

/** How many feet above its target an attacker must stand. `CONFIG.SACADIA.heightFeet` carries it for the system. */
export const HEIGHT_FEET = 5;

/**
 * Does an attacker have Height over its target?
 * @param {object} o
 * @param {boolean} [o.status]            The attacker has the Height condition.
 * @param {boolean} [o.targetStatus]      The target has it too.
 * @param {boolean} [o.lowGround]         The target has Low Ground.
 * @param {number|null} [o.elevation]        The attacker's token elevation, in feet (null: no token to read).
 * @param {number|null} [o.targetElevation]  The target's.
 * @param {number} [o.feet]               The rise that gives Height.
 * @returns {boolean}
 */
export function hasHeight({ status = false, targetStatus = false, lowGround = false, elevation = null, targetElevation = null, feet = HEIGHT_FEET } = {}) {
  if (lowGround) return false;
  const rise = riseOver(elevation, targetElevation);
  if (rise != null && (Number(elevation) !== 0 || Number(targetElevation) !== 0)) return rise >= feet;
  return !!status && !targetStatus;
}

/** Feet the first elevation stands above the second, or null when either is unknown. */
export function riseOver(elevation, targetElevation) {
  const a = elevation == null ? NaN : Number(elevation);
  const b = targetElevation == null ? NaN : Number(targetElevation);
  return Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
}

/**
 * How far a Climb or a Drop goes, in feet (p.237): a Climb "up to 5x your Power (min. 5ft)", a Drop "up to 5Xft (where
 * X is your Finesse)", which has no minimum.
 * @param {'climb'|'drop'} action
 * @param {number} trait  Power for a Climb, Finesse for a Drop.
 */
export function reachFeet(action, trait) {
  const feet = 5 * Math.max(0, Math.floor(Number(trait) || 0));
  return action === 'climb' ? Math.max(5, feet) : feet;
}

/**
 * Where a Climb or Drop of `feet` leaves a token. A Drop goes down; a Climb goes up, or down a wall with `down`.
 * `fell`: a Drop further than its reach, which is a fall (Prone, and damage the Gamemaster rules).
 * @returns {{ elevation: number, over: number, fell: boolean }} `over`: feet past the action's reach.
 */
export function elevationAfter({ action, feet = 0, elevation = 0, down = false, reach = Infinity } = {}) {
  const d = Math.max(0, Math.round(Number(feet) || 0));
  const over = Math.max(0, d - Math.max(0, Number(reach) || 0));
  return { elevation: (Number(elevation) || 0) + (action === 'drop' || down ? -d : d), over, fell: action === 'drop' && over > 0 };
}

/**
 * Falling (p.245). "Measure how far you fall (in feet) · Divide by 10ft · Square that distance · Floor that number to
 * calculate X", then the size's dice, X times over, up to the size's cap. The table's dice by size are the dice ladder
 * from 1D2 (Tiny) up, with a flat 1 for a Minuscule creature; "the damage dice dealt to monsters (rather than players)
 * should be increased by 2 dice types (e.g., medium sized monsters take XD10 damage, not XD6)".
 */
export const FALL_CAPS = [10, 36, 50, 64, 100, 100, 100, 100];

/** The dice ladder the fall table walks (`CONFIG.SACADIA.diceLadder` carries the same one for the system). */
const FALL_LADDER = [{ count: 1, die: 2 }, { count: 1, die: 4 }, { count: 1, die: 6 }, { count: 1, die: 8 }, { count: 1, die: 10 },
  { count: 2, die: 6 }, { count: 2, die: 8 }, { count: 2, die: 10 }, { count: 3, die: 8 }, { count: 3, die: 10 }];

/**
 * The damage of a fall, Bludgeoning.
 * @param {object} o
 * @param {number} o.feet            How far it falls.
 * @param {number} [o.sizeIndex]     0 Minuscule … 3 Medium … 7 Colossal.
 * @param {boolean} [o.monster]      Not a player's character: two dice types up.
 * @param {Array<{count:number, die:number}>} [o.ladder]
 * @returns {{ x: number, count: number, die: number, formula: string }} `formula` is '' for a fall too short to hurt;
 *   `die` 0 means a flat `count`.
 */
export function fallDamage({ feet = 0, sizeIndex = 3, monster = false, ladder = FALL_LADDER } = {}) {
  const size = Math.max(0, Math.min(FALL_CAPS.length - 1, Math.round(Number(sizeIndex) || 0)));
  const tens = Math.max(0, Number(feet) || 0) / 10;
  const x = Math.min(FALL_CAPS[size], Math.floor(tens * tens));
  if (!x) return { x: 0, count: 0, die: 0, formula: '' };
  const step = size - 1 + (monster ? 2 : 0);
  if (step < 0) return { x, count: x, die: 0, formula: String(x) };
  const rung = ladder[Math.min(step, ladder.length - 1)];
  return { x, count: x * rung.count, die: rung.die, formula: `${x * rung.count}d${rung.die}` };
}
