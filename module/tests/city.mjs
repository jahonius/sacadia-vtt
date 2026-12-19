/**
 * City Building, phase 1 (rules/city/), in a live world: the setting brings the GM's hex control, the hex layer draws the
 * grid and opens the inspector on the hex clicked, the inspector sets base values and pins on a hex under its stable id, a
 * registered rule derives from the whole map, and a square-grid scene's overlay grid changes without losing hex data.
 * With Augur: Nexus on (`QUENCH_MODULES=augur-nexus`), phase 2: hexes take an organization as owner and are filled with its
 * color, for everyone who may see it, and follow it when it changes or goes. Phase 3: buildings in hexes, added, renamed,
 * hidden and removed in the inspector, drawn with their names, carried along when the grid changes. Phase 4: roads laid
 * between buildings with the road tool and the real mouse, drawn dashed, seen by the rules, listed and removed in the
 * inspector, carried along when the grid changes. Phase 5: cities' stats set and pinned in the inspector, rules that see
 * the hexes around a city (and hexes' rules that see the cities), and with Nexus each city standing for a Location, made
 * or picked in the inspector, whose dossier shows the city. Phase 6: townships, made from the inspector (of one hex, or with
 * Nexus of every hex an organization holds), painted with the real mouse, edited in their window, and opened from the
 * organization's dossier. The stats on the map: every hex's as numbers or one stat shading the hexes, chosen in the panel,
 * turned on and off with the button, and hidden from players hex by hex. Everything it makes is deleted afterwards, its organizations and Locations too, and the setting is
 * put back as it was.
 */
