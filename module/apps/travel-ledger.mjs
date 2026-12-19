/**
 * The Travel Ledger: Sacadia's travel rules (helpers/travel.mjs) run by the GM a day at a time. Its journey lives on the
 * scene (`flags.sacadia.travel`): the route (an Indy Route route on the scene), the party's token, the method of travel,
 * the pace and the supply; then each day's road, weather, terrain and Check DC, and the log of days.
 *
 * Travelling a day works out the hexes and the supply eaten, moves the party that far along the route and posts the day to
 * chat. With Indy Route active, the day's leg is drawn as an animated route the party token rides, then kept on the map as
 * a tile (the live line is cleared, so nothing lingers on other scenes). Without it, the token just moves. The route is
 * read from the scene's flags, so a route drawn with Indy Route still works if the module is off.
 *
 * The journey ends where the route does. The day the party gets there, a second card says so (and names the scene to
 * open next, with a button for the GM, when the ledger has one set); after that Travel Day does nothing, where it used
 * to log a "stuck" day that ate supply and moved the clock.
 *
 * Where the map's hexes have a Terrain (City Building's property, painted with its paint tool), the ledger reads it along
 * the route instead of asking: the day is slowed by the slowest terrain the party enters, a hex at a time
 * (helpers/travel.mjs hexesThrough), and stops at the edge of what it has no day left for. The GM can switch that off and
 * choose the day's terrain as before.
 *
 * The party's roles (rulebook pp.288–292; helpers/travel-roles.mjs, rules/travel-roles.mjs): each hero's role and the
 * Talent they log for it are kept with the journey. Each day the Gamemaster asks for the checks (every player is
 * prompted on their own screen), the ledger shows them against the day's Check DC with the Role Notes to apply
 * (doubling the supply, a helping hand, Fire Points, a diviner's D20), and Travel Day writes the results into the day:
 * the sightlines, the food foraging saved, the supply doubled. This table rolls them each day, not once a journey.
 *
 * Each day also moves the world's clock (Foundry's world time) on a day, so a calendar module, or Augur: Nexus's campaign
 * clock, follows the journey. Undo and Start Over take the time back with the days.
 */
import { METHODS, ROADS, PACES, WEATHER, TERRAIN, HEX_TERRAIN, DIFFICULTY, HEX_KM, dailyHexes, dailySupply, hexesThrough, isLaden, pxPerHex,
  pathLength, pointAt, subpath, terrainModifier } from '../helpers/travel.mjs';
import { hasTerrain, terrainAt } from '../rules/city/store.mjs';
import { ROLES, resolveRoles, rolls } from '../helpers/travel-roles.mjs';
import { askTravelRolls, partyOf, talentChoices, talentLabel, waitingFor } from '../rules/travel-roles.mjs';
import { deleteKey, replaceWith } from '../helpers/update-ops.mjs';
import { cardHead } from '../helpers/chat-cards.mjs';
import { sacDialog } from '../helpers/dialogs.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k) => game.i18n.localize(k);
const fmt = (k, d) => game.i18n.format(k, d);
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A day on the world's calendar, in seconds. */
const dayLength = () => {
  const d = game.time.calendar?.days;
  return d ? d.hoursPerDay * d.minutesPerHour * d.secondsPerMinute : 86400;
};
/** Move the world's clock (only a GM can). */
const advanceTime = async (seconds) => { if (seconds && game.user.isGM) await game.time.advance(seconds); };

const DEFAULTS = {
  routeId: '', tokenId: '', destination: '', arriveScene: '', method: 'foot', pace: 'normal', freshWater: false, food: 5, water: 5,
  readTerrain: true,
  // The party's roles ({ <actor>: { role, talent, helps } }), the fire keepers' Fire Points, and Forage's days running.
  roles: {}, firePoints: {}, forageStreak: 0,
  // `rolls`: the day's logged checks ({ <actor>: { total, d20, fates } }); `notes`: its Role Notes (see resolveRoles).
  // `weatherFrom`: where the day's weather came from, when not from this form; `calendarSeen`: the calendar's weather the
  // journey last took (rules/map-stage.mjs followCalendarWeather).
  today: { road: 'dirtRoad', weather: 0, weatherFrom: '', calendarSeen: '', terrain: 0, difficulty: 'easy', note: '', rolls: {}, notes: { supply: false, hands: {}, fire: {}, fate: null } },
  travelled: 0, log: [],
};
const NO_NOTES = () => ({ supply: false, hands: {}, fire: {}, fate: null });
const ROOT = 'flags.sacadia.travel';

