import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseStatBlock } from "../module/helpers/stat-block.mjs";
import { SACADIA } from "../module/helpers/config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const pages = fs.readdirSync(path.join(ROOT, "src/gm-manual")).map((f) => read(`src/gm-manual/${f}`));

test("gm manual: its example stat block reads as the manual says: four abilities run, one is the GM's", () => {
  const block = /```\n(Name: Mire Tyrant[^]*?)```/.exec(read("src/gm-manual/03-building-an-enemy.md"))[1];
  const { update, armor, abilities } = parseStatBlock(block);
  assert.deepEqual(abilities.filter((a) => a.automated).map((a) => a.name), ["Maw", "Tail Sweep", "Bog Breath", "Grasping Vines"]);
  assert.deepEqual(abilities.filter((a) => !a.automated).map((a) => a.name), ["Amphibious"]);
  assert.deepEqual([armor, update["system.checkAdvantage.power"], update["system.immunities"]], [{ pd: 2 }, 2, ["prone", "fatigue"]]);
  const breath = abilities.find((a) => a.name === "Bog Breath");
  assert.deepEqual([breath.usage.per, breath.usage.requires.length, breath.activities[0].save.onSuccess, breath.range.type], ["combat", 1, "half", "area"]);
});

test("gm manual: the paste dialog's own example and one-line forms are read", () => {
  const help = read("templates/actor/parts/statblock-help.hbs").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const example = /sbh-example">([^]*?)<\/pre>/.exec(help)[1];
  assert.deepEqual(parseStatBlock(example).abilities.map((a) => a.automated), [true, true, true, false]);
  const forms = /<pre>(\+12 melee[^]*?)<\/pre>/.exec(help)[1].split("\n");
  for (const f of forms) assert.ok(parseStatBlock(`Abilities:\n- X (1AP): ${f}`).abilities[0].automated, f);
});

test("gm manual: the custom effects table lists exactly the keys the effect editor suggests", () => {
  const rows = [...read("src/gm-manual/05-custom-effects.md").matchAll(/^\| ([^|]+) \| `(system\.[^`]+)` \|$/gm)].map((m) => [m[2], m[1]]);
  assert.deepEqual(Object.fromEntries(rows), SACADIA.effectKeys);
});

test("gm manual: pages it sends you to exist", () => {
  const titles = new Set(pages.map((p) => /^# (.+)$/m.exec(p)[1]));
  for (const p of pages) for (const m of p.matchAll(/\(?(?:see |\()\*([A-Z][^*]+)\*/gi)) assert.ok(titles.has(m[1]) || m[1] === "The Breach", `"${m[1]}" in ${/^# (.+)$/m.exec(p)[1]}`);
  for (const t of ["Running the Game", "Building an Enemy", "Enemy Abilities", "Custom Effects", "Combats", "Maps, Traps and Zones", "Reusing and Sharing"]) assert.ok(titles.has(t), t);
});

test("gm manual: the Prep Check is documented, with the macro that opens it", () => {
  const combats = read("src/gm-manual/06-combats.md");
  assert.match(combats, /## The Prep Check/);
  assert.match(combats, /game\.sacadia\.prepCheck\(\)/);
});

test("the breach: What Runs Itself puts every demon's abilities on the right side", () => {
  const breach = JSON.parse(read("src/packs/adventures/651aa148f4a87cf6-the-breach.json"));
  const text = read("src/adventures/the-breach/journal/gm/08-what-runs-itself.md");
  const key = { "Wanabbul the Vast": "wanabbul", Grubnut: "grubnut", "Csenorras the Manyworm": "csenorras", "The Weaver's Daughter": "weavers_daughter", Weaverspool: "weaverspool" };
  // Passives whose rules are in the numbers (immunities, size, advantage) are described, not named.
  const inNumbers = new Set(["Trait Expertise", "Gigantic Beast", "Squirming Beast", "Swarm Beast", "Demon Resistances"]);
  for (const [name, k] of Object.entries(key)) {
    const section = text.split(/^## /m).find((s) => s.startsWith(`{{actor:${k}`));
    const rows = section.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| ---")).slice(1).map((l) => l.split(" | "));
    const [runs, yours] = [rows.map((r) => r[0]).join("\n"), rows.map((r) => r[1]).join("\n")];
    for (const i of breach.actors.find((a) => a.name === name).items.filter((x) => x.type === "ability" && !inNumbers.has(x.name))) {
      const short = i.name.replace(/ \(.*\)$/, "");
      const side = i.system.activities.length ? runs : yours;
      assert.ok(side.includes(`**${short}**`), `${name}: ${i.name} belongs under "${i.system.activities.length ? "Runs itself" : "Yours to run"}"`);
    }
  }
});
