/**
 * The Map and Weather window (rules/map-stage.mjs, apps/map-stage.mjs) in a live world: the GM's button with the token
 * tools opens it; a click sets the scene's weather effect or its light; a scene with a journey takes its day's weather
 * from the effect, whoever set it; Calendaria's weather on the active scene, with Foundry's effects; and the map's versions: the map kept as it stands, another kept and changed (a wall
 * out, a tile in, another picture), each shown again as it was left, with what both share untouched, a door as open as
 * it stood, and the tokens and the play's own pieces where they were. Everything it makes is deleted afterwards.
 */
import { PREFIX, until, sleep, fixture, recordErrors, scrollingTextDone, stubDialogs, viewScene } from './support.mjs';
import { MapStage } from '../apps/map-stage.mjs';
import { STAGE_TOOL, mapVersions } from '../rules/map-stage.mjs';
import { deleteKey } from '../helpers/update-ops.mjs';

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

export function registerStage(quench) {
  quench.registerBatch('sacadia.stage', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('The map, its weather and its versions', function () {
      this.timeout(150000);
      const fx = fixture();
      const WHOLE = 'ui/denim075.png';
      const BREACHED = 'ui/denim090.png';
      const RUBBLE = 'icons/svg/hazard.svg';
      let errors, stub, scene, level, wallA, wallB, door, lamp, token;
      const stage = () => document.getElementById('sacadia-map-stage');
      const versions = () => mapVersions(scene);
      const byName = (name) => versions().list.find((v) => v.name === name);
      const rowOf = (name) => stage().querySelector(`.ms-version[data-version="${byName(name)?.id}"]`);
      const picture = () => scene.levels.get(level.id).background.src;
      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs((kind) => (kind === 'wait' ? 0 : true));
        scene = fx.track(await Scene.create({ name: `${PREFIX} Stage`, width: 1200, height: 1200, grid: { size: 100, distance: 5 } }));
        await scrollingTextDone();
        await viewScene(scene);
        level = scene.levels.contents[0];
        await scene.updateEmbeddedDocuments('Level', [{ _id: level.id, background: { src: WHOLE } }]);
        // (Found by where they stand: v14 doesn't always return created documents in the order they were asked for.)
        const walls = await scene.createEmbeddedDocuments('Wall', [{ c: [400, 400, 800, 400] }, { c: [400, 800, 800, 800] },
          { c: [800, 400, 800, 800], door: CONST.WALL_DOOR_TYPES.DOOR, ds: CONST.WALL_DOOR_STATES.CLOSED }]);
        const at = (...c) => walls.find((w) => w.c.join() === c.join());
        [wallA, wallB, door] = [at(400, 400, 800, 400), at(400, 800, 800, 800), at(800, 400, 800, 800)];
        [lamp] = await scene.createEmbeddedDocuments('AmbientLight', [{ x: 600, y: 600, config: { dim: 20, bright: 10 } }]);
        const hero = await fx.actor('Sentry', 'character', {}, { prototypeToken: { actorLink: true } });
        [token] = await scene.createEmbeddedDocuments('Token', [(await hero.getTokenDocument({ x: 500, y: 500 })).toObject()]);
        await until(() => canvas.tokens.get(token.id), { what: 'the token on the canvas' });
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-map-stage')?.close();
        stub?.restore();
        errors?.stop();
        await fx.cleanup();
      });

      it("the GM's button with the token tools opens the window, and a click sets the weather or the light", async () => {
        const tool = ui.controls.controls.tokens.tools[STAGE_TOOL];
        assert.exists(tool, 'the tool, with the tokens\'');
        assert.isTrue(tool.button && tool.visible);
        tool.onChange();
        await until(() => stage()?.querySelector('.ms-weather'), { what: 'the window' });
        assert.notMatch(stage().textContent, /SACADIA\.|WEATHER\./, 'every word of it is in the language file');
        assert.match(stage().querySelector('.window-title').textContent, /Map and Weather: \[Quench\] Stage/);
        const pick = (sel) => stage().querySelector(sel);
        assert.deepEqual([...stage().querySelectorAll('[data-action="weather"]')].map((b) => b.dataset.weather).slice(0, 1), ['']);
        assert.isAtLeast(stage().querySelectorAll('[data-action="weather"]').length, 1 + Object.keys(CONFIG.weatherEffects).length);
        assert.isTrue(pick('[data-weather=""]').classList.contains('active'), 'clear skies to begin with');
        pick('[data-weather="fog"]').click();
        await until(() => scene.weather === 'fog' && pick('[data-weather="fog"]').classList.contains('active'), { what: 'the fog' });
        assert.isNull(pick('.ms-weather .ms-hint'), 'no journey here: nothing said of travel');
        pick('[data-light="night"]').click();
        await until(() => scene.environment.darknessLevel === 1 && pick('[data-light="night"]').classList.contains('active'), { what: 'the night' });
        await shot('stage-fog-night');
        pick('[data-light="dusk"]').click();
        await until(() => scene.environment.darknessLevel === 0.5, { what: 'the dusk' });
        // From a macro: both at once, and a weather that isn't one is refused.
        await game.sacadia.setWeather({ weather: 'rain', light: 'day' });
        assert.deepEqual([scene.weather, scene.environment.darknessLevel], ['rain', 0]);
        assert.isNull(await game.sacadia.setWeather({ weather: 'frogs' }));
        assert.equal(scene.weather, 'rain');
        // A locked darkness is left alone.
        await scene.update({ 'environment.darknessLock': true });
        await until(() => pick('[data-light="night"]').disabled, { what: 'the light to lock' });
        await game.sacadia.setWeather({ light: 'night' });
        assert.equal(scene.environment.darknessLevel, 0);
        await scene.update({ 'environment.darknessLock': false });
        pick('[data-weather=""]').click();
        await until(() => scene.weather === '', { what: 'clear skies again' });
        assert.deepEqual(errors.errors, []);
      });

      it("a scene with a journey takes its day's weather from the effect on show, whoever set it", async () => {
        await scene.setFlag('sacadia', 'travel', { routeId: 'quench', today: { weather: 0 } });
        const today = () => scene.flags.sacadia.travel.today.weather;
        await until(() => stage().querySelector('.ms-weather .ms-hint'), { what: 'the window to say so' });
        // As a module or the scene's own settings would: the scene's weather, nothing else.
        await scene.update({ weather: 'snow' });
        await until(() => today() === -2, { what: 'snow to slow the day by 2' });
        await scene.update({ weather: 'blizzard' });
        await until(() => today() === -3, { what: 'a blizzard by 3' });
        stage().querySelector('[data-weather="fog"]').click();
        await until(() => today() === -1, { what: 'fog by 1' });
        assert.match(stage().querySelector('[data-weather="fog"]').dataset.tooltip, /Storms, rain or fog/);
        await scene.update({ weather: 'leaves' });
        await until(() => today() === 0, { what: 'falling leaves to slow nothing' });
        await scene.unsetFlag('sacadia', 'travel');
        await scene.update({ weather: '' });
        await until(() => !stage().querySelector('.ms-weather .ms-hint'), { what: 'the window to drop the journey' });
        assert.deepEqual(errors.errors, []);
      });

      it("a journey follows Calendaria's weather: each new one once, saying so; a weather chosen by hand stands until the calendar's changes", async () => {
        const had = Object.getOwnPropertyDescriptor(globalThis, 'CALENDARIA');
        let current = null;
        // Calendaria as the server runs it (1.4.12): its weather manager gives the weather of a scene's zone, and a hook
        // says when any zone's changed (and once the calendar is up).
        globalThis.CALENDARIA = { managers: { WeatherManager: { getCurrentWeather: (zone, s) => (s?.id === scene.id ? current : null) } } };
        const today = () => scene.flags.sacadia?.travel?.today ?? {};
        const ledger = () => document.getElementById(`sacadia-travel-${scene.id}`);
        const said = () => ledger()?.querySelector('.tl-from')?.textContent.trim() ?? '';
        const calendar = (weather) => { current = weather; Hooks.callAll('calendaria.weatherChange', { current: weather, zoneId: 'quench' }); };
        try {
          // A journey on a route of two points, as Indy Route keeps one.
          await scene.update({ 'flags.indy-route.routes': [{ id: 'quench', name: 'Quench road', points: [{ x: 100, y: 100 }, { x: 1100, y: 1100 }] }],
            'flags.sacadia.travel': { routeId: 'quench', today: { weather: 0 } } });
          await game.sacadia.travelLedger(scene);
          await until(() => ledger()?.querySelector('select[name="today.weather"]'), { what: 'the ledger' });
          calendar({ id: 'blizzard', label: 'Blizzard', setAt: 100, wind: { speed: 5 }, precipitation: { type: 'snow', intensity: 1 } });
          await until(() => today().weather === -3 && said() === 'Calendaria: Blizzard', { what: "the calendar's blizzard on the day, and the ledger saying so" });
          // The GM picks clear skies on the ledger: the day's weather is theirs.
          const select = ledger().querySelector('select[name="today.weather"]');
          select.value = '0';
          select.dispatchEvent(new Event('change', { bubbles: true }));
          await until(() => today().weather === 0 && !today().weatherFrom && !said(), { what: "the GM's own weather" });
          assert.equal(today().calendarSeen, 'blizzard@100', 'the calendar weather the journey last took is remembered');
          // Calendaria says a weather changed (another zone's, or all at once), and the world loads again: the GM's stands.
          Hooks.callAll('calendaria.weatherChange', { bulk: true });
          Hooks.callAll('calendaria.ready');
          await sleep(800);
          assert.equal(today().weather, 0, "the GM's clear skies stand");
          assert.equal(scene.flags.sacadia.travel.routeId, 'quench', 'the journey is as it was');
          // The calendar's own weather changes: the day takes it.
          calendar({ id: 'rain', label: 'Rain', setAt: 200, wind: { speed: 2 }, precipitation: { type: 'rain', intensity: 0.6 } });
          await until(() => today().weather === -1 && said() === 'Calendaria: Rain', { what: "the calendar's rain" });
          // Whichever changed last stands: now the scene's own weather effect.
          await scene.update({ weather: 'snow' });
          await until(() => today().weather === -2 && /^The scene: /.test(said()), { what: "the scene's snow, and the ledger saying so" });
          // The calendar with no weather set leaves the day as it is.
          calendar(null);
          await sleep(500);
          assert.equal(today().weather, -2);
        } finally {
          if (had) Object.defineProperty(globalThis, 'CALENDARIA', had); else delete globalThis.CALENDARIA;
          await foundry.applications.instances.get(`sacadia-travel-${scene.id}`)?.close();
          await scene.update({ 'flags.sacadia.travel': deleteKey(), 'flags.indy-route': deleteKey(), weather: '' });
        }
        assert.deepEqual(errors.errors, []);
      });

      it("the active scene shows Calendaria's weather with Foundry's own effect where there is one and none where FXMaster has it; a pick by hand stands until the calendar's changes", async () => {
        const had = Object.getOwnPropertyDescriptor(globalThis, 'CALENDARIA');
        const activeHad = Object.getOwnPropertyDescriptor(game.scenes, 'active');
        let current = null;
        globalThis.CALENDARIA = { managers: { WeatherManager: { getCurrentWeather: (zone, s) => (s?.id === scene.id ? current : null) } } };
        // The scene stands in for the active one (activating it would move every client's canvas).
        Object.defineProperty(game.scenes, 'active', { configurable: true, get: () => scene });
        const calendar = (weather) => { current = weather; Hooks.callAll('calendaria.weatherChange', { current: weather, zoneId: 'quench' }); };
        // A weather as Calendaria 1.4.12 gives it: its kind, wind, what falls and how hard, and when the GM set it.
        const W = (id, category, speed, type, intensity, setAt) => ({ id, label: id[0].toUpperCase() + id.slice(1), category, setAt,
          wind: { speed }, precipitation: { type, intensity } });
        const shown = () => scene.flags.sacadia?.calendarShown ?? '';
        const today = () => scene.flags.sacadia?.travel?.today ?? {};
        try {
          await scene.update({ weather: '', 'flags.indy-route.routes': [{ id: 'quench', name: 'Quench road', points: [{ x: 100, y: 100 }, { x: 1100, y: 1100 }] }],
            'flags.sacadia.travel': { routeId: 'quench', today: { weather: 0 } } });
          await until(() => stage().querySelector('.ms-calendar'), { what: "the window's word on Calendaria" });
          calendar(W('blizzard', 'severe', 5, 'snow', 1, 100));
          await until(() => scene.weather === 'blizzard' && shown() === 'blizzard@100', { what: "Foundry's blizzard" });
          await until(() => today().weather === -3 && today().weatherFrom === 'Calendaria: Blizzard', { what: "the journey's day" });
          // A drizzle shows as Foundry's rain, and the day still takes the calendar's drizzle (nothing), not the rain's −1.
          calendar(W('drizzle', 'standard', 0, 'drizzle', 0.2, 200));
          await until(() => scene.weather === 'rain' && shown() === 'drizzle@200', { what: "a drizzle as Foundry's rain" });
          await until(() => today().weatherFrom === 'Calendaria: Drizzle', { what: "the calendar's drizzle on the day" });
          await sleep(500);
          assert.equal(today().weather, 0, "the calendar's drizzle, not the rain effect's −1");
          assert.equal(today().weatherFrom, 'Calendaria: Drizzle');
          // The GM picks clear skies in the window: it stands through Calendaria's other news and a reload.
          stage().querySelector('[data-action="weather"][data-weather=""]').click();
          await until(() => scene.weather === '', { what: "the GM's clear skies" });
          Hooks.callAll('calendaria.weatherChange', { bulk: true });
          Hooks.callAll('calendaria.ready');
          await sleep(800);
          assert.equal(scene.weather, '', "the GM's clear skies stand");
          // Rain, then a sandstorm, which Foundry has no effect for: the scene shows none, FXMaster has it. A fantasy rain
          // keeps FXMaster's look.
          calendar(W('rain', 'standard', 2, 'rain', 0.6, 300));
          await until(() => scene.weather === 'rain' && shown() === 'rain@300', { what: "the calendar's rain" });
          calendar(W('sandstorm', 'environmental', 4, null, 0, 400));
          await until(() => scene.weather === '' && shown() === 'sandstorm@400', { what: 'no effect for a sandstorm' });
          calendar(W('blood-rain', 'fantasy', 1, 'rain', 0.7, 500));
          await until(() => shown() === 'blood-rain@500', { what: 'the blood rain taken' });
          assert.equal(scene.weather, '', "a fantasy rain is FXMaster's");
          // The scene's own Calendaria settings turn its weather effects off: the calendar's effect goes, and no more come.
          calendar(W('snow', 'standard', 1, 'snow', 0.5, 600));
          await until(() => scene.weather === 'snow', { what: "the calendar's snow" });
          await scene.update({ 'flags.calendaria.weatherFxOverride': 'off' });
          await until(() => scene.weather === '' && !shown(), { what: "the calendar's snow taken away" });
          await until(() => !stage().querySelector('.ms-calendar'), { what: 'the window to drop its word on Calendaria' });
          calendar(W('fog', 'standard', 0, 'drizzle', 0.1, 700));
          await sleep(800);
          assert.equal(scene.weather, '', 'no weather effects on this scene');
          // On again: the calendar's weather at once.
          await scene.update({ 'flags.calendaria.weatherFxOverride': 'inherit' });
          await until(() => scene.weather === 'fog' && shown() === 'fog@700', { what: "the calendar's fog" });
          // The setting off: the scene's weather is the GM's. On again: the calendar's at once.
          await game.settings.set('sacadia', 'calendarSceneWeather', false);
          calendar(W('hurricane', 'severe', 5, 'rain', 1, 800));
          await sleep(800);
          assert.equal(scene.weather, 'fog', 'the setting off leaves the scene alone');
          await game.settings.set('sacadia', 'calendarSceneWeather', true);
          await until(() => scene.weather === 'rainStorm' && shown() === 'hurricane@800', { what: "the hurricane as Foundry's rain storm" });
        } finally {
          if (had) Object.defineProperty(globalThis, 'CALENDARIA', had); else delete globalThis.CALENDARIA;
          if (activeHad) Object.defineProperty(game.scenes, 'active', activeHad); else delete game.scenes.active;
          if (!game.settings.get('sacadia', 'calendarSceneWeather')) await game.settings.set('sacadia', 'calendarSceneWeather', true);
          await game.settings.set('sacadia', 'calendarFxAsked', false);
          await scene.update({ 'flags.sacadia.travel': deleteKey(), 'flags.sacadia.calendarShown': deleteKey(), 'flags.indy-route': deleteKey(),
            'flags.calendaria': deleteKey(), weather: '' });
        }
        assert.deepEqual(errors.errors, []);
      });

      it('map versions: the map is kept as it stands, another is kept and changed, and each is shown again as it was left', async () => {
        assert.match(stage().querySelector('.ms-versions').textContent, /no versions yet/);
        const keep = async (name) => {
          stage().querySelector('input[name="newName"]').value = name;
          stage().querySelector('[data-action="newVersion"]').click();
          await until(() => byName(name) && versions().current === byName(name).id && rowOf(name)?.classList.contains('current'), { what: `the version ${name}` });
        };
        await keep('The wall whole');
        await keep('The wall breached');
        assert.deepEqual(versions().list.map((v) => v.name), ['The wall whole', 'The wall breached'], 'in the order kept');
        assert.exists(rowOf('The wall whole').querySelector('[data-action="showVersion"]'));
        assert.isNull(rowOf('The wall breached').querySelector('[data-action="showVersion"]'), 'the one on show has no Show');
        // The breach: a wall out, rubble in, another picture; and in the play, a door opened, the sentry moved, a
        // day's mark from the Travel Ledger.
        await scene.deleteEmbeddedDocuments('Wall', [wallA.id]);
        const [rubble] = await scene.createEmbeddedDocuments('Tile', [{ x: 500, y: 300, width: 200, height: 200, texture: { src: RUBBLE } }]);
        await game.sacadia.setMapVersionImage(byName('The wall breached').id, level.id, BREACHED);
        assert.equal(picture(), BREACHED, 'the picture of the version on show is the map\'s');
        await scene.updateEmbeddedDocuments('Wall', [{ _id: door.id, ds: CONST.WALL_DOOR_STATES.OPEN }]);
        await token.update({ x: 700, y: 700 }, { animate: false });
        const [mark] = await scene.createEmbeddedDocuments('Tile', [{ x: 100, y: 100, width: 100, height: 100, texture: { src: RUBBLE }, flags: { sacadia: { travelDay: 1 } } }]);
        const sameWall = scene.walls.get(wallB.id);
        const sameLamp = scene.lights.get(lamp.id);
        await until(() => /denim090/.test(rowOf('The wall breached')?.querySelector('.ms-file')?.textContent ?? ''), { what: 'the window to name the picture' });
        await shot('stage-versions');
        // Back to the whole wall.
        rowOf('The wall whole').querySelector('[data-action="showVersion"]').click();
        await until(() => versions().current === byName('The wall whole').id, { what: 'the whole wall on show' });
        assert.exists(scene.walls.get(wallA.id), 'the wall is back, under its own id');
        assert.deepEqual(scene.walls.get(wallA.id).c, [400, 400, 800, 400]);
        assert.isUndefined(scene.tiles.get(rubble.id), 'the rubble is gone');
        assert.equal(picture(), WHOLE, 'and the picture is the whole wall\'s');
        // (Compared as booleans: a failed identity check would have the runner print two whole documents.)
        assert.isTrue(scene.walls.get(wallB.id) === sameWall, 'a wall both versions share was never touched');
        assert.isTrue(scene.lights.get(lamp.id) === sameLamp, 'nor the lamp');
        assert.equal(scene.walls.get(door.id).ds, CONST.WALL_DOOR_STATES.OPEN, 'the door is as open as it stood');
        assert.deepEqual([token._source.x, token._source.y], [700, 700], 'the sentry stays where he went');
        assert.exists(scene.tiles.get(mark.id), "the day's mark is the play's: it stays");
        await until(() => rowOf('The wall whole')?.classList.contains('current') && rowOf('The wall breached')?.querySelector('[data-action="showVersion"]'), { what: 'the window to follow' });
        assert.match(rowOf('The wall breached').querySelector('.ms-file').textContent, /denim090/, 'what is kept for the other still names its picture');
        // And the breach again, from a macro, by name: as it was left.
        const shown = await game.sacadia.showMapVersion('the wall BREACHED');
        assert.equal(shown.name, 'The wall breached');
        assert.isAbove(shown.changed, 0);
        assert.isUndefined(scene.walls.get(wallA.id));
        assert.exists(scene.tiles.get(rubble.id), 'the rubble under its own id');
        assert.equal(picture(), BREACHED);
        assert.isTrue(scene.walls.get(wallB.id) === sameWall);
        assert.exists(scene.tiles.get(mark.id));
        assert.deepEqual(await game.sacadia.showMapVersion('The wall breached'), { id: shown.id, name: shown.name, changed: 0 }, 'already on show: nothing to do');
        assert.isNull(await game.sacadia.showMapVersion('The wall on fire'), 'no such version');
        await scene.deleteEmbeddedDocuments('Tile', [mark.id]);
        assert.deepEqual(errors.errors, []);
      });

      it('a version takes another picture while it is not on show, is renamed in place, and is forgotten', async () => {
        const whole = byName('The wall whole');
        await game.sacadia.setMapVersionImage(whole.id, level.id, 'ui/denim065.png');
        assert.equal(picture(), BREACHED, 'the map on show is untouched');
        await until(() => /denim065/.test(rowOf('The wall whole')?.querySelector('.ms-file')?.textContent ?? ''), { what: 'the window to name it' });
        await game.sacadia.showMapVersion(whole.id);
        assert.equal(picture(), 'ui/denim065.png', 'shown, it has its new picture');
        const name = stage().querySelector(`input[data-version-name="${whole.id}"]`);
        name.value = 'The wall mended';
        name.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => byName('The wall mended')?.id === whole.id, { what: 'the new name' });
        // Forgetting the one on show leaves the map as it is, and says it is no version's.
        await until(() => rowOf('The wall mended')?.querySelector('[data-action="deleteVersion"]'), { what: 'the row' });
        rowOf('The wall mended').querySelector('[data-action="deleteVersion"]').click();
        await until(() => !byName('The wall mended'), { what: 'the version to go' });
        assert.equal(versions().current, '');
        assert.equal(picture(), 'ui/denim065.png');
        await until(() => stage().querySelector('.ms-hint.warn'), { what: 'the window to say the map is adrift' });
        // The last one gone, the scene keeps nothing.
        rowOf('The wall breached').querySelector('[data-action="deleteVersion"]').click();
        await until(() => !scene.flags.sacadia?.mapVersions, { what: 'the versions to be gone from the scene' });
        await until(() => /no versions yet/.test(stage().querySelector('.ms-versions').textContent), { what: 'the window to say so' });
        assert.deepEqual(errors.errors, []);
      });

      it('a map with two levels: the window follows the map in view, and a version has a picture for each level', async () => {
        const two = fx.track(await Scene.create({ name: `${PREFIX} Two Floors`, width: 1200, height: 1200, grid: { size: 100, distance: 5 },
          levels: [{ name: 'Ground', sort: 100, elevation: { bottom: null, top: 10 }, background: { src: WHOLE } },
            { name: 'Wall Top', sort: 200, elevation: { bottom: 10, top: null }, background: { src: null } }] }));
        await scrollingTextDone();
        // (Each picture shown above redrew the canvas, and Foundry won't change maps while it is drawing.)
        await until(() => canvas.ready && !canvas.loading, { timeout: 90000, what: 'the canvas to finish drawing the first map' });
        await two.view();
        await until(() => canvas.ready && canvas.scene?.id === two.id, { timeout: 20000, what: 'the second map' });
        await until(() => /Two Floors/.test(stage()?.querySelector('.window-title')?.textContent ?? ''), { what: 'the window to follow the map in view' });
        const [ground, top] = two.levels.contents.sort((a, b) => a.sort - b.sort);
        const [upper] = await two.createEmbeddedDocuments('Wall', [{ c: [200, 200, 600, 200], levels: [top.id] }]);
        const first = await game.sacadia.newMapVersion(two, 'By day');
        const second = await game.sacadia.newMapVersion(two, 'Ablaze');
        await until(() => stage().querySelectorAll('.ms-version').length === 2, { what: 'both versions in the window' });
        const row = stage().querySelector(`.ms-version[data-version="${second}"]`);
        assert.deepEqual([...row.querySelectorAll('.ms-level')].map((e) => e.textContent), ['Ground', 'Wall Top'], 'a picture for each level, by name');
        assert.deepEqual([...row.querySelectorAll('.ms-file')].map((e) => e.textContent), ['denim075.png', 'no picture']);
        await game.sacadia.setMapVersionImage(second, top.id, BREACHED, two);
        await two.deleteEmbeddedDocuments('Wall', [upper.id]);
        await game.sacadia.showMapVersion(first, two);
        assert.deepEqual([two.levels.get(ground.id).background.src, two.levels.get(top.id).background.src], [WHOLE, null]);
        assert.deepEqual([...two.walls.get(upper.id).levels], [top.id], 'the wall back on its own level');
        await game.sacadia.showMapVersion('Ablaze', two);
        assert.deepEqual([two.levels.get(ground.id).background.src, two.levels.get(top.id).background.src], [WHOLE, BREACHED]);
        assert.isUndefined(two.walls.get(upper.id));
        assert.deepEqual(errors.errors, []);
      });
    });
  }, { displayName: 'Sacadia: the map, its weather and its versions' });
}