import { PREFIX, until, sleep, fixture, recordErrors, scrollingTextDone, stubDialogs, autoAnswer, viewScene } from './support.mjs';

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
        // A fresh world's first scene can take a while to draw (its shaders compile first), and Foundry's own starter scene
        // may be drawing when this asks.
        await viewScene(scene);
        await until(() => layer(), { what: 'the hex layer' });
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

      it('a hex\'s first value, pin or hiding is written with the hex, so no one sees the hex without it', async () => {
        const fresh = fx.track(await Scene.create({ name: `${PREFIX} First Values`, width: 1000, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        const seen = [];
        const hook = Hooks.on('updateScene', (s) => {
          if (s === fresh) seen.push(Object.values(map(fresh).hexes).map(({ base, pins, hidden }) => ({ base, pins, hidden: !!hidden })).at(-1));
        });
        try {
          const hexId = await api().setHexBase({ i: 1, j: 1 }, { arableCap: 3, naturalDefense: 2 }, fresh);
          assert.deepEqual(seen.splice(0), [{ base: { arableCap: 3, naturalDefense: 2 }, pins: {}, hidden: false }]);
          assert.deepEqual(map(fresh).ids, { '1_1': hexId });
          await api().pinHex({ i: 2, j: 2 }, 'tradeAccess', 4, fresh);
          assert.equal(seen.length, 1, 'a pin');
          await api().setHexHidden({ i: 3, j: 3 }, true, fresh);
          assert.equal(seen.length, 2, 'a hiding');
          const at = (o) => api().hexAt(o, fresh);
          assert.deepEqual([at({ i: 2, j: 2 }).pins, at({ i: 3, j: 3 }).hidden], [{ tradeAccess: 4 }, true]);
        } finally { Hooks.off('updateScene', hook); }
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

      it('the borders show over the GM\'s hex grid too, and a held hex isn\'t tinted as one with data', async () => {
        const mid = api().hexGrid(scene).getCenterPoint({ i: 5, j: 6 });
        await canvas.pan({ x: mid.x, y: mid.y, scale: 1 });
        // The color the layer paints at a point of the canvas, as it stands on the screen: [r, g, b, a] out of 255 (alpha multiplied in).
        const painted = (p) => {
          const { renderer } = canvas.app;
          const texture = PIXI.RenderTexture.create({ width: renderer.screen.width, height: renderer.screen.height });
          canvas.app.render(); // so everything stands where the map is now
          renderer.render(layer(), { renderTexture: texture, clear: true, skipUpdateTransform: true });
          const at = canvas.stage.worldTransform.apply(p);
          const pixel = [...renderer.extract.pixels(texture, new PIXI.Rectangle(Math.floor(at.x), Math.floor(at.y), 1, 1))];
          texture.destroy(true);
          return pixel;
        };
        const near = (actual, expected, what) => expected.forEach((v, k) => assert.closeTo(actual[k], v, 14, `${what}: painted ${actual}`));
        // Beside the middle of the hex's left side, which is border: `by` pixels into the hex.
        const beside = (offset, by) => {
          const left = api().hexGrid(scene).getVertices(offset).sort((a, b) => a.x - b.x).slice(0, 2);
          return { x: left[0].x + by, y: (left[0].y + left[1].y) / 2 };
        };
        const check = (how) => {
          near(painted(beside(A, 5)), [192, 48, 48, 255], `the Red Hand's border, ${how}`);
          near(painted(beside(B, 5)), [48, 80, 192, 255], `the Blue Lantern's border, ${how}`);
          const line = painted(beside(A, 0));
          assert.isBelow(Math.max(...line.slice(0, 3)), 90, `a dark line on the border itself, ${how}: painted ${line}`);
        };
        const inside = () => painted(beside(A, 30));
        canvas.tokens.activate();
        await until(() => !layer().active, { what: 'the tokens\' control' });
        check('as everyone sees it');
        const fill = inside();
        assert.isAbove(fill[3], 90, `the fill shows: painted ${fill}`);
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
        await until(() => layer().active && layer().drawnCells > 0, { what: 'the hex grid' });
        check('with the hex control on');
        near(inside(), fill, 'the same fill with the hex control on');
        if (window.__quenchScreenshot) await shot('city-territory-grid');
        canvas.tokens.activate();
        await until(() => !layer().active, { what: 'the tokens\' control' });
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
        // Foundry's welcome tour starts a while after a fresh world's first load, its overlay over the board.
        if (foundry.nue?.Tour?.tourInProgress) await foundry.nue.Tour.activeTour?.exit();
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

      it('a road bends where it is clicked: through that very spot in its hex, drawn as a curve; with Shift, through the middle of the hex', async () => {
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'road' });
        await until(() => ui.controls.tool?.name === 'road', { what: 'the road tool' });
        const [a, w, b] = [A, W, B].map(centre);
        await canvas.pan({ x: (a.x + b.x) / 2, y: (a.y + w.y) / 2, scale: 1 });
        await sleep(300);
        const size = { x: canvas.grid.sizeX, y: canvas.grid.sizeY };
        const V = { i: 5, j: 6 };
        const off = (o, dx, dy) => ({ x: centre(o).x + dx * size.x, y: centre(o).y + dy * size.y });
        // Two bends in the one hex, the road running on through it (in at its upper left, out at its lower right), and a third
        // click off the middle of the next hex.
        const [first, second, third] = [off(W, -0.2, -0.15), off(W, 0.25, 0.1), off(V, 0.2, 0.2)];
        for (const [spot, o] of [[first, W], [second, W], [third, V]]) assert.isTrue(same(layer().offsetAt(spot), o), 'the spot is in its hex');
        try {
          await click({ x: drawnBuilding(city).x, y: drawnBuilding(city).y });
          await click(first);
          await click(second);
          const via = layer().roadDraft.via;
          assert.equal(via.length, 2, 'two bends in the one hex');
          assert.isTrue(same(via[0], W) && same(via[1], W));
          assert.approximately(via[0].at[0], -0.2, 0.03, 'where in the hex it was clicked, as a part of the hex');
          assert.approximately(via[0].at[1], -0.15, 0.03);
          // With Shift held (as the tool passes it on): the middle of the hex, wherever in it the click was.
          await layer().roadClick(third, { centre: true });
          assert.deepEqual(layer().roadDraft.via[2], V);
          await click({ x: drawnBuilding(mine).x, y: drawnBuilding(mine).y });
          const curved = await until(() => roads().find((x) => x.id !== road.id), { what: 'the second road' });
          assert.deepEqual(curved.via, [hexId(W), hexId(W), hexId(V)], 'the hexes it passes through, for the rules');
          assert.equal(curved.at.length, 3, 'and where in each');
          assert.deepEqual(curved.at[2], [0, 0]);
          const r = await until(() => drawnRoad(curved.id), { what: 'it on the map' });
          for (const [k, spot] of [[1, first], [2, second]]) {
            assert.approximately(r.points[k].x, spot.x, 3, 'through the very spot');
            assert.approximately(r.points[k].y, spot.y, 3);
          }
          assert.deepEqual(r.points[3], centre(V));
          // The curve: through every one of its points, in many more pieces, and never as sharp as the corners between them.
          for (const pt of r.points) assert.isTrue(r.curve.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 0.01), 'the curve passes through the point');
          const sharpest = (line) => {
            let most = 0;
            for (let k = 2; k < line.length; k++) {
              const t0 = Math.atan2(line[k - 1].y - line[k - 2].y, line[k - 1].x - line[k - 2].x);
              const t1 = Math.atan2(line[k].y - line[k - 1].y, line[k].x - line[k - 1].x);
              most = Math.max(most, Math.abs(Math.atan2(Math.sin(t1 - t0), Math.cos(t1 - t0))));
            }
            return most;
          };
          assert.isAbove(r.curve.length, r.points.length * 4);
          assert.isBelow(sharpest(r.curve), sharpest(r.points) / 2, 'no corners');
          assert.isAbove(drawnRoad(road.id).curve.length, 3, 'the road through the middle of its hex is a curve too');
          const course = api().roadCourses(scene).find((x) => x.id === curved.id);
          assert.isTrue(course.cells.some((x) => same(x, W)) && course.cells.some((x) => same(x, V)), 'its course is the hexes, as before');
          if (window.__quenchScreenshot) await shot('city-roads-curved');
        } finally {
          // Whatever happened above, the road being laid and the new road go, so the tests after this one start from one road.
          layer().cancelRoad();
          for (const x of roads().filter((x) => x.id !== road?.id)) await api().removeRoad(x.id, scene);
        }
        await until(() => roads().length === 1 && !layer().drawnRoads.some((x) => x.id !== road?.id), { what: 'it to go again' });
        assert.deepEqual(errors.errors, []);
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

    describe('City Building: cities', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, wasOn, scene, city, mine;
      const api = () => game.sacadia.city;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const field = (name) => inspector()?.querySelector(`[name="${name}"]`);
      const change = (name, value) => {
        const input = field(name);
        if (input.type === 'checkbox') input.checked = value;
        else input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const hexId = (offset) => api().hexAt(offset, scene).id;
      const stored = () => api().hexMap(scene).buildings[city].city ?? {};
      const kish = () => api().cities(scene).find((c) => c.id === city);
      const A = { i: 4, j: 4 };
      const B = { i: 4, j: 5 }; // A's neighbour in the same row
      const F = { i: 8, j: 9 }; // far off

      before(async () => {
        fx.start();
        errors = recordErrors();
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Cities`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && canvas.sacadiaHexes, { timeout: 20000, what: 'the canvas' });
        city = await api().addBuilding(A, { type: 'city', name: 'Kish' }, scene);
        mine = await api().addBuilding(A, { type: 'mine', name: 'Deepdelve' }, scene);
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        api().unregisterHexProperty('quenchFarmland');
        api().unregisterHexProperty('quenchCrowded');
        api().unregisterCityStat('quenchHarvest');
        canvas.tokens?.activate();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('a city shows its Pop and food under it in the inspector; a mine has none', async () => {
        await api().inspect(A, scene);
        await until(() => field(`cities.${city}.base.pop`), { what: 'the city\'s stats' });
        assert.exists(field(`cities.${city}.base.food`));
        assert.notExists(inspector().querySelector(`.hx-city[data-building-id="${mine}"]`), 'the mine has no stats');
        assert.deepEqual(api().cities(scene).map((c) => c.id), [city]);
        // The Location row is there only when Augur: Nexus has Locations.
        assert.equal(!!field(`cities.${city}.location`), !!game.modules.get('augur-nexus')?.active);
      });

      it('setting Pop and pinning food in the inspector records them on the city, not the hex', async () => {
        change(`cities.${city}.base.pop`, 1200);
        await until(() => stored().base?.pop === 1200, { what: 'Pop' });
        await until(() => field(`cities.${city}.pinned.food`), { what: 'the inspector to catch up' });
        change(`cities.${city}.pinned.food`, true);
        await until(() => stored().pins?.food === 0, { what: 'food pinned at its derived value' });
        await until(() => field(`cities.${city}.pin.food`) && !field(`cities.${city}.pin.food`).disabled, { what: 'the pin field' });
        change(`cities.${city}.pin.food`, 40);
        await until(() => stored().pins?.food === 40, { what: 'the pin\'s value' });
        const stats = api().resolveCities(scene).get(city);
        assert.deepEqual([stats.pop.value, stats.food.value, stats.food.pinned], [1200, 40, true]);
        assert.deepEqual(api().hexAt(A, scene).base, {}, 'the hex has no values of its own');
        await until(() => field(`cities.${city}.pinned.food`)?.checked, { what: 'the inspector to catch up' });
        change(`cities.${city}.pinned.food`, false);
        await until(() => !Object.hasOwn(stored().pins ?? {}, 'food'), { what: 'the pin to come off' });
        assert.deepEqual(kish().base, { pop: 1200 });
      });

      it('a city stat\'s rule sees the hexes\' values, and the grid to look around with', async () => {
        api().registerHexProperty('quenchFarmland', { label: 'Farmland', min: 0 });
        await api().setHexBase(A, { quenchFarmland: 1 }, scene);
        await api().setHexBase(B, { quenchFarmland: 2 }, scene);
        await api().setHexBase(F, { quenchFarmland: 9 }, scene);
        // The harvest: the farmland of the city's hex and those beside it.
        api().registerCityStat('quenchHarvest', { label: 'Harvest',
          derive: ({ hex, hexes, grid }) => hexes.filter((h) => grid.distance(hex, h) <= 1).reduce((n, h) => n + h.values.quenchFarmland, 0) });
        assert.equal(api().resolveCities(scene).get(city).quenchHarvest.value, 3, '1 at home, 2 next door, none from far off');
        await api().inspect(A, scene);
        await until(() => inspector()?.querySelector(`.hx-city tr[data-property="quenchHarvest"] .hx-value`)?.textContent.trim() === '3',
          { what: 'the rule in the inspector' });
      });

      it('a hex\'s rule sees the cities as stored', async () => {
        api().registerHexProperty('quenchCrowded', { type: 'boolean',
          derive: ({ hex, cities }) => cities.some((c) => c.hex === hex.id && (c.base.pop ?? 0) >= 1000) });
        const resolved = api().resolve(scene);
        assert.equal(resolved.get(hexId(A)).quenchCrowded.value, true);
        assert.equal(resolved.get(hexId(B)).quenchCrowded.value, false);
        api().unregisterHexProperty('quenchCrowded');
      });

      it('a city turned into a mine keeps its stats, unread, and has them again as a city', async () => {
        await api().inspect(A, scene);
        await until(() => field(`buildings.${city}.type`), { what: 'the city\'s row' });
        change(`buildings.${city}.type`, 'mine');
        await until(() => api().cities(scene).length === 0, { what: 'it to be a mine' });
        assert.equal(stored().base.pop, 1200, 'its stats kept');
        await until(() => !inspector().querySelector(`.hx-city[data-building-id="${city}"]`), { what: 'its stats to leave the inspector' });
        await until(() => field(`buildings.${city}.type`)?.value === 'mine', { what: 'the inspector to catch up' });
        change(`buildings.${city}.type`, 'city');
        await until(() => kish()?.base.pop === 1200, { what: 'a city again, with its Pop' });
      });

      it('a building that isn\'t a city has no stats to set', async () => {
        let refused = null;
        try { await api().setCityBase(mine, { pop: 5 }, scene); } catch (err) { refused = err.message; }
        assert.match(refused ?? '', /isn't a city/);
        assert.notProperty(api().hexMap(scene).buildings[mine], 'city');
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });

    describe('City Building: cities in Augur: Nexus', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, scene, nexus, folders, kish, nameless, harbor, said;
      const made = [];
      const api = () => game.sacadia.city;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const field = (name) => inspector()?.querySelector(`[name="${name}"]`);
      const change = (name, value) => {
        const input = field(name);
        input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const cityOf = (id) => api().cities(scene).find((c) => c.id === id);
      const A = { i: 4, j: 4 };
      const C = { i: 6, j: 8 };

      before(async function () {
        if (!game.modules.get('augur-nexus')?.active) return this.skip();
        fx.start();
        errors = recordErrors();
        stub = stubDialogs((kind, o) => {
          said = o?.content ?? '';
          // Nexus asks before deleting a Location, Cancel its default: here the deleting is meant.
          const remove = kind === 'wait' && o?.buttons?.find((b) => b.action === 'confirm' && /nexus-delete/.test(b.class ?? ''));
          return remove ? remove.callback() : autoAnswer(kind, o);
        });
        try {
          nexus = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/locations.js'));
        } catch {
          return this.skip(); // a Nexus without Locations (1.1)
        }
        folders = new Set(game.folders.map((f) => f.id));
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        // Nexus 1.5.9 and later make Locations only with one of Augur's premium modules.
        try {
          harbor = await nexus.createLocation({ display: { name: `${PREFIX} Old Harbor` }, profile: { kindId: 'location', kindLabel: 'Port' } });
          made.push(harbor.id);
        } catch (err) {
          console.warn('Sacadia | Quench: Augur: Nexus would not make Locations here, so cities\' Locations are not tested.', err);
          return this.skip();
        }
        scene = fx.track(await Scene.create({ name: `${PREFIX} Nexus Cities`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && canvas.sacadiaHexes, { timeout: 20000, what: 'the canvas' });
        kish = await api().addBuilding(A, { type: 'city', name: `${PREFIX} Kish` }, scene);
        nameless = await api().addBuilding(C, { type: 'city' }, scene);
        await api().setCityBase(kish, { pop: 1200, food: 40 }, scene);
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        for (const id of [...made, ...(scene ? api().cities(scene).map((c) => c.location) : [])]) {
          if (id && nexus?.getLocation(id)) await nexus.deleteLocation(id).catch(() => null);
        }
        for (const f of game.folders.filter((x) => !folders?.has(x.id) && x.type === 'JournalEntry' && !x.contents.length && !x.children.length)) await f.delete();
        stub?.restore();
        if (scene) canvas.tokens?.activate();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('the inspector lists Nexus\'s Locations; choosing one links the city, and names a city that had no name', async () => {
        await api().inspect(C, scene);
        const select = await until(() => field(`cities.${nameless}.location`), { what: 'the city\'s Location list' });
        const option = [...select.options].find((o) => o.value === harbor.id);
        assert.exists(option, 'the Location is offered');
        assert.include(option.textContent, 'Old Harbor (Port)');
        change(`cities.${nameless}.location`, harbor.id);
        await until(() => cityOf(nameless)?.location === harbor.id, { what: 'the link' });
        assert.equal(cityOf(nameless).name, `${PREFIX} Old Harbor`, 'named after its Location');
        await until(() => inspector().querySelector(`.hx-city[data-building-id="${nameless}"] [data-action="openLocation"]:not([disabled])`),
          { what: 'the open button' });
      });

      it('Open in Nexus opens the Location', async () => {
        const before = new Set(foundry.applications.instances.keys());
        inspector().querySelector(`.hx-city[data-building-id="${nameless}"] [data-action="openLocation"]`).click();
        const opened = await until(() => {
          const fresh = [...foundry.applications.instances.values()].filter((a) => !before.has(a.id) && a.rendered);
          return fresh.length ? fresh : null;
        }, { what: 'a Nexus window' });
        for (const app of opened) await app.close({ animate: false });
      });

      it('New Location makes a Location in Nexus named after the city, of its kind, and links the two', async () => {
        await api().inspect(A, scene);
        const button = await until(() => inspector()?.querySelector(`.hx-city[data-building-id="${kish}"] [data-action="newLocation"]`), { what: 'the button' });
        button.click();
        const id = await until(() => cityOf(kish)?.location, { what: 'the new Location' });
        made.push(id);
        const entity = nexus.getLocation(id);
        assert.equal(entity.display.name, `${PREFIX} Kish`);
        assert.equal(entity.profile.kindLabel, 'City');
        assert.equal(cityOf(kish).name, `${PREFIX} Kish`, 'the city keeps its own name');
        if (window.__quenchScreenshot) {
          await until(() => inspector()?.querySelector(`.hx-city[data-building-id="${kish}"] [data-action="openLocation"]:not([disabled])`), { what: 'the link shown' });
          await shot('city-cities');
        }
      });

      it('the Location\'s dossier offers the GM an action that shows the city on its map, with its stats', async function () {
        let registry;
        try {
          ({ LocationActionRegistry: registry } = await import(foundry.utils.getRoute(
            'modules/augur-nexus/scripts/features/campaign-entities/services/LocationActionRegistry.js')));
        } catch { return this.skip(); } // Nexus keeps it elsewhere: the action is Nexus's to list
        const action = registry.listFor(nexus.getLocation(cityOf(kish).location)).find((a) => a.id === 'sacadia-city');
        assert.exists(action, 'offered on the city\'s Location');
        assert.include(action.label, `${PREFIX} Kish`);
        assert.include(action.label, 'Pop 1,200');
        assert.include(action.label, 'Food 40');
        const other = await nexus.createLocation({ display: { name: `${PREFIX} Nowhere` } });
        made.push(other.id);
        assert.notExists(registry.listFor(nexus.getLocation(other.id)).find((a) => a.id === 'sacadia-city'), 'not on a Location no city stands for');
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        canvas.tokens.activate();
        await action.onSelect();
        await until(() => inspector()?.querySelector('.hx-where')?.textContent.includes(`Hex ${A.i}, ${A.j}`), { what: 'the inspector on the city\'s hex' });
        assert.equal(ui.controls.control?.name, 'sacadiaHexes');
        assert.deepEqual(canvas.sacadiaHexes.selected, A);
      });

      it('a Location deleted in Nexus stays on the city, shown as unknown, until the GM picks another', async () => {
        assert.isTrue(await nexus.deleteLocation(harbor.id), 'Nexus deleted it');
        assert.notExists(nexus.getLocation(harbor.id));
        await api().inspect(C, scene);
        const select = await until(() => field(`cities.${nameless}.location`), { what: 'the list' });
        assert.equal(select.value, harbor.id);
        assert.include(select.selectedOptions[0].textContent, 'Unknown');
        assert.isTrue(inspector().querySelector(`.hx-city[data-building-id="${nameless}"] [data-action="openLocation"]`).disabled);
        change(`buildings.${nameless}.name`, `${PREFIX} New Harbor`);
        await until(() => cityOf(nameless).name === `${PREFIX} New Harbor`, { what: 'the new name' });
        assert.equal(cityOf(nameless).location, harbor.id, 'still linked');
      });

      it('removing a linked city asks first, saying its Location stays; and it does', async () => {
        const id = cityOf(kish).location;
        await api().inspect(A, scene);
        const button = await until(() => inspector()?.querySelector(`[data-building-id="${kish}"] [data-action="removeBuilding"]`), { what: 'the remove button' });
        button.click();
        await until(() => !cityOf(kish), { what: 'the city to go' });
        assert.include(said, 'stays');
        assert.exists(nexus.getLocation(id), 'the Location is still in Nexus');
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });

    describe('City Building: stats on the map', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, was, scene, plain, player, city;
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const panel = () => document.getElementById('sacadia-city-stats');
      const app = () => foundry.applications.instances.get('sacadia-city-stats');
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const choose = (view) => panel().querySelector(`[data-view="${view}"]`).click();
      const button = () => ui.controls.element.querySelector('button.tool[data-tool="sacadiaStats"]');
      const id = (offset) => api().hexAt(offset, scene).id;
      const on = (offset, view = layer().drawnStats) => view?.hexes.find((h) => h.i === offset.i && h.j === offset.j);
      const values = (h) => h && Object.fromEntries(h.stats.map((s) => [s.key, s.value]));
      const A = { i: 3, j: 3 };
      const B = { i: 3, j: 5 }; // the city's
      const C = { i: 5, j: 4 };
      const BARE = { i: 6, j: 7 };
      // The color the layer paints at a point of the canvas: [r, g, b, a] out of 255 (alpha multiplied in).
      const painted = (point) => {
        const { renderer } = canvas.app;
        const texture = PIXI.RenderTexture.create({ width: renderer.screen.width, height: renderer.screen.height });
        canvas.app.render();
        renderer.render(layer(), { renderTexture: texture, clear: true, skipUpdateTransform: true });
        const at = canvas.stage.worldTransform.apply(point);
        const pixel = [...renderer.extract.pixels(texture, new PIXI.Rectangle(Math.floor(at.x), Math.floor(at.y), 1, 1))];
        texture.destroy(true);
        return pixel;
      };

      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs(autoAnswer);
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        was = { shown: game.settings.get('sacadia', 'cityStatsShown'), view: game.settings.get('sacadia', 'cityStatsView') };
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        await api().showStats(true);
        await api().chooseStats('tiles');
        const grid = { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 };
        scene = fx.track(await Scene.create({ name: `${PREFIX} Map Stats`, width: 1200, height: 1000, grid }));
        plain = fx.track(await Scene.create({ name: `${PREFIX} No Stats`, width: 1000, height: 1000 }));
        player = fx.track(await User.create({ name: `${PREFIX} Stats Player`, role: CONST.USER_ROLES.PLAYER }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
        canvas.tokens.activate();
        await until(() => ui.controls.control?.name === 'tokens', { what: 'the tokens\' control' });
      });
      after(async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        api().unregisterHexProperty('quenchOre');
        canvas.tokens?.activate();
        if (was) {
          await api().chooseStats(was.view);
          await api().showStats(was.shown);
        }
        stub?.restore();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        await until(() => !app()?.rendered || canvas.scene !== scene, { what: 'the panel to settle' }).catch(() => null);
        errors?.stop();
        await fx.cleanup();
      });

      it('the button comes with the map\'s first hex: with the tokens\' tools, for everyone, and with the GM\'s; the panel waits for stats', async () => {
        // No hex here yet: only Inspect and the paint tool, which start a map. The road and township tools and the button need one.
        assert.notExists(ui.controls.controls.tokens.tools.sacadiaStats, 'no map, no button');
        assert.sameMembers(Object.keys(ui.controls.controls.sacadiaHexes.tools), ['inspect', 'paint']);
        assert.notExists(button());
        assert.lengthOf(layer().drawnStats.hexes, 0);
        assert.notExists(panel(), 'no stats here yet');
        await api().setHexBase(A, { arableCap: 4, naturalDefense: 1 }, scene);
        assert.equal((await until(button, { what: 'the button, with the first hex' })).getAttribute('aria-pressed'), 'true');
        const { controls } = ui.controls;
        assert.isTrue(controls.tokens.tools.sacadiaStats.toggle);
        assert.notStrictEqual(controls.tokens.tools.sacadiaStats.visible, false);
        assert.sameMembers(Object.keys(controls.sacadiaHexes.tools), ['inspect', 'road', 'township', 'paint', 'sacadiaStats']);
        assert.equal(ui.controls.control?.name, 'tokens', 'and the GM stays on the tool they had');
        await until(panel, { what: 'the panel to open with the first stats' });
      });

      it('every hex with stats shows them all as numbers; one with none shows nothing', async () => {
        await api().setHexBase(C, { tradeAccess: 1200 }, scene);
        await api().placeHex(BARE, scene);
        await until(() => on(C), { what: 'the hexes\' stats' });
        assert.deepEqual(values(on(A)), { arableCap: 4, naturalDefense: 1, tradeAccess: 0 });
        assert.deepEqual(values(on(C)), { arableCap: 0, naturalDefense: 0, tradeAccess: 1200 });
        assert.notExists(on(BARE), 'recorded, but nothing set');
        assert.isNull(layer().drawnStats.range);
        assert.deepEqual(api().statView(scene, player).hexes.map((h) => h.id).sort(), [id(A), id(C)].sort(), 'a player sees them too');
      });

      it('a stat counts as the rules make it and the GM pins it, and a registered stat joins the rest', async () => {
        await api().pinHex(A, 'naturalDefense', 3, scene);
        api().registerHexProperty('quenchOre', { label: 'Ore', map: { icon: 'fa-gem', color: '#c0c0ff' }, derive: ({ hex, base }) => (hex.i === BARE.i ? 2 : base) });
        layer().refresh();
        assert.deepEqual(values(on(A)), { arableCap: 4, naturalDefense: 3, tradeAccess: 0, quenchOre: 0 });
        assert.equal(values(on(BARE)).quenchOre, 2, 'a rule gave it one');
        api().unregisterHexProperty('quenchOre');
        layer().refresh();
        assert.notExists(on(BARE));
      });

      it('a city\'s stats show under its name, and the panel says what their symbols mean', async () => {
        city = await api().addBuilding(B, { type: 'city', name: `${PREFIX} Kish` }, scene);
        await api().setHexBase(B, { arableCap: 2 }, scene);
        assert.isFalse(layer().drawnStats.cities.has(city), 'none set');
        await api().setCityBase(city, { pop: 1200, food: 40 }, scene);
        await until(() => layer().drawnStats.cities.has(city), { what: 'the city\'s stats' });
        assert.deepEqual(layer().drawnStats.cities.get(city), [{ key: 'pop', value: 1200 }, { key: 'food', value: 40 }]);
        await until(() => panel().querySelector('.cs-others')?.textContent.includes(game.i18n.localize('SACADIA.City.Stat.Pop')), { what: 'the panel to name them' });
        if (window.__quenchScreenshot) {
          const c = canvas.grid.getCenterPoint({ i: 4, j: 4 });
          await canvas.pan({ x: c.x, y: c.y, scale: 1.6 });
          await shot('city-stats-tiles');
        }
      });

      it('one stat chosen in the panel shades every hex that has stats by it', async () => {
        choose('arableCap');
        await until(() => layer().drawnStats.view === 'arableCap', { what: 'the view' });
        assert.deepEqual(layer().drawnStats.range, { min: 0, max: 4 });
        assert.deepEqual([A, B, C].map((o) => values(on(o))), [{ arableCap: 4 }, { arableCap: 2 }, { arableCap: 0 }]);
        assert.equal(layer().drawnStats.cities.size, 0);
        await until(() => panel().querySelector('.cs-shade'), { what: 'the panel\'s scale' });
        assert.deepEqual([...panel().querySelectorAll('.cs-shade > span:not(.cs-ramp)')].map((e) => e.textContent), ['0', '4']);
        assert.equal(panel().querySelector('[data-view="arableCap"]').getAttribute('aria-checked'), 'true');
        // Off the number, near the hex's lower corner: the richest hex is the darkest.
        const c = canvas.grid.getCenterPoint({ i: 4, j: 4 });
        await canvas.pan({ x: c.x, y: c.y, scale: 1 });
        const below = (o) => { const p = canvas.grid.getCenterPoint(o); return painted({ x: p.x, y: p.y + 36 }); };
        const light = ([r, g, b]) => r + g + b;
        const [rich, poor] = [below(A), below(C)];
        assert.isAbove(rich[3], 180, `shaded: painted ${rich}`);
        assert.isBelow(light(rich), light(poor) - 150, `painted ${rich} and ${poor}`);
        assert.equal(below(BARE)[3], 0, 'a hex without stats isn\'t shaded');
        await shot('city-stats-one');
        choose('tiles');
        await until(() => layer().drawnStats.view === 'tiles', { what: 'the tiles again' });
      });

      it('the inspector hides a hex\'s stats, and its city\'s, from players; the GM still sees them', async () => {
        await api().inspect(B, scene);
        const box = await until(() => inspector()?.querySelector('[name="hidden"]'), { what: 'the box' });
        assert.isFalse(box.checked);
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => on(B)?.hidden, { what: 'the hex to be hidden' });
        await shot('city-stats-hidden');
        const seen = api().statView(scene, player);
        assert.notExists(on(B, seen));
        assert.isFalse(seen.cities.has(city));
        assert.exists(on(A, seen), 'the others stay');
        assert.notExists(on(B, api().statView(scene, player, 'arableCap')), 'in either view');
        assert.include(api().buildingView(scene, player).map((b) => b.id), city, 'the city itself still shows');
        assert.isTrue(layer().drawnStats.cities.has(city), 'the GM\'s');
        await foundry.applications.instances.get('sacadia-hex-inspector').close();
        assert.isNull(await api().setHexHidden({ i: 8, j: 8 }, false, scene), 'showing a hex with no data records nothing');
        await api().setHexHidden(B, false, scene);
        await until(() => on(B) && !on(B).hidden, { what: 'it to show again' });
        assert.exists(on(B, api().statView(scene, player)));
        // A city hidden as a building keeps its stats to the GM as well.
        await api().updateBuilding(city, { hidden: true }, scene);
        assert.isFalse(api().statView(scene, player).cities.has(city));
        await api().updateBuilding(city, { hidden: false }, scene);
      });

      it('a township\'s stats show by its name, for the GM only', async () => {
        const t = await api().addTownship({ name: `${PREFIX} March`, hexes: [A, C] }, scene);
        await api().setTownshipBase(t, { prosperity: 4, complexity: 2 }, scene);
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
        await until(() => layer().drawnStats?.townships.has(t) && layer().drawnTownships.length, { what: 'the township\'s stats' });
        assert.deepEqual(layer().drawnStats.townships.get(t), [{ key: 'prosperity', value: 4 }, { key: 'complexity', value: 2 }]);
        assert.equal(api().statView(scene, player).townships.size, 0);
        const named = () => panel()?.querySelector('.city-stats')?.textContent.includes(game.i18n.localize('SACADIA.City.Stat.Prosperity'));
        await until(named, { what: 'the panel to name their symbols' });
        await shot('city-stats-gm');
        canvas.tokens.activate();
        await until(() => ui.controls.control?.name === 'tokens' && panel() && !named(), { what: 'the symbols to go with the townships' });
        await api().removeTownship(t, scene);
      });

      it('the button turns them off and on; closing the panel does too, and Escape leaves it', async () => {
        (await until(button, { what: 'the button' })).click();
        await until(() => layer().drawnStats === null && !panel(), { what: 'the stats to go' });
        assert.equal(button().getAttribute('aria-pressed'), 'false');
        button().click();
        await until(() => layer().drawnStats?.hexes.length && panel(), { what: 'them to come back' });
        await app().close({ closeKey: true });
        assert.isTrue(app().rendered, 'Escape leaves it');
        await app().close();
        await until(() => layer().drawnStats === null, { what: 'the stats to go with the panel' });
        assert.equal(button().getAttribute('aria-pressed'), 'false', 'the button follows');
        assert.isFalse(ui.controls.controls.sacadiaHexes.tools.sacadiaStats.active, 'in every control');
        await api().showStats(true);
        await until(panel, { what: 'the panel' });
      });

      it('on a map without stats the panel goes and they stay on; asked for there, it says there are none', async () => {
        await plain.view();
        await until(() => canvas.ready && canvas.scene?.id === plain.id && !panel(), { timeout: 20000, what: 'the panel to go' });
        assert.isTrue(game.settings.get('sacadia', 'cityStatsShown'));
        assert.notExists(button(), 'and no button where there is no map');
        await api().showStats(false);
        await api().showStats(true);
        const said = await until(() => panel()?.querySelector('.cs-empty'), { what: 'the panel to say so' });
        assert.equal(said.textContent, game.i18n.localize('SACADIA.City.StatsNoneGM'));
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && panel() && !panel().querySelector('.cs-empty'), { timeout: 20000, what: 'the panel on the map' });
      });

      it('with City Building off, the stats, the panel and the button go', async () => {
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => layer().drawnStats === null && !panel() && !ui.controls.controls.tokens.tools.sacadiaStats, { what: 'them to go' });
        assert.isTrue(game.settings.get('sacadia', 'cityStatsShown'), 'still the user\'s choice');
        await game.settings.set('sacadia', 'cityBuilding', true);
        await until(() => layer().drawnStats?.hexes.length && panel() && button(), { what: 'them to come back' });
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });
    describe('City Building: townships', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, scene, quenchAt, id, other;
      const api = () => game.sacadia.city;
      const layer = () => canvas.sacadiaHexes;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const win = () => document.getElementById('sacadia-township');
      const closeWindows = async () => {
        for (const name of ['sacadia-hex-inspector', 'sacadia-township']) await foundry.applications.instances.get(name)?.close();
      };
      const township = (tid = id, s = scene) => api().townships(s).find((t) => t.id === tid);
      const hexId = (o, s = scene) => api().hexAt(o, s).id;
      const centre = (o) => { const c = canvas.grid.getCenterPoint(o); return { x: c.x, y: c.y }; };
      const drawn = (tid = id) => layer().drawnTownships.find((t) => t.id === tid);
      const stats = (tid = id) => api().resolveTownships(scene).get(tid);
      const rows = () => [...(inspector()?.querySelectorAll('.hx-township[data-township-id]') ?? [])].map((r) => r.dataset.townshipId);
      const change = (name, value) => {
        const input = win().querySelector(`[name="${name}"]`);
        if (input.type === 'checkbox') input.checked = value;
        else input.value = String(value);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const A = { i: 3, j: 2 };
      const A2 = { i: 3, j: 3 }; // A's neighbour in the same row
      const FAR = { i: 7, j: 3 }; // touching neither
      const B = { i: 5, j: 6 };
      // A click on the canvas with the real mouse, where the board shows (Quench run by hand: as the township tool takes it).
      const click = async (p, button = 'left') => {
        if (!window.__quenchMouse) return button === 'left' ? layer().paintClick(p) : layer()._onClickRight();
        if (foundry.nue?.Tour?.tourInProgress) await foundry.nue.Tour.activeTour?.exit();
        const c = canvas.clientCoordinatesFromCanvas(p);
        assert.equal(document.elementFromPoint(c.x, c.y), canvas.app.view, `the board shows at (${Math.round(c.x)}, ${Math.round(c.y)})`);
        await window.__quenchMouse([['move', c.x, c.y, { steps: 4 }], ['down', { button }], ['up', { button }]]);
        await sleep(400); // no double click
      };

      before(async () => {
        fx.start();
        errors = recordErrors();
        stub = stubDialogs(autoAnswer);
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        scene = fx.track(await Scene.create({ name: `${PREFIX} Townships`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && layer(), { timeout: 20000, what: 'the canvas' });
        const app = globalThis.quench?.app;
        quenchAt = app?.position ? { ...app.position } : null;
        app?.setPosition?.({ left: window.innerWidth - 260, top: window.innerHeight - 120, width: 250, height: 110 });
      });
      after(async () => {
        await closeWindows();
        api().unregisterTownshipStat('quenchYield');
        api().unregisterHexProperty('quenchTowns');
        if (quenchAt) globalThis.quench?.app?.setPosition(quenchAt);
        canvas.tokens?.activate();
        stub?.restore();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('New township in the inspector makes one of the hex, and opens its window', async () => {
        await api().inspect(A, scene);
        const button = await until(() => inspector()?.querySelector('[data-action="newTownship"]'), { what: 'the New township button' });
        assert.exists(inspector().querySelector('.hx-townships .hx-empty'), 'the hex is in none yet');
        assert.notExists(inspector().querySelector('[name="township.join"]'), 'and there is none to join');
        button.click();
        await until(() => api().townships(scene).length === 1 && win(), { what: 'the township and its window' });
        id = api().townships(scene)[0].id;
        assert.deepEqual(township().hexes, [hexId(A)], 'of that hex, recorded');
        assert.include(win().querySelector('.window-title').textContent, 'Unnamed township');
        await until(() => rows().includes(id), { what: 'it in the hex\'s list' });
      });

      it('its window names it, sets Prosperity and pins complexity', async () => {
        change('name', 'The Vale');
        await until(() => township().name === 'The Vale' && win().querySelector('.window-title').textContent.includes('The Vale'), { what: 'the name, in the title too' });
        change('base.prosperity', 7);
        await until(() => stats().prosperity.value === 7 && win().querySelector('tr[data-property="prosperity"] .hx-value')?.textContent === '7', { what: 'Prosperity' });
        change('pinned.complexity', true);
        await until(() => stats().complexity.pinned && win().querySelector('[name="pin.complexity"]:not([disabled])'), { what: 'the pin' });
        change('pin.complexity', 3);
        await until(() => stats().complexity.value === 3, { what: 'the pinned value' });
        assert.equal(stats().complexity.derived, 0, 'what it would be');
        await until(() => win().querySelector('[name="pinned.complexity"]')?.checked, { what: 'the window to catch up' });
        change('pinned.complexity', false);
        await until(() => !stats().complexity.pinned, { what: 'the pin to go' });
        assert.notProperty(township().pins, 'complexity', 'removed, not set to null');
        assert.equal(stats().prosperity.value, 7);
      });

      it('Paint hexes: clicks on the map put hexes in it, touching or not, or take them out, until a right-click', async () => {
        await foundry.applications.instances.get('sacadia-hex-inspector')?.close();
        foundry.applications.instances.get('sacadia-township').setPosition({ left: window.innerWidth - 880, top: 80 });
        win().querySelector('[data-action="paint"]').click();
        await until(() => layer().painting === id && ui.controls.tool?.name === 'township' && layer().active, { what: 'the township tool' });
        await until(() => win().querySelector('[data-action="paint"].active'), { what: 'the button to say so' });
        await click(centre(A2));
        await until(() => township().hexes.length === 2, { what: 'the neighbour' });
        await click(centre(FAR));
        await until(() => township().hexes.length === 3, { what: 'the hex apart' });
        assert.deepEqual(township().hexes, [A, A2, FAR].map((o) => hexId(o)));
        await until(() => win().querySelector('.tw-hexes h4').textContent.includes('3'), { what: 'the count in the window' });
        await shot('city-township-paint');
        await click(centre(A2));
        await until(() => township().hexes.length === 2, { what: 'a second click to take it out' });
        assert.deepEqual(township().hexes, [A, FAR].map((o) => hexId(o)));
        await click(centre(A2), 'right');
        await until(() => layer().painting === null && ui.controls.tool?.name === 'inspect', { what: 'a right-click to stop' });
        assert.equal(township().hexes.length, 2, 'and change nothing');
        await until(() => !win().querySelector('[data-action="paint"].active'), { what: 'the button to say so' });
      });

      it('Escape stops the painting, and closing the window does; the tool alone says how to start', async () => {
        await layer().paintTownship(id);
        assert.isTrue(layer()._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })), 'Escape is taken by the painting');
        await until(() => layer().painting === null && ui.controls.tool?.name === 'inspect', { what: 'Escape to stop it' });
        await layer().paintTownship(id);
        await foundry.applications.instances.get('sacadia-township').close();
        await until(() => layer().painting === null && ui.controls.tool?.name === 'inspect', { what: 'closing to stop it' });
        const info = ui.notifications.info;
        const said = [];
        ui.notifications.info = (message, options) => { said.push(message); return info.call(ui.notifications, message, options); };
        try {
          await ui.controls.activate({ control: 'sacadiaHexes', tool: 'township' });
          await layer().paintClick(centre(A2));
        } finally { ui.notifications.info = info; }
        assert.deepEqual([...new Set(said)], [game.i18n.localize('SACADIA.City.PaintHow')]);
        assert.equal(township().hexes.length, 2, 'nothing painted');
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
      });

      it('the paint tool: its palette chooses a property and a value; a click sets it on a hex, a drag on every hex crossed', async () => {
        const palette = () => document.getElementById('sacadia-hex-paint');
        const pick = (name, value) => {
          const f = palette().querySelector(`[name="${name}"]`);
          f.value = String(value);
          f.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const base = (o) => api().hexAt(o, scene).base ?? {};
        const ROW = [{ i: 6, j: 2 }, { i: 6, j: 3 }, { i: 6, j: 4 }, { i: 6, j: 5 }];
        // The real mouse where the board shows; by hand, what the mouse would have the layer do.
        const mouse = async (steps) => {
          if (foundry.nue?.Tour?.tourInProgress) await foundry.nue.Tour.activeTour?.exit();
          await window.__quenchMouse(steps);
          await sleep(400);
        };
        const client = (o) => {
          const c = canvas.clientCoordinatesFromCanvas(centre(o));
          assert.equal(document.elementFromPoint(c.x, c.y), canvas.app.view, `the board shows at hex ${o.i}, ${o.j}`);
          return c;
        };
        await ui.controls.activate({ control: 'sacadiaHexes', tool: 'paint' });
        await until(() => palette() && layer().active, { what: 'the palette to open with the tool' });
        foundry.applications.instances.get('sacadia-hex-paint').setPosition({ left: window.innerWidth - 330, top: 70 });
        assert.equal(palette().querySelector('[name="key"]').value, 'terrain', 'Terrain is what it paints first');
        assert.notMatch(palette().closest('.application').textContent, /SACADIA\./, 'every word of it is in the language file');
        assert.deepEqual([...palette().querySelectorAll('[name="value"] option')].map((o) => o.value), ['', 'open', 'hills', 'forest', 'jungle', 'mountains', 'swamp']);
        pick('value', 'swamp');
        await until(() => api().brush().value === 'swamp' && palette().querySelector('.hx-swatch'), { what: 'the brush to hold Swamp' });
        // A click.
        if (window.__quenchMouse) { const c = client(ROW[0]); await mouse([['move', c.x, c.y, { steps: 4 }], ['down', { button: 'left' }], ['up', { button: 'left' }]]); }
        else await layer().paintCells([ROW[0]]);
        await until(() => base(ROW[0]).terrain === 'swamp', { what: 'the hex clicked to be swamp' });
        assert.notOk(base(ROW[1]).terrain, 'and only that one');
        // A drag across three more.
        if (window.__quenchMouse) {
          const [from, to] = [client(ROW[1]), client(ROW[3])];
          await mouse([['move', from.x, from.y, { steps: 4 }], ['down', { button: 'left' }], ['move', to.x, to.y, { steps: 12 }], ['up', { button: 'left' }]]);
        } else {
          await layer().paintCells([ROW[1]]);
          layer()._onDragLeftStart({ interactionData: { origin: centre(ROW[1]), destination: centre(ROW[2]) } });
          layer()._onDragLeftMove({ interactionData: { destination: centre(ROW[3]) } });
          layer()._onDragLeftDrop({});
        }
        await until(() => ROW.every((o) => base(o).terrain === 'swamp'), { what: 'every hex the drag crossed to be swamp' });
        assert.isNull(layer().stroke, 'the stroke is over');
        await shot('city-paint-terrain');
        // Another property, a number, as a range: each hex gets a whole number from it.
        pick('key', 'arableCap');
        await until(() => api().brush().key === 'arableCap' && palette().querySelector('[name="to"]'), { what: 'the brush to take the other property' });
        assert.equal(api().brush().value, '', "the last property's value isn't carried over");
        pick('value', 2);
        pick('to', 5);
        await until(() => api().brush().to === 5 || api().brush().to === '5', { what: 'the range' });
        await layer().paintCells(ROW);
        await until(() => ROW.every((o) => Number.isInteger(base(o).arableCap)), { what: 'the hexes to get their numbers' });
        for (const o of ROW) assert.isTrue(base(o).arableCap >= 2 && base(o).arableCap <= 5, `hex ${o.i}, ${o.j}: ${base(o).arableCap} is within 2 to 5`);
        assert.equal(base(ROW[0]).terrain, 'swamp', 'and its terrain is untouched');
        // Clearing, then a right-click to put the brush down.
        api().brush({ key: 'terrain', value: '' });
        await layer().paintCells([ROW[0]]);
        await until(() => base(ROW[0]).terrain === '', { what: 'the terrain to be cleared' });
        layer()._onClickRight();
        await until(() => ui.controls.tool?.name === 'inspect' && !palette(), { what: 'the tool put down and its palette closed' });
        await api().paintHexes(ROW, { terrain: '', arableCap: 0 });
      });

      it('the GM sees it outlined in pieces with its name, while the hex control is on', async () => {
        await until(() => drawn(), { what: 'the township' });
        assert.lengthOf(drawn().hexes, 2);
        assert.lengthOf(drawn().edges, 12, 'two hexes apart: every side is border');
        await api().changeTownshipHexes(id, { add: [A2] }, scene);
        await until(() => drawn()?.hexes.length === 3, { what: 'the third hex' });
        assert.lengthOf(drawn().edges, 16, 'the side two share isn\'t border');
        assert.equal(drawn().color, '#d4a53c', 'gold: no organization runs it');
        canvas.tokens.activate();
        await until(() => layer().drawnTownships.length === 0, { what: 'it to go with the control' });
        layer().activate();
        await until(() => drawn(), { what: 'it to come back' });
      });

      it('a township stat\'s rule sees what\'s in its hexes, resolved; a hex\'s rule sees the townships as stored', async () => {
        await api().setHexBase(A, { arableCap: 5 }, scene);
        await api().setHexBase(FAR, { arableCap: 4 }, scene);
        await api().setHexBase(B, { arableCap: 100 }, scene);
        const city = await api().addBuilding(FAR, { type: 'city', name: 'Kish' }, scene);
        await api().setCityBase(city, { pop: 1000 }, scene);
        await api().addBuilding(B, { type: 'city', name: 'Elsewhere' }, scene);
        api().registerTownshipStat('quenchYield', { label: 'Yield', derive: ({ base, hexes, cities, buildings }) => base
          + hexes.reduce((n, h) => n + h.values.arableCap, 0) + cities.reduce((n, c) => n + c.values.pop, 0) + buildings.length * 10000 });
        api().registerHexProperty('quenchTowns', { label: 'Towns', derive: ({ hex, townships }) => townships.filter((t) => t.hexes.includes(hex.id)).length });
        assert.equal(stats().quenchYield.value, 11009, 'its hexes\' 9, its city\'s 1,000, its one building');
        const at = (o) => api().resolve(scene).get(hexId(o)).quenchTowns.value;
        assert.deepEqual([at(A), at(B)], [1, 0]);
        await api().openTownship(id, scene);
        await until(() => win()?.querySelector('tr[data-property="quenchYield"] .hx-value')?.textContent === '11009', { what: 'the derived value shown' });
        assert.include(win().querySelector('.tw-contents').textContent, 'Kish (City)');
        assert.notInclude(win().querySelector('.tw-contents').textContent, 'Elsewhere');
        await shot('city-township');
      });

      it('the inspector lists a hex\'s townships, puts the hex in another and takes it out; two can share it', async () => {
        other = await api().addTownship({ name: 'The March', hexes: [B] }, scene);
        await closeWindows();
        await api().inspect(A, scene);
        await until(() => inspector()?.querySelector('[name="township.join"]'), { what: 'the list to join' });
        assert.deepEqual(rows(), [id]);
        assert.deepEqual([...inspector().querySelector('[name="township.join"]').options].map((o) => o.value), [other], 'only the one it isn\'t in');
        inspector().querySelector('[data-action="joinTownship"]').click();
        await until(() => rows().length === 2, { what: 'both' });
        assert.isTrue(township(id).hexes.includes(hexId(A)) && township(other).hexes.includes(hexId(A)), 'in both');
        inspector().querySelector(`[data-township-id="${other}"] [data-action="openTownship"]`).click();
        await until(() => win()?.querySelector('[name="name"]')?.value === 'The March', { what: 'its window' });
        inspector().querySelector(`[data-township-id="${other}"] [data-action="leaveTownship"]`).click();
        await until(() => rows().length === 1, { what: 'it to leave the list' });
        assert.deepEqual(township(other).hexes, [hexId(B)]);
      });

      it('Show on the map brings the hex control and the map to it', async () => {
        canvas.tokens.activate();
        canvas.pan({ x: 100, y: 100 });
        win().querySelector('[data-action="show"]').click();
        await until(() => layer().active && Math.hypot(canvas.stage.pivot.x - centre(B).x, canvas.stage.pivot.y - centre(B).y) < 40, { what: 'the map to move there' });
        assert.equal(foundry.applications.instances.get('sacadia-township').townshipId, other);
      });

      it('a square map\'s townships go with their hexes when its overlay grid changes', async () => {
        const sq = fx.track(await Scene.create({ name: `${PREFIX} Square Townships`, width: 1200, height: 1000, grid: { size: 100, distance: 5 } }));
        const cells = [{ i: 2, j: 2 }, { i: 5, j: 6 }];
        const tid = await api().addTownship({ name: 'Ardus', hexes: cells }, sq);
        const ids = cells.map((o) => hexId(o, sq));
        const g0 = api().hexGrid(sq);
        const g1 = new foundry.grid.HexagonalGrid({ size: 150, columns: true, even: false });
        const after = cells.map((o) => g1.getOffset(g0.getCenterPoint(o)));
        await api().configureHexGrid({ size: 150, columns: true }, sq);
        assert.deepEqual(township(tid, sq).hexes, ids);
        assert.deepEqual(api().townshipView(sq)[0].hexes.map(({ i, j }) => ({ i, j })), after.map(({ i, j }) => ({ i, j })), 'in their new cells');
      });

      it('removing it asks first, closes its window and leaves its hexes', async () => {
        const asked = stub.calls.length;
        win().querySelector('[data-action="remove"]').click();
        await until(() => !township(other) && !win(), { what: 'it and its window to go' });
        assert.equal(stub.calls.slice(asked).filter((x) => x.kind === 'confirm').length, 1, 'asked once');
        assert.notProperty(api().hexMap(scene).townships, other, 'removed, not set to null');
        assert.equal(api().hexAt(B, scene).base.arableCap, 100, 'its hex is as it was');
        await until(() => layer().drawnTownships.length === 1, { what: 'it to leave the map' });
      });

      it('with City Building off, no township is drawn', async () => {
        await game.settings.set('sacadia', 'cityBuilding', false);
        await until(() => layer().drawnTownships.length === 0, { what: 'the townships to go' });
        assert.isNull(await api().showTownship(id, scene), 'nor shown');
        await game.settings.set('sacadia', 'cityBuilding', true);
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });

    describe('City Building: townships in Augur: Nexus', function () {
      this.timeout(60000);
      const fx = fixture();
      let errors, stub, wasOn, scene, nexus, org, folders, id, pick;
      const api = () => game.sacadia.city;
      const inspector = () => document.getElementById('sacadia-hex-inspector');
      const win = () => document.getElementById('sacadia-township');
      const township = (tid = id) => api().townships(scene).find((t) => t.id === tid);
      const hexId = (o) => api().hexAt(o, scene).id;
      const action = async () => {
        const { FactionActionRegistry: registry } = await import(foundry.utils.getRoute(
          'modules/augur-nexus/scripts/features/campaign-entities/services/FactionActionRegistry.js'));
        return registry.listFor(nexus.getFaction(org.id)).find((a) => a.id === 'sacadia-township');
      };
      const held = [{ i: 4, j: 4 }, { i: 4, j: 5 }, { i: 7, j: 8 }];
      const later = { i: 5, j: 4 };

      before(async function () {
        if (!game.modules.get('augur-nexus')?.active) return this.skip();
        fx.start();
        errors = recordErrors();
        stub = stubDialogs((kind, o) => {
          pick = kind === 'wait' ? o.buttons.map((b) => b.label) : null;
          return kind === 'wait' ? o.buttons.at(-1).action : autoAnswer(kind, o); // the last township offered
        });
        nexus = await import(foundry.utils.getRoute('modules/augur-nexus/scripts/api/factions.js'));
        folders = new Set(game.folders.map((f) => f.id));
        wasOn = game.settings.get('sacadia', 'cityBuilding');
        if (!wasOn) await game.settings.set('sacadia', 'cityBuilding', true);
        // Nexus 1.5.9 and later make organizations only with one of Augur's premium modules.
        try {
          org = await nexus.createFaction({ display: { name: `${PREFIX} Vale Council`, color: '#2f9e6e' } });
        } catch (err) {
          console.warn('Sacadia | Quench: Augur: Nexus would not make organizations here, so their townships are not tested.', err);
          return this.skip();
        }
        scene = fx.track(await Scene.create({ name: `${PREFIX} Nexus Townships`, width: 1200, height: 1000,
          grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 } }));
        await scrollingTextDone();
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id && canvas.sacadiaHexes, { timeout: 20000, what: 'the canvas' });
        for (const o of held) await api().setHexOwner(o, org.id, scene);
      });
      after(async () => {
        for (const name of ['sacadia-hex-inspector', 'sacadia-township']) await foundry.applications.instances.get(name)?.close();
        if (org && nexus?.getFaction(org.id)) await nexus.deleteFaction(org.id).catch(() => null);
        for (const f of game.folders.filter((x) => folders && !folders.has(x.id) && x.type === 'JournalEntry' && !x.contents.length && !x.children.length)) await f.delete();
        stub?.restore();
        if (scene) canvas.tokens?.activate();
        if (wasOn !== undefined && game.settings.get('sacadia', 'cityBuilding') !== wasOn) await game.settings.set('sacadia', 'cityBuilding', wasOn);
        errors?.stop();
        await fx.cleanup();
      });

      it('the inspector makes a township of the hexes the owner holds, named and colored after it', async () => {
        canvas.sacadiaHexes.activate();
        await api().inspect(held[0], scene);
        const button = await until(() => inspector()?.querySelector('[data-action="seedTownship"]'), { what: 'the button' });
        assert.include(button.textContent, '(3)');
        button.click();
        await until(() => api().townships(scene).length === 1 && win(), { what: 'the township and its window' });
        id = api().townships(scene)[0].id;
        assert.deepEqual(township().hexes, held.map(hexId));
        assert.equal(township().faction, org.id);
        assert.equal(township().name, `${PREFIX} Vale Council`);
        assert.equal(win().querySelector('[name="faction"]').value, org.id);
        await until(() => canvas.sacadiaHexes.drawnTownships[0]?.color === '#2f9e6e', { what: 'the organization\'s color' });
        await shot('city-township-nexus');
      });

      it('the organization gaining a hex doesn\'t change it, until the GM adds the organization\'s hexes', async () => {
        assert.notExists(win().querySelector('[data-action="addHeld"]'), 'nothing to add yet');
        await api().setHexOwner(held[2], '', scene);
        await api().setHexOwner(later, org.id, scene); // last: the window's redraw for it brings the button
        const button = await until(() => win().querySelector('[data-action="addHeld"]'), { what: 'the button' });
        assert.lengthOf(township().hexes, 3, 'as it was');
        assert.include(button.textContent, '(1)');
        button.click();
        await until(() => township().hexes.length === 4, { what: 'the new hex' });
        assert.deepEqual(township().hexes, [...held, later].map(hexId), 'and the one it lost stays');
      });

      it('the organization\'s dossier offers the GM its township, with its stats', async function () {
        if (!nexus.registerFactionAction) return this.skip(); // Nexus 1.1
        await api().setTownshipBase(id, { prosperity: 1200, complexity: 4 }, scene);
        const a = await action();
        assert.exists(a, 'offered');
        for (const part of ['Vale Council', 'Prosperity 1,200', 'Complexity 4']) assert.include(a.label, part);
        for (const name of ['sacadia-hex-inspector', 'sacadia-township']) await foundry.applications.instances.get(name)?.close();
        canvas.tokens.activate();
        await a.onSelect();
        await until(() => win() && canvas.sacadiaHexes.active, { what: 'the township on its map' });
        assert.equal(foundry.applications.instances.get('sacadia-township').townshipId, id);
      });

      it('with several, the GM chooses which', async function () {
        if (!nexus.registerFactionAction) return this.skip();
        const second = await api().addTownship({ name: 'The March', faction: org.id, hexes: [{ i: 1, j: 1 }] }, scene);
        const a = await action();
        assert.include(a.label, 'The March');
        await a.onSelect();
        await until(() => foundry.applications.instances.get('sacadia-township')?.townshipId === second, { what: 'the one chosen' });
        assert.lengthOf(pick, 2);
        await api().removeTownship(second, scene);
        await until(() => !win(), { what: 'its window to close' });
      });

      it('a deleted organization stays on the township, shown as unknown, its border gold', async () => {
        await nexus.deleteFaction(org.id);
        await api().openTownship(id, scene);
        const select = await until(() => win()?.querySelector('[name="faction"]'), { what: 'the organization list' });
        assert.equal(select.value, org.id);
        assert.include(select.selectedOptions[0].textContent, 'Unknown');
        assert.equal(api().townshipView(scene)[0].color, '#d4a53c');
        const input = win().querySelector('[name="name"]');
        input.value = 'The Vale';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => township().name === 'The Vale', { what: 'the new name' });
        assert.equal(township().faction, org.id, 'still its');
      });

      it('nothing errored', () => {
        assert.deepEqual(errors.errors, []);
      });
    });
  }, { displayName: 'Sacadia: City Building' });
}
