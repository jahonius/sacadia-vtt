import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRequest, checkRoster } from "../module/helpers/ask-check.mjs";

const [sel, chu, hon, wan, imp] = ["sel", "chu", "hon", "wan", "imp"];
const heroes = [sel, chu, hon];

test("with nothing targeted or selected, the party rolls", () => {
  assert.deepEqual(checkRoster({ heroes }), { list: heroes, checked: heroes, against: "" });
});

test("the GM's targets roll, and the one enemy selected is who the check is against", () => {
  const r = checkRoster({ heroes, targets: [sel, chu], controlled: [wan], npcs: [wan] });
  assert.deepEqual(r.checked, [sel, chu]);
  assert.equal(r.against, wan);
  assert.deepEqual(r.list, heroes, "whoever it is against isn't offered the roll");
});

test("with no targets, the selected tokens roll, enemies included", () => {
  const one = checkRoster({ heroes, controlled: [wan], npcs: [wan] });
  assert.deepEqual(one, { list: [...heroes, wan], checked: [wan], against: "" });
  const two = checkRoster({ heroes, controlled: [wan, imp], npcs: [wan, imp] });
  assert.deepEqual(two.checked, [wan, imp]);
  assert.equal(two.against, "");
});

test("an enemy that is itself targeted rolls; several selected name no one to roll against", () => {
  assert.equal(checkRoster({ heroes, targets: [wan], controlled: [wan], npcs: [wan] }).against, "");
  assert.equal(checkRoster({ heroes, targets: [sel], controlled: [wan, imp], npcs: [wan, imp] }).against, "");
  // A hero selected (the GM moving them) is not who a check is against.
  assert.equal(checkRoster({ heroes, targets: [chu], controlled: [sel], npcs: [] }).against, "");
  // Targets outside the party are listed, once.
  assert.deepEqual(checkRoster({ heroes, targets: [imp, imp, sel] }).list, [...heroes, imp]);
});

const lists = { traits: ["power", "finesse"], conditions: ["pinned", "fatigue"], simple: ["prone"], damageTypes: ["fire"] };

test("a request is made safe to post", () => {
  const r = checkRequest({ what: "  The rope bridge ", trait: "finesse", dc: "14.6", who: [sel, sel, chu, ""], condition: "pinned", level: "2",
    damage: " 2d6 ", damageType: "fire", half: true, showDc: 1 }, lists);
  assert.deepEqual(r, { ok: true, what: "The rope bridge", trait: "finesse", who: [sel, chu], against: "", dc: 15, condition: "pinned", level: 2,
    damage: "2d6", damageType: "fire", half: true, showDc: true });
});

test("what the system doesn't know is dropped, and numbers stay in range", () => {
  const r = checkRequest({ trait: "luck", dc: 400, who: [sel], condition: "sleepy", level: 3, damageType: "fire", half: true }, lists);
  assert.equal(r.ok, false, "no Trait, nothing to roll");
  assert.equal(r.dc, 99);
  assert.equal(r.condition, "");
  assert.equal(r.level, 0);
  assert.equal(r.damageType, "", "no damage, no type");
  assert.equal(r.half, false);
  assert.equal(checkRequest({ trait: "power", who: [] }, lists).ok, false, "nobody to roll it");
  assert.equal(checkRequest({ trait: "power", who: [sel], dc: "x" }, lists).dc, 10);
  assert.equal(checkRequest({ trait: "power", who: [sel], dc: -3 }, lists).dc, 1);
  // Prone has no levels; a levelled condition has at least one.
  assert.equal(checkRequest({ trait: "power", who: [sel], condition: "prone", level: 4 }, lists).level, 1);
  assert.equal(checkRequest({ trait: "power", who: [sel], condition: "fatigue", level: 0 }, lists).level, 1);
  // Whoever the check is against doesn't also roll it.
  assert.equal(checkRequest({ trait: "power", who: [sel, wan], against: wan }, lists).against, "");
  assert.equal(checkRequest({ trait: "power", who: [sel], against: wan }, lists).against, wan);
});
