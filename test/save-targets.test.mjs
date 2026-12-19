import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseSaver, dcSecret, forCreatures, labelWithoutDc, parseTargets, targetsValue } from "../module/helpers/save-targets.mjs";

const [sel, chu, hon, wan, ballista] = ["sel", "chu", "hon", "wan", "ballista"];

test("a card that names its targets: a player rolls only for a target they own", () => {
  const card = { targets: [sel, chu], caster: wan };
  // Selthimor's player, whatever they have selected.
  assert.deepEqual(chooseSaver({ ...card, owned: [sel], selected: [], character: sel }), { roll: sel });
  assert.deepEqual(chooseSaver({ ...card, owned: [sel], selected: [ballista], character: sel }), { roll: sel });
  // Honnasusara wasn't targeted: her player can't roll it, selected or not.
  assert.deepEqual(chooseSaver({ ...card, owned: [], selected: [hon], character: hon }), { refuse: "notYours" });
});

test("a named card rolls once for each target", () => {
  const card = { targets: [sel, chu], caster: wan };
  assert.deepEqual(chooseSaver({ ...card, owned: [sel], character: sel, rolled: [sel] }), { refuse: "done", who: [sel] });
  // The GM picks up whoever is left without selecting them, and is asked before a second roll.
  assert.deepEqual(chooseSaver({ ...card, owned: [sel, chu], isGM: true, selected: [wan], rolled: [sel] }), { roll: chu });
  assert.deepEqual(chooseSaver({ ...card, owned: [sel, chu], isGM: true, rolled: [sel, chu] }), { ask: [sel, chu], again: true });
  assert.deepEqual(chooseSaver({ ...card, owned: [sel, chu], isGM: true, selected: [sel], rolled: [sel] }), { ask: [sel], again: true });
});

test("a named card for the GM: a selected target rolls; with none selected and several left, the GM chooses", () => {
  const card = { targets: [sel, chu], owned: [sel, chu], caster: wan, isGM: true };
  assert.deepEqual(chooseSaver({ ...card, selected: [chu] }), { roll: chu });
  // The caster is still selected from using the ability: it is never the one that rolls.
  assert.deepEqual(chooseSaver({ ...card, selected: [wan] }), { ask: [sel, chu], strays: [] });
  // A selected creature the card missed is offered alongside its targets.
  assert.deepEqual(chooseSaver({ ...card, selected: [hon] }), { ask: [sel, chu], strays: [hon] });
  assert.deepEqual(chooseSaver({ ...card, targets: [sel], owned: [sel], selected: [] }), { roll: sel });
});

test("an open card (nothing was targeted): the selected token, or a player's own character", () => {
  assert.deepEqual(chooseSaver({ selected: [sel], character: sel, caster: wan }), { roll: sel });
  assert.deepEqual(chooseSaver({ selected: [], character: hon, caster: wan }), { roll: hon });
  assert.deepEqual(chooseSaver({ selected: [], character: "", caster: wan }), { refuse: "nobody" });
  assert.deepEqual(chooseSaver({ selected: [], isGM: true, caster: wan }), { refuse: "nobody" });
  // A player with the ballista selected is asked which of the two rolls, not rolled as the ballista.
  assert.deepEqual(chooseSaver({ selected: [ballista], character: sel, caster: wan }), { ask: [ballista, sel] });
  assert.deepEqual(chooseSaver({ selected: [ballista], character: sel, caster: wan, rolled: [sel] }), { ask: [ballista] });
  // The GM with the caster and a hero selected rolls for the hero; with only the caster, is asked first.
  assert.deepEqual(chooseSaver({ selected: [wan, sel], isGM: true, caster: wan }), { roll: sel });
  assert.deepEqual(chooseSaver({ selected: [wan], isGM: true, caster: wan }), { ask: [wan], own: true });
  assert.deepEqual(chooseSaver({ selected: [sel], character: sel, caster: wan, rolled: [sel] }), { refuse: "done", who: [sel] });
});

test("data-targets round-trips, without blanks or repeats", () => {
  assert.equal(targetsValue(["Scene.a.Token.b", "", "Scene.a.Token.c", "Scene.a.Token.b"]), "Scene.a.Token.b,Scene.a.Token.c");
  assert.deepEqual(parseTargets("Scene.a.Token.b,Scene.a.Token.c"), ["Scene.a.Token.b", "Scene.a.Token.c"]);
  assert.deepEqual(parseTargets(""), []);
  assert.deepEqual(parseTargets(undefined), []);
  assert.equal(forCreatures({ uuid: "Scene.a.Token.b" }, "Actor.c", null), ' data-targets="Scene.a.Token.b,Actor.c"');
  assert.equal(forCreatures(null), "");   // nobody named: the card stays open
});

test("an enemy's Check DC is kept from the players; a hero's, or a rule's own number, is shown", () => {
  const enemy = { type: 'npc', playerOwned: false };
  const engine = { type: 'npc', playerOwned: true };
  const hero = { type: 'character', playerOwned: true };
  assert.equal(dcSecret({ caster: enemy, casterNamed: true }), true);
  assert.equal(dcSecret({ caster: engine, casterNamed: true }), false, "a creature the players own (their siege engine)");
  assert.equal(dcSecret({ caster: hero, casterNamed: true }), false);
  assert.equal(dcSecret({ caster: { type: 'character', playerOwned: false }, casterNamed: true }), false, 'a hero nobody is playing');
  assert.equal(dcSecret({}), false, 'no caster: Madness, a fall');
  // The card's own word wins either way (a trap's number, the GM's Ask for a Check).
  assert.equal(dcSecret({ flag: '1', caster: hero, casterNamed: true }), true);
  assert.equal(dcSecret({ flag: '0', caster: enemy, casterNamed: true }), false);
  assert.equal(dcSecret({ flag: '1' }), true);
  // A caster that has since been deleted: what the card recorded of it.
  assert.equal(dcSecret({ casterNamed: true, casterPc: '0' }), true);
  assert.equal(dcSecret({ casterNamed: true, casterPc: '1' }), false);
  assert.equal(dcSecret({ casterNamed: true }), false);
});

test('a Roll Save label loses its DC and keeps the rest', () => {
  assert.equal(labelWithoutDc('Roll Save (Check DC 15 · Finesse)', 'Check DC'), 'Roll Save (Finesse)');
  assert.equal(labelWithoutDc('Roll Save (Check DC 15 · Finesse · 1X advantage)', 'Check DC'), 'Roll Save (Finesse · 1X advantage)');
  assert.equal(labelWithoutDc('Roll Save (Check DC 15)', 'Check DC'), 'Roll Save');
  assert.equal(labelWithoutDc('\n  Save to negate (Check DC 9 · Power)\n', 'Check DC'), '\n  Save to negate (Power)\n');
  assert.equal(labelWithoutDc('Roll Save (Finesse)', 'Check DC'), 'Roll Save (Finesse)', 'nothing to hide');
  assert.equal(labelWithoutDc('Roll Save (DC (hard) 15)', 'DC (hard)'), 'Roll Save', 'a translated label is read literally');
});
