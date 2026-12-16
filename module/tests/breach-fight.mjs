/**
 * The Breach, played: the four pregens against Wanabbul the Vast, a beat of the fight per test, with the dice forced so
 * every number is exact. The other batches use each ability once on its own; this one checks that the heroes' abilities
 * work on each other and on the demon in the order a table plays them — and what the GM is shown and has to press.
 *
 * The tests share one fight and run in order: the siege from the wall top (the ballista, Lucky Break and Targeted Foe,
 * Call of Fury into the charged crossbow shot), Wanabbul's turn, then the breach on the ground (the Thug's streak, the
 * greatsword against AD, Sacrifice, Stomp, Grab and Draining Aura, Rend), and a hero going down.
 */
import { until, settle, stubDialogs, autoAnswer, fixture, target, recordErrors, sleep, scrollingTextDone } from './support.mjs';
import { onSaveRoll } from '../rules/saves.mjs';
import { onApplyCondition, onApplyHp } from '../rules/card-actions.mjs';
import { onPostRoll } from '../rules/reactions.mjs';
import { resetActionEconomy } from '../rules/turn.mjs';
import { tallyKey } from '../helpers/actor-utils.mjs';
import { deathThreshold } from '../helpers/derivation.mjs';

/**
 * Force the dice: every d20 shows `d20` (a number, or a list used up in order, its last value repeating), and every
 * other die shows what `other(faces)` returns (by default the middle of the die, rounded up: 2 on a d4, 5 on a d10).
 */
function forceDice() {
  const proto = foundry.dice.terms.DiceTerm.prototype;
  const original = proto.randomFace;
  const state = { d20: 10, other: (faces) => Math.ceil(faces / 2) };
  proto.randomFace = function randomFace() {
    if (this.faces === 20) {
      if (Array.isArray(state.d20)) return state.d20.length > 1 ? state.d20.shift() : state.d20[0];
      return state.d20;
    }
    return Math.max(1, Math.min(this.faces, state.other(this.faces)));
  };
  return { state, restore: () => { proto.randomFace = original; } };
}

/** A roll's flat part: its total less its dice. */
const flat = (roll) => roll.total - roll.dice.reduce((t, d) => t + d.total, 0);
const isD20 = (roll) => roll.dice.some((d) => d.faces === 20);
/** An attack card's to-hit roll, and its damage: the dice by size, the flat part and the total. */
function cardRolls(message) {
  const rolls = message.rolls ?? [];
  const damage = { dice: {}, flat: 0, total: 0, formula: [] };
  for (const r of rolls.filter((x) => !isD20(x))) {
    for (const d of r.dice) damage.dice[d.faces] = (damage.dice[d.faces] ?? 0) + d.number;
    damage.flat += flat(r);
    damage.total += r.total;
    damage.formula.push(r.formula);
  }
  return { toHit: rolls.find(isD20), damage };
}
const text = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const click = (button) => ({ preventDefault() {}, currentTarget: button });

