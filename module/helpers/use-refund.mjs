/**
 * What the turn log's Undo gives back besides AP and limbs: what a use took from its user's own sheet. A snapshot is
 * taken before the use pays and another once it is done; the difference rides the use's row in the turn log, and Undo
 * puts it back. What the use did to anyone else (damage, conditions, effects, AP given away) is not here: those have
 * their own controls on the GM's notes.
 *
 * Pure: plain objects in, plain objects out.
 */

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The values a use can spend, read off an actor.
 * @param {object} o
 * @param {Record<string,{value:number}>} [o.pools]  signature pools (Call Points, Trickshots, …)
 * @param {number} [o.lore]         Lore Points
 * @param {object} [o.uses]         once-per counts: `{ turn|combat|rest: { <ability>: number | string[] } }`
 * @param {string[]} [o.armed]      armed Boosts
 * @param {string[]} [o.boostsUsed] once-a-turn Boosts used this turn
 */
export function ownSnapshot({ pools = {}, lore = 0, uses = {}, armed = [], boostsUsed = [] } = {}) {
  return {
    pools: Object.fromEntries(Object.entries(pools ?? {}).map(([k, p]) => [k, Number(p?.value) || 0])),
    lore: Number(lore) || 0,
    uses: JSON.parse(JSON.stringify(isObject(uses) ? uses : {})),
    armed: [...(armed ?? [])],
    boostsUsed: [...(boostsUsed ?? [])],
  };
}

/**
 * What a use spent, from the snapshots either side of it; null when it spent nothing of this kind.
 * @returns {{pools?: Record<string,number>, lore?: number, uses?: Array<{per:string, id:string, before:*}>,
 *   boosts?: string[], boostsUsed?: string[]}|null}
 *   `uses[].before` is the count as it stood (null: there was none). `boosts`: armed Boosts the use consumed.
 */
export function useRefund(before, after) {
  if (!before || !after) return null;
  const out = {};
  const pools = Object.entries(before.pools ?? {}).map(([k, v]) => [k, v - (after.pools?.[k] ?? 0)]).filter(([, n]) => n > 0);
  if (pools.length) out.pools = Object.fromEntries(pools);
  if (before.lore - after.lore > 0) out.lore = before.lore - after.lore;
  const uses = [];
  for (const [per, counts] of Object.entries(after.uses ?? {})) {
    if (!isObject(counts)) continue;
    for (const [id, now] of Object.entries(counts)) {
      const was = before.uses?.[per]?.[id];
      if (!same(was, now)) uses.push({ per, id, before: was ?? null });
    }
  }
  if (uses.length) out.uses = uses;
  const boosts = (before.armed ?? []).filter((id) => !(after.armed ?? []).includes(id));
  if (boosts.length) out.boosts = boosts;
  const used = (after.boostsUsed ?? []).filter((id) => !(before.boostsUsed ?? []).includes(id));
  if (used.length) out.boostsUsed = used;
  return Object.keys(out).length ? out : null;
}

/**
 * Put a refund back, given the sheet as it stands now. Points never go over their maximum; a count goes back to what it
 * was; a consumed Boost is armed again.
 * @param {object|null} refund  from `useRefund`
 * @param {object} now
 * @param {Record<string,{value:number,max:number}>} [now.pools]
 * @param {{value:number,max:number}} [now.lore]
 * @param {string[]} [now.armed]
 * @param {string[]} [now.boostsUsed]
 * @returns {{set: Record<string,*>, unset: string[]}}  paths to write, and flag paths to remove
 */
export function refundUpdate(refund, { pools = {}, lore = null, armed = [], boostsUsed = [] } = {}) {
  const set = {};
  const unset = [];
  if (!isObject(refund)) return { set, unset };
  for (const [k, n] of Object.entries(refund.pools ?? {})) {
    const p = pools?.[k];
    if (!p || !(n > 0)) continue;
    const cap = Number.isFinite(p.max) ? p.max : Infinity;
    set[`system.classPools.${k}.value`] = Math.min(cap, (Number(p.value) || 0) + n);
  }
  if (refund.lore > 0 && lore) {
    const cap = Number.isFinite(lore.max) ? lore.max : Infinity;
    set['system.lorePoints.value'] = Math.min(cap, (Number(lore.value) || 0) + refund.lore);
  }
  for (const u of refund.uses ?? []) {
    if (!u?.per || !u?.id) continue;
    if (u.before == null) unset.push(`flags.sacadia.uses.${u.per}.${u.id}`);
    else set[`flags.sacadia.uses.${u.per}.${u.id}`] = u.before;
  }
  const back = (refund.boosts ?? []).filter((id) => !(armed ?? []).includes(id));
  if (back.length) set['system.armedBoosts'] = [...(armed ?? []), ...back];
  const used = (refund.boostsUsed ?? []);
  if (used.length && (boostsUsed ?? []).some((id) => used.includes(id))) set['system.boostsUsed'] = (boostsUsed ?? []).filter((id) => !used.includes(id));
  return { set, unset };
}

/** A turn-log row, copied whole (the log is rewritten on every change, and each row keeps what its use spent). */
export const logEntry = (e) => ({ label: e.label, key: e.key, choice: e.choice, ap: e.ap, spent: e.spent, exhausted: [...(e.exhausted ?? [])],
  refund: isObject(e.refund) ? JSON.parse(JSON.stringify(e.refund)) : {}, auto: !!e.auto });
