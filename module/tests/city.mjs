/**
 * City Building, phase 1 (rules/city/), in a live world: the setting brings the GM's hex control, the hex layer draws the
 * grid and opens the inspector on the hex clicked, the inspector sets base values and pins on a hex under its stable id, a
 * registered rule derives from the whole map, and a square-grid scene's overlay grid changes without losing hex data.
 * With Augur: Nexus on (`QUENCH_MODULES=augur-nexus`), phase 2: hexes take an organization as owner and are filled with its
 * color, for everyone who may see it, and follow it when it changes or goes. Everything it makes is deleted afterwards,
 * its organizations too, and the setting is put back as it was.
 */
import { PREFIX, until, sleep, fixture, recordErrors, scrollingTextDone } from './support.mjs';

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
  }, { displayName: 'Sacadia: City Building' });
}
