import { test } from "node:test";
import assert from "node:assert/strict";
import { ownSnapshot, refundUpdate, useRefund } from "../module/helpers/use-refund.mjs";

const sheet = (o = {}) => ownSnapshot({ pools: { call: { value: 6, max: 6 }, trickshot: { value: 5, max: 6 } }, lore: 2, uses: {}, armed: [], boostsUsed: [], ...o });

test("a use that spent nothing of the kind leaves nothing to give back", () => {
  assert.equal(useRefund(sheet(), sheet()), null);
  assert.equal(useRefund(null, sheet()), null);
  // Points gained during the use (a kill's refund) are not a debt.
  assert.equal(useRefund(sheet(), sheet({ pools: { call: { value: 7 }, trickshot: { value: 5 } }, lore: 3 })), null);
});

test("pool points, Lore Points, a once-per count and a consumed Boost are what a use spent", () => {
  const before = sheet({ uses: { combat: { grab: 1 } }, armed: ["head_strike", "boltshot"], boostsUsed: [] });
  const after = sheet({ pools: { call: { value: 4 }, trickshot: { value: 5 } }, lore: 1,
    uses: { combat: { grab: 2, stomp: 1 }, turn: { per_target: ["Actor.a"] } }, armed: ["boltshot"], boostsUsed: ["head_strike"] });
  assert.deepEqual(useRefund(before, after), {
    pools: { call: 2 }, lore: 1,
    uses: [{ per: "combat", id: "grab", before: 1 }, { per: "combat", id: "stomp", before: null }, { per: "turn", id: "per_target", before: null }],
    boosts: ["head_strike"], boostsUsed: ["head_strike"],
  });
});

test("a snapshot is a copy: later changes to the sheet don't reach it", () => {
  const uses = { combat: { grab: ["Actor.a"] } };
  const snap = ownSnapshot({ uses });
  uses.combat.grab.push("Actor.b");
  assert.deepEqual(snap.uses, { combat: { grab: ["Actor.a"] } });
});

test("Undo puts it back: points to their maximum at most, counts as they stood, the Boost armed again", () => {
  const refund = { pools: { call: 2, trickshot: 1, gone: 3 }, lore: 1,
    uses: [{ per: "combat", id: "grab", before: 1 }, { per: "combat", id: "stomp", before: null }], boosts: ["head_strike"], boostsUsed: ["head_strike"] };
  const now = { pools: { call: { value: 4, max: 6 }, trickshot: { value: 6, max: 6 } }, lore: { value: 2, max: 2 }, armed: ["boltshot"], boostsUsed: ["head_strike", "other"] };
  assert.deepEqual(refundUpdate(refund, now), {
    set: { "system.classPools.call.value": 6, "system.classPools.trickshot.value": 6, "system.lorePoints.value": 2,
      "flags.sacadia.uses.combat.grab": 1, "system.armedBoosts": ["boltshot", "head_strike"], "system.boostsUsed": ["other"] },
    unset: ["flags.sacadia.uses.combat.stomp"],
  });
});

test("nothing recorded, nothing written; a Boost armed again by hand isn't armed twice", () => {
  assert.deepEqual(refundUpdate(null, {}), { set: {}, unset: [] });
  assert.deepEqual(refundUpdate({}, {}), { set: {}, unset: [] });
  assert.deepEqual(refundUpdate({ boosts: ["head_strike"] }, { armed: ["head_strike"] }), { set: {}, unset: [] });
  // An NPC has no pools or Lore Points: the refund has nowhere to go, and says nothing.
  assert.deepEqual(refundUpdate({ pools: { call: 1 }, lore: 1 }, {}), { set: {}, unset: [] });
});

test("a turn-log row is copied with what its use spent, and a row from before this had none", async () => {
  const { logEntry } = await import("../module/helpers/use-refund.mjs");
  const row = { label: "Call of Fury", key: "call_of_fury", choice: "", ap: 1, spent: 1, exhausted: ["mind"], refund: { pools: { call: 1 } }, auto: false };
  const copy = logEntry(row);
  assert.deepEqual(copy, row);
  copy.refund.pools.call = 9; copy.exhausted.push("body");
  assert.deepEqual([row.refund.pools.call, row.exhausted], [1, ["mind"]], "a copy, not the row itself");
  assert.deepEqual(logEntry({ label: "Move", key: "basic:move", choice: "", ap: 1, spent: 1 }).refund, {});
  assert.equal(logEntry({ label: "Move", key: "basic:move", ap: 1, spent: 1, auto: true }).auto, true, "a row the system wrote stays marked");
});
