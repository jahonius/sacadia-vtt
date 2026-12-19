/**
 * The Adventure compendium (`sacadia.adventures`): import The Breach into the test world and check what a GM gets —
 * the pregens' derived numbers, the demons, the scene with its Regions (the pit trap springs), and attacks rolling the
 * stat-block numbers. Everything imported is deleted afterwards.
 */
import { until, settle, stubDialogs, autoAnswer, fixture, target, recordErrors, sleep, scrollingTextDone } from './support.mjs';
import { staleItems } from '../helpers/refresh.mjs';
import { reconcileProfessionGrants } from '../rules/world.mjs';
import { reconcileIdentityGrants } from '../rules/identity.mjs';
import { conditionImmune } from '../helpers/conditions.mjs';
import { resetActionEconomy } from '../rules/turn.mjs';
import { TravelLedger } from '../apps/travel-ledger.mjs';
import { pxPerHex, pathLength, pointAt } from '../helpers/travel.mjs';

/** The to-hit roll (the one with a d20) and the damage roll on an attack card. */
function cardRolls(message) {
  const rolls = message.rolls ?? [];
  const d20 = (r) => r.dice.some((d) => d.faces === 20);
  return { toHit: rolls.find(d20), damage: rolls.find((r) => !d20(r)) };
}
/** A roll's flat part: its total less its dice. */
const flat = (roll) => roll.total - roll.dice.reduce((t, d) => t + d.total, 0);

/** Save a screenshot when the runner was started with QUENCH_SCREENSHOTS (the Quench window tucked away meanwhile). */
async function shot(name) {
  if (!window.__quenchScreenshot) return;
  const app = globalThis.quench?.app;
  const pos = app?.position ? { ...app.position } : null;
  app?.setPosition?.({ left: window.innerWidth - 260, top: window.innerHeight - 120, width: 250, height: 110 });
  await sleep(900);
  await window.__quenchScreenshot(name);
  if (pos) app.setPosition(pos);
}

