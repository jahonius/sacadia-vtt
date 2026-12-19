/**
 * The Breach from two seats: a Gamemaster and a player, each in a browser session of their own, on the same throwaway
 * world (`npm run seats`; run.mjs starts the server and calls this).
 *
 * The Quench batches run in one browser as the GM, so they can't see what crosses between clients. This does: the player
 * owns Honnasusara and acts from their own client, the GM's client resolves it, and each check looks at what each seat
 * ends up with — what the player may see and do, what stays with the GM, and what reaches documents the player doesn't
 * own. Dice are forced on both clients and prompts are answered for them; chat-card buttons are pressed in the chat log
 * itself, so the listeners are the real ones.
 */
import assert from 'node:assert/strict';

const PLAYER = 'Seat Player';
const HERO = 'Honnasusara';
const DEMON = 'Wanabbul the Vast';
const OTHER = 'Selthimor';

/**
 * Installed in each page as `window.seat`: forced dice (every d20 shows `dice.d20`, other dice their middle), prompts
 * answered without a person (and recorded in `asked`), and a few helpers.
 */
function install() {
  if (window.seat) return;
  const dice = { d20: 10 };
  foundry.dice.terms.DiceTerm.prototype.randomFace = function randomFace() { return this.faces === 20 ? dice.d20 : Math.ceil(this.faces / 2); };
  const api = foundry.applications.api.DialogV2;
  const asked = [];
  const answers = { consistent: 0, amount: 0 };
  api.confirm = async (o) => {
    const content = o?.content?.outerHTML ?? o?.content ?? '';
    const level = /name="level"/.test(content);
    asked.push({ kind: 'confirm', title: o?.window?.title ?? '', level });
    if (!level) return true;
    // Foundry's "change level?" at the stairs: yes, to the other level, keeping the movement.
    const t = canvas.tokens.controlled[0]?.document ?? canvas.tokens.placeables.find((p) => p.isOwner && p.actor?.type === 'character')?.document;
    return { level: canvas.scene.levels.find((l) => l.id !== t?.level)?.id, action: t?.movementAction ?? 'walk' };
  };
  api.wait = async (o) => {
    const content = typeof o?.content === 'string' ? o.content : '';
    asked.push({ kind: 'wait', title: o?.window?.title ?? '' });
    if (/name="consistent"/.test(content)) return { level: 0, consistent: answers.consistent };
    if (/name="amt"/.test(content)) return answers.amount;
    const buttons = o?.buttons ?? [];
    const button = buttons.find((b) => b.default) ?? buttons[0];
    if (!button) return null;
    if (typeof button.callback !== 'function') return button.action;
    const element = document.createElement('div');
    element.innerHTML = content;
    const form = element.querySelector('form') ?? element;
    return button.callback(new Event('click'), { dataset: { action: button.action }, form }, { element, form });
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, what, timeout = 20000) => {
    for (const t0 = Date.now(); ;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${what}`);
      await sleep(100);
    }
  };
  const text = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const since = (t) => game.messages.contents.filter((m) => (m.timestamp ?? 0) >= t);
  /**
   * The GM's secrets this user is shown since `t`: the damage buttons, or a roll set against a defense's number — on a
   * card visible to them, or anywhere in their chat log. Each as a snippet. (Foundry sends every client every chat
   * message and hides a whisper from those it isn't for, as it does an NPC's sheet: what counts is what is shown.)
   */
  const secrets = (t) => since(t).filter((m) => m.visible).flatMap((m) => {
    const hit = /hp-controls|data-action="applyHp"/.exec(m.content) ?? /\bvs (PD|TD|AD|MD) \d+/.exec(text(m.content));
    return hit ? [`${m.author?.name}${(m.whisper ?? []).length ? ' (whisper)' : ''}: …${text(m.content).slice(Math.max(0, text(m.content).indexOf(hit[0]) - 60)).slice(0, 160)}`] : [];
  }).concat([...document.querySelectorAll('[data-message-id]')].map((el) => text(el.innerHTML))
    .filter((x) => /\bvs (PD|TD|AD|MD) \d+|→ Hit/.test(x) && /DR|Undo/.test(x)).map((x) => `in the chat log: ${x.slice(0, 120)}`));
  window.seat = {
    dice, asked, answers, sleep, until, text, since, secrets,
    aim(tokenId) {
      for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
      canvas.tokens.get(tokenId).setTarget(true, { releaseOthers: true });
    },
    /** Use an actor's ability on a token; returns when the use has posted what it posts. */
    async use(actorId, name, tokenId, d20 = 10) {
      const actor = game.actors.get(actorId);
      const item = actor.items.find((i) => i.name === name);
      if (!item) throw new Error(`${actor.name} has no "${name}" (has: ${actor.items.filter((i) => i.type === 'ability').map((i) => i.name).join(', ')})`);
      if (tokenId) this.aim(tokenId);
      dice.d20 = d20;
      await sleep(10);
      const t = Date.now();
      await actor.sheet.useAbility(item);
      return t;
    },
    /** An attack: use it, wait for the GM's client to write "Hit" or "Miss" onto the card. */
    async attack(actorId, name, tokenId, d20) {
      const t = await this.use(actorId, name, tokenId, d20);
      const card = await until(() => since(t).find((m) => m.flags?.sacadia?.attack), `${name}'s card`);
      await until(() => /class="(hit|miss)"/.test(card.content), `the GM's client to resolve ${name}`);
      const toHit = card.rolls.find((r) => r.dice.some((d) => d.faces === 20));
      const damage = card.rolls.filter((r) => !r.dice.some((d) => d.faces === 20)).reduce((n, r) => n + r.total, 0);
      return { t, hit: /class="hit"/.test(card.content), toHit: toHit?.total, formula: toHit?.formula, damage, author: card.author?.name, card: text(card.content).slice(-160) };
    },
    /** The Roll Save button, in this user's chat log, of the first card posted since `t` that has one. */
    saveButton(t) {
      const card = since(t).find((m) => /data-action="rollSave"/.test(m.content));
      return card ? document.querySelector(`[data-message-id="${card.id}"] [data-action="rollSave"]`) : null;
    },
    /** The chat log's buttons for an action, newest card first (the log, and the cards that float over the canvas). */
    logButtons(action) {
      return [...document.querySelectorAll(`[data-action="${action}"]`)].reverse();
    },
  };
}

