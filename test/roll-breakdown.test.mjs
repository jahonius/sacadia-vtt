import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeReceipts } from '../module/helpers/roll-breakdown.mjs';

const step = (src, value = 1, label = 'Bigger Stones') => ({ label, target: 'damage', mode: 'step', value, src });

test('the same modifier on several activities of one use shows once', () => {
  assert.deepEqual(mergeReceipts([step('a:0'), step('a:0'), step('a:0')]), [step('a:0')]);
});

test('two copies of an ability with the same label add up into one line', () => {
  const out = mergeReceipts([step('a:0'), step('b:0'), step('a:0'), step('b:0')]);
  assert.equal(out.length, 1);
  assert.equal(out[0].value, 2, 'Bigger Stones taken twice for the same weapon: two steps');
});

test('different labels, targets or modes stay apart', () => {
  const out = mergeReceipts([step('a:0'), step('c:0', 1, 'Swordwork'), { label: 'Bigger Stones', target: 'toHit', mode: 'add', value: 1, src: 'd:0' }]);
  assert.equal(out.length, 3);
});

test('receipts with no source keep the old key: same label, target and value collapse, different values do not', () => {
  const cover = (value) => ({ label: 'Cover', target: 'advantage.toHit', mode: 'add', value });
  assert.equal(mergeReceipts([cover(-1), cover(-1)]).length, 1);
  assert.equal(mergeReceipts([cover(-1), cover(-2)]).length, 2);
});

test('one source with two values across activities is listed for each, not summed', () => {
  const out = mergeReceipts([step('a:0', 1), step('a:0', 2)]);
  assert.deepEqual(out.map((n) => n.value), [1, 2]);
});

test('dice receipts never sum', () => {
  const dice = (src) => ({ label: 'Hot Coal', target: 'damageDice', mode: 'dice', value: '1d6', src });
  assert.equal(mergeReceipts([dice('a:0'), dice('b:0')]).length, 2);
});

test('the input is left as it was', () => {
  const notes = [step('a:0'), step('b:0')];
  mergeReceipts(notes);
  assert.deepEqual(notes.map((n) => n.value), [1, 1]);
});
