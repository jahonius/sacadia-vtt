/**
 * Reading a pasted stat block (the NPC sheet's Paste Stat Block): the creature's numbers, and each ability as what the
 * system can run — an attack, a check the target makes, the conditions either gives, how often it can be used — with the
 * full text kept as its description. What isn't recognized stays text, and `summary` says so, so the GM knows which
 * abilities run themselves and which are theirs to run.
 *
 * Forgiving on purpose: any order, any case, the short form ("+12 melee attack vs PD, 2d10+5 piercing") or a printed
 * stat block's sentences ("+12 to-hit against PD. Deal 2D10+5 Piercing on a hit."). Pure (no Foundry globals), so it's
 * unit-tested; the sheet does the updates. The format is documented in the GM Manual and the dialog's help.
 */

const TRAITS = ['power', 'finesse', 'wiles', 'courage', 'fate'];
const DEFENSES = ['ad', 'pd', 'td', 'md', 'dr'];
const SIZES = ['minuscule', 'tiny', 'small', 'medium', 'large', 'huge', 'gigantic', 'colossal'];
const TYPES = { 'great beast': 'greatBeast', beast: 'beast', 'awoken flora': 'awokenFlora', 'folk fae': 'folkFae', 'wild fae': 'wildFae',
  fontmade: 'fontmade', undead: 'undead', demon: 'demon', humanoid: 'humanoid' };
const CATEGORY_TRAIT = { melee: 'power', ranged: 'finesse', magic: 'wiles' };
const TAGS = { passive: 'passive', reaction: 'reaction', boost: 'boost', focus: 'focus', action: 'action' };
const LIMBS = [[/\b(?:two|both)[ -]?(?:arms?|hands?)\b/i, 'twoArm'], [/\b(?:one[ -]?)?(?:arm|hand)\b/i, 'oneArm'], [/\bbody\b/i, 'body'],
  [/\b(?:mind|head)\b/i, 'mind'], [/\blegs?\b/i, 'leg'], [/\bfocus\b/i, 'focus']];
/** Conditions with levels, and states a creature is in or not, by every word a stat block uses for them. */
const LEVELED = { nausea: 'nausea', pin: 'pinned', pinned: 'pinned', paralysis: 'paralysis', corroded: 'corroded', debilitated: 'debilitated',
  pulled: 'pulled', hemorrhage: 'hemorrhage', delirium: 'delirium', jinxed: 'jinxed', jinx: 'jinxed', slowed: 'slowed', slow: 'slowed',
  silenced: 'silenced', silence: 'silenced', sting: 'sting', fatigue: 'fatigue', frenzy: 'frenzy', panic: 'panic', taunt: 'taunt',
  fumbled: 'fumbled', fumble: 'fumbled', rended: 'rended', rend: 'rended' };
const STATES = { prone: 'prone', blinded: 'blinded', dragged: 'dragged', surprised: 'surprised', unconscious: 'unconscious' };
const COND = Object.keys(LEVELED).sort((a, b) => b.length - a.length).join('|');
const STATE = Object.keys(STATES).join('|');
/** Words that can follow damage dice without being a damage type. */
const NOT_A_TYPE = new Set(['damage', 'on', 'to', 'and', 'the', 'a', 'an', 'hit', 'vs', 'against', 'if', 'or', 'points', 'half', 'each', 'per', 'ft']);

const AMOUNT = String.raw`\d+d\d+(?:\s*\+\s*\d+)?|\d+`;

/** "2D10+5 Piercing" → one damage part (a formula and its type). */
function damageIn(text) {
  const m = /(\d+)\s*d\s*(\d+)(?:\s*\+\s*(\d+))?(?:[\s,]+([a-z][a-z-]*))?/i.exec(text);
  if (!m) return null;
  const type = m[4] && !NOT_A_TYPE.has(m[4].toLowerCase()) ? m[4].toLowerCase() : '';
  return { count: '', denomination: null, formula: `${m[1]}d${m[2]}${m[3] ? `+${m[3]}` : ''}`, trait: '', type };
}