export async function runSeats({ chromium, openGame }) {
  let passed = 0;
  let failed = 0;
  const check = async (title, fn) => {
    try {
      await fn();
      passed += 1;
      console.log(`  ✔ ${title}`);
    } catch (err) {
      failed += 1;
      console.log(`  ✘ ${title}\n      ${String(err?.message ?? err).split('\n').slice(0, 6).join('\n      ')}`);
    }
  };

  const gm = await openGame(chromium);
  let player = null;
  const G = (fn, arg) => gm.page.evaluate(fn, arg);
  const P = (fn, arg) => player.page.evaluate(fn, arg);
  try {
    // The GM imports The Breach, makes a player who owns Honnasusara, and activates the battle map for them.
    const ids = await G(async ({ PLAYER, HERO }) => {
      const pack = game.packs.get('sacadia.adventures');
      const entry = (await pack.getIndex()).find((e) => e.name === 'The Breach');
      const adventure = await pack.getDocument(entry._id);
      window.seatStarted = Date.now();
      const { created } = await adventure.import({ dialog: false });
      if (!created?.Scene?.length) throw new Error('The Breach is already in the test world (an interrupted run?): delete the throwaway world (Data/worlds/sacadia-quench in the runner\'s data folder) and run again');
      window.seatCreated = created;
      const scene = created.Scene.find((s) => s.flags.sacadia?.breach);
      const user = game.users.find((u) => u.name === PLAYER) ?? await User.create({ name: PLAYER, role: CONST.USER_ROLES.PLAYER });
      const hero = created.Actor.find((a) => a.name === HERO);
      await hero.update({ [`ownership.${user.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
      await user.update({ character: hero.id });
      await scene.activate();
      await scene.view();
      for (const t0 = Date.now(); !(canvas.ready && !canvas.loading && canvas.scene?.id === scene.id);) {
        if (Date.now() - t0 > 60000) throw new Error('the battle map never drew for the GM');
        // A new world draws a starter scene of Foundry's own about now, and Foundry won't switch scenes during a draw: ask again.
        if (canvas.ready && !canvas.loading && canvas.scene?.id !== scene.id) await scene.view();
        await new Promise((r) => setTimeout(r, 200));
      }
      const byName = (docs) => Object.fromEntries(docs.map((d) => [d.name, d.id]));
      return { scene: scene.id, user: user.id, actors: byName(created.Actor), tokens: byName(scene.tokens.contents),
        ground: scene.levels.find((l) => l.name === 'Ground').id, top: scene.levels.find((l) => l.name === 'Wall Top').id };
    }, { PLAYER, HERO });
    await G(install);

    player = await openGame(chromium, { who: PLAYER, browser: gm.browser });
    await player.page.waitForFunction((sceneId) => canvas?.ready && !canvas.loading && canvas.scene?.id === sceneId, ids.scene, { timeout: 90000 });
    await P(install);
    console.log(`\nThe Breach from two seats: the Gamemaster, and "${PLAYER}" playing ${HERO}`);

    await check('the player lands on the battle map on the Wall Top, owns their hero and the siege engines, and sees Wanabbul over the wall', async () => {
      const s = await P(async ({ ids, DEMON, HERO }) => {
        const journal = (name) => game.journal.find((j) => j.name.includes(name))?.testUserPermission(game.user, 'OBSERVER') ?? false;
        const seen = await window.seat.until(() => canvas.tokens.get(ids.tokens[DEMON])?.isVisible, 'the player to see Wanabbul').then(() => true, () => false);
        return { gm: game.user.isGM, character: game.user.character?.name, scene: canvas.scene?.name, level: canvas.level?.name,
          hero: game.actors.get(ids.actors[HERO]).isOwner, demon: game.actors.get(ids.actors[DEMON])?.isOwner ?? false,
          ballista: game.actors.get(ids.actors['Wall Ballista']).isOwner, guide: journal('GM Guide'), handouts: journal('Player Handouts'),
          macros: game.macros.filter((m) => m.flags?.sacadia?.adventure === 'the-breach' && m.testUserPermission(game.user, 'OBSERVER')).length, seen };
      }, { ids, DEMON, HERO });
      assert.deepEqual(s, { gm: false, character: HERO, scene: "Chuni's Wall", level: 'Wall Top', hero: true, demon: false, ballista: true,
        guide: false, handouts: true, macros: 0, seen: true });
    });

    await check("the player's spear attack: their roll, the GM's client calls the hit and applies it, and the defense and damage buttons never reach the player", async () => {
      const r = await P(async ({ ids, DEMON, HERO }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[HERO]);
        const out = await seat.attack(a.id, 'Spear Attack', ids.tokens[DEMON], 19);
        return { ...out, ap: a.system.ap.value, secrets: seat.secrets(out.t), buttons: seat.logButtons('applyHp').length };
      }, { ids, DEMON, HERO });
      assert.equal(r.author, PLAYER, 'the card is the player\'s');
      assert.equal(r.toHit, 25, `19 + Proficiency 3 + Power 2 + Spear Mastery 1 (${r.formula})`);
      assert.ok(r.hit, `the card reads Hit (${r.card})`);
      assert.equal(r.damage, 6, '1D6 (3) + 3');
      assert.equal(r.ap, 2, 'one AP spent');
      assert.deepEqual(r.secrets, [], 'no card the player has gives his defense\'s number or carries damage buttons');
      assert.equal(r.buttons, 0, "no damage buttons in the player's chat log");
      const g = await G(async ({ ids, DEMON, t }) => {
        const { seat } = window;
        const w = game.actors.get(ids.actors[DEMON]);
        await seat.until(() => w.system.health.value === 594, `Wanabbul at 594 (is ${w.system.health.value})`);
        return { whisper: seat.since(t).some((m) => (m.whisper ?? []).length && /vs TD 19/.test(seat.text(m.content))) };
      }, { ids, DEMON, t: r.t - 2000 });
      assert.ok(g.whisper, 'the GM has the comparison ("25 vs TD 19") in a whisper');
      await P(({ ids, DEMON }) => window.seat.until(() => game.actors.get(ids.actors[DEMON]).system.health.value === 594, "Wanabbul's Health on the player's client"), { ids, DEMON });
    });

    await check("the player's Call of Fury reaches an ally they don't own: 1 AP banked on Manchuthara by the GM's client", async () => {
      const r = await P(async ({ ids, HERO }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[HERO]);
        seat.answers.amount = 1;
        await seat.use(a.id, 'Call of Fury', ids.tokens.Manchuthara);
        seat.answers.amount = 0;
        return { ap: a.system.ap.value, calls: a.system.classPools.call.value, owns: game.actors.get(ids.actors.Manchuthara).isOwner };
      }, { ids, HERO });
      assert.deepEqual(r, { ap: 0, calls: 5, owns: false }, 'her AP (1 for the call, 1 given) and a Call Point; Manchuthara is not hers');
      await G(({ ids }) => window.seat.until(() => game.actors.get(ids.actors.Manchuthara).getFlag('sacadia', 'apBonusNext') === 1, 'the AP banked on Manchuthara'), { ids });
    });

    await check('the player fires the Wall Ballista: their hero pays 1 AP and both arms unasked, the card reads Hit, and the 8D10 lands only when the GM presses the button in their chat log', async () => {
      // A fresh turn's worth for the hero who crews it.
      await G(({ ids, HERO }) => game.actors.get(ids.actors[HERO]).update({ 'system.ap.value': 3, 'system.exhaustion.leftArm': false, 'system.exhaustion.rightArm': false }), { ids, HERO });
      const r = await P(async ({ ids, DEMON, HERO }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[HERO]);
        await seat.until(() => a.system.ap.value === 3, "the hero's AP on the player's client");
        const asked = seat.asked.length;
        const out = await seat.attack(ids.actors['Wall Ballista'], 'Fire the Ballista', ids.tokens[DEMON], 15);
        const card = seat.since(out.t).find((m) => m.flags?.sacadia?.attack);
        return { ...out, buttons: seat.logButtons('applyHp').length,
          crew: { ap: a.system.ap.value, arms: !!(a.system.exhaustion.leftArm && a.system.exhaustion.rightArm), log: a.system.actionLog.at(-1)?.label ?? '',
            prompts: seat.asked.slice(asked).filter((x) => /crews/i.test(x.title)).length, note: /Crewed by \S+: 1 AP, Two Arms/.test(seat.text(card.content)) } };
      }, { ids, DEMON, HERO });
      assert.ok(r.hit, `15 + 8 against PD 19 (${r.card})`);
      assert.equal(r.damage, 40, 'eight 5s');
      assert.equal(r.buttons, 0, 'the player has no damage buttons');
      assert.deepEqual(r.crew, { ap: 2, arms: true, log: 'Wall Ballista: Fire the Ballista', prompts: 0, note: true }, "the player's one hero crews it, and is charged without a prompt");
      const g = await G(async ({ ids, DEMON }) => {
        const { seat } = window;
        const w = game.actors.get(ids.actors[DEMON]);
        const before = w.system.health.value;
        const button = await seat.until(() => seat.logButtons('applyHp').find((b) => !b.classList.contains('undo') && !b.classList.contains('mark-dead') && b.dataset.hp === '554'),
          `the GM's button for the ballista (buttons: ${seat.logButtons('applyHp').map((b) => b.dataset.hp).join(', ') || 'none in the log'})`);
        button.click();
        await seat.until(() => w.system.health.value === 554, `Wanabbul at 554 (is ${w.system.health.value})`);
        return { before };
      }, { ids, DEMON });
      assert.equal(g.before, 594, 'not applied before the GM pressed it');
    });

    // A check card names the creatures the ability was used on, and only they roll it, once each.
    await check("Wanabbul stomps another hero: the card says who it is for, the player's press is refused, and the GM's press rolls it for that hero", async () => {
      const t0 = await G(async ({ ids, DEMON, OTHER }) => window.seat.use(ids.actors[DEMON], 'Stomp', ids.tokens[OTHER]), { ids, DEMON, OTHER });
      const p = await P(async ({ ids, HERO, t0 }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[HERO]);
        canvas.tokens.get(ids.tokens[HERO]).control({ releaseOthers: true }); // their own hero selected: the check still isn't theirs
        const button = await seat.until(() => seat.saveButton(t0), "the Roll Save button in the player's chat log");
        seat.dice.d20 = 2;
        const t = Date.now();
        button.click();
        await seat.sleep(1500);
        return { dimmed: button.classList.contains('not-yours'), names: button.parentElement.querySelector('.save-for')?.textContent.trim() ?? '',
          prone: a.statuses.has('prone'), cards: seat.since(t).filter((m) => /save-card/.test(m.content)).length };
      }, { ids, HERO, t0 });
      assert.deepEqual(p, { dimmed: true, names: `For ${OTHER}`, prone: false, cards: 0 });
      const g = await G(async ({ ids, OTHER, t0 }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[OTHER]);
        canvas.tokens.releaseAll(); // nobody selected: the card's one target rolls
        const button = await seat.until(() => seat.saveButton(t0), "the Roll Save button in the GM's chat log");
        seat.dice.d20 = 2;
        const t = Date.now();
        button.click();
        await seat.until(() => a.statuses.has('prone'), `${OTHER} Prone on four 2s`);
        const card = await seat.until(() => seat.since(t).find((m) => /save-card/.test(m.content)), "the GM's check card");
        return { dice: card.rolls[0].dice[0].number, saver: card.flags.sacadia?.saveOf?.saver === a.uuid };
      }, { ids, OTHER, t0 });
      assert.deepEqual(g, { dice: 4, saver: true }, 'one check and three more for his size (3X disadvantage), rolled for the hero the card names');
    });

    await check("Wanabbul stomps the player's hero: with the ballista still selected, Roll Save in their own chat log rolls their hero, Prone on both clients, and a second press rolls nothing", async () => {
      const t0 = await G(async ({ ids, DEMON, HERO }) => window.seat.use(ids.actors[DEMON], 'Stomp', ids.tokens[HERO]), { ids, DEMON, HERO });
      const r = await P(async ({ ids, HERO, t0 }) => {
        const { seat } = window;
        const a = game.actors.get(ids.actors[HERO]);
        canvas.tokens.get(ids.tokens['Wall Ballista']).control({ releaseOthers: true }); // the engine they fired last
        const button = await seat.until(() => seat.saveButton(t0), "the Roll Save button in the player's chat log");
        seat.dice.d20 = 2;
        const t = Date.now();
        button.click();
        await seat.until(() => a.statuses.has('prone'), `${HERO} Prone on four 2s`);
        const card = await seat.until(() => seat.since(t).find((m) => /save-card/.test(m.content)), "the player's check card");
        button.click(); // once each
        await seat.sleep(1500);
        // An enemy's Check DC is the GM's: the player's button and their own result card don't print it.
        const shown = await seat.until(() => document.querySelector(`[data-message-id="${card.id}"] .card-header`), "the check's card in the player's chat log");
        return { dc: Number(button.dataset.dc), author: card.author?.name, dice: card.rolls[0].dice[0].number, dimmed: button.classList.contains('not-yours'),
          cards: seat.since(t).filter((m) => /save-card/.test(m.content)).length,
          label: seat.text(button.innerHTML), result: /Check DC/.test(shown.textContent) };
      }, { ids, HERO, t0 });
      assert.deepEqual(r, { dc: 17, author: PLAYER, dice: 4, dimmed: false, cards: 1, label: 'Roll Save (Power)', result: false });
      const seen = await G(({ t0 }) => {
        const { seat } = window;
        const result = seat.since(t0).find((m) => /save-card/.test(m.content));
        return { label: seat.text(seat.saveButton(t0).innerHTML), result: /Check DC 17/.test(document.querySelector(`[data-message-id="${result.id}"] .card-header`)?.textContent ?? '') };
      }, { t0 });
      assert.deepEqual(seen, { label: 'Roll Save (Check DC 17 · Power)', result: true }, 'the GM reads the number on both');
      await G(({ ids, HERO }) => window.seat.until(() => game.actors.get(ids.actors[HERO]).statuses.has('prone'), 'Prone on the GM\'s client'), { ids, HERO });
    });

    await check("Wanabbul bites the player's hero: nothing changes until the GM presses the button, then the player sees their Health fall", async () => {
      const g = await G(async ({ ids, DEMON, HERO }) => {
        const { seat } = window;
        const out = await seat.attack(ids.actors[DEMON], 'Bite', ids.tokens[HERO], 15);
        const h = game.actors.get(ids.actors[HERO]);
        const before = h.system.health.value;
        const button = await seat.until(() => seat.logButtons('applyHp').find((b) => !b.classList.contains('undo') && !b.classList.contains('mark-dead') && b.dataset.hp === '50'),
          `the GM's button for the bite (buttons: ${seat.logButtons('applyHp').map((b) => b.dataset.hp).join(', ') || 'none'})`);
        button.click();
        return { ...out, before };
      }, { ids, DEMON, HERO });
      assert.ok(g.hit, `15 + 12 against PD 24 (${g.card})`);
      assert.equal(g.damage, 15, '2D10 (two 5s) + 5');
      assert.equal(g.before, 65, 'not applied before the GM pressed it');
      const p = await P(async ({ ids, HERO, t }) => {
        const { seat } = window;
        const h = game.actors.get(ids.actors[HERO]);
        await seat.until(() => h.system.health.value === 50, `${HERO} at 50 on the player's client (is ${h.system.health.value})`);
        return { secrets: seat.secrets(t), buttons: seat.logButtons('applyHp').length, sees: seat.since(t).some((m) => m.flags?.sacadia?.attack) };
      }, { ids, HERO, t: g.t });
      assert.deepEqual(p, { secrets: [], buttons: 0, sees: true }, "the player sees the demon's roll, and none of the GM's side of it");
    });

    await check("the player's hotbar macro is filed under their name on the GM's side, out of the GM's way, and stays on the player's bar", async () => {
      const made = await P(async ({ ids, HERO }) => {
        const { seat } = window;
        const item = game.actors.get(ids.actors[HERO]).items.find((i) => i.name === 'Spear Attack');
        Hooks.call('hotbarDrop', ui.hotbar, { type: 'Item', uuid: item.uuid }, 5);
        const macro = await seat.until(() => game.macros.find((m) => m.flags?.sacadia?.itemMacro && m.name === item.name && m.author === game.user), 'the macro to be made');
        await seat.until(() => game.user.hotbar[5] === macro.id, 'it on the bar');
        return macro.id;
      }, { ids, HERO });
      const g = await G(async ({ id }) => {
        const { seat } = window;
        window.seatMacro = id;
        const m = await seat.until(() => game.macros.get(id), "the macro on the GM's client");
        await seat.until(() => m.folder, "the GM's client to file it");
        return { folder: m.folder.name, key: m.folder.flags?.sacadia?.playerMacros, parent: m.folder.folder?.flags?.sacadia?.playerMacros, parentName: m.folder.folder?.name };
      }, { id: made });
      assert.deepEqual(g, { folder: PLAYER, key: ids.user, parent: 'root', parentName: "Players' Hotbar" });
      const kept = await P(({ id }) => window.seat.until(() => game.macros.get(id)?.folder && game.user.hotbar[5] === id, "the player's bar still holding it").then(() => true, () => false), { id: made });
      assert.ok(kept, "it is still in the player's hotbar slot");
    });

    await check("travel roles: the GM asks for the day's checks, the roll opens on the player's own client with the pace on it, the GM's client logs it, and it can't be rolled twice", async () => {
      // The journey is on the world map, which neither seat is viewing: the ask goes by chat. Only the player's hero is
      // a player's, so she is the party.
      const promptsBefore = await P(() => { window.seat.dice.d20 = 13; return window.seat.asked.length; });
      const asked = await G(async ({ ids, HERO }) => {
        const world = window.seatCreated.Scene.find((s) => s.flags.sacadia?.travel);
        const { askTravelRolls } = await import(foundry.utils.getRoute('systems/sacadia/module/rules/travel-roles.mjs'));
        await world.update({ 'flags.sacadia.travel.pace': 'slow', [`flags.sacadia.travel.roles.${ids.actors[HERO]}`]: { role: 'navigate', talent: 'talent:perception', helps: '' } });
        const t = Date.now();
        const card = await askTravelRolls(world);
        return { t, world: world.id, card: card?.id ?? null, actors: card?.flags.sacadia.travelAsk.actors ?? [], gmAsked: window.seat.asked.length };
      }, { ids, HERO });
      assert.deepEqual(asked.actors, [ids.actors[HERO]], 'the ask names the hero who rolls');
      const p = await P(async ({ ids, HERO, asked, promptsBefore }) => {
        const { seat } = window;
        const mine = await seat.until(() => seat.since(asked.t).find((m) => m.flags?.sacadia?.travelRoll?.actor === ids.actors[HERO]), "the player's check to be rolled");
        const world = game.scenes.get(asked.world);
        await seat.until(() => world.flags.sacadia.travel.today?.rolls?.[ids.actors[HERO]], "the GM's client to log it");
        // The card's button for it is gone from the player's log; pressing the roll again by hand logs nothing more.
        const { rollTravelRole } = await import(foundry.utils.getRoute('systems/sacadia/module/rules/travel-roles.mjs'));
        const again = await rollTravelRole({ scene: asked.world, day: 1, actor: ids.actors[HERO] });
        await seat.sleep(400);
        // (The dice: one, and one more for each level of advantage or disadvantage left: the slow pace's level, one
        // against it if she is untrained, and her own.)
        const hero = game.actors.get(ids.actors[HERO]);
        const levels = 1 + (hero.system.talents.perception.proficient ? 0 : -1) + (hero.system.advantage?.trait ?? 0) - (hero.system.disadvantage?.trait ?? 0);
        return { author: mine.author?.name, note: /Navigate, day 1/.test(mine.content), pace: /Pace: Slow/.test(mine.content), dice: mine.rolls[0].dice[0].number,
          expected: 1 + Math.abs(levels),
          prompts: seat.asked.length - promptsBefore, logged: world.flags.sacadia.travel.today.rolls[ids.actors[HERO]], total: mine.rolls[0].total,
          again, cards: seat.since(asked.t).filter((m) => m.flags?.sacadia?.travelRoll).length,
          button: !!document.querySelector(`[data-message-id="${asked.card}"] [data-action="travelRoll"]`) };
      }, { ids, HERO, asked, promptsBefore });
      assert.equal(p.author, PLAYER, 'the player rolled it, on their own client');
      assert.ok(p.note && p.pace, "the card names the role and the day, and the slow pace's advantage (p.291)");
      assert.equal(p.dice, p.expected, 'the pace is on the dice rolled');
      assert.ok(p.prompts >= 1, 'the prompt opened for the player');
      assert.deepEqual(p.logged, { total: p.total, d20: 13, fates: [] }, "logged by the GM's client as rolled");
      assert.deepEqual([p.again, p.cards, p.button], [null, 1, false], 'once logged it is not rolled again, and its button is gone');
      const g = await G(async ({ ids, HERO, asked }) => {
        const world = game.scenes.get(asked.world);
        const out = { gmPrompts: window.seat.asked.length - asked.gmAsked, logged: world.flags.sacadia.travel.today.rolls[ids.actors[HERO]] };
        const { deleteKey, replaceWith } = await import(foundry.utils.getRoute('systems/sacadia/module/helpers/update-ops.mjs'));
        await world.update({ 'flags.sacadia.travel.pace': 'normal', 'flags.sacadia.travel.today.rolls': replaceWith({}), [`flags.sacadia.travel.roles.${ids.actors[HERO]}`]: deleteKey() });
        return out;
      }, { ids, HERO, asked });
      assert.equal(g.gmPrompts, 0, 'the GM was not asked to roll it');
      assert.deepEqual(g.logged, p.logged);
    });

    await check("in combat, on their turn, the player's own drag is counted and paid for: the GM's client adds the feet and logs the free 5 Foot Adjust, and both seats read it", async () => {
      // The fight the adventure prepared, started as the table starts it: it is the one both trackers show, and the
      // system reads the combat the tracker shows.
      const combatId = await G(async ({ ids, HERO }) => {
        const combat = game.combats.find((c) => c.scene?.id === canvas.scene.id);
        await combat.startCombat();
        await window.seat.until(() => game.combat === combat && combat.started, 'the combat to start');
        await window.seat.sleep(800); // the first turn's start writes its resets
        // Her turn: a move is charged only to the creature whose turn it is.
        const hers = combat.turns.findIndex((c) => c.tokenId === ids.tokens[HERO]);
        if (combat.turn !== hers) {
          await combat.update({ turn: hers });
          await window.seat.until(() => game.combat.combatant?.tokenId === ids.tokens[HERO], 'her turn');
          await window.seat.sleep(800);
        }
        return combat.id;
      }, { ids, HERO });
      const p = await P(async ({ ids, HERO, combatId }) => {
        const { seat } = window;
        await seat.until(() => game.combat?.id === combatId && game.combat.started, "the combat on the player's client");
        const t = canvas.scene.tokens.get(ids.tokens[HERO]);
        const size = canvas.grid.size;
        const hero = game.actors.get(ids.actors[HERO]);
        await seat.until(() => game.combat.combatant?.tokenId === ids.tokens[HERO], "her turn on the player's client");
        const before = hero.system.combatState?.movedFeet ?? 0;
        const ap = hero.system.ap.value;
        const logged = hero.system.actionLog.length;
        // One square, whichever way the parapet leaves open: a player's drag, so the walls apply.
        let moved = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const to = { x: t.x + dx * size, y: t.y + dy * size };
          await t.move([to], { method: 'dragging' }).catch(() => false);
          await canvas.tokens.get(t.id)?.movementAnimationPromise;
          if (t.x === to.x && t.y === to.y) { moved = true; break; }
        }
        return { moved, before, ap, logged, feet: canvas.grid.distance };
      }, { ids, HERO, combatId });
      assert.ok(p.moved, 'the player moved their hero one square');
      assert.deepEqual([p.before, p.logged], [0, 0], 'nothing counted or logged before the move');
      const g = await G(async ({ ids, HERO }) => {
        const a = game.actors.get(ids.actors[HERO]);
        await window.seat.until(() => (a.system.combatState?.movedFeet ?? 0) > 0 && a.system.actionLog.length > 0, `the GM's client to count the move and log it (moved ${a.system.combatState?.movedFeet})`);
        await window.seat.sleep(300);
        return { feet: a.system.combatState.movedFeet, spent: a.system.combatState.moveSpent, ap: a.system.ap.value,
          rows: a.system.actionLog.map((e) => `${e.key}${e.auto ? '*' : ''}:${e.spent}`).join(' ') };
      }, { ids, HERO });
      assert.deepEqual(g, { feet: p.feet, spent: p.feet, ap: p.ap, rows: 'basic:fiveFootAdjust*:0' }, "one square, counted once: her free 5 Foot Adjust, logged by the GM's client");
      const seen = await P(async ({ ids, HERO, feet }) => {
        const a = game.actors.get(ids.actors[HERO]);
        await window.seat.until(() => a.system.combatState?.movedFeet === feet && a.system.actionLog.length === 1, "the count and the row on the player's client");
        return a.system.actionLog.map((e) => `${e.key}${e.auto ? '*' : ''}:${e.spent}`).join(' ');
      }, { ids, HERO, feet: p.feet });
      assert.equal(seen, 'basic:fiveFootAdjust*:0', 'and the player reads the same row in their turn log');
      // Back to how the adventure left it, for the checks after this one.
      await G(async ({ ids, HERO, combatId }) => {
        await game.combats.get(combatId).update({ round: 0, turn: null });
        await game.actors.get(ids.actors[HERO]).update({ 'system.combatState.movedFeet': 0, 'system.combatState.moveSpent': 0, 'system.combatState.moveCredit': 0, 'system.actionLog': [] });
      }, { ids, HERO, combatId });
    });

    await check('the stairs: the player walks their hero down, is asked to change level, and from the ground the wall hides Wanabbul', async () => {
      // The GM sets her at the stair head on the walkway (a move no wall stops).
      await G(async ({ ids, HERO }) => {
        const t = canvas.scene.tokens.get(ids.tokens[HERO]);
        const to = { x: canvas.scene.dimensions.sceneX + 1650, y: canvas.scene.dimensions.sceneY + 1700 };
        await t.move([{ ...to, action: 'displace' }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
        await window.seat.until(() => t.x === to.x && t.y === to.y, 'her at the stair head');
      }, { ids, HERO });
      const r = await P(async ({ ids, DEMON, HERO }) => {
        const { seat } = window;
        const t = canvas.scene.tokens.get(ids.tokens[HERO]);
        await seat.until(() => t.y === canvas.scene.dimensions.sceneY + 1700 && canvas.tokens.get(t.id), "her at the stair head, on the player's client");
        await canvas.tokens.get(t.id).movementAnimationPromise;
        canvas.tokens.get(t.id).control({ releaseOthers: true });
        const asked = seat.asked.length;
        // A player's move: the walls apply.
        await t.move([{ x: t.x, y: canvas.scene.dimensions.sceneY + 2400 }]);
        await seat.until(() => t.level === ids.ground, `her on the Ground level (at ${t.x - canvas.scene.dimensions.sceneX},${t.y - canvas.scene.dimensions.sceneY}, level ${canvas.scene.levels.get(t.level)?.name})`);
        await seat.until(() => canvas.ready && !canvas.loading && canvas.level?.id === ids.ground && canvas.tokens.get(ids.tokens[DEMON]), "the player's view to follow her down");
        const hidden = await seat.until(() => !canvas.tokens.get(ids.tokens[DEMON]).isVisible, 'Wanabbul to drop out of sight behind the wall').then(() => true, () => false);
        return { asked: seat.asked.slice(asked).filter((a) => a.level).length, hidden };
      }, { ids, DEMON, HERO });
      assert.deepEqual(r, { asked: 1, hidden: true });
      await G(({ ids, HERO }) => window.seat.until(() => canvas.scene.tokens.get(ids.tokens[HERO]).level === ids.ground, 'her on the Ground level for the GM'), { ids, HERO });
    });
  } catch (err) {
    failed += 1;
    console.error(`  ✘ the two seats never got going\n      ${err?.message ?? err}`);
  } finally {
    await player?.context.close().catch(() => {});
    // Put the world back: what the adventure imported and the chat since.
    await G(async () => {
      const created = window.seatCreated ?? {};
      await game.macros.get(window.seatMacro)?.delete().catch(() => {});
      for (const f of game.folders.filter((x) => x.type === 'Macro' && x.flags?.sacadia?.playerMacros && !x.contents.length).sort((a, b) => b.depth - a.depth)) await f.delete().catch(() => {});
      for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
      await foundry.canvas.animation.CanvasAnimation.terminateAll?.();
      const docs = Object.entries(created).filter(([name]) => name !== 'Folder').flatMap(([, list]) => list).concat(created.Folder ?? []);
      for (const d of docs) { try { if (d && d.collection?.has?.(d.id)) await d.delete(); } catch { /* already gone */ } }
      const msgs = game.messages.filter((m) => (m.timestamp ?? 0) >= (window.seatStarted ?? Infinity)).map((m) => m.id);
      if (msgs.length) await ChatMessage.deleteDocuments(msgs);
    }).catch((err) => console.error(`cleanup: ${err?.message ?? err}`));
  }

  console.log(`\nSeats: ${passed} passed, ${failed} failed`);
  for (const [seat, s] of [['the GM', gm], ['the player', player]]) {
    const ours = (s?.errors ?? []).filter((e) => /systems\/sacadia/.test(e.text) && !/timed out waiting/.test(e.text));
    if (ours.length) { console.log(`\nErrors from the system on ${seat}'s client:`); for (const e of ours.slice(0, 10)) console.log(`  ${e.text.slice(0, 500)}`); }
  }
  await gm.browser.close();
  return failed ? 1 : 0;
}
