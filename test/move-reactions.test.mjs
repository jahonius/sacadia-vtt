import { test } from 'node:test';
import assert from 'node:assert/strict';
import { footGap, moveWindowOpens } from '../module/helpers/move-reactions.mjs';

const grid = { size: 100, distance: 5 };
const tok = (col, row, size = 1) => ({ x: col * 100, y: row * 100, width: size, height: size });

test('footGap: 5 when tokens touch, 10 with a square between, diagonals as one square', () => {
  assert.equal(footGap(tok(0, 0), tok(1, 0), grid), 5);
  assert.equal(footGap(tok(0, 0), tok(1, 1), grid), 5);
  assert.equal(footGap(tok(0, 0), tok(2, 0), grid), 10);
  assert.equal(footGap(tok(0, 0), tok(3, 3), grid), 15);
  assert.equal(footGap(tok(5, 5), tok(2, 5), grid), 15, 'either way round');
});

test('footGap: measured from the edge of a big creature, not its centre', () => {
  const giant = tok(0, 0, 5);
  assert.equal(footGap(tok(5, 2), giant, grid), 5, 'beside a 5×5 creature');
  assert.equal(footGap(tok(7, 2), giant, grid), 15);
  assert.equal(footGap(tok(2, 2), giant, grid), 0, 'inside its space');
});

test('Reaction Attack: in reach, then out of it', () => {
  assert.ok(moveWindowOpens('leave', { before: 5, after: 10 }));
  assert.ok(!moveWindowOpens('leave', { before: 5, after: 5 }), 'a step that stays adjacent');
  assert.ok(!moveWindowOpens('leave', { before: 10, after: 20 }), 'never in reach');
  assert.ok(moveWindowOpens('leave', { before: 10, after: 15, reach: 10 }), 'a long weapon reaches 10ft');
  assert.ok(!moveWindowOpens('leave', { before: 5, after: 10, melee: false }), 'nothing to strike with');
});

test("Don't Leave: any move that starts 5ft away", () => {
  assert.ok(moveWindowOpens('within', { before: 5, after: 30 }));
  assert.ok(moveWindowOpens('within', { before: 5, after: 5 }), 'a step that stays beside you is still a move within your range');
  assert.ok(!moveWindowOpens('within', { before: 10, after: 5 }));
});

test('Ticket to Enter: from 15ft or more to within 10ft, with a 10ft weapon', () => {
  assert.ok(moveWindowOpens('enter10', { before: 15, after: 10, reach: 10 }));
  assert.ok(moveWindowOpens('enter10', { before: 30, after: 5, reach: 10 }), 'a charge straight through');
  assert.ok(!moveWindowOpens('enter10', { before: 15, after: 10 }), 'no long weapon');
  assert.ok(!moveWindowOpens('enter10', { before: 10, after: 5, reach: 10 }), 'already inside');
});

test('Base Clobber: from 10ft or more to 5ft, with a ranged weapon', () => {
  assert.ok(moveWindowOpens('enter5', { before: 10, after: 5, ranged: true }));
  assert.ok(!moveWindowOpens('enter5', { before: 10, after: 5 }));
  assert.ok(!moveWindowOpens('enter5', { before: 15, after: 10, ranged: true }));
});

test('Grab: Steadied, and the enemy moves from 5ft to further', () => {
  assert.ok(moveWindowOpens('grab', { before: 5, after: 10, steadied: true }));
  assert.ok(!moveWindowOpens('grab', { before: 5, after: 10 }));
});

test('no window, a step that changes nothing, or no measure: nothing opens', () => {
  assert.ok(!moveWindowOpens('', { before: 5, after: 10 }));
  assert.ok(!moveWindowOpens('leave', { before: 5, after: 5 }));
  assert.ok(!moveWindowOpens('leave', { before: null, after: 10 }));
});
