import { prepareActiveEffectCategories } from '../helpers/effects.mjs';
import { blackcloudDisadvantage, witchCheckAura } from '../helpers/auras.mjs';
import { openManual } from '../helpers/manual.mjs';
import { resolveModifierValue, checkPrerequisites, resolveLimbSlots, effectiveApCost } from '../helpers/derivation.mjs';
import { planPool, scorePool, checkContext, foldCheckModifiers, statBlockCheckItems } from '../helpers/check-pool.mjs';
import { parseStatBlock } from '../helpers/stat-block.mjs';
import { actorCheckDc } from '../rules/damage.mjs';
import { staleItems, refreshItems } from '../helpers/refresh.mjs';
import { rebuildWeaponAttacks, isVersatile } from '../helpers/weapon-attacks.mjs';
import { deleteKey } from '../helpers/update-ops.mjs';
import { resetActionEconomy } from '../rules/turn.mjs';
import { shortRest, fitfulRest } from '../rules/rest.mjs';
import { LongRest } from '../apps/long-rest.mjs';
import { formatCoins, receive, sellPrice, STARTING_GOLD } from '../helpers/downtime.mjs';
import { priceGc, jewelryCheckItems, runeDeltas, runeChosen, runeSummary } from '../helpers/goods.mjs';
import { toggleLight, useGoods, buyItem, goodsOf, isLightSource, isLanternAddOn } from '../rules/goods.mjs';
import { silverRate } from '../rules/downtime.mjs';
import { rollInitiative } from '../rules/initiative.mjs';
import { AbilityUse } from '../rules/ability-use.mjs';
import { promptCheckSpends, applyConditionDeltas } from '../helpers/conditions.mjs';
import { reachFeet, elevationAfter } from '../helpers/height.mjs';
import { fallFormula } from '../rules/fall.mjs';
import { gearId, confirmWarn } from '../helpers/actor-utils.mjs';
import { REND_KEYS } from '../helpers/rend.mjs';
import { advantageText, cardHead, postRollCard, signed, traitEmblem } from '../helpers/chat-cards.mjs';
import { mergeReceipts, standingAdvantage, traitBonusParts } from '../helpers/roll-breakdown.mjs';
import { sacDialog } from '../helpers/dialogs.mjs';
import { ancestryOf, cultureOf, originChoices, setOrigin } from '../rules/identity.mjs';

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The Tales of Sacadia actor sheet (ApplicationV2 + Handlebars). Handles both the `character`
 * and `npc` actor types; parts and tabs are trimmed per type in {@link _configureRenderOptions}.
 * @extends {ActorSheetV2}
 */
