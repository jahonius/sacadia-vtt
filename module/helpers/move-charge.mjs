/**
 * What a creature's own movement on its turn costs it (book pp.237–238), as a pure step the Gamemaster's client runs
 * for each drag: the feet a turn has spent against the feet its actions have paid for.
 *
 * - **5 Foot Adjust** (a Boost, 0 AP, no limb): "Move 5ft. You may not use this in the same turn as a Move action."
 *   The first 5ft of a turn is taken as one, without being asked.
 * - **Move** (1 AP, Legs): "Move up to your move speed. This action can be split by other actions put in the middle of
 *   movement." Going past the 5ft makes the whole trip a Move: the Adjust the system wrote is taken back, and each
 *   further stretch of Move Speed is another Move (2 AP once the Legs are spent, by the limb rules).
 *
 * `spent` is movement expended, in feet: Foundry's cost for the path, so difficult terrain already counts double.
 * `credit` is what the turn's Move actions cover: one Move Speed each, however the Move got into the log (the palette's
 * chip counts as well). An Adjust the player logged by hand covers 5ft of its own and is never taken back: that is how
 * a second Adjust in a turn (Glidestep) is told to the system.
 *
 * Undoing a move in Foundry (Ctrl+Z) gives its feet back, and with them a Move the system charged that no longer has
 * a foot to its name.
 *
 * @param {object} state
 * @param {number} [state.spent]       Feet of movement expended this turn so far.
 * @param {number} [state.credit]      Feet the turn's Move actions cover.
 * @param {number} [state.speed]       Move Speed, in feet.
 * @param {number} [state.adjusts]     5 Foot Adjusts the player logged by hand this turn.
 * @param {boolean} [state.autoAdjust] An Adjust the system logged is in the turn's log.
 * @param {number} [state.autoMoves]   Moves the system charged that are still in the log.
 * @param {object} event
 * @param {number} [event.cost]        Feet this move expended (or, for an undo, gave back).
 * @param {boolean} [event.undo]       The move was undone.
 * @returns {{ spent: number, credit: number, ops: Array<'adjust'|'dropAdjust'|'move'|'refundMove'|'stuck'> }}
 *   `ops`, in order: log an Adjust, take the system's Adjust back, charge a Move, give a charged Move back; `stuck`
 *   when the creature moved with no Move Speed to pay with (nothing is charged).
 */
export function chargeMove({ spent = 0, credit = 0, speed = 30, adjusts = 0, autoAdjust = false, autoMoves = 0 } = {}, { cost = 0, undo = false } = {}) {
  const feet = (n) => Math.max(0, Number(n) || 0);
  const ops = [];
  const step = feet(speed);
  let paid = feet(credit);
  let auto = !!autoAdjust;
  let moves = Math.max(0, Math.floor(Number(autoMoves) || 0));
  const byHand = ADJUST_FEET * Math.max(0, Math.floor(Number(adjusts) || 0));
  const covered = () => paid + byHand + (auto ? ADJUST_FEET : 0);

  if (undo) {
    const left = Math.max(0, feet(spent) - feet(cost));
    while (moves > 0 && step > 0 && left <= covered() - step) { ops.push('refundMove'); paid = Math.max(0, paid - step); moves -= 1; }
    if (auto && left === 0) { ops.push('dropAdjust'); auto = false; }
    return { spent: left, credit: paid, ops };
  }

  const now = feet(spent) + feet(cost);
  if (!feet(cost) || now <= covered()) return { spent: now, credit: paid, ops };
  // The turn's first 5ft, with no Move behind it and no Adjust yet: the free step.
  if (paid === 0 && !auto && byHand === 0 && now <= ADJUST_FEET) return { spent: now, credit: paid, ops: ['adjust'] };
  if (step <= 0) return { spent: now, credit: paid, ops: ['stuck'] };
  if (auto) { ops.push('dropAdjust'); auto = false; }
  for (let i = 0; i < MAX_MOVES && now > covered(); i++) { ops.push('move'); paid += step; }
  return { spent: now, credit: paid, ops };
}

/** A 5 Foot Adjust's reach. */
export const ADJUST_FEET = 5;
/** No turn charges more Moves than this for one drag (a guard, not a rule). */
const MAX_MOVES = 12;

/**
 * The feet one token move expended, from Foundry's movement operation: its cost where Foundry measured one (terrain
 * and the movement action's own multiplier are in it), else its distance. A displacement measures nothing.
 * @param {object} movement  Foundry's TokenMovementOperation.
 * @returns {number}
 */
export function moveCost(movement) {
  const cost = Number(movement?.passed?.cost);
  const distance = Math.max(0, Number(movement?.passed?.distance) || 0);
  return Math.round(Number.isFinite(cost) && cost > 0 ? cost : distance);
}

/** Is this a move a creature makes itself: a drag or the arrow keys, not a push through the API, a paste or the HUD? */
export const ownMove = (movement) => movement?.method === 'dragging' || movement?.method === 'keyboard';

/**
 * The feet an undo gives back: the cost of every remembered move that is no longer in the token's movement history.
 * @param {Array<{id: string, cost: number}>} legs  This turn's charged moves, oldest first.
 * @param {Iterable<string>} kept                   The movement ids still in the token's history.
 * @returns {{ back: number, legs: Array<{id: string, cost: number}> }} What comes back, and the moves that stand.
 */
export function undoneLegs(legs = [], kept = []) {
  const still = new Set(kept);
  let back = 0;
  const left = [];
  for (const leg of legs) {
    if (still.has(leg.id)) left.push(leg);
    else back += Math.max(0, Number(leg.cost) || 0);
  }
  return { back, legs: left };
}
