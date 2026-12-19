import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargeMove, moveCost, ownMove, undoneLegs } from '../module/helpers/move-charge.mjs';

test("the turn's first 5ft is a free 5 Foot Adjust", () => {
  assert.deepEqual(chargeMove({ speed: 30 }, { cost: 5 }), { spent: 5, credit: 0, ops: ['adjust'] });
});

test('going further makes the whole trip a Move, and the Adjust is taken back', () => {
  const r = chargeMove({ spent: 5, speed: 30, autoAdjust: true }, { cost: 5 });
  assert.deepEqual(r, { spent: 10, credit: 30, ops: ['dropAdjust', 'move'] });
});

test('one drag past 5ft is one Move', () => {
  assert.deepEqual(chargeMove({ speed: 30 }, { cost: 30 }), { spent: 30, credit: 30, ops: ['move'] });
});

test('a Move can be split: later feet inside its Speed cost nothing', () => {
  assert.deepEqual(chargeMove({ spent: 15, credit: 30, speed: 30, autoMoves: 1 }, { cost: 15 }), { spent: 30, credit: 30, ops: [] });
});

test('each further stretch of Move Speed is another Move', () => {
  assert.deepEqual(chargeMove({ spent: 30, credit: 30, speed: 30, autoMoves: 1 }, { cost: 5 }), { spent: 35, credit: 60, ops: ['move'] });
  assert.deepEqual(chargeMove({ speed: 30 }, { cost: 65 }).ops, ['move', 'move', 'move']);
});

test('a Move logged from the palette covers its Speed', () => {
  assert.deepEqual(chargeMove({ credit: 30, speed: 30 }, { cost: 25 }), { spent: 25, credit: 30, ops: [] });
});

test('an Adjust logged by hand covers its own 5ft and is never taken back', () => {
  assert.deepEqual(chargeMove({ speed: 30, adjusts: 1 }, { cost: 5 }), { spent: 5, credit: 0, ops: [] });
  // A second step is past it: a Move for the rest, the hand-logged Adjust kept.
  assert.deepEqual(chargeMove({ spent: 5, speed: 30, adjusts: 1 }, { cost: 5 }), { spent: 10, credit: 30, ops: ['move'] });
  // Two logged (Glidestep): 10ft free.
  assert.deepEqual(chargeMove({ spent: 5, speed: 30, adjusts: 2 }, { cost: 5 }), { spent: 10, credit: 0, ops: [] });
});

test('difficult terrain: 5ft that costs 10 is no Adjust', () => {
  assert.deepEqual(chargeMove({ speed: 30 }, { cost: 10 }).ops, ['move']);
});

test('no Move Speed: nothing is charged, and it says so', () => {
  assert.deepEqual(chargeMove({ speed: 0 }, { cost: 10 }), { spent: 10, credit: 0, ops: ['stuck'] });
});

test('a move that measured nothing changes nothing', () => {
  assert.deepEqual(chargeMove({ spent: 10, credit: 30, speed: 30, autoMoves: 1 }, { cost: 0 }), { spent: 10, credit: 30, ops: [] });
});

test('undoing the whole move gives the Move back', () => {
  assert.deepEqual(chargeMove({ spent: 30, credit: 30, speed: 30, autoMoves: 1 }, { cost: 30, undo: true }), { spent: 0, credit: 0, ops: ['refundMove'] });
});

test('undoing part of a move keeps the Move it still needs', () => {
  assert.deepEqual(chargeMove({ spent: 35, credit: 60, speed: 30, autoMoves: 2 }, { cost: 5, undo: true }), { spent: 30, credit: 30, ops: ['refundMove'] });
  assert.deepEqual(chargeMove({ spent: 30, credit: 30, speed: 30, autoMoves: 1 }, { cost: 10, undo: true }), { spent: 20, credit: 30, ops: [] });
});

test('undoing the free step takes its Adjust out of the log', () => {
  assert.deepEqual(chargeMove({ spent: 5, speed: 30, autoAdjust: true }, { cost: 5, undo: true }), { spent: 0, credit: 0, ops: ['dropAdjust'] });
});

test('an undo never gives back a Move the player logged', () => {
  assert.deepEqual(chargeMove({ spent: 20, credit: 30, speed: 30, autoMoves: 0 }, { cost: 20, undo: true }), { spent: 0, credit: 30, ops: [] });
});

test('moveCost: the cost Foundry measured, else the distance', () => {
  assert.equal(moveCost({ passed: { distance: 10, cost: 20 } }), 20);
  assert.equal(moveCost({ passed: { distance: 10, cost: 0 } }), 10);
  assert.equal(moveCost({ passed: { distance: 10, cost: Infinity } }), 10);
  assert.equal(moveCost({ passed: {} }), 0);
});

test('ownMove: a drag or the keyboard, nothing else', () => {
  assert.equal(ownMove({ method: 'dragging' }), true);
  assert.equal(ownMove({ method: 'keyboard' }), true);
  for (const method of ['api', 'config', 'hud', 'paste', 'undo']) assert.equal(ownMove({ method }), false);
});

test('undoneLegs: what left the history comes back', () => {
  const legs = [{ id: 'a', cost: 10 }, { id: 'b', cost: 20 }, { id: 'c', cost: 5 }];
  assert.deepEqual(undoneLegs(legs, ['a']), { back: 25, legs: [{ id: 'a', cost: 10 }] });
  assert.deepEqual(undoneLegs(legs, ['a', 'b', 'c']), { back: 0, legs });
  assert.deepEqual(undoneLegs(legs, []), { back: 35, legs: [] });
});
