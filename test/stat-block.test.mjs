import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAbility, parseStatBlock } from "../module/helpers/stat-block.mjs";
import { overStored } from "../module/helpers/form-merge.mjs";
import { zoneEffect, zoneForm } from "../module/helpers/zone-form.mjs";
import { affected } from "../module/helpers/zones.mjs";
import { statBlockCheckItems, foldCheckModifiers } from "../module/helpers/check-pool.mjs";

const one = (text, tags = "1AP") => parseAbility("X", tags, text);

test("an attack: the printed to-hit, the defense, the damage and its type", () => {
  for (const text of ["+12 melee attack vs PD, 2d10+5 piercing. 5ft.", "+12 to-hit against PD. Deal 2D10+5 Piercing on a hit. 5ft range."]) {
    const a = one(text, "1AP, mind");
    const [act] = a.activities;
    assert.deepEqual(act.attack, { category: "melee", trait: "power", defense: "pd", toHit: 12 }, text);
    assert.equal(act.damage[0].formula, "2d10+5");
    assert.equal(act.damage[0].type, "piercing");
    assert.deepEqual(a.limbs, ["mind"]);
    assert.deepEqual(a.range, { value: 5, type: "melee" });
  }
});

test("an attack without a to-hit uses the creature's Trait; magic against MD; none deals no damage", () => {
  assert.equal(one("ranged attack vs TD, 1d8").activities[0].attack.toHit, null);
  assert.equal(one("ranged attack vs TD, 1d8").activities[0].attack.trait, "finesse");
  const m = one("+9 magic attack against MD, 2D10 Mental. 30ft range.").activities[0];
  assert.deepEqual([m.attack.category, m.attack.defense, m.attack.toHit, m.damage[0].type], ["magic", "md", 9, "mental"]);
  const n = one("+5 to-hit against PD. If you hit, the target gains 1 level of Pin, in addition to Pin they already have.").activities[0];
  assert.equal(n.noDamage, true);
  assert.deepEqual(n.inflict, [{ condition: "pinned", amount: "1", saveNegate: "", stacks: true }]);
});

test("a hit that gives a condition a check resists", () => {
  const a = one("+10 to-hit against PD. Deal 2D8 Piercing on a hit. The target makes a Power Check against 3 levels of Hemorrhage. Can only use when below half health.").activities;
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].inflict, [{ condition: "hemorrhage", amount: "3", saveNegate: "power", stacks: false }]);
});

test("a check or a condition: short form and printed sentences", () => {
  for (const text of ["Finesse check or Pin 3. 20ft.", "Attempt to give that target within 20ft 3 levels of Pin (Finesse Check negates). If they fall, they take 6D6 damage."]) {
    const [act] = one(text).activities;
    assert.equal(act.type, "save", text);
    assert.equal(act.save.trait, "finesse");
    assert.deepEqual(act.damage, [], "a later sentence's damage isn't the check's");
    assert.deepEqual(act.inflict, [{ condition: "pinned", amount: "3", stacks: false }]);
  }
  const prone = one("All creatures within 30ft of you make a Power Check or are knocked Prone.");
  assert.deepEqual(prone.activities[0].inflict, [{ condition: "prone", amount: "1", stacks: false }]);
  assert.deepEqual(prone.range, { value: 30, type: "area" });
  assert.equal(one("They make Fate Checks against 1D6 Fumble").activities[0].inflict[0].amount, "1D6");
});

test("a check or damage, halved on a success; and one of two conditions, picked when it's used", () => {
  const slam = one("Finesse check or take 3d10 bludgeoning, half on a success.").activities[0];
  assert.deepEqual([slam.save.onSuccess, slam.damage[0].formula, slam.damage[0].type], ["half", "3d10", "bludgeoning"]);
  assert.equal(one("Finesse check or take 3d10 bludgeoning.").activities[0].save.onSuccess, "none");
  const p = one("Choose one target within 10ft to make a Courage Check against 4 levels of either Delirium or Nausea.");
  assert.deepEqual(p.choice, ["delirium", "nausea"]);
  assert.deepEqual(p.activities[0].inflict, [{ condition: "@choice", amount: "4", stacks: false }]);
});

