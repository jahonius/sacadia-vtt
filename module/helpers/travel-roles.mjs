/**
 * Travel roles (rulebook v1.2 pp.288–292), as pure functions the Travel Ledger runs: who does what on the road, what
 * the pace does to each kind of check, and how a day's logged checks come out against the day's Check DC.
 *
 * The book logs each role's Talent Check once for a journey; this table rolls them once a day (owner's ruling,
 * 2026-12-17), so a day's checks are asked for, logged and resolved with that day.
 *
 * What a day's results do: Observe and Scout each add a hex to the sightlines (p.289); Forage that succeeds two days
 * running saves a food on the second (p.290); a Leader whose check meets the DC adds half their Proficiency, rounded
 * up, to every ally's check (p.290); Help gives its ally 1X advantage before they roll; Divine Fates rolls a D20 for
 * every 10 of its check, one of which replaces the D20 of one ally's check (p.289); a Fire Point adds the fire
 * keeper's Proficiency to an ally's check for the day (p.290). When the DC is revealed (Role Notes, p.292) the party
 * may double the day's supply for +1 to everyone's check, and anyone may drop what they were doing to add their
 * Proficiency to an ally's check, failing their own.
 */

/**
 * The roles. `talents`: what the book suggests for it, the first offered first (any Talent may be logged). `kind`: its
 * row of the Travel Roll Modifiers table (p.291). `roll: false`: the role makes no check. `sightlines`: hexes it adds.
 */
export const ROLES = {
  navigate: { talents: ['survival', 'tools', 'perception'], kind: 'navigate', icon: 'fa-compass', label: 'SACADIA.Travel.Role.Navigate' },
  observe: { talents: ['perception'], sightlines: 1, icon: 'fa-binoculars', label: 'SACADIA.Travel.Role.Observe' },
  scout: { talents: ['stealth'], kind: 'scouting', sightlines: 1, icon: 'fa-user-ninja', label: 'SACADIA.Travel.Role.Scout' },
  divine: { talents: ['religion'], kind: 'assist', icon: 'fa-hand-sparkles', label: 'SACADIA.Travel.Role.Divine' },
  forage: { talents: ['wilderness', 'survival'], kind: 'supply', icon: 'fa-seedling', label: 'SACADIA.Travel.Role.Forage' },
  maps: { talents: ['literary'], icon: 'fa-map', label: 'SACADIA.Travel.Role.Maps' },
  lead: { talents: ['socialgraces'], kind: 'assist', icon: 'fa-flag', label: 'SACADIA.Travel.Role.Lead' },
  help: { talents: [], roll: false, kind: 'assist', icon: 'fa-handshake-angle', label: 'SACADIA.Travel.Role.Help' },
  fire: { talents: [], roll: false, icon: 'fa-fire', label: 'SACADIA.Travel.Role.Fire' },
};

/** Travel Roll Modifiers (p.291): levels of advantage (negative: disadvantage) by kind of check and pace. */
export const PACE_ADVANTAGE = {
  navigate: { slow: 1, normal: 0, fast: -1 },
  scouting: { slow: 1, normal: 0, fast: -1 },
  assist: { slow: 0, normal: 0, fast: 0 },
  supply: { slow: 0, normal: -1, fast: -2 },
};

/** Whether a role makes a Talent Check. */
export const rolls = (role) => !!ROLES[role] && ROLES[role].roll !== false;

/** What the pace does to a role's check, in levels of advantage. */
export const paceAdvantage = (role, pace) => PACE_ADVANTAGE[ROLES[role]?.kind]?.[pace] ?? 0;

/** A Leader's bonus to their allies' checks: half their Proficiency, rounded up. */
export const leadBonus = (proficiency) => Math.ceil((Number(proficiency) || 0) / 2);

/** The D20s a Divine Fates check gives: one for every 10 rolled. */
export const fateDice = (total) => Math.max(0, Math.floor((Number(total) || 0) / 10));

/**
 * The advantage a member's check is rolled at, by source: the pace, and each ally whose role is to Help them.
 * @param {{id: string, role: string}} member
 * @param {Array<{id: string, name: string, role: string, helps?: string}>} party
 * @param {string} pace
 * @returns {Array<{key: string, n: number, name?: string}>} `key`: 'pace' or 'help' (with the helper's name).
 */
export function rollAdvantage(member, party, pace) {
  const out = [];
  const p = paceAdvantage(member.role, pace);
  if (p) out.push({ key: 'pace', n: p });
  for (const ally of party) if (ally.role === 'help' && ally.helps === member.id && ally.id !== member.id) out.push({ key: 'help', n: 1, name: ally.name });
  return out;
}

