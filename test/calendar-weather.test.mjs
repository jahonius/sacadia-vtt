import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarSceneEffect, foundryWeatherOverrides } from "../module/helpers/calendar-weather.mjs";
import { SCENE_WEATHER } from "../module/helpers/travel.mjs";

// Calendaria 1.4.12's own weathers, as the server has them: id, category, wind speed, what falls and how hard, and the
// Foundry effect each should show ('' leaves it to FXMaster).
const PRESETS = [
  ["clear", "standard", 0, null, 0, ""], ["partly-cloudy", "standard", 1, null, 0, ""], ["cloudy", "standard", 1, null, 0, ""],
  ["overcast", "standard", 1, null, 0, ""], ["drizzle", "standard", 0, "drizzle", 0.2, "rain"], ["rain", "standard", 2, "rain", 0.6, "rain"],
  ["fog", "standard", 0, "drizzle", 0.1, "fog"], ["mist", "standard", 0, null, 0, "fog"], ["windy", "standard", 3, null, 0, ""],
  ["sunshower", "standard", 1, "rain", 0.3, "rain"], ["snow", "standard", 1, "snow", 0.5, "snow"], ["sleet", "standard", 2, "sleet", 0.5, "rain"],
  ["heat-wave", "standard", 0, null, 0, ""], ["thunderstorm", "severe", 4, "rain", 0.9, "rainStorm"], ["blizzard", "severe", 5, "snow", 1, "blizzard"],
  ["hail", "severe", 3, "hail", 0.7, "rainStorm"], ["tornado", "severe", 5, "rain", 0.8, "rainStorm"], ["hurricane", "severe", 5, "rain", 1, "rainStorm"],
  ["ice-storm", "severe", 4, "hail", 0.8, "rainStorm"], ["monsoon", "severe", 4, "rain", 1, "rainStorm"], ["ashfall", "environmental", 1, null, 0, ""],
  ["sandstorm", "environmental", 4, null, 0, ""], ["luminous-sky", "environmental", 0, null, 0, ""], ["sakura-bloom", "environmental", 1, null, 0, ""],
  ["autumn-leaves", "environmental", 1, null, 0, "leaves"], ["rolling-fog", "environmental", 0, null, 0, "fog"], ["wildfire-smoke", "environmental", 1, null, 0, ""],
  ["dust-devil", "environmental", 3, null, 0, ""], ["black-sun", "fantasy", 1, null, 0, ""], ["ley-surge", "fantasy", 2, null, 0, ""],
  ["aether-haze", "fantasy", 0, null, 0, ""], ["nullfront", "fantasy", 0, null, 0, ""], ["permafrost-surge", "fantasy", 3, "snow", 0.4, ""],
  ["gravewind", "fantasy", 3, null, 0, ""], ["veilfall", "fantasy", 1, "rain", 0.3, ""], ["arcane-winds", "fantasy", 2, null, 0, ""],
  ["acid-rain", "fantasy", 1, "rain", 0.6, ""], ["blood-rain", "fantasy", 1, "rain", 0.7, ""], ["meteor-shower", "fantasy", 0, null, 0, ""],
  ["spore-cloud", "fantasy", 0, null, 0, ""], ["divine-light", "fantasy", 0, null, 0, ""], ["plague-miasma", "fantasy", 0, null, 0, ""],
];
const preset = ([id, category, speed, type, intensity]) => ({ id, label: `CALENDARIA.Weather.${id}`, category, wind: { speed },
  precipitation: { type, intensity }, fxPreset: id === "clear" ? null : id });

test("calendarSceneEffect: Calendaria's weathers show with Foundry's own effect where it has one; the rest, and the fantasy ones, are FXMaster's", () => {
  assert.equal(PRESETS.length, 42, "all of Calendaria 1.4.12's weathers");
  for (const row of PRESETS) assert.equal(calendarSceneEffect(preset(row)), row[5], row[0]);
  for (const row of PRESETS) assert.ok(Object.hasOwn(SCENE_WEATHER, calendarSceneEffect(preset(row))), `${row[0]}: one of Foundry's effects, or none`);
  assert.equal(calendarSceneEffect(null), "", "no weather set");
  assert.equal(calendarSceneEffect({}), "");
});

test("calendarSceneEffect: a weather the GM made up shows by what falls and how hard it blows", () => {
  const custom = (precipitation, speed = 0, id = "x1") => ({ id, category: "custom", precipitation, wind: { speed } });
  assert.equal(calendarSceneEffect(custom({ type: "snow", intensity: 0.95 })), "blizzard", "the heaviest snow");
  assert.equal(calendarSceneEffect(custom({ type: "snow", intensity: 0.5 }, 4)), "blizzard", "snow in a gale");
  assert.equal(calendarSceneEffect(custom({ type: "snow", intensity: 0.5 }, 3)), "snow");
  assert.equal(calendarSceneEffect(custom({ type: "rain", intensity: 0.85 })), "rainStorm", "a downpour");
  assert.equal(calendarSceneEffect(custom({ type: "hail", intensity: 0.4 })), "rain", "light hail");
  assert.equal(calendarSceneEffect(custom({ type: "rain", intensity: 0 })), "", "rain that doesn't fall");
  assert.equal(calendarSceneEffect(custom({ type: null, intensity: 0.9 })), "", "nothing falling");
  assert.equal(calendarSceneEffect(custom({}, 0, "morning-mist")), "fog", "a mist by its name");
});

test("foundryWeatherOverrides: Calendaria's weathers that Foundry shows get no FXMaster effect; the rest, the GM's own, and what else the GM changed stay", () => {
  const presets = [...PRESETS.map(preset), { id: "brimstone", category: "custom", precipitation: { type: "rain", intensity: 0.9 }, fxPreset: "rain" }];
  const before = { rain: { label: "Rain of the Wall", color: "#336699" }, snow: { fxPreset: "" }, sandstorm: { fxPreset: "fog" }, hail: { fxPreset: "rain" } };
  const { overrides, changed } = foundryWeatherOverrides(presets, before);
  const shown = PRESETS.filter((r) => r[5]).map((r) => r[0]);
  assert.deepEqual(changed, shown.filter((id) => id !== "snow"), "every weather Foundry shows, but snow, already None");
  for (const id of changed) assert.equal(overrides[id].fxPreset, null, id);
  assert.deepEqual(overrides.rain, { label: "Rain of the Wall", color: "#336699", fxPreset: null }, "what else the GM changed stays");
  assert.deepEqual(overrides.hail, { fxPreset: null }, "an effect the GM chose is set to None too");
  assert.deepEqual(overrides.snow, { fxPreset: "" }, "already None");
  assert.deepEqual(overrides.sandstorm, { fxPreset: "fog" }, "FXMaster's weathers are left alone");
  assert.ok(!("brimstone" in overrides), "the GM's own weathers are theirs to change");
  assert.ok(!("clear" in overrides) && !("blood-rain" in overrides));
  assert.deepEqual(before.rain, { label: "Rain of the Wall", color: "#336699" }, "the setting as it stood isn't changed");
  assert.deepEqual(foundryWeatherOverrides(presets, overrides).changed, [], "done once, nothing more to do");
  assert.deepEqual(foundryWeatherOverrides([], undefined), { overrides: {}, changed: [] });
});
