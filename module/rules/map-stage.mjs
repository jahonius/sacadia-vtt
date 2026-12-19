/**
 * The map and its weather, for the Gamemaster while the game runs (apps/map-stage.mjs is the window).
 *
 * Map versions: several states of one map kept on its scene (`flags.sacadia.mapVersions`) and shown one at a time. A
 * version is the map itself: each level's images, and the walls, lights, sounds and tiles (helpers/map-versions.mjs
 * says what is kept and what a swap changes). The map on show is always one version's; whatever is changed on it
 * belongs to that version and is kept for it when another is shown. Tokens, notes, drawings and regions stay as they
 * are through a swap.
 *
 * Weather and light: the scene's own weather effect and darkness, set in one step. A scene with a journey on it takes
 * its day's weather from the effect shown (helpers/travel.mjs `sceneWeatherModifier`), whoever set it: this window,
 * the scene's own settings, or a module that sets the scene's weather.
 *
 * Calendaria (the calendar module, with weather of its own by climate zone, which it shows on scenes through FXMaster
 * and not through the scene's weather effect): a journey takes its day's weather from Calendaria's too, read through
 * its weather manager and its `calendaria.weatherChange` hook (`calendarWeatherModifier`). Whichever changed last
 * stands, and the ledger says where the day's weather came from.
 */
import { CARRIED, KINDS, LEVEL_KEYS, findVersion, freshName, kept, levelUpdates, listVersions, swapPlan, versionImages } from '../helpers/map-versions.mjs';
import { calendarWeatherModifier, sceneWeatherModifier } from '../helpers/travel.mjs';
import { deleteKey, replaceWith } from '../helpers/update-ops.mjs';

const ROOT = 'flags.sacadia.mapVersions';
const loc = (key) => game.i18n.localize(key);
const fmt = (key, data) => game.i18n.format(key, data);

/** The token tools' button for the window. */
export const STAGE_TOOL = 'sacadiaMapStage';

/** The light the window sets: the scene's darkness at each time of day. */
export const LIGHTS = { day: 0, dusk: 0.5, night: 1 };

/** How long the light takes to change, in milliseconds. */
const LIGHT_MS = 2500;

const flagOf = (scene) => scene?.flags?.sacadia?.mapVersions ?? {};

/** A scene's versions, in order, and which one is on show ('' when the map is none of them). */
export function mapVersions(scene = canvas.scene) {
  const flag = flagOf(scene);
  const list = listVersions(flag);
  return { current: list.some((v) => v.id === flag.current) ? flag.current : '', list };
}

/** The map as it stands, as a version keeps it. */
export function captureMap(scene) {
  const state = { levels: {} };
  for (const level of scene.levels) {
    const data = level.toObject();
    state.levels[level.id] = Object.fromEntries(LEVEL_KEYS.filter((k) => k in data).map((k) => [k, data[k]]));
  }
  for (const kind of KINDS) state[kind] = scene.getEmbeddedCollection(kind).map((d) => kept(d.toObject()));
  return state;
}

/** One swap or save at a time: a second waits for the first. */
let queue = Promise.resolve();
const inTurn = (work) => {
  const run = queue.then(work, work);
  queue = run.catch(() => null);
  return run;
};

const gmOnly = () => {
  if (game.user.isGM) return true;
  ui.notifications.warn(loc('SACADIA.Stage.GmOnly'));
  return false;
};

/**
 * Keep the map as it stands as a new version, and show it: what is changed on the map from here on is the new
 * version's. The version that was on show keeps the map as it was left.
 * @param {Scene} [scene]
 * @param {string} [name]
 * @returns {Promise<string|null>} the new version's id
 */
export function newMapVersion(scene = canvas.scene, name = '') {
  if (!scene || !gmOnly()) return Promise.resolve(null);
  return inTurn(async () => {
    const { current, list } = mapVersions(scene);
    const state = captureMap(scene);
    const id = foundry.utils.randomID();
    const label = String(name ?? '').trim() || freshName(list.map((v) => v.name), loc('SACADIA.Stage.Version'));
    const sort = list.reduce((top, v) => Math.max(top, v.sort), 0) + 1;
    await scene.update({
      ...(current ? { [`${ROOT}.list.${current}.state`]: replaceWith(state) } : {}),
      [`${ROOT}.list.${id}`]: replaceWith({ name: label, sort, state }),
      [`${ROOT}.current`]: id,
    });
    return id;
  });
}

