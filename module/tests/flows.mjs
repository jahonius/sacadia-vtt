/**
 * Quench batches for whole flows the targeted tests in quench.mjs don't reach: a combat played turn by turn (turn
 * automation), and the reaction, Boost, no-roll effect, kill-trigger and Insanity paths.
 */
import { until, sleep, fromCatalog, stubDialogs, autoAnswer, answeringMapPicks, settle, fixture, arena, target } from './support.mjs';
import { onPostRoll } from '../rules/reactions.mjs';
import { resetActionEconomy } from '../rules/turn.mjs';
import { gearId } from '../helpers/actor-utils.mjs';

const linked = (disposition) => ({ prototypeToken: { actorLink: true, disposition } });

async function give(actor, ...ids) {
  return actor.createEmbeddedDocuments('Item', await Promise.all(ids.map((id) => fromCatalog(id))));
}

/** The dagger, equipped, and its generated attack. */
async function armWithDagger(actor) {
  const data = await fromCatalog('dagger');
  data.system.equipped = true;
  const [weapon] = await actor.createEmbeddedDocuments('Item', [data]);
  return until(() => actor.items.find((i) => i.getFlag('sacadia', 'weaponAttack') === weapon.id && !i.getFlag('sacadia', 'thrown')),
    { what: 'the dagger attack' });
}