/** The conditions a sentence gives: `{inflict, choice}` — choice when it's "either A or B". */
function conditionsIn(text) {
  const found = [];
  const add = (condition, amount) => { if (!found.some((f) => f.condition === condition)) found.push({ condition, amount: String(amount ?? '1').replace(/\s+/g, '') }); };
  // "4 levels of either Delirium or Nausea": the one using it picks.
  const either = new RegExp(String.raw`(${AMOUNT})\s+(?:levels?\s+of\s+)?(?:either\s+)?(${COND})\s+or\s+(${COND})\b`, 'i').exec(text);
  if (either) return { inflict: [{ condition: '@choice', amount: either[1].replace(/\s+/g, '') }], choice: [LEVELED[either[2].toLowerCase()], LEVELED[either[3].toLowerCase()]] };
  for (const m of text.matchAll(new RegExp(String.raw`(${AMOUNT})\s+(?:levels?\s+of\s+)?(${COND})\b`, 'gi'))) add(LEVELED[m[2].toLowerCase()], m[1]);
  for (const m of text.matchAll(new RegExp(String.raw`\b(${COND})\s+(${AMOUNT})\b`, 'gi'))) add(LEVELED[m[1].toLowerCase()], m[2]);
  for (const m of text.matchAll(new RegExp(String.raw`\b(${STATE})\b`, 'gi'))) add(STATES[m[1].toLowerCase()], 1);
  return { inflict: found, choice: null };
}

/** "one level of Pin" → "1 level of Pin"; a to-hit's "1D20+8" → "+8 to-hit", so it isn't read as damage. */
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
const normalize = (text) => text.replace(new RegExp(`\\b(${NUMBERS.join('|')})(?=\\s+levels?\\b)`, 'gi'), (w) => NUMBERS.indexOf(w.toLowerCase()))
  .replace(/\b(?:to[- ]?hit:?\s+)?1d20\s*([+-]\s*\d+)/gi, '$1 to-hit');

const sentences = (text) => text.split(/(?<=[.;!?])\s+/).filter(Boolean);

/**
 * One ability's line → its data and a one-line summary of what will run.
 * @param {string} name
 * @param {string} tags  what was in the brackets after the name ("1AP, mind")
 * @param {string} description
 */
