/**
 * Ask for a check: who the Gamemaster's called-for Trait Check is offered to, and what it asks. Pure: creatures are
 * keys (token UUIDs); the caller reads the canvas, asks, and posts the card.
 */

const uniq = (keys) => [...new Set((keys ?? []).filter(Boolean))];

/**
 * Who is offered the check, and who starts ticked. The GM's targets roll if there are any; else the tokens they have
 * selected; else the party. One selected creature no player owns, with others targeted, is whoever the check is against
 * (an enemy's ability the sheet doesn't roll): its Check DC is the number, and it doesn't roll.
 * @param {object} o
 * @param {string[]} [o.heroes]      the players' characters on the scene
 * @param {string[]} [o.targets]     the GM's targets
 * @param {string[]} [o.controlled]  the tokens the GM has selected
 * @param {string[]} [o.npcs]        of `controlled`, the creatures no player owns
 * @returns {{list:string[], checked:string[], against:string}}
 */
export function checkRoster({ heroes = [], targets = [], controlled = [], npcs = [] } = {}) {
  const t = uniq(targets);
  const c = uniq(controlled);
  const lone = c.length === 1 && npcs.includes(c[0]) ? c[0] : '';
  const against = lone && t.length && !t.includes(lone) ? lone : '';
  const checked = t.length ? t : (c.length ? c : uniq(heroes));
  return { list: uniq([...heroes, ...t, ...c.filter((k) => k !== against)]), checked, against };
}

/**
 * What the dialog (or a macro) asked for, made safe to post. Unknown Traits, conditions and damage types are dropped;
 * numbers are whole and in range. `ok` is false when there is nothing to roll (no Trait, or nobody to roll it).
 * @param {object} raw
 * @param {object} lists  the keys the system knows: `{ traits, conditions, simple, damageTypes }` (arrays)
 */
export function checkRequest(raw = {}, { traits = [], conditions = [], simple = [], damageTypes = [] } = {}) {
  const whole = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const trait = traits.includes(raw.trait) ? raw.trait : '';
  const who = uniq(Array.isArray(raw.who) ? raw.who : []);
  const against = typeof raw.against === 'string' && !who.includes(raw.against) ? raw.against : '';
  const condition = [...conditions, ...simple].includes(raw.condition) ? raw.condition : '';
  const damage = String(raw.damage ?? '').trim();
  return {
    ok: !!trait && who.length > 0,
    what: String(raw.what ?? '').trim().slice(0, 120),
    trait, who, against,
    dc: whole(raw.dc, 1, 99, 10),
    condition,
    // A condition with no levels (Prone, Blinded) is had or not.
    level: condition ? (simple.includes(condition) ? 1 : whole(raw.level, 1, 10, 1)) : 0,
    damage,
    damageType: damage && damageTypes.includes(raw.damageType) ? raw.damageType : '',
    half: !!damage && !!raw.half,
    showDc: !!raw.showDc,
  };
}
