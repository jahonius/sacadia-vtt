import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, fateDice, leadBonus, paceAdvantage, resolveRoles, rollAdvantage, rolls } from '../module/helpers/travel-roles.mjs';

const party = (roles) => Object.entries(roles).map(([id, role]) => ({ id, name: id.toUpperCase(), proficiency: 3,
  ...(typeof role === 'string' ? { role } : role) }));
const row = (out, id) => out.rows.find((r) => r.id === id);

test('the pace changes each kind of check as the Travel Roll Modifiers table says (p.291)', () => {
  assert.deepEqual(['slow', 'normal', 'fast'].map((p) => paceAdvantage('navigate', p)), [1, 0, -1]);
  assert.deepEqual(['slow', 'normal', 'fast'].map((p) => paceAdvantage('scout', p)), [1, 0, -1]);
  assert.deepEqual(['slow', 'normal', 'fast'].map((p) => paceAdvantage('forage', p)), [0, -1, -2], 'preserving supply');
  assert.deepEqual(['slow', 'normal', 'fast'].map((p) => paceAdvantage('lead', p)), [0, 0, 0], 'roll assisting');
  assert.deepEqual(['slow', 'normal', 'fast'].map((p) => paceAdvantage('observe', p)), [0, 0, 0], 'not in the table');
  assert.equal(paceAdvantage('', 'fast'), 0);
});

test('Help and Prep the Fire make no check; every other role does', () => {
  assert.deepEqual(Object.keys(ROLES).filter((r) => !rolls(r)), ['help', 'fire']);
  assert.equal(rolls(''), false);
});

test("a check's advantage: the pace, and each ally who Helps", () => {
  const p = party({ a: 'navigate', b: { role: 'help', helps: 'a' }, c: { role: 'help', helps: 'a' }, d: { role: 'help', helps: 'x' } });
  assert.deepEqual(rollAdvantage(p[0], p, 'fast'), [{ key: 'pace', n: -1 }, { key: 'help', n: 1, name: 'B' }, { key: 'help', n: 1, name: 'C' }]);
  assert.deepEqual(rollAdvantage(p[0], party({ a: 'navigate' }), 'normal'), []);
});

test("each logged check is compared to the day's Check DC", () => {
  const out = resolveRoles({ party: party({ a: 'navigate', b: 'observe', c: '' }), rolls: { a: { total: 17, d20: 9 }, b: { total: 11, d20: 4 } }, dc: 16 });
  assert.deepEqual(out.rows.map((r) => [r.id, r.total, r.success]), [['a', 17, true], ['b', 11, false]], 'nobody without a role');
  assert.equal(out.navigated, true);
  assert.equal(resolveRoles({ party: party({ a: 'observe' }), dc: 16 }).navigated, null, 'nobody navigates');
});

test('a check not logged yet waits, and decides nothing', () => {
  const out = resolveRoles({ party: party({ a: 'navigate', b: 'forage' }), rolls: { b: { total: 20, d20: 12 } }, dc: 16 });
  assert.deepEqual([row(out, 'a').waiting, row(out, 'a').success, row(out, 'a').total], [true, null, null]);
  assert.equal(out.navigated, null, 'no navigator has rolled');
});

test('with several navigators the best check counts (p.288)', () => {
  const out = resolveRoles({ party: party({ a: 'navigate', b: 'navigate' }), rolls: { a: { total: 9, d20: 3 }, b: { total: 18, d20: 12 } }, dc: 16 });
  assert.equal(out.navigated, true);
});

test('Observe and Scout each add a hex to the sightlines, whatever they roll', () => {
  assert.equal(resolveRoles({ party: party({ a: 'observe', b: 'scout' }), rolls: { a: { total: 2, d20: 1 } }, dc: 16 }).sightlines, 2);
  assert.equal(resolveRoles({ party: party({ a: 'observe', b: 'observe' }), dc: 16 }).sightlines, 1, 'two observers are one more hex');
  assert.equal(resolveRoles({ party: party({ a: 'navigate' }), dc: 16 }).sightlines, 0);
});

test('a Leader who meets the DC adds half their Proficiency, rounded up, to every ally (p.290)', () => {
  assert.equal(leadBonus(3), 2);
  assert.equal(leadBonus(4), 2);
  const rolled = { a: { total: 16, d20: 10 }, b: { total: 14, d20: 8 }, c: { total: 13, d20: 8 } };
  const out = resolveRoles({ party: party({ a: 'lead', b: 'navigate', c: 'forage' }), rolls: rolled, dc: 16 });
  assert.deepEqual([row(out, 'b').total, row(out, 'b').success], [16, true], '14 + 2');
  assert.deepEqual([row(out, 'c').total, row(out, 'c').success], [15, false]);
  assert.deepEqual(row(out, 'a').bonuses, [], 'not to themself');
  const failed = resolveRoles({ party: party({ a: 'lead', b: 'navigate' }), rolls: { a: { total: 15, d20: 9 }, b: { total: 14, d20: 8 } }, dc: 16 });
  assert.deepEqual([row(failed, 'b').total, row(failed, 'b').bonuses], [14, []], 'a leader under the DC adds nothing');
});