export function registerBreachFight(quench) {
  quench.registerBatch('sacadia.adventure.fight', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('The Breach, played', function () {
      this.timeout(90000);
      const fx = fixture();
      let adventure, created, scene, combat, stub, errors, dice, ground, top, prior;
      /** What the person at the prompts answers: extra AP on a Consistent Roll, and an amount asked for. */
      const answers = { consistent: 0, amount: 0 };
      /** Every "are you sure?" the system asked (they are all answered yes). */
      const confirms = [];
      const actor = (name) => game.actors.find((a) => a.name === name && created.Actor.some((c) => c.id === a.id));
      const tokenOf = (name) => scene.tokens.find((t) => t.name === name);
      const ability = (a, name) => {
        const item = a.items.find((i) => i.name === name);
        assert.ok(item, `${a.name} has ${name} (has: ${a.items.filter((i) => i.type === 'ability').map((i) => i.name).join(', ')})`);
        return item;
      };
      const at = (x, y) => ({ x: scene.dimensions.sceneX + x, y: scene.dimensions.sceneY + y });
      const since0 = async () => { await sleep(5); return Date.now(); };
      const messagesSince = (since) => game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since);
      const gmOnly = (m) => (m.whisper ?? []).length > 0 && m.whisper.every((id) => game.users.get(id)?.isGM);
      /** Buttons on the cards posted since `since`: `gm` true for the GM's whispers only, false for the public cards only. */
      const buttons = (since, selector, { gm = null } = {}) => messagesSince(since).filter((m) => gm === null || gmOnly(m) === gm)
        .flatMap((m) => [...parse(m.content).querySelectorAll(selector)]);

      /** Put a token somewhere at once (a displacement, so nothing on the way is walked through). Map pixels. */
      const place = async (name, x, y, level) => {
        const t = tokenOf(name);
        const to = at(x, y);
        await t.move([{ ...to, level: level.id, elevation: level === top ? 40 : 0, action: 'displace' }],
          { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
        await until(() => t.x === to.x && t.y === to.y && t.level === level.id, { timeout: 15000, what: `${name} at ${x},${y}` });
        await canvas.tokens.get(t.id)?.movementAnimationPromise;
      };
      const viewLevel = async (level) => {
        if (canvas.level?.id !== level.id) await scrollingTextDone();
        const missing = () => scene.tokens.filter((t) => !canvas.tokens.get(t.id)).map((t) => t.name);
        await until(async () => {
          if (canvas.ready && !canvas.loading && canvas.level?.id !== level.id) await scene.view({ level: level.id });
          return canvas.ready && !canvas.loading && canvas.level?.id === level.id && !missing().length;
        }, { timeout: 20000, step: 200, what: `the ${level.name} level (missing ${missing().join(', ')})` });
      };
      /** Select a token, as the player rolling for it would have it. */
      const select = async (name) => {
        const t = tokenOf(name);
        const mine = () => canvas.tokens.controlled.length === 1 && canvas.tokens.controlled[0].id === t.id;
        // A token on the other level can't be selected: view its level first. A level change redraws the canvas, and a
        // redraw drops the selection for a moment, so wait for the selection to hold.
        if (canvas.level?.id !== t.level) await viewLevel(scene.levels.get(t.level));
        await until(async () => {
          if (!canvas.ready || canvas.loading) return false;
          if (!mine()) canvas.tokens.get(t.id)?.control({ releaseOthers: true });
          if (!mine()) return false;
          await sleep(350);
          return canvas.ready && !canvas.loading && mine();
        }, { timeout: 15000, step: 100, what: `${name} selected (on ${scene.levels.get(t.level)?.name}, viewing ${canvas.level?.name})` });
      };
      const aim = async (...names) => {
        target(...names.map(tokenOf));
        await until(() => game.user.targets.size === names.length, { what: `${names.join(', ')} targeted` });
      };

      /** Advance the Combat Tracker to this creature's turn, and let the turn automation finish. */
      const turnOf = async (name) => {
        for (let i = 0; i < 6 && combat.combatant?.actor?.name !== name; i++) {
          await combat.nextTurn();
          await sleep(900);
        }
        assert.equal(combat.combatant?.actor?.name, name, 'whose turn it is');
        await sleep(300);
      };

      /** Use an ability on the targets; returns when the GM side has dealt with what it posted. */
      const use = async (a, name, targets = []) => {
        if (targets.length) await aim(...targets);
        const since = await since0();
        await a.sheet.useAbility(ability(a, name));
        await settle(since);
        return since;
      };
      /** An attack: the card, its rolls, and whether the GM's resolution called it a hit. */
      const attack = async (a, name, targets, { d20 = 10, consistent = 0 } = {}) => {
        dice.state.d20 = d20;
        answers.consistent = consistent;
        await aim(...targets);
        const since = await since0();
        await a.sheet.useAbility(ability(a, name));
        const card = await until(() => messagesSince(since).find((m) => m.flags?.sacadia?.attack), { timeout: 15000, what: `${name}'s card` });
        await until(() => /class="(hit|miss)"/.test(card.content), { timeout: 15000, what: `the GM to resolve ${name}` });
        await settle(since);
        answers.consistent = 0;
        return { since, card, ...cardRolls(card), hit: /class="hit"/.test(card.content), crit: /crit-tag/.test(card.content) };
      };
      /** The GM presses the first damage button of the whisper (the one that counts DR). Returns the Health it sets. */
      const gmApplies = async (since, name) => {
        const button = await until(() => buttons(since, '[data-action="applyHp"]', { gm: true })
          .find((b) => !b.classList.contains('undo') && !b.classList.contains('mark-dead')), { timeout: 15000, what: `the GM's damage button for ${name}` });
        await onApplyHp(click(button));
        return Number(button.dataset.hp);
      };
      /** A creature rolls the check a card asks for, with this d20. */
      const rollsCheck = async (since, name, d20, { gm = null } = {}) => {
        const button = await until(() => buttons(since, '[data-action="rollSave"]', { gm })[0], { timeout: 15000, what: `the check card for ${name}` });
        await select(name);
        dice.state.d20 = d20;
        const rolled = await since0();
        const logged = errors.errors.length;
        const controlled = canvas.tokens.controlled.map((t) => t.name).join(', ');
        // With nobody selected the roll only warns (and returns the notification).
        const warned = await onSaveRoll(click(button));
        assert.notOk(warned, `${name}'s check had no roller (selected at the roll: ${controlled || 'nobody'}; canvas ready ${canvas.ready}, loading ${canvas.loading})`);
        const card = await until(() => messagesSince(rolled).find((m) => /save-card/.test(m.content)), { timeout: 15000, what: `${name}'s check card` })
          .catch(() => assert.fail(`${name}'s check never posted its card (selected: ${canvas.tokens.controlled.map((t) => t.name)}; viewing ${canvas.level?.name}; `
            + `since: ${messagesSince(rolled).map((m) => text(m.content).slice(0, 80)).join(' | ')}; errors: ${errors.errors.slice(logged).map((e) => e.slice(0, 300)).join(' / ')})`));
        await sleep(150);
        return { button, card };
      };
      const cond = (a, key) => a.system.conditions?.[key]?.value ?? 0;
      const hp = (a) => a.system.health.value;

      let sel, chu, hon, man, wan, ballista;
      let shot; // Manchuthara's charged shot, for the test after it
      let bash; // Selthimor's Pained Bash, likewise

      before(async function () {
        this.timeout(180000);
        fx.start();
        errors = recordErrors();
        dice = forceDice();
        stub = stubDialogs((kind, o) => {
          const content = o?.content ?? '';
          if (kind === 'confirm') { confirms.push(text(content)); return true; }
          if (/name="consistent"/.test(content)) return { level: 0, consistent: answers.consistent };
          if (/name="amt"/.test(content)) return answers.amount;
          return autoAnswer(kind, o);
        });
        const pack = game.packs.get('sacadia.adventures');
        const entry = (await pack.getIndex()).find((e) => e.name === 'The Breach');
        adventure = await pack.getDocument(entry._id);
        // What Augur: Nexus makes of the adventure (when it's active) goes with the rest.
        prior = { folders: new Set(game.folders.map((f) => f.id)), journal: new Set(game.journal.map((j) => j.id)) };
        ({ created } = await adventure.import({ dialog: false }));
        assert.ok(created?.Scene?.length, 'the adventure imported afresh (an earlier run may have left it in the world)');
        await game.sacadia.fileInNexus(); // importing started it: let it finish before the fight
        for (const d of created.Folder ?? []) fx.track(d);
        for (const [name, docs] of Object.entries(created)) if (name !== 'Folder') docs.forEach((d) => fx.track(d));
        scene = created.Scene.find((s) => s.flags.sacadia?.breach);
        ground = scene.levels.find((l) => l.name === 'Ground');
        top = scene.levels.find((l) => l.name === 'Wall Top');
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && !canvas.loading && canvas.scene?.id === scene.id, { timeout: 30000, what: 'the canvas' });
        await viewLevel(top);
        [sel, chu, hon, man, wan, ballista] = ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara', 'Wanabbul the Vast', 'Wall Ballista'].map(actor);
        for (const a of [sel, chu, hon, man]) await until(() => a.items.some((i) => i.flags?.sacadia?.catalogId === 'basic_rend_armor'), { what: `${a.name}'s basic actions` });
        combat = game.combats.find((c) => c.scene?.id === scene.id);
      });
      after(async function () {
        this.timeout(60000);
        dice?.restore();
        stub?.restore();
        errors?.stop();
        canvas.tokens?.releaseAll();
        for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
        if (prior) {
          for (const f of game.folders.filter((x) => !prior.folders.has(x.id))) fx.track(f);
          for (const j of game.journal.filter((x) => !prior.journal.has(x.id))) fx.track(j);
        }
        // Nexus turns deleting a map with sites into a confirm for its whole branch, and a plain delete() leaves both maps
        // in the world (so the next run's import creates nothing): delete them telling it the deletion is handled.
        if (game.modules.get('augur-nexus')?.active) {
          await scrollingTextDone();
          await foundry.canvas.animation.CanvasAnimation.terminateAll?.();
          for (const s of created?.Scene ?? []) if (!s.deleted && game.scenes.has(s.id)) await s.delete({ 'augur-nexus': { nexusDeleteHandled: true } });
        }
        await fx.cleanup();
      });

      /* ---- the siege ------------------------------------------------------------------------------------------ */

      it('Begin Combat: Selthimor is up with 3 AP, and the four defenders on the wall have Height', async () => {
        await combat.startCombat();
        await until(() => combat.started && combat.combatant?.actor === sel, { what: "Selthimor's turn" });
        await sleep(600);
        assert.deepEqual(combat.turns.map((c) => c.actor.name), ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara', 'Wanabbul the Vast'], 'the turn order');
        assert.equal(sel.system.ap.value, 3);
        for (const a of [sel, chu, hon, man]) assert.ok(a.statuses.has('height'), `${a.name} has Height`);
        for (const a of [sel, chu, hon, man]) assert.equal(a.effects.find((e) => e.statuses.has('height'))?.showIcon, CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, `${a.name}'s token shows Height`);
        assert.equal(hp(wan), 600);
      });

      it("the Wall Ballista hits at its own +8 with the wall's Height for 8D10, and the damage waits for the GM's button", async () => {
        assert.ok(ballista.statuses.has('height'), 'the engine on the wall has Height from the start');
        assert.equal(ballista.effects.find((e) => e.statuses.has('height'))?.showIcon, CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, 'and its token shows it');
        const r = await attack(ballista, 'Fire the Ballista', ['Wanabbul the Vast'], { d20: 15 });
        assert.equal(r.toHit.dice[0].number, 2, `two d20s, the higher kept: Height's 1X advantage (${r.toHit.formula})`);
        assert.equal(r.toHit.total, 23, `1D20 (15) + 8 (${r.toHit.formula})`);
        assert.deepEqual(r.damage.dice, { 10: 8 }, `8D10 (${r.damage.formula})`);
        assert.equal(r.damage.total, 40, 'eight 5s');
        assert.ok(r.hit, '23 against PD 19 hits');
        // An engine is an NPC actor, and NPC damage is the GM's to apply.
        assert.equal(hp(wan), 600, "nothing is applied until the GM presses the button");
        assert.equal(await gmApplies(r.since, 'Wanabbul'), 560);
        await until(() => hp(wan) === 560, { what: "Wanabbul's Health at 560" });
        // What the table sees: the roll and "Hit". What only the GM sees: the defense, and the damage buttons.
        assert.notMatch(r.card.content, /hp-controls|applyHp/, "the public card has no damage buttons");
        assert.notMatch(text(r.card.content), /PD 19|vs PD 19/, "the public card doesn't give away his PD");
        const note = messagesSince(r.since).find((m) => /applyHp/.test(m.content));
        assert.ok(gmOnly(note), "the damage buttons are whispered to the GM");
        assert.match(text(note.content), /23 vs PD 19/, 'the GM sees the comparison');
        // The engine spends nothing of its own. Whoever crews it pays: the GM is asked, and offered whoever's turn it is.
        assert.equal(ballista.system.ap.value, 0, 'the engine has no AP to spend');
        assert.equal(sel.system.ap.value, 2, 'crewing it cost Selthimor 1 AP');
        assert.ok(sel.system.exhaustion.leftArm && sel.system.exhaustion.rightArm, 'and both his arms');
        assert.equal(sel.system.actionLog.at(-1).label, 'Wall Ballista: Fire the Ballista', "his turn log has the step, to undo");
        assert.match(text(r.card.content), /Crewed by Selthimor: 1 AP, Two Arms?\b/i, `the card names its crew (${text(r.card.content).slice(-160)})`);
      });

      it('Pour Oil marks Wanabbul Oil-soaked and charges whoever pours; Ignite asks for an oil-soaked target, deals 6D10 Fire and burns the mark off', async () => {
        const barrel = scene.tokens.find((t) => t.name === 'Oil Barrel').actor; // unlinked: this barrel's own actor
        const oiled = () => wan.statuses.has('oiled');
        // Lit with nothing poured, Ignite asks first.
        let asked = confirms.length;
        let r = await attack(barrel, 'Ignite', ['Wanabbul the Vast'], { d20: 10 });
        assert.match(confirms.slice(asked).join(' | '), /Ignite applies when its target is Oil-soaked/, 'Ignite says what it needs');
        assert.deepEqual(r.damage.dice, { 10: 6 }, `6D10 (${r.damage.formula})`);
        // Selthimor pours: his second step with both arms spent costs 2 AP.
        const since = await use(barrel, 'Pour Oil', ['Wanabbul the Vast']);
        await until(oiled, { what: 'the Oil-soaked mark on Wanabbul' });
        const mark = wan.effects.find((e) => e.statuses.has('oiled'));
        assert.equal(mark.name, 'Oil-soaked');
        assert.equal(mark.showIcon, CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, 'his token shows it');
        assert.equal(sel.system.ap.value, 0, '1 AP, and 1 more for arms already exhausted');
        const card = messagesSince(since).find((m) => /Crewed by Selthimor/.test(text(m.content)));
        assert.ok(card, 'the pour names who poured');
        // A second pour from the same barrel is over its once a combat.
        asked = confirms.length;
        await sel.update({ 'system.ap.value': 3 });
        await use(barrel, 'Pour Oil', ['Wanabbul the Vast']);
        assert.ok(confirms.slice(asked).some((c) => /Pour Oil/.test(c)), `a second pour asks first (${confirms.slice(asked).join(' | ')})`);
        await until(oiled, { what: 'the mark still there' });
        // Lit now, Ignite has its target and asks nothing; the fire burns the oil off. The damage is the GM's to apply.
        asked = confirms.length;
        r = await attack(barrel, 'Ignite', ['Wanabbul the Vast'], { d20: 10 });
        assert.notOk(confirms.slice(asked).some((c) => /Oil-soaked/.test(c)), 'no question with an oil-soaked target');
        assert.ok(r.hit, 'it hits automatically');
        await until(() => !oiled(), { what: 'the oil to burn off' });
        assert.equal(hp(wan), 560, "nothing is applied until the GM presses the button");
      });

      it('Chunrudar: Lucky Break gives Wanabbul 1D6 Fumble on a failed Fate Check, and Targeted Foe marks him', async () => {
        await turnOf('Chunrudar');
        const since = await use(chu, 'Lucky Break', ['Wanabbul the Vast']);
        const { button } = await rollsCheck(since, 'Wanabbul the Vast', 5);
        assert.equal(button.dataset.trait, 'fate');
        assert.equal(Number(button.dataset.dc), 15, "against Chunrudar's Check DC");
        // 5 + Fate 4 = 9 against 15: he takes the Fumble, a d6 showing 3.
        await until(() => cond(wan, 'fumbled') === 3, { what: `Fumbled 3 on Wanabbul (has ${cond(wan, 'fumbled')})` });
        await viewLevel(top);
        await use(chu, 'Targeted Foe', ['Wanabbul the Vast']);
        await until(() => (chu.system.marks?.['targeted-foe'] ?? []).includes(tokenOf('Wanabbul the Vast').uuid), { what: 'the Targeted Foe mark' });
        assert.ok((chu.system.combatState.focusRounds.targeted_foe ?? 0) >= 1, 'Targeted Foe is a running Focus');
        assert.equal(chu.system.ap.value, 1, 'Lucky Break and Targeted Foe: 2 of his 3 AP');
      });

      it("Honnasusara: Call of Fury spends 2 more of her AP and a Call Point, and banks 2 AP for Manchuthara's next turn", async () => {
        await turnOf('Honnasusara');
        await place('Honnasusara', 1500, 1700, top); // within 15ft of Manchuthara, still on the walkway
        answers.amount = 2;
        await use(hon, 'Call of Fury', ['Manchuthara']);
        answers.amount = 0;
        assert.equal(hon.system.ap.value, 0, '1 AP for the call and the 2 she gave');
        assert.equal(hon.system.classPools.call.value, 5, 'one Call Point');
        await until(() => man.getFlag('sacadia', 'apBonusNext') === 2, { what: `2 AP banked for Manchuthara (has ${man.getFlag('sacadia', 'apBonusNext')})` });
        // Her turn log's row keeps what the call took besides AP, and Undo gives it back with the AP and the limb. What the
        // call did to someone else stays: Manchuthara's AP is still banked.
        const row = hon.system.actionLog.at(-1);
        assert.deepEqual(row.refund?.pools, { call: 1 }, `the row records the Call Point (${JSON.stringify(row.refund)})`);
        await hon.sheet.render({ force: true });
        const undo = await until(() => hon.sheet.element?.querySelector(`[data-action="undoAction"][data-index="${hon.system.actionLog.length - 1}"]`), { what: 'the Undo button' });
        undo.click();
        await until(() => hon.system.classPools.call.value === 6 && hon.system.ap.value === row.spent,
          { what: `the Call Point and ${row.spent} AP back (has ${hon.system.classPools.call.value} points, ${hon.system.ap.value} AP)` });
        assert.notOk(hon.system.actionLog.some((e) => e.key === row.key), 'the row is gone from her log');
        assert.equal(man.getFlag('sacadia', 'apBonusNext'), 2, "Manchuthara's AP stays banked");
        await hon.sheet.close();
        await hon.update({ 'system.classPools.call.value': 5, 'system.ap.value': 0 }); // as the turn stood, for what follows
      });

      it("Manchuthara's charged shot: 5 AP on one roll, Height, five dice types from Charging, Head Strike, 10D4 from Boltshot and Pullback, and Crossbow Mastery lands a roll that would miss", async () => {
        await turnOf('Manchuthara');
        assert.equal(man.system.ap.value, 5, "3 AP and Honnasusara's 2");
        assert.ok(man.statuses.has('height'), 'still on the wall');
        await man.update({ 'system.armedBoosts': ['head_strike'] });
        const r = await attack(man, 'Crossbow Attack', ['Wanabbul the Vast'], { d20: 2, consistent: 4 });
        // 1 d20, 4 for the extra AP, 1 for Height.
        assert.equal(r.toHit.dice[0].number, 6, `6 d20s, keeping the highest (${r.toHit.formula})`);
        shot = r;
        // 1D8 (Bigger Stones twice) charged five dice types by the roll's 5X advantage (p.184): 3D8. Finesse 2 and
        // Favoritism 2 against a demon; 2 × 5 advantages of D4 (Boltshot with Pullback); 2D8 (Head Strike).
        assert.deepEqual(r.damage.dice, { 8: 5, 4: 10 }, `3D8 + 2D8 + 10D4 (${r.damage.formula})`);
        assert.match(text(r.card.content), /Charging/, 'the card names Charging');
        assert.equal(r.damage.flat, 4, `Finesse 2 + Favoritism 2 (${r.damage.formula})`);
        assert.ok(r.hit, `a 2 on the dice misses TD 19, but 4+ AP from Height hits anyway (${text(r.card.content).slice(-200)})`);
        assert.equal(man.system.ap.value, 0, 'all 5 AP');
        assert.equal(man.system.actionLog.at(-1).ap, 5, 'the turn log shows one 5 AP action');
        assert.equal(man.system.classPools.trickshot.value, 5, 'one Trickshot point for Head Strike');
        await until(() => hp(wan) === 560 - r.damage.total, { what: `the shot's ${r.damage.total} applied without the GM (Wanabbul at ${hp(wan)})` });
      });

      it("a Trickshot adds her Wiles to the to-hit (Trickshot: \"Whenever you apply a Trickshot, add your Wiles score to your to-hit\")", async () => {
        assert.ok(shot, 'the charged shot was rolled');
        assert.equal(flat(shot.toHit), 7, `Proficiency 3 + Finesse 2 + Wiles 2 for Head Strike (${shot.toHit.formula})`);
        assert.match(text(shot.card.content), /Trickshot/, 'the card names where the +2 came from');
        // Forceful Strike is a Trickshot of its own: no damage, the same +2. A plain shot has none.
        await man.update({ 'system.ap.value': 2, 'system.exhaustion.twoArm': false });
        let r = await attack(man, 'Forceful Strike', ['Wanabbul the Vast'], { d20: 10 });
        assert.equal(flat(r.toHit), 7, `Forceful Strike: Proficiency 3 + Finesse 2 + Wiles 2 (${r.toHit.formula})`);
        assert.deepEqual(r.damage.dice, {}, 'it pushes; it deals no damage');
        assert.equal(man.system.classPools.trickshot.value, 4, 'its Trickshot point');
        await man.update({ 'system.ap.value': 1, 'system.exhaustion.twoArm': false });
        r = await attack(man, 'Crossbow Attack', ['Wanabbul the Vast'], { d20: 10 });
        assert.equal(flat(r.toHit), 5, `no Trickshot, no Wiles (${r.toHit.formula})`);
        await man.update({ 'system.ap.value': 0 });
      });

      /* ---- Wanabbul's turn ------------------------------------------------------------------------------------ */

      it("Wanabbul bites Chunrudar: the Fumble comes off his roll and is spent, and Resilient Foe takes 3 off what the GM applies", async () => {
        await turnOf('Wanabbul the Vast');
        assert.equal(cond(wan, 'fumbled'), 3, 'the Fumble kept for his next d20');
        const r = await attack(wan, 'Bite', ['Chunrudar'], { d20: 10 });
        assert.equal(r.toHit.total, 19, `10 + 12 − 3 Fumbled (${r.toHit.formula})`);
        assert.equal(cond(wan, 'fumbled'), 0, 'the Fumble is spent');
        assert.ok(r.hit, '19 against PD 16');
        assert.equal(r.damage.total, 15, `2D10 (two 5s) + 5 (${r.damage.formula})`);
        assert.equal(hp(chu), 55, "a demon's damage waits for the GM");
        assert.equal(await gmApplies(r.since, 'Chunrudar'), 43, '15 less 3 (Resilient Foe, his Proficiency) leaves 43 of 55');
        await until(() => hp(chu) === 43, { what: "Chunrudar's Health at 43" });
      });

      /* ---- the breach: on the ground -------------------------------------------------------------------------- */

      it('on the ground beside him, the heroes lose Height', async () => {
        // Wanabbul is through the wall and in the camp (5×5); Chunrudar, Selthimor and Honnasusara stand along his west side.
        await viewLevel(ground);
        await place('Wanabbul the Vast', 800, 2200, ground);
        await place('Chunrudar', 700, 2300, ground);
        await place('Selthimor', 700, 2400, ground);
        await place('Honnasusara', 700, 2500, ground);
        for (const a of [chu, sel, hon]) await until(() => !a.statuses.has('height'), { timeout: 15000, what: `${a.name} to lose Height off the wall` });
        assert.ok(man.statuses.has('height'), 'Manchuthara stayed on the wall');
      });

      it("Selthimor's streak: each hit in a row adds +1 to-hit (Chained Advance) and 1D4 (Consecutive Threat); a miss ends it", async () => {
        await turnOf('Selthimor');
        const fists = () => attack(sel, 'Fist Wraps Attack', ['Wanabbul the Vast'], { d20: 15 });
        let r = await fists();
        assert.equal(flat(r.toHit), 6, `Proficiency 3 + Power 2 + Fist Mastery 1 (${r.toHit.formula})`);
        assert.equal(r.toHit.dice[0].number, 1, `no Height on the ground (${r.toHit.formula})`);
        assert.deepEqual(r.damage.dice, { 6: 1 }, `1D6 (Strong Fists) (${r.damage.formula})`);
        assert.equal(r.damage.flat, 3, 'Power 2 + 1 (Gutwrenching Strike)');
        assert.ok(r.hit, '21 against PD 19');
        const after1 = hp(wan);
        r = await fists();
        assert.equal(flat(r.toHit), 7, `+1 after one hit (${r.toHit.formula})`);
        assert.deepEqual(r.damage.dice, { 6: 1, 4: 1 }, `+1D4 after one hit (${r.damage.formula})`);
        assert.ok(r.hit);
        await until(() => hp(wan) === after1 - r.damage.total, { what: 'the second hit applied' });
        // The third action is the skull: Pained Bash, 3D4 + Power, riding the streak's +2 to-hit; Tough Skull spares his HP.
        const before = hp(sel);
        r = await attack(sel, 'Pained Bash', ['Wanabbul the Vast'], { d20: 15 });
        bash = r;
        assert.ok(r.hit);
        assert.equal(sel.system.combatState.consecutiveHits, 3, 'three hits in a row');
        assert.equal(hp(sel), before, 'Tough Skull: Pained Bash costs him no Health');
        assert.equal(sel.system.ap.value, 0, 'three 1 AP actions: one arm, the other arm, the head');
        // A miss breaks it (the AP is put back for the test).
        await sel.update({ 'system.ap.value': 1, 'system.exhaustion.oneArm': false });
        r = await attack(sel, 'Fist Wraps Attack', ['Wanabbul the Vast'], { d20: 2 });
        assert.notOk(r.hit, `2 + ${flat(r.toHit)} misses PD 19`);
        assert.equal(sel.system.combatState.consecutiveHits, 0, 'the streak is over');
        // Drunken Fisticuff: the GM is offered his re-roll of the miss.
        assert.ok(buttons(r.since, '[data-action="postRoll"][data-key="thug_drunken_fisticuff"]', { gm: true }).length, 'the GM is offered Drunken Fisticuff');
      });

      it('Pained Bash after two hits: 3D4 + Power at the streak\'s +2 to-hit; Consecutive Threat joins it only after four hits (Bloodthreat)', () => {
        assert.ok(bash, 'Pained Bash was rolled');
        assert.deepEqual(bash.damage.dice, { 4: 3 }, `3D4, and no Consecutive Threat dice before four hits (${bash.damage.formula}; to-hit ${bash.toHit.formula})`);
        assert.equal(bash.damage.flat, 3, `Power 2 + 1 (Gutwrenching Strike) (${bash.damage.formula})`);
        // A skull isn't an unarmed weapon ("Fists, brass knuckles, hand wraps"), so no Strong Fists die and no Fist Mastery +1.
        assert.equal(flat(bash.toHit), 7, `Proficiency 3 + Power 2 + Chained Advance 2 (${bash.toHit.formula})`);
      });

      it('Bloodthreat: once Wanabbul has taken four hits in the turn, Consecutive Threat rides Pained Bash too (3D4 more)', async () => {
        await resetActionEconomy(sel); // a fresh turn's counters, with AP to spare for the test
        for (let i = 0; i < 4; i++) {
          await sel.update({ 'system.ap.value': 3, 'system.exhaustion.oneArm': false, 'system.exhaustion.twoArm': false });
          const r = await attack(sel, 'Fist Wraps Attack', ['Wanabbul the Vast'], { d20: 15 });
          assert.ok(r.hit, `hit ${i + 1}`);
        }
        assert.equal(sel.system.combatState.hitsByTarget[tallyKey(tokenOf('Wanabbul the Vast').uuid)], 4, 'four hits on him this turn');
        await sel.update({ 'system.ap.value': 3, 'system.exhaustion.mind': false });
        const r = await attack(sel, 'Pained Bash', ['Wanabbul the Vast'], { d20: 15 });
        // 3D4 of its own, and Consecutive Threat's dice, capped at his Proficiency (3).
        assert.deepEqual(r.damage.dice, { 4: 6 }, `3D4 + 3D4 (${r.damage.formula})`);
        assert.equal(flat(r.toHit), 8, `Proficiency 3 + Power 2 + Chained Advance 3 (${r.toHit.formula})`);
      });

      it("Selthimor rends the demon's hide: Rend Armor takes 1 off Wanabbul's PD, and no more than 3 can go", async () => {
        await sel.update({ 'system.ap.value': 3, 'system.exhaustion.oneArm': false, 'system.exhaustion.twoArm': false });
        const pd = () => wan.system.defenses.pd.value;
        assert.equal(pd(), 19);
        const r = await attack(sel, 'Rend Armor', ['Wanabbul the Vast'], { d20: 18 });
        assert.ok(r.hit, 'the attack lands');
        assert.deepEqual(r.damage.dice, {}, 'no damage dice');
        const rend = buttons(r.since, '[data-action="applyCondition"]', { gm: true })[0];
        assert.ok(rend, `the GM is given the Rend to apply (${messagesSince(r.since).filter(gmOnly).map((m) => text(m.content)).join(' | ').slice(0, 300)})`);
        await onApplyCondition(click(rend));
        await until(() => pd() === 18, { what: `Wanabbul's PD at 18 (is ${pd()})` });
      });

      it("Chunrudar's greatsword against his Targeted Foe: +1 to hit and damage, Rot, and the roll is against AD 14, not PD 19", async () => {
        await turnOf('Chunrudar');
        // His Focus has to be kept up each turn.
        await use(chu, 'Targeted Foe', ['Wanabbul the Vast']);
        assert.ok((chu.system.marks?.['targeted-foe'] ?? []).includes(tokenOf('Wanabbul the Vast').uuid), 'the mark holds');
        const r = await attack(chu, 'Greatsword Attack', ['Wanabbul the Vast'], { d20: 8 });
        assert.equal(flat(r.toHit), 7, `Proficiency 3 + Power 2 + Heavy Weapons Mastery 1 + Targeted Foe 1 (${r.toHit.formula})`);
        assert.deepEqual(r.damage.dice, { 10: 1 }, r.damage.formula.join());
        assert.equal(r.damage.flat, 6, `Power 2 + Fate 2 (Fated Strike) + 1 (mastery) + 1 (Targeted Foe) (${r.damage.formula})`);
        assert.ok(r.hit, '15 would miss PD 19; Imbued Fury sends it against AD 14');
        const note = messagesSince(r.since).find((m) => gmOnly(m) && /vs AD/.test(text(m.content)));
        assert.ok(note, `the GM's line reads "vs AD" (${messagesSince(r.since).filter(gmOnly).map((m) => text(m.content)).join(' | ').slice(0, 200)})`);
        assert.equal(r.card.flags.sacadia.attack.attacks?.[0]?.damageType ?? r.card.flags.sacadia.attack.damageType, 'rot', 'Elemental Weapon: Rot damage');
      });

      it("Honnasusara: Call of Healing gives 2D4 temporary HP to her and the allies within 15ft, and Imposing Figure's Taunt lands on a failed Courage Check", async () => {
        await turnOf('Honnasusara');
        await use(hon, 'Call of Healing', ['Selthimor', 'Chunrudar']);
        for (const a of [hon, sel, chu]) await until(() => a.system.health.temp === 4, { what: `4 temporary HP on ${a.name} (has ${a.system.health.temp})` });
        assert.equal(man.system.health.temp, 0, 'Manchuthara, up on the wall, is out of reach');
        assert.equal(hon.system.classPools.call.value, 4);
        const since = await use(hon, 'Imposing Figure', ['Wanabbul the Vast']);
        const { button } = await rollsCheck(since, 'Wanabbul the Vast', 2);
        assert.equal(button.dataset.trait, 'courage');
        // Two levels, two checks: 2 + Courage 6 = 8 against 15, twice.
        await until(() => cond(wan, 'taunt') === 2, { what: `Taunt 2 on Wanabbul (has ${cond(wan, 'taunt')})` });
      });

      it('Wanabbul bites Selthimor and Honnasusara takes it: Sacrifice moves the damage to her', async () => {
        await turnOf('Manchuthara');
        await turnOf('Wanabbul the Vast');
        const [selBefore, selTemp, honBefore, honTemp] = [hp(sel), sel.system.health.temp, hp(hon), hon.system.health.temp];
        const r = await attack(wan, 'Bite', ['Selthimor'], { d20: 10 });
        assert.ok(r.hit, '22 against PD 16');
        await gmApplies(r.since, 'Selthimor');
        await until(() => hp(sel) + sel.system.health.temp === selBefore + selTemp - 15, { what: 'the bite on Selthimor (temporary HP first)' });
        const sacrifice = buttons(r.since, '[data-action="postRoll"][data-key="sacrifice"]', { gm: true })[0];
        assert.ok(sacrifice, 'the GM is offered Sacrifice for Honnasusara, 5ft away');
        await onPostRoll(click(sacrifice));
        await until(() => hp(sel) === selBefore && sel.system.health.temp === selTemp, { what: 'Selthimor put back to where he was' });
        await until(() => hp(hon) + hon.system.health.temp === honBefore + honTemp - 15, { what: 'the 15 on Honnasusara' });
        assert.equal(hon.system.reaction.value, 0, 'her reaction is spent');
      });

      it('Stomp and Grab against Medium heroes: three sizes bigger is 3X disadvantage, so three more checks are rolled and the highest three removed (p.258)', async () => {
        // Stomp: a Power Check or Prone, for the two heroes it was used on.
        let since = await use(wan, 'Stomp', ['Selthimor', 'Chunrudar']);
        const stomp = await rollsCheck(since, 'Selthimor', 2);
        assert.equal(Number(stomp.button.dataset.dc), 17, "Wanabbul's Check DC");
        assert.equal(stomp.button.dataset.targets.split(',').length, 2, 'the card names the two heroes it is for');
        assert.equal(stomp.card.rolls[0].dice[0].number, 4, `one check, and three more for his size (${text(stomp.card.content).slice(0, 200)})`);
        await until(() => sel.statuses.has('prone'), { what: `Selthimor Prone on four 2s (${text(stomp.card.content).slice(0, 200)})` });
        assert.equal(stomp.card.flags.sacadia?.saveOf?.saver ?? sel.uuid, sel.uuid, 'the roll is recorded as his');
        // It can be resisted: the lowest of the four counts, so four 20s pass.
        const stood = await rollsCheck(since, 'Chunrudar', 20);
        assert.equal(stood.card.rolls[0].dice[0].number, 4);
        await sleep(300);
        assert.notOk(chu.statuses.has('prone'), `Chunrudar stays up on four 20s (${text(stood.card.content).slice(0, 200)})`);
        // Grab: Finesse Checks against 3 Pin, once a combat. Six dice, and the worst three count.
        since = await use(wan, 'Grab', ['Chunrudar']);
        const grab = await rollsCheck(since, 'Chunrudar', 2);
        assert.equal(grab.card.rolls[0].dice[0].number, 6, `three checks, and three more (${text(grab.card.content).slice(0, 200)})`);
        await until(() => cond(chu, 'pinned') === 3, { what: `Pin 3 on Chunrudar (has ${cond(chu, 'pinned')})` });
        assert.equal(wan.getFlag('sacadia', 'uses')?.combat?.breach_wanabbul_grab, 1, 'Grab is counted: once a combat');
      });

      it('Draining Aura is for below half Health: 2 Fatigue on a failed Power Check, resisted on a pass', async () => {
        const aura = ability(wan, 'Draining Aura');
        assert.notOk(wan.system._rollOptions()['self:hp-below-half'], `he is above half (${hp(wan)})`);
        const calls = stub.calls.length;
        // Above half the GM is warned first (and here says yes).
        await wan.update({ 'system.ap.value': 3 });
        let since = await since0();
        await wan.sheet.useAbility(aura);
        await settle(since);
        assert.ok(stub.calls.slice(calls).some((c) => c.kind === 'confirm'), 'a warning: only below half health');
        await wan.unsetFlag('sacadia', 'uses.combat.breach_wanabbul_draining_aura');
        await wan.update({ 'system.health.value': 290, 'system.ap.value': 3 });
        since = await use(wan, 'Draining Aura', ['Honnasusara', 'Selthimor']);
        // Fatigue isn't a physical condition, so size doesn't come into it: Honnasusara rolls 2 twice (2 + 2 + 3 = 7), and
        // Selthimor 20s.
        await rollsCheck(since, 'Honnasusara', 2);
        await until(() => cond(hon, 'fatigue') === 2, { what: `Fatigue 2 on Honnasusara (has ${cond(hon, 'fatigue')})` });
        await rollsCheck(since, 'Selthimor', 20);
        await sleep(300);
        assert.equal(cond(sel, 'fatigue'), 0, 'Selthimor passes both checks');
      });

      /* ---- a hero goes down ----------------------------------------------------------------------------------- */

      it('a hero below 0 is Wounded: a Battle Fatigue at each turn start takes an AP, the third leaves him Unconscious, and attacks then hit unless a natural 1', async () => {
        await chu.update({ 'system.health.value': -5, 'system.health.temp': 0 });
        assert.ok(chu.system._rollOptions()['self:wounded'], 'Wounded below 0');
        for (const [n, ap] of [[1, 2], [2, 1], [3, 0]]) {
          await turnOf('Selthimor'); // round the table once
          await turnOf('Chunrudar');
          await until(() => chu.system.battleFatigue === n, { what: `Battle Fatigue ${n} (has ${chu.system.battleFatigue})` });
          assert.equal(chu.system.ap.value, ap, `${ap} AP with ${n} Battle Fatigue`);
        }
        await until(() => chu.statuses.has('unconscious'), { what: 'Chunrudar Unconscious with no AP left' });
        await turnOf('Wanabbul the Vast');
        const before = hp(chu);
        let r = await attack(wan, 'Punch', ['Chunrudar'], { d20: 1 });
        assert.notOk(r.hit, 'a natural 1 still misses');
        r = await attack(wan, 'Punch', ['Chunrudar'], { d20: 2 });
        assert.ok(r.hit, 'anything else hits an Unconscious creature');
        const set = await gmApplies(r.since, 'Chunrudar');
        await until(() => hp(chu) === set && set < before, { what: 'the punch applied' });
        // He dies at negative half his maximum (55 → −27).
        assert.equal(deathThreshold(chu.system.health.max), -27);
        assert.ok(hp(chu) > -27, `not dead yet at ${hp(chu)}`);
      });

      it('nothing in the fight logged an error', () => {
        // A failed test above logs its own assertion; that isn't the system's error.
        assert.equal(errors.errors.filter((e) => !/AssertionError/.test(e)).map((e) => e.slice(0, 400)).join('\n---\n'), '');
      });
    });
  }, { displayName: 'Sacadia: The Breach, played (the pregens against Wanabbul)' });
}