export class SacadiaActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** Registered [hookName, id] pairs for the live range markers; torn down on close. */
  #rangeHooks = null;

  /**
   * Live token positions by id, seeded from `updateToken` changes. In v14 the token *document*'s
   * `x/y` lags well behind an in-flight move (it commits only as the animation settles), so reading it
   * during a refresh measures a stale position — and the render-driven refresh would clobber the
   * correct value. This map is the fresh source of truth every refresh path reads instead.
   */
  #tokenPos = new Map();

  /** This actor's ability pipeline (rules/ability-use.mjs), with the sheet's live token positions. */
  get #use() {
    return new AbilityUse(this.actor, { tokenPos: this.#tokenPos });
  }

  /** Ability cards whose description drawer is open (item ids). Survives re-renders, not reopens. */
  #expandedAbilities = new Set();

  /** Folded sections of the Abilities tab (an ability group's key, `palette`); read from this browser on first use. */
  #folded = null;

  /** The control a key press just used, to hand the focus back to once the sheet has drawn again. */
  #refocus = null;

  /** Whether the specialized talents show as fields to edit (the pencil; adding one turns it on) or as rows like talents. */
  #editSpecialties = false;

  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ['sacadia', 'actor'],
    position: { width: 720, height: 760 },
    window: {
      resizable: true,
      // The in-system manuals, one click from any sheet.
      controls: [{ icon: 'fa-solid fa-book', label: 'SACADIA.Manual.Open', action: 'openManual' },
        { icon: 'fa-solid fa-book-skull', label: 'SACADIA.GmManual.Open', action: 'openGmManual', visible: () => game.user.isGM }],
    },
    form: { submitOnChange: true },
    actions: {
      openManual: () => openManual(),
      openGmManual: () => openManual('', { gm: true }),
      refreshItems: SacadiaActorSheet.#onRefreshItems,
      changeTab: SacadiaActorSheet.#onChangeTab,
      roll: SacadiaActorSheet.#onRoll,
      useAbility: SacadiaActorSheet.#onUseAbility,
      toggleBoost: SacadiaActorSheet.#onToggleBoost,
      toggleExpand: SacadiaActorSheet.#onToggleExpand,
      toggleSection: SacadiaActorSheet.#onToggleSection,
      logBasicAction: SacadiaActorSheet.#onLogBasicAction,
      undoAction: SacadiaActorSheet.#onUndoAction,
      resetTurn: SacadiaActorSheet.#onResetTurn,
      shortRest: SacadiaActorSheet.#onShortRest,
      fitfulRest: SacadiaActorSheet.#onFitfulRest,
      longRest: SacadiaActorSheet.#onLongRest,
      makeChange: SacadiaActorSheet.#onMakeChange,
      startingGold: SacadiaActorSheet.#onStartingGold,
      sellItem: SacadiaActorSheet.#onSellItem,
      editSpecialties: SacadiaActorSheet.#onEditSpecialties,
      toggleLight: SacadiaActorSheet.#onToggleLight,
      useGoods: SacadiaActorSheet.#onUseGoods,
      addInfluence: SacadiaActorSheet.#onAddInfluence,
      removeInfluence: SacadiaActorSheet.#onRemoveInfluence,
      spendInfluence: SacadiaActorSheet.#onSpendInfluence,
      rollInitiative: SacadiaActorSheet.#onRollInitiative,
      toggleEquip: SacadiaActorSheet.#onToggleEquip,
      toggleStorage: SacadiaActorSheet.#onToggleStorage,
      addSpecialty: SacadiaActorSheet.#onAddSpecialty,
      removeSpecialty: SacadiaActorSheet.#onRemoveSpecialty,
      conditionStep: SacadiaActorSheet.#onConditionStep,
      resistCondition: SacadiaActorSheet.#onResistCondition,
      pasteStatBlock: SacadiaActorSheet.#onPasteStatBlock,
      createDoc: SacadiaActorSheet.#onCreateDoc,
      viewDoc: SacadiaActorSheet.#onViewDoc,
      deleteDoc: SacadiaActorSheet.#onDeleteDoc,
      toggleEffect: SacadiaActorSheet.#onToggleEffect,
      openUuid: SacadiaActorSheet.#onOpenUuid,
    },
  };

  /** @override */
  static PARTS = {
    header: { template: 'systems/sacadia/templates/actor/parts/actor-header.hbs' },
    tabs: { template: 'systems/sacadia/templates/actor/parts/actor-tabs.hbs' },
    stats: { template: 'systems/sacadia/templates/actor/parts/actor-stats.hbs', scrollable: [''] },
    abilities: { template: 'systems/sacadia/templates/actor/parts/actor-abilities.hbs', scrollable: [''] },
    conditions: { template: 'systems/sacadia/templates/actor/parts/actor-conditions.hbs', scrollable: [''] },
    inventory: { template: 'systems/sacadia/templates/actor/parts/actor-inventory.hbs', scrollable: [''] },
    biography: { template: 'systems/sacadia/templates/actor/parts/actor-biography.hbs', scrollable: [''] },
    effects: { template: 'systems/sacadia/templates/actor/parts/actor-effects.hbs', scrollable: [''] },
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: 'stats', group: 'primary', icon: 'fa-solid fa-dice-d20', label: 'SACADIA.Tab.Stats' },
        { id: 'abilities', group: 'primary', icon: 'fa-solid fa-hand-fist', label: 'SACADIA.Tab.Abilities' },
        { id: 'conditions', group: 'primary', icon: 'fa-solid fa-heart-crack', label: 'SACADIA.Tab.Conditions' },
        { id: 'inventory', group: 'primary', icon: 'fa-solid fa-box-open', label: 'SACADIA.Tab.Inventory' },
        { id: 'biography', group: 'primary', icon: 'fa-solid fa-book-open', label: 'SACADIA.Tab.Biography' },
        { id: 'effects', group: 'primary', icon: 'fa-solid fa-bolt', label: 'SACADIA.Tab.Effects' },
      ],
      initial: 'stats',
    },
  };

  /* -------------------------------------------- */

  /** Trim which parts (and therefore tabs) render for the lean NPC sheet. @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    const parts = ['header', 'tabs', 'stats', 'abilities', 'conditions'];
    if (this.actor.type === 'character') parts.push('inventory'); // NPCs stay lean (no inventory tab)
    parts.push('biography', 'effects');
    options.parts = parts;
  }

  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;

    // Owned items with a newer compendium version (helpers/refresh.mjs): a notice offers to refresh them.
    const stale = this.isEditable ? await staleItems(actor) : [];
    Object.assign(context, {
      staleItems: stale,
      staleList: stale.map((i) => i.name).join(', '),
      actor,
      system: actor.system,
      flags: actor.flags,
      config: CONFIG.SACADIA,
      isCharacter: actor.type === 'character',
      // An NPC's "Immune to": every condition and state, with the ones it has.
      immunityChoices: actor.type === 'npc' ? [...Object.entries(CONFIG.SACADIA.conditions), ...Object.entries(CONFIG.SACADIA.simpleConditions).filter(([, c]) => c.tone === 'debuff')]
        .map(([value, c]) => ({ value, label: game.i18n.localize(c.label), selected: actor.system.immunities.has(value) })) : [],
      isNpc: actor.type === 'npc',
      editable: this.isEditable,
      // Tab metadata, limited to tabs whose part is actually rendered (the NPC renders a subset).
      tabs: this.#getTabs(options.parts),
    });

    // Both actor types get the ability list (attacks) and the leveled-condition tracker (the
    // automation applies to NPCs too, so the GM must be able to see/set it). Talents and inventory
    // are character-only.
    context.abilityGroups = await this.#prepareAbilityGroups();
    context.conditionGroups = this.#prepareConditionGroups();
    // What's affecting the creature now (the Conditions tab's top): held conditions, most severe first, and token states.
    context.heldConditions = Object.values(context.conditionGroups).flatMap((g) => g.conditions).filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
    context.activeStates = Object.entries(CONFIG.SACADIA.simpleConditions).filter(([k]) => actor.statuses?.has(k))
      .map(([key, cfg]) => ({ key, label: game.i18n.localize(cfg.label), tone: cfg.tone ?? 'neutral',
        rule: game.i18n.localize(`SACADIA.SimpleRule.${key[0].toUpperCase()}${key.slice(1)}`) }));
    context.combatStrip = this.#prepareCombatStrip();
    // The basic-action palette in its groups (movement, offense, utility). Only the Boosts (0 AP) are marked; each
    // chip's tooltip says what it does (book pp.237–238), with its cost and the limbs it uses.
    const loc = (k) => game.i18n.localize(k);
    const esc = foundry.utils.escapeHTML;
    context.basicActionGroups = Object.entries(CONFIG.SACADIA.basicActionKinds).map(([kind, label]) => ({
      kind, label,
      actions: Object.entries(CONFIG.SACADIA.basicActions).filter(([, p]) => p.kind === kind).map(([key, p]) => {
        const cost = [p.ap ? `${p.ap} ${loc('SACADIA.Economy.Ap')}` : loc('SACADIA.BasicAction.Boost'),
          ...(p.limbs ?? []).map((l) => loc(CONFIG.SACADIA.limbs[l] ?? l))].join(' · ');
        // A chip the character has an ability for (Kick, Rend Armor, Help, a weapon's attack) uses that ability.
        const own = this.#basicAbilities(key);
        const uses = own.length === 1 ? game.i18n.format('SACADIA.BasicAction.UsesAbility', { name: own[0].name })
          : (own.length ? loc('SACADIA.BasicAction.UsesOneOf') : '');
        return { key, label: p.label, boost: !p.ap, rolls: own.length > 0,
          tip: `<div class="sac-tip sac-actiontip"><div class="tip-title">${esc(loc(p.label))}</div>`
            + `<div class="tip-cost">${esc(cost)}</div><div class="tip-text">${esc(loc(`SACADIA.BasicAction.Hints.${key}`))}</div>`
            + `${uses ? `<div class="tip-note">${esc(uses)}</div>` : ''}</div>` };
      }),
    }));
    context.sections = { palette: this.#foldedSections().has('palette') };
    // Buffs other creatures put on this one (grants), with who gave them and how they end.
    context.buffs = context.combatStrip.grants;
    // What rides on the next attack: armed Boosts (below) and buffs banked for it (Critical Strike's advantage …).
    context.nextAttack = (actor.system.pendingAttack ?? []).map((p) => ({
      label: p.label,
      text: [p.advantage ? `${Math.abs(p.advantage)}× ${loc(p.advantage > 0 ? 'SACADIA.Roll.AdvShort' : 'SACADIA.Roll.DisadvShort')}` : '',
        p.toHit ? `${signed(p.toHit)} ${loc('SACADIA.Card.ToHit')}` : '', p.damage ? `${signed(p.damage)} ${loc('SACADIA.Card.Damage')}` : '',
        p.dieStep ? `${signed(p.dieStep)} ${loc('SACADIA.Roll.Step')}` : '',
        p.targetCondition ? loc(CONFIG.SACADIA.conditions[p.targetCondition]?.label ?? p.targetCondition) : ''].filter(Boolean).join(' · '),
    }));
    // Armed-boost tray: the boosts currently toggled on, ready for the next matching action to consume.
    const armed = new Set(actor.system.armedBoosts ?? []);
    context.armedBoosts = actor.items
      .filter((i) => i.type === 'ability' && armed.has(i.flags?.sacadia?.catalogId))
      .map((i) => ({ id: i.id, name: i.name }));

    // Header vitals: HP meter fill, AP pips, and the Madness track (with its insanity threshold).
    const hp = actor.system.health ?? {};
    context.hpPct = hp.max > 0 ? Math.round(Math.min(100, Math.max(0, (hp.value / hp.max) * 100))) : 0;
    context.hpState = context.hpPct <= 25 ? 'low' : (context.hpPct <= 50 ? 'hurt' : '');
    if (context.isCharacter) {
      // Max-HP provenance: standard per-level value + the Heritage's + abilities' + manual bonus = derived max.
      const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;
      const bonus = hp.bonus ?? 0;
      const fromAbilities = actor.system.bonuses?.healthMax ?? 0;
      context.hpTip = [
        `<strong>${game.i18n.localize('SACADIA.Resource.MaxHealth')}</strong>`,
        `${game.i18n.localize('SACADIA.Resource.HealthStandard')} ${hp.standardMax ?? 0}`,
        ...(hp.heritage ? [`${game.i18n.localize('SACADIA.Resource.HealthHeritage')} +${hp.heritage}`] : []),
        ...(fromAbilities ? [`${game.i18n.localize('SACADIA.Resource.HealthAbilities')} ${signed(fromAbilities)}`] : []),
        `${game.i18n.localize('SACADIA.Resource.HealthAdjust')} ${signed(bonus)}`,
        `<strong>${game.i18n.localize('SACADIA.Defense.TipTotal')} ${hp.max ?? 0}</strong>`,
      ].join('<br>');
      const ap = actor.system.ap ?? {};
      context.apPips = ap.max > 0 && ap.max <= 8
        ? Array.from({ length: ap.max }, (_, i) => ({ on: i < ap.value })) : null;
      context.apText = `${ap.value}/${ap.max}`;
      // Reaction economy pips (book p.237). Shown as filled/empty dots like AP; a mid-round grant can
      // push value past max, so size the track to the larger of the two.
      const rx = actor.system.reaction ?? {};
      const rxSlots = Math.max(rx.max ?? 1, rx.value ?? 0);
      context.reactionPips = rxSlots > 0 && rxSlots <= 8
        ? Array.from({ length: rxSlots }, (_, i) => ({ on: i < (rx.value ?? 0) })) : null;
      context.reactionText = `${rx.value ?? 0}/${rx.max ?? 1}`;
      const madVal = actor.system.conditions?.madness?.value ?? 0;
      context.insane = actor.statuses?.has?.('insane') ?? false;
      // The track earns header space when it's in play: any current Madness, Insane, or an Oracle.
      context.showMadness = madVal > 0 || context.insane
        || ['primary', 'secondary'].some((s) => actor.system.professions?.[s]?.key === 'oracle');
      context.madnessPips = Array.from({ length: 6 }, (_, i) => ({ on: i < madVal, threshold: i === 5 }));
      context.defTooltips = this.#prepareDefenseTooltips();
      context.identity = this.#identityLine();
    }
    // A defense that conditions, token states or others' buffs are moving right now is tinted (down red, up green); an
    // NPC's tooltip (its boxes hold the stat block's numbers) says what attacks roll against meanwhile.
    const shifts = this.#defenseShifts();
    context.defShifts = Object.fromEntries(Object.entries(shifts).map(([k, v]) => [k, v < 0 ? 'shifted-down' : (v > 0 ? 'shifted-up' : '')]));
    if (!context.isCharacter) {
      context.npcDefTips = Object.fromEntries(Object.entries(actor.system.defenses ?? {}).map(([k, d]) => [k, [d.label,
        d.supersededByAd ? game.i18n.localize('SACADIA.Defense.AD') : '',
        shifts[k] ? `${game.i18n.localize('SACADIA.Defense.Now')} ${d.value}` : ''].filter(Boolean).join(' — ')]));
    }
    // Short defense labels for the compact header readouts (the full name is in each tile's tooltip).
    context.defShort = Object.fromEntries(['ad', 'pd', 'td', 'md', 'dr']
      .map((k) => [k, game.i18n.localize(`SACADIA.Defense.${k.toUpperCase()}Short`)]));
    if (context.isCharacter) {
      context.talentGroups = this.#prepareTalentGroups();
      context.talentChoices = Object.fromEntries(Object.entries(CONFIG.SACADIA.talents).map(([k, t]) => [k, t.label]));
      context.specialties = this.#prepareSpecialties();
      context.editSpecialties = this.#editSpecialties && context.specialties.length > 0;
      context.traitExpertise = this.#prepareTraitExpertise();
      context.inventory = this.#prepareInventory();
      context.classPools = this.#prepareClassPools();
      context.isHulinari = ['primary', 'secondary'].some((s) => actor.system.professions?.[s]?.key === 'hulinari_warrior');
      context.origin = await this.#prepareOrigin();
      context.crackedRolls = actor.system.professionResources?.oracle?.cracked ?? [];
    }

    // The Story (an NPC's notes) is rich text, shown as written; the background prompts are plain textareas bound to their
    // fields. A story typed while its box was a plain one has no markup: its line breaks become paragraphs.
    const story = actor.system.biography ?? '';
    const storyHtml = /<[a-z][^>]*>/i.test(story) ? story
      : story.split(/\n{2,}/).filter((para) => para.trim()).map((para) => `<p>${esc(para).replace(/\n/g, '<br>')}</p>`).join('');
    context.story = { value: storyHtml,
      enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(storyHtml,
        { secrets: actor.isOwner, rollData: actor.getRollData(), relativeTo: actor }) };

    // Active effects.
    context.effects = prepareActiveEffectCategories(actor.allApplicableEffects());

    return context;
  }

  /**
   * Build tab metadata from {@link SacadiaActorSheet.TABS}, keeping only tabs whose part is being
   * rendered, and marking the active one. Self-contained so it does not depend on framework
   * internals for populating `context.tabs`; the framework still binds the nav clicks.
   * @param {string[]} parts  The part ids being rendered this pass.
   * @returns {Record<string, object>}
   */
  #getTabs(parts) {
    const group = 'primary';
    const config = this.constructor.TABS[group];
    this.tabGroups ??= {};
    this.tabGroups[group] ||= config.initial;
    const tabs = {};
    for (const tab of config.tabs) {
      if (!parts.includes(tab.id)) continue; // tab's content part isn't rendered
      tabs[tab.id] = { ...tab };
    }
    // Guarantee the active tab is one that actually rendered (matters for the NPC subset).
    if (!tabs[this.tabGroups[group]]) this.tabGroups[group] = Object.keys(tabs)[0];
    // A character's Biography tab also holds the build (professions, level, size, resistances): call it Character.
    if (tabs.biography && this.actor.type === 'character') tabs.biography.label = 'SACADIA.Tab.Character';
    // The Conditions tab says how much is affecting the creature, so it's seen from any tab.
    if (tabs.conditions) {
      const sys = this.actor.system;
      tabs.conditions.count = Object.keys(CONFIG.SACADIA.conditions).filter((k) => (sys.conditions?.[k]?.value ?? 0) > 0).length
        + Object.keys(CONFIG.SACADIA.simpleConditions).filter((k) => this.actor.statuses?.has(k)).length
        + this.actor.effects.filter((e) => e.flags?.sacadia?.grantedBy && !e.disabled).length;
    }
    for (const [id, tab] of Object.entries(tabs)) {
      tab.active = id === this.tabGroups[group];
      tab.cssClass = tab.active ? 'active' : '';
    }
    return tabs;
  }

  /**
   * The header's one-line summary of the build, edited on the Character tab: "Soldier 5 · Oracle 2 · Level 7 · Medium ·
   * Resists fire 5".
   * @returns {string}
   */
  #identityLine() {
    const sys = this.actor.system;
    const loc = (k) => (k ? game.i18n.localize(k) : '');
    // Each part is a name, with its number (a profession's level, the character level) set in gold beside it.
    const parts = ['primary', 'secondary'].map((slot) => sys.professions?.[slot])
      .filter((p) => p?.key).map((p) => ({ label: loc(CONFIG.SACADIA.professions[p.key]), n: p.level ?? 0 }));
    parts.push({ label: loc('SACADIA.Header.Level'), n: sys.level ?? 1 });
    if (sys.size) parts.push({ label: loc(CONFIG.SACADIA.sizes[sys.size]) });
    if (sys.resistances?.trim()) parts.push({ label: game.i18n.format('SACADIA.Header.Resists', { list: sys.resistances.trim() }), quiet: true });
    return parts;
  }

  /**
   * The Character tab's Identity: the Heritage (its HP, size and lifespan, and the choice it asks for), the ancestry and
   * culture lists to choose from (the compendiums' and the world's; ancestries of the Heritage only), the culture's Binding
   * Laws, subcultures and talent choice, and what they've granted (rules/identity.mjs).
   */
  async #prepareOrigin() {
    const actor = this.actor;
    const id = actor.system.identity ?? {};
    const loc = (k) => (k ? game.i18n.localize(k) : '');
    const info = CONFIG.SACADIA.heritageInfo[id.heritage] ?? null;
    const culture = cultureOf(actor);
    const ancestry = ancestryOf(actor);
    const choices = await originChoices();
    const cultureNames = Object.fromEntries(choices.culture.filter((c) => c.culture).map((c) => [c.culture, c.name]));
    /** The select's option groups: the compendiums', each culture's (ancestries), and the world's; the held one is chosen. */
    const options = (kind, held, written, keep) => {
      const source = held?.flags?.sacadia?.originSource ?? '';
      const listed = choices[kind].filter(keep);
      const groups = [];
      const none = { value: '', label: '—' };
      const top = [none];
      if (held && !listed.some((c) => c.uuid === source)) top.push({ value: '__held', label: held.name, selected: true });
      else if (!held && written) top.push({ value: '__held', label: game.i18n.format('SACADIA.Origin.AsWritten', { name: written }), selected: true });
      groups.push({ label: '', options: top });
      const by = new Map();
      for (const c of listed) {
        const g = c.world ? loc('SACADIA.Origin.WorldItems') : (kind === 'ancestry' && c.culture ? (cultureNames[c.culture] ?? c.culture) : loc(`SACADIA.Origin.Book.${kind}`));
        if (!by.has(g)) by.set(g, []);
        by.get(g).push({ value: c.uuid, label: c.name, selected: !!held && c.uuid === source });
      }
      for (const [label, opts] of by) groups.push({ label, options: opts });
      groups.push({ label: '', options: [{ value: '__new', label: loc(`SACADIA.Origin.New.${kind}`) }] });
      return groups;
    };
    const granted = actor.items.filter((i) => i.flags?.sacadia?.identityGrant).map((i) => ({ id: i.id, name: i.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      heritage: info ? {
        hp: info.hp, size: ancestry?.system.size || info.size, lifespan: ancestry?.system.lifespan || info.lifespan,
        choice: info.choice ? { label: loc(info.choice.label), options: Object.fromEntries(Object.entries(info.choice.options).map(([k, v]) => [k, loc(v)])),
          value: id.heritageChoice ?? '' } : null,
      } : null,
      ancestry: { item: ancestry, groups: options('ancestry', ancestry, id.ancestry, (c) => !id.heritage || !c.heritage || c.heritage === id.heritage) },
      culture: {
        item: culture, groups: options('culture', culture, id.culture, () => true),
        laws: culture?.system.laws ?? [],
        subcultures: culture?.system.subcultures?.length ? Object.fromEntries(culture.system.subcultures.map((s) => [s, s])) : null,
        subculture: culture?.system.subculture ?? '',
        options: culture?.system.options?.length ? Object.fromEntries(culture.system.options.map((o) => [o.key, o.label || o.key])) : null,
        choice: culture?.system.choice ?? '',
        journal: culture?.system.journal ?? '',
      },
      granted,
    };
  }

  /**
   * Build the 29 talents grouped by CONFIG category, each decorated with its localized label,
   * governing stat, and the actor's proficiency flag — ready for the Stats-tab template.
   * @returns {Record<string, {label: string, talents: object[]}>}
   */
  #prepareTalentGroups() {
    const groups = {};
    for (const [catKey, catLabel] of Object.entries(CONFIG.SACADIA.talentCategories)) {
      groups[catKey] = { label: catLabel, talents: [] };
    }
    for (const [key, talent] of Object.entries(CONFIG.SACADIA.talents)) {
      groups[talent.category]?.talents.push({
        key,
        label: talent.label,
        stat: talent.stat,
        proficient: this.actor.system.talents?.[key]?.proficient ?? false,
      });
    }
    return groups;
  }

  /**
   * The Trait Expertise slots (Stats tab): each is a reroll-one-failed-d20 toggle tied to a specific
   * trait drawn from the *primary* profession (CONFIG.professionTraitExpertise) — Oracle → Wiles/Fate,
   * etc. Most professions grant two; Hulinari Warrior grants one. Empty when no primary profession is
   * set (there are no traits to name), so the template shows a hint instead of anonymous checkboxes.
   * @returns {Array<{slot: string, name: string, statLabel: string, on: boolean}>}
   */
  #prepareTraitExpertise() {
    const primary = this.actor.system.professions?.primary?.key;
    const traits = [...(CONFIG.SACADIA.professionTraitExpertise[primary] ?? [])];
    // An ability can give one too (a Hulinari form's "You have Check Expertise in Finesse"), while a slot is free.
    for (const item of this.actor.items) {
      const t = item.type === 'ability' ? item.flags?.sacadia?.expertise : null;
      if (t && !traits.includes(t) && traits.length < 2) traits.push(t);
    }
    return traits.map((statKey, i) => {
      const slot = `slot${i + 1}`;
      return {
        slot,
        name: `system.traitExpertise.${slot}`,
        statLabel: CONFIG.SACADIA.stats[statKey] ?? statKey,
        on: this.actor.system.traitExpertise?.[slot] ?? false,
      };
    });
  }

  /**
   * Group the actor's embedded `ability` Items into the Abilities-tab sub-lists by tag, in the order they're reached
   * for in a fight: what's used (actions, reactions and boosts, Lore, the basic actions), then what's only read (the
   * passives). A group with nothing in it is left out; a folded one keeps its heading and count.
   * @returns {Record<string, {label: string, items: object[], collapsed: boolean}>}
   */
  async #prepareAbilityGroups() {
    const groups = {
      active: { label: 'SACADIA.AbilityGroup.Active', items: [] },
      reactionsBoosts: { label: 'SACADIA.AbilityGroup.ReactionsBoosts', items: [] },
      lore: { label: 'SACADIA.AbilityGroup.Lore', items: [] },
      // The book's basic actions & reactions (Kick, Block, the Opportunity Attacks …), auto-granted to
      // every character — kept in their own list so they don't crowd the profession abilities.
      basic: { label: 'SACADIA.AbilityGroup.Basic', items: [] },
      passive: { label: 'SACADIA.AbilityGroup.Passive', items: [] },
    };
    for (const item of this.actor.items) {
      if (item.type !== 'ability') continue;
      const tag = item.system.tag;
      const vm = await this.#abilityViewModel(item);
      if (item.flags?.sacadia?.basic) groups.basic.items.push(vm);
      else if (['action', 'focus', 'ceremony'].includes(tag)) groups.active.items.push(vm);
      else if (tag === 'passive') groups.passive.items.push(vm);
      else if (['reaction', 'boost'].includes(tag)) groups.reactionsBoosts.items.push(vm);
      else if (tag === 'lore') groups.lore.items.push(vm);
    }
    const folded = this.#foldedSections();
    for (const [key, group] of Object.entries(groups)) {
      if (!group.items.length) delete groups[key];
      else group.collapsed = folded.has(key);
    }
    return groups;
  }

  /** The Abilities tab's folded sections (ability groups, the basic-action palette), kept per character in this browser. */
  #foldedSections() {
    if (!this.#folded) {
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem(`sacadia.folded.${this.actor.id}`) ?? '[]'); } catch { /* unreadable: nothing folded */ }
      this.#folded = new Set(Array.isArray(saved) ? saved : []);
    }
    return this.#folded;
  }

  /** Fold or unfold a section of the Abilities tab (its heading is the switch). */
  static #onToggleSection(event, target) {
    const key = target.dataset.section;
    if (!key) return;
    const folded = this.#foldedSections();
    if (!folded.delete(key)) folded.add(key);
    try { localStorage.setItem(`sacadia.folded.${this.actor.id}`, JSON.stringify([...folded])); } catch { /* private window: this session only */ }
    this.render({ parts: ['abilities'] });
  }

  /**
   * Build one ability card's view model: cost / madness / range / attack chips, the bound weapon,
   * and (when its drawer is open) the enriched description. Madness badges use the book's own
   * annotation grammar — P:I, P:MX, M+…, M−… — so the sheet reads like the source.
   */
  async #abilityViewModel(item) {
    const sys = item.system;
    const mad = sys.madness ?? {};
    const madBadges = [];
    if (mad.insaneOnly) madBadges.push('P:I');
    if (mad.prereq != null && mad.prereq > 0) madBadges.push(`P:M${mad.prereq}`);
    if (mad.gain) madBadges.push(`M +${mad.gain}`);
    if (mad.spend) madBadges.push(`M −${mad.spend === 'T' ? 'X' : mad.spend}`);
    const range = sys.range ?? {};
    const rangeText = range.value
      ? `${range.value} ${game.i18n.localize('SACADIA.Range.Feet')}`
      : (range.type ? game.i18n.localize(CONFIG.SACADIA.rangeTypes[range.type] ?? '') : '');
    // First attack activity's target defense → "vs MD" beside a crosshairs glyph ("Attack vs Mind Defense" in its
    // tooltip); the bound weapon rides along.
    const atk = (sys.activities ?? []).find((a) => a.type === 'attack');
    const def = atk?.attack?.defense?.toUpperCase();
    const attackText = atk
      ? (def ? `${game.i18n.localize('SACADIA.Card.Vs')} ${game.i18n.localize(`SACADIA.Defense.${def}Short`)}`
        : game.i18n.localize('SACADIA.Activity.Attack'))
      : '';
    const attackLong = def ? `${game.i18n.localize('SACADIA.Activity.Attack')} vs ${game.i18n.localize(`SACADIA.Defense.${def}`)}` : '';
    const weapon = atk ? this.#use.resolveWeapon(item) : null;
    const pool = sys.costs?.pool ?? {};
    const poolText = pool.key && (pool.amount > 0 || pool.variable)
      ? `${pool.amount > 0 ? pool.amount : 'X'} ${game.i18n.localize(CONFIG.SACADIA.pools[pool.key] ?? '')}`
      : '';
    const expanded = this.#expandedAbilities.has(item.id);
    // Boost abilities are *armed* (toggled), not rolled: clicking arms/disarms them (see #onUseAbility).
    const isBoost = !!sys.boost?.appliesTo?.kind;
    const armed = isBoost && (this.actor.system.armedBoosts ?? []).includes(item.flags?.sacadia?.catalogId);
    return {
      id: item.id, img: item.img, name: item.name,
      tagLabel: CONFIG.SACADIA.abilityTags[sys.tag] ?? '',
      apCost: sys.isActive ? (sys.costs?.ap ?? 1) : 0,
      cspCost: sys.costs?.csp ?? 0,
      poolText, madBadges, rangeText,
      loreText: (sys.costs?.lore ?? 0) > 0 ? game.i18n.format('SACADIA.Lore.Cost', { n: sys.costs.lore }) : '',
      rangeValue: range.value ?? null,
      attackText, attackLong, hasSave: sys.hasSave,
      // A passive (no tag, nothing to roll) shows the start of what it does instead of an empty line.
      summary: (!sys.isActive && !isBoost && !sys.tag?.match(/reaction|boost|focus/)) ? SacadiaActorSheet.#summary(sys.description) : '',
      weaponName: weapon?.name ?? '',
      isBoost, armed,
      picks: SacadiaActorSheet.#picksViewModel(item),
      rollTip: this.#abilityRollTip(item, weapon),
      expanded,
      enrichedDescription: expanded
        ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.description ?? '',
          { secrets: this.actor.isOwner, rollData: this.actor.getRollData(), relativeTo: item })
        : '',
    };
  }

  /**
   * The start of an ability's description as one plain line (for a passive's card): tags, enrichers (`@UUID[…]{label}`
   * keeps its label, inline rolls their formula) and spacing removed. The card's CSS ends it with an ellipsis.
   */
  static #summary(html) {
    const text = String(html ?? '')
      .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, '$1').replace(/@\w+\[([^\]]*)\]/g, '$1')
      .replace(/\[\[\/?\w*\s*([^\]]*)\]\]/g, '$1')
      .replace(/<[^>]+>/g, ' ');
    const el = document.createElement('textarea');
    el.innerHTML = text; // decodes entities
    return el.value.replace(/\s+/g, ' ').trim().slice(0, 180);
  }

  /**
   * The permanent-pick selects for an ability card (see item-ability `pick` / `pick2`): for each, the choice list for its
   * kind (weapon types / conditions / pools / limbs …), narrowed by `options`, the chosen value, and a label when it has
   * one. A pick whose `requires` doesn't hold (Favored Style's Fontmade element, when you don't favor Fontmade) is left out.
   * @returns {{slot: number, kind: string, label: string, choices: Record<string,string>, value: string, weapon: boolean, hint: string}[]}
   */
  static #picksViewModel(item) {
    const out = [];
    let opts = null;
    for (const slot of [1, 2]) {
      const pick = item.system[slot === 2 ? 'pick2' : 'pick'];
      if (!pick?.kind) continue;
      if (pick.requires?.length) {
        opts ??= item.actor?.system._rollOptions?.() ?? {};
        if (!pick.requires.every((a) => opts[a])) continue;
      }
      const { choices, value } = SacadiaActorSheet.#pickChoices(item, pick, slot);
      const weapon = pick.kind === 'divineWeapon' || pick.kind === 'namedWeapon';
      out.push({ slot, kind: pick.kind, label: pick.label ? game.i18n.localize(pick.label) : '', choices, value, weapon,
        hint: game.i18n.localize(weapon ? 'SACADIA.Pick.WeaponHint' : 'SACADIA.Pick.Hint') });
    }
    return out;
  }

  /** One pick's choices and current value. */
  static #pickChoices(item, pick, slot) {
    const S = CONFIG.SACADIA;
    const actor = item.actor;
    const choices = { '': game.i18n.localize('SACADIA.Pick.Choose') };
    const cur = item.getFlag('sacadia', slot === 2 ? 'pickValue2' : 'pickValue') ?? '';
    // A specific creature (The Vengeance): the creatures on the current scene, plus the one already chosen
    // (kept by name when it's not on this scene).
    if (pick.kind === 'creature') {
      if (cur) choices[cur] = item.getFlag('sacadia', 'pickLabel') || cur;
      for (const t of canvas?.tokens?.placeables ?? []) {
        if (t.actor && t.actor.id !== actor?.id) choices[t.actor.id] = t.actor.name;
      }
      return { choices, value: cur };
    }
    // A weapon you own, designated on the weapon itself. The divine weapon is a melee weapon (Fated Strike: "one melee
    // basic or military weapon"); a named weapon a versatile one that no other Named Weapon ability has named.
    if (pick.kind === 'divineWeapon' || pick.kind === 'namedWeapon') {
      const cid = item.flags?.sacadia?.catalogId;
      const weapons = (actor?.items ?? []).filter((w) => ['gear', 'armor'].includes(w.type) && w.system.weaponType && w.system.weaponType !== 'shield');
      let value = '';
      for (const w of weapons) {
        const named = w.flags?.sacadia?.namedAs;
        const mine = pick.kind === 'divineWeapon' ? !!w.flags?.sacadia?.signature : named === cid;
        const fits = pick.kind === 'divineWeapon' ? !['bow', 'crossbow', 'sling'].includes(w.system.weaponType)
          : isVersatile(w) && (!named || named === cid);
        if (mine) value = w.id;
        if (mine || fits) choices[w.id] = w.name;
      }
      return { choices, value };
    }
    // One of the types you already favor (Favored Mastery's bonus type), plus the one chosen if it no longer is.
    if (pick.kind === 'ownFavored') {
      const types = [...(actor?.system._favoredTypes?.() ?? []), ...(cur ? [cur] : [])];
      for (const k of types) choices[k] = game.i18n.localize(S.creatureTypes[k] ?? k);
      return { choices, value: cur };
    }
    const source = {
      weaponType: S.weaponTypes,
      condition: Object.fromEntries(Object.entries(S.conditions).map(([k, c]) => [k, c.label])),
      pool: S.pools,
      limb: S.limbs,
      defense: { pd: 'SACADIA.Defense.PD', md: 'SACADIA.Defense.MD', td: 'SACADIA.Defense.TD' },
      element: Object.fromEntries(S.elements.map((k) => [k, S.damageTypes[k].label])),
      favored: Object.fromEntries(Object.entries(S.creatureTypes).filter(([k]) => k !== 'humanoid')), // not a favored option
    }[pick.kind] ?? {};
    const keys = pick.options?.length ? pick.options.filter((k) => k in source) : Object.keys(source);
    for (const k of keys) choices[k] = game.i18n.localize(source[k]);
    return { choices, value: cur };
  }

  /**
   * Make `weaponId` the weapon an ability designates (a pick of kind `divineWeapon` / `namedWeapon`), on the weapons: the
   * divine weapon carries `flags.sacadia.signature` (one at a time), a named weapon `flags.sacadia.namedAs` = the naming
   * ability (which names one weapon). An empty id clears it.
   */
  async #designateWeapon(item, kind, weaponId) {
    const cid = item.flags?.sacadia?.catalogId;
    const updates = [];
    for (const w of this.actor.items) {
      if (!w.system?.weaponType) continue;
      if (kind === 'divineWeapon') {
        const on = w.id === weaponId;
        if (!!w.flags?.sacadia?.signature !== on) updates.push({ _id: w.id, 'flags.sacadia.signature': on });
      } else if (w.id === weaponId) {
        if (w.flags?.sacadia?.namedAs !== cid) updates.push({ _id: w.id, 'flags.sacadia.namedAs': cid });
      } else if (w.flags?.sacadia?.namedAs === cid) updates.push({ _id: w.id, 'flags.sacadia.namedAs': deleteKey() });
    }
    if (updates.length) await this.actor.updateEmbeddedDocuments('Item', updates);
  }

  /** Toggle an ability card's description drawer open/closed. */
  static #onToggleExpand(event, target) {
    const id = target.closest('[data-item-id]')?.dataset.itemId;
    if (!id) return;
    if (this.#expandedAbilities.has(id)) this.#expandedAbilities.delete(id);
    else this.#expandedAbilities.add(id);
    this.render({ parts: ['abilities'] });
  }

  /**
   * The combat live-state strip (Abilities tab): per-turn counters, focus streaks, marks, exhaustion
   * slots, and grants currently on this actor. Pure surfacing — every value is auto-maintained by the
   * combat hooks; only the exhaustion chips are interactive (they're checkboxes bound to the schema).
   */
  #prepareCombatStrip() {
    const sys = this.actor.system;
    const cs = sys.combatState ?? {};
    // Focus streaks: catalogId → consecutive maintained rounds, labeled by the owned ability.
    const focus = Object.entries(cs.focusRounds ?? {})
      .filter(([, rounds]) => rounds > 0)
      .map(([cid, rounds]) => ({
        name: this.actor.items.find((i) => (i.flags?.sacadia?.catalogId ?? i.id) === cid)?.name ?? cid,
        rounds,
        bars: Array.from({ length: Math.min(rounds, 8) }),
      }));
    // Marks this actor has placed (stored marker-side): mark key → current target names.
    // A mark is shown by the name of the ability that places it ("Targeted Foe"), else its key in words.
    const markName = (key) => this.actor.items.find((i) => i.type === 'ability' && i.system.mark?.key === key)?.name
      ?? key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const marks = Object.entries(sys.marks ?? {}).flatMap(([key, uuids]) => {
      const names = (uuids ?? []).map((u) => fromUuidSync(u)?.name).filter(Boolean);
      return names.length ? [{ key, label: markName(key), names: names.join(', ') }] : [];
    });
    const exhaustion = Object.entries(CONFIG.SACADIA.exhaustionSlots).map(([key, label]) => ({
      key, label, icon: CONFIG.SACADIA.exhaustionIcons?.[key] ?? '', spent: !!sys.exhaustion?.[key],
    }));
    // Grants currently on this actor (blessings received), with how each expires.
    const grants = [];
    for (const e of this.actor.effects) {
      const gb = e.flags?.sacadia?.grantedBy;
      if (!gb || e.disabled) continue;
      const caster = gb.casterUuid ? fromUuidSync(gb.casterUuid) : null;
      grants.push({
        name: e.name,
        from: (caster?.actor ?? caster)?.name ?? '',
        expiry: gb.kind === 'focus'
          ? game.i18n.localize('SACADIA.Combat.Maintained')
          : game.i18n.format('SACADIA.Combat.ConsumedOn', { trigger: gb.on || 'trigger' }),
      });
    }
    return {
      moved: cs.movedFeet ?? 0,
      consecutiveHits: cs.consecutiveHits ?? 0,
      attacks: cs.attacksThisTurn ?? 0,
      focus, marks, exhaustion, grants,
      hasFocus: focus.length > 0 || marks.length > 0,
      // The per-turn counters show once anything has happened this turn (buffs on you are on the Conditions tab).
      hasLive: focus.length > 0 || marks.length > 0
        || (cs.movedFeet ?? 0) > 0 || (cs.consecutiveHits ?? 0) > 0 || (cs.attacksThisTurn ?? 0) > 0,
    };
  }

  /**
   * Per-defense provenance tooltips (HTML for `data-tooltip-html`): the same derivation
   * `_prepareDefenses` runs — 11 base + governing stat + each equipped armor piece + each Active
   * Effect touching the sink — itemized, so "why is this number that" is answered before the roll.
   * Character sheets only (NPC defenses are hand-authored stat blocks).
   */
  #prepareDefenseTooltips() {
    const sys = this.actor.system;
    const esc = (s) => foundry.utils.escapeHTML(String(s));
    // Tightest Max Stat cap among equipped armor (mirrors _armorContribution).
    const armorItems = this.actor.items.filter((i) => i.type === 'armor' && i.system.equipped);
    let maxStat = null;
    for (const a of armorItems) {
      if (a.system.maxStat != null) maxStat = maxStat == null ? a.system.maxStat : Math.min(maxStat, a.system.maxStat);
    }
    // Active-Effect contributions to the defense sinks, labeled by their effect.
    const effectLines = {};
    for (const e of this.actor.appliedEffects ?? []) {
      if (e.disabled) continue;
      for (const c of e.changes ?? []) {
        const m = /^system\.bonuses\.defense\.(\w+)$/.exec(c.key ?? '');
        if (!m) continue;
        (effectLines[m[1]] ??= []).push({ label: e.name, value: Number(c.value) || 0 });
      }
    }
    const fmt = (v) => `${v >= 0 ? '+' : ''}${v}`;
    const row = (k, v) => `<div class="tip-row"><span class="tip-k">${esc(k)}</span><span class="tip-v">${esc(v)}</span></div>`;
    const tips = {};
    for (const [def, entry] of Object.entries(sys.defenses ?? {})) {
      const rows = [`<div class="tip-title">${esc(entry.label)}</div>`];
      if (def !== 'dr') {
        rows.push(row(game.i18n.localize('SACADIA.Defense.TipBase'), 11));
        const statKey = entry.statKey;
        const raw = sys.stats?.[statKey]?.value ?? 0;
        if (statKey) rows.push(row(game.i18n.localize(CONFIG.SACADIA.stats[statKey] ?? statKey), fmt(raw)));
      }
      for (const a of armorItems) {
        const v = a.system.defenses?.[def] ?? 0;
        if (v) rows.push(row(a.name, fmt(v)));
      }
      for (const el of effectLines[def] ?? []) rows.push(row(el.label, fmt(el.value)));
      if (sys.conditionDefense?.[def]) rows.push(row(game.i18n.localize('SACADIA.Defense.TipConditions'), fmt(sys.conditionDefense[def])));
      if (entry.cappedStat && maxStat != null) {
        rows.push(`<div class="tip-note">${esc(game.i18n.format('SACADIA.Defense.TipCapped', { cap: maxStat }))}</div>`);
      }
      if (entry.supersededByAd) {
        rows.push(`<div class="tip-note">${esc(game.i18n.localize('SACADIA.Defense.TipSuperseded'))}</div>`);
      }
      rows.push(`<div class="tip-row total"><span class="tip-k">${esc(game.i18n.localize('SACADIA.Defense.TipTotal'))}</span><span class="tip-v">${esc(entry.value)}</span></div>`);
      tips[def] = `<div class="sac-tip">${rows.join('')}</div>`;
    }
    return tips;
  }

  /**
   * How far each defense is from its usual self right now. A character's: what its leveled conditions do
   * (`conditionDefense`, base-actor.mjs) plus the Active Effects that come and go (token states such as Prone or Cover,
   * buffs others gave it, anything with a duration); armor, runes and passives are the usual self. An NPC's: the
   * difference from its stat block's number (conditions, effects, and Rend on its armor).
   * @returns {Record<string, number>}
   */
  #defenseShifts() {
    const sys = this.actor.system;
    const defs = Object.entries(sys.defenses ?? {});
    if (this.actor.type !== 'character') return Object.fromEntries(defs.map(([k, d]) => [k, (d.value ?? 0) - (d.base ?? 0)]));
    const shifts = Object.fromEntries(defs.map(([k]) => [k, sys.conditionDefense?.[k] ?? 0]));
    for (const e of this.actor.appliedEffects ?? []) {
      if (e.disabled || !(e.isTemporary || e.statuses?.size || e.flags?.sacadia?.grantedBy)) continue;
      for (const c of e.changes ?? []) {
        const m = /^system\.bonuses\.defense\.(\w+)$/.exec(c.key ?? '');
        if (m && m[1] in shifts) shifts[m[1]] += Number(c.value) || 0;
      }
    }
    return shifts;
  }

  /** Group the leveled conditions by CONFIG group for the Stats-tab tracker. */
  #prepareConditionGroups() {
    const groups = {};
    for (const [gk, glabel] of Object.entries(CONFIG.SACADIA.conditionGroups)) {
      groups[gk] = { label: glabel, conditions: [] };
    }
    for (const [key, cfg] of Object.entries(CONFIG.SACADIA.conditions)) {
      const value = this.actor.system.conditions?.[key]?.value ?? 0;
      // What it does at this level: a per-level line where the book has a table (Pinned, Slowed, Panic, Taunt), else
      // its rule.
      const ruleKey = (cfg.rules ?? '').split('.').pop();
      const levelKey = `SACADIA.ConditionLevel.${ruleKey}.${Math.min(value, 6)}`;
      groups[cfg.group]?.conditions.push({
        key,
        label: cfg.label,
        rules: cfg.rules,
        value,
        ruleNow: value > 0 ? game.i18n.localize(ruleKey && game.i18n.has(levelKey) ? levelKey : cfg.rules) : '',
        tone: cfg.tone ?? 'debuff', // adversarial conditions are debuffs; Madness (the Oracle's track) is neutral
        tooltip: this.#conditionTooltip(cfg, value),
      });
    }
    return groups;
  }

  /**
   * A condition's hover tooltip (HTML): name + one-line rule, plus — for conditions whose effect
   * changes in *kind* by level (Pinned/Slowed/Panic/Taunt, transcribed from the book's per-level
   * tables pp.259–262 into SACADIA.ConditionLevel) — the level-by-level breakdown, with the actor's
   * current level marked. Linear "X per level" conditions keep just the rule line.
   */
  #conditionTooltip(cfg, value) {
    const esc = (s) => foundry.utils.escapeHTML(String(s));
    const rows = [
      `<div class="tip-title">${esc(game.i18n.localize(cfg.label))}</div>`,
      `<div class="tip-rule">${esc(game.i18n.localize(cfg.rules))}</div>`,
    ];
    const ruleKey = (cfg.rules ?? '').split('.').pop();
    if (ruleKey && game.i18n.has(`SACADIA.ConditionLevel.${ruleKey}.1`)) {
      // Effects cap at 6 even when more levels are stacked (book p.259).
      const current = Math.min(value, 6);
      for (let lv = 1; lv <= 6; lv++) {
        const k = `SACADIA.ConditionLevel.${ruleKey}.${lv}`;
        if (!game.i18n.has(k)) continue;
        const txt = `${lv}${lv === 6 ? '+' : ''} — ${esc(game.i18n.localize(k))}`;
        rows.push(`<div class="tip-level${lv === current ? ' on' : ''}">${lv === current ? '▸ ' : ''}${txt}</div>`);
      }
    }
    return `<div class="sac-tip">${rows.join('')}</div>`;
  }

  /** The signature pools to show, drawn from the character's set profession(s). */
  #prepareClassPools() {
    const keys = new Set();
    for (const slot of ['primary', 'secondary']) {
      const p = this.actor.system.professions?.[slot]?.key;
      for (const k of CONFIG.SACADIA.professionPools[p] ?? []) keys.add(k);
    }
    return [...keys].map((key) => ({
      key,
      label: CONFIG.SACADIA.pools[key],
      value: this.actor.system.classPools?.[key]?.value ?? 0,
      max: this.actor.system.classPools?.[key]?.max ?? 0,
    }));
  }

  /** Split the actor's items into the Inventory-tab sections. */
  #prepareInventory() {
    const armor = [];
    const gear = [];
    // One-line weapon summary for any item carrying the weapon facet (weapons; shields' Bash):
    // "Crossbow · 1d4 Piercing vs TD · 120 ft · 2H".
    const weaponSummary = (sys) => {
      if (!sys.weaponType) return '';
      const parts = [game.i18n.localize(CONFIG.SACADIA.weaponTypes[sys.weaponType] ?? sys.weaponType)];
      const wd = sys.weaponDamage ?? {};
      if (wd.denomination) {
        let dmg = `${String(wd.count ?? '1').trim() || '1'}d${wd.denomination}`;
        if (sys.damageType) dmg += ` ${sys.damageType}`;
        if (sys.defense) dmg += ` vs ${game.i18n.localize(`SACADIA.Defense.${sys.defense.toUpperCase()}`)}`;
        parts.push(dmg);
      }
      if (sys.range?.value) parts.push(`${sys.range.value} ${game.i18n.localize('SACADIA.Range.Feet')}`);
      if ((sys.hands ?? 1) >= 2) parts.push('2H');
      return parts.join(' · ');
    };
    for (const item of this.actor.items) {
      const vm = {
        id: item.id, img: item.img, name: item.name, system: item.system,
        weaponSummary: weaponSummary(item.system),
        // The weapon's designations, chosen on the abilities' cards: the divine weapon (Fated Strike) and a Bladedancer's
        // named weapon (the Named Weapon ability that names it). Shown as chips.
        isSignature: !!item.flags?.sacadia?.signature,
        namedBy: item.flags?.sacadia?.namedAs
          ? (this.actor.items.find((a) => a.type === 'ability' && a.flags?.sacadia?.catalogId === item.flags.sacadia.namedAs)?.name ?? '') : '',
      };
      vm.broken = !!item.flags?.sacadia?.broken;
      vm.stored = item.system.storage === 'sis';
      // Its price, and what a merchant pays (half, p.266).
      const rate = silverRate();
      const gc = priceGc(item.system, rate);
      vm.price = gc ? formatCoins(gc, rate) : '';
      vm.sellFor = sellPrice(gc, rate) ? formatCoins(sellPrice(gc, rate), rate) : '';
      if (item.type === 'gear') Object.assign(vm, this.#goodsRow(item));
      if (item.type === 'armor') {
        vm.categoryLabel = item.system.category
          ? game.i18n.localize(CONFIG.SACADIA.armorCategories[item.system.category] ?? '') : '';
        // What the piece gives, zeros left out: "PD 9 · TD 3 · Max Stat 25".
        const d = item.system.defenses ?? {};
        vm.armorText = ['ad', 'pd', 'td', 'md', 'dr'].filter((k) => d[k]).map((k) => `${k.toUpperCase()} ${d[k]}`)
          .concat(item.system.maxStat != null ? [`${game.i18n.localize('SACADIA.Armor.MaxStat')} ${item.system.maxStat}`] : [])
          .join(' · ');
        // Rend on this piece ("PD −2 · TD −1"), or Broken once every point is gone.
        const r = item.system.rend ?? {};
        const parts = REND_KEYS.filter((k) => (r[k] ?? 0) > 0).map((k) => `${k.toUpperCase()} −${r[k]}`);
        const full = REND_KEYS.some((k) => (item.system.defenses?.[k] ?? 0) > 0)
          && REND_KEYS.every((k) => (r[k] ?? 0) >= (item.system.defenses?.[k] ?? 0));
        vm.rendText = full ? game.i18n.localize('SACADIA.Rend.Broken') : (parts.length ? `${game.i18n.localize('SACADIA.Rend.Rended')} ${parts.join(' · ')}` : '');
        armor.push(vm);
      } else if (item.type === 'gear') gear.push(vm);
    }
    const money = this.actor.system.money ?? { gc: 0, sc: 0 };
    const startingGold = !money.gc && !money.sc ? (STARTING_GOLD[this.actor.system.professions?.primary?.key] ?? 0) : 0;
    return { armor, gear, money, rate: silverRate(), startingGold };
  }

  /**
   * What a personal good's row shows (src/goods.mjs): its properties, the slots it gives, the condition its jewelry guards
   * against, a rune's changes (or that they're still to choose), whether it's lit; and its controls: light it, use one up,
   * and what equipping it means (wear, affix, activate).
   */
  #goodsRow(item) {
    const g = goodsOf(item);
    if (!g) return {};
    const label = (t) => t.split('-').map((w) => (w === 'ris' || w === 'sis' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
    const facts = String(item.system.traits ?? '').split(',').map((t) => t.trim()).filter((t) => t && t !== 'jewelry' && t !== 'rune').map(label);
    if (item.system.providesSis) facts.push(game.i18n.format('SACADIA.Goods.GivesSis', { n: item.system.providesSis }));
    if (item.system.providesRis) facts.push(game.i18n.format('SACADIA.Goods.GivesRis', { n: item.system.providesRis }));
    if (g.jewelry) facts.push(game.i18n.format('SACADIA.Goods.Guards', { condition: game.i18n.localize(CONFIG.SACADIA.conditions[g.jewelry]?.label ?? g.jewelry) }));
    const choice = item.flags?.sacadia?.runeChoice;
    const rune = g.rune ? runeSummary(runeDeltas(g.rune, choice)) : '';
    if (rune) facts.push(rune);
    return {
      goodsFacts: facts.join(' · '),
      runeUnchosen: !!g.rune && !runeChosen(g.rune, choice),
      lightable: isLightSource(item), lit: !!item.getFlag('sacadia', 'lit'), glowing: !!g.light?.glow,
      usable: !!g.use,
      equipHint: game.i18n.localize(g.rune ? 'SACADIA.Goods.Activate' : isLanternAddOn(item) ? 'SACADIA.Goods.Affix' : 'SACADIA.Inventory.Equip'),
    };
  }

  /* -------------------------------------------- */

  /** Light or put out a light source; apply Chickenglitter Dye (rules/goods.mjs). */
  static async #onToggleLight(event, target) {
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (item) await toggleLight(item);
  }

  /** Use up one of a consumable, posting what it does. */
  static async #onUseGoods(event, target) {
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (item) await useGoods(item);
  }

  /** Toggle an armor item's equipped state (re-derives defenses). */
  static async #onToggleEquip(event, target) {
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (!item) return;
    // Stored (SIS) items can't be reached in combat (book p.181); out of combat, equipping one readies it.
    if (!item.system.equipped && item.system.storage === 'sis') {
      if (game.combat?.started && !(await confirmWarn(item.name, game.i18n.format('SACADIA.Inventory.StoredInCombat', { name: item.name })))) return;
      return item.update({ 'system.equipped': true, 'system.storage': 'ris' });
    }
    await item.update({ 'system.equipped': !item.system.equipped });
  }

  /**
   * Form rows for the specialized talents arrive as `system.specialties.<i>.<field>` (an object keyed by index); rebuild
   * the array so the ArrayField gets a list. @override
   */
  _prepareSubmitData(event, form, formData, updateData) {
    const data = super._prepareSubmitData(event, form, formData, updateData);
    // Influence rows, the same way.
    const inf = data?.system?.influence;
    if (inf && !Array.isArray(inf)) {
      data.system.influence = Object.keys(inf).sort((a, b) => Number(a) - Number(b))
        .map((k) => ({ group: inf[k].group ?? '', value: Math.max(0, Number(inf[k].value ?? 0)) }));
    }
    const sp = data?.system?.specialties;
    if (sp) {
      // Validation may already have made the rows a list. A row a cultural talent gave keeps its source (not a form field).
      const list = Array.isArray(sp) ? sp : Object.keys(sp).sort((a, b) => Number(a) - Number(b)).map((k) => sp[k]);
      const rows = this.actor.system.specialties ?? [];
      data.system.specialties = list.map((r, i) => ({ name: r.name ?? '', talent: r.talent ?? '', rank: Number(r.rank ?? 1),
        source: r.source || rows[i]?.source || '' }));
    }
    return data;
  }

  /** Add / remove a specialized talent row. */
  static async #onAddSpecialty() {
    this.#editSpecialties = true;
    await this.actor.update({ 'system.specialties': [...(this.actor.system.specialties ?? []), { name: '', talent: '', rank: 1 }] });
  }

  /** Switch the specialized talents between their rows and their fields. */
  static #onEditSpecialties() {
    this.#editSpecialties = !this.#editSpecialties;
    this.render();
  }

  /**
   * The specialized talents as rows like the talents': the talent each specializes, and a tooltip saying it in full
   * ("Religion: Demon Lore · rank 1"), with where a granted rank came from.
   */
  #prepareSpecialties() {
    return (this.actor.system.specialties ?? []).map((sp, idx) => {
      const talentLabel = sp.talent ? game.i18n.localize(CONFIG.SACADIA.talents[sp.talent]?.label ?? sp.talent) : '';
      const full = [talentLabel, sp.name].filter(Boolean).join(': ') || game.i18n.localize('SACADIA.Talent.Unnamed');
      const tooltip = [`${full} · ${game.i18n.format('SACADIA.Talent.RankN', { n: sp.rank ?? 0 })}`,
        sp.source ? game.i18n.localize('SACADIA.Talent.SpecialtyGranted') : ''].filter(Boolean).join('<br/>');
      return { ...sp, idx, talentLabel, tooltip };
    });
  }
  static async #onRemoveSpecialty(event, target) {
    const idx = Number(target.closest('[data-index]')?.dataset.index);
    const list = [...(this.actor.system.specialties ?? [])];
    list.splice(idx, 1);
    await this.actor.update({ 'system.specialties': list });
  }

  /** Move an item between a Readied (RIS) and a Stored (SIS) slot — swaps are a rest's business (warn in combat). */
  static async #onToggleStorage(event, target) {
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (!item) return;
    if (game.combat?.started && !(await confirmWarn(item.name, game.i18n.localize('SACADIA.Inventory.SwapInCombat')))) return;
    const toSis = item.system.storage !== 'sis';
    await item.update({ 'system.storage': toSis ? 'sis' : 'ris', ...(toSis ? { 'system.equipped': false } : {}) });
  }

  /** Switch the active tab. Explicit so it works regardless of framework auto-binding. */
  static #onChangeTab(event, target) {
    this.changeTab(target.dataset.tab, target.dataset.group);
  }

  async _onDropItem(event, item) {
    // A compendium or world item dropped on the purse: bought (its price paid), then added as any drop is. (One handed over
    // from another character isn't bought: they'd get nothing for it.)
    if (this.actor.type === 'character' && ['gear', 'armor'].includes(item.type) && item.parent?.documentName !== 'Actor' && event.target?.closest?.('.purse')) {
      if (!(await buyItem(this.actor, item))) return false;
    }
    // A culture or ancestry replaces the one held (and an ancestry sets the Heritage).
    if (this.actor.type === 'character' && ['culture', 'ancestry'].includes(item.type)) {
      if (item.parent !== this.actor) await setOrigin(this.actor, item);
      return false;
    }
    // Prerequisites (warn-but-allow): "Power 3, Bloodsight", "Handcopy[2]", "Bladedancer, Level 9" …
    if (this.actor.type === 'character' && item.type === 'ability' && item.parent !== this.actor && item.system.meta?.prerequisite) {
      const { unmet } = checkPrerequisites(item.system.meta.prerequisite, await this.#use.prerequisiteContext());
      if (unmet.length) ui.notifications.warn(game.i18n.format('SACADIA.Prereq.Unmet', { name: item.name, list: unmet.join(', ') }));
    }
    // A Magus Tome ability (warn-but-allow): it needs an attuned Tome of its kind that has it recorded.
    if (item.type === 'ability' && item.parent !== this.actor && item.flags?.sacadia?.prestige === 'magus') {
      const tomeKey = item.flags.sacadia.tome;
      if (tomeKey && tomeKey !== 'tome') {
        const tomes = this.actor.items.filter((i) => CONFIG.SACADIA.magusTomes.includes(i.flags?.sacadia?.catalogId));
        const recorded = tomes.some((t) => (t.flags?.sacadia?.researched ?? []).includes(item.flags.sacadia.catalogId));
        if (!tomes.length) ui.notifications.warn(game.i18n.format('SACADIA.Prestige.NoTome', { name: item.name }));
        else if (!recorded) ui.notifications.warn(game.i18n.format('SACADIA.Prestige.NotResearched', { name: item.name }));
      }
    }
    if (this.actor.type === 'character' && item.type === 'ability' && item.parent !== this.actor) {
      const cost = item.system.costs?.csp ?? 0;
      const current = this.actor.system.csp?.current ?? 0;
      if (cost > current) {
        ui.notifications.warn(game.i18n.format('SACADIA.Csp.Insufficient', { name: item.name, cost, current }));
        return false;
      }
    }
    return super._onDropItem(event, item);
  }

  /* -------------------------------------------- */
  /*  Roll actions                                */
  /* -------------------------------------------- */

  /**
   * Handle a stat or talent roll.
   * @this {SacadiaActorSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRoll(event, target) {
    event.preventDefault();
    const { rollType, key } = target.dataset;
    return this.rollCheck(rollType, key);
  }

  /**
   * Roll a Trait Check, a Talent Check or a specialized talent's, as its row on the sheet does: the prompt, then the
   * card. A caller that asks for the check (the Travel Ledger's roles) can add advantage of its own, a line for the
   * card, and flags for the card worked out from the roll.
   * @param {'stat'|'talent'|'specialty'} rollType
   * @param {string} key  The Trait, the Talent, or the specialty's index.
   * @param {object} [o]
   * @param {Array<{label: string, n: number}>} [o.standing]  Advantage it carries besides the sheet's own, by source.
   * @param {string} [o.note]  A line for the card (what the check is for).
   * @param {(roll: Roll) => object} [o.flags]  The card's flags, from the roll.
   * @returns {Promise<{roll: Roll, total: number, d20: number}|null>} The roll, its total and the D20 that counted;
   *   null when the prompt was closed (or the specialty has no talent).
   */
  async rollCheck(rollType, key, { standing: more = [], note = '', flags = null } = {}) {
    const actor = this.actor;
    const moreNet = more.reduce((t, s) => t + (Number(s.n) || 0), 0);
    const done = async (roll) => {
      await this.#use.consumeRollGrants();
      return { roll, total: roll.total, d20: roll.dice[0]?.total ?? 0 };
    };
    const loc = (k) => game.i18n.localize(k);
    const tb = actor.system.bonuses?.trait ? ' + @traitBonus' : '';
    const minus = (n) => (n ? ` - ${n}` : '');
    // What a check carries before it's rolled, listed in the prompt and on the card: the Trait, Proficiency, the flat
    // Trait-check bonuses (by source), extras, and a pending Fumble; and the standing advantage (by source).
    const rd = actor.getRollData();
    const pendingFumble = actor.system.conditions?.fumbled?.value ?? 0;
    const checkParts = (stat, proficient, extra = []) => [
      { label: loc(CONFIG.SACADIA.stats[stat]), value: Number(rd[stat]) || 0 },
      ...(proficient ? [{ label: loc('SACADIA.Progression.Proficiency'), value: Number(rd.proficiency) || 0 }] : []),
      ...traitBonusParts(actor), ...extra,
      ...(pendingFumble ? [{ label: loc('SACADIA.Condition.Fumbled'), value: -pendingFumble }] : []),
    ];

    if (rollType === 'stat') {
      const title = loc(CONFIG.SACADIA.stats[key]);
      const standing = [...more, ...standingAdvantage(actor, 'trait')];
      const level = await AbilityUse.promptAdvantage(title, { img: CONFIG.SACADIA.statArt?.[key], sub: loc('SACADIA.Check.Trait'),
        parts: checkParts(key, true), standing });
      if (level === null) return null;
      const spend = await promptCheckSpends(actor, { ...(actor.system._rollOptions?.() ?? {}), [`self:checking:trait:${key}`]: true });
      const sb = spend.bonus ? ` + ${spend.bonus}` : '';
      const fumble = await this.#spendFumble();
      // Stat rolls are Trait Checks.
      return done(await this.#postCheck(` + @${key} + @proficiency${tb}${sb}${minus(fumble)}`,
        { stat: key, title, tag: loc('SACADIA.Check.Trait'), net: level + spend.adv + moreNet, spend, fumble, standing, flags, meta: [note] }));
    }

    if (rollType === 'talent') {
      const talent = CONFIG.SACADIA.talents[key];
      const proficient = actor.system.talents?.[key]?.proficient ?? false;
      const title = loc(talent.label);
      // Informative Scroll (trinket), named for its talent — "Informative Scroll (History)": "+1 to all checks made with
      // that Talent" while it's in a readied slot.
      const scroll = actor.items.find((i) => i.type !== 'ability' && gearId(i).startsWith('informative_scroll') && i.system?.storage !== 'sis'
        && (i.name.match(/\(([^)]+)\)/)?.[1] ?? '').toLowerCase() === title.toLowerCase());
      // An ability's flat bonus to the talent (Farmer's Eye: "+2 to all Wilderness Checks").
      const extra = [...(scroll ? [{ label: scroll.name, value: 1 }] : []), ...SacadiaActorSheet.#talentBonuses(actor, key)];
      const flat = extra.reduce((a, p) => a + p.value, 0);
      // Proficient is a straight d20 + Proficiency; without the talent it's 1X disadvantage "and also do not add
      // proficiency" (book p.146), on top of the chosen level and the actor's advantage/disadvantage sinks.
      const standing = [...(proficient ? [] : [{ label: loc('SACADIA.Check.Untrained'), n: -1 }]), ...more, ...standingAdvantage(actor, 'trait')];
      const level = await AbilityUse.promptAdvantage(title, { img: CONFIG.SACADIA.statArt?.[talent.stat],
        sub: [loc('SACADIA.Check.Talent'), loc(CONFIG.SACADIA.stats[talent.stat]), proficient ? '' : loc('SACADIA.Check.Untrained')].filter(Boolean).join(' · '),
        parts: checkParts(talent.stat, proficient, extra), standing });
      if (level === null) return null;
      const fumble = await this.#spendFumble();
      return done(await this.#postCheck(` + @${talent.stat}${proficient ? ' + @proficiency' : ''}${tb}${flat ? ` + ${flat}` : ''}${minus(fumble)}`, {
        stat: talent.stat, title, tag: loc('SACADIA.Check.Talent'), net: level + (proficient ? 0 : -1) + moreNet, proficient, fumble, standing, flags,
        meta: [note, loc(CONFIG.SACADIA.stats[talent.stat]), proficient ? '' : loc('SACADIA.Check.Untrained')],
        extra: extra.map((p) => ({ label: p.label, value: signed(p.value) })),
      }));
    }

    // A specialized talent: "make a general talent roll, but gain 1X advantage per level of specialization" (p.146).
    if (rollType === 'specialty') {
      const sp = actor.system.specialties?.[Number(key)];
      const talent = CONFIG.SACADIA.talents[sp?.talent];
      if (!sp || !talent) { ui.notifications.warn(game.i18n.localize('SACADIA.Talent.SpecialtyNoTalent')); return null; }
      const label = `${loc(talent.label)}: ${sp.name}`;
      // A rank a cultural talent gives needs no general talent ("even if you do not have Economy").
      if (!sp.source && !(actor.system.talents?.[sp.talent]?.proficient)) ui.notifications.warn(game.i18n.format('SACADIA.Talent.SpecialtyNeedsGeneral', { name: label }));
      const extra = SacadiaActorSheet.#talentBonuses(actor, sp.talent);
      const flat = extra.reduce((a, p) => a + p.value, 0);
      const standing = [...((sp.rank ?? 0) ? [{ label: game.i18n.format('SACADIA.Check.SpecialtyRank', { name: sp.name || loc('SACADIA.Check.Specialty'), n: sp.rank }), n: sp.rank }] : []),
        ...more, ...standingAdvantage(actor, 'trait')];
      const level = await AbilityUse.promptAdvantage(sp.name || loc(talent.label), { img: CONFIG.SACADIA.statArt?.[talent.stat],
        sub: game.i18n.format('SACADIA.Check.SpecialtyOf', { talent: loc(talent.label), trait: loc(CONFIG.SACADIA.stats[talent.stat]) }),
        parts: checkParts(talent.stat, true, extra), standing });
      if (level === null) return null;
      const fumble = await this.#spendFumble();
      return done(await this.#postCheck(` + @${talent.stat} + @proficiency${tb}${flat ? ` + ${flat}` : ''}${minus(fumble)}`, {
        stat: talent.stat, title: sp.name || loc(talent.label), tag: loc('SACADIA.Check.Specialty'), net: level + (sp.rank ?? 0) + moreNet, fumble, standing, flags,
        meta: [note, game.i18n.format('SACADIA.Check.SpecialtyOf', { talent: loc(talent.label), trait: loc(CONFIG.SACADIA.stats[talent.stat]) })],
        extra: extra.map((p) => ({ label: p.label, value: signed(p.value) })),
      }));
    }
    return null;
  }

  /** Abilities' flat bonuses to a talent's checks (`flags.sacadia.talentBonus`: {wilderness: 2}), as roll parts. */
  static #talentBonuses(actor, talent) {
    return actor.items.filter((i) => i.type === 'ability' && Number(i.flags?.sacadia?.talentBonus?.[talent]))
      .map((i) => ({ label: i.name, value: Number(i.flags.sacadia.talentBonus[talent]) }));
  }

  /**
   * Roll a Trait, talent or specialty check (d20 at the given advantage level, then `tail`) and post it as a check
   * card: the Trait's emblem, the advantage it rolled at, and a labeled chip for each part of the total and each source
   * of standing advantage (`standing`: [{label, n}]).
   * @param {string} tail  the formula after the d20 (" + @power + @proficiency …")
   * @returns {Promise<Roll>} the roll, evaluated (`flags`: the card's, from the roll)
   */
  async #postCheck(tail, { stat, title, tag, meta = [], net = 0, proficient = true, spend = null, fumble = 0, extra = [], standing = [], flags = null }) {
    const sys = this.actor.system;
    const rd = this.actor.getRollData();
    const loc = (k) => game.i18n.localize(k);
    const parts = [{ label: loc(CONFIG.SACADIA.stats[stat]), value: signed(rd[stat]) }];
    if (proficient) parts.push({ label: loc('SACADIA.Progression.Proficiency'), value: signed(rd.proficiency) });
    parts.push(...traitBonusParts(this.actor).map((p) => ({ label: p.label, value: signed(p.value) })));
    parts.push(...extra);
    if (spend?.notes?.length) parts.push({ label: spend.notes.join(', '), value: spend.bonus ? signed(spend.bonus) : '' });
    if (fumble) parts.push({ label: loc('SACADIA.Condition.Fumbled'), value: signed(-fumble), warn: true });
    for (const s of standing) {
      parts.push({ label: s.label, value: `${Math.abs(s.n)}× ${loc(s.n > 0 ? 'SACADIA.Roll.AdvShort' : 'SACADIA.Roll.DisadvShort')}`, warn: s.n < 0 });
    }
    // The advantage shown is what d20FromLevel rolls: the chosen level plus the actor's own Trait sinks.
    const shown = net + (sys.advantage?.trait ?? 0) - (sys.disadvantage?.trait ?? 0);
    const roll = await new Roll(`${this.#use.d20FromLevel(net, 'trait')}${tail}`, rd).evaluate();
    await postRollCard({ actor: this.actor, roll, ...traitEmblem(stat), title, tag, meta: [...meta, advantageText(shown)], parts,
      flags: flags ? flags(roll) : undefined });
    return roll;
  }

  /**
   * Consume this actor's one-shot "next roll" grants (Help: +1 advantage on the ally's next d20). Called
   * right after a d20 roll reads the advantage sinks — attacks, Trait/talent checks, and resist rolls —
   * so the bonus applies exactly once. Owner-side: the roller controls their own actor.
   */
  /**
   * Fumbled (book p.257): the very next d20 roll is reduced by the Fumble count, then Fumble is spent.
   * Returns the amount (N) to take off this roll and clears the condition; 0 when not Fumbled.
   */
  async #spendFumble() {
    const n = this.actor.system.conditions?.fumbled?.value ?? 0;
    if (n <= 0) return 0;
    await this.actor.update({ 'system.conditions.fumbled.value': 0 });
    return n;
  }

  /**
   * Use an embedded ability: run each of its activities and post one chat card (attack rolls,
   * save prompts, damage), or a plain card if it has no activities.
   * @this {SacadiaActorSheet}
   */
  static async #onUseAbility(event, target) {
    event.preventDefault();
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (!item) return;
    return this.activate(item);
  }

  /** Arm/disarm a boost ability (toggle its catalogId in `system.armedBoosts`). */
  static async #onToggleBoost(event, target) {
    event.preventDefault();
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (item) return this.#toggleBoost(item);
  }

  /**
   * Toggle a boost's armed state. `say`: tell the user which way it went (a hotbar macro, where no sheet shows it).
   * @returns {Promise<boolean|undefined>} whether it is armed now; undefined when nothing changed.
   */
  async #toggleBoost(item, { say = false } = {}) {
    const cid = item.flags?.sacadia?.catalogId;
    if (!cid) return undefined;
    const armed = new Set(this.actor.system.armedBoosts ?? []);
    const arming = !armed.has(cid);
    if (!arming) armed.delete(cid);
    else {
      // A `once`-per-turn boost can't be re-armed after it's been consumed this turn.
      if (item.system.boost?.once && (this.actor.system.boostsUsed ?? []).includes(cid)) {
        ui.notifications.warn(game.i18n.format('SACADIA.Boost.AlreadyUsed', { name: item.name }));
        return undefined;
      }
      armed.add(cid);
    }
    await this.actor.update({ 'system.armedBoosts': Array.from(armed) });
    if (say) ui.notifications.info(game.i18n.format(arming ? 'SACADIA.Boost.ArmedNote' : 'SACADIA.Boost.DisarmedNote', { name: item.name, actor: this.actor.name }));
    return arming;
  }

  /**
   * What clicking an ability's card does, from outside the sheet (a hotbar macro): a Boost that rides another action is
   * armed or disarmed for the next matching one, with a note saying which, since no sheet may be open to show it;
   * anything else is used in full ({@link useAbility}).
   * @param {Item} item  An `ability` Item owned by this sheet's actor.
   * @param {object} [o]
   * @param {boolean} [o.say]  Say which way a Boost went (the sheet's own click doesn't: its card shows it).
   */
  async activate(item, { say = false } = {}) {
    // A boost isn't rolled — clicking it arms/disarms it for the next matching action.
    if (item.system.boost?.appliesTo?.kind) return this.#toggleBoost(item, { say });
    return this.#use.useAbility(item);
  }

  /**
   * Use an ability from outside the sheet. Runs the full flow (AP/limb costs, advantage prompt, attack + damage
   * rolls, the rich chat card) and does NOT require the sheet to be open. Prompts surface as their own dialogs.
   * A Boost used this way posts its card and arms nothing: a hotbar macro goes through {@link activate}.
   * @param {Item} item  An `ability` Item owned by this sheet's actor.
   */
  async useAbility(item) {
    return this.#use.useAbility(item);
  }

  /* -------------------------------------------- */
  /*  Action / limb economy                       */
  /* -------------------------------------------- */

  /**
   * Refresh this actor's out-of-date items from the compendium, after a confirmation naming them. What's the player's
   * (equipped, stored, quantity, rend, picks, named weapons …) is kept; edits made to the items themselves are replaced.
   */
  static async #onRefreshItems() {
    const stale = await staleItems(this.actor);
    if (!stale.length) return this.render();
    const list = stale.map((i) => `<li>${foundry.utils.escapeHTML(i.name)}</li>`).join('');
    const ok = await sacDialog.confirm({ window: { title: game.i18n.localize('SACADIA.Refresh.Title') }, rejectClose: false,
      content: `<p>${game.i18n.localize('SACADIA.Refresh.Confirm')}</p><ul class="refresh-list">${list}</ul>` });
    if (!ok) return;
    const n = await refreshItems(this.actor, { items: stale, rebuildWeapon: rebuildWeaponAttacks });
    ui.notifications.info(game.i18n.format('SACADIA.Refresh.Done', { name: this.actor.name, n }));
  }

  /**
   * Spend the actor's per-round reaction (book p.237) when a reaction-tag ability is used. Warn-but-
   * allow when none remain — same posture as AP overspend — so a GM ruling a bonus reaction isn't
   * blocked by the tracker. Floors at 0.
   * @returns {Promise<boolean>} true to proceed, false if the player cancelled the no-reaction warning.
   */
  async #spendReaction(label) {
    if (!(await this.#use.reactionOk(label))) return false;
    await this.#use.payReaction();
    return true;
  }

  /**
   * The character's own abilities that carry out a basic action (its `uses`, config.mjs): a weapon's attacks for Attack,
   * else the basic ability of that catalog id (Kick, Rend Armor, Help).
   * @returns {Item[]}
   */
  #basicAbilities(key) {
    const uses = CONFIG.SACADIA.basicActions[key]?.uses;
    if (!uses) return [];
    return this.actor.items.filter((i) => i.type === 'ability'
      && (uses === 'weaponAttack' ? !!i.flags?.sacadia?.weaponAttack : i.flags?.sacadia?.catalogId === uses));
  }

  /**
   * A basic action from the palette. With an ability of the character's own for it, the chip uses that ability (asking
   * which, should there be several attacks), so its roll is made and its cost paid once; without one (Move, Steady, an
   * NPC's Kick …) the action is noted in the turn's log with its AP and limbs.
   */
  static async #onLogBasicAction(event, target) {
    const own = this.#basicAbilities(target.dataset.basic);
    if (own.length) {
      const item = own.length === 1 ? own[0] : await SacadiaActorSheet.#pickAbility(own);
      return item ? this.#use.useAbility(item) : undefined;
    }
    // Other: anything the palette has no button for (crewing an engine, pulling a lever). The player says what it
    // costs: its AP and the limbs it exhausts.
    if (target.dataset.basic === 'other') {
      const picked = await SacadiaActorSheet.#otherActionDialog(this.actor);
      if (picked) await this.#use.spendAction({ label: picked.label, ap: picked.ap, limbs: picked.limbs, key: 'basic:other' });
      return;
    }
    // Climb and Drop move the token up or down: how far is asked first.
    if (target.dataset.basic === 'climb' || target.dataset.basic === 'drop') return this.#climbOrDrop(target.dataset.basic);
    const preset = CONFIG.SACADIA.basicActions[target.dataset.basic];
    // Keyed `basic:<id>` so a turn's basic actions are countable / gateable (`self:used:basic:fiveFootAdjust`,
    // `@combat.basic.fiveFootAdjust` — Glidestep, Whisperglide).
    if (preset) await this.#use.spendAction({ label: game.i18n.localize(preset.label), ap: preset.ap, limbs: preset.limbs, key: `basic:${target.dataset.basic}` });
  }

  /**
   * Climb and Drop (book p.237) change how high the token stands, and Height is read from that (helpers/height.mjs):
   * ask how far, pay the action, then set the token's elevation. A Climb goes up, or down a wall; a Drop goes down,
   * and one further than 5 × Finesse is a fall: Prone, with the book's dice quoted and the damage left to the Gamemaster. Without a token on
   * the scene the action is only logged. Which level of a map a token is on stays Foundry's (its stairs).
   * @param {'climb'|'drop'} key
   */
  async #climbOrDrop(key) {
    const preset = CONFIG.SACADIA.basicActions[key];
    const tokenDoc = this.actor.token ?? this.actor.getActiveTokens?.()?.[0]?.document ?? null;
    const reach = reachFeet(key, this.actor.system.stats?.[key === 'climb' ? 'power' : 'finesse']?.value ?? 0);
    // The stored elevation: the document's own follows its animation.
    const from = tokenDoc ? Number(tokenDoc._source?.elevation ?? tokenDoc.elevation) || 0 : null;
    const picked = await SacadiaActorSheet.#elevationDialog({ action: key, reach, elevation: from, name: this.actor.name });
    if (!picked) return;
    if (!(await this.#use.spendAction({ label: game.i18n.localize(preset.label), ap: preset.ap, limbs: preset.limbs, key: `basic:${key}` }))) return;
    if (!tokenDoc) return;
    const after = elevationAfter({ action: key, feet: picked.feet, elevation: from, down: picked.down, reach });
    if (after.elevation !== from) await tokenDoc.update({ elevation: after.elevation });
    if (!after.fell) return;
    await applyConditionDeltas(this.actor, [{ condition: 'prone', amount: 1, self: true }]);
    const dice = fallFormula(this.actor, picked.feet);
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: tokenDoc }),
      content: `<div class="sacadia chat-card note-card fall-note">${foundry.utils.escapeHTML(game.i18n.format(dice ? 'SACADIA.Elevation.Fell' : 'SACADIA.Elevation.FellShort',
        { name: tokenDoc.name, feet: picked.feet, over: after.over, dice: dice.toUpperCase() }))}</div>` });
  }

  /**
   * Ask how far a Climb or a Drop goes, in 5ft steps, and for a Climb which way. The line under it says where the
   * token ends up, and when that is further than the action reaches.
   * @param {{action: 'climb'|'drop', reach: number, elevation: number|null, name: string}} o  `elevation` null: no token.
   * @returns {Promise<{feet: number, down: boolean}|null>} null when closed.
   */
  static async #elevationDialog({ action, reach, elevation, name }) {
    const loc = (k) => game.i18n.localize(k);
    const esc = foundry.utils.escapeHTML;
    const climb = action === 'climb';
    const start = reach > 0 ? reach : 5;
    const read = (root) => ({
      feet: Math.max(0, Math.round(Number(root.querySelector('[name="feet"]').value) || 0)),
      down: !climb || root.querySelector('.limb-pick[data-way="down"]')?.getAttribute('aria-pressed') === 'true',
    });
    const ways = climb ? `<div class="sp-block"><span class="sac-label">${loc('SACADIA.Elevation.Way')}</span><div class="limb-picks">
        <button type="button" class="limb-pick" data-way="up" aria-pressed="true">${loc('SACADIA.Elevation.Up')}</button>
        <button type="button" class="limb-pick" data-way="down" aria-pressed="false">${loc('SACADIA.Elevation.Down')}</button></div></div>` : '';
    const result = await sacDialog.wait({
      window: { title: loc(climb ? 'SACADIA.BasicAction.Climb' : 'SACADIA.BasicAction.Drop') },
      position: { width: 380 },
      content: `<div class="sac-prompt roll-prompt other-prompt elevation-prompt">
        <div class="sp-row"><span class="sac-label">${loc('SACADIA.Elevation.Feet')}</span>
          <div class="adv-stepper">
            <button type="button" class="step" data-step="-5" aria-label="${loc('SACADIA.Elevation.Less')}"><i class="fa-solid fa-minus"></i></button>
            <output class="adv-value">${start}ft</output>
            <button type="button" class="step" data-step="5" aria-label="${loc('SACADIA.Elevation.More')}"><i class="fa-solid fa-plus"></i></button>
          </div>
          <input type="hidden" name="feet" value="${start}"/></div>
        ${ways}
        <div class="sp-summary"></div>
      </div>`,
      buttons: [{ action: 'go', label: loc(climb ? 'SACADIA.BasicAction.Climb' : 'SACADIA.BasicAction.Drop'), icon: `fa-solid ${climb ? 'fa-arrows-up-down' : 'fa-arrow-down-long'}`, default: true,
        callback: (event, button, dialog) => read(dialog.element) }],
      render: (event, dialog) => {
        const root = dialog.element;
        const feet = root.querySelector('[name="feet"]');
        const update = () => {
          const now = read(root);
          root.querySelector('.adv-value').textContent = `${now.feet}ft`;
          const after = elevationAfter({ action, feet: now.feet, elevation: elevation ?? 0, down: now.down, reach });
          const lines = [elevation == null ? game.i18n.format('SACADIA.Elevation.NoToken', { name: esc(name) })
            : game.i18n.format('SACADIA.Elevation.FromTo', { from: `<b>${elevation}</b>`, to: `<b>${after.elevation}</b>` })];
          lines.push(game.i18n.format(`SACADIA.Elevation.${climb ? 'Climb' : 'Drop'}${after.over ? 'Over' : 'Reach'}`, { reach, over: after.over }));
          root.querySelector('.sp-summary').innerHTML = lines.join('<br>');
          root.querySelector('.sp-summary').classList.toggle('warn', after.over > 0);
        };
        root.querySelectorAll('.adv-stepper .step').forEach((b) => b.addEventListener('click', (e) => {
          e.preventDefault();
          feet.value = String(Math.max(5, (Number(feet.value) || 0) + Number(b.dataset.step)));
          update();
        }));
        root.querySelectorAll('.limb-pick').forEach((b) => b.addEventListener('click', (e) => {
          e.preventDefault();
          root.querySelectorAll('.limb-pick').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
          update();
        }));
        update();
      },
      rejectClose: false,
    });
    if (result == null || result === false) return null;
    // A stubbed answer (tests) may be a bare value: the action's full reach, a Climb going up.
    return typeof result === 'object' ? result : { feet: start, down: !climb };
  }

  /**
   * Ask what an Other action costs: a name for the turn's log, its AP, and the limbs it exhausts (one arm or two, and
   * any of the rest). The line under them says what it will cost right now, with the +1 AP for a limb already spent.
   * @param {Actor} actor
   * @returns {Promise<{label: string, ap: number, limbs: string[]}|null>} null when closed.
   */
  static async #otherActionDialog(actor) {
    const loc = (k) => game.i18n.localize(k);
    const esc = foundry.utils.escapeHTML;
    const other = CONFIG.SACADIA.basicActions.other;
    const fallback = { label: loc(other.label), ap: other.ap, limbs: [...other.limbs] };
    const limbs = Object.entries(CONFIG.SACADIA.limbs).map(([key, label]) =>
      `<button type="button" class="limb-pick" data-limb="${key}" aria-pressed="false">${esc(loc(label))}</button>`).join('');
    const read = (root) => ({
      label: root.querySelector('[name="label"]').value.trim() || fallback.label,
      ap: Math.max(0, Math.round(Number(root.querySelector('[name="ap"]').value) || 0)),
      limbs: [...root.querySelectorAll('.limb-pick[aria-pressed="true"]')].map((b) => b.dataset.limb),
    });
    const result = await sacDialog.wait({
      window: { title: loc('SACADIA.Other.Title') },
      position: { width: 430 }, // the six limbs on one row
      content: `<div class="sac-prompt roll-prompt other-prompt">
        <div class="sp-row"><span class="sac-label">${loc('SACADIA.Other.What')}</span>
          <input type="text" name="label" value="" placeholder="${esc(loc('SACADIA.Other.WhatPlaceholder'))}" autofocus/></div>
        <div class="sp-row"><span class="sac-label">${loc('SACADIA.Economy.Ap')}</span>
          <div class="adv-stepper">
            <button type="button" class="step" data-step="-1" aria-label="${loc('SACADIA.Other.LessAp')}"><i class="fa-solid fa-minus"></i></button>
            <output class="adv-value">${fallback.ap}</output>
            <button type="button" class="step" data-step="1" aria-label="${loc('SACADIA.Other.MoreAp')}"><i class="fa-solid fa-plus"></i></button>
          </div>
          <input type="hidden" name="ap" value="${fallback.ap}"/></div>
        <div class="sp-block"><span class="sac-label">${loc('SACADIA.Other.Limbs')}</span><div class="limb-picks">${limbs}</div></div>
        <div class="sp-summary"></div>
      </div>`,
      buttons: [{ action: 'spend', label: loc('SACADIA.Other.Spend'), icon: 'fa-solid fa-bolt', default: true,
        callback: (event, button, dialog) => read(dialog.element) }],
      render: (event, dialog) => {
        const root = dialog.element;
        const ap = root.querySelector('[name="ap"]');
        const update = () => {
          const now = read(root);
          root.querySelector('.adv-value').textContent = String(now.ap);
          const { reused } = resolveLimbSlots(now.limbs, actor.system.exhaustion ?? {});
          const cost = effectiveApCost(now.ap, reused);
          root.querySelector('.sp-summary').innerHTML = game.i18n.format(reused ? 'SACADIA.Other.CostReused' : 'SACADIA.Other.Cost',
            { ap: `<b>${cost}</b>`, limbs: esc(now.limbs.map((l) => loc(CONFIG.SACADIA.limbs[l])).join(', ') || loc('SACADIA.Other.NoLimb')) });
        };
        root.querySelectorAll('.adv-stepper .step').forEach((b) => b.addEventListener('click', (e) => {
          e.preventDefault();
          ap.value = String(Math.max(0, (Number(ap.value) || 0) + Number(b.dataset.step)));
          update();
        }));
        root.querySelectorAll('.limb-pick').forEach((b) => b.addEventListener('click', (e) => {
          e.preventDefault();
          const on = b.getAttribute('aria-pressed') !== 'true';
          b.setAttribute('aria-pressed', String(on));
          // One arm or two, not both.
          const twin = { oneArm: 'twoArm', twoArm: 'oneArm' }[b.dataset.limb];
          if (on && twin) root.querySelector(`.limb-pick[data-limb="${twin}"]`)?.setAttribute('aria-pressed', 'false');
          update();
        }));
        update();
      },
      rejectClose: false,
    });
    if (result == null || result === false) return null;
    // A stubbed answer (tests) may be a bare value: the plain 1 AP, no limb.
    return typeof result === 'object' ? result : fallback;
  }

  /**
   * Undo a logged action: refund its AP (clamped to Max) and clear the exact limb slots it set,
   * then drop it from the log. Defaults to the last entry.
   */
  static async #onUndoAction(event, target) {
    const log = this.actor.system.actionLog ?? [];
    const idx = target.dataset.index != null ? Number(target.dataset.index) : log.length - 1;
    // A Move the system charged for a drag, undone here, is forgiven: the feet it paid for stay paid, so the next
    // step isn't charged again. (Foundry's own undo, Ctrl+Z, takes the move back and the charge with it.)
    await this.#use.undoAction(idx, { keepCredit: !!log[idx]?.auto });
  }

  /** Reset the turn economy manually: AP back to Max, all limbs un-exhausted, log cleared (rules/turn.mjs). */
  static async #onResetTurn() {
    await resetActionEconomy(this.actor);
  }

  /** Quick/Short Rest and Long/Nightly Rest (rules/rest.mjs). */
  static async #onShortRest() {
    await shortRest(this.actor);
  }

  static async #onFitfulRest() {
    await fitfulRest(this.actor);
  }

  /** A Long Rest: the window to plan its weeks (apps/long-rest.mjs). */
  static #onLongRest() {
    LongRest.open(this.actor);
  }

  /* -------------------------------------------- */
  /*  Money and Influence (helpers/downtime.mjs)  */
  /* -------------------------------------------- */

  /** Change a gold coin into silver, or (shift-click) silver into a gold. */
  static async #onMakeChange(event) {
    const rate = silverRate();
    const { gc = 0, sc = 0 } = this.actor.system.money ?? {};
    if (event.shiftKey) {
      if (sc < rate) return ui.notifications.warn(game.i18n.format('SACADIA.Money.NotEnoughSilver', { rate }));
      return this.actor.update({ 'system.money': { gc: gc + 1, sc: sc - rate } });
    }
    if (gc < 1) return ui.notifications.warn(game.i18n.localize('SACADIA.Money.NoGold'));
    return this.actor.update({ 'system.money': { gc: gc - 1, sc: sc + rate } });
  }

  /** A new character's starting gold, from their profession (pp.20–22). */
  static async #onStartingGold() {
    const gold = STARTING_GOLD[this.actor.system.professions?.primary?.key] ?? 0;
    if (!gold) return;
    const { gc = 0, sc = 0 } = this.actor.system.money ?? {};
    await this.actor.update({ 'system.money': { gc: gc + gold, sc } });
  }

  /** Sell an item to a merchant, for half its marked price (p.266), asking first. */
  static async #onSellItem(event, target) {
    const item = this.actor.items.get(target.closest('[data-item-id]')?.dataset.itemId);
    if (!item) return;
    const rate = silverRate();
    const qty = Math.max(1, item.system.quantity ?? 1);
    const each = sellPrice(priceGc(item.system, rate), rate);
    if (!each) return ui.notifications.warn(game.i18n.format('SACADIA.Money.NoValue', { name: item.name }));
    const ok = await sacDialog.confirm({ window: { title: game.i18n.localize('SACADIA.Money.SellTitle') }, rejectClose: false,
      content: `<p>${game.i18n.format('SACADIA.Money.SellConfirm', { name: foundry.utils.escapeHTML(item.name), price: formatCoins(each, rate) })}</p>` });
    if (!ok) return;
    await this.actor.update({ 'system.money': receive(this.actor.system.money ?? {}, each, rate) });
    if (qty > 1) await item.update({ 'system.quantity': qty - 1 });
    else await item.delete();
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="sacadia chat-card note-card">${game.i18n.format('SACADIA.Money.Sold', { name: foundry.utils.escapeHTML(this.actor.name), item: foundry.utils.escapeHTML(item.name), price: formatCoins(each, rate) })}</div>` });
  }

  static async #onAddInfluence() {
    await this.actor.update({ 'system.influence': [...(this.actor.system.influence ?? []), { group: '', value: 1 }] });
  }

  static async #onRemoveInfluence(event, target) {
    const list = [...(this.actor.system.influence ?? [])];
    list.splice(Number(target.closest('[data-index]')?.dataset.index), 1);
    await this.actor.update({ 'system.influence': list });
  }

  /** Spend a point of Influence (p.264): take action, investigate a lead, or get a thing — posted for the GM. */
  static async #onSpendInfluence(event, target) {
    const idx = Number(target.closest('[data-index]')?.dataset.index);
    const list = (this.actor.system.influence ?? []).map((g) => ({ group: g.group, value: g.value }));
    const held = list[idx];
    if (!held?.value) return;
    const use = await sacDialog.wait({
      window: { title: game.i18n.format('SACADIA.Influence.SpendTitle', { group: held.group || '—' }) },
      content: `<p>${game.i18n.localize('SACADIA.Influence.SpendHint')}</p>`,
      buttons: ['Action', 'Lead', 'Thing'].map((k, i) => ({ action: k, label: game.i18n.localize(`SACADIA.Influence.Use.${k}`), default: i === 0, callback: () => k })),
      rejectClose: false,
    });
    if (!use) return;
    held.value -= 1;
    await this.actor.update({ 'system.influence': list });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="sacadia chat-card note-card">${game.i18n.format('SACADIA.Influence.Spent', { name: foundry.utils.escapeHTML(this.actor.name),
        group: foundry.utils.escapeHTML(held.group || '—'), use: game.i18n.localize(`SACADIA.Influence.Use.${use}`), left: held.value })}</div>` });
  }

  /** Roll initiative, joining the encounter if need be (rules/initiative.mjs). */
  static async #onRollInitiative() {
    await rollInitiative(this.actor);
  }

  /* -------------------------------------------- */
  /*  Rests (book p.235)                           */
  /* -------------------------------------------- */

  /**
   * Roll-preview tooltip (HTML for `data-tooltip-html`) for an ability's Use button: the to-hit and
   * damage formulas exactly as the chat card will roll them — `@refs` and formula counts folded to
   * concrete numbers (so `ceil(@proficiency/2)d8` reads `1d8`), the target defense, any standing
   * advantage/disadvantage, and the self-scoped conditional modifiers that ride along, with those that read only the
   * weapon the attack uses (Bigger Stones). Self-only: target-contextual modifiers need a target, so they surface on
   * the card at roll time, not here.
   * @returns {string} tooltip HTML, or '' when the ability makes no roll.
   */
  #abilityRollTip(item, weapon) {
    const sys = item.system;
    const activities = sys.activities ?? [];
    if (!activities.some((a) => ['attack', 'save', 'damage'].includes(a.type))) return '';

    const numbers = this.actor.system._modifierNumbers?.() ?? {};
    const bonuses = this.actor.system.bonuses ?? {};
    const catalogId = item.flags?.sacadia?.catalogId;
    const damageOpts = {
      extraSteps: this.actor.system.abilityDamageSteps?.[catalogId] ?? 0,
      selfScaling: item.flags?.sacadia?.selfScaling ?? null,
      numbers,
    };
    const abilityToHit = this.actor.system.abilityToHit?.[catalogId] ?? 0;
    const abilityDamage = this.actor.system.abilityDamage?.[catalogId] ?? 0;
    const adv = (this.actor.system.advantage?.toHit ?? 0) - (this.actor.system.disadvantage?.toHit ?? 0);

    const esc = (s) => foundry.utils.escapeHTML(String(s));
    // Resolve @refs to their numeric value for display, leaving dice untouched.
    const disp = (f) => esc(String(f).replace(/@([\w.]+)/g, (_, r) => String(Number(numbers[r] ?? 0))));
    const rows = [];
    const weaponNotes = []; // what the attack's weapon adds (a die-step for a picked weapon type …)

    for (const act of activities) {
      const category = act.type === 'attack' ? act.attack.category : '';
      const wmod = act.type === 'attack' && weapon ? this.#use.weaponBoundModifiers(weapon, numbers, category, catalogId) : null;
      if (wmod) weaponNotes.push(...wmod.notes.filter((n) => ['toHit', 'damage', 'damageDice', 'dieStep'].includes(n.target)));
      const flatToHit = (bonuses.toHit?.all ?? 0) + (category ? (bonuses.toHit?.[category] ?? 0) : 0) + abilityToHit + (wmod?.toHit ?? 0);
      const flatDamage = (bonuses.damage?.all ?? 0) + (category ? (bonuses.damage?.[category] ?? 0) : 0) + abilityDamage + (wmod?.damage ?? 0);
      const dd = this.actor.system.damageDiceBonus ?? {};
      const diceBonus = [
        ...(dd.all ?? []), ...(category ? (dd[category] ?? []) : []),
        ...(this.actor.system.abilityDamageDice?.[catalogId] ?? []),
        ...(wmod?.dice ?? []),
      ].map((d) => ({ label: d.label, formula: AbilityUse.resolveDiceLabel(d.formula, numbers) }));

      if (act.type === 'attack') {
        const traitKey = act.attack.effectiveTrait;
        const printed = act.attack.toHit ?? null; // a stat block's whole to-hit
        let f = printed !== null ? `d20 ${printed < 0 ? '-' : '+'} ${Math.abs(printed)}`
          : AbilityUse.proficientIn(this.actor, act.attack.category) ? 'd20 + @proficiency' : 'd20';
        if (traitKey && printed === null) f += ` + @${traitKey}`;
        if (flatToHit) f += ` + ${flatToHit}`;
        const vs = act.attack.defense
          ? ` <small>${esc(game.i18n.localize('SACADIA.Card.Vs'))} ${esc(game.i18n.localize(`SACADIA.Defense.${act.attack.defense.toUpperCase()}`))}</small>` : '';
        rows.push(`<div class="tip-row"><span class="tip-k">${esc(game.i18n.localize('SACADIA.Card.ToHit'))}${vs}</span><span class="tip-v">${disp(f)}</span></div>`);
      }

      if (act.type === 'save') {
        const dc = act.save.dc ?? actorCheckDc(this.actor);
        const trait = act.save.trait ? ` <small>${esc(game.i18n.localize(CONFIG.SACADIA.stats[act.save.trait]))}</small>` : '';
        rows.push(`<div class="tip-row"><span class="tip-k">${esc(game.i18n.localize('SACADIA.Activity.Save'))}${trait}</span><span class="tip-v">${esc(game.i18n.localize('SACADIA.Defense.CheckDC'))} ${esc(dc)}</span></div>`);
      }

      if (['attack', 'save', 'damage'].includes(act.type)) {
        const weaponPart = (weapon && act.type === 'attack' && weapon.system.weaponDamage?.denomination)
          ? weapon.system.weaponDamage : null;
        const formula = this.#use.buildDamageFormula(act, bonuses, { ...damageOpts, extraSteps: damageOpts.extraSteps + (wmod?.dieStep ?? 0),
          flatDamage, diceBonus, weaponPart });
        if (formula != null) {
          rows.push(`<div class="tip-row"><span class="tip-k">${esc(game.i18n.localize('SACADIA.Card.Damage'))}</span><span class="tip-v">${disp(formula)}</span></div>`);
        }
      }
    }

    if (!rows.length) return '';

    // Standing advantage/disadvantage (the prompt at roll time adds to this).
    if (adv) {
      const kind = game.i18n.localize(adv > 0 ? 'SACADIA.Roll.AdvShort' : 'SACADIA.Roll.DisadvShort');
      rows.push(`<div class="tip-warn">${esc(Math.abs(adv))}× ${esc(kind)}</div>`);
    }

    // Self-scoped conditional modifiers that qualify right now (provenance for the numbers above).
    const applicable = (this.actor.system.activeModifiers ?? [])
      .filter((m) => ['all', 'melee', 'ranged', 'magic'].includes(m.scope) || m.scope === catalogId)
      .filter((m) => ['toHit', 'damage', 'damageDice', 'dieStep', 'advantage.toHit'].includes(m.target));
    const fromWeapon = mergeReceipts(weaponNotes);
    if (applicable.length || fromWeapon.length) {
      const fmt = (m) => {
        if (m.mode === 'dice') return `+${AbilityUse.resolveDiceLabel(m.value, numbers)} · ${m.label}`;
        const v = resolveModifierValue(m.value, numbers);
        const step = m.mode === 'step' || m.target === 'dieStep' ? ` ${game.i18n.localize('SACADIA.Roll.Step')}` : '';
        return `${v >= 0 ? '+' : ''}${v}${step} · ${m.label}`;
      };
      rows.push(`<div class="tip-mods"><span class="tip-mods-label">${esc(game.i18n.localize('SACADIA.Roll.Modifiers'))}</span>${
        [...applicable, ...fromWeapon].map((m) => `<span class="tip-mod">${esc(fmt(m))}</span>`).join('')}</div>`);
    }
    // A charging weapon's damage dice wait on the roll's advantage (book p.184), which the preview can't count: say so.
    if (weapon && activities.some((a) => a.type === 'attack') && (CONFIG.SACADIA.chargingWeapons ?? []).includes(weapon.system.weaponType)) {
      rows.push(`<div class="tip-note">${esc(game.i18n.localize('SACADIA.Roll.ChargingTip'))}</div>`);
    }

    return `<div class="sac-tip sac-rolltip"><div class="tip-title">${esc(game.i18n.localize('SACADIA.Card.Preview'))}</div>${rows.join('')}</div>`;
  }

  /**
   * Toggle the "Out of Range" marker on each rangeable ability row against the currently-targeted
   * token. No target (or no token/canvas) → distance is null → all markers hidden.
   */
  #refreshRangeMarkers() {
    if (!this.element) return;
    const dist = this.#use.targetDistance();
    for (const row of this.element.querySelectorAll('.ability-row[data-range]')) {
      const marker = row.querySelector('.out-of-range');
      if (!marker) continue;
      const out = dist != null && dist > Number(row.dataset.range);
      marker.hidden = !out;
      row.classList.toggle('is-out-of-range', out);
    }
  }

  /**
   * Restore/persist each Backstory prompt box's height, and (attempt to) make it vertically
   * resizable. Height is a per-user UI preference (never a document write, so a non-owner viewer can
   * size their own view), keyed by actor + field in localStorage; saved only on `pointerup` — real
   * user intent — so a programmatic restore or a hidden-tab (zero-height) layout never clobbers it.
   *
   * KNOWN ISSUE (see docs/KNOWN-ISSUES.md): the resize grip doesn't work in play despite the inline
   * `important` below (which should beat Foundry core's `textarea { resize: none }` and its cascade
   * layering). Left in place — persistence is ready for when the grip is fixed. Boxes scroll
   * internally meanwhile, so long entries stay usable.
   */
  #restoreBioSizes() {
    if (!this.element) return;
    for (const el of this.element.querySelectorAll('.bio-input[data-bio-field]')) {
      el.style.setProperty('resize', 'vertical', 'important');
      const key = `sacadia.bioH.${this.actor.id}.${el.dataset.bioField}`;
      const saved = Number(localStorage.getItem(key));
      if (saved >= 40) el.style.height = `${saved}px`;
      el.addEventListener('pointerup', () => {
        const h = Math.round(el.getBoundingClientRect().height);
        if (h >= 40) localStorage.setItem(key, String(h));
      });
    }
  }

  /**
   * Make the sheet's action controls work from the keyboard. They are `<a data-action>` (no `href`), which Tab skips and
   * Enter ignores: each becomes a tab stop with a button's role (a tab's, on the tab bar) and a name for a screen reader
   * when it's only an icon; Enter and Space click the focused one. Using one redraws the sheet, so the control that was
   * used is found again afterwards and given the focus back.
   */
  #keyboardControls() {
    const root = this.element;
    for (const el of root.querySelectorAll('a[data-action]')) {
      if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
      const tab = !!el.closest('.sheet-tabs');
      if (!el.hasAttribute('role')) el.setAttribute('role', tab ? 'tab' : 'button');
      if (tab) el.setAttribute('aria-selected', String(el.classList.contains('active')));
      // An icon alone needs a name (an ability's icon, whose only text is its AP cost, takes the ability's).
      if (!el.hasAttribute('aria-label') && (!el.textContent.trim() || el.matches('.ability-use'))) {
        const name = el.closest('[data-item-id]')?.querySelector('.ability-name, .inv-name')?.textContent.trim();
        const what = el.getAttribute('title') || el.dataset.tooltip || '';
        const label = el.matches('.ability-use') ? (name || what) : (what && name ? `${what}: ${name}` : (what || name));
        if (label) el.setAttribute('aria-label', label);
      }
    }
    root.querySelector('.sheet-tabs')?.setAttribute('role', 'tablist');
    if (!root.dataset.sacKeys) {
      root.dataset.sacKeys = '1';
      root.addEventListener('keydown', (ev) => {
        if ((ev.key !== 'Enter' && ev.key !== ' ') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const el = ev.target instanceof HTMLElement && ev.target.matches('a[data-action]') ? ev.target : null;
        if (!el) return;
        ev.preventDefault();
        this.#refocus = { ...SacadiaActorSheet.#controlKey(el), at: Date.now() };
        el.click();
      });
    }
    // Hand the focus back to the control a key press used, now that it has been drawn again: only when the redraw left
    // the focus nowhere (a prompt the action opened keeps it), and for each redraw the key press sets off (one action
    // can redraw the sheet several times: the update, then what follows from it), which the two seconds cover.
    const lost = !document.activeElement || document.activeElement === document.body;
    if (this.#refocus && lost && Date.now() - this.#refocus.at < 2000) {
      [...root.querySelectorAll(`a[data-action="${this.#refocus.action}"]`)]
        .find((el) => SacadiaActorSheet.#controlKey(el).id === this.#refocus.id)?.focus({ preventScroll: true });
    }
  }

  /** What tells one action control from another across a redraw: its action, its data attributes and the item it's on. */
  static #controlKey(el) {
    const data = Object.entries(el.dataset).filter(([k]) => !k.startsWith('tooltip')).map(([k, v]) => `${k}=${v}`).sort().join('|');
    return { action: el.dataset.action, id: `${data}#${el.closest('[data-item-id]')?.dataset.itemId ?? ''}#${el.closest('[data-effect-id]')?.dataset.effectId ?? ''}` };
  }

  /** @override — refresh range markers each render, and (once) hook target/token changes to keep them live. */
  _onRender(context, options) {
    super._onRender(context, options);
    // Permanent-pick selects write straight to the owned ability's flag (not the actor form); a weapon pick to the weapons.
    for (const sel of this.element.querySelectorAll('select.ability-pick')) {
      sel.addEventListener('change', async (ev) => {
        ev.stopPropagation();
        const item = this.actor.items.get(ev.currentTarget.closest('[data-item-id]')?.dataset.itemId);
        if (!item) return;
        const slot = Number(ev.currentTarget.dataset.slot) === 2 ? 2 : 1;
        const kind = item.system[slot === 2 ? 'pick2' : 'pick']?.kind;
        const value = ev.currentTarget.value;
        if (kind === 'divineWeapon' || kind === 'namedWeapon') return this.#designateWeapon(item, kind, value);
        await item.setFlag('sacadia', slot === 2 ? 'pickValue2' : 'pickValue', value);
        // A creature pick keeps the name for display when that creature isn't on the scene.
        if (kind === 'creature') await item.setFlag('sacadia', 'pickLabel', game.actors.get(value)?.name ?? ev.currentTarget.selectedOptions?.[0]?.text ?? '');
      });
    }
    // Identity: choosing an ancestry or culture makes it the character's (rules/identity.mjs setOrigin); its subculture and
    // the option it asks for are set on the held item.
    for (const sel of this.element.querySelectorAll('select.origin-select')) {
      sel.addEventListener('change', (ev) => {
        ev.stopPropagation();
        this.#chooseOrigin(ev.currentTarget.dataset.kind, ev.currentTarget.value);
      });
    }
    for (const sel of this.element.querySelectorAll('select.origin-field')) {
      sel.addEventListener('change', async (ev) => {
        ev.stopPropagation();
        const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
        await item?.update({ [`system.${ev.currentTarget.dataset.field}`]: ev.currentTarget.value });
      });
    }
    this.#refreshRangeMarkers();
    this.#restoreBioSizes();
    this.#keyboardControls();
    if (!this.#rangeHooks) {
      this.#rangeHooks = [
        ['targetToken', Hooks.on('targetToken', () => this.#refreshRangeMarkers())],
        ['updateToken', Hooks.on('updateToken', (doc, ch) => {
          // v14: the fresh coords arrive in `ch` while the document lags — cache them so every refresh
          // path (including a render-driven one) measures the real position, not the stale document.
          if ('x' in ch || 'y' in ch) this.#tokenPos.set(doc.id, { x: ch.x ?? doc.x, y: ch.y ?? doc.y });
          this.#refreshRangeMarkers();
        })],
      ];
    }
  }

  /** @override — tear down the range-marker hooks when the sheet closes. */
  async _onClose(options) {
    await super._onClose(options);
    for (const [name, id] of this.#rangeHooks ?? []) Hooks.off(name, id);
    this.#rangeHooks = null;
    this.#tokenPos.clear();
  }

  /** Ask which of several abilities to use (the palette's Attack, with more than one weapon at hand). */
  static async #pickAbility(items) {
    const id = await sacDialog.wait({
      window: { title: game.i18n.localize('SACADIA.BasicAction.PickTitle') },
      content: `<p>${game.i18n.localize('SACADIA.BasicAction.PickHint')}</p>`,
      buttons: [
        ...items.map((i) => ({ action: i.id, label: i.name, callback: () => i.id })),
        { action: 'none', label: game.i18n.localize('Cancel'), callback: () => 'none' },
      ],
      rejectClose: false,
    });
    return id && id !== 'none' ? items.find((i) => i.id === id) ?? null : null;
  }

  static async #pickBoost(boosts) {
    const id = await sacDialog.wait({
      window: { title: game.i18n.localize('SACADIA.Boost.PickTitle') },
      content: `<p>${game.i18n.localize('SACADIA.Boost.PickHint')}</p>`,
      buttons: [
        ...boosts.map((b) => ({ action: b.id, label: b.name, callback: () => b.id })),
        { action: 'none', label: game.i18n.localize('SACADIA.Boost.None'), callback: () => 'none' },
      ],
      rejectClose: false,
    });
    return id && id !== 'none' ? boosts.find((b) => b.id === id) ?? null : null;
  }

  /**
   * Step a dice-severity condition track up or down (clamped 0–6).
   * @this {SacadiaActorSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onConditionStep(event, target) {
    const { key, dir } = target.dataset;
    // Madness is its own 0–6 track; other conditions keep levels past 6 (effects still cap at 6, p.258).
    const max = key === 'madness' ? 6 : CONFIG.SACADIA.conditionStoreMax;
    const current = this.actor.system.conditions?.[key]?.value ?? 0;
    const next = Math.clamp(current + (dir === 'up' ? 1 : -1), 0, max);
    await this.actor.update({ [`system.conditions.${key}.value`]: next });
  }

  /**
   * Roll a condition-resistance check (book p258, "Giving an Adversarial Condition") — distinct from
   * a normal single Make-Trait-Check, which stays untouched. The attacker declares a level; the
   * defender rolls one Trait Check per level and takes one level of the condition for every check that
   * FAILS the attacker's Check DC.
   *
   * The player never enters the DC (they don't know a monster's). Instead the dice pool is rolled
   * here and posted as a card carrying a `flags.sacadia.resist` request; the GM client resolves it
   * (see resolveResist): if the player **targeted the source** creature, its hidden Check DC decides
   * each die and the levels auto-apply; with **no target**, the dice are whispered to the GM to
   * assign failures manually.
   *
   * Advantage handling (book p.258): net advantage rolls that many *extra* dice and keeps the highest
   * N; net disadvantage rolls that many extra dice and keeps the lowest N. The actor's own `trait`
   * advantage/disadvantage sinks (Frenzy, Panic, …) fold into the net before that split.
   * @this {SacadiaActorSheet}
   */
  static async #onResistCondition(event, target) {
    event.preventDefault();
    const loc = (k) => game.i18n.localize(k);
    // The condition is fixed by which name was clicked in the tracker (data-key). Fall back to the
    // first condition only if invoked without one (defensive — every tracker row supplies a key).
    const condition = target?.dataset?.key ?? Object.keys(CONFIG.SACADIA.conditions)[0];
    const condLabel = loc(CONFIG.SACADIA.conditions[condition]?.label ?? condition);
    const statOpts = Object.entries(CONFIG.SACADIA.stats)
      .map(([k, l]) => `<option value="${k}">${loc(l)}</option>`).join('');
    const held = this.actor.system.conditions?.[condition]?.value ?? 0;

    // The source of the condition = the currently-targeted token (its hidden Check DC is used). Note
    // it up front so the dialog can tell the player which resolution path they're on.
    const srcToken = Array.from(game.user.targets ?? [])[0];
    const srcName = srcToken?.document?.name ?? srcToken?.name ?? null;
    const dcNote = srcName
      ? game.i18n.format('SACADIA.Resist.SourceNote', { name: srcName })
      : loc('SACADIA.Resist.NoSourceNote');

    // Two uses of the same per-level pool (book p.218/238/258):
    //  - Make Trait Check (the action): 1 check (+1 per extra AP, a "consistent" roll); every success
    //    removes one level of a condition you already have.
    //  - Incoming levels: one check per level someone attempts to give you; every failure is a level taken
    //    (for GM-called checks — ability saves roll this automatically from the card).
    const form = await sacDialog.wait({
      window: { title: game.i18n.format('SACADIA.Resist.TitleFor', { condition: condLabel }) },
      position: { width: 460 },
      content: `<div class="resist-prompt">
        <div class="rp-row"><label>${loc('SACADIA.Resist.Mode')}</label><select name="mode">
          <option value="reduce"${held > 0 ? ' selected' : ''}>${loc('SACADIA.Resist.ModeReduce')}</option>
          <option value="incoming"${held > 0 ? '' : ' selected'}>${loc('SACADIA.Resist.ModeIncoming')}</option></select></div>
        <div class="rp-row"><label>${loc('SACADIA.Resist.Trait')}</label><select name="trait">${statOpts}</select></div>
        <div class="rp-row"><label>${loc('SACADIA.Resist.Levels')}</label><input type="number" name="levels" value="1" min="1"/></div>
        <div class="rp-row"><label>${loc('SACADIA.Resist.ExtraAp')}</label><input type="number" name="extra" value="0" min="0"/></div>
        <div class="rp-row"><label>${loc('SACADIA.Resist.Advantage')}</label><input type="number" name="adv" value="0" step="1"/></div>
        <p class="source-note">${dcNote}</p>
        <p class="hint">${loc('SACADIA.Resist.Hint')}</p>
      </div>`,
      buttons: [{
        action: 'roll', label: loc('SACADIA.Resist.Roll'), icon: 'fa-solid fa-dice-d20', default: true,
        callback: (e, b, dialog) => {
          const el = dialog.element;
          const num = (n, d) => { const v = Number(el.querySelector(`[name="${n}"]`)?.value); return Number.isFinite(v) ? v : d; };
          return {
            condition,
            mode: el.querySelector('[name="mode"]')?.value === 'reduce' ? 'reduce' : 'incoming',
            trait: el.querySelector('[name="trait"]')?.value,
            levels: Math.max(1, Math.round(num('levels', 1))),
            extra: Math.max(0, Math.round(num('extra', 0))),
            adv: Math.round(num('adv', 0)),
          };
        },
      }],
      rejectClose: false,
    });
    if (!form) return;
    const reduce = form.mode === 'reduce';

    // Make Trait Check is an action: 1 AP and Body (p.239), plus any extra AP spent to roll it consistently.
    if (reduce) {
      const spent = await this.#use.spendAction({ label: loc('SACADIA.BasicAction.MakeTraitCheck'), ap: 1 + form.extra, limbs: CONFIG.SACADIA.basicActions.makeTraitCheck.limbs, key: 'makeTraitCheck' });
      if (!spent) return;
    }
    // Bolers Ban: a Make Trait Check against the picked (Drain Tolerant) condition doesn't roll — it simply
    // removes one level.
    if (reduce && (this.actor.system._picks?.().condition ?? []).some((pk) => pk.id === 'bolers_ban' && pk.value === form.condition)) {
      const next = Math.max(0, held - 1);
      await this.actor.update({ [`system.conditions.${form.condition}.value`]: next });
      return AbilityUse.postCard({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<div class="sacadia chat-card resist-card">${cardHead({ ...traitEmblem(form.trait), title: condLabel, tag: loc('SACADIA.Check.MakeTraitCheck') })}`
          + `<div class="rc-resolution"><span class="clean">${game.i18n.format('SACADIA.Resist.BolersBan', { condition: condLabel, value: next })}</span></div></div>`,
      });
    }
    const L = reduce ? 1 + form.extra : form.levels;

    // The checker's own modifiers for *this* check (see helpers/check-pool.mjs): `self:checking:*` for any
    // check against the condition, `self:resisting:*` for the Make Trait Check action, `self:saving:*` for
    // incoming levels — plus Aware Foe's "a condition given to you by a targeted foe".
    const grp = CONFIG.SACADIA.conditions[form.condition]?.group ?? '';
    const selfOpts = this.actor.system._rollOptions?.() ?? {};
    const ctxOpts = { ...selfOpts, ...checkContext(form.condition, grp, reduce ? 'resist' : 'save', this.actor.system._picks?.().condition ?? []),
      [`self:checking:trait:${form.trait}`]: true };
    const srcUuid = srcToken?.document?.uuid;
    if (srcUuid && (this.actor.system.marks?.['targeted-foe'] ?? []).includes(srcUuid)) ctxOpts['self:resisting:from:targeted-foe'] = true;
    const items = this.actor.items.filter((i) => i.type === 'ability').map((i) => ({ name: i.name, modifiers: i.system.modifiers, id: i.flags?.sacadia?.catalogId, pickValue: i.system.pick?.kind ? (i.flags?.sacadia?.pickValue ?? '') : undefined }))
      .concat(jewelryCheckItems([...this.actor.items]), statBlockCheckItems(this.actor));
    const own = foldCheckModifiers(items, ctxOpts, this.actor.system._modifierNumbers?.() ?? {});
    const spend = await promptCheckSpends(this.actor, ctxOpts);
    const proneDis = selfOpts['self:prone'] && /physical/i.test(grp) ? 1 : 0;

    const rollData = this.actor.getRollData();
    const mod = (Number(rollData[form.trait]) || 0) + (Number(rollData.proficiency) || 0) + (Number(rollData.traitBonus) || 0) + own.bonus + spend.bonus;
    const cloudDis = blackcloudDisadvantage(this.actor, grp);
    const witchAura = witchCheckAura(this.actor);
    const net = form.adv + own.adv + spend.adv - proneDis - cloudDis + witchAura + (this.actor.system.advantage?.trait ?? 0) - (this.actor.system.disadvantage?.trait ?? 0);
    const { poolCount } = planPool(L, net);
    const fumble = this.actor.system.conditions?.fumbled?.value ?? 0;

    const roll = await new Roll(`${poolCount}d20`).evaluate();
    const raws = roll.dice[0].results.map((r) => r.result);
    await this.#use.consumeRollGrants();
    if (fumble > 0) await this.actor.update({ 'system.conditions.fumbled.value': 0 });
    // Totals that count (the kept dice) — the GM compares them to the hidden DC; pass/fail isn't decided here.
    const guided = this.actor.system.bonuses?.traitBonusOne ?? 0;
    const sc = scorePool(raws, { levels: L, net, mod, fumble, bonusOne: (spend.bonusOne ?? 0) + guided });
    if (guided) await this.#use.consumeRollGrants();
    const keptTotals = sc.keptTotals;

    // --- chat card (dice shown; the outcome slot is filled GM-side) ---
    const traitLabel = loc(CONFIG.SACADIA.stats[form.trait]);
    const notes = [...own.notes, ...spend.notes, ...(proneDis ? [loc('SACADIA.Simple.Prone')] : []), ...(cloudDis ? ['Blackcloud'] : []), ...(fumble ? [`${loc('SACADIA.Condition.Fumbled')} −${fumble}`] : [])];
    const content = AbilityUse.checkCardHtml({ ...traitEmblem(form.trait), entries: sc.entries, notes, title: condLabel,
      tag: loc(reduce ? 'SACADIA.Check.MakeTraitCheck' : 'SACADIA.Check.Resisting'),
      meta: [traitLabel, game.i18n.format(reduce ? 'SACADIA.Check.ChecksN' : 'SACADIA.Check.LevelsN', { n: L }), advantageText(net)] });

    await AbilityUse.postCard({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content,
      rolls: [roll],
      sound: CONFIG.sounds.dice,
      flags: { sacadia: { resist: {
        resisterUuid: this.actor.uuid,
        sourceUuid: srcUuid ?? null,
        condition: form.condition,
        mode: form.mode,
        keptTotals,
      } } },
    });
  }

  /* -------------------------------------------- */
  /*  NPC quick-build                             */
  /* -------------------------------------------- */

  /**
   * Paste-a-stat-block importer (NPC only): a GM pastes a monster's stats + ability list, and this
   * fills the NPC's defenses / HP / AP / Check DC / CR and creates a simple `ability` Item per listed
   * entry — instead of hand-building each on a blank sheet. Freeform-tolerant (see helpers/stat-block.mjs).
   * @this {SacadiaActorSheet}
   */
  static async #onPasteStatBlock(event, target) {
    event.preventDefault();
    const loc = (k) => game.i18n.localize(k);
    // The full format reference lives in its own template (also in docs/STATBLOCK-FORMAT.md); shown
    // collapsed under the paste box so it's always at hand without cluttering.
    const help = await foundry.applications.handlebars.renderTemplate(
      'systems/sacadia/templates/actor/parts/statblock-help.hbs', {});
    const text = await sacDialog.wait({
      window: { title: loc('SACADIA.StatBlock.Title') },
      content: `<div class="statblock-prompt">
        <p class="hint">${loc('SACADIA.StatBlock.Hint')}</p>
        <textarea name="block" rows="14" placeholder="${loc('SACADIA.StatBlock.Placeholder')}"></textarea>
        ${help}
      </div>`,
      buttons: [
        { action: 'import', label: loc('SACADIA.StatBlock.Import'), icon: 'fa-solid fa-file-import', default: true,
          callback: (e, b, dialog) => dialog.element.querySelector('[name="block"]')?.value ?? '' },
      ],
      render: (e, dialog) => {
        const root = dialog.element;
        const ta = root.querySelector('[name="block"]');
        // "Insert example" drops the reference block into the paste box to edit.
        root.querySelector('.sbh-use-example')?.addEventListener('click', (ev) => {
          ev.preventDefault();
          if (ta) { ta.value = root.querySelector('.sbh-example')?.textContent ?? ''; ta.focus(); }
        });
      },
      rejectClose: false,
    });
    if (!text || !text.trim()) return;

    const { name, update, armor, abilities } = parseStatBlock(text);
    if (name) update.name = name;
    // Nothing recognized (e.g. the wrong text was pasted) — guide, don't silently "import 0".
    if (!Object.keys(update).length && !abilities.length) {
      return ui.notifications.warn(game.i18n.localize('SACADIA.StatBlock.Nothing'));
    }
    // The token on the map takes the size's footprint, as it would on a creature placed from the book.
    const tiles = { minuscule: 0.5, tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gigantic: 5, colossal: 8 }[update['system.size']];
    if (tiles) Object.assign(update, { 'prototypeToken.width': tiles, 'prototypeToken.height': tiles });
    if (name) update['prototypeToken.name'] = name;
    if (Object.keys(update).length) await this.actor.update(update);
    const items = abilities.map((a) => ({
      name: a.name, type: 'ability',
      system: {
        description: `<p>${foundry.utils.escapeHTML(a.description)}</p>`, tag: a.tag, costs: { ap: a.ap, limbs: a.limbs }, range: a.range, activities: a.activities,
        ...(a.usage ? { usage: a.usage } : {}),
        ...(a.choice ? { choice: { prompt: loc('SACADIA.Ability.ChoicePrompt'), options: a.choice.map((c) => ({ value: c, label: loc(CONFIG.SACADIA.conditions[c].label) })) } } : {}),
      },
    }));
    // "PD 19 (3)": armor worn (a hide), so those points can be rended. The stat block's numbers already count it.
    if (armor) items.push({ name: loc('SACADIA.StatBlock.Hide'), type: 'armor', img: 'icons/commodities/leather/scales-brown.webp', system: { equipped: true, defenses: armor } });
    if (items.length) await this.actor.createEmbeddedDocuments('Item', items);

    // What came of it, ability by ability: what the system will run, and what's left for the GM.
    const esc = (x) => foundry.utils.escapeHTML(x);
    const list = (rows) => `<ul>${rows.map((a) => `<li><b>${esc(a.name)}</b>${a.summary ? `: ${esc(a.summary)}` : ''}</li>`).join('')}</ul>`;
    const [runs, byHand] = [abilities.filter((a) => a.automated), abilities.filter((a) => !a.automated)];
    await sacDialog.wait({
      window: { title: loc('SACADIA.StatBlock.ReportTitle') },
      content: `<div class="statblock-report"><p>${game.i18n.format('SACADIA.StatBlock.Done', { name: esc(this.actor.name), fields: Object.keys(update).filter((k) => k.startsWith('system.')).length })}</p>`
        + (runs.length ? `<h4>${loc('SACADIA.StatBlock.Runs')}</h4>${list(runs)}` : '')
        + (byHand.length ? `<h4>${loc('SACADIA.StatBlock.ByHand')}</h4>${list(byHand)}<p class="hint">${loc('SACADIA.StatBlock.ByHandHint')}</p>` : '') + '</div>',
      buttons: [{ action: 'ok', label: loc('SACADIA.StatBlock.Ok'), default: true }], rejectClose: false,
    });
  }

  /* -------------------------------------------- */
  /*  Item & effect actions                       */
  /* -------------------------------------------- */

  /** Create an embedded Item or Active Effect (type read from the target's dataset). */
  static async #onCreateDoc(event, target) {
    const { documentClass, type } = target.dataset;
    if (documentClass === 'ActiveEffect') {
      return this.actor.createEmbeddedDocuments('ActiveEffect', [{
        name: game.i18n.format('DOCUMENT.New', { type: game.i18n.localize('DOCUMENT.ActiveEffect') }),
        img: 'icons/svg/aura.svg',
        origin: this.actor.uuid,
        'duration.rounds': target.dataset.effectType === 'temporary' ? 1 : undefined,
        disabled: target.dataset.effectType === 'inactive',
      }]);
    }
    return this.actor.createEmbeddedDocuments('Item', [{
      name: game.i18n.format('DOCUMENT.New', { type: game.i18n.localize(`TYPES.Item.${type}`) }),
      type,
    }]);
  }

  /** Open an embedded Item or Active Effect sheet. */
  static async #onViewDoc(event, target) {
    const doc = SacadiaActorSheet.#getEmbedded(this.actor, target);
    doc?.sheet.render(true);
  }

  /** Delete an embedded Item or Active Effect. */
  static async #onDeleteDoc(event, target) {
    const doc = SacadiaActorSheet.#getEmbedded(this.actor, target);
    await doc?.delete();
  }

  /** Toggle an Active Effect's disabled state. */
  static async #onToggleEffect(event, target) {
    const doc = SacadiaActorSheet.#getEmbedded(this.actor, target);
    if (doc) await doc.update({ disabled: !doc.disabled });
  }

  /** Resolve the embedded Item/Effect referenced by the nearest `[data-item-id]`/`[data-effect-id]`. */
  /**
   * Make a culture or ancestry the character's, from the Identity lists: a compendium or world item's uuid; '' clears it;
   * `__new` makes a blank one on the character to fill in (a table's own).
   */
  async #chooseOrigin(kind, value) {
    if (value === '__held') return;
    if (value === '__new') {
      const name = game.i18n.localize(`SACADIA.Origin.NewName.${kind}`);
      const heritage = kind === 'ancestry' ? (this.actor.system.identity?.heritage ?? '') : undefined;
      const [made] = await this.actor.createEmbeddedDocuments('Item', [{ name, type: kind, ...(heritage ? { system: { heritage } } : {}) }]);
      made?.sheet.render(true);
      return;
    }
    await setOrigin(this.actor, value || null, { type: kind });
  }

  /** Open a document by its uuid (a culture's journal). */
  static async #onOpenUuid(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    if (doc?.sheet) doc.sheet.render(true);
  }

  static #getEmbedded(actor, target) {
    const effectRow = target.closest('[data-effect-id]');
    if (effectRow) {
      const parentId = effectRow.dataset.parentId;
      const parent = parentId && parentId !== actor.id ? actor.items.get(parentId) : actor;
      return parent?.effects.get(effectRow.dataset.effectId);
    }
    const itemRow = target.closest('[data-item-id]');
    return itemRow ? actor.items.get(itemRow.dataset.itemId) : null;
  }
}
