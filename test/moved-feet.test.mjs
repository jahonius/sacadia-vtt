import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tallyMove } from '../module/helpers/moved-feet.mjs';

const at = (x, y) => ({ x, y, elevation: 0 });
const walk = (distance, from = at(0, 0), to = at(100, 0), method = 'dragging') => ({ origin: from, destination: to, method, passed: { distance, waypoints: [to] } });

test('a walked move adds the path Foundry measured, rounded to whole feet', () => {
  assert.deepEqual(tallyMove({ moved: 0, movement: walk(15) }), { movedFeet: 15, shifted: true });
  assert.deepEqual(tallyMove({ moved: 15, movement: walk(10.4) }), { movedFeet: 25, shifted: true });
});

test('a path that ends where it began still counts its distance', () => {
  assert.deepEqual(tallyMove({ moved: 5, movement: walk(20, at(0, 0), at(0, 0)) }), { movedFeet: 25, shifted: true });
});

test('a displacement measures nothing but still leaves the square', () => {
  assert.deepEqual(tallyMove({ moved: 10, movement: walk(0, at(0, 0), at(300, 0), 'api') }), { movedFeet: 10, shifted: true });
});

test('a change of elevation or level alone is no move', () => {
  const up = { origin: at(50, 50), destination: { x: 50, y: 50, elevation: 40 }, method: 'api', passed: { distance: 0, waypoints: [{}] } };
  assert.deepEqual(tallyMove({ moved: 10, movement: up }), { movedFeet: 10, shifted: false });
});

test('an undo gives the distance back, never below zero, and breaks nothing more', () => {
  const back = walk(0, at(100, 0), at(0, 0), 'undo');
  assert.deepEqual(tallyMove({ moved: 25, movement: back, straight: 15 }), { movedFeet: 10, shifted: false });
  assert.deepEqual(tallyMove({ moved: 5, movement: back, straight: 15 }), { movedFeet: 0, shifted: false });
});

test('missing numbers count as nothing', () => {
  assert.deepEqual(tallyMove({ movement: {} }), { movedFeet: 0, shifted: false });
  assert.deepEqual(tallyMove({ moved: 'x', movement: null }), { movedFeet: 0, shifted: false });
});