export function registerAdventure(quench) {
  quench.registerBatch('sacadia.adventure', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('The Breach (Adventure compendium)', function () {
      this.timeout(90000);
      const fx = fixture();
      let adventure, created, scene, stub, errors, prior;
      const actor = (name) => game.actors.find((a) => a.name === name && created.Actor.some((c) => c.id === a.id));
      const tokenOf = (name) => scene.tokens.find((t) => t.name === name);
      // Map pixels → canvas coordinates (the scene's padding offsets the map), and a scripted move that ignores walls
      // (v14 constrains even a GM's token update by the walls in its path).
      const at = (x, y) => ({ x: scene.dimensions.sceneX + x, y: scene.dimensions.sceneY + y });
      const moveTo = (t, x, y, extra = {}) => t.move([{ ...at(x, y), ...extra }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
      // Wait out a walk's animation and the scrolling text it set off on the way, so the next redraw or the cleanup
      // doesn't tear the canvas down under the text.
      const textPlayed = async (t) => {
        await canvas.tokens.get(t.id)?.movementAnimationPromise;
        await scrollingTextDone();
      };
      // A move the way a player drags one: the walls apply.
      const walk = (t, x, y) => t.move([at(x, y)], { constrainOptions: { ignoreCost: true } });
      // Walk there and wait to arrive: a move resolves while the token is still on its way (it's split where it crosses
      // a Region), so this waits for its position.
      const walkTo = async (t, x, y, what) => {
        const to = at(x, y);
        await walk(t, x, y);
        await until(() => t.x === to.x && t.y === to.y, { timeout: 10000, what })
          .catch(() => assert.fail(`${what}: stopped at ${t.x - scene.dimensions.sceneX},${t.y - scene.dimensions.sceneY}`));
      };
      // A Change Level: Foundry follows the token to its new level by redrawing the canvas, and a move made during the
      // redraw is cut short. Call this before the move that changes level, and await what it returns after.
      const levelChange = (t, level) => {
        const redrawn = new Promise((resolve) => Hooks.once('canvasReady', resolve));
        return async () => {
          await Promise.race([redrawn, sleep(15000)]);
          await until(() => t.level === level.id && canvas.level?.id === level.id && canvas.ready && !canvas.loading && canvas.tokens.get(t.id),
            { timeout: 15000, step: 200, what: `${t.name} on the ${level.name} level` });
        };
      };
      // View a level and wait for the canvas to redraw with every token on it.
      const viewLevel = async (level) => {
        if (canvas.level?.id !== level.id) await scrollingTextDone();
        const missing = () => scene.tokens.filter((t) => !canvas.tokens.get(t.id)).map((t) => `${t.name}@${t.level === level.id ? 'here' : 'other'}`);
        try {
          // Scene#view does nothing while the canvas is still loading (a level change from a move may be drawing): retry.
          await until(async () => {
            if (canvas.ready && !canvas.loading && canvas.level?.id !== level.id) await scene.view({ level: level.id });
            return canvas.ready && canvas.level?.id === level.id && !missing().length;
          }, { timeout: 20000, step: 200, what: 'the canvas' });
        } catch {
          throw new Error(`the ${level.name} level never finished drawing: view ${canvas.level?.id === level.id}, ready ${canvas.ready}, missing ${missing().join(', ')}`);
        }
      };

      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs(autoAnswer);
        const pack = game.packs.get('sacadia.adventures');
        const entry = (await pack.getIndex()).find((e) => e.name === 'The Breach');
        adventure = await pack.getDocument(entry._id);
        // What Augur: Nexus makes of the adventure (when it's active) goes with the rest.
        prior = { folders: new Set(game.folders.map((f) => f.id)), journal: new Set(game.journal.map((j) => j.id)) };
        // Track folders first so cleanup (which goes in reverse) removes their contents before them.
        ({ created } = await adventure.import({ dialog: false }));
        for (const d of created.Folder ?? []) fx.track(d);
        for (const [name, docs] of Object.entries(created)) if (name !== 'Folder') docs.forEach((d) => fx.track(d));
        scene = created.Scene.find((s) => s.flags.sacadia?.breach);
        await game.sacadia.fileInNexus(); // importing started it: wait for it
      });
      after(async () => {
        stub?.restore();
        errors?.stop();
        for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
        await fx.cleanup();
      });

      it('imports every document it holds, keeping their ids', async () => {
        for (const [field, name] of [['actors', 'Actor'], ['items', 'Item'], ['journal', 'JournalEntry'], ['scenes', 'Scene'], ['tables', 'RollTable'], ['macros', 'Macro'], ['combats', 'Combat'], ['folders', 'Folder']]) {
          assert.equal(created[name]?.length ?? 0, adventure[field].size, field);
        }
        for (const a of adventure.actors) assert.ok(game.actors.get(a._id), `${a.name} keeps its id`);
        assert.deepEqual(errors.errors, []);
      });

      it('the pregens derive their v1.2 numbers', async () => {
        const expect = {
          Selthimor: { hp: 61, pd: 16, speed: 30 },
          Chunrudar: { hp: 55, pd: 16, speed: 30 },
          Honnasusara: { hp: 65, pd: 24, md: 12, speed: 25, pool: ['call', 6] },
          Manchuthara: { hp: 50, pd: 11, ad: 15, speed: 30, pool: ['trickshot', 6] },
        };
        for (const [name, e] of Object.entries(expect)) {
          const s = actor(name).system;
          assert.equal(s.health.max, e.hp, `${name} HP`);
          assert.equal(s.health.value, e.hp, `${name} starts at full HP`);
          assert.equal(s.defenses.pd.value, e.pd, `${name} PD`);
          if (e.ad) assert.equal(s.defenses.ad.value, e.ad, `${name} AD`);
          if (e.md) assert.equal(s.defenses.md.value, e.md, `${name} MD`);
          assert.equal(s.itemSlots.overburdened, false, `${name} fits in their item slots`);
          assert.equal(s.speed.value, e.speed, `${name} speed`);
          assert.equal(s.checkDc.primary, 15, `${name} Check DC`);
          assert.equal(s.ap.max, 3, `${name} AP`);
          assert.equal(s.lorePoints.max, 1, `${name} Lore`);
          assert.equal(s.csp.spent, 34, `${name} CSP spent`);
          assert.equal(s.csp.max, 34, `${name} CSP budget`);
          if (e.pool) assert.equal(s.classPools[e.pool[0]].max, e.pool[1], `${name} ${e.pool[0]} pool`);
        }
      });

      it('the pregens get the basic actions on import, and their compendium items are current', async () => {
        for (const name of ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara']) {
          const a = actor(name);
          await until(() => a.items.some((i) => i.flags?.sacadia?.catalogId === 'basic_block'), { what: `${name}'s basic actions` });
          assert.deepEqual((await staleItems(a)).map((i) => i.name), [], `${name} has no out-of-date items`);
          // They arrive with what their Heritage, ancestry and Tianqi culture grant: nothing to add or take away.
          assert.equal(await reconcileIdentityGrants(a), false, `${name}'s heritage, ancestry and culture grants`);
        }
        assert.equal(actor('Selthimor').system.typedDr.water, 3, 'Sylnfolk of the mist: Elemental Resistance to Water');
      });

      it('the demons carry their stat blocks: speed, size, rendable hide, immunities, trait advantage', () => {
        const w = actor('Wanabbul the Vast');
        assert.equal(w.system.speed.value, 20);
        assert.equal(w.system.size, 'gigantic');
        assert.equal(w.system.defenses.pd.value, 19);
        assert.equal(w.system.checkDc, 17);
        assert.ok(w.items.some((i) => i.type === 'armor' && i.system.defenses.pd === 3 && i.system.equipped), 'Demonic Hide (3 rendable PD)');
        const g = actor('Grubnut');
        assert.ok(conditionImmune(g, 'fatigue'), 'Grubnut is immune to Fatigue');
        assert.ok(conditionImmune(g, 'prone'), 'Grubnut is immune to Prone');
        const c = actor('Csenorras the Manyworm');
        assert.ok(conditionImmune(c, 'pinned'), 'Csenorras is immune to Pin');
        assert.equal(w.system.checkAdvantage.power, 3, '3X on Power checks');
        assert.equal(w.items.getName('Bite').system.activities[0].attack.toHit, 12, 'Bite prints +12');
      });

      it('the journals render with every link resolved and every image loaded', async () => {
        for (const entry of created.JournalEntry) {
          for (const page of entry.pages) {
            const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(page.text.content, { relativeTo: page });
            const doc = new DOMParser().parseFromString(html, 'text/html');
            assert.equal(doc.querySelectorAll('a.content-link.broken').length, 0, `${entry.name} / ${page.name}: broken links`);
            for (const img of doc.querySelectorAll('img')) {
              const ok = await new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i.naturalWidth > 0); i.onerror = () => resolve(false); i.src = img.getAttribute('src'); });
              assert.ok(ok, `${entry.name} / ${page.name}: ${img.getAttribute('src')}`);
            }
          }
          await entry.sheet.render(true);
          await until(() => entry.sheet.rendered, { what: `${entry.name} sheet` });
          await entry.sheet.close();
        }
        for (const name of ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara', 'Wanabbul the Vast']) {
          const a = actor(name);
          await a.sheet.render(true);
          await until(() => a.sheet.rendered, { what: `${name}'s sheet` });
          await a.sheet.close();
        }
        assert.deepEqual(errors.errors, []);
      });

      it('the Prep Check finds nothing to fix on either map (but players with no hero yet)', async () => {
        for (const s of created.Scene) {
          const app = await game.sacadia.prepCheck(s);
          await until(() => app.rendered && app.element?.querySelector('.prep-check'), { what: 'the Prep Check' });
          const warned = [...app.element.querySelectorAll('.pc-finding.warn')].map((f) => f.querySelector('b').textContent.trim());
          assert.deepEqual(warned.filter((title) => title !== 'Players with no character'), [], s.name);
          await app.close({ animate: false });
        }
      });

      it('the scene opens with its tokens linked and the defenders on the wall have Height', async () => {
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id, { timeout: 30000, what: 'the canvas' });
        assert.equal(scene.tokens.size, adventure.scenes.find((s) => s.flags.sacadia?.breach).tokens.size);
        for (const t of scene.tokens) assert.ok(t.actor, `${t.name} has its actor`);
        for (const name of ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara']) {
          assert.ok(actor(name).statuses.has('height'), `${name} starts with Height`);
          assert.ok(tokenOf(name).actorLink, `${name}'s token is linked`);
        }
        assert.equal(scene.regions.size, 8);
        assert.ok(scene.firstLevel?.background?.src?.endsWith('map.webp'), 'the map is the background');
      });

      it("Chuni's Wall has two levels: the defenders and the wall engines 40ft up on the Wall Top, the rest on the Ground", async () => {
        assert.equal(scene.levels.size, 2);
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        const ground = scene.levels.find((l) => l.name === 'Ground');
        for (const name of ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara', 'Wall Ballista']) {
          assert.equal(tokenOf(name).level, top.id, `${name} is on the Wall Top`);
          assert.equal(tokenOf(name).elevation, 40, `${name} stands 40ft up`);
        }
        assert.equal(tokenOf('Wanabbul the Vast').level, ground.id);
        assert.ok(scene.walls.some((w) => w.door && w.ds === CONST.WALL_DOOR_STATES.LOCKED), 'the front gate is locked');
        await canvas.animatePan({ ...at(1000, 1600), scale: 0.32, duration: 0 });
        await viewLevel(top);
        await shot('breach-1-gm-wall-top');
        canvas.walls.activate();
        await shot('breach-1b-walls-wall-top');
        await viewLevel(ground);
        canvas.walls.activate();
        await shot('breach-2b-walls-ground');
        canvas.tokens.activate();
        await shot('breach-2-gm-ground');
      });

      it('the night: fog north of the wall, glyphs, torches and lanterns, and the fight staged in the Combat Tracker', async () => {
        assert.equal(scene.weather, 'fog');
        assert.ok(scene.regions.some((r) => r.behaviors.some((b) => b.type === 'suppressWeather')), 'the fog lifts south of the wall');
        assert.ok(scene.lights.size >= 15, 'the lights');
        assert.ok(scene.environment.darknessLevel >= 0.7, 'night');
        const combat = game.combats.find((c) => c.scene?.id === scene.id);
        assert.ok(combat, 'the combat');
        assert.deepEqual(combat.turns.map((t) => t.name), ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara', 'Wanabbul the Vast']);
        assert.equal(combat.round, 0, 'not started');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        await viewLevel(top);
        await canvas.animatePan({ ...at(1000, 1500), scale: 0.45, duration: 0 });
        await shot('breach-6-night-gm');
        canvas.tokens.get(tokenOf('Honnasusara').id).control({ releaseOthers: true });
        await shot('breach-7-night-honnasusara');
        canvas.tokens.releaseAll();
        await canvas.animatePan({ ...at(1000, 1600), scale: 0.32, duration: 0 });
      });

      it('the glyph by the gate lights the wall face but not the passage under the walkway', async () => {
        await viewLevel(scene.levels.find((l) => l.name === 'Ground'));
        const glyph = scene.lights.find((l) => l.name === 'Glyph' && l.x === at(1000, 0).x);
        const shape = await until(() => canvas.lighting.get(glyph.id)?.lightSource?.shape, { what: 'the glyph light' });
        assert.ok(shape.contains(...Object.values(at(1000, 1500))), 'in front of the wall');
        assert.ok(!shape.contains(...Object.values(at(1000, 1650))), 'in the gate passage');
      });

      it('line of sight: from where they start on the wall top, each defender sees Wanabbul and a demon at the foot of the wall', async () => {
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        await viewLevel(top);
        // A Weaverspool waits at the front gate. A point can't stand in for it: a bare point is tested on the viewed
        // level, while a token is tested across the levels.
        const spool = actor('Weaverspool');
        const [gate] = await scene.createEmbeddedDocuments('Token', [(await spool.getTokenDocument({ ...at(1100, 1485), level: ground.id, elevation: 0 })).toObject()]);
        try {
          const demons = [tokenOf('Wanabbul the Vast'), gate];
          await until(() => demons.every((d) => canvas.tokens.get(d.id)), { what: 'the demons on the canvas' });
          for (const name of ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara']) {
            canvas.tokens.get(tokenOf(name).id).control({ releaseOthers: true });
            await until(() => demons.every((d) => canvas.tokens.get(d.id).isVisible), { timeout: 10000,
              what: `${name} to see ${demons.filter((d) => !canvas.tokens.get(d.id).isVisible).map((d) => d.name).join(' and ')}` });
          }
          await shot('breach-4-wall-top-vision');
        } finally {
          canvas.tokens.releaseAll();
          await gate.delete();
        }
      });

      it("line of sight: from the wall's edges, Chunrudar sees a demon anywhere along the foot of the wall", async function () {
        this.timeout(240000);
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        const c = tokenOf('Chunrudar');
        await viewLevel(top);
        // Chunrudar on the tower top's corners and the walkway's north edge; a small demon in the square outside the
        // wall's foot, west to east, and beside the tower (map px, top-left corners).
        const posts = [[175, 625], [505, 625], [505, 980], [0, 1625], [600, 1625], [1300, 1625], [1740, 1625]];
        const spots = [[0, 1485], [700, 1485], [1100, 1485], [1500, 1485], [1700, 1485], [700, 900], [0, 900]];
        const spool = actor('Weaverspool');
        const blind = [];
        try {
          for (const [x, y] of posts) {
            await moveTo(c, x, y, { level: top.id, elevation: 40 });
            canvas.tokens.get(c.id).control({ releaseOthers: true });
            for (const [sx, sy] of spots) {
              const [d] = await scene.createEmbeddedDocuments('Token', [(await spool.getTokenDocument({ ...at(sx, sy), level: ground.id, elevation: 0 })).toObject()]);
              const seen = await until(() => canvas.tokens.get(d.id)?.isVisible, { timeout: 3000, what: 'sight' }).catch(() => false);
              if (!seen) blind.push(`from ${x},${y} to ${sx},${sy}`);
              await d.delete();
            }
          }
        } finally {
          canvas.tokens.releaseAll();
          await moveTo(c, 400, 900, { level: top.id, elevation: 40 });
        }
        assert.deepEqual(blind, [], 'Chunrudar can\'t see the demon');
      });

      it('line of sight: from the ground the wall hides the north and the defenders on top of it', async () => {
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        const selthimor = tokenOf('Selthimor');
        // Selthimor goes down to the camp south of the wall.
        await moveTo(selthimor, 1100, 2600, { level: ground.id, elevation: 0 });
        await viewLevel(ground);
        canvas.tokens.get(selthimor.id).control({ releaseOthers: true });
        await sleep(500);
        const north = { ...at(1150, 900), elevation: 0 };
        const camp = { ...at(1150, 2800), elevation: 0 };
        // Perception catches up a moment after the token is controlled.
        await until(() => canvas.visibility.testVisibility(camp, { tolerance: 0 }) && !canvas.visibility.testVisibility(north, { tolerance: 0 })
          && !canvas.tokens.get(tokenOf('Wanabbul the Vast').id).isVisible && !canvas.tokens.get(tokenOf('Honnasusara').id).isVisible,
          { timeout: 10000, what: 'his line of sight: the camp in view, the wall hiding the north, Wanabbul, and Honnasusara on top of it' });
        await shot('breach-3-ground-vision');
        canvas.tokens.releaseAll();
        // Back to the tower top, viewed from the Wall Top.
        await viewLevel(top);
        await moveTo(selthimor, 200, 600, { level: top.id, elevation: 40 });
      });

      it('the Wall Top zone takes Height away off the wall and gives it back on it', async () => {
        const m = actor('Manchuthara');
        const t = tokenOf('Manchuthara');
        await moveTo(t, 1200, 2300); // off the walkway (still on the Wall Top level, clear of the stairs)
        await until(() => !m.statuses.has('height'), { timeout: 15000, what: 'Height to go' });
        await moveTo(t, 1700, 1700);
        await until(() => m.statuses.has('height'), { timeout: 15000, what: 'Height to come back' });
      });

      it('the stairs and the hay take a token between the levels (Change Level regions)', async () => {
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        // Answer Foundry's "change level?" prompt the way a player would: yes, to the other level, keeping the movement.
        stub.restore();
        const asked = [];
        stub = stubDialogs((kind, o) => {
          if (kind !== 'confirm' || !/name="level"/.test(o?.content?.outerHTML ?? o?.content ?? '')) return autoAnswer(kind, o);
          asked.push(o);
          const t = canvas.tokens.controlled[0]?.document;
          return { level: t?.level === top.id ? ground.id : top.id, action: t?.movementAction ?? 'walk' };
        });
        try {
          await viewLevel(top);
          const h = tokenOf('Honnasusara');
          canvas.tokens.get(h.id).control({ releaseOthers: true });
          await moveTo(h, 1650, 1700); // the walkway, at the stair head
          const down = levelChange(h, ground);
          await walk(h, 1650, 2400); // down the stairs: the level change stops her at their foot
          await down();
          assert.equal(asked.length, 1, 'the stairs asked once');
          // She lands at the foot of the stairs, not shut inside the wall: she walks off into the camp, and back up.
          await walkTo(h, 1650, 2700, 'off the stairs into the camp');
          const up = levelChange(h, top);
          await walk(h, 1650, 2400);
          await up();
          assert.equal(asked.length, 2, 'the foot of the stairs asked once');
          await walkTo(h, 1650, 1700, 'up the stairs onto the walkway');

          const m = tokenOf('Manchuthara');
          await viewLevel(top);
          canvas.tokens.get(m.id).control({ releaseOthers: true });
          await m.update({ movementAction: 'jump' });
          await moveTo(m, 1450, 2100, { action: 'jump' }); // off the wall, over the hay
          await until(() => m.level === ground.id, { timeout: 15000, what: 'Manchuthara into the hay' });
          assert.equal(asked.length, 3, 'the hay asked once');
        } finally {
          stub.restore();
          stub = stubDialogs(autoAnswer);
          canvas.tokens.releaseAll();
        }
        // Back to their posts for the tests after.
        await tokenOf('Manchuthara').update({ movementAction: 'walk' });
        await moveTo(tokenOf('Manchuthara'), 1700, 1700, { level: top.id, elevation: 40 });
        await moveTo(tokenOf('Honnasusara'), 700, 1700, { level: top.id, elevation: 40 });
      });

      it('Wanabbul bites at 1D20+12 and the Wall Ballista fires at 1D20+8 for 8D10', async () => {
        const w = actor('Wanabbul the Vast');
        await viewLevel(scene.levels.find((l) => l.name === 'Ground'));
        target(tokenOf('Selthimor'));
        await until(() => game.user.targets.size === 1, { what: 'Selthimor targeted' });
        let since = Date.now();
        await w.sheet.useAbility(w.items.find((i) => i.name === 'Bite'));
        let card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack), { timeout: 15000, what: 'the Bite card' });
        assert.equal(flat(cardRolls(card).toHit), 12, 'Bite to-hit');
        await settle(since);
        await resetActionEconomy(w);

        const b = actor('Wall Ballista');
        target(tokenOf('Wanabbul the Vast'));
        await until(() => game.user.targets.size === 1, { what: 'Wanabbul targeted' });
        since = Date.now();
        await b.sheet.useAbility(b.items.find((i) => i.name === 'Fire the Ballista'));
        card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack), { timeout: 15000, what: 'the ballista card' });
        const { toHit, damage } = cardRolls(card);
        assert.equal(flat(toHit), 8, 'ballista to-hit');
        assert.equal(damage.dice[0].number, 8);
        assert.equal(damage.dice[0].faces, 10);
        await settle(since);
      });

      it("the pregens' weapons roll their v1.2 numbers (Bigger Stones, divine weapon, Fist Mastery)", async () => {
        await viewLevel(scene.levels.find((l) => l.name === 'Ground'));
        const roll = async (name, attackName) => {
          const a = actor(name);
          target(tokenOf('Wanabbul the Vast'));
          await until(() => game.user.targets.size === 1, { what: 'Wanabbul targeted' });
          const since = Date.now();
          await a.sheet.useAbility(a.items.find((i) => i.name === attackName));
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.attack), { timeout: 15000, what: `${attackName}` });
          await settle(since);
          await resetActionEconomy(a);
          return cardRolls(card);
        };
        // Manchuthara: crossbow 1D4 → 1D8 (Bigger Stones ×2) → 1D10 (Charging, p.184: Height's 1X advantage is one dice
        // type), +5 to-hit (the advantage doesn't change the flat part).
        let r = await roll('Manchuthara', 'Crossbow Attack');
        assert.equal(r.damage.dice[0].faces, 10, 'Bigger Stones twice, and a dice type charged by Height');
        assert.equal(flat(r.toHit), 5, 'crossbow to-hit');
        // Chunrudar: Greatsword 1D10 + Power 2 + Fate 2 (Fated Strike) + 1 (Heavy Weapons Mastery), +6 to-hit.
        r = await roll('Chunrudar', 'Greatsword Attack');
        assert.equal(r.damage.dice[0].faces, 10);
        assert.equal(flat(r.damage), 5, 'greatsword damage bonus');
        assert.equal(flat(r.toHit), 6, 'greatsword to-hit');
        // Selthimor: fists 1D4 → 1D6 (Strong Fists) + Power 2 + 1 (Gutwrenching Strike), +6 to-hit (Fist Mastery).
        r = await roll('Selthimor', 'Fist Wraps Attack');
        assert.equal(r.damage.dice[0].faces, 6, 'Strong Fists');
        assert.equal(flat(r.toHit), 6, 'fist to-hit');
      });

      it('"A shape looms out of the mist…" shows when Wanabbul first walks through the fog line, from the wall top and from the ground, then switches itself off', async () => {
        const w = tokenOf('Wanabbul the Vast');
        const fogLine = scene.regions.find((r) => r.name === 'The Fog Line');
        const text = fogLine.behaviors.find((b) => b.type === 'displayScrollingText');
        assert.notOk(text.disabled, 'armed before');
        assert.deepEqual([...fogLine.tokens].map((t) => t.name), [], 'no one on the tower stands in it');
        errors.clear();
        for (const name of ['Wall Top', 'Ground']) {
          await viewLevel(scene.levels.find((l) => l.name === name));
          const shown = [];
          const draw = canvas.interface.createScrollingText;
          canvas.interface.createScrollingText = function(origin, content, ...rest) { shown.push(content); return draw.call(this, origin, content, ...rest); };
          try {
            await moveTo(w, 800, 800); // south through the fog line (map rows 5–6)
            await until(() => text.disabled, { timeout: 15000, what: 'the text to switch off after he leaves the fog line' });
            await textPlayed(w);
          } finally { delete canvas.interface.createScrollingText; }
          assert.equal(shown.filter((t) => t === text.system.text).length, 1, `seen from the ${name}`);
          await moveTo(w, 800, 0); // back to the start: switched off, so nothing plays
          await textPlayed(w);
          await text.update({ disabled: false });
        }
        // As the rest of the run expects: south of the mist, the text spent.
        await moveTo(w, 800, 800);
        await until(() => text.disabled, { timeout: 15000, what: 'the text to switch off again' });
        await textPlayed(w);
        assert.deepEqual(errors.errors.filter((e) => /includedInLevel/.test(e)), [], 'no core "once" error');
      });

      it('the Breach macro smashes a hole as wide as the demon and cuts the wall top in two', async () => {
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        const w = tokenOf('Wanabbul the Vast');
        await viewLevel(ground);
        const macro = game.macros.find((x) => x.name === "Breach Chuni's Wall");
        const repair = game.macros.find((x) => x.name === "Repair Chuni's Wall");
        // Only Wanabbul, and only at the wall.
        const before = scene.walls.size;
        const whole = scene.walls.map((x) => JSON.stringify(x.toObject())).sort();
        // (With a hero selected the canvas shows only what they see, and what they can't see can't be selected: let go first.)
        const select = async (t) => {
          canvas.tokens.releaseAll();
          await until(() => canvas.tokens.get(t.id)?.control({ releaseOthers: true }) && canvas.tokens.controlled[0]?.document === t, { what: `${t.name} to be selected` });
        };
        const refuses = async (t, why) => {
          await select(t);
          const n = game.messages.size;
          const warned = [];
          const warn = ui.notifications.warn;
          ui.notifications.warn = function(text, ...rest) { warned.push(text); return warn.call(this, text, ...rest); };
          try { await macro.execute(); } finally { delete ui.notifications.warn; }
          await sleep(300);
          assert.deepEqual([scene.walls.size, game.messages.size], [before, n], `${t.name}: nothing happens`);
          assert.match(warned[0] ?? '', why);
        };
        await refuses(tokenOf('Manchuthara'), /only he can breach/);
        const arrive = (y) => until(() => w.y === at(0, y).y, { timeout: 10000, what: `Wanabbul to reach row ${y / 100}` });
        await moveTo(w, 800, 800); // 14ft short of it
        await arrive(800);
        await refuses(w, /isn't at the wall yet/);
        await moveTo(w, 800, 1000); // at its foot
        await arrive(1000);
        await select(w);
        const [x0, x1] = [at(800, 0).x, at(1300, 0).x];
        const [north, south] = [at(0, 1585).y, at(0, 1915).y];
        const span = (wall) => Math.min(wall.c[0], wall.c[2]) >= x0 && Math.max(wall.c[0], wall.c[2]) <= x1;
        const faces = () => scene.walls.filter((x) => x.levels.has(ground.id) && span(x) && x.c[1] === x.c[3]);
        assert.ok(faces().length > 0, 'the faces are there before');
        // Honnasusara stands on the stretch that comes down; Manchuthara, east of it, doesn't.
        const honna = tokenOf('Honnasusara');
        const manchu = tokenOf('Manchuthara');
        const post = at(1000, 1700);
        await moveTo(honna, 1000, 1700, { level: top.id, elevation: 40 });
        await until(() => honna._source.x === post.x && honna._source.level === top.id && honna.actor.statuses.has('height'), { timeout: 10000, what: 'Honnasusara on the stretch, with Height' });
        await honna.actor.update({ 'system.health.value': honna.actor.system.health.max });
        const hp = honna.actor.system.health.value;
        assert.equal(game.sacadia.fallFormula(honna.actor, 40), '16d6', "the book's dice for a Medium hero falling 40ft");
        assert.equal(game.sacadia.fallFormula(w.actor, 40), '32d10', 'and for a Gigantic monster: 2D6 a step, two dice types up');
        const said = game.messages.size;
        const asked = stub.calls.length;
        await macro.execute();
        await until(() => !faces().some((x) => [north, south].includes(x.c[1])), { what: 'the faces in the hole to go' });
        // She was listed with her dice, and comes down with the wall: on the Ground, Prone, hurt, her Height gone.
        assert.deepEqual(stub.calls.slice(asked).map((c) => c.title), ['The wall comes down'], 'the Gamemaster is shown who falls');
        await until(() => honna._source.level === ground.id && honna.actor.statuses.has('prone') && honna.actor.system.health.value < hp
          && !honna.actor.statuses.has('height'), { timeout: 15000, what: 'Honnasusara to fall with the wall' });
        assert.deepEqual([honna._source.x, honna._source.y, honna._source.elevation], [post.x, post.y, 0], 'straight down');
        assert.deepEqual([manchu._source.level, manchu._source.elevation], [top.id, 40], 'Manchuthara stays on the wall top');
        const lost = hp - honna.actor.system.health.value;
        const fell = scene.getFlag('sacadia', 'breached')?.at(-1)?.fell;
        assert.deepEqual(fell?.map((f) => [f.id, f.damage, f.prone]), [[honna.id, lost, true]], 'the scene keeps who fell and what it cost');
        const cards = game.messages.contents.slice(said);
        assert.ok(cards.some((m) => /A 40ft fall/.test(m.content) && m.rolls[0]?.formula === '16d6'), 'the fall is rolled on a card: 16D6');
        assert.ok(cards.some((m) => /Honnasusara<\/strong> comes down with it/.test(m.content)), 'and the breach says who fell');
        assert.notOk(scene.walls.some((x) => x.door), 'the gate in the hole is smashed');
        for (const x of [x0, x1]) {
          assert.ok(scene.walls.some((v) => v.levels.has(ground.id) && v.c[0] === x && v.c[2] === x), `the hole's side at ${x} (Ground)`);
          assert.ok(scene.walls.some((v) => v.levels.has(top.id) && v.c[0] === x && v.c[2] === x), `the walkway cut at ${x} (Wall Top)`);
        }
        await shot('breach-5-after-breach');
        // Repair puts back exactly what the breach took (the gate too), and the wall can be breached again.
        assert.equal(scene.getFlag('sacadia', 'breached')?.length, 1, 'the scene keeps what the breach changed');
        await repair.execute();
        await until(() => !scene.getFlag('sacadia', 'breached')?.length && scene.walls.size === before, { what: 'the wall to be repaired' });
        assert.deepEqual(scene.walls.map((x) => JSON.stringify(x.toObject())).sort(), whole, 'every piece is back as it was');
        assert.ok(scene.walls.some((x) => x.door), 'the gate is back');
        // And her with it: back on the wall top, whole and standing.
        await until(() => honna._source.level === top.id && honna.actor.system.health.value === hp && !honna.actor.statuses.has('prone'),
          { timeout: 15000, what: 'the fall to be undone' });
        assert.deepEqual([honna._source.x, honna._source.y, honna._source.elevation], [post.x, post.y, 40]);
        // Back to her post, clear of the stretch: the second breach has nobody to ask about.
        await moveTo(honna, 700, 1700, { level: top.id, elevation: 40 });
        await until(() => honna._source.x === at(700, 0).x, { what: 'Honnasusara back at her post' });
        const again = stub.calls.length;
        await select(w);
        await macro.execute();
        await until(() => !faces().some((x) => [north, south].includes(x.c[1])), { what: 'the faces in the hole to go again' });
        assert.equal(stub.calls.length, again, 'nobody on the stretch: no question');
        assert.deepEqual(scene.getFlag('sacadia', 'breached')?.at(-1)?.fell, []);
        canvas.tokens.releaseAll();
      });

      it('the pit trap springs on a demon: 3D10 and a DC 18 Finesse check against 5 Pin', async () => {
        const w = actor('Wanabbul the Vast');
        await w.update({ 'system.health.value': 600 });
        const hp = w.system.health.value;
        const since = Date.now();
        await moveTo(tokenOf('Wanabbul the Vast'), 800, 3800); // his center over the grate
        await until(() => w.system.health.value < hp, { timeout: 20000, what: 'the pit trap damage' });
        const save = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /data-action="rollSave"/.test(m.content)
          && /data-dc="18"/.test(m.content)), { timeout: 20000, what: 'the pit trap check card' });
        assert.match(save.content, /pinned/);
        await settle(since);
        await textPlayed(tokenOf('Wanabbul the Vast')); // "The ground gives way!"
      });

      it('initiative: the staged order leaves nothing to roll; after Reset Initiative, Roll All rolls 1D20 + the better of Courage and Finesse + Proficiency', async () => {
        const combat = game.combats.find((c) => c.scene?.id === scene.id);
        await combat.startCombat();
        await ui.combat.render({ force: true });
        const rollButtons = () => ui.combat.element?.querySelectorAll('[data-action="rollInitiative"]').length ?? 0;
        await until(() => ui.combat.viewed === combat && ui.combat.element?.querySelector('[data-action="rollAll"]'), { what: 'the Combat Tracker' });
        assert.equal(rollButtons(), 0, 'every combatant starts with an initiative, so Foundry offers no roll');
        await combat.resetAll();
        await until(() => rollButtons() === combat.combatants.size, { what: 'a roll button for each combatant' });
        const since = Date.now();
        ui.combat.element.querySelector('[data-action="rollAll"]').click();
        await until(() => combat.combatants.every((c) => Number.isFinite(c.initiative)), { timeout: 15000, what: 'everyone to roll' });
        for (const c of combat.combatants) {
          const message = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.core?.initiativeRoll
            && m.speaker?.token === c.tokenId), { what: `${c.name}'s initiative roll` });
          const [roll] = message.rolls;
          const data = c.actor.getRollData();
          assert.equal(roll.total, c.initiative, `${c.name}: the tracker shows the roll`);
          assert.equal(flat(roll), Math.max(data.courage, data.finesse) + data.proficiency, `${c.name}: the Check bonus`);
        }
        await settle(since);
      });

      it('re-importing over an earlier copy brings its scene up to date, and the defenders see over the wall again', async () => {
        // An earlier copy: 0.3.0's Ground level reached up to 40ft, so its walls hid everything below the wall top.
        const ground = scene.levels.find((l) => l.name === 'Ground');
        const top = scene.levels.find((l) => l.name === 'Wall Top');
        await scene.updateEmbeddedDocuments('Level', [{ _id: ground.id, 'elevation.top': 40 }]);
        assert.equal(scene.levels.get(ground.id).elevation.top, 40, 'the stale copy');
        // ... and before 0.3.14 a demon's to-hit and check advantage were modifiers, which mustn't add to the fields that replaced them.
        const w = actor('Wanabbul the Vast');
        const [bite, expertise] = ['Bite', 'Trait Expertise'].map((n) => w.items.getName(n));
        const old = (target, value, scope = 'all') => [{ label: 'old', target, mode: 'add', scope, value, predicate: [] }];
        await w.update({ 'system.checkAdvantage.power': 0 });
        await bite.update({ 'system.modifiers': old('toHit', '4', 'breach_wanabbul_bite'),
          'system.activities': bite.system.toObject().activities.map((a) => ({ ...a, attack: { ...a.attack, toHit: null } })) });
        await expertise.update({ 'system.modifiers': old('resistAdvantage', '3') });
        // A hero given to a player, as the GM does before the game.
        const hero = actor('Manchuthara');
        const player = fx.track(await User.create({ name: 'Breach Player', role: CONST.USER_ROLES.PLAYER }));
        await hero.update({ [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
        await adventure.import({ dialog: false });
        assert.isTrue(hero.testUserPermission(player, 'OWNER'), 'the player keeps her');
        assert.equal(hero.ownership.default, adventure.actors.find((a) => a.id === hero.id).ownership.default, 'everyone else as the adventure has it');
        // Importing over a sheet that's been used grants her the Sentinel's starting abilities, one of which the Oracle has too.
        await reconcileProfessionGrants(hero);
        assert.isTrue(hero.items.some((i) => i.flags?.sacadia?.catalogId === 'basic_combat_prowess'), 'her starting abilities');
        assert.deepEqual((await staleItems(hero)).map((i) => i.name), [], 'nothing out of date');
        await until(() => scene.levels.get(ground.id)?.elevation.top === 5, { what: 'the Ground level to end at 5ft again' });
        assert.deepEqual([w.items.getName('Bite').system.modifiers.length, w.items.getName('Bite').system.activities[0].attack.toHit], [0, 12], 'Bite: the printed +12 alone');
        assert.deepEqual([w.items.getName('Trait Expertise').system.modifiers.length, w.system.checkAdvantage.power], [0, 3], '3X, once');
        assert.equal(w.items.filter((i) => i.name === 'Bite').length, 1, 'updated, not added again');
        await viewLevel(top);
        canvas.tokens.get(tokenOf('Chunrudar').id).control({ releaseOthers: true });
        await until(() => canvas.tokens.get(tokenOf('Wanabbul the Vast').id)?.isVisible, { timeout: 10000, what: 'Chunrudar to see Wanabbul' });
        canvas.tokens.releaseAll();
      });

      // Last: these two make the world map the active scene, and the second puts things back. With Augur: Nexus and Indy
      // Route installed and active (they aren't in the default test world), they also check what those do.
      let world, active;
      it('importing files the area in Augur: Nexus, when it\'s active; re-importing and the Prologue macro add nothing twice', async () => {
        world = created.Scene.find((s) => s.flags.sacadia?.prologue);
        active = game.scenes.active;
        const macro = created.Macro.find((m) => m.name === 'Prologue: The Ardus Yauga');
        if (!game.modules.get('augur-nexus')?.active) {
          assert.deepEqual(await game.sacadia.fileInNexus(), { filed: false, locked: '' }, 'nothing to do without it');
          assert.isUndefined(world.flags.sacadia.prologue.nexusFiled);
        }
        await macro.execute();
        await until(() => world.active && canvas.scene?.id === world.id && canvas.ready, { timeout: 20000, what: 'the world map' });
        assert.deepEqual(errors.errors, []);
        if (!game.modules.get('augur-nexus')?.active) return;
        const cfg = world.flags.sacadia.prologue;
        const sitesTo = () => Object.values(world.getFlag('augur-nexus', 'sites')?.records ?? {}).filter((r) => r.linkedSceneId === scene.id);
        const filed = () => game.journal.filter((j) => !prior.journal.has(j.id) && j.flags?.['augur-nexus']?.campaignEntity);
        const ofType = (type) => filed().filter((j) => j.flags['augur-nexus'].campaignEntity.type === type);
        // Nexus 1.5.9+ makes organizations, people, places and quests only with one of Augur's premium modules.
        const { locked } = await game.sacadia.fileInNexus();
        const made = (n) => (locked ? 0 : n);
        assert.isTrue(world.getFlag('augur-nexus', 'nexusRoot'), 'the Nexus scene');
        assert.equal(sitesTo().length, 1, 'a site that opens the battle map');
        assert.equal(scene.getFlag('augur-nexus', 'lineage')?.parentSceneId, world.id, 'the battle map sits under the world map');
        assert.equal(ofType('faction').length, made(cfg.nexus.factions.length), 'the organizations');
        assert.equal(ofType('npc').length, made(cfg.nexus.people.length), 'their people');
        assert.equal(ofType('location').length, made(cfg.nexus.places.length), 'the cities');
        assert.equal(ofType('quest').length, made(1), 'the quest');
        if (!locked) {
          const wanabbul = ofType('npc').find((j) => j.name === 'Wanabbul the Vast').flags['augur-nexus'].campaignEntity;
          assert.equal(wanabbul.projections.actorUuid, actor('Wanabbul the Vast').uuid, 'linked to its actor');
          assert.equal(wanabbul.access.playerVisibility, 'hide', 'the players haven\'t met it');
        }
        // How they stand, read back through Nexus's own API.
        const nx = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/index.js'));
        const opinions = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/opinions.js'));
        const idOf = (type, name) => ofType(type).find((j) => j.name === name)?.flags['augur-nexus'].campaignEntity.id;
        const place = (name) => nx.getLocationConnectionTarget(idOf('location', name));
        const faction = (name) => nx.getFactionConnectionTarget(idOf('faction', name));
        const between = async (a, b) => (await nx.inspectEntityRelationshipPair({ entityType: 'faction', entityId: idOf('faction', a) },
          { entityType: 'faction', entityId: idOf('faction', b) })).edges;
        const theWar = async () => {
          const [war] = await between('The Tianqi', 'Ager\'s Demons');
          return [faction('The Tianqi'), faction('Ager\'s Demons')].map((f) => opinions.resolveConnectionOpinion(war.id, f.id));
        };
        if (!locked) {
          assert.equal(nx.getOwnership(place('Low Ballom'))?.owner.name, 'The Tianqi', 'the Tianqi hold Low Ballom');
          assert.equal(nx.getOwnership(place('Qianpo'))?.owner.name, 'Ager\'s Demons', 'and Ager Qianpo');
          assert.equal(nx.getLocationLeader(place('Low Ballom'))?.leader.name, 'The Monarch of the Tianqi', 'the Monarch rules Low Ballom');
          assert.equal(nx.getLocationLeader(place('Qianpo'))?.leader.name, 'Ager, the Cannibal King', 'Ager rules Qianpo');
          assert.equal(nx.getTradingCenter(place('Kjerstwall'))?.center.name, 'Tianqis', 'Kjerstwall trades through Tianqis');
          assert.equal(nx.getTradingCenter(place('Low Ballom'))?.center.name, 'Tianqis', 'and Low Ballom');
          assert.equal(nx.getLocationPlayerDisclosureOverride(idOf('location', 'Qianpo')), 'limited', 'the players haven\'t been to Qianpo');
          assert.equal(nx.getFactionSeat(faction('The Redwardens'))?.place.name, 'Kjerstwall', 'the Redwardens are of Kjerstwall');
          assert.equal(nx.getFactionSeat(faction('The Tianqi'))?.place.name, 'Low Ballom', 'the Tianqi rule from Low Ballom');
          for (const name of ['The Cult of Glyphs', 'The Goldwardens', 'The Redwardens']) {
            const edges = await between('The Tianqi', name);
            assert.equal(edges.length, 1, name);
            assert.deepInclude(edges[0].factionHierarchy, { parentNodeId: faction('The Tianqi').id, childNodeId: faction(name).id }, `${name} is the Tianqi's`);
          }
          const [tianqi, ager] = await theWar();
          assert.deepEqual([tianqi.adjustmentTotal, ager.adjustmentTotal], [-90, -100], 'each side\'s opinion, with its reason');
          assert.isAtMost(tianqi.score, -75, 'the Tianqi are bitter toward Ager');
        }
        const marks = () => world.tiles.filter((t) => t.flags['augur-nexus']).length;
        const [journals, markers] = [game.journal.size, marks()];
        await macro.execute();
        await adventure.import({ dialog: false });
        await game.sacadia.fileInNexus();
        assert.isTrue(world.getFlag('augur-nexus', 'nexusRoot'), 'still the Nexus scene after a re-import');
        assert.equal(scene.getFlag('augur-nexus', 'lineage')?.parentSceneId, world.id, 'the battle map still inside it');
        assert.equal(sitesTo().length, 1, 'no second site');
        assert.equal(marks(), markers, 'or marker on the map');
        assert.equal(game.journal.size, journals, 'or anything else twice');
        if (!locked) {
          assert.deepEqual((await theWar()).map((o) => o.adjustments.length), [1, 1], 'the war\'s reasons once');
          assert.lengthOf(await between('The Tianqi', 'The Redwardens'), 1, 'one connection to each of their own');
        }
        // A world closed while it was being filed: the site's record, with no marker and the battle map not inside. Importing again mends it.
        const [site] = sitesTo();
        const half = foundry.utils.deepClone(world.getFlag('augur-nexus', 'sites'));
        half.records[site.siteId].markerRefs = [];
        const mark = world.tiles.find((t) => t.flags['augur-nexus']?.marker?.target?.siteId === site.siteId);
        await mark.delete();
        await world.update({ 'flags.augur-nexus.sites': half });
        await scene.unsetFlag('augur-nexus', 'lineage');
        assert.deepEqual([sitesTo().length, marks()], [1, markers - 1], 'half filed');
        await adventure.import({ dialog: false });
        await game.sacadia.fileInNexus();
        assert.deepEqual(sitesTo().map((s) => s.siteId), [site.siteId], 'the same site');
        assert.equal(marks(), markers, 'its marker is back');
        assert.isTrue(world.tiles.some((t) => t.flags['augur-nexus']?.marker?.target?.siteId === site.siteId), 'and leads to it');
        assert.equal(scene.getFlag('augur-nexus', 'lineage')?.parentSceneId, world.id, 'the battle map inside the world map again');
        assert.equal(game.journal.size, journals, 'and nothing else twice');
        assert.deepEqual(errors.errors, []);
      });

      it('travel roles: the ledger asks for the day\'s checks, each hero\'s is rolled with the pace and their helper on it and logged, and the day says how they came out', async () => {
        const ROOT = 'flags.sacadia.travel';
        const travel = () => world.flags.sacadia.travel;
        const ledger = new TravelLedger({ scene: world });
        const form = () => document.getElementById(`sacadia-travel-${world.id}`);
        const [sel, chu, hon, man] = ['Selthimor', 'Chunrudar', 'Honnasusara', 'Manchuthara'].map(actor);
        const sight = hon.system.specialties.findIndex((x) => x.name === 'Sight');
        const set = (name, value) => {
          const f = form().querySelector(`[name="${name}"]`);
          assert.exists(f, `the field ${name}`);
          if (f.type === 'checkbox') f.checked = value; else f.value = String(value);
          f.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const before = foundry.utils.deepClone(travel());
        // (The party is the heroes a player owns: for this test, these four at least.)
        const owned = [sel, chu, hon, man].map((a) => ({ _id: a.id, 'ownership.default': a.ownership.default }));
        try {
          await Actor.updateDocuments(owned.map((o) => ({ _id: o._id, 'ownership.default': CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER })));
          await world.update({ [`${ROOT}.pace`]: 'slow', [`${ROOT}.today.difficulty`]: 'simple' });
          await ledger.render({ force: true });
          await until(() => form()?.querySelector('.tl-party'), { what: "the ledger's roles" });
          assert.isAtLeast(form().querySelectorAll('.tl-party tbody tr[data-actor]').length, 4, 'a row for each hero');
          assert.isTrue(form().querySelector('[data-action="askRolls"]').disabled, 'nobody has a role: nothing to ask for');
          // Roles: Selthimor navigates with Chunrudar's help, Honnasusara observes by Sight, Manchuthara leads.
          set(`roles.${sel.id}.role`, 'navigate');
          await until(() => travel().roles?.[sel.id]?.role === 'navigate' && form().querySelector(`[name="roles.${sel.id}.talent"]`), { what: "Selthimor's role" });
          assert.deepEqual([...form().querySelectorAll(`[name="roles.${sel.id}.talent"] option`)].slice(0, 3).map((o) => o.value),
            ['talent:survival', 'talent:tools', 'talent:perception'], "the book's Talents for it come first");
          set(`roles.${chu.id}.role`, 'help');
          await until(() => form().querySelector(`[name="roles.${chu.id}.helps"]`), { what: 'whom Chunrudar helps' });
          set(`roles.${chu.id}.helps`, sel.id);
          await until(() => travel().roles?.[chu.id]?.helps === sel.id, { what: 'Chunrudar to help Selthimor' });
          set(`roles.${hon.id}.role`, 'observe');
          await until(() => form().querySelector(`[name="roles.${hon.id}.talent"] option[value="specialty:${sight}"]`), { what: "Honnasusara's Sight among her Talents" });
          set(`roles.${hon.id}.talent`, `specialty:${sight}`);
          await until(() => travel().roles?.[hon.id]?.talent === `specialty:${sight}`, { what: 'Honnasusara to observe by Sight' });
          set(`roles.${man.id}.role`, 'lead');
          await until(() => travel().roles?.[man.id]?.role === 'lead' && !form().querySelector('[data-action="askRolls"]').disabled, { what: 'three checks to ask for' });
          assert.match(form().querySelector('.tl-preview').textContent, /sightlines 5 hexes/, 'a slow pace sees 4, and an observer a hex more');
          // The ask: one card with a button for each check. Nobody else is connected, so the prompts open here, and
          // each check's card is logged as it lands.
          const since = Date.now();
          form().querySelector('[data-action="askRolls"]').click();
          const ask = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.travelAsk), { what: 'the ask' });
          assert.sameMembers(ask.flags.sacadia.travelAsk.actors, [sel.id, hon.id, man.id], 'the three who roll');
          assert.match(ask.content, /Day 1: travel roles/);
          assert.match(ask.content, /helps Selthimor/);
          assert.equal((ask.content.match(/data-action="travelRoll"/g) ?? []).length, 3);
          await until(() => [sel, hon, man].every((a) => travel().today?.rolls?.[a.id]), { timeout: 20000, what: 'the three checks to be logged' });
          const cardOf = (a) => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && m.flags?.sacadia?.travelRoll?.actor === a.id);
          const nav = cardOf(sel);
          assert.match(nav.content, /Navigate, day 1/);
          assert.match(nav.content, /Pace: Slow/, 'a slow pace is 1X advantage to navigate (p.291)');
          assert.match(nav.content, /Help from Chunrudar/, 'and his helper another');
          // (The dice rolled: one, and one more for each level of advantage or disadvantage, the hero's own included.)
          const own = (a) => (a.system.advantage?.trait ?? 0) - (a.system.disadvantage?.trait ?? 0);
          const [, talentKey] = travel().roles[sel.id].talent ? travel().roles[sel.id].talent.split(':') : [null, form().querySelector(`[name="roles.${sel.id}.talent"]`).value.split(':')[1]];
          const trained = sel.system.talents[talentKey].proficient;
          assert.equal(nav.rolls[0].dice[0].number, 1 + Math.abs(2 + (trained ? 0 : -1) + own(sel)), 'the pace and the helper: two levels of advantage (one fewer untrained)');
          assert.deepEqual(travel().today.rolls[sel.id], { total: nav.rolls[0].total, d20: nav.rolls[0].dice[0].total, fates: [] }, 'logged as rolled');
          assert.equal(cardOf(hon).rolls[0].dice[0].number, 1 + Math.abs(3 + own(hon)), 'Sight, rank 3: three levels of advantage');
          await until(() => form().querySelectorAll('.tl-check b').length === 3 && form().querySelector('[data-action="askRolls"]').disabled, { what: 'the ledger to show them' });
          // Known numbers for the rest: against DC 12, the leader's 14 adds half her Proficiency to the others.
          await world.update({ [`${ROOT}.today.rolls`]: { [sel.id]: { total: 10, d20: 5, fates: [] }, [hon.id]: { total: 3, d20: 1, fates: [] }, [man.id]: { total: 14, d20: 9, fates: [] } } });
          const lead = Math.ceil(man.getRollData().proficiency / 2);
          const row = (a) => form().querySelector(`.tl-party tr[data-actor="${a.id}"]`);
          await until(() => row(sel).querySelector('.tl-check b')?.textContent === String(10 + lead), { what: "the leader's bonus on Selthimor's check" });
          assert.equal(!!row(sel).querySelector('.tl-check .fa-check'), 10 + lead >= 12);
          assert.exists(row(hon).querySelector('.tl-check .fa-xmark'), 'Honnasusara is under the DC');
          // A helping hand: Honnasusara stops to help Selthimor. Her role fails, his check gains her Proficiency.
          set(`notes.hands.${hon.id}`, sel.id);
          const hand = hon.getRollData().proficiency;
          await until(() => row(sel).querySelector('.tl-check b')?.textContent === String(10 + lead + hand) && row(hon).classList.contains('stopped'), { what: 'the helping hand' });
          assert.match(form().querySelector('.tl-preview').textContent, /sightlines 4 hexes/, 'nobody is observing any more');
          // Doubling the supply: +1 to every check, and twice the food and water.
          set('notes.supply', true);
          await until(() => row(sel).querySelector('.tl-check b')?.textContent === String(11 + lead + hand), { what: 'the +1' });
          assert.match(form().querySelector('.tl-preview').textContent, /eats 2 food, 2 water/);
          const daySince = Date.now();
          const day = await ledger.travelDay();
          assert.deepEqual(day.roles.map((r) => [r.name, r.role, r.total, r.success]), [['Chunrudar', 'help', null, null], ['Honnasusara', 'observe', null, false],
            ['Manchuthara', 'lead', 15, true], ['Selthimor', 'navigate', 11 + lead + hand, true]]);
          assert.deepEqual([day.sightlines, day.doubled, day.ate, day.navigated], [4, true, { food: 2, water: 2 }, true]);
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= daySince && /travel-card/.test(m.content) && /travel-role/.test(m.content)), { what: "the day's card" });
          assert.match(card.content, /Navigate[\s\S]*Selthimor[\s\S]*fa-check/);
          assert.match(card.content, /stopped to help/);
          assert.match(card.content, /Supply doubled/);
          assert.deepEqual([travel().today.rolls, travel().today.notes.hands, travel().today.notes.supply], [{}, {}, false], "the day's checks and notes went with it");
          assert.equal(travel().roles[sel.id].role, 'navigate', 'the roles stay for tomorrow');
          // Undo gives the day back as it stood.
          await ledger.undoDay();
          assert.deepEqual([Object.keys(travel().today.rolls).length, travel().today.notes.hands, travel().today.notes.supply], [3, { [hon.id]: sel.id }, true]);
          assert.deepEqual(errors.errors, []);
        } finally {
          await ledger.close();
          await Actor.updateDocuments(owned);
          const whole = (v) => foundry.data.operators.ForcedReplacement.create(v);
          await world.update({ [`${ROOT}.pace`]: before.pace, [`${ROOT}.today.difficulty`]: before.today.difficulty, [`${ROOT}.roles`]: whole({}),
            [`${ROOT}.today.rolls`]: whole({}), [`${ROOT}.today.notes`]: whole({ supply: false, hands: {}, fire: {}, fate: null }) });
        }
      });

      it('the Travel Ledger walks the party along the road a day at a time (hexes, supply, a chat card, the world\'s clock); Undo and Start Over take days back', async () => {
        const indy = game.modules.get('indy-route')?.active ? game.modules.get('indy-route').api : null;
        const travel = () => world.flags.sacadia.travel;
        const party = world.tokens.get(travel().tokenId);
        const start = { x: party.x, y: party.y };
        const dayTiles = () => world.tiles.filter((t) => t.flags?.sacadia?.travelDay).length;
        const ledger = new TravelLedger({ scene: world });
        const { days } = game.time.calendar;
        const DAY = days.hoursPerDay * days.minutesPerHour * days.secondsPerMinute;
        const clock = game.time.worldTime;
        try {
          const since = Date.now();
          const day1 = await ledger.travelDay();
          await until(() => game.time.worldTime === clock + DAY, { what: 'the world\'s clock a day on' });
          assert.equal(day1.hexes, 4, 'on foot on a dirt road');
          // The road's first stretch is straight and longer than a day, so the day is a straight 4 hexes.
          assert.closeTo(Math.hypot(party.x - start.x, party.y - start.y), 4 * pxPerHex(world.grid), 1.5, 'the party moved 4 hexes along the road');
          assert.deepEqual([travel().food, travel().water], [2, 1], 'ate a food and a water');
          const card = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= since && /travel-card/.test(m.content)),
            { what: "the day's card" });
          assert.match(card.content, /Day 1/);
          const afterDay1 = { x: party.x, y: party.y };
          await world.setFlag('sacadia', 'travel', { today: { weather: -1, terrain: -1 } });
          const day2 = await ledger.travelDay();
          assert.equal(day2.hexes, 2, 'rain in the hills: 4 − 1 − 1');
          await until(() => game.time.worldTime === clock + 2 * DAY, { what: 'two days on' });
          if (indy) assert.equal(dayTiles(), 2, 'each day stays on the map as a tile');
          await ledger.undoDay();
          assert.equal(travel().log.length, 1);
          assert.deepEqual({ x: party.x, y: party.y }, afterDay1, 'the party back where day 1 ended');
          assert.deepEqual([travel().food, travel().water], [2, 1], "day 2's supply back");
          await until(() => game.time.worldTime === clock + DAY, { what: "day 2's time back" });
          if (indy) assert.equal(dayTiles(), 1, "day 2's tile gone");
          await ledger.startOver({ confirm: false });
          assert.equal(travel().log.length, 0);
          assert.deepEqual({ x: party.x, y: party.y }, start, 'the party back at Tianqis');
          assert.deepEqual([travel().food, travel().water], [3, 2], 'all the supply back');
          await until(() => game.time.worldTime === clock, { what: 'the clock back where it was' });
          assert.equal(dayTiles(), 0);
          // The map's terrain (City Building's hex property): a swamp over the far half of the road. The ledger reads
          // it along the route, a hex of travel at a time: with the swamp three hexes ahead, two open hexes and then
          // its edge; from there, a hex a day through it.
          const per = pxPerHex(world.grid);
          const way = world.flags['indy-route'].routes.find((r) => r.id === travel().routeId).points;
          const city = game.sacadia.city;
          const under = (hexesOut) => { const { i, j } = city.hexGrid(world).getOffset(pointAt(way, hexesOut * per)); return { i, j }; };
          const swamp = new Map(Array.from({ length: 37 }, (x, n) => under(18 + n / 2)).map((o) => [`${o.i}_${o.j}`, o]));
          await city.paintHexes([...swamp.values()], { terrain: 'swamp' }, world);
          // (The map's hexes are far bigger than a hex of travel here: find where along the road the swamp begins.)
          const first = Array.from({ length: 30 }, (x, n) => n + 1).find((n) => city.hexAt(under(n), world).base?.terrain === 'swamp');
          assert.isAtLeast(first, 3, 'the road starts on open ground');
          await world.setFlag('sacadia', 'travel', { travelled: (first - 3) * per, today: { weather: 0, terrain: 0 } });
          await ledger.render({ force: true });
          const form = await until(() => document.getElementById(`sacadia-travel-${world.id}`), { what: 'the ledger' });
          await until(() => form.querySelector('[name="readTerrain"]')?.checked && form.querySelector('.tl-read'), { what: 'the ledger to read the map' });
          assert.match(form.querySelector('.tl-read').textContent, /From the map: Open ground; stops at the edge of Swamp/);
          assert.isNull(form.querySelector('[name="today.terrain"]'), 'the list is gone while the map is read');
          assert.match(form.querySelector('.tl-preview').textContent, /2 hexes/);
          const sinceSwamp = Date.now();
          const edge = await ledger.travelDay();
          assert.deepEqual([edge.hexes, edge.terrain, edge.read], [2, 0, { crossed: ['open'], stopped: 'swamp' }], 'the day stops at the swamp');
          const edgeCard = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= sinceSwamp && /travel-card/.test(m.content)), { what: "that day's card" });
          assert.match(edgeCard.content, /stops at the edge of Swamp/);
          const wade = await ledger.travelDay();
          assert.deepEqual([wade.hexes, wade.terrain, wade.read], [1, -3, { crossed: ['swamp'], stopped: '' }], 'a hex a day through it: 4 − 3');
          await until(() => [...form.querySelectorAll('.tl-log tbody tr')].some((tr) => /Swamp/.test(tr.textContent)), { what: "the log to name the day's terrain" });
          // Switched off, the day's terrain is the GM's to choose again.
          form.querySelector('[name="readTerrain"]').checked = false;
          form.querySelector('[name="readTerrain"]').dispatchEvent(new Event('change', { bubbles: true }));
          await until(() => travel().readTerrain === false && form.querySelector('[name="today.terrain"]'), { what: 'the list to come back' });
          const byHand = await ledger.travelDay();
          assert.deepEqual([byHand.hexes, byHand.read], [4, null], 'in the swamp, but the GM says open ground');
          await ledger.close();
          await ledger.startOver({ confirm: false });
          await world.unsetFlag('sacadia', 'hexMap');
          await world.setFlag('sacadia', 'travel', { readTerrain: true });
          await until(() => game.time.worldTime === clock && !world.flags.sacadia.hexMap, { what: 'the map and the clock as they were' });
          // The last day: the party arrives, a card of its own says so and names the battle map, and after that Travel Day
          // logs nothing (it used to log a "stuck" day, eat supply and move the clock).
          const road = world.flags['indy-route'].routes.find((r) => r.id === travel().routeId);
          const total = pathLength(road.points);
          await world.setFlag('sacadia', 'travel', { travelled: total - pxPerHex(world.grid) });
          const sinceLast = Date.now();
          const last = await ledger.travelDay();
          assert.ok(last.to >= total - 0.5, 'the last hex brings the party to the end of the road');
          const arrival = await until(() => game.messages.contents.find((m) => (m.timestamp ?? 0) >= sinceLast && /travel-arrived/.test(m.content)),
            { what: 'the arrival card' });
          assert.match(arrival.content, /Arrived: Chuni/, 'it names the destination');
          assert.equal(travel().arriveScene, scene.id, "the one-shot's journey leads to the battle map");
          assert.match(arrival.content, new RegExp(`data-action="travelArrive" data-scene="${scene.id}"`), 'with a button for the GM to activate it');
          await until(() => game.time.worldTime === clock + DAY, { what: 'the last day on the clock' });
          const at = { log: travel().log.length, supply: [travel().food, travel().water] };
          assert.equal(await ledger.travelDay(), null, 'arrived: there is no further day');
          await sleep(300);
          assert.deepEqual({ log: travel().log.length, supply: [travel().food, travel().water] }, at, 'nothing logged, nothing eaten');
          assert.equal(game.time.worldTime, clock + DAY, 'and the clock stays');
          await ledger.startOver({ confirm: false });
          await until(() => game.time.worldTime === clock, { what: 'the clock back again' });
          assert.equal(dayTiles(), 0);
          // Nothing of Indy Route's left on screen to follow the GM to the next scene.
          if (indy) assert.equal((window.__indyRouteBroadcast?.containers ?? []).filter((c) => !c.container?.destroyed).length, 0, 'no live lines');
          assert.deepEqual(errors.errors, []);
        } finally {
          await party.update(start, { animate: false });
          if (game.time.worldTime !== clock) await game.time.set(clock);
          // What Nexus filed (its folders and journal entries) goes with the rest.
          for (const f of game.folders.filter((x) => !prior.folders.has(x.id))) fx.track(f);
          for (const j of game.journal.filter((x) => !prior.journal.has(x.id))) fx.track(j);
          // Nexus turns deleting a map with sites into a confirm for its whole branch, so delete these two here, telling it
          // the deletion is handled (the rest of the cleanup is after()).
          if (game.modules.get('augur-nexus')?.active) for (const s of [scene, world]) await s.delete({ 'augur-nexus': { nexusDeleteHandled: true } });
          else {
            // Leave things as they were (the active scene, the battle map in view) and the canvas settled for what follows.
            if (active) await active.activate(); else await world.update({ active: false });
            await until(async () => {
              if (!canvas.loading && canvas.scene?.id !== scene.id) await scene.view();
              return canvas.ready && !canvas.loading && canvas.scene?.id === scene.id;
            }, { timeout: 20000, step: 250 }).catch(() => assert.fail(`the battle map never came back into view (viewing ${canvas.scene?.name ?? 'nothing'}, `
              + `ready ${canvas.ready}, loading ${canvas.loading}, active ${game.scenes.active?.name ?? 'none'})`));
          }
        }
      });
    });
  }, { displayName: 'Sacadia: The Breach (adventure import)' });
}

