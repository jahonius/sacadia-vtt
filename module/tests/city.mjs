/**
 * City Building, phase 1 (rules/city/), in a live world: the setting brings the GM's hex control, the hex layer draws the
 * grid and opens the inspector on the hex clicked, the inspector sets base values and pins on a hex under its stable id, a
 * registered rule derives from the whole map, and a square-grid scene's overlay grid changes without losing hex data.
 * With Augur: Nexus on (`QUENCH_MODULES=augur-nexus`), phase 2: hexes take an organization as owner and are filled with its
 * color, for everyone who may see it, and follow it when it changes or goes. Phase 3: buildings in hexes, added, renamed,
 * hidden and removed in the inspector, drawn with their names, carried along when the grid changes. Phase 4: roads laid
 * between buildings with the road tool and the real mouse, drawn dashed, seen by the rules, listed and removed in the
 * inspector, carried along when the grid changes. Everything it makes is deleted afterwards, its organizations too, and
 * the setting is put back as it was.
 */
import { PREFIX, until, sleep, fixture, recordErrors, scrollingTextDone, stubDialogs, autoAnswer } from './support.mjs';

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

export function registerCity(quench) {
  quench.registerBatch('sacadia.city', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('City Building: hex maps', function () {
      this.timeout(60000);
      const fx = fixture();
      const TEST_PROPS = ['quenchFarmland', 'quenchBroken'];
      let errors, wasOn, scene, target, id;
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const field = (name) => inspector()?.querySelector(`[name="${name}"]`);
      const row = (key) => inspector()?.querySelector(`tr[data-property="${key}"]`);
      const map = (s = scene) => api().hexMap(s);
      const key = ({ i, j }) => `${i}_${j}`;
      // Change a field in the inspector as the GM would: the form submits on change.
      const change = (name, value) => {
        const input = field(name);
        if (input.type === 'checkbox') input.checked = value;
        else input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };

      before(async () => {
        fx.start();
        errors = recordErrors();
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (wasOn) await game.settings.set('sacadia', 'cityBuilding', false);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Hex Map`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        for (const k of TEST_PROPS) api().unregisterHexProperty(k);
        canvas.tokens?.activate();
        if (game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors.stop();
        await fx.cleanup();
      });

      it('the GM\'s hex control appears when the setting is turned on, and draws the scene\'s hex grid', async () => {
        assert.notProperty(ui.controls.controls, 'sacadiaHexes');
        await game.settings.set('sacadia', 'cityBuilding', true);
        const button = await until(() => ui.controls.element?.querySelector('button[data-control="sacadiaHexes"]'), { what: 'the hex control' });
        assert.isFalse(layer().active);
        assert.equal(layer().drawnCells, 0, 'nothing is drawn while the layer is not active');
        button.click();
        await until(() => layer().active && ui.controls.control?.name === 'sacadiaHexes', { what: 'the hex layer to be active' });
        // 1200 × 1000 at 100px hexes: about 13 columns of 11 rows.
        assert.isAbove(layer().drawnCells, 100);
      });

      it('clicking a hex selects it and opens the inspector on it, and looking writes nothing', async () => {
        const r = canvas.dimensions.sceneRect;
        await canvas.pan({ x: r.x + r.width / 2, y: r.y + r.height / 2, scale: 1 });
        // A hex of the scene whose centre shows on the board (windows lie over parts of it).
        const board = canvas.app.view;
        const onBoard = (p) => document.elementFromPoint(p.x, p.y) === board;
        let p = null;
        for (let y = 120; !p && y < window.innerHeight - 120; y += 40) {
          for (let x = 120; !p && x < window.innerWidth - 120; x += 40) {
            if (!onBoard({ x, y })) continue;
            const o = canvas.grid.getOffset(canvas.canvasCoordinatesFromClient({ x, y }));
            const c = canvas.grid.getCenterPoint(o);
            const pc = canvas.clientCoordinatesFromCanvas(c);
            if (r.contains(c.x, c.y) && onBoard(pc)) { target = { i: o.i, j: o.j }; p = pc; }
          }
        }
        assert.exists(p, 'a hex shows on the board');
        const before = JSON.stringify(scene.flags.sacadia?.hexMap ?? null);
        if (window.__quenchMouse) await window.__quenchMouse([['move', p.x, p.y], ['down'], ['up']]);
        else layer().select(target); // Quench run by hand: no real mouse
        await until(() => row('arableCap'), { what: 'the inspector' });
        assert.deepEqual(layer().selected, target);
        assert.include(inspector().querySelector('.hx-where').textContent, `Hex ${target.i}, ${target.j}`);
        assert.exists(inspector().querySelector('.hx-new'), 'it says the cell has no data yet');
        for (const k of ['arableCap', 'naturalDefense', 'tradeAccess']) assert.exists(row(k), k);
        // With Nexus on, the owner is a list, even before there are organizations to choose from.
        if (game.modules.get('augur-nexus')?.active) assert.equal(field('base.owner')?.tagName, 'SELECT');
        assert.equal(JSON.stringify(scene.flags.sacadia?.hexMap ?? null), before);
      });

      it('setting a base value in the inspector records the hex under a new id, and a second value joins it', async () => {
        change('base.arableCap', 3);
        id = await until(() => map().ids[key(target)], { what: 'the hex record' });
        assert.deepEqual(map().hexes[id], { i: target.i, j: target.j, base: { arableCap: 3 }, pins: {} });
        await until(() => inspector().querySelector('.hx-id')?.textContent.includes(id), { what: 'the inspector to show the id' });
        change('base.naturalDefense', 2);
        await until(() => map().hexes[id].base.naturalDefense === 2, { what: 'the second value' });
        assert.deepEqual(map().ids, { [key(target)]: id }, 'still one hex, under the same id');
        assert.deepEqual(map().hexes[id].base, { arableCap: 3, naturalDefense: 2 });
      });

      it('a pin overrides the derived value, and unpinning takes the pin away', async () => {
        await until(() => field('base.naturalDefense')?.value === '2', { what: 'the inspector to catch up' });
        change('base.tradeAccess', 1);
        await until(() => map().hexes[id].base.tradeAccess === 1 && field('pinned.tradeAccess'), { what: 'the trade access base' });
        change('pinned.tradeAccess', true);
        // Pinned at the value it had (the derived one), then changed.
        await until(() => map().hexes[id].pins.tradeAccess === 1, { what: 'the pin' });
        await until(() => field('pin.tradeAccess') && !field('pin.tradeAccess').disabled, { what: 'the pin field to open' });
        change('pin.tradeAccess', 5);
        await until(() => map().hexes[id].pins.tradeAccess === 5, { what: 'the pinned value' });
        const resolved = api().resolve(scene).get(id).tradeAccess;
        assert.include(resolved, { base: 1, derived: 1, pinned: true, pin: 5, value: 5 });
        await until(() => row('tradeAccess')?.classList.contains('pinned') && field('pin.tradeAccess')?.value === '5', { what: 'the inspector to show the pin' });
        assert.exists(row('tradeAccess').querySelector('.hx-pin.counts'), 'the pin is marked as the value that counts');
        change('pinned.tradeAccess', false);
        await until(() => !Object.hasOwn(map().hexes[id].pins, 'tradeAccess'), { what: 'the pin to go' });
        assert.deepEqual(map().hexes[id].pins, {}, 'the key is removed, not set to null');
        assert.include(api().resolve(scene).get(id).tradeAccess, { pinned: false, value: 1 });
      });

      it('a registered rule derives from the whole map, and a rule that throws keeps the base and says why', async () => {
        api().registerHexProperty('quenchFarmland', {
          label: 'Farmland nearby',
          derive: ({ hex, hexes }) => hexes.filter((h) => h.id !== hex.id).reduce((n, h) => n + (h.base?.arableCap ?? 0), 0),
        });
        const next = { i: target.i, j: target.j + 1 };
        const id2 = await api().setHexBase(next, { arableCap: 4 }, scene);
        assert.notEqual(id2, id);
        const resolved = api().resolve(scene);
        assert.equal(resolved.get(id).quenchFarmland.derived, 4);
        assert.equal(resolved.get(id2).quenchFarmland.derived, 3);
        await until(() => row('quenchFarmland')?.querySelector('.hx-value')?.textContent.trim() === '4', { what: 'the rule in the inspector' });
        assert.exists(row('quenchFarmland').querySelector('.fa-gears'), 'marked as ruled');

        api().registerHexProperty('quenchBroken', { base: 2, derive: () => { throw new Error('this rule broke'); } });
        assert.include(api().resolve(scene).get(id).quenchBroken, { derived: 2, value: 2, error: 'this rule broke' });
        await api().inspect(target, scene);
        await until(() => row('quenchBroken')?.querySelector('.warn[data-tooltip="this rule broke"]'), { what: 'the broken rule\'s warning' });
        if (window.__quenchScreenshot) {
          const c = canvas.grid.getCenterPoint(target);
          await canvas.pan({ x: c.x + 250, y: c.y, scale: 1 });
          foundry.applications.instances.get('sacadia-hex-inspector')?.setPosition({ left: window.innerWidth / 2 - 40, top: 120 });
          await window.__quenchMouse?.([['move', 5, window.innerHeight / 2]]);
          await shot('city-inspector');
        }
        for (const k of TEST_PROPS) api().unregisterHexProperty(k);
      });

      it('a square-grid scene\'s overlay grid changes, and its hexes keep their data in the cells under their old centres', async () => {
        const sq = fx.track(await Scene.create({ name: `${PREFIX} Square Map`, width: 1200, height: 1000, grid: { size: 100, distance: 5 } }));
        const g0 = api().hexGrid(sq);
        assert.isTrue(g0.isHexagonal);
        assert.equal(g0.size, 100);
        const a = { i: 2, j: 3 };
        const b = { i: 5, j: 6 };
        const idA = await api().setHexBase(a, { arableCap: 7 }, sq);
        const idB = await api().pinHex(b, 'naturalDefense', 9, sq);
        assert.deepEqual(map(sq).ids, { [key(a)]: idA, [key(b)]: idB });

        const g1 = new foundry.grid.HexagonalGrid({ size: 150, columns: true, even: false });
        const ea = g1.getOffset(g0.getCenterPoint(a));
        const eb = g1.getOffset(g0.getCenterPoint(b));
        assert.deepEqual(await api().configureHexGrid({ size: 150, columns: true }, sq), [], 'every hex found a cell');
        const m = map(sq);
        assert.deepEqual(m.grid, { size: 150, columns: true, even: false });
        assert.deepEqual(m.ids, { [key(ea)]: idA, [key(eb)]: idB }, 'the cell map is replaced: the old cells are gone');
        assert.deepEqual(m.hexes[idA], { i: ea.i, j: ea.j, base: { arableCap: 7 }, pins: {} });
        assert.deepEqual(m.hexes[idB], { i: eb.i, j: eb.j, base: {}, pins: { naturalDefense: 9 } });
        const g2 = api().hexGrid(sq);
        assert.equal(g2.size, 150);
        assert.isTrue(g2.columns);

        let refused = null;
        try { await api().configureHexGrid({ size: 50 }, scene); } catch (err) { refused = err; }
        assert.match(refused?.message ?? '', /hex grid of its own/, 'a scene with a hex grid of its own keeps it');
      });

      it('without Augur: Nexus no hex has an owner, and none is colored', function () {
        if (game.modules.get('augur-nexus')?.active) return this.skip();
        assert.notInclude(api().hexProperties().map((p) => p.key), 'owner');
        assert.deepEqual(api().factions(), []);
        assert.deepEqual(layer().drawnTerritories, []);
      });

      it('turned off while the GM is on it, the control goes and the controls move to the tokens\'', async () => {
        layer().activate();
        await until(() => ui.controls.control?.name === 'sacadiaHexes' && layer().active, { what: 'the hex layer' });
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => !ui.controls.controls.sacadiaHexes && ui.controls.control?.name === 'tokens' && canvas.tokens.active,
          { what: 'the controls to leave the hex control' });
        assert.notExists(ui.controls.element.querySelector('button[data-control="sacadiaHexes"]'));
        assert.isFalse(layer().active);
        assert.equal(layer().drawnCells, 0, 'the overlay is cleared');
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });
    describe('City Building: faction colors (Augur: Nexus)', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, wasOn, scene, nexus, red, blue, player, folders;
      const made = [];
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const drawn = (id) => layer().drawnTerritories.find((t) => t.id === id);
      const owner = (offset) => api().hexAt(offset, scene).base.owner;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const field = (name) => inspector()?.querySelector(`[name="${name}"]`);
      const change = (name, value) => {
        const input = field(name);
        input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const A = { i: 4, j: 4 };
      const A2 = { i: 4, j: 5 }; // A's neighbour in the same row
      const B = { i: 6, j: 8 };

      before(async function () {
        if (!game.modules.get('augur-nexus')?.active) return this.skip();
        fx.start();
        errors = recordErrors();
        nexus = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/factions.js'));
        folders = new Set(game.folders.map((f) => f.id));
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Territories`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
        // Nexus 1.5.9 and later make organizations only with one of Augur's premium modules.
        try {
          red = await nexus.createFaction({ display: { name: `${PREFIX} Red Hand`, color: '#c03030' } });
          made.push(red);
          blue = await nexus.createFaction({ display: { name: `${PREFIX} Blue Lantern`, color: '#3050c0' } });
          made.push(blue);
        } catch (err) {
          console.warn('Sacadia | Quench: Augur: Nexus would not make organizations here, so faction colors are not tested.', err);
          return this.skip();
        }
        player = fx.track(await User.create({ name: `${PREFIX} Player`, role: CONST.USER_ROLES.PLAYER }));
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        for (const f of made) await nexus?.deleteFaction(f.id).catch(() => null);
        // The folder Nexus made for them, if it made one and it's empty now.
        for (const f of game.folders.filter((x) => !folders?.has(x.id) && x.type === 'JournalEntry' && !x.contents.length && !x.children.length)) await f.delete();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('the inspector offers Nexus\'s organizations as owners, and the one chosen is stored by its id', async () => {
        assert.includeMembers(api().factions().map((f) => f.id), [red.id, blue.id]);
        await api().inspect(A, scene);
        const select = await until(() => field('base.owner'), { what: 'the owner list' });
        const options = Object.fromEntries([...select.options].map((o) => [o.value, o.textContent.trim()]));
        assert.include(options, { [red.id]: red.display.name, [blue.id]: blue.display.name });
        assert.equal(select.value, '', 'no owner yet');
        change('base.owner', red.id);
        await until(() => owner(A) === red.id, { what: 'the owner to be stored' });
        const swatch = await until(() => inspector().querySelector('tr[data-property="owner"] .hx-swatch'), { what: 'the owner\'s color' });
        assert.equal(swatch.style.backgroundColor, 'rgb(192, 48, 48)');
        assert.include(inspector().querySelector('tr[data-property="owner"] .hx-value').textContent, red.display.name);
      });

      it('owned hexes are filled with their organization\'s color and bordered as one territory, for everyone', async () => {
        await api().setHexOwner(A2, red.id, scene);
        await api().setHexOwner(B, blue.id, scene);
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        canvas.tokens.activate(); // not the GM's control: what everyone sees
        await until(() => drawn(red.id)?.hexes.length === 2 && drawn(blue.id), { what: 'the territories' });
        assert.isFalse(layer().active);
        assert.equal(drawn(red.id).color, '#c03030');
        assert.equal(drawn(blue.id).color, '#3050c0');
        assert.equal(drawn(red.id).edges.length, 10, 'two neighbouring hexes: their shared side is no border');
        assert.equal(drawn(blue.id).edges.length, 6);
        if (window.__quenchScreenshot) {
          const c = canvas.grid.getCenterPoint({ i: 5, j: 6 });
          await canvas.pan({ x: c.x, y: c.y, scale: 1 });
          await shot('city-territory');
        }
      });

      it('changing the organization\'s color in Nexus recolors its hexes', async () => {
        await nexus.updateFaction(red.id, { display: { color: '#20a040' } });
        await until(() => drawn(red.id)?.color === '#20a040', { what: 'the new color' });
        assert.equal(drawn(red.id).hexes.length, 2);
      });

      it('a player sees only the organizations Nexus shows them; the GM sees them all', async () => {
        await nexus.setFactionPlayerVisibility(red.id, 'show');
        await nexus.setFactionPlayerVisibility(blue.id, 'hide');
        await until(() => {
          const ids = api().territoryView(scene, player).map((t) => t.id);
          return ids.includes(red.id) && !ids.includes(blue.id);
        }, { what: 'the player\'s view' });
        assert.includeMembers(api().territoryView(scene).map((t) => t.id), [red.id, blue.id]);
        assert.exists(drawn(blue.id), 'drawn for the GM');
      });

      it('a deleted organization\'s hexes keep their owner but lose their color, and saving the hex keeps the owner', async () => {
        await nexus.deleteFaction(blue.id);
        made.splice(made.indexOf(blue), 1);
        await until(() => !drawn(blue.id), { what: 'the color to go' });
        assert.equal(owner(B), blue.id);
        await api().inspect(B, scene);
        const select = await until(() => field('base.owner'), { what: 'the owner list' });
        assert.equal(select.value, blue.id);
        assert.include(select.selectedOptions[0].textContent, 'Unknown');
        change('base.arableCap', 2);
        await until(() => api().hexAt(B, scene).base.arableCap === 2, { what: 'the other field' });
        assert.equal(owner(B), blue.id, 'still held');
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
      });

      it('clearing an owner takes the hex out of the territory', async () => {
        const before = Object.keys(api().hexMap(scene).ids).length;
        assert.isNull(await api().setHexOwner({ i: 9, j: 9 }, '', scene), 'clearing a cell with no data records nothing');
        assert.equal(Object.keys(api().hexMap(scene).ids).length, before);
        await api().setHexOwner(A2, '', scene);
        await until(() => drawn(red.id)?.hexes.length === 1, { what: 'the smaller territory' });
        assert.equal(drawn(red.id).edges.length, 6);
        assert.deepEqual([...api().territories(scene).keys()], [red.id, blue.id], 'the deleted one still holds its hex in the data');
      });

      it('with City Building off, no hex is colored', async () => {
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => layer().drawnTerritories.length === 0, { what: 'the colors to go' });
        await game.settings.set('sacadia', 'cityBuilding', true);
        await until(() => drawn(red.id), { what: 'the colors to come back' });
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });
    describe('City Building: buildings', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, scene, player;
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const field = (name) => inspector()?.querySelector(`[name="${name}"]`);
      const change = (name, value) => {
        const input = field(name);
        if (input.type === 'checkbox') input.checked = value;
        else input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const listed = (scene_ = scene) => api().buildings(scene_);
      const drawn = (id) => layer().drawnBuildings.find((b) => b.id === id);
      const hexId = (offset, s_ = scene) => api().hexAt(offset, s_).id;
      const A = { i: 4, j: 4 };
      const B = { i: 6, j: 7 };
      const C = { i: 2, j: 8 };
      let mine, city, camp;

      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs(autoAnswer);
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Buildings`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
        player = fx.track(await User.create({ name: `${PREFIX} Builder's Player`, role: CONST.USER_ROLES.PLAYER }));
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        for (const k of ['quenchIndustry']) api().unregisterHexProperty(k);
        api().unregisterBuildingType('quenchTower');
        stub?.restore();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('the inspector adds a building of the type chosen, with the name typed, to the hex', async () => {
        layer().activate();
        await api().inspect(A, scene);
        await until(() => field('newBuilding.type'), { what: 'the add row' });
        assert.exists(inspector().querySelector('.hx-buildings .hx-empty'), 'no buildings yet');
        assert.deepEqual([...field('newBuilding.type').options].map((o) => o.value), ['mine', 'loggingSite', 'city']);
        field('newBuilding.type').value = 'mine';
        field('newBuilding.name').value = 'Deepdelve';
        inspector().querySelector('[data-action="addBuilding"]').click();
        await until(() => listed().length === 1, { what: 'the building' });
        mine = listed()[0];
        assert.include(mine, { hex: hexId(A), type: 'mine', name: 'Deepdelve', hidden: false });
        assert.isString(hexId(A), 'the hex got its id');
        await until(() => inspector().querySelector(`[data-building-id="${mine.id}"]`), { what: 'the building\'s row' });
        assert.equal(field('newBuilding.name').value, '', 'the add row is ready for another');
      });

      it('buildings are drawn in their hex with their names, side by side when they share one, for everyone', async () => {
        city = await api().addBuilding(A, { type: 'city', name: 'Kish' }, scene);
        camp = await api().addBuilding(B, { type: 'loggingSite' }, scene);
        canvas.tokens.activate(); // what everyone sees
        await until(() => drawn(mine.id) && drawn(city) && drawn(camp), { what: 'the buildings on the map' });
        const c = canvas.grid.getCenterPoint(A);
        const [m, k] = [drawn(mine.id), drawn(city)];
        assert.deepEqual([m.y, k.y], [c.y, c.y]);
        assert.isTrue(m.x < c.x && k.x > c.x, 'the first on the left, the second on the right');
        assert.deepEqual([m.above, k.above], [true, false], 'one named above, the other beneath');
        assert.deepEqual([m.name, k.name, drawn(camp).name], ['Deepdelve', 'Kish', '']);
        assert.include(drawn(camp), { x: canvas.grid.getCenterPoint(B).x, y: canvas.grid.getCenterPoint(B).y, icon: 'icons/svg/oak.svg' });
        assert.deepEqual(api().buildingView(scene, player).map((b) => b.id).sort(), [mine.id, city, camp].sort(), 'a player sees them too');
        if (window.__quenchScreenshot) {
          await canvas.pan({ x: c.x + 100, y: c.y, scale: 1.5 });
          await until(() => foundry.canvas.getTexture('icons/svg/cave.svg') && foundry.canvas.getTexture('icons/svg/oak.svg'), { what: 'the symbols' });
          await shot('city-buildings');
        }
      });

      it('the inspector renames a building and hides it from players, who then don\'t see it', async () => {
        await api().inspect(A, scene);
        await until(() => field(`buildings.${mine.id}.name`), { what: 'the building\'s row' });
        change(`buildings.${mine.id}.name`, '  Deepdelve Mine ');
        await until(() => listed().find((b) => b.id === mine.id).name === 'Deepdelve Mine', { what: 'the new name' });
        await until(() => field(`buildings.${mine.id}.hidden`), { what: 'the row again' });
        change(`buildings.${mine.id}.hidden`, true);
        await until(() => listed().find((b) => b.id === mine.id).hidden === true, { what: 'it to be hidden' });
        assert.notInclude(api().buildingView(scene, player).map((b) => b.id), mine.id, 'hidden from the player');
        await until(() => drawn(mine.id)?.hidden === true && drawn(mine.id).name === 'Deepdelve Mine', { what: 'the GM to still see it' });
        assert.equal(listed().find((b) => b.id === city).name, 'Kish', 'the other building is untouched');
      });

      it('a property\'s rule counts the buildings in its hex', async () => {
        api().registerHexProperty('quenchIndustry', { label: 'Industry',
          derive: ({ hex, buildings }) => buildings.filter((b) => b.hex === hex.id && b.type === 'mine').length });
        assert.equal(api().resolve(scene).get(hexId(A)).quenchIndustry.value, 1);
        assert.equal(api().resolve(scene).get(hexId(B)).quenchIndustry.value, 0);
        await api().inspect(A, scene);
        await until(() => inspector().querySelector('tr[data-property="quenchIndustry"] .hx-value')?.textContent.trim() === '1',
          { what: 'the rule in the inspector' });
        api().unregisterHexProperty('quenchIndustry');
      });

      it('removing a building asks first, then takes it off the map', async () => {
        await api().inspect(A, scene);
        const button = await until(() => inspector().querySelector(`[data-building-id="${city}"] [data-action="removeBuilding"]`), { what: 'the remove button' });
        const asked = stub.calls.length;
        button.click();
        await until(() => !listed().some((b) => b.id === city), { what: 'the building to go' });
        assert.equal(stub.calls.slice(asked).filter((c) => c.kind === 'confirm').length, 1, 'asked once');
        assert.notProperty(api().hexMap(scene).buildings, city, 'removed, not set to null');
        await until(() => !drawn(city), { what: 'it to leave the map' });
      });

      it('moving a building puts it in another hex', async () => {
        await api().moveBuilding(camp, C, scene);
        assert.equal(listed().find((b) => b.id === camp).hex, hexId(C));
        await until(() => drawn(camp)?.x === canvas.grid.getCenterPoint(C).x, { what: 'it to move on the map' });
      });

      it('a building of a type no longer registered keeps its type, shown as unknown, when renamed', async () => {
        api().registerBuildingType('quenchTower', { label: 'Tower', icon: 'icons/svg/tower.svg' });
        const tower = await api().addBuilding(C, { type: 'quenchTower', name: 'Old Watch' }, scene);
        api().unregisterBuildingType('quenchTower');
        await api().inspect(C, scene);
        const select = await until(() => field(`buildings.${tower}.type`), { what: 'the tower\'s row' });
        assert.equal(select.value, 'quenchTower');
        assert.include(select.selectedOptions[0].textContent, 'Unknown');
        change(`buildings.${tower}.name`, 'New Watch');
        await until(() => listed().find((b) => b.id === tower).name === 'New Watch', { what: 'the new name' });
        assert.equal(listed().find((b) => b.id === tower).type, 'quenchTower', 'its type kept');
        await until(() => drawn(tower), { what: 'the tower on the map' });
        assert.include(drawn(tower), { known: false, icon: 'icons/svg/hazard.svg' });
      });

      it('a square map\'s buildings go with their hexes when its overlay grid changes', async () => {
        const sq = fx.track(await Scene.create({ name: `${PREFIX} Square Buildings`, width: 1200, height: 1000, grid: { size: 100, distance: 5 } }));
        const a = { i: 2, j: 3 };
        const id = await api().addBuilding(a, { type: 'city', name: 'Ardus' }, sq);
        const hex = hexId(a, sq);
        const g0 = api().hexGrid(sq);
        const to = new foundry.grid.HexagonalGrid({ size: 150, columns: true, even: false }).getOffset(g0.getCenterPoint(a));
        await api().configureHexGrid({ size: 150, columns: true }, sq);
        assert.equal(listed(sq).find((b) => b.id === id).hex, hex, 'still in the same hex');
        const view = api().buildingView(sq).find((b) => b.id === id);
        const c = api().hexGrid(sq).getCenterPoint(to);
        assert.deepEqual([view.x, view.y], [c.x, c.y], 'drawn in the hex\'s new cell');
      });

      it('with City Building off, no building is drawn', async () => {
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => layer().drawnBuildings.length === 0, { what: 'the buildings to go' });
        await game.settings.set('sacadia', 'cityBuilding', true);
        await until(() => layer().drawnBuildings.length > 0, { what: 'them to come back' });
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });

    describe('City Building: roads', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, scene, player, quenchAt;
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const hexId = (offset, s_ = scene) => api().hexAt(offset, s_).id;
      const roads = (s_ = scene) => api().roads(s_);
      const drawnRoad = (id) => layer().drawnRoads.find((r) => r.id === id);
      const drawnBuilding = (id) => layer().drawnBuildings.find((b) => b.id === id);
      const same = (a, b) => a.i === b.i && a.j === b.j;
      const centre = (o) => { const c = canvas.grid.getCenterPoint(o); return { x: c.x, y: c.y }; };
      // The city and the mine at the road's ends, the hex it bends through, and a logging camp off to the side.
      const A = { i: 3, j: 3 };
      const W = { i: 6, j: 5 };
      const B = { i: 3, j: 8 };
      const C = { i: 7, j: 2 };
      let city, mine, camp, road, spur;
      // A click on the canvas with the real mouse, where the board shows (Quench run by hand: as the road tool takes it).
      const click = async (p, button = 'left') => {
        if (!window.__quenchMouse) return button === 'left' ? layer().roadClick(p) : layer().cancelRoad();
        const c = canvas.clientCoordinatesFromCanvas(p);
        assert.equal(document.elementFromPoint(c.x, c.y), canvas.app.view, `the board shows at (${Math.round(c.x)}, ${Math.round(c.y)})`);
        await window.__quenchMouse([['move', c.x, c.y, { steps: 4 }], ['down', { button }], ['up', { button }]]);
        await sleep(400); // no double click
      };
      const move = async (p) => {
        if (!window.__quenchMouse) return;
        const c = canvas.clientCoordinatesFromCanvas(p);
        await window.__quenchMouse([['move', c.x, c.y, { steps: 4 }]]);
        await sleep(100);
      };

      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs(autoAnswer);
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Roads`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
        player = fx.track(await User.create({ name: `${PREFIX} Roads' Player`, role: CONST.USER_ROLES.PLAYER }));
        city = await api().addBuilding(A, { type: 'city', name: 'Kish' }, scene);
        mine = await api().addBuilding(B, { type: 'mine', name: 'Deepdelve' }, scene);
        camp = await api().addBuilding(C, { type: 'loggingSite', name: 'Tall Pines' }, scene);
        // The Quench window tucked into a corner, out of the clicks' way.
        const app = globalThis.quench?.app;
        quenchAt = app?.position ? { ...app.position } : null;
        app?.setPosition?.({ left: window.innerWidth - 260, top: window.innerHeight - 120, width: 250, height: 110 });
      });
      after(async () => {
        layer()?.cancelRoad();
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        api().unregisterHexProperty('quenchTraffic');
        if (quenchAt) globalThis.quench?.app?.setPosition(quenchAt);
        canvas.tokens?.activate();
        stub?.restore();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('the road tool lays a road with clicks: on a building, on a hex to pass through, on another building', async () => {
        const control = await until(() => ui.controls.element?.querySelector('button[data-control="sacadiaHexes"]'), { what: 'the hex control' });
        control.click();
        await until(() => layer().active, { what: 'the hex layer' });
        const tool = await until(() => ui.controls.element?.querySelector('button[data-tool="road"]'), { what: 'the road tool' });
        tool.click();
        await until(() => ui.controls.tool?.name === 'road', { what: 'the road tool to be chosen' });
        await until(() => drawnBuilding(city) && drawnBuilding(mine), { what: 'the buildings' });
        const [a, w, b] = [A, W, B].map(centre);
        await canvas.pan({ x: (a.x + b.x) / 2, y: (a.y + w.y) / 2, scale: 1 });
        await sleep(300);

        await click({ x: drawnBuilding(city).x, y: drawnBuilding(city).y });
        assert.include(layer().roadDraft, { from: city }, 'a road is started at the city');
        await click(w);
        assert.deepEqual(layer().roadDraft.via, [W], 'it passes through the hex clicked');
        if (window.__quenchMouse) {
          await move({ x: w.x + 120, y: w.y - 60 });
          const p = layer().roadDraft.pointer;
          assert.approximately(p.x, w.x + 120, 2, 'the road being laid follows the pointer');
          assert.approximately(p.y, w.y - 60, 2);
        }
        assert.equal(roads().length, 0, 'nothing is recorded until it reaches a building');
        await click({ x: drawnBuilding(mine).x, y: drawnBuilding(mine).y });
        await until(() => roads().length === 1, { what: 'the road' });
        road = roads()[0];
        assert.deepEqual(road, { id: road.id, from: city, to: mine, via: [hexId(W)] });
        assert.isString(hexId(W), 'the hex passed through got its id');
        assert.isNull(layer().roadDraft, 'the tool is ready for another road');
      });

      it('the road is drawn dashed from building to building through its hex, for everyone', async () => {
        await until(() => drawnRoad(road.id), { what: 'the road on the map' });
        const r = drawnRoad(road.id);
        const [c, m] = [drawnBuilding(city), drawnBuilding(mine)];
        assert.deepEqual(r.points, [{ x: c.x, y: c.y }, centre(W), { x: m.x, y: m.y }]);
        assert.isFalse(r.hidden);
        assert.deepEqual(api().roadView(scene, player).map((x) => x.id), [road.id], 'a player sees it too');
        // Its course: every cell from the city's hex to the mine's, through the bend, once each.
        const course = api().roadCourses(scene)[0];
        assert.isTrue(same(course.cells[0], A) && same(course.cells.at(-1), B) && course.cells.some((x) => same(x, W)));
        assert.equal(new Set(course.cells.map((x) => `${x.i}_${x.j}`)).size, course.cells.length);
        for (let k = 1; k < course.cells.length; k++) {
          const [p, q] = [course.cells[k - 1], course.cells[k]];
          assert.include(canvas.grid.getAdjacentOffsets(p).map((o) => `${o.i}_${o.j}`), `${q.i}_${q.j}`, 'cell after cell, no gap');
        }
        assert.includeMembers(course.hexes, [hexId(A), hexId(W), hexId(B)]);
        if (window.__quenchScreenshot) {
          await canvas.pan({ x: (c.x + m.x) / 2, y: (c.y + centre(W).y) / 2, scale: 1.2 });
          await shot('city-roads');
        }
      });

      it('a rule sees the roads, with the cells each crosses', async () => {
        api().registerHexProperty('quenchTraffic', { label: 'Traffic',
          derive: ({ hex, roads: rs }) => rs.filter((x) => x.cells.some((cell) => same(cell, hex))).length });
        const resolved = api().resolve(scene);
        assert.equal(resolved.get(hexId(W)).quenchTraffic.value, 1);
        assert.equal(resolved.get(hexId(C)).quenchTraffic.value, 0);
        spur = await api().addRoad(city, camp, [], scene);
        assert.equal(api().resolve(scene).get(hexId(A)).quenchTraffic.value, 2, 'both roads leave the city\'s hex');
        await api().inspect(W, scene);
        await until(() => inspector()?.querySelector('tr[data-property="quenchTraffic"] .hx-value')?.textContent.trim() === '1',
          { what: 'the rule in the inspector' });
        api().unregisterHexProperty('quenchTraffic');
      });

      it('a road to a hidden building is the GM\'s only, dimmed', async () => {
        await api().updateBuilding(camp, { hidden: true }, scene);
        await until(() => drawnRoad(spur)?.hidden === true, { what: 'the road to be dimmed' });
        assert.isFalse(drawnRoad(road.id).hidden, 'the other road is not');
        assert.deepEqual(api().roadView(scene, player).map((x) => x.id), [road.id], 'the player doesn\'t see it');
        await api().updateBuilding(camp, { hidden: false }, scene);
        await until(() => drawnRoad(spur)?.hidden === false, { what: 'it to show again' });
      });

      it('the inspector lists the roads through a hex, and removes one, asking first', async () => {
        await api().inspect(A, scene);
        const rows = () => [...(inspector()?.querySelectorAll('.hx-road') ?? [])];
        await until(() => rows().length === 2, { what: 'both roads in the city\'s hex' });
        assert.deepEqual(rows().map((x) => x.querySelector('.hx-road-ends').textContent.replace(/\s+/g, ' ').trim()).sort(),
          ['Kish Deepdelve', 'Kish Tall Pines']);
        await api().inspect(W, scene);
        await until(() => rows().length === 1 && rows()[0].dataset.roadId === road.id, { what: 'the one road through the bend' });
        await api().inspect(C, scene);
        await until(() => rows().length === 1 && rows()[0].dataset.roadId === spur, { what: 'the spur in the camp\'s hex' });
        const asked = stub.calls.length;
        rows()[0].querySelector('[data-action="removeRoad"]').click();
        await until(() => !roads().some((x) => x.id === spur), { what: 'the road to go' });
        assert.equal(stub.calls.slice(asked).filter((x) => x.kind === 'confirm').length, 1, 'asked once');
        assert.notProperty(api().hexMap(scene).roads, spur, 'removed, not set to null');
        await until(() => !drawnRoad(spur) && inspector().querySelector('.hx-roads .hx-empty'), { what: 'it to leave the map and the list' });
      });

      it('a right-click or Escape drops a road being laid; a click off any building starts none', async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        layer().activate();
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'road' });
        await until(() => ui.controls.tool?.name === 'road', { what: 'the road tool' });
        const info = ui.notifications.info;
        let said = null;
        ui.notifications.info = (message, options) => { said = message; return info.call(ui.notifications, message, options); };
        try { await layer().roadClick(centre(W)); } finally { ui.notifications.info = info; }
        assert.isNull(layer().roadDraft, 'no building there');
        assert.equal(said, game.i18n.localize('SACADIA.City.RoadStart'), 'it says to click a building');
        await click({ x: drawnBuilding(city).x, y: drawnBuilding(city).y });
        assert.exists(layer().roadDraft);
        await click(centre(W), 'right');
        assert.isNull(layer().roadDraft, 'a right-click drops it');
        await layer().roadClick({ x: drawnBuilding(city).x, y: drawnBuilding(city).y });
        assert.isTrue(layer()._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })), 'Escape is taken by the road');
        assert.isNull(layer().roadDraft, 'Escape drops it');
        assert.isFalse(layer()._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })), 'then Escape does what it always does');
        await layer().roadClick({ x: drawnBuilding(city).x, y: drawnBuilding(city).y });
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
        await until(() => layer().roadDraft === null, { what: 'another tool to drop it' });
        assert.equal(roads().length, 1, 'no road was laid');
      });

      it('removing a building takes the roads that end at it', async () => {
        const other = await api().addRoad(camp, mine, [C, W], scene);
        assert.equal(roads().length, 2);
        await api().removeBuilding(camp, scene);
        assert.deepEqual(roads().map((x) => x.id), [road.id], 'only the road between the others is left');
        assert.notProperty(api().hexMap(scene).roads, other);
      });

      it('a square map\'s roads go with their hexes when its overlay grid changes', async () => {
        const sq = fx.track(await Scene.create({ name: `${PREFIX} Square Roads`, width: 1200, height: 1000, grid: { size: 100, distance: 5 } }));
        const [p, q, v] = [{ i: 2, j: 2 }, { i: 2, j: 7 }, { i: 5, j: 4 }];
        const from = await api().addBuilding(p, { type: 'city', name: 'Ardus' }, sq);
        const to = await api().addBuilding(q, { type: 'mine' }, sq);
        const id = await api().addRoad(from, to, [v], sq);
        const [hp, hq, hv] = [p, q, v].map((o) => hexId(o, sq));
        const g0 = api().hexGrid(sq);
        const g1 = new foundry.grid.HexagonalGrid({ size: 150, columns: true, even: false });
        const after = [p, v, q].map((o) => g1.getOffset(g0.getCenterPoint(o)));
        await api().configureHexGrid({ size: 150, columns: true }, sq);
        assert.deepEqual(api().roads(sq), [{ id, from, to, via: [hv] }], 'the road keeps its ends and its hex');
        const course = api().roadCourses(sq)[0];
        assert.deepEqual(course.stops.map((x) => x.id), [hp, hv, hq]);
        assert.deepEqual(course.stops.map(({ i, j }) => ({ i, j })), after.map(({ i, j }) => ({ i, j })), 'stopping in the hexes\' new cells');
      });

      it('with City Building off, no road is drawn', async () => {
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => layer().drawnRoads.length === 0, { what: 'the roads to go' });
        await game.settings.set('sacadia', 'cityBuilding', true);
        await until(() => layer().drawnRoads.length === 1, { what: 'them to come back' });
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });
  }, { displayName: 'Sacadia: City Building' });
}
