/**
 * The Map and Weather window (the Gamemaster's, from the token tools or `game.sacadia.mapStage()`): the scene's weather
 * effect and light in a click each, and the map's versions: keep the map as it stands as a new one, show another, give
 * one another picture. rules/map-stage.mjs does the work; this draws it and redraws when the scene changes.
 */
import { LIGHTS, calendarShowsOn, deleteMapVersion, mapVersions, newMapVersion, renameMapVersion, setMapVersionImage, setWeather, showMapVersion } from '../rules/map-stage.mjs';
import { sceneWeatherModifier, WEATHER } from '../helpers/travel.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k) => game.i18n.localize(k);
const fmt = (k, d) => game.i18n.format(k, d);

const WEATHER_ICONS = { '': 'fa-solid fa-sun', fog: 'fa-solid fa-smog', rain: 'fa-solid fa-cloud-rain', rainStorm: 'fa-solid fa-cloud-showers-heavy',
  snow: 'fa-solid fa-snowflake', blizzard: 'fa-solid fa-icicles', leaves: 'fa-solid fa-leaf' };
const LIGHT_ICONS = { day: 'fa-solid fa-sun', dusk: 'fa-solid fa-cloud-sun', night: 'fa-solid fa-moon' };

export class MapStage extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The one window: it follows the scene being viewed. */
  static #app = null;

  static open() {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.Stage.GmOnly'));
    if (!canvas.scene) return ui.notifications.warn(loc('SACADIA.Stage.NoScene'));
    this.#app ??= new this();
    return this.#app.render({ force: true });
  }

  /** Redraw the open window, its title too (a scene changed, or another is on view). */
  static refresh(scene) {
    if (this.#app?.rendered && (!scene || scene === canvas.scene)) this.#app.render({ window: { title: this.#app.title } });
  }

  static DEFAULT_OPTIONS = {
    id: 'sacadia-map-stage',
    classes: ['sacadia-dialog', 'sacadia-stage'],
    window: { icon: 'fa-solid fa-cloud-moon', resizable: false },
    position: { width: 400, height: 'auto', left: 110, top: 90 },
    actions: {
      weather: MapStage.#onWeather,
      light: MapStage.#onLight,
      newVersion: MapStage.#onNew,
      showVersion: MapStage.#onShow,
      deleteVersion: MapStage.#onDelete,
      pickImage: MapStage.#onPickImage,
    },
  };

  static PARTS = { stage: { template: 'systems/sacadia/templates/apps/map-stage.hbs' } };

  get scene() { return canvas.scene; }

  get title() { return fmt('SACADIA.Stage.Title', { name: this.scene?.name ?? '' }); }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const scene = this.scene;
    if (!scene) return { ...context, none: true };
    const travels = !!(scene.flags?.sacadia?.travel?.routeId || scene.flags?.sacadia?.travel?.log?.length);
    const slow = (id) => {
      const m = sceneWeatherModifier(id);
      return travels && m ? fmt('SACADIA.Stage.Slows', { n: Math.abs(m), weather: loc(WEATHER[m]) }) : '';
    };
    const effects = [['', 'SACADIA.Stage.Clear'], ...Object.entries(CONFIG.weatherEffects).map(([id, fx]) => [id, fx.label ?? id])];
    const darkness = scene.environment.darknessLevel;
    const { current, list } = mapVersions(scene);
    const levels = scene.levels.contents.sort((a, b) => a.sort - b.sort);
    const file = (src) => (src ? decodeURIComponent(String(src).split('/').pop()) : loc('SACADIA.Stage.NoImage'));
    return {
      ...context,
      weather: effects.map(([id, label]) => ({ id, label: loc(label), icon: WEATHER_ICONS[id] ?? 'fa-solid fa-cloud', active: (scene.weather ?? '') === id, hint: slow(id) })),
      travels,
      calendar: calendarShowsOn(scene),
      lights: Object.entries(LIGHTS).map(([id, level]) => ({ id, label: loc(`SACADIA.Stage.Light.${id}`), icon: LIGHT_ICONS[id], active: Math.abs(darkness - level) < 0.01 })),
      lightLocked: scene.environment.darknessLock,
      versions: list.map((v) => ({
        id: v.id, name: v.name, current: v.id === current,
        images: levels.map((l) => {
          const src = v.id === current ? l.background.src : v.state?.levels?.[l.id]?.background?.src;
          return { level: l.id, levelName: levels.length > 1 ? l.name : '', src: src ?? '', file: file(src) };
        }),
      })),
      hasVersions: list.length > 0,
      adrift: list.length > 0 && !current,
    };
  }

  /** A version's name saves as it is changed. */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const input of this.element.querySelectorAll('input[data-version-name]')) {
      input.addEventListener('change', () => renameMapVersion(input.dataset.versionName, input.value, this.scene));
    }
    this.element.querySelector('input[name="newName"]')?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      MapStage.#onNew.call(this, event, event.currentTarget);
    });
  }

  static async #onWeather(event, target) {
    await setWeather({ weather: target.dataset.weather ?? '' }, this.scene);
  }

  static async #onLight(event, target) {
    await setWeather({ light: target.dataset.light }, this.scene);
  }

  static async #onNew() {
    const name = this.element.querySelector('input[name="newName"]')?.value ?? '';
    await newMapVersion(this.scene, name);
  }

  static async #onShow(event, target) {
    const shown = await showMapVersion(target.closest('[data-version]').dataset.version, this.scene);
    if (shown) ui.notifications.info(fmt('SACADIA.Stage.Shown', { name: shown.name }));
  }

  static async #onDelete(event, target) {
    const id = target.closest('[data-version]').dataset.version;
    const version = mapVersions(this.scene).list.find((v) => v.id === id);
    if (!version) return;
    const sure = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'SACADIA.Stage.Delete' },
      content: `<p>${fmt('SACADIA.Stage.DeleteConfirm', { name: foundry.utils.escapeHTML(version.name) })}</p>`,
    });
    if (sure) await deleteMapVersion(id, this.scene);
  }

  static #onPickImage(event, target) {
    const id = target.closest('[data-version]').dataset.version;
    const level = target.dataset.level;
    const scene = this.scene;
    new foundry.applications.apps.FilePicker.implementation({
      type: 'image', current: target.dataset.src || undefined,
      callback: (path) => { setMapVersionImage(id, level, path, scene); },
    }).browse();
  }
}
