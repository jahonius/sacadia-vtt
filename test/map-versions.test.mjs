import { test } from 'node:test';
import assert from 'node:assert/strict';
import { same, kept, swapPlan, levelUpdates, listVersions, findVersion, freshName, versionImages, isPlayPiece } from '../module/helpers/map-versions.mjs';

const wall = (id, more = {}) => ({ _id: id, c: [0, 0, 100, 0], move: 20, ds: 0, flags: {}, _stats: { modifiedTime: 1 }, ...more });

test('same: plain values compare by content, whatever the key order', () => {
  assert.equal(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }), true);
  assert.equal(same({ a: 1 }, { a: 1, b: undefined }), true, 'an undefined key is as good as none: storage drops it');
  assert.equal(same({ a: 1 }, { a: 1, b: null }), false);
  assert.equal(same({ a: { c: undefined } }, { a: {} }), true);
  assert.equal(same([1, 2], [2, 1]), false);
  assert.equal(same(null, {}), false);
  assert.equal(same('a', 'a'), true);
});

test('kept: a document without the bookkeeping that changes each time it is made', () => {
  assert.deepEqual(kept(wall('a')), { _id: 'a', c: [0, 0, 100, 0], move: 20, ds: 0, flags: {} });
});

test('swapPlan: what is the same in both stays; the rest is deleted and made as the version has it', () => {
  const now = [wall('a'), wall('b'), wall('c', { move: 0 })];
  const want = [wall('a', { _stats: { modifiedTime: 9 } }), wall('c'), wall('d')];
  const plan = swapPlan(now, want);
  assert.deepEqual(plan.remove.sort(), ['b', 'c']);
  assert.deepEqual(plan.create.map((d) => d._id), ['c', 'd']);
  assert.equal(plan.create[0].move, 20, 'as the version has it');
  assert.equal('_stats' in plan.create[0], false);
  assert.deepEqual(swapPlan(now, now), { remove: [], create: [] }, 'the same map: nothing to do');
});

test('swapPlan: a document that lost its undefined keys in storage is still the same one', () => {
  const now = [wall('a', { doorSound: undefined })];
  assert.deepEqual(swapPlan(now, [wall('a')]), { remove: [], create: [] });
});

test('swapPlan: a door in both versions stays as open or shut as it stands', () => {
  const now = [wall('door', { door: 1, ds: 1 })];
  const want = [wall('door', { door: 1, ds: 0 })];
  assert.deepEqual(swapPlan(now, want, { carry: ['ds'] }), { remove: [], create: [] });
  assert.equal(swapPlan(now, want).create.length, 1, 'without the carry it would be shut again');
  // A door that changed otherwise is made anew, still as open as it stood.
  const moved = swapPlan(now, [wall('door', { door: 1, ds: 0, c: [0, 0, 50, 0] })], { carry: ['ds'] });
  assert.deepEqual([moved.remove, moved.create[0].ds], [['door'], 1]);
});

test("swapPlan: what the play put on the map belongs to no version", () => {
  const marker = { _id: 'm', flags: { 'augur-nexus': { marker: {} } } };
  const day = { _id: 't', flags: { sacadia: { travelDay: 2 } } };
  assert.equal(isPlayPiece(marker) && isPlayPiece(day), true);
  assert.equal(isPlayPiece(wall('a', { flags: { sacadia: { breach: true } } })), false);
  assert.deepEqual(swapPlan([marker, day, wall('a')], []), { remove: ['a'], create: [] }, 'left on the map');
  assert.deepEqual(swapPlan([], [marker, wall('a')]).create.map((d) => d._id), ['a'], 'and never put back from a version');
});

test('levelUpdates: only what differs, only for levels the map still has', () => {
  const now = { g: { background: { src: 'whole.webp', color: '#999' }, foreground: { src: null }, textures: { fit: 'fill' } }, top: { background: { src: 'top.webp' } } };
  const want = { g: { background: { src: 'breached.webp', color: '#999' }, foreground: { src: null }, textures: { fit: 'fill' } }, top: { background: { src: 'top.webp' } }, gone: { background: { src: 'x.webp' } } };
  assert.deepEqual(levelUpdates(now, want), [{ _id: 'g', background: { src: 'breached.webp', color: '#999' } }]);
  assert.deepEqual(levelUpdates(now, now), []);
});

test('listVersions, findVersion, freshName', () => {
  const flag = { current: 'b', list: { a: { name: 'Whole', sort: 2 }, b: { name: 'Breached', sort: 1 }, c: { name: 'Ablaze', sort: 2 } } };
  assert.deepEqual(listVersions(flag).map((v) => v.name), ['Breached', 'Ablaze', 'Whole']);
  assert.equal(findVersion(flag, 'a').name, 'Whole');
  assert.equal(findVersion(flag, ' breached ').id, 'b', 'by name, whatever the case');
  assert.equal(findVersion(flag, 'nope'), null);
  assert.deepEqual(listVersions(undefined), []);
  assert.equal(freshName([]), 'Version 1');
  assert.equal(freshName(['Whole', 'version 3']), 'Version 4');
  assert.equal(freshName(['Whole'], 'Map'), 'Map 2');
});

test('versionImages: every picture a version shows, once', () => {
  const state = { levels: { g: { background: { src: 'a.webp' }, foreground: { src: 'b.webp' }, fog: { src: null } }, t: { background: { src: 'a.webp' } } },
    Tile: [{ texture: { src: 'rubble.webp' } }, { texture: { src: null } }] };
  assert.deepEqual(versionImages(state), ['a.webp', 'b.webp', 'rubble.webp']);
  assert.deepEqual(versionImages(null), []);
});
