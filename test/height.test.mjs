import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasHeight, riseOver, reachFeet, elevationAfter } from '../module/helpers/height.mjs';

test('standing 5ft or more above the target is Height, whatever the condition says', () => {
  assert.equal(hasHeight({ elevation: 5, targetElevation: 0 }), true);
  assert.equal(hasHeight({ elevation: 40, targetElevation: 0 }), true);
  assert.equal(hasHeight({ elevation: 4, targetElevation: 0 }), false);
  assert.equal(hasHeight({ elevation: 0, targetElevation: 0 }), false);
  assert.equal(hasHeight({ elevation: 10, targetElevation: 0, feet: 10 }), true);
  assert.equal(hasHeight({ elevation: 5, targetElevation: 0, feet: 10 }), false);
});

test('the Height condition counts on a map that uses no elevation', () => {
  assert.equal(hasHeight({ status: true }), true, 'nothing targeted');
  assert.equal(hasHeight({ status: true, elevation: 0, targetElevation: 0 }), true);
  assert.equal(hasHeight({ status: false, elevation: 0, targetElevation: 0 }), false);
});

test('the condition gives nothing over a target that has it too', () => {
  assert.equal(hasHeight({ status: true, targetStatus: true }), false);
  assert.equal(hasHeight({ status: true, targetStatus: true, elevation: 0, targetElevation: 0 }), false);
});

test('where either token has an elevation, elevation decides alone', () => {
  assert.equal(hasHeight({ status: true, elevation: 40, targetElevation: 40 }), false, 'a demon up on the wall beside a defender');
  assert.equal(hasHeight({ status: true, targetStatus: true, elevation: 40, targetElevation: 40 }), false, 'both on the wall');
  assert.equal(hasHeight({ status: true, elevation: 0, targetElevation: 30 }), false, 'a flier above a zone');
  assert.equal(hasHeight({ status: true, elevation: 40, targetElevation: 38 }), false, 'not 5ft above');
  assert.equal(hasHeight({ status: true, targetStatus: true, elevation: 40, targetElevation: 0 }), true, 'the wall over the ground');
  assert.equal(hasHeight({ elevation: 0, targetElevation: -10 }), true, 'over a pit');
});

test('Low Ground takes Height away either way', () => {
  assert.equal(hasHeight({ status: true, lowGround: true }), false);
  assert.equal(hasHeight({ elevation: 40, targetElevation: 0, lowGround: true }), false);
});

test('riseOver: unknown when either token is missing', () => {
  assert.equal(riseOver(40, 0), 40);
  assert.equal(riseOver(0, 40), -40);
  assert.equal(riseOver(null, 0), null);
  assert.equal(riseOver(10, undefined), null);
});

test('a Climb reaches 5 x Power (at least 5ft), a Drop 5 x Finesse', () => {
  assert.equal(reachFeet('climb', 3), 15);
  assert.equal(reachFeet('climb', 0), 5);
  assert.equal(reachFeet('climb', -1), 5);
  assert.equal(reachFeet('drop', 2), 10);
  assert.equal(reachFeet('drop', 0), 0);
});

test('elevationAfter: a Climb goes up (or down a wall), a Drop down, and a Drop past its reach is a fall', () => {
  assert.deepEqual(elevationAfter({ action: 'climb', feet: 10, elevation: 0, reach: 15 }), { elevation: 10, over: 0, fell: false });
  assert.deepEqual(elevationAfter({ action: 'climb', feet: 10, elevation: 40, down: true, reach: 15 }), { elevation: 30, over: 0, fell: false });
  assert.deepEqual(elevationAfter({ action: 'climb', feet: 20, elevation: 0, reach: 15 }), { elevation: 20, over: 5, fell: false });
  assert.deepEqual(elevationAfter({ action: 'drop', feet: 10, elevation: 40, reach: 10 }), { elevation: 30, over: 0, fell: false });
  assert.deepEqual(elevationAfter({ action: 'drop', feet: 40, elevation: 40, reach: 10 }), { elevation: 0, over: 30, fell: true });
});
