import { test } from "node:test";
import assert from "node:assert/strict";
import { keepOwnership } from "../module/helpers/adventure-import.mjs";

const breach = { flags: { sacadia: { adventure: "the-breach" } } };

test("importing again: players keep the heroes they were given; what everyone gets is the adventure's", () => {
  const world = { hero: { ownership: { default: 0, player1: 3, player2: 1 } }, demon: { ownership: { default: 0 } } };
  const toUpdate = { Actor: [{ _id: "hero", ownership: { default: 2 } }, { _id: "demon", ownership: { default: 0 } }, { _id: "gone", ownership: { default: 2 } }] };
  keepOwnership(breach, toUpdate, (id) => world[id]);
  assert.deepEqual(toUpdate.Actor.map((a) => a.ownership), [{ default: 2, player1: 3, player2: 1 }, { default: 0 }, { default: 2 }]);
});

test("importing again: other adventures, and a first import, are left alone", () => {
  const toUpdate = { Actor: [{ _id: "hero", ownership: { default: 2 } }] };
  keepOwnership({ flags: {} }, toUpdate, () => ({ ownership: { player1: 3 } }));
  assert.deepEqual(toUpdate.Actor[0].ownership, { default: 2 });
  assert.doesNotThrow(() => keepOwnership(breach, {}, () => undefined));
});