/** A day's leg on the map: Indy Route's line, as on the rulebook's maps. */
const LEG_STYLE = {
  scaleWithMap: false, lineColor: '#9a1c14', lineAlpha: 0.9, lineWidth: 5, dashLength: 0, gapLength: 0,
  showLabel: true, labelColor: '#5c100b', labelFontFamily: 'Alegreya, serif', labelFontSize: 14, labelOffset: 12,
  labelFollowPath: false, labelShowArrow: false, labelPosition: 50, renderAboveTokens: true, showEndX: false,
  showDot: true, dotColor: '#f7f0e6', dotRadius: 6, dotTokenRotate: false, dotTokenScale: 1, dotTokenRotateOffset: 0,
  cinematicMovement: true, introMs: 1200, pauseMs: 600, cameraZoomFactor: 0.6, cameraSmooth: 0.12, tokenUpdateMs: 50,
  drawSpeed: 40, sampleStepPx: 2, smoothingMode: 'none', travelMode: 'none',
};

export class TravelLedger extends HandlebarsApplicationMixin(ApplicationV2) {
  /** One ledger window per scene. */
  static #open = new Map();

  /** Open the ledger for a scene (the viewed one by default). */
  static open(scene = canvas.scene) {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.Travel.GMOnly'));
    if (!scene) return ui.notifications.warn(loc('SACADIA.Travel.NoScene'));
    const app = this.#open.get(scene.id) ?? new this({ scene });
    this.#open.set(scene.id, app);
    return app.render({ force: true });
  }

  /** Draw a scene's open ledger again (its journey changed: a player's check was logged). */
  static refresh(scene) {
    const app = this.#open.get(scene?.id);
    if (app?.rendered) app.render();
  }

  constructor({ scene, ...options } = {}) {
    super({ id: `sacadia-travel-${scene.id}`, ...options });
    this.scene = scene;
  }

