import { test } from "node:test";
import assert from "node:assert/strict";
import { scanPrep, prepReportText, DISPOSITIONS } from "../module/helpers/prep-check.mjs";

const { HOSTILE, NEUTRAL, FRIENDLY } = DISPOSITIONS;
const npc = (name, disposition, abilities = []) => ({ name, disposition, actor: { type: "npc", name, abilities } });
const hero = (name, disposition) => ({ name, disposition, actor: { type: "character", name, abilities: [] } });
const attack = (toHit) => ({ type: "attack", attack: { toHit } });
/** The finding with this id, or undefined. */
const find = (result, id) => result.findings.find((f) => f.id === id);

test("a tidy scene: heroes Friendly, a Hostile enemy whose attacks all have a to-hit — nothing flagged", () => {
  const r = scanPrep({
    tokens: [hero("Ryn", FRIENDLY), npc("Wanabbul", HOSTILE, [{ name: "Bite", activities: [attack(9)] }])],
    players: [{ name: "Alice", hasCharacter: true }],
  });
  assert.equal(r.ok, true);
  assert.equal(r.counts.warn, 0);
  assert.equal(r.findings.length, 0);
});

test("a player with no character, and a token standing in for nothing, are both warnings", () => {
  const r = scanPrep({
    tokens: [{ name: "Ghost", disposition: HOSTILE, actor: null }],
    players: [{ name: "Alice", hasCharacter: false }, { name: "Bob", hasCharacter: true }],
  });
  assert.deepEqual(find(r, "no-hero").items, ["Alice"]);
  assert.deepEqual(find(r, "no-actor").items, ["Ghost"]);
  assert.equal(r.ok, false);
});

test("sides: a hero not Friendly, and an enemy left Neutral, are both wrong", () => {
  const r = scanPrep({ tokens: [hero("Ryn", NEUTRAL), npc("Imp", NEUTRAL)] });
  assert.deepEqual(find(r, "hero-side").items, ["Ryn (Neutral)"]);
  assert.deepEqual(find(r, "enemy-no-side").items, ["Imp"]);
  // A Friendly creature is a heads-up, not a fault.
  const r2 = scanPrep({ tokens: [npc("Sidekick", FRIENDLY)] });
  assert.equal(find(r2, "enemy-no-side"), undefined);
  assert.equal(find(r2, "on-players-side").severity, "note");
  assert.equal(r2.ok, true);
});

test("an attack with no to-hit is flagged; one with a to-hit is not", () => {
  const r = scanPrep({ tokens: [npc("Brute", HOSTILE, [
    { name: "Swing", activities: [attack(null)] },
    { name: "Jab", activities: [attack(7)] },
    { name: "Gaze", activities: [{ type: "save", save: {} }] },
  ])] });
  assert.deepEqual(find(r, "no-to-hit").items, ["Brute — Swing"]);
});

test("mooks share a stat block: a repeated creature's abilities are listed once", () => {
  const goblin = () => npc("Goblin", HOSTILE, [{ name: "Stab", activities: [attack(null)] }]);
  const r = scanPrep({ tokens: [{ ...goblin(), actorId: "g" }, { ...goblin(), actorId: "g" }] });
  assert.deepEqual(find(r, "no-to-hit").items, ["Goblin — Stab"]);
});

test("traps: a check with no DC (and no caster) is flagged; a DC, or a caster to lend one, clears it", () => {
  const regions = [
    { name: "Pit A", traps: [{ label: "Pit A", effect: { check: { trait: "finesse" } }, hasCaster: false }] },
    { name: "Pit B", traps: [{ label: "Pit B", effect: { check: { trait: "finesse" }, dc: 16 } }] },
    { name: "Aura", traps: [{ label: "Aura", effect: { check: { trait: "finesse" } }, hasCaster: true }] },
  ];
  assert.deepEqual(find(scanPrep({ regions }), "trap-no-dc").items, ["Pit A — Pit A"]);
});

test("an empty trap is a note; one with damage or a status is not", () => {
  const regions = [
    { name: "Nothing", traps: [{ label: "Nothing", effect: {} }] },
    { name: "Spikes", traps: [{ label: "Spikes", effect: { damage: "2d6" } }] },
    { name: "Fog", traps: [{ label: "Fog", effect: { insideStatus: "obscured" } }] },
  ];
  assert.deepEqual(find(scanPrep({ regions }), "trap-empty").items, ["Nothing — Nothing"]);
});

test("text-only abilities are the GM's to run, tagged when not a plain action", () => {
  const r = scanPrep({ tokens: [npc("Wanabbul", HOSTILE, [
    { name: "Bite", activities: [attack(9)] },
    { name: "Wallbreaker", tag: "action", activities: [] },
    { name: "Sprouting Arms", tag: "passive", activities: [] },
  ])] });
  assert.deepEqual(find(r, "text-only").items, ["Wanabbul — Wallbreaker", "Wanabbul — Sprouting Arms (passive)"]);
  assert.equal(find(r, "text-only").severity, "note");
  assert.equal(r.ok, true, "text-only abilities don't make a scene 'not ready'");
});

test("the report reads as a list, warnings marked", () => {
  const r = scanPrep({ tokens: [npc("Imp", NEUTRAL)], players: [{ name: "Alice", hasCharacter: false }] });
  const text = prepReportText({ name: "Fight" }, r);
  assert.match(text, /^Prep Check — Fight/);
  assert.match(text, /\[!\] Players with no character\n {2}- Alice/);
  assert.match(text, /\[!\] Enemies with no side set\n {2}- Imp/);
});

test("a ready scene's report says so", () => {
  assert.match(prepReportText({ name: "Empty" }, scanPrep({})), /Nothing flagged\. Ready to run\./);
});

test("what The Breach has on purpose isn't flagged: an engine the players own, an attack that always hits, the party marker", () => {
  const barrel = npc("Oil Barrel", NEUTRAL, [{ name: "Ignite", activities: [{ ...attack(null), autoHit: true }] }]);
  barrel.actor.playerOwned = true;
  const r = scanPrep({ tokens: [barrel, { name: "The Party", disposition: FRIENDLY, actor: null, marker: true }, { name: "Ghost", disposition: HOSTILE, actor: null }] });
  assert.equal(find(r, "enemy-no-side"), undefined);
  assert.equal(find(r, "no-to-hit"), undefined);
  assert.deepEqual(find(r, "no-actor").items, ["Ghost"], "another token with no actor still is");
});
