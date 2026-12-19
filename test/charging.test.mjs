import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARGING_MAX, chargesByType, chargingSteps } from '../module/helpers/charging.mjs';

test('charging: one dice type for each level of advantage on the roll', () => {
  assert.equal(chargingSteps({ advantage: 0 }), 0);
  assert.equal(chargingSteps({ advantage: 1 }), 1);
  assert.equal(chargingSteps({ advantage: 5 }), 5);
});

test('charging: to a maximum of 6X advantage', () => {
  assert.equal(CHARGING_MAX, 6);
  assert.equal(chargingSteps({ advantage: 6 }), 6);
  assert.equal(chargingSteps({ advantage: 9 }), 6);
});

test('charging: disadvantage cancels first, and a roll at disadvantage charges nothing', () => {
  // The caller nets them: 3 advantage against 1 disadvantage is 2 on the roll.
  assert.equal(chargingSteps({ advantage: 3 - 1 }), 2);
  assert.equal(chargingSteps({ advantage: 1 - 3 }), 0);
});

test("charging: Whitewarden's Blessing adds dice to the roll and nothing to the damage", () => {
  assert.equal(chargingSteps({ advantage: 4, uncharged: 2 }), 2, '2 of her own, 2 from the Blessing');
  assert.equal(chargingSteps({ advantage: 2, uncharged: 2 }), 0, 'only the Blessing');
  // 2 from the Blessing against 1 disadvantage: without the Blessing the roll was at disadvantage, so still nothing.
  assert.equal(chargingSteps({ advantage: 1, uncharged: 2 }), 0);
  // 8 on the roll, 2 of them the Blessing's: her own 6 charge in full.
  assert.equal(chargingSteps({ advantage: 8, uncharged: 2 }), 6);
  assert.equal(chargingSteps({ advantage: 3, uncharged: -4 }), 3, 'a negative count is ignored');
});

test('charging: bad numbers charge nothing', () => {
  assert.equal(chargingSteps(), 0);
  assert.equal(chargingSteps({ advantage: NaN }), 0);
  assert.equal(chargingSteps({ advantage: 2.4 }), 2);
});

test('charging: crossbows alone', () => {
  assert.equal(chargesByType('crossbow'), true);
  assert.equal(chargesByType('bow'), false);
  assert.equal(chargesByType(''), false);
  assert.equal(chargesByType(undefined), false);
  assert.equal(chargesByType('sling', ['crossbow', 'sling']), true, "a table's own list");
});