/**
 * Show another version of the map: its images, walls, lights, sounds and tiles take the place of the ones on show,
 * which are kept for the version being left. What is the same in both is not touched.
 * @param {string} key      the version's id or name
 * @param {Scene} [scene]
 * @returns {Promise<{id: string, name: string, changed: number}|null>}
 */
export function showMapVersion(key, scene = canvas.scene) {
  if (!scene || !gmOnly()) return Promise.resolve(null);
  return inTurn(async () => {
    const target = findVersion(flagOf(scene), key);
    if (!target?.state) {
      ui.notifications.warn(fmt('SACADIA.Stage.NoVersion', { name: String(key ?? '') }));
      return null;
    }
    const { current } = mapVersions(scene);
    if (current === target.id) return { id: target.id, name: target.name, changed: 0 };
    // The version being left keeps the map as it stands. Until the swap is whole the map is no version's, so a swap
    // that fails half way is never kept as one.
    const now = captureMap(scene);
    await scene.update({ ...(current ? { [`${ROOT}.list.${current}.state`]: replaceWith(now) } : {}), [`${ROOT}.current`]: '' });
    let changed = 0;
    for (const kind of KINDS) {
      const plan = swapPlan(now[kind], target.state[kind] ?? [], { carry: CARRIED[kind] ?? [] });
      if (plan.remove.length) await scene.deleteEmbeddedDocuments(kind, plan.remove);
      if (plan.create.length) await scene.createEmbeddedDocuments(kind, plan.create, { keepId: true });
      changed += plan.remove.length + plan.create.length;
    }
    // The pictures last: a level's new picture redraws the whole canvas, once, with everything else in place.
    const levels = levelUpdates(now.levels, target.state.levels);
    if (levels.length) await scene.updateEmbeddedDocuments('Level', levels);
    changed += levels.length;
    await scene.update({ [`${ROOT}.current`]: target.id });
    return { id: target.id, name: target.name, changed };
  });
}

/** Rename a version. */
export function renameMapVersion(id, name, scene = canvas.scene) {
  const label = String(name ?? '').trim();
  if (!scene || !gmOnly() || !label || !flagOf(scene).list?.[id]) return Promise.resolve(null);
  return inTurn(() => scene.update({ [`${ROOT}.list.${id}.name`]: label }));
}

/**
 * Forget a version. The one on show can be forgotten too: the map stays as it is and is no version's any more.
 * With the last one gone the scene keeps nothing.
 */
export function deleteMapVersion(id, scene = canvas.scene) {
  if (!scene || !gmOnly() || !flagOf(scene).list?.[id]) return Promise.resolve(null);
  return inTurn(() => {
    const { current, list } = mapVersions(scene);
    if (list.length === 1) return scene.update({ [ROOT]: deleteKey() });
    return scene.update({ [`${ROOT}.list.${id}`]: deleteKey(), ...(current === id ? { [`${ROOT}.current`]: '' } : {}) });
  });
}

/**
 * Give a version another picture for one level: on the map itself when the version is on show, in what is kept for it
 * otherwise.
 * @param {string} id     the version
 * @param {string} level  the level's id
 * @param {string} src    the image's path ('' for none)
 */
export function setMapVersionImage(id, level, src, scene = canvas.scene) {
  if (!scene || !gmOnly() || !flagOf(scene).list?.[id] || !scene.levels.has(level)) return Promise.resolve(null);
  return inTurn(async () => {
    const path = String(src ?? '').trim() || null;
    if (mapVersions(scene).current === id) return scene.updateEmbeddedDocuments('Level', [{ _id: level, background: { src: path } }]);
    const held = flagOf(scene).list[id].state?.levels?.[level];
    const background = { ...(held?.background ?? scene.levels.get(level).toObject().background), src: path };
    return scene.update({ [`${ROOT}.list.${id}.state.levels.${level}.background`]: replaceWith(background) });
  });
}

/**
 * Set the scene's weather and light in one step.
 * @param {object} what
 * @param {string} [what.weather]   a weather effect's id (CONFIG.weatherEffects), '' for none
 * @param {string|number} [what.light]  'day', 'dusk' or 'night', or a darkness from 0 to 1
 * @param {Scene} [scene]
 */
