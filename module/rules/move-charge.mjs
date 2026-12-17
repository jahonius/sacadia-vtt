/**
 * Charging a creature for its own movement in combat (helpers/move-charge.mjs has the rule; this runs it).
 *
 * The Gamemaster's client hears every token move (`moveToken`, module/sacadia.mjs). When the mover is the creature
 * whose turn it is, and it moved itself (a drag or the arrow keys), the move's feet are set against what the turn has
 * paid for: the first 5ft is logged as a 5 Foot Adjust, anything further as a Move, and a Move Speed later as another.
 * The rows go in the creature's turn log exactly as the palette's chips write them, marked `auto`.
 *
 * Never charged: a move out of turn, a push made through the API, a paste, the token HUD, and anything at all with the
 * world's "Charge Move for a drag" setting off. A Gamemaster who drags a creature on its own turn as a shove undoes
 * the Move in its turn log: a forgiven row keeps the feet it paid for, so the next step isn't charged again.
 *
 * Foundry's undo (Ctrl+Z) puts the token back and takes the charge with it. This client remembers each charged move by
 * its movement id, and what an undo gives back is whatever is no longer in the token's movement history; after a
 * reload, with nothing remembered, it falls back on the straight distance back.
 */
import { AbilityUse } from './ability-use.mjs';
import { chargeMove, moveCost, ownMove, undoneLegs } from '../helpers/move-charge.mjs';

const MOVE = 'basic:move';
const ADJUST = 'basic:fiveFootAdjust';
const loc = (k) => game.i18n.localize(k);

/** token uuid → { turn, legs: [{ id, cost }] }: this turn's charged moves, on this client only. */
const remembered = new Map();

/** Is the world charging Move for a drag? */
export const chargesMoves = () => !!game.settings.get('sacadia', 'chargeMove');

/**
 * Set one token move against its creature's turn. Called by the active Gamemaster's client, one move at a time for
 * an actor (the caller queues them).
 * @param {TokenDocument} tokenDoc
 * @param {object} movement               Foundry's TokenMovementOperation.
 * @param {{straight?: number}} [options]  The grid distance of an undo's way back, for when nothing is remembered.
 * @returns {Promise<string[]>} What was done (the rule's `ops`), for the tests.
 */
export async function chargeOwnMove(tokenDoc, movement, { straight = 0 } = {}) {
  if (!chargesMoves()) return [];
  const combat = game.combat;
  const actor = tokenDoc?.actor;
  if (!combat?.started || !actor) return [];
  const mover = combat.combatant;
  if (!mover || mover.tokenId !== tokenDoc.id || (mover.token && mover.token !== tokenDoc)) return [];
  const undo = movement?.method === 'undo';
  if (!undo && !ownMove(movement)) return [];

  const turn = `${combat.id}:${combat.round}:${combat.turn}`;
  let memory = remembered.get(tokenDoc.uuid);
  const known = memory?.turn === turn;
  if (!known) memory = { turn, legs: [] };
  let cost;
  if (undo) {
    const kept = (tokenDoc._source?._movementHistory ?? []).map((w) => w.movementId);
    const { back, legs } = undoneLegs(memory.legs, kept);
    memory.legs = legs;
    cost = known ? back : Math.round(Number(straight) || 0);
  } else {
    cost = moveCost(movement);
    if (cost > 0 && movement.id) memory.legs.push({ id: movement.id, cost });
  }
  remembered.set(tokenDoc.uuid, memory);
  if (!cost) return [];

  const sys = actor.system;
  const log = sys.actionLog ?? [];
  const next = chargeMove({
    spent: sys.combatState?.moveSpent ?? 0, credit: sys.combatState?.moveCredit ?? 0, speed: sys.speed?.value ?? 0,
    adjusts: log.filter((e) => e.key === ADJUST && !e.auto).length,
    autoAdjust: log.some((e) => e.key === ADJUST && e.auto),
    autoMoves: log.filter((e) => e.key === MOVE && e.auto).length,
  }, { cost, undo });

  const use = new AbilityUse(actor);
  const basics = CONFIG.SACADIA.basicActions;
  const lastAuto = (key) => (actor.system.actionLog ?? []).findLastIndex((e) => e.key === key && e.auto);
  const notes = [];
  for (const op of next.ops) {
    if (op === 'adjust') {
      await use.spendAction({ label: loc(basics.fiveFootAdjust.label), ap: basics.fiveFootAdjust.ap, limbs: basics.fiveFootAdjust.limbs, key: ADJUST, confirmed: true, auto: true });
    } else if (op === 'move') {
      const had = actor.system.ap?.value ?? 0;
      await use.spendAction({ label: loc(basics.move.label), ap: basics.move.ap, limbs: basics.move.limbs, key: MOVE, confirmed: true, auto: true });
      const row = (actor.system.actionLog ?? []).at(-1);
      if (row && row.ap > row.spent) notes.push(game.i18n.format('SACADIA.MoveCharge.Short', { name: tokenDoc.name, cost: row.ap, had }));
    } else if (op === 'dropAdjust' || op === 'refundMove') {
      const idx = lastAuto(op === 'dropAdjust' ? ADJUST : MOVE);
      if (idx >= 0) await use.undoAction(idx);
    } else if (op === 'stuck') {
      notes.push(game.i18n.format('SACADIA.MoveCharge.Stuck', { name: tokenDoc.name }));
    }
  }
  if (next.spent !== (actor.system.combatState?.moveSpent ?? 0)) await actor.update({ 'system.combatState.moveSpent': next.spent });

  // Whoever moved it should know when the move went past what the creature could pay: its owners, and the Gamemaster.
  if (notes.length) {
    const whisper = game.users.filter((u) => u.isGM || actor.testUserPermission(u, 'OWNER')).map((u) => u.id);
    await ChatMessage.create({ whisper, speaker: ChatMessage.getSpeaker({ token: tokenDoc }),
      content: `<div class="sacadia chat-card note-card move-charge-note">${notes.map((n) => foundry.utils.escapeHTML(n)).join('<br>')}</div>` });
  }
  return next.ops;
}