export function parseAbility(name, tags, description) {
  const text = normalize(description);
  const tagWord = Object.keys(TAGS).find((t) => new RegExp(`\\b${t}\\b`, 'i').test(tags.replace(/\bfocus limb\b/i, '')));
  const apM = /(\d+)\s*ap\b/i.exec(tags);
  const tag = tagWord && !(tagWord === 'focus' && apM && /,/.test(tags) && !/^\s*focus/i.test(tags)) ? TAGS[tagWord] : 'action';
  const limb = LIMBS.find(([re]) => re.test(tags))?.[1];
  const ability = { name, tag, ap: apM ? Number(apM[1]) : (['action', 'focus'].includes(tag) ? 1 : 0), limbs: limb ? [limb] : [],
    description, range: { value: null, type: '' }, activities: [], choice: null, usage: null };
  const said = [];

  // An attack: it names a defense, and says it's an attack (or gives a to-hit).
  const vs = /\b(?:vs\.?|against)\s*(?:their\s+|its\s+|the target'?s\s+)?(ad|pd|td|md)\b/i.exec(text);
  const toHit = /([+-]\s*\d+)\s*(?:to[- ]?hit|(?:melee|ranged|magic)\b|attack\b)/i.exec(text) ?? /to[- ]?hit\s*:?\s*([+-]\s*\d+)/i.exec(text);
  let attack = null;
  if (vs && (toHit || /\b(?:atk|attack)\b/i.test(text))) {
    const feet = Number(/(\d+)\s*(?:ft|feet)\b/i.exec(text)?.[1] ?? 0);
    const category = (/\b(melee|ranged|magic)\b/i.exec(text)?.[1] ?? (/md/i.test(vs[1]) ? 'magic' : (feet > 20 ? 'ranged' : 'melee'))).toLowerCase();
    const damage = damageIn(text);
    attack = { type: 'attack', label: '', attack: { category, trait: CATEGORY_TRAIT[category], defense: vs[1].toLowerCase(),
      toHit: toHit ? Number(toHit[1].replace(/\s+/g, '')) : null }, damage: damage ? [damage] : [], noDamage: !damage, inflict: [] };
    ability.activities.push(attack);
    said.push(`attack ${toHit ? toHit[1].replace(/\s+/g, '') : `1D20+${CATEGORY_TRAIT[category]}`} vs ${vs[1].toUpperCase()}${damage ? `, ${damage.formula} ${damage.type}`.trimEnd() : ', no damage'}`);
  }

  // A check the target makes, and what a failure gives: the first sentence that says both.
  const checkRe = new RegExp(`\\b(${TRAITS.join('|')})\\s+(?:trait\\s+)?(?:checks?|saves?)\\b`, 'i');
  for (const s of sentences(text)) {
    const check = checkRe.exec(s);
    const { inflict, choice } = conditionsIn(s);
    // Damage counts as the check's only when there's no attack it belongs to.
    const damage = check && !attack ? damageIn(s) : null;
    if (!check && !(attack && inflict.length)) continue;
    if (!inflict.length && !damage) continue;
    const trait = check?.[1].toLowerCase() ?? '';
    const stacks = /\b(?:even if|in addition to|on top of)\b/i.test(text);
    const gives = inflict.map((i) => `${i.condition === '@choice' ? choice.join(' or ') : i.condition}${i.condition in STATES ? '' : ` ${i.amount}`}`).join(', ');
    if (choice) ability.choice = choice;
    if (attack) {
      attack.inflict = inflict.map((i) => ({ ...i, saveNegate: trait, stacks }));
      said.push(`on a hit ${gives}${trait ? ` (${trait} check resists)` : ''}`);
    } else {
      const half = /\bhalf\b(?:\s+(?:as much|that|the|damage|of it))*\s+(?:on|if|with)\b/i.test(text);
      const dc = /\bdc\s*(\d+)/i.exec(s);
      // "Each enemy within 10ft …": only the creatures on the other side roll, whoever else is targeted ("ally or enemy": all).
      const enemies = /\benem(?:y|ies)\b/i.test(s) && !/\b(?:all(?:y|ies)|friends?)\s*(?:,|or|and)\s*(?:an?\s+)?enem|\benem(?:y|ies)\s*(?:,|or|and)\s*(?:an?\s+)?(?:all(?:y|ies)|friends?)\b/i.test(s);
      ability.activities.push({ type: 'save', label: '', save: { trait, dc: dc ? Number(dc[1]) : null, onSuccess: half ? 'half' : 'none', ...(enemies ? { who: 'hostile' } : {}) },
        damage: damage ? [damage] : [], inflict: inflict.map((i) => ({ ...i, stacks })) });
      said.push(`${dc ? `DC ${dc[1]} ` : ''}${trait} check${enemies ? ' (enemies only)' : ''} or ${[damage ? `${damage.formula} ${damage.type || 'damage'}` : '', gives].filter(Boolean).join(' and ')}${half ? ' (half on a success)' : ''}`);
    }
    break;
  }

  // Range: the first distance in the text.
  const ft = /(\d+)\s*(?:ft|feet)\b/i.exec(text);
  if (ft) {
    const area = /\b(?:all|every|each)\s+(?:\w+\s+){0,2}(?:creatures?|enem(?:y|ies)|targets?)\b|\barea\b/i.test(text);
    ability.range = { value: Number(ft[1]), type: area ? 'area' : (attack?.attack.category === 'melee' ? 'melee' : 'ranged') };
  }

  // How often, and only when.
  if (!['passive'].includes(tag)) {
    const per = /\bonce\s+(?:(?:per|a|each|in|every)\s+)?(?:the\s+)?(turn|round|combat|fight|quick rest|rest)\b/i.exec(text);
    const below = sentences(text).some((s) => /\b(?:below|under|less than)\s+half\b/i.test(s) && /\b(?:only|can(?:not|'t))\b/i.test(s));
    // "Only once per unique target", "you may not use it on that creature again".
    const perTarget = /\bonce\s+(?:per|on each|against each)\s+(?:\w+\s+)?(?:target|creature)\b|\b(?:may not|cannot|can't)\b[^.]*\b(?:that creature|them|target)\s+again\b/i.test(text);
    if (per || below || perTarget) {
      const key = perTarget ? 'combat' : per ? { turn: 'turn', round: 'turn', combat: 'combat', fight: 'combat', 'quick rest': 'rest', rest: 'rest' }[per[1].toLowerCase()] : '';
      ability.usage = { per: key, max: 1, perTarget, requires: below ? [{ atom: 'self:hp-below-half' }] : [], requiresLabel: below ? 'Only below half Health' : '' };
      said.push([perTarget ? 'once per target each combat' : per ? `once per ${key === 'rest' ? 'quick rest' : key}` : '', below ? 'only below half Health' : ''].filter(Boolean).join(', '));
    }
  }
  ability.automated = ability.activities.length > 0;
  ability.summary = said.join('; ');
  return ability;
}

/**
 * A whole pasted block.
 * @param {string} block
 * @returns {{name: string|null, update: object, armor: object|null, abilities: object[]}} `update` holds actor fields
 *   (dot paths), `armor` the defenses a rendable hide gives, if any
 */
export function parseStatBlock(block) {
  const headerLines = [];
  const abilityLines = [];
  let inAbilities = false;
  for (const raw of String(block ?? '').replace(/[−–]/g, '-').split(/\r?\n/)) {
    if (/^\s*(abilities|actions|traits|features)\s*:?\s*$/i.test(raw)) { inAbilities = true; continue; }
    (inAbilities ? abilityLines : headerLines).push(raw);
  }
  // Lists that could hold other keywords ("Immune Pin, Prone") are read first and taken out.
  const line = (re) => {
    const i = headerLines.findIndex((l) => re.test(l));
    return i < 0 ? null : headerLines.splice(i, 1)[0].replace(re, '').trim();
  };
  const name = line(/^\s*name\s*[:-]\s*/i);
  const role = line(/^\s*role\s*[:-]?\s+/i);
  const immune = line(/^\s*(?:condition\s+)?immun(?:e|ities|ity)(?:\s+to)?\s*[:-]?\s+/i);
  const resist = line(/^\s*(?:damage\s+)?resist(?:s|ances?|ant)?(?:\s+to)?\s*[:-]?\s+/i);
  const header = headerLines.join('\n');
  const num = (re) => { const m = re.exec(header); return m ? Number(m[1]) : null; };

  const update = {};
  const hp = num(/\b(?:hp|health)\b\s*[:=]?\s*(\d+)/i);
  const ap = num(/\bap\b\s*[:=]?\s*(\d+)/i) ?? num(/\b(\d+)\s*ap\b/i);
  if (hp != null) { update['system.health.max'] = hp; update['system.health.value'] = hp; }
  if (ap != null) { update['system.ap.max'] = ap; update['system.ap.value'] = ap; }
  const set = (path, v) => { if (v != null) update[path] = v; };
  set('system.checkDc', num(/\b(?:check\s*dc|dc)\b\s*[:=]?\s*(\d+)/i));
  set('system.cr', num(/\b(?:cr|level)\b\s*[:=]?\s*(\d+)/i));
  set('system.speed', num(/\b(?:speed|move)\b\s*[:=]?\s*(\d+)/i));
  // "PD 19(3)": 19, of which 3 is armor that can be rended.
  const rend = {};
  for (const def of DEFENSES) {
    const m = new RegExp(`\\b${def}\\b\\s*[:=]?\\s*(\\d+)(?:\\s*\\(\\s*(\\d+)\\s*\\))?`, 'i').exec(header);
    if (!m) continue;
    update[`system.defenses.${def}`] = Number(m[1]);
    if (m[2]) rend[def] = Number(m[2]);
  }
  // "Power +8 (3X)": the check modifier, and the advantage its checks roll with.
  for (const t of TRAITS) {
    const m = new RegExp(`\\b${t}\\b\\s*[:=]?\\s*([+-]?\\s*\\d+)(?:\\s*[,(]?\\s*(\\d)\\s*x\\b)?`, 'i').exec(header);
    if (!m) continue;
    update[`system.stats.${t}.value`] = Number(m[1].replace(/\s+/g, ''));
    if (m[2]) update[`system.checkAdvantage.${t}`] = Number(m[2]);
  }
  const size = SIZES.find((s) => new RegExp(`\\b${s}\\b`, 'i').test(header));
  if (size) update['system.size'] = size;
  const type = Object.keys(TYPES).find((t) => new RegExp(`\\b${t}s?\\b`, 'i').test(header));
  if (type) update['system.creatureType'] = TYPES[type];
  if (role) update['system.role'] = role;
  if (resist) update['system.resistances'] = resist;
  if (immune) {
    const keys = [...immune.toLowerCase().matchAll(new RegExp(`\\b(${COND}|${STATE})\\b`, 'g'))].map((m) => LEVELED[m[1]] ?? STATES[m[1]]);
    if (keys.length) update['system.immunities'] = [...new Set(keys)];
  }

  // Abilities: a bulleted, named or bracketed line starts one; a bare line continues the one above.
  const entries = [];
  for (const raw of abilityLines) {
    const l = raw.trim();
    if (!l) continue;
    const m = /^(?:[-*•]\s*)?([^:(]{1,60}?)\s*(?:\(([^)]*)\))?\s*:\s*(.*)$/.exec(l);
    const bulleted = /^[-*•]/.test(l);
    if (m || bulleted || !entries.length) {
      const bare = l.replace(/^[-*•]\s*/, '');
      const b = /^([^(]*?)\s*\(([^)]*)\)\s*(.*)$/.exec(bare);
      entries.push(m ? { name: m[1].trim(), tags: m[2] ?? '', text: m[3].trim() } : { name: (b?.[1] || bare).trim(), tags: b?.[2] ?? '', text: b?.[3]?.trim() ?? '' });
    } else {
      const last = entries.at(-1);
      last.text = last.text ? `${last.text} ${l}` : l;
    }
  }
  return { name: name || null, update, armor: Object.keys(rend).length ? rend : null, abilities: entries.map((e) => parseAbility(e.name, e.tags, e.text)) };
}
