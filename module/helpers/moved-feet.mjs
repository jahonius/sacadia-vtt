/**
 * What one token move adds to an actor's movement record for the turn. Pure: the Gamemaster's client reads the move
 * from Foundry's `moveToken` hook, which every client gets for every mover, and writes what this returns.
 *
 * `movement.passed.distance` is the path Foundry measured for this update, in the scene's units, corners and all. A
 * displacement measures nothing: that is a forced move made through the API, and Foundry's own undo, which puts the
 * token back with one. An undo gives the distance back (`straight`: the caller's measure of the way back, exact for a
 * one-leg move) and breaks nothing more; a Focus the undone move ended stays ended.
 *
 * @param {object} o
 * @param {number} o.moved        Feet moved this turn so far.
 * @param {object} o.movement     Foundry's TokenMovementOperation (`origin`, `destination`, `passed`, `method`).
 * @param {number} [o.straight]   The grid distance from origin to destination (used for an undo).
 * @returns {{ movedFeet: number, shifted: boolean }} `shifted`: the token left where it stood (what ends stillness).
 */
export function tallyMove({ moved = 0, movement, straight = 0 }) {
  const before = Math.max(0, Number(moved) || 0);
  if (movement?.method === 'undo') return { movedFeet: Math.max(0, before - Math.round(Number(straight) || 0)), shifted: false };
  const feet = Math.max(0, Math.round(Number(movement?.passed?.distance) || 0));
  const from = movement?.origin;
  const to = movement?.destination;
  const shifted = feet > 0 || (!!from && !!to && (from.x !== to.x || from.y !== to.y));
  return { movedFeet: before + feet, shifted };
}