export function registerFlows(quench) {
  /* ---------------------------------------------------------------------------------------------------------- */
  quench.registerBatch('sacadia.combat', (context) => {
    const { describe, it, before, after, assert } = context;
    describe('A combat, turn by turn', function () {
      this.timeout(60000);
      const fx = fixture();
      let rager;
      let bleeder;
      let scene;
      let tok;
      let combat;
      let stub;
      const zones = () => scene.regions.filter((r) => r.flags?.sacadia?.zone?.ability === 'suppressing_fire');
      const combatantOf = (actor) => combat.combatants.find((c) => c.actorId === actor.id);

      before(async () => {
        fx.start();
        rager = await fx.actor('Rager', 'character', {}, linked(1));
        bleeder = await fx.actor('Bleeder', 'npc', { health: { value: 40, max: 40 } }, linked(-1));
        ({ scene, tok } = await arena(fx, [['rager', rager, 300, 300, 1], ['bleeder', bleeder, 600, 300, -1]]));
        stub = stubDialogs(autoAnswer);
        // A Focus zone placed before the fight: its use is in the action log, so it counts as maintained at the first
        // turn start and lapses at the next one.
        const [fire] = await give(rager, 'suppressing_fire');
        target(tok.bleeder);
        await answeringMapPicks(() => rager.sheet.useAbility(fire), { x: 750, y: 750 });
        await until(() => zones().length === 1, { what: 'the zone' });
        await give(rager, 'woad_facepaint');
        await rager.toggleStatusEffect('raging', { active: true });
        await rager.setFlag('sacadia', 'rage', { rounds: 1 });
        await rager.update({ 'system.conditions.panic.value': 2, 'system.ap.value': 0 });
        await bleeder.update({ 'system.conditions.hemorrhage.value': 1 });
        combat = fx.track(await Combat.create({ scene: scene.id }));
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: tok.rager.id, sceneId: scene.id, actorId: rager.id },
          { tokenId: tok.bleeder.id, sceneId: scene.id, actorId: bleeder.id }]);
      });
      after(async () => { stub?.restore(); for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false }); await fx.cleanup(); });

      it('setting initiative uses up a Woad Facepaint', async () => {
        await combat.setInitiative(combatantOf(rager).id, 20);
        await combat.setInitiative(combatantOf(bleeder).id, 10);
        await until(() => !rager.items.some((i) => gearId(i) === 'woad_facepaint'), { what: 'the facepaint to be used up' });
      });

      it('the first turn start refills AP and keeps a Focus that was maintained', async () => {
        await combat.startCombat();
        await until(() => combat.combatant?.actorId === rager.id && rager.system.ap.value === rager.system.ap.max && rager.system.ap.max > 0,
          { what: "the rager's AP" });
        await sleep(300);
        assert.equal(zones().length, 1);
      });

      it("the turn's end lowers conditions by one, then ends a rage that has run out with all its Fatigue", async () => {
        await combat.nextTurn();
        await until(() => !rager.statuses.has('raging'), { what: 'the rage to end' });
        await until(() => rager.system.conditions.panic.value === 1, { what: 'Panic to drop to 1' });
        // The rage's Fatigue comes after the reduction, so none of it is lost before the rager's next turn.
        const fatigue = Math.ceil((rager.system.proficiency ?? 0) / 2);
        assert.isAbove(fatigue, 0);
        await until(() => rager.system.conditions.fatigue.value === fatigue, { what: `Fatigue ${fatigue} from the rage` });
      });

      it('a turn start deals the Hemorrhage damage', async () => {
        await until(() => bleeder.system.health.value < 40, { what: 'Hemorrhage damage' });
      });

      it('a Focus not maintained lapses at its next turn start, and its zone goes with it', async () => {
        await combat.nextTurn(); // round 2: the rager's turn, nothing used since the last one
        await until(() => !(rager.system.combatState.focusRounds.suppressing_fire > 0), { what: 'the Focus to lapse' });
        await until(() => zones().length === 0, { what: 'the zone to go' });
      });

      it('ending the combat clears marks, temp HP and once-per-combat uses', async () => {
        await rager.update({ 'system.health.temp': 5, 'system.marks': { quarry: [bleeder.uuid] }, 'flags.sacadia.uses.combat.q_once': 1 });
        await combat.delete();
        await until(() => rager.system.health.temp === 0 && !rager.getFlag('sacadia', 'uses')?.combat
          && !Object.keys(rager.system.marks ?? {}).length, { what: 'the end-of-combat cleanup' });
      });
    });
  }, { displayName: 'Sacadia: a combat, turn by turn' });

  /* ---------------------------------------------------------------------------------------------------------- */
  quench.registerBatch('sacadia.initiative', (context) => {
    const { describe, it, before, after, assert } = context;
    describe("Rolling initiative from a sheet's Initiative button", function () {
      this.timeout(60000);
      const fx = fixture();
      let hero, foe, combat, notices, info;
      const combatantOf = (actor) => combat.combatants.find((c) => c.actorId === actor.id);
      const clickInitiative = async (actor) => {
        await actor.sheet.render(true);
        const button = await until(() => actor.sheet.element?.querySelector('[data-action="rollInitiative"]'), { what: `${actor.name}'s Initiative button` });
        button.click();
      };
      /** The roll on the initiative card for a combatant, and its flat part (the total less the dice). */
      const initiativeRoll = (c, since) => until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since
        && m.flags?.core?.initiativeRoll && m.speaker?.token === c.tokenId)?.rolls[0], { what: `${c.name}'s initiative card` });
      const flat = (roll) => roll.total - roll.dice.reduce((t, d) => t + d.total, 0);
      const bonus = (actor) => { const d = actor.getRollData(); return Math.max(d.courage, d.finesse) + d.proficiency; };

      before(async () => {
        fx.start();
        hero = await fx.actor('Initiate', 'character', { stats: { courage: { value: 2 } } }, linked(1));
        foe = await fx.actor('Ambusher', 'npc', { stats: { courage: { value: 3 }, finesse: { value: 5 } } }, linked(-1));
        await arena(fx, [['hero', hero, 300, 300, 1], ['foe', foe, 600, 300, -1]]);
        // An encounter the tokens aren't in yet: the button adds them.
        combat = fx.track(await Combat.create({ scene: canvas.scene.id, active: true }));
        await until(() => game.combat === combat, { what: 'the encounter' });
        notices = [];
        info = ui.notifications.info;
        ui.notifications.info = (message, options) => { notices.push(String(message)); return info.call(ui.notifications, message, options); };
      });
      after(async () => {
        ui.notifications.info = info;
        for (const a of [hero, foe]) await a?.sheet.close();
        await fx.cleanup();
      });

      it("a character's button adds its token to the combat and rolls 1D20 + the better of Courage and Finesse + Proficiency", async () => {
        const since = Date.now();
        await clickInitiative(hero);
        const c = await until(() => combatantOf(hero), { what: 'the hero to join the combat' });
        await until(() => Number.isFinite(c.initiative), { what: "the hero's initiative" });
        const roll = await initiativeRoll(c, since);
        assert.equal(roll.total, c.initiative);
        assert.equal(flat(roll), bonus(hero));
        assert.equal(bonus(hero), 2 + hero.system.proficiency, 'Courage 2 beats Finesse');
        await settle(since);
      });

      it("an NPC's button rolls with its stat block's numbers (no Proficiency)", async () => {
        const since = Date.now();
        await clickInitiative(foe);
        const c = await until(() => combatantOf(foe), { what: 'the NPC to join the combat' });
        await until(() => Number.isFinite(c.initiative), { what: "the NPC's initiative" });
        assert.equal(flat(await initiativeRoll(c, since)), 5, 'Finesse 5');
        await settle(since);
      });

      it('pressing it again keeps the roll and says so: rerolling is the GM\'s, from the Combat Tracker', async () => {
        const c = combatantOf(hero);
        const before = c.initiative;
        const since = Date.now();
        await clickInitiative(hero);
        await until(() => notices.some((n) => n.includes('already rolled initiative')), { what: 'the notice' });
        await sleep(300);
        assert.equal(c.initiative, before);
        assert.equal(combat.combatants.size, 2, 'no second combatant');
        assert.notOk(game.messages.contents.some((m) => (m.timestamp ?? 0) >= since && m.flags?.core?.initiativeRoll), 'no new roll');
      });
    });
  }, { displayName: 'Sacadia: rolling initiative from a sheet' });

  /* ---------------------------------------------------------------------------------------------------------- */
  quench.registerBatch('sacadia.flows', (context) => {
    const { describe, it, before, after, afterEach, assert } = context;
    describe('Reactions, Boosts, no-roll effects, kills and Insanity', function () {
      this.timeout(60000);
      const fx = fixture();
      let fighter;
      let attack;
      let tok;
      let stub;
      const actors = {};

      before(async () => {
        fx.start();
        fighter = await fx.actor('Fighter', 'character', { ap: { value: 10 } }, linked(1));
        actors.blocker = await fx.actor('Blocker', 'npc', { health: { value: 40, max: 40 }, defenses: { ad: 0, pd: 0, td: 0, md: 0, dr: 0 } }, linked(-1));
        actors.victim = await fx.actor('Victim', 'npc', { health: { value: 40, max: 40 }, defenses: { ad: 0, pd: 0, td: 0, md: 0, dr: 0 } }, linked(-1));
        ({ tok } = await arena(fx, [['fighter', fighter, 300, 300, 1], ['blocker', actors.blocker, 400, 300, -1],
          ['victim', actors.victim, 300, 400, -1]]));
        attack = await armWithDagger(fighter);
        stub = stubDialogs(autoAnswer);
      });
      afterEach(() => resetActionEconomy(fighter));
      after(async () => { stub?.restore(); for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false }); await fx.cleanup(); });

      /**
       * Attack the target with the dagger until a hit lands; returns the messages of that attack. Hit or miss is read from
       * the card once the GM has resolved it (not guessed from Health, which lands a moment later on a busy client).
       */
      async function hit(targetKey) {
        target(tok[targetKey]);
        const victim = actors[targetKey];
        for (let i = 0; i < 6; i++) {
          const since = Date.now();
          const hp = victim.system.health.value;
          await fighter.sheet.useAbility(attack);
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack),
            { timeout: 15000, what: 'the attack card' });
          await until(() => /class="(hit|miss)"/.test(card.content), { timeout: 15000, what: 'the GM to resolve the attack' });
          await settle(since);
          if (/class="hit"/.test(card.content)) {
            await until(() => victim.system.health.value < hp, { timeout: 15000, what: 'the damage to land' });
            return game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since);
          }
          await resetActionEconomy(fighter);
        }
        throw new Error('no hit in six attacks against an undefended target');
      }

      it("Block, offered to a Steadied defender after a hit, can turn it aside and gives back the Health", async () => {
        const blocker = actors.blocker;
        await give(blocker, 'basic_block');
        await blocker.toggleStatusEffect('steadied', { active: true });
        await blocker.update({ 'system.reaction.value': 1 });
        const msgs = await hit('blocker');
        const html = msgs.map((m) => m.content).join('');
        const button = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-action="postRoll"][data-key="basic_block"]');
        assert.ok(button, 'the GM is offered Block');
        // Any reduction now misses: the defense the attack went against equals its to-hit.
        await blocker.update({ [`system.defenses.${button.dataset.defense}`]: Number(button.dataset.tohit), 'system.defenses.ad': 0 });
        await onPostRoll({ preventDefault() {}, currentTarget: button });
        await until(() => blocker.system.health.value === Number(button.dataset.hp), { timeout: 15000, what: 'the Health to come back' });
        assert.equal(blocker.system.reaction.value, 0, 'the reaction is spent');
      });

      it('an armed Boost rides the next attack and is used up', async () => {
        await give(fighter, 'bd_whisperglide');
        await fighter.update({ 'system.armedBoosts': ['bd_whisperglide'] });
        target(tok.victim);
        const since = Date.now();
        await fighter.sheet.useAbility(attack);
        await settle(since);
        assert.deepEqual([...fighter.system.armedBoosts], []);
      });

      it('an attack with nothing targeted says so, to the roller and on the card, and asks the GM for nothing', async () => {
        target();
        const said = [];
        const warn = ui.notifications.warn;
        ui.notifications.warn = (message, options) => { said.push(String(message)); return warn.call(ui.notifications, message, options); };
        const since = Date.now();
        try { await fighter.sheet.useAbility(attack); } finally { ui.notifications.warn = warn; }
        const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /card-notarget/.test(m.content)),
          { what: 'the card with its no-target line' });
        assert.ok(said.some((s) => /nothing is targeted/.test(s)), `the roller is warned (${said.join(' | ') || 'nothing said'})`);
        assert.equal(card.flags?.sacadia?.attack, undefined, 'no attack is sent to the GM to resolve');
        assert.ok(card.rolls.length > 0, 'the roll is still posted');
      });

      it("a Boost's hotbar macro arms it as a click on its card does, posts no card, and a second press disarms it", async () => {
        const glide = fighter.items.find((i) => i.flags?.sacadia?.catalogId === 'bd_whisperglide') ?? (await give(fighter, 'bd_whisperglide'))[0];
        await fighter.update({ 'system.armedBoosts': [], 'system.boostsUsed': [] });
        const since = Date.now();
        game.sacadia.rollItemMacro(glide.uuid);
        await until(() => fighter.system.armedBoosts.includes('bd_whisperglide'), { what: 'the macro to arm the Boost' });
        await sleep(300);
        assert.equal(game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since).length, 0, 'no card is posted');
        game.sacadia.rollItemMacro(glide.uuid);
        await until(() => !fighter.system.armedBoosts.includes('bd_whisperglide'), { what: 'a second press to disarm it' });
      });

      it('a no-roll effect gives the target its condition through the GM', async () => {
        const [sluggish] = await give(fighter, 'that_sluggish_feeling');
        await fighter.update({ 'system.reaction.value': 1 });
        target(tok.victim);
        const since = Date.now();
        await fighter.sheet.useAbility(sluggish);
        await settle(since);
        await until(() => actors.victim.system.conditions.slowed.value > 0, { timeout: 15000, what: 'Slowed on the target' });
      });

      it("Ask for a Check: the GM's targets roll it against the enemy selected, its DC is marked as the GM's, and a failure brings its condition", async () => {
        const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
        const dc = actors.blocker.system.checkDc;
        await actors.blocker.update({ 'system.checkDc': 40 }); // nothing the fighter rolls passes
        await fighter.update({ 'system.conditions.pinned.value': 0 });
        target(tok.fighter);
        canvas.tokens.releaseAll();
        canvas.tokens.get(tok.blocker.id).control({ releaseOthers: true });
        await until(() => canvas.tokens.controlled.length === 1 && game.user.targets.size === 1, { what: 'one enemy selected and the fighter targeted' });
        const tool = ui.controls.controls.tokens.tools.sacadiaAskCheck;
        assert.ok(tool?.button && tool.visible !== false, "the GM's button is with the tokens' tools");
        // The dialog opens with the roster's reading of the table; the stub presses Ask on it as it stands.
        const card = await game.sacadia.askForCheck({ what: 'The rope bridge', trait: 'finesse', condition: 'pinned', level: 2 });
        assert.ok(card, 'a card was posted');
        const button = parse(card.content).querySelector('[data-action="rollSave"]');
        assert.deepEqual([button.dataset.trait, button.dataset.dc, button.dataset.secretdc], ['finesse', '40', '1'], "the enemy's Check DC, kept from the players");
        assert.equal(button.dataset.targets, tok.fighter.uuid, 'only the fighter rolls it');
        assert.equal(button.dataset.caster, actors.blocker.uuid, 'against the enemy that was selected');
        assert.match(card.content, /The rope bridge/);
        assert.match(card.content.replace(/<[^>]+>/g, ' '), /Finesse Check against [^,]*Blocker, for [^.]*Fighter\. On a failure: Pinned 2\./);
        // The GM's own view keeps the number.
        const shown = await until(() => document.querySelector(`[data-message-id="${card.id}"] [data-action="rollSave"]`), { what: 'the card in the chat log' });
        assert.match(shown.textContent, /Check DC 40/);
        const since = Date.now();
        shown.click();
        const result = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /save-card/.test(m.content)), { timeout: 15000, what: 'the check card' });
        await until(() => fighter.system.conditions.pinned.value === 2, { what: `Pinned 2 on the fighter (has ${fighter.system.conditions.pinned.value})` });
        assert.match(result.content, /class="gm-secret">Check DC 40</, "the result's DC is marked for the GM alone");
        assert.equal(result.flags.sacadia.saveOf.saver, fighter.uuid, 'and the card knows the fighter has rolled');
        // Without the dialog, for a macro: the DC shown, a named roller, no condition.
        const open = await game.sacadia.askForCheck({ trait: 'power', dc: 9, who: [tok.victim.uuid], showDc: true }, { prompt: false });
        const b2 = parse(open.content).querySelector('[data-action="rollSave"]');
        assert.deepEqual([b2.dataset.trait, b2.dataset.dc, b2.dataset.secretdc, b2.dataset.targets, b2.dataset.caster], ['power', '9', '0', tok.victim.uuid, '']);
        // Nothing to roll is refused.
        assert.isNull(await game.sacadia.askForCheck({ trait: 'luck', who: [tok.victim.uuid] }, { prompt: false }));
        await actors.blocker.update({ 'system.checkDc': dc });
        await fighter.update({ 'system.conditions.pinned.value': 0 });
        canvas.tokens.releaseAll();
      });

      it('a kill sets off kill triggers (Killing Frenzy banks a Surprised next target)', async () => {
        await give(fighter, 'thug_killing_frenzy');
        await actors.victim.update({ 'system.health.value': 1 });
        await hit('victim');
        await until(() => (fighter.system.pendingAttack ?? []).some((p) => p.targetCondition === 'surprised'), { timeout: 15000, what: 'the banked Surprised' });
      });

      it('Madness reaching 6 makes an Oracle Insane, and losing it all ends Insanity with Fatigue', async () => {
        const oracle = await fx.actor('Oracle', 'character', {}, linked(1));
        await oracle.update({ 'system.conditions.madness.value': 6 });
        await until(() => oracle.statuses.has('insane'), { what: 'Insanity' });
        await oracle.update({ 'system.conditions.madness.value': 0 });
        await until(() => !oracle.statuses.has('insane') && oracle.system.conditions.fatigue.value > 0, { what: 'Insanity to end with Fatigue' });
      });

      // Last in the batch: it starts a combat and walks the Blocker about.
      it("an enemy's move is counted in feet, undone with Foundry's undo, and reminds the creature beside it of the basic reactions it opens, and of none when it opens none", async () => {
        if (!fighter.items.some((i) => i.flags?.sacadia?.catalogId === 'basic_reaction_attack')) await give(fighter, 'basic_dont_leave', 'basic_reaction_attack', 'basic_ticket_to_enter');
        const basics = fighter.items.filter((i) => ['basic_dont_leave', 'basic_reaction_attack', 'basic_ticket_to_enter'].includes(i.flags?.sacadia?.catalogId));
        assert.deepEqual(basics.map((i) => [i.system.reactionTrigger, i.flags.sacadia.moveWindow]).sort(), [['move', 'enter10'], ['move', 'leave'], ['move', 'within']],
          'the basic reactions carry the move they answer');
        const combat = fx.track(await Combat.create({ scene: canvas.scene.id, active: true }));
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: tok.fighter.id, sceneId: canvas.scene.id, actorId: fighter.id }]);
        await combat.startCombat();
        await until(() => game.combat?.started, { what: 'the combat' });
        await fighter.update({ 'system.reaction.value': 1 });
        const home = { x: tok.blocker.x, y: tok.blocker.y };
        const size = canvas.grid.size;
        /** Move the Blocker to a square (in squares from the Fighter) and return the reactions the Fighter is reminded of. */
        const step = async (dx, dy) => {
          const since = Date.now();
          await tok.blocker.update({ x: tok.fighter.x + dx * size, y: tok.fighter.y + dy * size });
          await sleep(700);
          // Only the basic reactions: one a profession gave the Fighter earlier in this batch is offered on any move nearby.
          const basic = new Set(fighter.items.filter((i) => i.flags?.sacadia?.moveWindow).map((i) => i.name));
          return game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since && /reaction-prompt/.test(m.content))
            .flatMap((m) => [...m.content.matchAll(/class="reaction-opt">([^<]+)</g)].map((x) => x[1])).filter((n) => basic.has(n)).sort();
        };
        const counted = () => actors.blocker.system.combatState?.movedFeet ?? 0;
        try {
          await tok.blocker.update({ x: tok.fighter.x + size, y: tok.fighter.y });
          await sleep(300);
          const feet = counted();
          assert.deepEqual(await step(1, 1), ["Don't Leave"], 'a step that stays beside the Fighter: a move within a short weapon\'s range');
          assert.deepEqual(await step(3, 1), ["Don't Leave", 'Reaction Attack'], 'out of reach');
          assert.deepEqual(await step(2, 1), [], 'from 15ft to 10ft: a dagger has no Ticket to Enter');
          assert.deepEqual(await step(3, 1), [], 'and away again, from outside reach');
          // Four moves of 5, 10, 5 and 5ft, each counted from Foundry's own measure of it; its undo gives the last one back.
          await until(() => counted() === feet + 25, { what: `the Blocker's 25ft to be counted (${counted() - feet})` });
          await canvas.tokens.undoHistory();
          await until(() => tok.blocker._source.x === tok.fighter.x + 2 * size && counted() === feet + 20, { what: `the undone 5ft to come off (${counted() - feet})` });
          await sleep(700);
          // An ally of the Fighter's walking off is no one's opportunity.
          await tok.blocker.update({ disposition: 1, x: tok.fighter.x + size, y: tok.fighter.y });
          await sleep(300);
          assert.deepEqual(await step(3, 0), [], 'an ally leaving');
        } finally {
          await tok.blocker.update({ disposition: -1, ...home });
          await combat.delete();
        }
      });

      it("a creature dragged on its own turn pays for it: 5ft is its free Adjust, further a Move, a Move Speed later another; Foundry's undo gives it back, a forgiven Move stays forgiven, and a move out of turn is free", async () => {
        const combat = fx.track(await Combat.create({ scene: canvas.scene.id, active: true }));
        await combat.createEmbeddedDocuments('Combatant', [
          { tokenId: tok.fighter.id, sceneId: canvas.scene.id, actorId: fighter.id, initiative: 20 },
          { tokenId: tok.blocker.id, sceneId: canvas.scene.id, actorId: actors.blocker.id, initiative: 10 }]);
        await combat.startCombat();
        await until(() => game.combat?.started, { what: 'the combat' });
        const mine = combat.turns.findIndex((c) => c.tokenId === tok.fighter.id);
        if (combat.turn !== mine) await combat.update({ turn: mine });
        await until(() => game.combat.combatant?.tokenId === tok.fighter.id, { what: "the Fighter's turn" });
        const home = { fighter: { x: tok.fighter.x, y: tok.fighter.y }, blocker: { x: tok.blocker.x, y: tok.blocker.y } };
        const size = canvas.grid.size;
        const row = home.fighter.y + 3 * size;
        const cs = () => fighter.system.combatState;
        const rows = () => fighter.system.actionLog.map((e) => `${e.key.replace('basic:', '')}${e.auto ? '*' : ''}:${e.spent}`).join(' ');
        const state = () => `${cs().moveSpent}ft of ${cs().moveCredit}, ${fighter.system.ap.value} AP, [${rows()}]`;
        /** Drag the Fighter to a square of its row (in squares from where it starts), as a player's drag is sent. */
        const drag = (squares, doc = tok.fighter, y = row) => doc.move([{ x: home.fighter.x + squares * size, y }], { method: 'dragging' });
        const settled = async (what, test) => { await until(test, { what: `${what} (${state()})` }); await sleep(250); };
        try {
          assert.equal(fighter.system.speed.value, 30, 'the Fighter moves 30ft');
          // Put on its row by the Gamemaster, through the API: nobody's Move.
          await tok.fighter.update({ x: home.fighter.x, y: row });
          await sleep(500);
          await resetActionEconomy(fighter);
          await fighter.update({ 'system.ap.value': 3 });
          assert.equal(state(), '0ft of 0, 3 AP, []', 'a move through the API costs nothing');

          await drag(1);
          await settled('the first 5ft', () => cs().moveSpent === 5 && fighter.system.actionLog.length === 1);
          assert.equal(state(), '5ft of 0, 3 AP, [fiveFootAdjust*:0]', 'the first 5ft is a 5 Foot Adjust, free');
          assert.equal(fighter.system.exhaustion.legs, false, 'which spends no limb');

          await drag(2);
          await settled('the second 5ft', () => cs().moveSpent === 10 && cs().moveCredit === 30);
          assert.equal(state(), '10ft of 30, 2 AP, [move*:1]', 'going further makes it a Move, and the Adjust is taken back');
          assert.equal(fighter.system.exhaustion.legs, true, 'a Move spends the Legs');

          await drag(6);
          await settled('30ft in all', () => cs().moveSpent === 30);
          assert.equal(state(), '30ft of 30, 2 AP, [move*:1]', 'a Move split by a stop is still one Move');

          await drag(7);
          await settled('the 35th foot', () => cs().moveSpent === 35 && cs().moveCredit === 60);
          assert.equal(state(), '35ft of 60, 0 AP, [move*:1 move*:2]', 'past the Move Speed is a second Move, 2 AP on spent Legs');

          await canvas.tokens.undoHistory();
          await settled('the undone step', () => cs().moveSpent === 30 && cs().moveCredit === 30);
          assert.equal(state(), '30ft of 30, 2 AP, [move*:1]', "Foundry's undo takes the step back and its Move with it");

          // Further than the AP pays for: it moves, the row says what it took, and whoever moved it is told.
          await fighter.update({ 'system.ap.value': 1 });
          const since = Date.now();
          await drag(7);
          await settled('the unaffordable Move', () => cs().moveCredit === 60);
          assert.equal(state(), '35ft of 60, 0 AP, [move*:1 move*:1]', 'a Move it cannot pay takes what AP there is');
          const note = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /move-charge-note/.test(m.content)), { what: 'the note that it was short' });
          assert.match(note.content, /costs 2 AP and they had 1/, 'the note says what it cost and what was left');
          assert.ok(note.whisper.length, 'whispered, to its owners and the Gamemaster');

          // Forgiven from the turn log: the AP comes back and the feet stay paid, so the next step is not charged again.
          await fighter.sheet.render(true);
          const undo = await until(() => fighter.sheet.element?.querySelector('[data-action="undoAction"][data-index="1"]'), { what: 'the Undo button' });
          assert.ok(fighter.sheet.element.querySelector('.log-entry .log-auto'), 'a row the system wrote is marked in the log');
          undo.click();
          await settled('the forgiven Move', () => fighter.system.actionLog.length === 1);
          assert.equal(state(), '35ft of 60, 1 AP, [move*:1]', 'undone in the turn log, a charged Move keeps what it paid for');
          await drag(8);
          await settled('a step inside what was forgiven', () => cs().moveSpent === 40);
          assert.equal(state(), '40ft of 60, 1 AP, [move*:1]', 'and the next step is free');
          await fighter.sheet.close();

          // A Move pressed on the palette covers a Move Speed like any other.
          await resetActionEconomy(fighter);
          await fighter.update({ 'system.ap.value': 3 });
          await fighter.sheet.render(true);
          (await until(() => fighter.sheet.element?.querySelector('[data-action="logBasicAction"][data-basic="move"]'), { what: 'the Move chip' })).click();
          await settled('the pressed Move', () => cs().moveCredit === 30);
          await drag(4);
          await settled('20ft under a pressed Move', () => cs().moveSpent === 20);
          assert.equal(state(), '20ft of 30, 2 AP, [move:1]', 'a pressed Move covers the drag that follows');
          await fighter.sheet.close();

          // Not on its turn: counted, never charged.
          await actors.blocker.update({ 'system.actionLog': [] });
          await drag(2, tok.blocker, home.blocker.y - 2 * size);
          await until(() => (actors.blocker.system.combatState?.movedFeet ?? 0) > 0, { what: "the Blocker's move to be counted" });
          await sleep(400);
          assert.deepEqual([actors.blocker.system.actionLog.length, actors.blocker.system.combatState.moveSpent], [0, 0], 'a creature moved out of turn pays nothing');

          // And with the setting off, nobody is charged.
          await resetActionEconomy(fighter);
          await game.settings.set('sacadia', 'chargeMove', false);
          await drag(0);
          await until(() => (cs().movedFeet ?? 0) > 0, { what: 'the move to be counted' });
          await sleep(400);
          assert.equal(rows(), '', 'with the setting off, a drag is only counted');
        } finally {
          await game.settings.set('sacadia', 'chargeMove', true);
          await fighter.sheet.close();
          await tok.fighter.update(home.fighter);
          await tok.blocker.update(home.blocker);
          await combat.delete();
        }
      });
    });
  }, { displayName: 'Sacadia: reactions, Boosts, effects, kills, Insanity' });

  /* ---------------------------------------------------------------------------------------------------------- */
  quench.registerBatch('sacadia.rulings', (context) => {
    const { describe, it, before, after, assert } = context;
    describe("The designer's rulings on live documents", function () {
      this.timeout(60000);
      const fx = fixture();
      let caster;
      let foe;
      let tok;
      let stub;

      before(async () => {
        fx.start();
        caster = await fx.actor('Caster', 'character', { ap: { value: 10 }, lorePoints: { value: 3 } }, linked(1));
        foe = await fx.actor('Stared', 'npc', { health: { value: 200, max: 200 } }, linked(-1));
        ({ tok } = await arena(fx, [['caster', caster, 300, 300, 1], ['foe', foe, 600, 300, -1]]));
        stub = stubDialogs(autoAnswer);
      });
      after(async () => { stub?.restore(); for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false }); await fx.cleanup(); });

      it('Greater Glaring: two dice types a round while you stay still since Barbed Stare began, one a round after you move', async () => {
        const stare = (await give(caster, 'mg_barbed_stare', 'mg_greater_glaring')).find((i) => i.flags?.sacadia?.catalogId === 'mg_barbed_stare');
        const combat = fx.track(await Combat.create({ scene: canvas.scene.id, active: true }));
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: tok.caster.id, sceneId: canvas.scene.id, actorId: caster.id }]);
        await combat.startCombat();
        const steps = () => caster.system.abilityDamageSteps?.mg_barbed_stare ?? 0;
        const round = async () => {
          target(tok.foe);
          const since = Date.now();
          await caster.sheet.useAbility(stare);
          await settle(since);
          await resetActionEconomy(caster); // the next turn: the Focus was used, so its streak carries on
        };
        await round();
        assert.equal(steps(), 0, 'round 1: 1D6');
        await round();
        assert.equal(steps(), 2, 'round 2, still: one from Barbed Stare, one from Greater Glaring');
        await round();
        assert.equal(steps(), 4, 'round 3, still');
        await tok.caster.update({ x: 400 });
        await until(() => caster.getFlag('sacadia', 'stillFocus')?.mg_barbed_stare?.moved, { what: 'the move to be noticed' });
        await round();
        assert.equal(steps(), 5, 'round 4, moved: only Barbed Stare\'s own step');
        await round();
        assert.equal(steps(), 6, 'round 5');
        await combat.delete();
      });

      it("Coordinated Flock doubles Clouded Foe's tiles", async () => {
        await give(caster, 'clouded_foe', 'lore_coordinated_flock');
        await caster.update({ 'system.armedBoosts': ['lore_coordinated_flock'], 'system.lorePoints.value': 3 });
        const foeCloud = caster.items.find((i) => i.flags?.sacadia?.catalogId === 'clouded_foe');
        const base = Math.max(1, caster.system.proficiency ?? 0);
        // Answer the tile pick with clicks along the row east of the caster, one adjacent tile at a time.
        const listeners = canvas.stage.listenerCount('pointerdown');
        let done = false;
        let k = 1;
        const clicker = (async () => {
          while (!done) {
            if (canvas.stage.listenerCount('pointerdown') > listeners) {
              const x = tok.caster.x + (k++) * canvas.grid.size + 50;
              canvas.stage.emit('pointerdown', { getLocalPosition: () => ({ x, y: tok.caster.y + 50 }) });
            }
            await sleep(40);
          }
        })();
        const since = Date.now();
        try { await caster.sheet.useAbility(foeCloud); } finally { done = true; await clicker; }
        await settle(since);
        const cloud = await until(() => canvas.scene.regions.find((r) => r.flags?.sacadia?.zone?.ability === 'clouded_foe'), { what: 'the cloud' });
        assert.equal(cloud.shapes.length, 2 * base);
        assert.equal(caster.system.lorePoints.value, 2, 'the Lore point is spent');
      });
    });
  }, { displayName: "Sacadia: the designer's rulings" });
}

