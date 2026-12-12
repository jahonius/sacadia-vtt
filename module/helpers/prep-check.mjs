/**
 * The Prep Check (apps/prep-check.mjs opens it): reads a scene and lists what isn't ready to run, so nothing
 * catches the GM out mid-session. It only reads — it changes nothing. Pure (no Foundry globals), so it's
 * unit-tested; the app gathers the live scene into the shape `scanPrep` takes and renders what comes back.
 *
 * What it looks for:
 *   - players with no character assigned (they can't act);
 *   - tokens with no actor behind them (a blank stat block), but not the Travel Ledger's party marker, which needs none;
 *   - heroes not on the players' side, and enemies left with no side — the combat automation reads sides off
 *     token disposition (a neutral token is on neither side), so a wrong one quietly breaks targeting and traps. A
 *     neutral creature the players own is theirs to work (a ballista to crew), not an enemy;
 *   - attacks with no to-hit (they would roll at +0 — the very thing Paste Stat Block fixed), unless they always hit;
 *   - traps that roll a check but name no DC and have no caster to lend one (nothing to roll against);
 *   - empty traps that do nothing yet.
 * And, as a heads-up rather than a fault, the abilities the GM runs by hand (no activities — the "Yours to run"
 * side of What Runs Itself), and any creature sitting on the players' side (an ally, or a misplaced foe).
 */