  static DEFAULT_OPTIONS = {
    classes: ['sacadia-dialog', 'sacadia-travel'],
    tag: 'form',
    window: { icon: 'fa-solid fa-route', resizable: true },
    position: { width: 600, height: 'auto' },
    form: { handler: TravelLedger.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    actions: {
      travelDay: TravelLedger.#onTravelDay,
      undoDay: TravelLedger.#onUndoDay,
      startOver: TravelLedger.#onStartOver,
      askRolls: TravelLedger.#onAskRolls,
      clearRoll: TravelLedger.#onClearRoll,
    },
  };

  static PARTS = { ledger: { template: 'systems/sacadia/templates/apps/travel-ledger.hbs' } };

  get title() { return fmt('SACADIA.Travel.Title', { scene: this.scene.name }); }

  /** The journey, with defaults for what isn't set. */
  get state() {
    return foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULTS), this.scene.flags?.sacadia?.travel ?? {}, { inplace: false });
  }

  /** The scene's routes (Indy Route's, from its flags). */
  get routes() { return this.scene.flags?.['indy-route']?.routes ?? []; }

  get #indy() { return game.modules.get('indy-route')?.active ? game.modules.get('indy-route').api : null; }

  #route(st = this.state) { return this.routes.find((r) => r.id === st.routeId && r.points?.length >= 2) ?? null; }

  /** Whether the party has reached the end of its route (a journey with no route never arrives: it is counted by hand). */
  #arrived(st = this.state) {
    const route = this.#route(st);
    return !!route && st.travelled >= pathLength(route.points) - 0.5;
  }

  /** Whether the day's terrain is read off the map: the journey has a route, the map's hexes have a Terrain, and the GM hasn't switched it off. */
  #readsTerrain(st = this.state) { return !!st.readTerrain && !!this.#route(st) && hasTerrain(this.scene); }

  /**
   * The day ahead, with its terrain: the hexes it covers, and what slowed it. Read off the map (see above), each hex of
   * travel takes the terrain of the map hex it ends in: the hexes the party enters, never the one it starts the day in
   * (the map's hexes needn't be the size of a hex of travel). Chosen by hand, it is the day's one terrain, as the
   * book's table has it.
   * @returns {{hexes: number, terrain: number, read: {crossed: string[], stopped: string}|null}} `terrain`: what slowed the
   *   day (0 to −3). `read`: the terrains entered, in order, and the one the party stopped at the edge of ('' for none).
   */
  #dayAhead(st = this.state) {
    const supply = Number(st.food) + Number(st.water);
    const day = { ...st.today, method: st.method, pace: st.pace, supply };
    if (!this.#readsTerrain(st)) return { hexes: dailyHexes(day), terrain: Number(st.today.terrain) || 0, read: null };
    const speed = dailyHexes({ ...day, terrain: 0 });
    const route = this.#route(st);
    const perHex = pxPerHex(this.scene.grid);
    const left = Math.ceil((pathLength(route.points) - st.travelled) / perHex - 1e-6);
    const ahead = [];
    for (let k = 0; k < Math.min(speed, left); k++) ahead.push(terrainAt(this.scene, pointAt(route.points, st.travelled + (k + 1) * perHex)));
    const through = hexesThrough(speed, ahead.map(terrainModifier));
    const crossed = ahead.slice(0, through.hexes).map((t) => t || 'open').filter((t, n, all) => t !== all[n - 1]);
    // Stopped by the hex ahead only when that hex is slower than what was crossed (otherwise the day just ran out).
    const edge = through.stoppedBy != null && terrainModifier(ahead[through.stoppedBy]) < through.worst ? ahead[through.stoppedBy] : '';
    return { hexes: through.hexes, terrain: through.worst, read: { crossed, stopped: edge } };
  }

  /** What a day's terrain is called: the map's own names when it was read off the map, the table's row otherwise. */
  #terrainLabel(d) {
    if (!d.read) return d.terrain ? loc(TERRAIN[d.terrain]) : '';
    const worst = d.read.crossed.filter((t) => terrainModifier(t) === d.terrain && d.terrain < 0);
    return [...new Set(worst)].map((t) => loc(HEX_TERRAIN[t].label)).join(', ');
  }

  /** The day's roles against its Check DC (helpers/travel-roles.mjs resolveRoles), with the party they're resolved for. */
  #rolesToday(st = this.state) {
    const party = partyOf(this.scene);
    return { party, ...resolveRoles({ party, rolls: st.today.rolls, dc: DIFFICULTY[st.today.difficulty] ?? 0, notes: st.today.notes,
      firePoints: st.firePoints, forageStreak: st.forageStreak }) };
  }

  /** What a day eats with its roles in it: doubled for the Role Notes' +1, a food fewer when foraging saved one. */
  static #eats(st, roles) {
    const base = dailySupply(st);
    const times = roles.doubled ? 2 : 1;
    return { food: Math.max(0, base.food * times - roles.foodSaved), water: base.water * times };
  }

  /** A check's bonuses in words ("+2 Leader (Honnasusara)"). */
  static #bonusText(bonuses) {
    const sign = (n) => (n < 0 ? `−${-n}` : `+${n}`);
    return bonuses.map((b) => `${sign(b.value)} ${loc(`SACADIA.Travel.Roles.Bonus.${b.key}`)}${b.name ? ` (${b.name})` : ''}`).join(', ');
  }

  /** The roles' rows for the form: each traveller's role, what they log it with, their check today and its notes. */
  #roleRows(st, today) {
    const fireLeft = Object.entries(st.firePoints ?? {}).filter(([id]) => today.party.some((m) => m.id === id && m.role === 'fire'))
      .reduce((t, [, n]) => t + (Number(n) || 0), 0);
    // One diviner's D20 replaces one ally's (resolveRoles takes the first with dice): theirs is the row that chooses.
    const diviner = today.rows.find((x) => x.role === 'divine' && !x.failed && x.fates?.length)?.id;
    return today.party.map((m) => {
      const r = today.rows.find((x) => x.id === m.id);
      const allies = Object.fromEntries(today.party.filter((x) => x.id !== m.id).map((x) => [x.id, x.name]));
      const dice = m.id === diviner ? r.fates : [];
      return {
        ...m, rolled: rolls(m.role), isHelp: m.role === 'help', isFire: m.role === 'fire', isDiviner: m.role === 'divine',
        talents: rolls(m.role) ? talentChoices(game.actors.get(m.id), m.role) : null, allies,
        firePoints: Number(st.firePoints?.[m.id]) || 0,
        logged: r?.raw != null, raw: r?.raw, total: r?.total, success: r?.success, waiting: !!r?.waiting, failed: !!r?.failed,
        bonusText: r?.bonuses?.length ? TravelLedger.#bonusText(r.bonuses) : '',
        hand: st.today.notes?.hands?.[m.id] ?? '', fire: Number(st.today.notes?.fire?.[m.id]) || 0, canFire: fireLeft > 0 && rolls(m.role) && r?.raw != null,
        fates: dice.length ? { list: dice.join(', '), dice: Object.fromEntries(dice.map((d, n) => [n, String(d)])),
          ally: st.today.notes?.fate?.ally ?? '', die: st.today.notes?.fate?.die ?? 0 } : null,
      };
    });
  }

  #busy = false;

  async _prepareContext() {
    const st = this.state;
    const opts = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, loc(typeof v === 'string' ? v : v.label)]));
    const signed = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, Number(k) ? `${loc(v)} (${k.replace('-', '−')})` : loc(v)]));
    const route = this.#route(st);
    const perHex = pxPerHex(this.scene.grid);
    const totalHexes = route ? pathLength(route.points) / perHex : null;
    const doneHexes = st.log.reduce((t, d) => t + d.hexes, 0);
    const supply = Number(st.food) + Number(st.water);
    const ahead = this.#dayAhead(st);
    const hexes = ahead.hexes;
    const today = this.#rolesToday(st);
    const eats = TravelLedger.#eats(st, today);
    const names = (keys) => keys.map((t) => loc(HEX_TERRAIN[t]?.label ?? HEX_TERRAIN.open.label)).join(' → ');
    const max = METHODS[st.method]?.maxSupply ?? 0;
    return {
      st, isGM: game.user.isGM, busy: this.#busy, indy: !!this.#indy,
      // The party's roles, and today's checks against the Check DC.
      roleRows: this.#roleRows(st, today),
      roleOptions: Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, loc(r.label)])),
      waiting: waitingFor(this.scene).length, anyRoles: today.rows.length > 0, notes: st.today.notes ?? NO_NOTES(),
      // The map's terrain: offered where the map has any, read while the box is ticked.
      mapTerrain: !!this.#route(st) && hasTerrain(this.scene),
      terrainRead: ahead.read ? {
        crossed: ahead.read.crossed.length ? fmt('SACADIA.Travel.TerrainAhead', { crossed: names(ahead.read.crossed) }) : '',
        stopped: ahead.read.stopped ? fmt(hexes ? 'SACADIA.Travel.TerrainStops' : 'SACADIA.Travel.TerrainStuck', { terrain: loc(HEX_TERRAIN[ahead.read.stopped].label) }) : '',
      } : null,
      routes: Object.fromEntries(this.routes.map((r) => [r.id, r.name])),
      tokens: Object.fromEntries(this.scene.tokens.map((t) => [t.id, t.name])),
      scenes: Object.fromEntries(game.scenes.filter((s) => s.id !== this.scene.id).map((s) => [s.id, s.name])),
      arrivedNote: fmt('SACADIA.Travel.ArrivedBanner', { where: st.destination || loc('SACADIA.Travel.TheDestination') }),
      methods: opts(METHODS), paces: opts(PACES), roads: opts(ROADS), weather: signed(WEATHER), terrain: signed(TERRAIN),
      difficulties: Object.fromEntries(Object.entries(DIFFICULTY).map(([k, dc]) => [k, `${loc(`SACADIA.Travel.Difficulty.${k}`)} (${dc})`])),
      supplyHint: fmt('SACADIA.Travel.SupplyHint', { method: loc(METHODS[st.method]?.label), max }),
      overSupply: supply > (METHODS[st.method]?.overladen ?? Infinity),
      laden: isLaden(st.method, supply),
      preview: {
        hexes, hexLabel: fmt(hexes === 1 ? 'SACADIA.Travel.Hex' : 'SACADIA.Travel.Hexes', { n: hexes }), km: hexes * HEX_KM, stuck: hexes === 0, food: eats.food, water: eats.water,
        sightlines: (PACES[st.pace]?.sightlines ?? 3) + today.sightlines, dc: DIFFICULTY[st.today.difficulty],
      },
      progress: route ? {
        done: Math.round(Math.min(doneHexes, totalHexes)), total: Math.round(totalHexes),
        left: Math.max(0, Math.round(totalHexes - st.travelled / perHex)),
        pct: Math.min(100, Math.round((st.travelled / pathLength(route.points)) * 100)),
        arrived: this.#arrived(st),
      } : null,
      day: st.log.length + 1,
      log: [...st.log].reverse().map((d) => ({ ...d, roadLabel: loc(ROADS[d.road]), paceLabel: loc(PACES[d.pace]?.label),
        slowed: [d.weather ? loc(WEATHER[d.weather]) : '', this.#terrainLabel(d)].filter(Boolean).join(', ') })),
    };
  }

  /** Form changes save straight to the scene. */
  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const patch = {
      routeId: data.routeId ?? '', tokenId: data.tokenId ?? '', destination: data.destination ?? '', arriveScene: data.arriveScene ?? '',
      method: data.method, pace: data.pace,
      freshWater: !!data.freshWater, food: Math.max(0, Number(data.food) || 0), water: Math.max(0, Number(data.water) || 0),
      today: { road: data.today?.road, weather: Number(data.today?.weather) || 0,
        difficulty: data.today?.difficulty, note: data.today?.note ?? '' },
    };
    // The terrain's fields are on the form only where they apply: the box where the map has terrain, the list where it
    // isn't being read. What isn't there is kept.
    if (form.elements.readTerrain) patch.readTerrain = !!data.readTerrain;
    if (form.elements['today.terrain']) patch.today.terrain = Number(data.today?.terrain) || 0;
    // The weather chosen by hand is nobody else's any more (the scene's or the calendar's: rules/map-stage.mjs).
    if (patch.today.weather !== (Number(this.state.today.weather) || 0)) patch.today.weatherFrom = '';
    // A different route starts the journey over (the log stays, for the record, until Start Over).
    if (patch.routeId !== this.state.routeId) patch.travelled = 0;
    const update = { [ROOT]: patch, ...this.#rolesUpdate(form, data) };
    await this.scene.update(update);
    this.render();
  }

  /**
   * What the roles' part of the form changes, by path: each hero's role, Talent and whom they Help; the Fire Points; and
   * the day's Role Notes, whole. A hero whose role or Talent changed loses the check they logged with the old one.
   */
  #rolesUpdate(form, data) {
    if (!form.querySelector('.tl-party')) return {};
    const st = this.state;
    const update = {};
    const roles = {};
    for (const m of partyOf(this.scene)) {
      const sent = data.roles?.[m.id];
      if (!sent) continue;
      const before = st.roles?.[m.id] ?? {};
      // A field that isn't on the form for this role keeps what it held (the Talent while they Help, say).
      const now = { role: sent.role ?? '', talent: sent.talent ?? before.talent ?? '', helps: sent.helps ?? before.helps ?? '' };
      if (now.role !== (before.role ?? '')) now.talent = '';
      roles[m.id] = now;
      if ((now.role !== (before.role ?? '') || (sent.talent !== undefined && now.talent !== m.talent)) && st.today.rolls?.[m.id]) {
        update[`${ROOT}.today.rolls.${m.id}`] = deleteKey();
      }
    }
    update[`${ROOT}.roles`] = replaceWith({ ...(st.roles ?? {}), ...roles });
    for (const [id, n] of Object.entries(data.firePoints ?? {})) update[`${ROOT}.firePoints.${id}`] = Math.max(0, Math.floor(Number(n) || 0));
    const picked = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v));
    const fate = data.notes?.fate?.ally ? { ally: data.notes.fate.ally, die: Math.max(0, Math.floor(Number(data.notes.fate.die) || 0)) } : null;
    update[`${ROOT}.today.notes`] = replaceWith({ supply: !!data.notes?.supply, hands: picked(data.notes?.hands),
      fire: Object.fromEntries(Object.entries(picked(data.notes?.fire)).map(([id, n]) => [id, Math.max(0, Math.floor(Number(n) || 0))]).filter(([, n]) => n)),
      fate });
    return update;
  }

  /** Ask the players for the day's checks (rules/travel-roles.mjs askTravelRolls). */
  static async #onAskRolls() {
    await askTravelRolls(this.scene);
    this.render();
  }

  /** Clear a hero's logged check, so it can be rolled again. */
  static async #onClearRoll(event, target) {
    const id = target.dataset.actor;
    if (this.state.today.rolls?.[id]) await this.scene.update({ [`${ROOT}.today.rolls.${id}`]: deleteKey() });
    this.render();
  }

  /** Travel a day: the hexes, the supply, the map, and a chat card. */
  static async #onTravelDay() {
    if (this.#busy) return;
    this.#busy = true;
    this.render();
    try { await this.travelDay(); } finally { this.#busy = false; this.render(); }
  }

  /**
   * Travel one day (also callable from code). Returns the day's log entry, or null when the party has already arrived:
   * no day is logged then, nothing is eaten and the clock stays.
   */
  async travelDay() {
    const st = this.state;
    const scene = this.scene;
    if (this.#arrived(st)) {
      ui.notifications.info(fmt('SACADIA.Travel.AlreadyArrived', { where: st.destination || loc('SACADIA.Travel.TheDestination') }));
      return null;
    }
    const day = st.log.length + 1;
    const ahead = this.#dayAhead(st);
    const hexes = ahead.hexes;
    const today = this.#rolesToday(st);
    const ate = TravelLedger.#eats(st, today);
    const talent = (m) => (m.talent ? talentLabel(game.actors.get(m.id), m.talent) : '');
    // The day's roles as logged: who did what, with what, how it came out; and what to give back on Undo.
    const roles = today.rows.map((r) => ({ id: r.id, name: r.name, role: r.role, talent: talent(today.party.find((m) => m.id === r.id)),
      raw: r.raw, total: r.total, success: r.success, failed: r.failed, waiting: r.waiting, fates: r.fates, bonuses: r.bonuses,
      helps: today.party.find((m) => m.id === r.helps)?.name ?? '' }));
    const route = this.#route(st);
    const token = scene.tokens.get(st.tokenId) ?? null;
    const total = route ? pathLength(route.points) : 0;
    const from = st.travelled;
    const to = route ? Math.min(total, from + hexes * pxPerHex(scene.grid)) : from;
    const entry = {
      day, method: st.method, road: st.today.road, pace: st.pace, weather: st.today.weather, terrain: ahead.terrain, read: ahead.read,
      difficulty: st.today.difficulty, note: st.today.note, hexes: route ? Math.round(((to - from) / pxPerHex(scene.grid)) * 10) / 10 : hexes,
      from, to, ate, food: Math.max(0, st.food - ate.food), water: Math.max(0, st.water - ate.water),
      short: { food: Math.max(0, ate.food - st.food), water: Math.max(0, ate.water - st.water) },
      tokenFrom: token ? { x: token.x, y: token.y } : null, tileId: null, seconds: game.user.isGM ? dayLength() : 0,
      roles, sightlines: (PACES[st.pace]?.sightlines ?? 3) + today.sightlines, foodSaved: today.foodSaved, doubled: today.doubled,
      navigated: today.navigated, was: { rolls: st.today.rolls ?? {}, notes: st.today.notes ?? NO_NOTES(), forageStreak: st.forageStreak, fireSpent: today.fireSpent },
    };
    if (route && to > from) entry.tileId = await this.#moveAlong(subpath(route.points, from, to), day, token);
    await scene.update({
      [ROOT]: { travelled: to, food: entry.food, water: entry.water, log: [...st.log, entry], today: { note: '' }, forageStreak: today.forageStreak },
      // The day's checks and notes go with the day; the Fire Points spent are gone.
      [`${ROOT}.today.rolls`]: replaceWith({}), [`${ROOT}.today.notes`]: replaceWith(NO_NOTES()),
      ...Object.fromEntries(Object.entries(today.fireSpent).map(([id, n]) => [`${ROOT}.firePoints.${id}`, Math.max(0, (Number(st.firePoints?.[id]) || 0) - n)])),
    });
    await advanceTime(entry.seconds);
    await this.#postDay(entry, { route, total, token, destination: st.destination });
    if (route && to >= total - 0.5) await this.#postArrival(entry, { token, destination: st.destination, sceneId: st.arriveScene });
    return entry;
  }

  /**
   * Move the party along a leg. With Indy Route: draw it for everyone (the token rides it), keep it as a tile, then clear
   * the live line. Without: move the token to the leg's end. Returns the tile's id, if there is one.
   */
  async #moveAlong(leg, day, token) {
    const end = leg.at(-1);
    const indy = this.#indy;
    let tileId = null;
    if (indy) {
      const routeId = `sacadia-travel-${this.scene.id}-${day}-${foundry.utils.randomID(4)}`;
      const label = fmt('SACADIA.Travel.DayN', { n: day });
      indy.drawRoute({ points: leg, routeId, name: label, sceneId: this.scene.id, lingerMs: 8000, broadcast: true,
        settings: { ...LEG_STYLE, dotTokenUuid: token?.uuid ?? '' } });
      const seconds = (LEG_STYLE.introMs + LEG_STYLE.pauseMs) / 1000 + pathLength(leg) / LEG_STYLE.drawSpeed;
      const deadline = Date.now() + (seconds + 10) * 1000;
      await sleep(300);
      while (indy.isRouteActive(routeId) && Date.now() < deadline) await sleep(200);
      const tile = await indy.drawRouteToTile({ points: leg, labelText: label, showEndX: false,
        settings: { ...LEG_STYLE, showDot: false, cinematicMovement: false } }).catch(() => null);
      if (tile) {
        tileId = tile.id;
        await tile.update({ 'flags.sacadia.travelDay': day });
      }
      indy.clearRoute(routeId);
    }
    if (token) {
      // Indy Route moves the token while it rides; this sets where the day ends, either way.
      const w = token.width * this.scene.grid.size, h = token.height * this.scene.grid.size;
      await token.update({ x: Math.round(end.x - w / 2), y: Math.round(end.y - h / 2) }, { animate: !indy });
    }
    return tileId;
  }

  async #postDay(d, { route, total, token, destination }) {
    const where = destination || loc('SACADIA.Travel.TheDestination');
    const perHex = pxPerHex(this.scene.grid);
    const minus = (n) => String(n).replace('-', '−');
    // Label / value rows, as on the rest card.
    const rows = [];
    const row = (label, value) => rows.push(`<li><span class="rest-label">${loc(`SACADIA.Travel.Card.${label}`)}</span><span class="rest-value">${value}</span></li>`);
    row('CoveredLabel', d.hexes > 0
      ? fmt('SACADIA.Travel.Card.Covered', { hexes: fmt(d.hexes === 1 ? 'SACADIA.Travel.Hex' : 'SACADIA.Travel.Hexes', { n: d.hexes }),
        km: Math.round(d.hexes * HEX_KM), road: loc(ROADS[d.road]).toLowerCase() })
      : loc('SACADIA.Travel.Card.Stuck'));
    const slowed = [d.weather ? `${loc(WEATHER[d.weather])} (${minus(d.weather)})` : '', d.terrain ? `${esc(this.#terrainLabel(d))} (${minus(d.terrain)})` : '']
      .filter(Boolean).join(', ');
    // Stopped short of slower ground: said even when nothing crossed slowed the day.
    const edge = d.read?.stopped ? fmt(d.hexes > 0 ? 'SACADIA.Travel.TerrainStops' : 'SACADIA.Travel.TerrainStuck', { terrain: loc(HEX_TERRAIN[d.read.stopped].label) }) : '';
    if (slowed || edge) row('SlowedLabel', [slowed, edge].filter(Boolean).join('; '));
    row('SupplyLabel', fmt('SACADIA.Travel.Card.Supply', { food: d.ate.food, water: d.ate.water, leftFood: d.food, leftWater: d.water })
      + (d.short.food || d.short.water ? ` <span class="warn">${fmt('SACADIA.Travel.Card.Short', { what: [
        d.short.food ? fmt('SACADIA.Travel.Card.ShortFood', { n: d.short.food }) : '',
        d.short.water ? fmt('SACADIA.Travel.Card.ShortWater', { n: d.short.water }) : ''].filter(Boolean).join(', ') })}</span>` : ''));
    if (route) {
      row('AheadLabel', d.to >= total - 0.5 ? `<b>${fmt('SACADIA.Travel.Card.Arrived', { where: esc(where) })}</b>`
        : fmt('SACADIA.Travel.Card.ToGo', { hexes: Math.round((total - d.to) / perHex), where: esc(where) }));
    }
    row('ChecksLabel', fmt('SACADIA.Travel.Card.Checks', { sightlines: d.sightlines ?? PACES[d.pace]?.sightlines ?? 3, dc: DIFFICULTY[d.difficulty],
      difficulty: loc(`SACADIA.Travel.Difficulty.${d.difficulty}`).toLowerCase() }));
    // The roles: one row each, the check against the DC with what was added to it.
    for (const r of d.roles ?? []) {
      const mark = r.success === true ? '<i class="fa-solid fa-check ok"></i>' : (r.success === false ? '<i class="fa-solid fa-xmark warn"></i>' : '');
      let said;
      if (r.failed) said = loc('SACADIA.Travel.Roles.StoppedToHelp');
      else if (r.role === 'help') said = r.helps ? fmt('SACADIA.Travel.Roles.Helping', { name: esc(r.helps) }) : '';
      else if (r.role === 'fire') said = d.was?.fireSpent?.[r.id] ? fmt('SACADIA.Travel.Roles.FireSpent', { n: d.was.fireSpent[r.id] }) : '';
      else if (r.waiting) said = `<span class="warn">${loc('SACADIA.Travel.Roles.NotLogged')}</span>`;
      else if (r.role === 'divine') said = `<b>${r.total}</b>${r.fates?.length ? ` · ${fmt('SACADIA.Travel.Roles.FatesRolled', { dice: r.fates.join(', ') })}` : ''}`;
      else said = `<b>${r.total}</b>${r.bonuses?.length ? ` <small>(${r.raw} ${esc(TravelLedger.#bonusText(r.bonuses))})</small>` : ''}`;
      rows.push(`<li class="travel-role"><span class="rest-label"><i class="fa-solid ${ROLES[r.role]?.icon}"></i> ${loc(ROLES[r.role]?.label)}</span>`
        + `<span class="rest-value">${esc(r.name)}${r.talent && !r.failed ? ` <small>${esc(r.talent)}</small>` : ''}${said ? ` · ${said}` : ''} ${mark}</span></li>`);
    }
    const effects = [d.doubled ? loc('SACADIA.Travel.Roles.Doubled') : '', d.foodSaved ? loc('SACADIA.Travel.Roles.Foraged') : '']
      .filter(Boolean);
    if (effects.length) row('RolesLabel', effects.join(' '));
    if (d.note) row('NoteLabel', `<em>${esc(d.note)}</em>`);
    const content = '<div class="sacadia chat-card rest-card travel-card">'
      + cardHead({ icon: 'fa-solid fa-route', title: fmt('SACADIA.Travel.DayN', { n: d.day }),
        meta: [loc(METHODS[d.method]?.label), loc(PACES[d.pace]?.label)] })
      + `<ul class="rest-list">${rows.join('')}</ul></div>`;
    await ChatMessage.create({ speaker: token ? ChatMessage.getSpeaker({ token }) : { alias: loc('SACADIA.Travel.Ledger') }, content });
  }

  /**
   * The journey's end, as a card of its own so it can't be missed in the day's rows: where the party is, how long it
   * took, and the scene to open next. The button is the GM's (sacadia.mjs removes it for everyone else).
   */
  async #postArrival(d, { token, destination, sceneId }) {
    const where = destination || loc('SACADIA.Travel.TheDestination');
    const next = sceneId ? game.scenes.get(sceneId) : null;
    const content = '<div class="sacadia chat-card rest-card travel-card travel-arrived">'
      + cardHead({ icon: 'fa-solid fa-flag-checkered', title: fmt('SACADIA.Travel.Card.ArrivedTitle', { where }),
        meta: [fmt(d.day === 1 ? 'SACADIA.Travel.Card.OneDay' : 'SACADIA.Travel.Card.Days', { n: d.day })] })
      + `<p class="travel-over">${loc('SACADIA.Travel.Card.Over')}${next ? ` ${fmt('SACADIA.Travel.Card.NextScene', { scene: esc(next.name) })}` : ''}</p>`
      + (next ? `<button type="button" data-action="travelArrive" data-scene="${next.id}"><i class="fa-solid fa-map"></i> ${fmt('SACADIA.Travel.Card.Activate', { scene: esc(next.name) })}</button>` : '')
      + '</div>';
    await ChatMessage.create({ speaker: token ? ChatMessage.getSpeaker({ token }) : { alias: loc('SACADIA.Travel.Ledger') }, content });
  }

  static async #onUndoDay() {
    if (this.#busy) return;
    await this.undoDay();
    this.render();
  }

  static async #onStartOver() {
    if (this.#busy) return;
    await this.startOver();
    this.render();
  }

  /** Undo the last day: its tile, the token's move, the supply it ate, the time it took. */
  async undoDay() {
    const st = this.state;
    const d = st.log.at(-1);
    if (!d) return;
    if (d.tileId) await this.scene.tiles.get(d.tileId)?.delete();
    const token = this.scene.tokens.get(st.tokenId);
    if (token && d.tokenFrom) await token.update(d.tokenFrom, { animate: false });
    await this.scene.update({
      [ROOT]: { travelled: d.from, food: st.food + d.ate.food - d.short.food, water: st.water + d.ate.water - d.short.water, log: st.log.slice(0, -1),
        forageStreak: d.was?.forageStreak ?? 0 },
      // The day's checks and notes are today's again, and the Fire Points it spent are back.
      [`${ROOT}.today.rolls`]: replaceWith(d.was?.rolls ?? {}), [`${ROOT}.today.notes`]: replaceWith(d.was?.notes ?? NO_NOTES()),
      ...Object.fromEntries(Object.entries(d.was?.fireSpent ?? {}).map(([id, n]) => [`${ROOT}.firePoints.${id}`, (Number(st.firePoints?.[id]) || 0) + n])),
    });
    await advanceTime(-(d.seconds ?? 0));
  }

  /**
   * Start over: every day's tile goes, the token goes back to where the journey began, and the supply eaten and the time
   * taken come back.
   */
  async startOver({ confirm = true } = {}) {
    const st = this.state;
    if (!st.log.length) return;
    if (confirm && !(await sacDialog.confirm({ window: { title: loc('SACADIA.Travel.StartOver') },
      content: `<p>${loc('SACADIA.Travel.StartOverConfirm')}</p>` }))) return;
    const tiles = st.log.map((d) => d.tileId).filter((id) => id && this.scene.tiles.has(id));
    if (tiles.length) await this.scene.deleteEmbeddedDocuments('Tile', tiles);
    const token = this.scene.tokens.get(st.tokenId);
    if (token && st.log[0].tokenFrom) await token.update(st.log[0].tokenFrom, { animate: false });
    const back = st.log.reduce((t, d) => ({ food: t.food + d.ate.food - d.short.food, water: t.water + d.ate.water - d.short.water }), { food: 0, water: 0 });
    const fire = {};
    for (const d of st.log) for (const [id, n] of Object.entries(d.was?.fireSpent ?? {})) fire[id] = (fire[id] ?? (Number(st.firePoints?.[id]) || 0)) + n;
    await this.scene.update({
      [ROOT]: { travelled: 0, food: st.food + back.food, water: st.water + back.water, log: [], forageStreak: 0 },
      [`${ROOT}.today.rolls`]: replaceWith({}), [`${ROOT}.today.notes`]: replaceWith(NO_NOTES()),
      ...Object.fromEntries(Object.entries(fire).map(([id, n]) => [`${ROOT}.firePoints.${id}`, n])),
    });
    await advanceTime(-st.log.reduce((t, d) => t + (d.seconds ?? 0), 0));
  }

  /** An open ledger is the one its scene's changes redraw (see `refresh`), however it was opened. */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    TravelLedger.#open.set(this.scene.id, this);
  }

  _onClose(options) {
    super._onClose(options);
    if (TravelLedger.#open.get(this.scene.id) === this) TravelLedger.#open.delete(this.scene.id);
  }
}

/** The arrival card's button (the GM's): activate the scene the journey leads to, which brings every player there. */
export async function onTravelArrive(event) {
  event.preventDefault();
  if (!game.user.isGM) return;
  const scene = game.scenes.get(event.currentTarget.dataset.scene);
  if (!scene) return ui.notifications.warn(loc('SACADIA.Travel.SceneGone'));
  await scene.activate();
}