/**
 * A day's roles, resolved against its Check DC.
 * @param {object} o
 * @param {Array<{id: string, name: string, role: string, helps?: string, proficiency: number}>} o.party  Who travels,
 *   each with their role ('' for none) and, for Help, the ally they help.
 * @param {Object<string, {total: number, d20: number, fates?: number[]}>} [o.rolls]  The day's logged checks by member:
 *   the total, the D20 that counted in it, and a diviner's D20s.
 * @param {number} o.dc  The day's Check DC.
 * @param {object} [o.notes]  The day's Role Notes:
 *   `supply`: the party doubles its supply for +1 to every check;
 *   `hands`: `{ <member>: <ally> }`, a member who stops to help an ally (their own role fails);
 *   `fire`: `{ <ally>: n }`, Fire Points spent on an ally's check (as many as the keepers have);
 *   `fate`: `{ ally, die }`, the ally whose D20 the diviner replaces, and which of the diviner's D20s with.
 * @param {Object<string, number>} [o.firePoints]  Each fire keeper's Fire Points.
 * @param {number} [o.forageStreak]  How many days running Forage had succeeded before today.
 * @returns {{rows: object[], sightlines: number, foodSaved: number, forageStreak: number, doubled: boolean,
 *   fireSpent: Object<string, number>, navigated: boolean|null}}
 *   `rows`: one per member with a role: `{ id, name, role, rolled, raw, total, bonuses: [{key, value, name?}], success,
 *   failed: 'hand'|null, fates, waiting }` (`success` null for a role with nothing to pass: Help, Prep the Fire, a
 *   diviner; `waiting`: a check not logged yet). `navigated`: the best Navigate check met the DC (null: nobody navigates).
 */
export function resolveRoles({ party = [], rolls: logged = {}, dc = 0, notes = {}, firePoints = {}, forageStreak = 0 } = {}) {
  const byId = new Map(party.map((m) => [m.id, m]));
  const hands = Object.fromEntries(Object.entries(notes.hands ?? {}).filter(([from, to]) => byId.has(from) && byId.has(to) && from !== to && byId.get(from).role));
  // Fire Points: spent from the keepers in party order, never more than they have.
  const keepers = party.filter((m) => m.role === 'fire' && !(m.id in hands));
  const left = Object.fromEntries(keepers.map((k) => [k.id, Math.max(0, Math.floor(Number(firePoints[k.id]) || 0))]));
  const fireSpent = {};
  const fireFor = (allyId) => {
    let want = Math.max(0, Math.floor(Number(notes.fire?.[allyId]) || 0));
    let bonus = 0;
    for (const k of keepers) {
      const n = k.id === allyId ? 0 : Math.min(want, left[k.id]);
      if (!n) continue;
      left[k.id] -= n;
      fireSpent[k.id] = (fireSpent[k.id] ?? 0) + n;
      bonus += n * (Number(k.proficiency) || 0);
      want -= n;
    }
    return bonus;
  };
  // The diviner whose D20 replaces an ally's: the first with dice to give.
  const diviner = party.find((m) => m.role === 'divine' && !(m.id in hands) && logged[m.id]?.fates?.length);
  const fate = diviner && notes.fate && byId.has(notes.fate.ally) && notes.fate.ally !== diviner.id
    && Number.isInteger(notes.fate.die) && logged[diviner.id].fates[notes.fate.die] != null ? notes.fate : null;

  const rows = party.filter((m) => ROLES[m.role]).map((m) => {
    const rolled = rolls(m.role);
    const roll = rolled ? logged[m.id] ?? null : null;
    const row = { id: m.id, name: m.name, role: m.role, rolled, raw: roll?.total ?? null, total: null, bonuses: [], success: null,
      failed: m.id in hands ? 'hand' : null, fates: m.role === 'divine' ? (roll?.fates ?? []) : null, waiting: rolled && !roll && !(m.id in hands),
      helps: m.role === 'help' ? (m.helps ?? '') : '' };
    if (!rolled || !roll || row.failed) return row;
    if (fate?.ally === m.id) row.bonuses.push({ key: 'fate', value: logged[diviner.id].fates[fate.die] - (Number(roll.d20) || 0), name: diviner.name });
    if (notes.supply) row.bonuses.push({ key: 'supply', value: 1 });
    for (const [from, to] of Object.entries(hands)) if (to === m.id) row.bonuses.push({ key: 'hand', value: Number(byId.get(from).proficiency) || 0, name: byId.get(from).name });
    const fire = fireFor(m.id);
    if (fire) row.bonuses.push({ key: 'fire', value: fire });
    row.total = roll.total + row.bonuses.reduce((t, b) => t + b.value, 0);
    return row;
  });
  // Leaders: one whose check meets the DC adds half their Proficiency to every ally's. (Not to another leader's: a
  // leader's check only says whether they lead.)
  const leaders = rows.filter((r) => r.role === 'lead' && r.total != null && r.total >= dc);
  for (const r of rows) {
    if (r.total == null || r.role === 'lead') continue;
    for (const l of leaders) {
      const value = leadBonus(byId.get(l.id).proficiency);
      r.bonuses.push({ key: 'lead', value, name: l.name });
      r.total += value;
    }
  }
  for (const r of rows) {
    if (r.failed) r.success = false;
    else if (r.total != null && r.role !== 'divine') r.success = r.total >= dc;
  }
  const doing = (role) => rows.some((r) => r.role === role && !r.failed);
  const navigators = rows.filter((r) => r.role === 'navigate' && (r.total != null || r.failed));
  const foraged = rows.some((r) => r.role === 'forage' && r.success === true);
  const streak = foraged ? forageStreak + 1 : 0;
  return {
    rows,
    sightlines: Object.entries(ROLES).reduce((t, [k, role]) => t + (role.sightlines && doing(k) ? role.sightlines : 0), 0),
    // Two days running saves a food on the second; the count then starts again.
    foodSaved: foraged && streak % 2 === 0 ? 1 : 0,
    forageStreak: streak,
    doubled: !!notes.supply,
    fireSpent,
    navigated: navigators.length ? navigators.some((r) => r.success === true) : null,
  };
}
