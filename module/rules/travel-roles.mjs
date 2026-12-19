/**
 * Travel roles in a live world (helpers/travel-roles.mjs has the rules): who travels, the day's ask to the players,
 * the check each rolls on their own client, and the Gamemaster's client logging it in the journey
 * (`flags.sacadia.travel` on the scene; apps/travel-ledger.mjs keeps and resolves it).
 *
 * The ask is a chat card naming each hero's role, with a Roll button for its owners. When it arrives, the client of
 * whoever rolls for a hero (a connected player who owns it, else the Gamemaster) opens the check's prompt at once, so
 * nobody has to find the card. The check is the sheet's own Talent Check with the day's advantage on it (the pace,
 * an ally's Help); its card carries the result, and the active Gamemaster's client writes it to the journey.
 */
import { ROLES, fateDice, rollAdvantage, rolls } from '../helpers/travel-roles.mjs';
import { PACES } from '../helpers/travel.mjs';
import { cardHead, postRollCard } from '../helpers/chat-cards.mjs';

const loc = (k) => game.i18n.localize(k);
const fmt = (k, d) => game.i18n.format(k, d);
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));

/** The journey as stored on a scene (what's unset is the ledger's to default). */
const journey = (scene) => scene?.flags?.sacadia?.travel ?? {};

/** The day the journey is on. */
export const travelDayOf = (scene) => (journey(scene).log?.length ?? 0) + 1;

/**
 * Who travels: the heroes a player owns (or that everyone does, which `hasPlayerOwner` misses in a world with no
 * players yet); in a world where no hero is anyone's, every hero. By name.
 */
