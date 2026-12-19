/**
 * What a GM builds in Foundry without code: abilities in the item editor, creatures from a pasted stat block, and traps
 * and zones as Scene Regions. The first rule is that looking at something in an editor never changes it.
 */
import { until, sleep, settle, fixture, arena, target, recordErrors, stubDialogs, autoAnswer } from './support.mjs';
import { conditionImmune } from '../helpers/conditions.mjs';
import { onSaveRoll } from '../rules/saves.mjs';
import { onGiveEffect } from '../rules/card-actions.mjs';

/** The stat block the GM Manual uses as its example: every kind of line the reader knows. */
const BLOCK = `Name: Mire Tyrant
Huge Beast, CR 6
HP 180  AP 3  Speed 25  Check DC 15
AD 12  PD 17 (2)  TD 16  MD 12  DR 0
Power +7 (2X)  Finesse +3  Wiles +1  Courage +5  Fate +2
Resist rot 5
Immune to Prone, Fatigue

Abilities:
- Maw (1AP, mind): +9 melee attack vs PD, 2d8+4 piercing. 10ft. Power check or Hemorrhage 2.
- Tail Sweep (1AP, body): All creatures within 15ft: Power check or Prone. Once per turn.
- Bog Breath (1AP, mind): All creatures within 30ft: Finesse check or 4d6 rot, half on a success. Once per combat. Only below half health.
- Grasping Vines (1AP, one arm): Finesse check or Pin 3. 20ft. Once per combat.
- Amphibious (Passive): Moves through water at full speed.`;

/** What saving a document's editor form, untouched, would change: the paths that differ from what's stored. */
async function formChanges(item) {
  const sheet = item.sheet;
  await sheet.render({ force: true });
  try {
    const form = await until(() => sheet.element?.matches?.('form') ? sheet.element : sheet.element?.querySelector('form'), { what: `${item.name}'s editor` });
    const data = sheet._prepareSubmitData(new Event('submit'), form, new foundry.applications.ux.FormDataExtended(form));
    const before = item.toObject();
    const after = item.clone(data, { keepId: true }).toObject();
    const flat = (o) => foundry.utils.flattenObject(JSON.parse(JSON.stringify(o)));
    // The crew's cost is a flag (`flags.sacadia.crew`), kept by the editor's Crew box like the rest.
    const kept = (o) => ({ system: o.system, name: o.name, crew: o.flags?.sacadia?.crew ?? null });
    const [a, b] = [flat(kept(before)), flat(kept(after))];
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !foundry.utils.equals(a[k], b[k]))
      .map((k) => `${k}: ${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`);
  } finally {
    await sheet.close({ animate: false });
  }
}

