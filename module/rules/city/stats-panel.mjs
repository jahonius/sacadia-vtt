/**
 * City Building: the stats panel, open while the stats are on (map-stats.mjs) and the scene has any the user may see. It
 * chooses the view (every stat, or one that shades the map) and says what each symbol and shade means. Closing it turns the
 * stats off; minimized, it leaves them on. A scene without stats closes it and leaves them on, so it's back on the map.
 */
import { hexProperties } from '../../helpers/hexmap.mjs';
import { cityStats } from '../../helpers/hex-cities.mjs';
import { townshipStats } from '../../helpers/hex-townships.mjs';
import { mapStats, shortNumber } from '../../helpers/hex-stats.mjs';
import { loc } from './prop-form.mjs';
import { TILES, anyStats, chooseStats, shadeColors, showStats, statView, statsChoice, statsShown } from './map-stats.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class StatsPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The one panel. */
  static #app = null;

  /** The open panel, if any. */
  static get current() { return this.#app?.rendered ? this.#app : null; }

  /**
   * Open, redraw or close the panel as the stats and the scene call for. `asked`: the user just turned the stats on, so it
   * opens even on a map with none (and says so).
   */
  static sync({ asked = false } = {}) {
    const scene = canvas?.ready ? canvas.scene : null;
    const open = this.current;
    const on = !!scene && game.settings.get('sacadia', 'cityBuilding') && statsShown();
    if (!on || !(asked || (open && open.scene === scene) || anyStats(scene))) return open?.close({ sacadiaKeep: true });
    const app = (this.#app ??= new this());
    app.scene = scene;
    return app.render({ force: !open });
  }

  scene = null;

  static DEFAULT_OPTIONS = {
    id: 'sacadia-city-stats',
    classes: ['sacadia-dialog', 'sacadia-city-stats'],
    window: { title: 'SACADIA.City.Stats', icon: 'fa-solid fa-chart-simple', resizable: false },
    position: { width: 230, height: 'auto', left: 110, top: 110 },
    actions: { view: StatsPanel.#onView },
  };

  static PARTS = { body: { template: 'systems/sacadia/templates/apps/city-stats.hbs' } };

  async _prepareContext() {
    const view = statsChoice();
    const row = (d) => ({ key: d.key, label: loc(d.label), hint: loc(d.hint), icon: d.map.icon, color: d.map.color });
    const defs = mapStats(hexProperties());
    const one = defs.find((d) => d.key === view);
    const shown = statView(this.scene, game.user, view);
    const [pale, deep] = one ? shadeColors(one).map((c) => c.css) : [];
    return {
      views: [{ key: TILES, label: loc('SACADIA.City.StatsAll'), hint: loc('SACADIA.City.StatsAllHint'), icon: 'fa-table-cells', active: !one },
        ...defs.map((d) => ({ ...row(d), active: d === one }))],
      shade: one && shown.hexes.length ? { pale, deep, min: shortNumber(shown.range.min, game.i18n.lang), max: shortNumber(shown.range.max, game.i18n.lang) } : null,
      // The other symbols on the map in the tile view (the townships are drawn with the GM's City Building control only).
      others: one ? [] : [{ label: loc('SACADIA.City.StatsCities'), stats: mapStats(cityStats()).map(row), shown: shown.cities.size },
        { label: loc('SACADIA.City.Townships'), stats: mapStats(townshipStats()).map(row), shown: canvas.sacadiaHexes?.active && shown.townships.size }].filter((o) => o.shown && o.stats.length),
      empty: !anyStats(this.scene), isGM: game.user.isGM,
    };
  }

  /** Escape closes windows, but this one is part of the map: it stays. */
  async close(options = {}) {
    if (options.closeKey) return this;
    return super.close(options);
  }

  _onClose(options) {
    super._onClose(options);
    if (!options.sacadiaKeep && statsShown()) showStats(false);
  }

  /** A view was chosen. */
  static #onView(event, target) {
    chooseStats(target.dataset.view);
  }
}
