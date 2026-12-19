/**
 * Calendaria's weather on a scene (rules/map-stage.mjs `showCalendarWeather`): which of Foundry's own weather effects
 * shows a weather of Calendaria's, and which of its weathers then need no FXMaster effect of their own, so the scene
 * shows each weather once. Foundry's effect wherever it has one; FXMaster, through Calendaria, for the rest.
 *
 * Calendaria's weather, and each of its weathers (`WeatherManager.getAllPresets()`), has an `id`, a `category`
 * (standard, severe, environmental, fantasy; custom for the GM's own), `precipitation` (`type`: rain, drizzle, snow,
 * sleet, hail; `intensity` 0 to 1), `wind.speed` (0 to 5) and `fxPreset`, the FXMaster effect Calendaria plays for it.
 */

/**
 * Which of Foundry's own weather effects shows a calendar weather, or '' for none of them. It reads what falls and how
 * hard, so a weather the GM made up shows too. Fog and mist are fog; autumn leaves are falling leaves. Snow is a
 * blizzard at its heaviest or in a gale. Rain, drizzle and sleet are rain, a rain storm when heavy, and so is hail.
 * Clear skies, cloud, wind, heat, a sandstorm or ash have no effect of Foundry's, and a fantasy weather keeps its own
 * look (blood rain is not Foundry's rain): those are FXMaster's.
 * @param {object|null} weather
 * @returns {string} an effect's id (`CONFIG.weatherEffects`), or ''
 */
export function calendarSceneEffect(weather) {
  if (!weather || weather.category === 'fantasy') return '';
  const id = String(weather.id ?? '');
  if (/fog|mist/.test(id)) return 'fog';
  if (/leaves/.test(id)) return 'leaves';
  const type = weather.precipitation?.type ?? null;
  const falling = type ? Number(weather.precipitation?.intensity) || 0 : 0;
  if (!falling) return '';
  const wind = Number(weather.wind?.speed) || 0;
  if (type === 'snow') return falling >= 0.9 || wind >= 4 ? 'blizzard' : 'snow';
  if (type === 'hail') return falling >= 0.7 ? 'rainStorm' : 'rain';
  return falling >= 0.8 ? 'rainStorm' : 'rain';
}

/**
 * Calendaria's own changes to its weathers (its Weather Editor's, the `calendaria.weatherVisualOverrides` setting,
 * one entry per weather) with the FXMaster effect set to None for each of its weathers that Foundry's effects show, as
 * its Weather Editor would set it. What else the GM changed on a weather stays. The GM's own weathers are left alone:
 * Calendaria keeps theirs on the weather itself, and the GM changes them in its Weather Editor.
 * @param {object[]} presets   Calendaria's weathers
 * @param {object} [overrides] the setting as it stands
 * @returns {{overrides: object, changed: string[]}} the setting as it would be, and the weathers changed
 */
export function foundryWeatherOverrides(presets, overrides = {}) {
  const next = { ...(overrides ?? {}) };
  const changed = [];
  for (const preset of presets ?? []) {
    if (!preset?.id || preset.category === 'custom' || !calendarSceneEffect(preset)) continue;
    const own = next[preset.id];
    const fx = own?.fxPreset !== undefined ? own.fxPreset : (preset.fxPreset ?? null);
    if (!fx) continue;
    next[preset.id] = { ...(own ?? {}), fxPreset: null };
    changed.push(preset.id);
  }
  return { overrides: next, changed };
}