test("a check said to be for enemies is for enemies only, whoever else is targeted; one for creatures is for all", () => {
  const roar = one("Each enemy within 20ft makes a Courage Check or gains 2 levels of Delirium. Allies within 20ft gain 1 AP.").activities[0];
  assert.equal(roar.save.who, "hostile");
  assert.equal(one("Enemies within 10ft must make a DC 14 Power check or be knocked Prone.").activities[0].save.who, "hostile");
  assert.equal(one("All creatures within 30ft of you make a Power Check or are knocked Prone.").activities[0].save.who, undefined, "creatures: everyone targeted");
  assert.equal(one("Each creature within 10ft, ally or enemy, makes a Power Check or is knocked Prone.").activities[0].save.who, undefined, "ally or enemy: everyone");
});

test("limits: once per combat, only below half Health; a passive that mentions half Health has none", () => {
  const u = one("Once per combat, every creature within 30ft of you makes Power Checks against 2 levels of Fatigue. Only use this when you have less than half health.").usage;
  assert.deepEqual([u.per, u.max, u.requires], ["combat", 1, [{ atom: "self:hp-below-half" }]]);
  assert.equal(one("Once in combat, all creatures within 60ft must make Courage Checks against 6 levels of Nausea.").usage.per, "combat");
  assert.equal(one("When you have less than half HP, you sprout additional arms.", "Passive").usage, null);
});

test("printed phrasing: 1D20+8, number words, a fixed DC, once per target, MD means magic", () => {
  const b = one("To-Hit 1D20+8 against PD; deals 8D10 Piercing Damage if it hits. 150ft range.").activities[0];
  assert.deepEqual([b.attack.toHit, b.attack.category, b.damage[0].formula], [8, "ranged", "8d10"]);
  assert.equal(one("+5 to-hit against PD. If you hit, the target gains one level of Pin.").activities[0].inflict[0].amount, "1");
  assert.equal(one("They make a DC15 Finesse Check or fall, taking 6D6 damage.").activities[0].save.dc, 15);
  const u = one("They make Power Checks against 3 levels of Fatigue. Once they have, you may not use this on that creature again.").usage;
  assert.deepEqual([u.per, u.perTarget], ["combat", true]);
  assert.equal(one("+9 to-hit against MD. Deal 2D10 Mental damage on a hit. 30ft range.").activities[0].attack.category, "magic");
});

test("what isn't recognized stays text, and says so", () => {
  const a = one("Wanabbul moves forward 20ft per round through any obstacle.", "Passive");
  assert.deepEqual([a.tag, a.ap, a.automated, a.activities.length, a.summary], ["passive", 0, false, 0, ""]);
  assert.equal(one("As a Boost, drop the creature you hold.", "Boost").tag, "boost");
  assert.equal(one("While you Focus, the swarm's bite is stronger.", "Focus").tag, "focus");
});

test("a whole block: numbers, Traits with their advantage, size, type, rendable armor, immunities", () => {
  const b = parseStatBlock(`Name: Wanabbul the Vast
Gigantic Demon, CR 9
HP 600  AP 3  Speed 20
AD 14  PD 19 (3)  TD 19  MD 14  DR 0
Check DC 17
Power +8 (3X)  Finesse +6  Wiles +4  Courage +6  Fate −1
Resist fire 5, rot immune
Immune to Fatigue, Prone

Abilities:
- Bite (1AP, mind): +12 melee attack vs PD, 2d10+5 piercing. 5ft.
- Wallbreaker (Passive): He walks through walls.
  They don't slow him.
Punch (1AP, one arm): +12 melee attack vs PD, 2d6+5 bludgeoning. 15ft.`);
  assert.equal(b.name, "Wanabbul the Vast");
  const u = b.update;
  assert.deepEqual([u["system.health.max"], u["system.ap.max"], u["system.speed"], u["system.cr"], u["system.checkDc"]], [600, 3, 20, 9, 17]);
  assert.deepEqual([u["system.size"], u["system.creatureType"], u["system.defenses.pd"]], ["gigantic", "demon", 19]);
  assert.deepEqual([u["system.stats.power.value"], u["system.checkAdvantage.power"], u["system.stats.fate.value"]], [8, 3, -1]);
  assert.equal("system.checkAdvantage.finesse" in u, false);
  assert.deepEqual(u["system.immunities"], ["fatigue", "prone"]);
  assert.equal(u["system.resistances"], "fire 5, rot immune");
  assert.deepEqual(b.armor, { pd: 3 });
  assert.deepEqual(b.abilities.map((a) => a.name), ["Bite", "Wallbreaker", "Punch"]);
  assert.equal(b.abilities[1].description, "He walks through walls. They don't slow him.");
});

