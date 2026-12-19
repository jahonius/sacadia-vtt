/**
 * The character sheet as a player handles it in the browser: the Backstory boxes' resize grip. Everything it makes is
 * deleted afterwards (and the heights it saved for this user).
 */
import { until, sleep, fixture } from './support.mjs';

export function registerSheet(quench) {
  quench.registerBatch('sacadia.sheet', (context) => {
    const { describe, it, assert, before, after } = context;
    describe('The character sheet in the browser', function () {
      this.timeout(60000);
      const fx = fixture();
      const FIELD = 'system.background.connections';
      let hero;
      const key = () => `sacadia.bioH.${hero.id}.${FIELD}`;
      const box = () => hero.sheet.element?.querySelector(`.bio-input[data-bio-field="${FIELD}"]`);

      before(async () => {
        fx.start();
        hero = await fx.actor('Backstory', 'character', { level: 5 });
        localStorage.removeItem(key());
        await hero.sheet.render({ force: true });
        await until(() => hero.sheet.rendered && box(), { what: 'the sheet' });
        // Short enough that the Backstory tab scrolls, and high on the page, so a drag down stays on it.
        hero.sheet.setPosition({ top: 40, height: 700 });
        hero.sheet.changeTab('biography', 'primary');
        await sleep(200);
      });
      after(async () => {
        localStorage.removeItem(key());
        await hero?.sheet.close();
        await fx.cleanup();
      });

      it('every Backstory box keeps its corner grip clear of where the tab’s scrollbar lies', () => {
        // Where scrollbars overlay the page (Firefox on Linux), a scrolling tab's scrollbar takes no room and lies over the
        // right edge of what's in it. A box that reaches that edge has its resize grip under the scrollbar: the drag
        // scrolls the tab instead, and the box can't be resized.
        const tab = box().closest('.tab');
        assert.isAbove(tab.scrollHeight, tab.clientHeight, 'the Backstory tab scrolls, so it has a scrollbar');
        const edge = tab.getBoundingClientRect().left + tab.clientLeft + tab.clientWidth;
        const boxes = [...hero.sheet.element.querySelectorAll('.bio-input[data-bio-field]')];
        assert.isAtLeast(boxes.length, 6, 'the five prompts and the mementos');
        for (const b of boxes) {
          const gap = edge - b.getBoundingClientRect().right;
          assert.isAtLeast(gap, 10, `${b.dataset.bioField} ends ${gap.toFixed(1)}px from the tab's edge`);
          assert.equal(getComputedStyle(b).resize, 'vertical', `${b.dataset.bioField} resizes`);
        }
      });

      it('dragging a box’s grip resizes it, and the height is saved and kept when the sheet is drawn again', async function () {
        // A textarea's grip answers only the real mouse, which the headless runner lends (tools/quench/run.mjs).
        if (typeof window.__quenchMouse !== 'function') this.skip();
        const b = box();
        b.scrollIntoView({ block: 'center' });
        await sleep(100);
        const h0 = b.offsetHeight;
        const r = b.getBoundingClientRect();
        const x = Math.round(r.right - 4), y = Math.round(r.bottom - 4);
        assert.strictEqual(document.elementFromPoint(x, y), b, 'the grip is the box’s, with nothing over it');
        await window.__quenchMouse([['move', x, y], ['down'], ['move', x, y + 60, { steps: 5 }], ['move', x, y + 120, { steps: 5 }], ['up']]);
        await until(() => box().offsetHeight >= h0 + 100, { what: 'the box to grow' });
        const h1 = box().offsetHeight;
        assert.equal(Number(localStorage.getItem(key())), h1, 'the height saved for this user');
        await hero.sheet.render();
        await until(() => box() && box() !== b, { what: 'the sheet drawn again' });
        assert.equal(box().offsetHeight, h1, 'the height kept');
      });
    });
  }, { displayName: 'Sacadia: Sheet' });
}