/**
 * A visual review of The Breach's night, for tuning (run with QUENCH_SCREENSHOTS set; otherwise it skips): imports the
 * adventure, then screenshots the wall under several environment variants.
 */
export function registerAdventureLook(quench) {
  quench.registerBatch('sacadia.adventure.look', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('The Breach: lighting review', function () {
      this.timeout(180000);
      const fx = fixture();
      let scene;
      before(async function () {
        if (!window.__quenchScreenshot) return this.skip();
        fx.start();
        const pack = game.packs.get('sacadia.adventures');
        const adventure = await pack.getDocument((await pack.getIndex()).find((e) => e.name === 'The Breach')._id);
        const { created } = await adventure.import({ dialog: false });
        for (const d of created.Folder ?? []) fx.track(d);
        for (const [name, docs] of Object.entries(created)) if (name !== 'Folder') docs.forEach((d) => fx.track(d));
        scene = created.Scene.find((s) => s.flags.sacadia?.breach);
        // Scene#view does nothing while the canvas is still drawing (the batch before may have left it busy): retry.
        const top = scene.levels.find((l) => l.name === 'Wall Top').id;
        await until(async () => {
          if (!canvas.loading && canvas.scene?.id !== scene.id) await scene.view({ level: top });
          return canvas.ready && !canvas.loading && canvas.scene?.id === scene.id;
        }, { timeout: 30000, step: 250 }).catch(() => assert.fail(`the canvas never drew the battle map (viewing ${canvas.scene?.name ?? 'nothing'}, `
          + `ready ${canvas.ready}, loading ${canvas.loading})`));
      });
      after(() => fx.cleanup());

      it('screenshots the variants', async () => {
        const at = (x, y) => ({ x: scene.dimensions.sceneX + x, y: scene.dimensions.sceneY + y });
        // The scene as built, at the wall, the fog line north of it, and the camp; add variants here to compare settings.
        const variants = [{ name: 'as-built', update: {}, pans: { wall: [1000, 1500, 0.45], north: [1000, 450, 0.45], camp: [900, 2700, 0.4] } }];
        for (const v of variants) {
          await scene.update(v.update);
          await sleep(1500);
          for (const [key, pan] of Object.entries(v.pans ?? { wall: [1000, 1500, 0.45] })) {
            await canvas.animatePan({ ...at(pan[0], pan[1]), scale: pan[2], duration: 0 });
            await shot(`look-${v.name}-${key}`);
          }
        }
      });
    });
  }, { displayName: 'Sacadia: The Breach (lighting review)' });
}