export async function setWeather({ weather, light } = {}, scene = canvas.scene) {
  if (!scene || !gmOnly()) return null;
  const patch = {};
  if (weather !== undefined) {
    if (weather && !CONFIG.weatherEffects[weather]) {
      ui.notifications.warn(fmt('SACADIA.Stage.NoWeather', { name: String(weather) }));
      return null;
    }
    patch.weather = weather ?? '';
  }
  if (light !== undefined) {
    const level = typeof light === 'string' && light in LIGHTS ? LIGHTS[light] : Number(light);
    if (!Number.isFinite(level)) return null;
    if (scene.environment.darknessLock) ui.notifications.warn(loc('SACADIA.Stage.LightLocked'));
    else patch.environment = { darknessLevel: Math.min(1, Math.max(0, level)) };
  }
  if (!Object.keys(patch).length) return null;
  return scene.update(patch, { animateDarkness: LIGHT_MS });
}

/**
 * A scene's weather changed: a journey on it takes its day's weather from the effect on show (the active GM's client
 * writes it). An effect the book's table doesn't cover leaves the day as the GM set it.
 */
export function onSceneWeather(scene, changes) {
  if (!('weather' in changes) || game.users.activeGM !== game.user) return;
  const travel = scene.flags?.sacadia?.travel;
  if (!travel?.routeId && !travel?.log?.length) return;
  const modifier = sceneWeatherModifier(scene.weather);
  if (modifier === null) return;
  const effect = scene.weather ? loc(CONFIG.weatherEffects[scene.weather]?.label ?? scene.weather) : loc('SACADIA.Stage.Clear');
  const from = fmt('SACADIA.Travel.WeatherFrom', { source: loc('SACADIA.Travel.WeatherScene'), weather: effect });
  if (Number(travel.today?.weather ?? 0) === modifier && (travel.today?.weatherFrom ?? '') === from) return;
  scene.update({ 'flags.sacadia.travel.today.weather': modifier, 'flags.sacadia.travel.today.weatherFrom': from });
}

/**
 * Calendaria's weather now for a scene (its climate zone's), or nothing: the module isn't on, or has no weather set.
 * Read through its weather manager, which takes the scene; its public API reads the active scene's zone only.
 */
export function calendarWeatherFor(scene) {
  const cal = globalThis.CALENDARIA;
  if (!cal) return null;
  try {
    const manager = cal.managers?.WeatherManager;
    const weather = manager?.getCurrentWeather ? manager.getCurrentWeather(undefined, scene) : cal.api?.getCurrentWeather?.();
    return weather ?? null;
  } catch (err) {
    console.warn("Sacadia | couldn't read Calendaria's weather", err);
    return null;
  }
}

/** Which of the calendar's weathers this is: its kind, and when the GM set it (generated weather has no time). */
export const calendarWeatherKey = (weather) => `${weather?.id ?? ''}@${weather?.setAt ?? ''}`;

/**
 * The calendar's weather changed (or the calendar just came up): each journey takes its day's weather from it (the
 * active GM's client writes it). Only a weather the journey hasn't taken yet is taken (`today.calendarSeen`):
 * Calendaria says its weather changed for any of its zones and each time the world loads, and a weather the GM chose by
 * hand stands until the calendar's own changes. A calendar with no weather set leaves the day as it is.
 */
export async function followCalendarWeather() {
  if (!globalThis.CALENDARIA || game.users.activeGM !== game.user) return;
  for (const scene of game.scenes) {
    const travel = scene.flags?.sacadia?.travel;
    if (!travel?.routeId && !travel?.log?.length) continue;
    const weather = calendarWeatherFor(scene);
    if (!weather) continue;
    const seen = calendarWeatherKey(weather);
    if ((travel.today?.calendarSeen ?? '') === seen) continue;
    const modifier = calendarWeatherModifier(weather);
    const from = fmt('SACADIA.Travel.WeatherFrom', { source: 'Calendaria', weather: loc(String(weather.label ?? weather.id ?? '')) });
    await scene.update({ 'flags.sacadia.travel.today.weather': modifier, 'flags.sacadia.travel.today.weatherFrom': from,
      'flags.sacadia.travel.today.calendarSeen': seen });
  }
}

/** Load the pictures of the versions not on show, so a swap doesn't wait for them (every client, as it opens the map). */
export function preloadMapVersions(scene = canvas.scene) {
  const { current, list } = mapVersions(scene);
  const sources = [...new Set(list.filter((v) => v.id !== current).flatMap((v) => versionImages(v.state)))];
  if (!sources.length) return;
  foundry.canvas.TextureLoader.loader.load(sources, { displayProgress: false }).catch(() => null);
}

/** The Gamemaster's button, with the tokens' tools. */
export const stageTool = (order, open) => ({ name: STAGE_TOOL, order, title: 'SACADIA.Stage.Tool', icon: 'fa-solid fa-cloud-moon', button: true,
  visible: game.user.isGM, onChange: () => { open(); } });