test("the old example still reads, and other text reads as nothing", () => {
  const b = parseStatBlock("Name: Bog Lurker\nHP 34  AP 4\nAD 13  PD 12  TD 11  MD 10  DR 2\nCheck DC 13  CR 2\n\nAbilities:\n- Gore (1AP): melee attack vs PD, 1d10 slashing.\n- Frighten (1AP): a target within 15ft makes a Wiles check or takes Panic 1.\n- Sink (2AP): grapple a target and pull it under.");
  assert.deepEqual(b.abilities.map((a) => [a.ap, a.automated]), [[1, true], [1, true], [2, false]]);
  assert.deepEqual(b.abilities[1].activities[0].inflict[0], { condition: "panic", amount: "1", stacks: false });
  const none = parseStatBlock("Just a paragraph about a bog.");
  assert.deepEqual([none.update, none.abilities, none.armor, none.name], [{}, [], null, null]);
});

test("a form laid over what's stored keeps what the form doesn't show", () => {
  const stored = [{ type: "attack", noDamage: true, inflict: [{ condition: "pinned", amount: "1", stacks: true }] }, { type: "save" }];
  const out = overStored(stored, { 0: { type: "attack", inflict: { 0: { condition: "pinned", amount: "2" } } } });
  assert.deepEqual(out, [{ type: "attack", noDamage: true, inflict: [{ condition: "pinned", amount: "2", stacks: true }] }, { type: "save" }]);
  assert.deepEqual(overStored(["a"], ["b", "c"]), ["b", "c"]);
  assert.deepEqual(overStored({ a: 1, b: 2 }, { b: null }), { a: 1, b: null });
  assert.equal(overStored(5, undefined), 5);
});

test("a trap's form and its effect: there and back, for a GM's trap and for zones abilities make", () => {
  for (const effect of [
    { affects: "enemies", damage: "3d10", onTurnStart: false },
    { affects: "enemies", check: { trait: "finesse", inflict: [{ condition: "pinned", level: 5 }] }, onTurnStart: false },
    { affects: "friendly", dc: 15, damageType: "fire", check: { trait: "finesse", damage: "4d6", onSuccess: "half" }, once: true },
    { affects: "allies", insideStatus: "height" },
    // Parts the form doesn't show are kept: a second condition, a layer, who the status is for.
    { affects: "all", statusAffects: "all", insideStatus: "shadowed", layers: [{ whileFocus: "sharp_cloud" }],
      check: { trait: "fate", affects: "enemies", damage: "2d4", onSuccess: "none", inflict: [{ condition: "panic", level: 1 }, { condition: "fatigue", level: 2 }] } },
  ]) assert.deepEqual(zoneEffect(effect, zoneForm(effect, { hasCaster: true })), effect);
  // Filled in by hand: a pit that always hurts, with a check against being pinned.
  const pit = zoneEffect({}, { ...zoneForm({}), affects: "hostile", damage: " 3d10 ", trait: "finesse", dc: 18, avoid: "always", condition: "pinned", level: 5, once: true, onTurnStart: false });
  assert.deepEqual(pit, { affects: "hostile", onTurnStart: false, once: true, damage: "3d10", dc: 18, check: { trait: "finesse", inflict: [{ condition: "pinned", level: 5 }] } });
  // Taking the check out takes everything that hung on it.
  assert.deepEqual(zoneEffect(pit, { ...zoneForm(pit), trait: "" }), { affects: "hostile", onTurnStart: false, once: true, damage: "3d10" });
});

test("a trap with no caster names its side; neutral tokens are on neither", () => {
  const t = (disposition) => ({ actor: {}, disposition });
  assert.deepEqual([1, 0, -1].map((d) => affected(t(d), null, "friendly")), [true, false, false]);
  assert.deepEqual([1, 0, -1].map((d) => affected(t(d), null, "hostile")), [false, false, true]);
  assert.deepEqual([1, 0, -1].map((d) => affected(t(d), null, "all")), [true, true, true]);
});

test("an NPC's check advantage is for checks of that Trait only; a character has none", () => {
  const npc = { type: "npc", system: { checkAdvantage: { power: 3, finesse: 0 } } };
  const fold = (trait) => foldCheckModifiers(statBlockCheckItems(npc), { [`self:checking:trait:${trait}`]: true }, {}).adv;
  assert.deepEqual([fold("power"), fold("finesse")], [3, 0]);
  assert.deepEqual(statBlockCheckItems({ type: "character", system: {} }), []);
});