export function registerAuthoring(quench) {
  quench.registerBatch('sacadia.authoring', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('What a GM builds', function () {
      this.timeout(240000);
      const fx = fixture();
      let errors;
      before(() => { fx.start(); errors = recordErrors(); });
      after(async () => { errors?.stop(); await fx.cleanup(); });

      it("saving the editor untouched changes nothing: The Breach's demons and siege engines", async () => {
        const pack = game.packs.get('sacadia.adventures');
        const adventure = await pack.getDocument((await pack.getIndex()).find((e) => e.name === 'The Breach')._id);
        const lost = [];
        for (const a of [...adventure.actors].filter((x) => x.type === 'npc')) {
          const data = a.toObject();
          const npc = await fx.actor(a.name, 'npc', data.system, { items: data.items });
          for (const c of await formChanges(npc)) lost.push(`${a.name} — ${c}`);
          for (const i of npc.items) for (const c of await formChanges(i)) lost.push(`${a.name} / ${i.name} — ${c}`);
        }
        if (lost.length) assert.fail(`${lost.length} changes:\n${lost.join('\n')}`);
      });

      it('saving the editor untouched changes nothing: every item in the compendiums', async () => {
        const lost = [];
        for (const pack of game.packs.filter((p) => p.metadata.packageName === 'sacadia' && p.documentName === 'Item')) {
          const docs = await pack.getDocuments();
          const npc = await fx.actor(pack.metadata.label, 'npc', {}, { items: docs.map((d) => { const o = d.toObject(); delete o._id; return o; }) });
          for (const i of npc.items) for (const c of await formChanges(i)) lost.push(`${pack.metadata.label} / ${i.name} — ${c}`);
          await npc.delete();
        }
        if (lost.length) assert.fail(`${lost.length} changes:\n${lost.join('\n')}`);
      });

      it('Paste Stat Block builds a creature that works: its numbers, its to-hit, its checks, its limits — and says what it left as text', async () => {
        const npc = await fx.actor('Pasted', 'npc');
        const asked = [];
        const stub = stubDialogs((kind, o) => { asked.push(o); return asked.length === 1 ? BLOCK : 'ok'; });
        try {
          await npc.sheet.render({ force: true });
          const button = await until(() => npc.sheet.element?.querySelector('[data-action="pasteStatBlock"]'), { what: 'the button' });
          button.click();
          await until(() => asked.length === 2, { timeout: 15000, what: 'the report' });
        } finally { stub.restore(); await npc.sheet.close({ animate: false }); }
        const s = npc.system;
        assert.equal(npc.name, 'Mire Tyrant');
        assert.deepEqual([s.health.max, s.ap.max, s.speed.value, s.checkDc, s.cr, s.size, s.creatureType], [180, 3, 25, 15, 6, 'huge', 'beast']);
        assert.deepEqual([s.defenses.pd.value, s.stats.power.value, s.checkAdvantage.power, s.typedDr.rot], [17, 7, 2, 5]);
        assert.deepEqual([conditionImmune(npc, 'prone'), conditionImmune(npc, 'fatigue'), conditionImmune(npc, 'pinned')], [true, true, false]);
        assert.equal(npc.prototypeToken.width, 3, 'a Huge token');
        assert.ok(npc.items.some((i) => i.type === 'armor' && i.system.equipped && i.system.defenses.pd === 2), '2 PD that can be rended');
        const report = asked[1].content.replace(/<[^>]+>/g, ' ');
        assert.match(report, /Yours to run[^]*Amphibious/);
        assert.match(report, /Maw[^]*\+9 vs PD, 2d8\+4 piercing[^]*power check resists/);

        // In a fight: Maw rolls +9 and offers the check; Bog Breath asks first above half Health.
        const hero = await fx.actor('Hero', 'character', { level: 5 }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const { tok } = await arena(fx, [['tyrant', npc, 300, 300, -1], ['hero', hero, 600, 300, 1]]);
        const dialogs = stubDialogs(autoAnswer);
        try {
          target(tok.hero);
          let card;
          for (let i = 0; i < 8; i++) {
            await npc.update({ 'system.ap.value': 3, 'system.exhaustion.mind': false });
            const since = Date.now();
            await npc.sheet.useAbility(npc.items.getName('Maw'));
            card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack && /class="(hit|miss)"/.test(m.content)), { timeout: 15000, what: "Maw's card" });
            await settle(since);
            if (/class="hit"/.test(card.content)) break;
          }
          const [toHit, damage] = [card.rolls.find((r) => r.dice.some((d) => d.faces === 20)), card.rolls.find((r) => !r.dice.some((d) => d.faces === 20))];
          assert.equal(toHit.total - toHit.dice[0].total, 9, `the printed +9 and nothing else (${toHit.formula})`);
          assert.match(damage.formula, /2d8 ?\+ ?4/);
          assert.match(card.content, /data-action="rollSave"[^>]*data-trait="power"[^>]*data-dc="15"/, 'the check that resists the Hemorrhage');
          await npc.update({ 'system.ap.value': 3, 'system.exhaustion.mind': false });
          const before = dialogs.calls.length;
          const since = Date.now();
          await npc.sheet.useAbility(npc.items.getName('Bog Breath'));
          assert.ok(dialogs.calls.slice(before).some((c) => c.kind === 'confirm' && c.title === 'Bog Breath'), 'asked: only below half Health');
          const breath = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="rollSave"/.test(m.content)), { what: "Bog Breath's card" });
          assert.match(breath.content, /data-onsuccess="half"/);
          assert.equal(npc.getFlag('sacadia', 'uses')?.combat && Object.values(npc.getFlag('sacadia', 'uses').combat)[0], 1, 'counted: once per combat');
        } finally { dialogs.restore(); target(); }
      });

      it('an ability built by hand in the editor, the way a person does it', async () => {
        const npc = await fx.actor('Builder', 'npc');
        const [item] = await npc.createEmbeddedDocuments('Item', [{ name: 'Barbed Lash', type: 'ability' }]);
        const sheet = item.sheet;
        await sheet.render({ force: true });
        const press = async (selector, done, what) => { (await until(() => sheet.element.querySelector(selector), { what: selector })).click(); await until(done, { what }); await sleep(150); };
        const fill = async (name, value, done) => {
          const el = await until(() => sheet.element.querySelector(`[name="${name}"]`), { what: name });
          if (el.type === 'checkbox') el.checked = value; else el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          await until(done, { what: `${name} = ${value}` });
          await sleep(150); // the editor redraws after each change
        };
        const act = () => item.system.activities[0];
        await press('[data-action="addActivity"][data-type="attack"]', () => act()?.type === 'attack', 'an attack');
        await fill('system.activities.0.attack.toHit', '7', () => act().attack.toHit === 7);
        await fill('system.activities.0.damage.0.formula', '1d8+3', () => act().damage[0].formula === '1d8+3');
        await press('[data-action="addInflict"]', () => act().inflict.length === 1, 'a condition');
        await fill('system.activities.0.inflict.0.condition', 'hemorrhage', () => act().inflict[0].condition === 'hemorrhage');
        await fill('system.activities.0.inflict.0.amount', '2', () => act().inflict[0].amount === '2');
        await fill('system.activities.0.inflict.0.saveNegate', 'power', () => act().inflict[0].saveNegate === 'power');
        await fill('system.usage.per', 'combat', () => item.system.usage.per === 'combat');
        await fill('usageWhen', 'self:hp-below-half', () => item.system.usage.requires[0]?.atom === 'self:hp-below-half');
        // A state (Prone), and a condition picked when it's used.
        await fill('system.activities.0.inflict.0.condition', 'prone', () => act().inflict[0].condition === 'prone');
        await fill('system.activities.0.inflict.0.condition', '@choice', () => act().inflict[0].condition === '@choice');
        const pick = await until(() => sheet.element.querySelector('multi-select[name="choiceConditions"]'), { what: 'the list to choose from' });
        pick.value = ['panic', 'taunt'];
        pick.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => item.system.choice.options.length === 2, { what: 'two to choose from' });
        // Everything set on the way is still there.
        assert.deepEqual([act().attack.toHit, act().damage[0].formula, act().inflict[0].saveNegate, act().inflict[0].amount, item.system.usage.per], [7, '1d8+3', 'power', '2', 'combat']);
        assert.deepEqual(item.system.choice.options.map((o) => o.value).sort(), ['panic', 'taunt']);
        await sheet.close({ animate: false });
      });

      it("the Crew box: a siege engine's step ticked, costed and unticked in the editor, and never on a hero's own ability", async () => {
        const npc = await fx.actor('Engine', 'npc');
        const [item] = await npc.createEmbeddedDocuments('Item', [{ name: 'Wind the Arm', type: 'ability', system: { costs: { ap: 0 } } }]);
        const sheet = item.sheet;
        await sheet.render({ force: true });
        const crew = () => item.flags.sacadia?.crew;
        const change = async (name, value, done) => {
          const el = await until(() => sheet.element.querySelector(`[name="${name}"]`), { what: name });
          if (el.type === 'checkbox') el.checked = value; else el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          await until(done, { what: `${name} = ${JSON.stringify(value)} (${JSON.stringify(crew())})` });
          await sleep(150); // the editor redraws after each change
        };
        await until(() => sheet.element?.querySelector('[name="crewOn"]'), { what: 'the Crew box' });
        assert.notOk(sheet.element.querySelector('[name="crewAp"]'), 'the cost is drawn only once it is ticked');
        await change('crewOn', true, () => crew()?.ap === 1);
        assert.deepEqual(crew(), { ap: 1, limbs: ['twoArm'] }, "ticked, it starts from The Breach's engines");
        await change('crewAp', '2', () => crew()?.ap === 2);
        await change('crewLimbs', ['oneArm', 'leg'], () => crew()?.limbs?.join() === 'oneArm,leg');
        assert.equal(crew().ap, 2, 'the AP is kept when the limbs change');
        await sheet.close({ animate: false });
        assert.deepEqual(await formChanges(item), [], 'saving it untouched changes nothing');
        await sheet.render({ force: true });
        await change('crewOn', false, () => !crew());
        assert.equal(item.system.costs.ap, 0, 'the step itself still costs nothing');
        await sheet.close({ animate: false });

        const hero = await fx.actor('Hand', 'character', { level: 5 });
        const [own] = await hero.createEmbeddedDocuments('Item', [{ name: 'Own Step', type: 'ability' }]);
        await own.sheet.render({ force: true });
        await until(() => own.sheet.element?.querySelector('[name="system.costs.ap"]'), { what: "the hero's ability editor" });
        assert.notOk(own.sheet.element.querySelector('[name="crewOn"]'), "no Crew box on a hero's own ability");
        await own.sheet.close({ animate: false });
      });

      it('a check for enemies only: the card names the enemies targeted, not an ally targeted beside them', async () => {
        const npc = await fx.actor('Shrieker', 'npc', { checkDc: 13 }, { prototypeToken: { actorLink: true, disposition: -1 } });
        const ally = await fx.actor('Shrieker Kin', 'npc', {}, { prototypeToken: { actorLink: true, disposition: -1 } });
        const hero = await fx.actor('Deafened', 'character', { level: 5 }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const { tok } = await arena(fx, [['npc', npc, 200, 200, -1], ['ally', ally, 300, 200, -1], ['hero', hero, 400, 200, 1]]);
        const check = (who) => ({ type: 'save', save: { trait: 'courage', dc: 13, onSuccess: 'none', who }, damage: [{ count: '', formula: '3' }] });
        const [mine, all] = await npc.createEmbeddedDocuments('Item', [
          { name: 'Shriek', type: 'ability', system: { activities: [check('hostile')] } },
          { name: 'Wail', type: 'ability', system: { activities: [check('')] } },
        ]);
        // The editor offers it, and keeps it.
        await mine.sheet.render({ force: true });
        const who = await until(() => mine.sheet.element?.querySelector('[name="system.activities.0.save.who"]'), { what: 'Who rolls' });
        assert.equal(who.value, 'hostile');
        await mine.sheet.close({ animate: false });
        assert.deepEqual(await formChanges(mine), []);

        const dialogs = stubDialogs(autoAnswer);
        const cardFor = async (ability) => {
          await npc.update({ 'system.ap.value': npc.system.ap.max, 'system.exhaustion.mind': false });
          const since = Date.now();
          await npc.sheet.useAbility(ability);
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="rollSave"/.test(m.content)), { what: `${ability.name}'s card` });
          return new DOMParser().parseFromString(card.content, 'text/html').querySelector('[data-action="rollSave"]').dataset.targets ?? '';
        };
        try {
          target(tok.ally, tok.hero); // the ally first: it doesn't stop the ability
          assert.equal(await cardFor(mine), tok.hero.uuid, 'only the enemy');
          assert.deepEqual((await cardFor(all)).split(',').sort(), [tok.ally.uuid, tok.hero.uuid].sort(), 'everyone targeted');
          target(tok.ally);
          assert.equal(await cardFor(mine), '', 'only an ally targeted: the card is left open');
        } finally { dialogs.restore(); target(); }
      });

      it("every custom effect key the GM is offered does something, on a character and on a creature", async () => {
        const dead = [];
        for (const type of ['npc', 'character']) {
          const a = await fx.actor(`Keys ${type}`, type, type === 'character' ? { level: 5 } : {});
          const seen = () => ({ ...a.system._rollOptions?.(), defenses: Object.values(a.system.defenses).map((d) => d.value), speed: a.system.speed.value, reactions: a.system.reaction.max });
          for (const key of Object.keys(CONFIG.SACADIA.effectKeys)) {
            const [was, before] = [foundry.utils.getProperty(a, key), JSON.stringify(seen())];
            const [e] = await a.createEmbeddedDocuments('ActiveEffect', [{ name: key, system: { changes: [{ key, type: 'add', value: '2' }] } }]);
            const now = foundry.utils.getProperty(a, key);
            if (typeof was !== 'number' || now !== was + 2) dead.push(`${type} ${key}: ${was} → ${now}`);
            else if (/defense|speed|reactions/.test(key) && before === JSON.stringify(seen())) dead.push(`${type} ${key}: changes nothing on the sheet`);
            await e.delete();
          }
        }
        assert.equal(dead.join('\n'), '');
      });

      it("a custom effect made for an ability's targets: suggested keys, a button for the GM, on the hero, gone when its time is up", async () => {
        const npc = await fx.actor('Hexer', 'npc', {}, { prototypeToken: { actorLink: true, disposition: -1 } });
        const hero = await fx.actor('Hexed', 'character', { level: 5 }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const { scene, tok } = await arena(fx, [['npc', npc, 200, 200, -1], ['hero', hero, 400, 200, 1]]);
        const [hex] = await npc.createEmbeddedDocuments('Item', [{ name: 'Brittle Hex', type: 'ability' }]);
        await hex.sheet.render({ force: true });
        (await until(() => hex.sheet.element.querySelector('[data-action="createDoc"][data-for="targets"]'), { what: 'the button' })).click();
        const effect = await until(() => hex.effects.contents[0], { what: 'the effect' });
        const config = await until(() => effect.sheet.rendered && effect.sheet.element, { what: "Foundry's effect editor" });
        config.querySelector('[data-action="addChange"]').click();
        const key = await until(() => effect.sheet.element.querySelector('.changes .key input'), { what: 'a change' });
        assert.ok(effect.sheet.element.querySelector(`#${key.getAttribute('list')} option[value="system.bonuses.defense.pd"]`), 'the keys are suggested');
        await effect.sheet.close({ animate: false });
        await hex.sheet.close({ animate: false });
        await effect.update({ name: 'Brittle', system: { changes: [{ key: 'system.bonuses.defense.pd', type: 'add', value: '-2' }] } });
        const pd = hero.system.defenses.pd.value;
        assert.equal(npc.system.defenses.pd.value, 11, 'it does nothing to the creature that has the ability');

        const combat = fx.track(await Combat.create({ scene: scene.id, active: true })); // effects are timed by the active combat
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: tok.npc.id, sceneId: scene.id, actorId: npc.id, initiative: 20 }, { tokenId: tok.hero.id, sceneId: scene.id, actorId: hero.id, initiative: 10 }]);
        await combat.startCombat();
        await sleep(400);
        const dialogs = stubDialogs(autoAnswer);
        try {
          target(tok.hero);
          const since = Date.now();
          await npc.sheet.useAbility(hex);
          const note = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="giveEffect"/.test(m.content)), { what: "the GM's button" });
          assert.ok(note.whisper.length && note.whisper.every((id) => game.users.get(id).isGM), 'whispered to the GM');
          const button = new DOMParser().parseFromString(note.content, 'text/html').querySelector('[data-action="giveEffect"]');
          for (let i = 0; i < 2; i++) await onGiveEffect({ preventDefault() {}, currentTarget: button }); // twice: it doesn't double
          assert.equal(hero.effects.filter((e) => e.name === 'Brittle').length, 1);
          assert.equal(hero.system.defenses.pd.value, pd - 2);
          await combat.nextTurn();
          await combat.nextTurn(); // round 2
          await sleep(300);
          await combat.nextTurn();
          await until(() => hero.system.defenses.pd.value === pd && !hero.effects.some((e) => e.name === 'Brittle'), { timeout: 10000,
            what: `a round to run out (${hero.effects.map((e) => `${e.name} ${JSON.stringify(e.duration)}`)})` });
        } finally { dialogs.restore(); target(); }
      });

      it('two attacks in one ability each roll, hit and deal damage on their own', async () => {
        const npc = await fx.actor('Twin', 'npc', {}, { prototypeToken: { actorLink: true, disposition: -1 } });
        const mark = await fx.actor('Mark', 'npc', { health: { value: 90, max: 90 }, defenses: { ad: 0, pd: 0, td: 0, md: 0, dr: 0 } }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const { tok } = await arena(fx, [['npc', npc, 200, 200, -1], ['mark', mark, 300, 200, 1]]);
        const claw = { type: 'attack', attack: { category: 'melee', defense: 'pd', toHit: 30 }, damage: [{ count: '', formula: '5' }] };
        const [claws] = await npc.createEmbeddedDocuments('Item', [{ name: 'Two Claws', type: 'ability', system: { activities: [claw, claw] } }]);
        const dialogs = stubDialogs(autoAnswer);
        try {
          target(tok.mark);
          const since = Date.now();
          await npc.sheet.useAbility(claws);
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack && /class="(hit|miss)"/.test(m.content)), { timeout: 15000, what: 'the card' });
          await settle(since);
          assert.equal(card.rolls.filter((r) => r.dice.some((d) => d.faces === 20)).length, 2, 'two to-hit rolls');
          assert.equal((card.content.match(/class="hit"/g) ?? []).length, 2, 'two hits');
          const note = game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="applyHp"/.test(m.content));
          assert.equal((note.content.match(/dmg 5/g) ?? []).length, 2, 'damage for each');
        } finally { dialogs.restore(); target(); }
      });

      it('an aura: a zone attached to a creature goes where it goes, and acts at the start of a turn inside', async () => {
        const npc = await fx.actor('Furnace', 'npc', {}, { prototypeToken: { actorLink: true, disposition: -1 } });
        const hero = await fx.actor('Singed', 'character', { level: 5 }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const { scene, tok } = await arena(fx, [['npc', npc, 200, 200, -1], ['hero', hero, 1000, 200, 1]]);
        const [region] = await scene.createEmbeddedDocuments('Region', [{ name: 'Heat', shapes: [{ type: 'circle', x: 250, y: 250, radius: 250 }], attachment: { token: tok.npc.id },
          behaviors: [{ type: 'zone', name: 'Heat', system: { label: 'Heat', effect: { affects: 'friendly', damage: '1d4', damageType: 'fire', onEnter: false } } }] }]);
        const combat = fx.track(await Combat.create({ scene: scene.id, active: true }));
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: tok.npc.id, sceneId: scene.id, actorId: npc.id, initiative: 20 }, { tokenId: tok.hero.id, sceneId: scene.id, actorId: hero.id, initiative: 10 }]);
        await combat.startCombat();
        const hp = hero.system.health.value;
        await combat.nextTurn(); // the hero's turn, far away
        await sleep(900);
        assert.equal(hero.system.health.value, hp, 'out of reach');
        await combat.nextTurn();
        await tok.npc.move([{ x: 900, y: 200 }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
        await until(() => region.shapes[0].x > 800, { timeout: 10000, what: `the zone to follow (at ${region.shapes[0].x})` });
        await combat.nextTurn();
        await until(() => hero.system.health.value < hp, { timeout: 10000, what: 'the heat, at the start of the turn' });
        assert.equal(npc.system.health.value, npc.system.health.max, 'the creature itself is spared');
      });

      it('a trap drawn and filled in by hand springs on the side it names: damage, a check, and only once', async () => {
        const hero = await fx.actor('Walker', 'character', { level: 5 }, { prototypeToken: { actorLink: true, disposition: 1 } });
        const beast = await fx.actor('Beast', 'npc', { health: { value: 50, max: 50 } }, { prototypeToken: { actorLink: true, disposition: -1 } });
        const { scene, tok } = await arena(fx, [['hero', hero, 100, 100, 1], ['beast', beast, 100, 500, -1]]);
        const [region] = await scene.createEmbeddedDocuments('Region', [{ name: 'Spike Pit', shapes: [{ type: 'rectangle', x: 600, y: 0, width: 200, height: 800 }],
          behaviors: [{ type: 'zone', name: 'New' }] }]);
        const trap = region.behaviors.contents[0];
        await trap.sheet.render({ force: true });
        const form = await until(() => trap.sheet.element?.querySelector('[name="z.damage"]') && trap.sheet.element, { what: 'the trap editor' });
        const set = (name, v) => { const el = form.querySelector(`[name="${name}"]`); if (el.type === 'checkbox') el.checked = v; else el.value = v; };
        for (const [k, v] of Object.entries({ name: 'Spike Pit', 'z.affects': 'friendly', 'z.damage': '2d6', 'z.damageType': 'piercing', 'z.trait': 'finesse', 'z.dc': '16', 'z.avoid': 'always',
          'z.condition': 'pinned', 'z.level': '2', 'z.once': true, 'z.onTurnStart': false })) set(k, v);
        form.querySelector('footer button[type="submit"], button[type="submit"]').click();
        await until(() => trap.system.effect.damage === '2d6' && !trap.sheet.rendered, { what: 'the trap saved' });
        const since = Date.now();
        const walk = (t, x) => t.move([{ x, y: t.y }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
        await walk(tok.beast, 650);
        await sleep(1200);
        assert.equal(beast.system.health.value, 50, "it's for the players' side: the beast walks over it");
        const hp = hero.system.health.value;
        await walk(tok.hero, 650);
        await until(() => hero.system.health.value < hp, { timeout: 15000, what: 'the damage' });
        const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="rollSave"/.test(m.content)), { what: 'the check card' });
        assert.match(card.content, /data-trait="finesse" data-dc="16"/);
        assert.equal(card.speaker.alias, 'Spike Pit', 'the trap speaks for itself');
        await until(() => trap.disabled, { what: 'the trap to switch itself off' });
        // Rolling the check gives the Pin (a DC no one makes).
        const button = new DOMParser().parseFromString(card.content, 'text/html').querySelector('[data-action="rollSave"]');
        button.dataset.dc = '99';
        canvas.tokens.get(tok.hero.id).control({ releaseOthers: true });
        await until(() => canvas.tokens.controlled[0]?.id === tok.hero.id, { what: 'the hero selected' });
        await onSaveRoll({ preventDefault() {}, currentTarget: button });
        await until(() => hero.system.conditions.pinned.value > 0, { what: 'Pinned' });
      });

      it('a trap Region made by The Breach opens in its editor, and saving it untouched changes nothing', async () => {
        const scene = fx.track(await Scene.create({ name: '[Quench] Traps', width: 1000, height: 1000 }));
        const effect = { damage: '3d10', affects: 'enemies', onTurnStart: false };
        const [region] = await scene.createEmbeddedDocuments('Region', [{ name: 'Pit', shapes: [{ type: 'rectangle', x: 0, y: 0, width: 200, height: 200 }],
          behaviors: [{ type: 'zone', name: 'Pit', system: { label: 'Pit', effect } }] }]);
        const b = region.behaviors.contents[0];
        await b.sheet.render({ force: true });
        const form = await until(() => b.sheet.element, { what: 'the Region behavior editor' });
        const data = b.sheet._prepareSubmitData(new Event('submit'), form, new foundry.applications.ux.FormDataExtended(form));
        assert.deepEqual(b.clone(data, { keepId: true }).toObject().system.effect, effect);
        await b.sheet.close({ animate: false });
      });

      it('the GM Manual opens from its menu, and its compendium holds the Prep Tracker', async () => {
        const pack = game.packs.get('sacadia.gm-manual');
        const docs = await pack.getDocuments();
        assert.deepEqual(docs.map((d) => d.name).sort(), ['GM Prep Tracker', 'Sacadia GM Manual']);
        const manual = docs.find((d) => d.name === 'Sacadia GM Manual');
        const { type: Launcher, restricted } = game.settings.menus.get('sacadia.gmManual');
        assert.equal(restricted, true, "players don't get the menu");
        await new Launcher().render();
        const sheet = await until(() => [...foundry.applications.instances.values()].find((x) => x.document?.name === 'Sacadia GM Manual' && x.rendered), { what: 'the manual' });
        assert.equal(manual.pages.size, 8);
        assert.ok(manual.pages.contents.some((p) => /<pre[^>]*>Name: Mire Tyrant\nHuge Beast/.test(p.text.content)), 'the example can be copied');
        await sheet.close({ animate: false });
      });

      it('the Prep Check reads a scene and lists what isn\'t ready, changing nothing', async () => {
        const hero = await fx.actor('Stray', 'character', { level: 5 }); // placed Neutral below: a hero on no side
        const foe = await fx.actor('Ragged Imp', 'npc');
        await foe.createEmbeddedDocuments('Item', [
          { name: 'Wild Swing', type: 'ability', system: { activities: [{ type: 'attack', attack: { category: 'melee', defense: 'pd', toHit: null } }] } },
          { name: 'Menacing', type: 'ability', system: { tag: 'passive', activities: [] } },
        ]);
        const { scene } = await arena(fx, [['hero', hero, 200, 200, 0], ['foe', foe, 400, 200, 0]]); // both Neutral: no side set
        // A trap that rolls a check but names no DC, with no caster to lend one.
        await scene.createEmbeddedDocuments('Region', [{ name: 'Snare', shapes: [{ type: 'rectangle', x: 900, y: 0, width: 100, height: 1400 }],
          behaviors: [{ type: 'zone', name: 'Snare', system: { label: 'Snare', effect: { affects: 'all', check: { trait: 'finesse' } } } }] }]);

        const snapshot = () => JSON.stringify([hero.toObject(), foe.toObject(), ...scene.regions.map((r) => r.toObject())]);
        const before = snapshot();
        const app = await game.sacadia.prepCheck(scene);
        await until(() => app.rendered && app.element?.querySelector('.pc-findings'), { what: 'the Prep Check' });
        const text = app.element.textContent.replace(/\s+/g, ' ');
        assert.match(text, /Attacks with no to-hit[^]*Ragged Imp — Wild Swing/, 'the attack that would roll at +0');
        assert.match(text, /Enemies with no side set[^]*Ragged Imp/, 'the foe left Neutral');
        assert.match(text, /Heroes not on the players' side[^]*Stray \(Neutral\)/, 'the hero on no side');
        assert.match(text, /Traps with a check but no DC[^]*Snare/, 'the trap with nothing to roll against');
        assert.match(text, /Ragged Imp — Menacing/, 'the text-only ability it will run by hand');
        await app.close({ animate: false });
        assert.equal(snapshot(), before, 'the Prep Check changed nothing');
      });

      it('nothing logged an error', () => {
        assert.equal(errors.errors.filter((e) => !/AssertionError|timed out waiting/.test(e)).map((e) => e.slice(0, 300)).join('\n---\n'), '');
      });
    });
  }, { displayName: 'Sacadia: what a GM builds (editors, stat blocks, traps)' });

  /* Screenshots of the editors (QUENCH_SCREENSHOTS=<dir>), to look at them while working on them. */
  quench.registerBatch('sacadia.authoring.look', (context) => {
    const { describe, it, before, after } = context;
    describe('The editors, to look at', function () {
      this.timeout(120000);
      const fx = fixture();
      before(() => fx.start());
      after(() => fx.cleanup());
      it('screenshots the ability editor, the NPC sheet and the trap editor', async function () {
        if (!window.__quenchScreenshot) return this.skip();
        const shot = async (app, name, { tab, height = 940, width = 620 } = {}) => {
          await app.render({ force: true });
          await sleep(300);
          if (tab) app.changeTab(tab, 'primary');
          app.setPosition({ left: 30, top: 20, height, width });
          await sleep(600);
          await window.__quenchScreenshot(name);
          await app.close({ animate: false });
        };
        globalThis.quench?.app?.setPosition?.({ left: window.innerWidth - 260, top: window.innerHeight - 120, width: 250, height: 110 });
        const pack = game.packs.get('sacadia.adventures');
        const adventure = await pack.getDocument((await pack.getIndex()).find((e) => e.name === 'The Breach')._id);
        for (const [who, names] of [['Wanabbul the Vast', ['Bite', 'Stomp', 'Draining Aura', 'Trait Expertise']], ["The Weaver's Daughter", ['Rending Bite']], ['Grubnut', ['Pustule (Fumes)']]]) {
          const data = [...adventure.actors].find((a) => a.name === who).toObject();
          const npc = await fx.actor(who, 'npc', data.system, { items: data.items, img: data.img });
          for (const n of names) await shot(npc.items.getName(n).sheet, `ability-${n.replace(/\W+/g, '-').toLowerCase()}`, { tab: 'attributes' });
          if (who.startsWith('Wanabbul')) for (const tab of ['stats', 'abilities']) await shot(npc.sheet, `npc-${tab}`, { tab, width: 820 });
        }
        // The GM Manual, a page at a time, and the report after a paste.
        ui.notifications.clear?.();
        const { openManual } = await import('../helpers/manual.mjs');
        for (const page of ['Start Here', 'Building an Enemy', 'Enemy Abilities', 'Custom Effects']) {
          await openManual(page, { gm: true });
          const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.document?.name === 'Sacadia GM Manual' && x.rendered), { what: 'the manual' });
          app.setPosition({ left: 30, top: 20, width: 1000, height: 940 });
          await sleep(900);
          await window.__quenchScreenshot(`manual-${page.replace(/\W+/g, '-').toLowerCase()}`);
          await app.close({ animate: false });
        }
        const pasted = await fx.actor('Pasted', 'npc');
        await pasted.sheet.render({ force: true });
        (await until(() => pasted.sheet.element.querySelector('[data-action="pasteStatBlock"]'), { what: 'the button' })).click();
        const box = await until(() => document.querySelector('textarea[name="block"]'), { what: 'the paste box' });
        box.value = BLOCK;
        box.closest('dialog, .application').querySelector('button[data-action="import"]').click();
        await until(() => document.querySelector('.statblock-report'), { what: 'the report' });
        await sleep(500);
        await window.__quenchScreenshot('paste-report');
        document.querySelector('.statblock-report').closest('dialog, .application').querySelector('button[data-action="ok"]').click();
        await pasted.sheet.close({ animate: false });
        const scene = fx.track(await Scene.create({ name: '[Quench] Traps', width: 1000, height: 1000 }));
        const [region] = await scene.createEmbeddedDocuments('Region', [{ name: 'Pit', shapes: [{ type: 'rectangle', x: 0, y: 0, width: 200, height: 200 }],
          behaviors: [{ type: 'zone', name: 'Pit', system: { label: 'Pit', effect: { damage: '3d10', affects: 'enemies', onTurnStart: false } } }] }]);
        await shot(region.behaviors.contents[0].sheet, 'trap', { height: 'auto', width: 560 });
      });
    });
  }, { displayName: 'Sacadia: the editors, to look at (screenshots)', preSelected: false });
}