/** Foundry's CONST.TOKEN_DISPOSITIONS, mirrored so this stays pure. Heroes sit on FRIENDLY, enemies on HOSTILE. */
export const DISPOSITIONS = { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
const DISPOSITION_LABEL = { '-2': 'Secret', '-1': 'Hostile', 0: 'Neutral', 1: 'Friendly' };
export const dispositionLabel = (d) => DISPOSITION_LABEL[d] ?? String(d);

/** An ability runs itself when it has at least one activity; otherwise it's the GM's to run (text only). */
const runsItself = (ability) => (ability.activities?.length ?? 0) > 0;
/** The attack activities whose to-hit is missing (null/undefined) — they would roll at +0. One that always hits needs none. */
const attacksMissingToHit = (ability) => (ability.activities ?? []).filter((a) => a.type === 'attack' && !a.autoHit && a.attack?.toHit == null);
/** A trap rolls a check when its effect names a trait to resist with. */
const trapHasCheck = (effect) => !!effect?.check?.trait;
/** A trap does something when it deals damage, rolls a check, or plants a status. */
const trapDoesSomething = (effect) => !!(effect?.damage || effect?.check?.trait || effect?.check?.damage || effect?.insideStatus);

/**
 * Scan a scene's gathered state for what isn't ready.
 * @param {object} scene
 * @param {Array<{name:string, disposition:number, actorId?:string, marker?:boolean,
 *   actor:({type:'character'|'npc', playerOwned?:boolean, abilities:Array<{name:string, tag?:string, activities?:object[]}>}|null)}>} scene.tokens
 * @param {Array<{name:string, traps:Array<{label:string, effect:object, hasCaster?:boolean}>}>} [scene.regions]
 * @param {Array<{name:string, hasCharacter:boolean}>} [scene.players]
 * @returns {{findings:Array<{id:string, severity:'warn'|'note', title:string, hint?:string, items:string[]}>,
 *   counts:{warn:number, note:number}, ok:boolean}}
 */
export function scanPrep({ tokens = [], regions = [], players = [] } = {}) {
  const findings = [];
  const add = (id, severity, title, items, hint) => { if (items.length) findings.push({ id, severity, title, items, ...(hint ? { hint } : {}) }); };

  // Players who can't act — no character to drive.
  add('no-hero', 'warn', 'Players with no character', players.filter((p) => !p.hasCharacter).map((p) => p.name),
    'Assign each a character: Players list → right-click → Player Configuration.');

  // Tokens standing in for nothing.
  add('no-actor', 'warn', 'Tokens with no actor', tokens.filter((t) => !t.actor && !t.marker).map((t) => t.name),
    'Delete the token, or point it at an actor.');

  // Sides. The automation reads them off disposition; a neutral token is on neither side.
  const placed = tokens.filter((t) => t.actor);
  add('hero-side', 'warn', "Heroes not on the players' side",
    placed.filter((t) => t.actor.type === 'character' && t.disposition !== DISPOSITIONS.FRIENDLY)
      .map((t) => `${t.name} (${dispositionLabel(t.disposition)})`),
    'A hero should be Friendly. Set it on the token (double-click → Disposition).');
  add('enemy-no-side', 'warn', 'Enemies with no side set',
    placed.filter((t) => t.actor.type === 'npc' && !t.actor.playerOwned && t.disposition === DISPOSITIONS.NEUTRAL).map((t) => t.name),
    'A Neutral creature counts as neither side — targeting and side-based traps skip it. Set it Hostile.');

  // Abilities, gathered once per stat block (mooks share one). Order of first appearance.
  const seen = new Set();
  const creatures = [];
  for (const t of placed) {
    if (t.actor.type !== 'npc') continue;
    const key = t.actorId ?? t.actor.name ?? t.name;
    if (seen.has(key)) continue;
    seen.add(key);
    creatures.push({ name: t.actor.name ?? t.name, abilities: t.actor.abilities ?? [] });
  }
  add('no-to-hit', 'warn', 'Attacks with no to-hit',
    creatures.flatMap((c) => c.abilities.filter((a) => attacksMissingToHit(a).length).map((a) => `${c.name} — ${a.name}`)),
    'They would roll at +0. Give the attack a to-hit, or rebuild the creature with Paste Stat Block.');

  // Traps.
  const traps = regions.flatMap((r) => (r.traps ?? []).map((tr) => ({ region: r.name, ...tr })));
  add('trap-no-dc', 'warn', 'Traps with a check but no DC',
    traps.filter((tr) => trapHasCheck(tr.effect) && tr.effect.dc == null && !tr.hasCaster)
      .map((tr) => `${tr.region} — ${tr.label || tr.region}`),
    "There's no DC to roll against and no caster to lend one. Set the trap's DC.");
  add('trap-empty', 'note', 'Traps that do nothing yet',
    traps.filter((tr) => !trapDoesSomething(tr.effect)).map((tr) => `${tr.region} — ${tr.label || tr.region}`),
    'Give it damage, a check, or a status in the trap editor.');

  // Heads-up, not faults.
  add('on-players-side', 'note', "Creatures on the players' side",
    placed.filter((t) => t.actor.type === 'npc' && t.disposition === DISPOSITIONS.FRIENDLY).map((t) => t.name),
    'An ally, or an enemy on the wrong side — check each.');
  add('text-only', 'note', 'Abilities you run by hand',
    creatures.flatMap((c) => c.abilities.filter((a) => !runsItself(a)).map((a) => `${c.name} — ${a.name}${a.tag && a.tag !== 'action' ? ` (${a.tag})` : ''}`)),
    "The system posts their text and spends their cost; the effect is yours. This is the \"Yours to run\" list.");

  const counts = { warn: findings.filter((f) => f.severity === 'warn').reduce((n, f) => n + f.items.length, 0),
    note: findings.filter((f) => f.severity === 'note').reduce((n, f) => n + f.items.length, 0) };
  return { findings, counts, ok: counts.warn === 0 };
}

/** A plain-text report of a scan, for the clipboard or the Prep Tracker. */
export function prepReportText(scene, result) {
  const { findings, ok } = result;
  const lines = [`Prep Check — ${scene?.name ?? 'scene'}`];
  if (ok && !findings.length) lines.push('Nothing flagged. Ready to run.');
  else if (ok) lines.push('No problems; a few things to know:');
  for (const f of findings) {
    lines.push('', `${f.severity === 'warn' ? '[!]' : '[i]'} ${f.title}`);
    for (const item of f.items) lines.push(`  - ${item}`);
  }
  return lines.join('\n');
}