test('Divine Fates: a D20 for every 10 rolled, and one replaces the D20 of an ally\'s check (p.289)', () => {
  assert.deepEqual([9, 10, 24, 30].map(fateDice), [0, 1, 2, 3]);
  const p = party({ a: 'divine', b: 'navigate' });
  const rolled = { a: { total: 24, d20: 15, fates: [14, 7] }, b: { total: 9, d20: 2 } };
  const out = resolveRoles({ party: p, rolls: rolled, dc: 16, notes: { fate: { ally: 'b', die: 0 } } });
  assert.deepEqual([row(out, 'b').total, row(out, 'b').success], [21, true], '9 − 2 + 14');
  assert.deepEqual(row(out, 'b').bonuses, [{ key: 'fate', value: 12, name: 'A' }]);
  assert.deepEqual([row(out, 'a').success, row(out, 'a').fates], [null, [14, 7]], "the diviner's own check passes nothing");
  assert.equal(row(resolveRoles({ party: p, rolls: rolled, dc: 16, notes: { fate: { ally: 'b', die: 5 } } }), 'b').total, 9, 'a die they never rolled');
  assert.equal(row(resolveRoles({ party: p, rolls: rolled, dc: 16 }), 'b').total, 9, 'not chosen yet');
});

test('Role Notes: doubling the supply is +1 to every check (p.292)', () => {
  const out = resolveRoles({ party: party({ a: 'navigate', b: 'forage' }), rolls: { a: { total: 15, d20: 9 }, b: { total: 10, d20: 4 } }, dc: 16, notes: { supply: true } });
  assert.deepEqual([row(out, 'a').total, row(out, 'a').success, row(out, 'b').total, out.doubled], [16, true, 11, true]);
});

test('Role Notes: a Helping Hand fails its own role and adds its Proficiency to an ally\'s check (p.292)', () => {
  const p = party({ a: 'navigate', b: 'observe', c: { role: 'scout', proficiency: 4 } });
  const out = resolveRoles({ party: p, rolls: { a: { total: 12, d20: 6 }, b: { total: 19, d20: 15 }, c: { total: 18, d20: 14 } }, dc: 16, notes: { hands: { b: 'a', c: 'a' } } });
  assert.deepEqual([row(out, 'a').total, row(out, 'a').success], [19, true], '12 + 3 + 4: several may help the same ally');
  assert.deepEqual([row(out, 'b').success, row(out, 'b').failed, row(out, 'b').total], [false, 'hand', null]);
  assert.equal(out.sightlines, 0, 'neither is observing or scouting any more');
  const self = resolveRoles({ party: p, rolls: { a: { total: 12, d20: 6 } }, dc: 16, notes: { hands: { a: 'a', b: 'nobody' } } });
  assert.deepEqual([row(self, 'a').failed, row(self, 'b').failed], [null, null], 'helping yourself, or no one, is nothing');
});

test('a Fire Point adds the fire keeper\'s Proficiency to an ally\'s check, as many as the keeper has (p.290)', () => {
  const p = party({ a: 'navigate', b: { role: 'fire', proficiency: 4 } });
  const one = resolveRoles({ party: p, rolls: { a: { total: 12, d20: 6 } }, dc: 16, notes: { fire: { a: 1 } }, firePoints: { b: 2 } });
  assert.deepEqual([row(one, 'a').total, row(one, 'a').success, one.fireSpent], [16, true, { b: 1 }]);
  const many = resolveRoles({ party: p, rolls: { a: { total: 12, d20: 6 } }, dc: 16, notes: { fire: { a: 5 } }, firePoints: { b: 2 } });
  assert.deepEqual([row(many, 'a').total, many.fireSpent], [20, { b: 2 }], 'no more than there are');
  const none = resolveRoles({ party: p, rolls: { a: { total: 12, d20: 6 } }, dc: 16, notes: { fire: { a: 1 } } });
  assert.deepEqual([row(none, 'a').total, none.fireSpent], [12, {}]);
  assert.equal(row(one, 'b').success, null, 'the keeper rolls nothing');
});

test('Forage that succeeds two days running saves a food on the second (p.290)', () => {
  const day = (total, forageStreak) => resolveRoles({ party: party({ a: 'forage' }), rolls: { a: { total, d20: 10 } }, dc: 16, forageStreak });
  assert.deepEqual([day(16, 0).foodSaved, day(16, 0).forageStreak], [0, 1], 'the first day');
  assert.deepEqual([day(16, 1).foodSaved, day(16, 1).forageStreak], [1, 2], 'the second running');
  assert.deepEqual([day(16, 2).foodSaved, day(16, 2).forageStreak], [0, 3], 'the third starts the next pair');
  assert.equal(day(16, 3).foodSaved, 1);
  assert.deepEqual([day(15, 1).foodSaved, day(15, 1).forageStreak], [0, 0], 'a failed day breaks the run');
  assert.equal(resolveRoles({ party: party({ a: 'navigate' }), dc: 16, forageStreak: 1 }).forageStreak, 0, 'nobody foraging');
});