export function travellers() {
  const heroes = game.actors.filter((a) => a.type === 'character');
  const owned = heroes.filter((a) => a.hasPlayerOwner || a.ownership.default >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
  return (owned.length ? owned : heroes).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The Talents a hero may log for a role, as a list's options (`talent:<key>` or `specialty:<index>` → label): what the
 * book suggests first, with the hero's own specializations of them, then every other Talent and specialization.
 */
export function talentChoices(actor, role) {
  const suggested = ROLES[role]?.talents ?? [];
  const label = (key) => `${loc(CONFIG.SACADIA.talents[key].label)}${actor.system.talents?.[key]?.proficient ? '' : ` (${loc('SACADIA.Check.Untrained').toLowerCase()})`}`;
  const special = (actor.system.specialties ?? []).map((sp, idx) => ({ ...sp, idx })).filter((sp) => sp.name && CONFIG.SACADIA.talents[sp.talent]);
  const specialLabel = (sp) => `${loc(CONFIG.SACADIA.talents[sp.talent].label)}: ${sp.name}`;
  const out = {};
  for (const key of suggested) {
    if (!CONFIG.SACADIA.talents[key]) continue;
    out[`talent:${key}`] = label(key);
    for (const sp of special.filter((x) => x.talent === key)) out[`specialty:${sp.idx}`] = specialLabel(sp);
  }
  const rest = Object.keys(CONFIG.SACADIA.talents).filter((k) => !suggested.includes(k)).sort((a, b) => label(a).localeCompare(label(b)));
  for (const key of rest) {
    out[`talent:${key}`] = label(key);
    for (const sp of special.filter((x) => x.talent === key)) out[`specialty:${sp.idx}`] = specialLabel(sp);
  }
  return out;
}

/** The Talent a hero logs for a role when none is chosen: the first the book suggests that they have, else its first. */
export function defaultTalent(actor, role) {
  const suggested = (ROLES[role]?.talents ?? []).filter((k) => CONFIG.SACADIA.talents[k]);
  const key = suggested.find((k) => actor.system.talents?.[k]?.proficient) ?? suggested[0];
  return key ? `talent:${key}` : '';
}

/**
 * The party as the roles' rules see it: each traveller with their role, the Talent they log, the ally they Help and
 * their Proficiency. A stored Talent that's no longer among the hero's goes back to the role's own.
 */
export function partyOf(scene) {
  const roles = journey(scene).roles ?? {};
  return travellers().map((actor) => {
    const held = roles[actor.id] ?? {};
    const role = ROLES[held.role] ? held.role : '';
    const talent = rolls(role) ? (held.talent in talentChoices(actor, role) ? held.talent : defaultTalent(actor, role)) : '';
    return { id: actor.id, name: actor.name, img: actor.img, role, talent, helps: role === 'help' ? (held.helps ?? '') : '',
      proficiency: Number(actor.getRollData().proficiency) || 0 };
  });
}

/** What a logged Talent is called ("Survival", "Survival: Tracker"). */
export function talentLabel(actor, talent) {
  const [kind, key] = String(talent).split(':');
  if (kind === 'specialty') {
    const sp = actor?.system.specialties?.[Number(key)];
    return sp ? `${loc(CONFIG.SACADIA.talents[sp.talent]?.label ?? sp.talent)}: ${sp.name}` : '';
  }
  return CONFIG.SACADIA.talents[key] ? loc(CONFIG.SACADIA.talents[key].label) : '';
}

/** Who rolls for a hero: a connected player who owns it (the one whose character it is, first), else the active Gamemaster. */
export function rollerOf(actor) {
  const players = game.users.filter((u) => u.active && !u.isGM && actor.testUserPermission(u, 'OWNER'));
  return players.find((u) => u.character?.id === actor.id) ?? players[0] ?? game.users.activeGM ?? null;
}

/** The members whose check for the day isn't logged yet. */
export function waitingFor(scene) {
  const rolled = journey(scene).today?.rolls ?? {};
  const hands = journey(scene).today?.notes?.hands ?? {};
  return partyOf(scene).filter((m) => rolls(m.role) && !rolled[m.id] && !hands[m.id]);
}

/**
 * Ask for the day's checks (the Gamemaster's): a card naming each role, with a Roll button for each check still to log.
 * @returns {Promise<ChatMessage|null>} null when there is nothing to ask.
 */
export async function askTravelRolls(scene) {
  if (!game.user.isGM) return null;
  const party = partyOf(scene).filter((m) => m.role);
  const waiting = new Set(waitingFor(scene).map((m) => m.id));
  if (!waiting.size) { ui.notifications.info(loc(party.length ? 'SACADIA.Travel.Roles.AllLogged' : 'SACADIA.Travel.Roles.NoRoles')); return null; }
  const day = travelDayOf(scene);
  const name = (id) => party.find((m) => m.id === id)?.name ?? game.actors.get(id)?.name ?? '';
  const rows = party.map((m) => {
    const what = rolls(m.role) ? talentLabel(game.actors.get(m.id), m.talent)
      : (m.role === 'help' && m.helps ? fmt('SACADIA.Travel.Roles.Helping', { name: name(m.helps) }) : '');
    const button = waiting.has(m.id)
      ? ` <button type="button" class="travel-roll" data-action="travelRoll" data-scene="${scene.id}" data-day="${day}" data-actor="${m.id}"><i class="fa-solid fa-dice-d20"></i> ${loc('SACADIA.Travel.Roles.Roll')}</button>` : '';
    return `<li><span class="rest-label">${esc(m.name)}</span><span class="rest-value"><i class="fa-solid ${ROLES[m.role].icon}"></i> ${loc(ROLES[m.role].label)}`
      + `${what ? ` · ${esc(what)}` : ''}${button}</span></li>`;
  });
  const content = '<div class="sacadia chat-card rest-card travel-card travel-ask">'
    + cardHead({ icon: 'fa-solid fa-people-group', title: fmt('SACADIA.Travel.Roles.AskTitle', { n: day }), meta: [loc(PACES[journey(scene).pace ?? 'normal']?.label)] })
    + `<ul class="rest-list">${rows.join('')}</ul><p class="travel-ask-how">${loc('SACADIA.Travel.Roles.AskHow')}</p></div>`;
  return ChatMessage.create({ speaker: { alias: loc('SACADIA.Travel.Ledger') }, content,
    flags: { sacadia: { travelAsk: { scene: scene.id, day, actors: [...waiting] } } } });
}

/** Checks being rolled on this client (scene:day:actor), so the prompt and the card's button can't both roll one. */
const rolling = new Set();

/**
 * Roll a hero's check for the day on this client (its owner's): the sheet's Talent Check, with the pace's advantage
 * and their helpers' on it. A diviner's check then rolls its D20s (one for every 10).
 * @returns {Promise<{total: number, d20: number}|null>} null when it isn't theirs to roll, is logged already, or the
 *   prompt was closed.
 */
export async function rollTravelRole({ scene: sceneId, day, actor: actorId }) {
  const scene = game.scenes.get(sceneId);
  const actor = game.actors.get(actorId);
  if (!scene || !actor?.isOwner) return null;
  if (travelDayOf(scene) !== Number(day)) { ui.notifications.warn(loc('SACADIA.Travel.Roles.DayPassed')); return null; }
  const st = journey(scene);
  if (st.today?.rolls?.[actorId]) { ui.notifications.info(fmt('SACADIA.Travel.Roles.Logged', { name: actor.name })); return null; }
  const party = partyOf(scene);
  const me = party.find((m) => m.id === actorId);
  if (!me || !rolls(me.role)) return null;
  const key = `${sceneId}:${day}:${actorId}`;
  if (rolling.has(key)) return null;
  rolling.add(key);
  try {
    const pace = st.pace ?? 'normal';
    const standing = rollAdvantage(me, party, pace).map((a) => ({ n: a.n,
      label: a.key === 'help' ? fmt('SACADIA.Travel.Roles.HelpFrom', { name: a.name }) : fmt('SACADIA.Travel.Roles.PaceOn', { pace: loc(PACES[pace]?.label) }) }));
    const [kind, talent] = me.talent.split(':');
    const out = await actor.sheet.rollCheck(kind === 'specialty' ? 'specialty' : 'talent', talent, { standing,
      note: fmt('SACADIA.Travel.Roles.CardNote', { role: loc(ROLES[me.role].label), n: day }),
      flags: (roll) => ({ sacadia: { travelRoll: { scene: sceneId, day: Number(day), actor: actorId, total: roll.total, d20: roll.dice[0]?.total ?? 0 } } }) });
    if (!out) return null;
    const dice = me.role === 'divine' ? fateDice(out.total) : 0;
    if (dice) {
      const roll = await new Roll(`${dice}d20`).evaluate();
      await postRollCard({ actor, roll, icon: `fa-solid ${ROLES.divine.icon}`, title: loc(ROLES.divine.label), tag: loc('SACADIA.Travel.Roles.FatesTag'),
        meta: [fmt('SACADIA.Travel.Roles.FatesNote', { total: out.total, n: dice })],
        flags: { sacadia: { travelFates: { scene: sceneId, day: Number(day), actor: actorId, fates: roll.dice[0].results.map((r) => r.result) } } } });
    }
    return { total: out.total, d20: out.d20 };
  } finally { rolling.delete(key); }
}

/** The ask arrived (every client): whoever rolls for a hero on it gets that hero's prompt, one after another. */
export async function onTravelAsk(message) {
  const ask = message.flags?.sacadia?.travelAsk;
  if (!ask) return;
  for (const id of ask.actors ?? []) {
    const actor = game.actors.get(id);
    if (actor && rollerOf(actor) === game.user) await rollTravelRole({ scene: ask.scene, day: ask.day, actor: id });
  }
}

/** The ask card's Roll button: its hero's owners keep it until the check is logged; nobody else has it. */
export function bindTravelRoll(btn) {
  const { scene: sceneId, day, actor: actorId } = btn.dataset;
  const actor = game.actors.get(actorId);
  const scene = game.scenes.get(sceneId);
  if (!actor?.isOwner || !scene || travelDayOf(scene) !== Number(day) || journey(scene).today?.rolls?.[actorId]) { btn.remove(); return; }
  btn.addEventListener('click', async (event) => {
    event.preventDefault();
    if (await rollTravelRole({ scene: sceneId, day, actor: actorId })) btn.remove();
  });
}

/**
 * The journey changed (every client): the ask cards' buttons for checks now logged, or for a day gone by, go from
 * this client's chat log, so nobody presses one that has nothing left to roll.
 */
export function pruneTravelButtons(scene) {
  for (const btn of document.querySelectorAll(`[data-action="travelRoll"][data-scene="${scene.id}"]`)) {
    const { day, actor } = btn.dataset;
    if (travelDayOf(scene) !== Number(day) || journey(scene).today?.rolls?.[actor]) btn.remove();
  }
}

/**
 * A check's card arrived (the active Gamemaster's client): log it in the journey. The first check logged for a hero
 * stands (the ledger clears it to roll again); a card for another day, or from someone who doesn't own the hero, is
 * ignored.
 */
export function logTravelRoll(message) {
  const s = message.flags?.sacadia;
  if (!s?.travelRoll && !s?.travelFates) return logging;
  // One at a time, in the order the cards came: a diviner's D20s follow their check.
  logging = logging.then(() => logOne(message)).catch((err) => console.error('Sacadia | travel roll', err));
  return logging;
}

let logging = Promise.resolve();

async function logOne(message) {
  const s = message.flags.sacadia;
  const r = s.travelRoll ?? s.travelFates;
  const scene = game.scenes.get(r.scene);
  const actor = game.actors.get(r.actor);
  if (!scene || !actor || travelDayOf(scene) !== r.day) return;
  if (message.author && !actor.testUserPermission(message.author, 'OWNER')) return;
  const held = journey(scene).today?.rolls?.[r.actor];
  if (s.travelRoll) {
    if (held) return;
    await scene.update({ [`flags.sacadia.travel.today.rolls.${r.actor}`]: { total: Number(r.total) || 0, d20: Number(r.d20) || 0, fates: [] } });
  } else if (held && !held.fates?.length) {
    await scene.update({ [`flags.sacadia.travel.today.rolls.${r.actor}.fates`]: (r.fates ?? []).map(Number).filter(Number.isFinite) });
  }
}
