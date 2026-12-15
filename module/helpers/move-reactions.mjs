/**
 * Which basic reactions a creature's move opens for a creature near it (book pp.239–240). Pure: the Gamemaster's client
 * measures the gaps and reads the reactor's gear (sacadia.mjs), and this says whether the move fits.
 *
 * The professions' move reactions carry no window: they are offered whenever something moves within 30ft, and the
 * player judges the rest. The basics every creature has would then be offered on every step anyone takes, so each
 * carries the shape of the move it answers (`flags.sacadia.moveWindow`, src/basics.mjs), and is offered only to a
 * creature opposed to the mover, equipped for it, when the move's two ends fit:
 *   - `leave`    Reaction Attack: "a target seeking to move out of your melee weapon reach" (in reach, then out of it);
 *   - `within`   Don't Leave: "an enemy attempts to move within that range" (a move that starts 5ft from you);
 *   - `enter10`  Ticket to Enter: "moves from 15ft away from you to 10ft away", with a 10ft weapon;
 *   - `enter5`   Base Clobber: "moves from 10ft away to 5ft away", with a ranged weapon;
 *   - `grab`     Grab: Steadied, "an enemy who tries to move from 5ft away to further".
 * Only where the move starts and ends is read, not what it passes on the way. Which of Don't Leave (short weapons) and
 * Reaction Attack (medium ones) a melee weapon allows is left to the player: weapons don't record their length.
 */

/**
 * The gap between two tokens in the scene's units, edge to edge on a square grid: 5 when they touch, 10 with one empty
 * square between them (a diagonal counts as one square), whatever their sizes. 0 when they overlap.
 * @param {{x: number, y: number, width: number, height: number}} a  top-left in pixels; width and height in squares
 * @param {{x: number, y: number, width: number, height: number}} b
 * @param {{size: number, distance: number}} grid  pixels and scene units per square
 */
export function footGap(a, b, { size, distance }) {
  const span = (p, q, pw, qw) => Math.max(0, q - (p + pw * size), p - (q + qw * size));
  const dx = span(a.x, b.x, a.width ?? 1, b.width ?? 1);
  const dy = span(a.y, b.y, a.height ?? 1, b.height ?? 1);
  const overlap = dx === 0 && dy === 0
    && a.x < b.x + (b.width ?? 1) * size && b.x < a.x + (a.width ?? 1) * size
    && a.y < b.y + (b.height ?? 1) * size && b.y < a.y + (a.height ?? 1) * size;
  if (overlap) return 0;
  return (Math.ceil(Math.max(dx, dy) / size - 1e-9) + 1) * distance;
}

/**
 * Does a move open this reaction window?
 * @param {string} window   the reaction's `moveWindow`
 * @param {object} s
 * @param {number} s.before    the gap before the move (feet)
 * @param {number} s.after     the gap after it
 * @param {number} [s.reach]   the reactor's melee reach (5, or 10 with a long weapon)
 * @param {boolean} [s.melee]  the reactor has a melee weapon (or fists) to hand
 * @param {boolean} [s.ranged] the reactor has a ranged weapon to hand
 * @param {boolean} [s.steadied] the reactor has Steadied
 */
export function moveWindowOpens(window, { before, after, reach = 5, melee = true, ranged = false, steadied = false }) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return false;
  switch (window) {
    case 'leave': return melee && before <= reach && after > reach;
    case 'within': return melee && before <= 5;
    case 'enter10': return melee && reach >= 10 && before >= 15 && after <= 10;
    case 'enter5': return ranged && before >= 10 && after <= 5;
    case 'grab': return steadied && before <= 5 && after > 5;
    default: return false;
  }
}
