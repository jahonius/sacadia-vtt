import { prepareActiveEffectCategories } from '../helpers/effects.mjs';
import { overStored } from '../helpers/form-merge.mjs';
import { deleteKey } from '../helpers/update-ops.mjs';

/** What a crewed step costs when the editor's Worked by a crew is first ticked: The Breach's engines' (1 AP, both arms). */
const CREW_DEFAULT = Object.freeze({ ap: 1, limbs: ['twoArm'] });

/** The requirement the Limits box offers by name; any other (build-authored) is kept as it is. */
const BELOW_HALF = 'self:hp-below-half';

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/**
 * The Tales of Sacadia item sheet (ApplicationV2 + Handlebars). Generic across item types for now
 * — dedicated per-type parts (ability/armor/gear/specialization) arrive in Phase 4.
 * @extends {ItemSheetV2}
 */
export class SacadiaItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ['sacadia', 'item'],
    position: { width: 560, height: 520 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      changeTab: SacadiaItemSheet.#onChangeTab,
      createDoc: SacadiaItemSheet.#onCreateDoc,
      viewDoc: SacadiaItemSheet.#onViewDoc,
      deleteDoc: SacadiaItemSheet.#onDeleteDoc,
      toggleEffect: SacadiaItemSheet.#onToggleEffect,
      addActivity: SacadiaItemSheet.#onAddActivity,
      deleteActivity: SacadiaItemSheet.#onDeleteActivity,
      addDamagePart: SacadiaItemSheet.#onAddDamagePart,
      deleteDamagePart: SacadiaItemSheet.#onDeleteDamagePart,
      addInflict: SacadiaItemSheet.#onAddInflict,
      deleteInflict: SacadiaItemSheet.#onDeleteInflict,
      addModifier: SacadiaItemSheet.#onAddModifier,
      deleteModifier: SacadiaItemSheet.#onDeleteModifier,
      addPredicate: SacadiaItemSheet.#onAddPredicate,
      deletePredicate: SacadiaItemSheet.#onDeletePredicate,
      addOriginRow: SacadiaItemSheet.#onAddOriginRow,
      deleteOriginRow: SacadiaItemSheet.#onDeleteOriginRow,
      openGrant: SacadiaItemSheet.#onOpenGrant,
    },
  };

  /** @override */
  static PARTS = {
    header: { template: 'systems/sacadia/templates/item/parts/item-header.hbs' },
    tabs: { template: 'systems/sacadia/templates/item/parts/item-tabs.hbs' },
    description: { template: 'systems/sacadia/templates/item/parts/item-description.hbs' },
    attributes: { template: 'systems/sacadia/templates/item/parts/item-attributes.hbs' },
    effects: { template: 'systems/sacadia/templates/item/parts/item-effects.hbs', scrollable: [''] },
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: 'description', group: 'primary', icon: 'fa-solid fa-book-open', label: 'SACADIA.Tab.Description' },
        { id: 'attributes', group: 'primary', icon: 'fa-solid fa-list', label: 'SACADIA.Tab.Attributes' },
        { id: 'effects', group: 'primary', icon: 'fa-solid fa-bolt', label: 'SACADIA.Tab.Effects' },
      ],
      initial: 'description',
    },
  };

  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;

    Object.assign(context, {
      item,
      system: item.system,
      flags: item.flags,
      config: CONFIG.SACADIA,
      editable: this.isEditable,
      itemTypeLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
      isAbility: item.type === 'ability',
      isArmor: item.type === 'armor',
      isGear: item.type === 'gear',
      isCulture: item.type === 'culture',
      isAncestry: item.type === 'ancestry',
      tabs: this.#getTabs(),
    });

    // A personal good (src/goods.mjs): its coins, and a rune's choices (one select per pick, `flags.sacadia.runeChoice`).
    if (context.isGear) {
      context.coins = { gc: 'gc', sc: 'sc' };
      const rune = item.flags?.sacadia?.goods?.rune;
      if (rune) {
        const choice = item.flags.sacadia.runeChoice ?? {};
        const pick = (side) => {
          const spec = rune[side];
          if (!spec) return null;
          const chosen = Array.isArray(choice[side]) ? choice[side] : Object.values(choice[side] ?? {});
          const options = Object.fromEntries(spec.from.map((k) => [k, k.toUpperCase()]));
          return { side, by: spec.by, sign: side === 'minus' ? '−' : '+', distinct: !!spec.distinct,
            picks: Array.from({ length: spec.n }, (_, i) => ({ name: `flags.sacadia.runeChoice.${side}.${i}`, value: chosen[i] ?? '', options })) };
        };
        const fixed = Object.entries(rune.fixed ?? {}).map(([k, v]) => `${k.toUpperCase()} ${v > 0 ? '+' : '−'}${Math.abs(v)}`).join(' · ');
        context.rune = { fixed, sides: [pick('minus'), pick('plus')].filter(Boolean) };
      }
    }

    // A culture or ancestry: its grants (named), the options they can be tied to, its laws and subcultures.
    if (context.isCulture || context.isAncestry) {
      const sys = item.system;
      const optionChoices = Object.fromEntries((sys.options ?? []).map((o) => [o.key, o.label || o.key]));
      if (context.isAncestry) Object.assign(optionChoices, { light: game.i18n.localize('SACADIA.Origin.LightlyWarped'), heavy: game.i18n.localize('SACADIA.Origin.HeavilyWarped'),
        intuit: game.i18n.localize('SACADIA.Origin.Intuit'), speak: game.i18n.localize('SACADIA.Origin.Speak') });
      context.origin = {
        grants: await Promise.all((sys.grants ?? []).map(async (g, idx) => ({ ...g, idx, name: (await fromUuid(g.uuid).catch(() => null))?.name ?? g.uuid }))),
        optionChoices,
        options: (sys.options ?? []).map((o, idx) => ({ ...o, idx })),
        laws: (sys.laws ?? []).map((l, idx) => ({ ...l, idx })),
        subcultures: (sys.subcultures ?? []).join(', '),
      };
    }

    // Precompute per-activity UI flags + indices (templates can't use an `eq` helper).
    if (context.isAbility) {
      const loc = (k) => game.i18n.localize(k);
      const stored = item._source.system;
      // On a creature, the editor leaves out what only a character's ability has (CSP, pools, Madness, catalog info).
      context.onNpc = item.actor?.type === 'npc';
      context.activities = item.system.activities.map((act, idx) => ({
        ...act,
        idx,
        isAttack: act.type === 'attack',
        isSave: act.type === 'save',
        showDamage: ['attack', 'save', 'damage'].includes(act.type),
        showInflict: ['attack', 'save'].includes(act.type),
        onSuccessChoices: { none: loc('SACADIA.Activity.SuccessNone'), half: loc('SACADIA.Activity.SuccessHalf') },
        // A part is either dice the system can step up (count, die, Trait) or a formula typed whole ("2d10+5").
        damage: act.damage.map((part, pIdx) => ({ ...part, pIdx, structured: part.denomination != null && !part.formula })),
        inflict: act.inflict.map((inf, iIdx) => ({ ...inf, iIdx, groups: SacadiaItemSheet.#conditionGroups(inf.condition),
          leveled: !(inf.condition in CONFIG.SACADIA.simpleConditions) })),
      }));
      context.damageTypes = Object.values(CONFIG.SACADIA.damageTypes).map((t) => loc(t.label));
      // "Chosen when used": which conditions it offers.
      context.hasChoice = item.system.activities.some((x) => x.inflict.some((i) => i.condition === '@choice'));
      const offered = new Set((stored.choice?.options ?? []).map((o) => o.value));
      context.choiceConditions = Object.entries(CONFIG.SACADIA.conditions).map(([value, c]) => ({ value, label: loc(c.label), selected: offered.has(value) }));
      // Limits: how often, and only when.
      const requires = (stored.usage?.requires ?? []).map((r) => r.atom).filter(Boolean);
      context.usage = {
        per: { '': loc('SACADIA.Usage.Any'), turn: loc('SACADIA.Usage.PerTurn'), combat: loc('SACADIA.Usage.PerCombat'), rest: loc('SACADIA.Usage.PerRest') },
        when: requires.length === 0 ? '' : (requires.length === 1 && requires[0] === BELOW_HALF ? BELOW_HALF : 'custom'),
        whenChoices: { '': loc('SACADIA.Usage.Always'), [BELOW_HALF]: loc('SACADIA.Usage.BelowHalf'),
          ...(requires.length && !(requires.length === 1 && requires[0] === BELOW_HALF) ? { custom: stored.usage.requiresLabel || requires.join(', ') } : {}) },
      };
      // Conditional modifiers editor: index each modifier + its predicate atoms for the template.
      // Target/mode picker options as {value: label} objects — selectOptions keys an ARRAY by index
      // (submitting "0"/"1" instead of the value), so an object is required for the value to persist. A target the list
      // doesn't name is added to it: a select with no match would submit its first option instead.
      const targets = Object.fromEntries(Object.entries(CONFIG.SACADIA.modifierTargets).map(([k, v]) => [k, loc(v)]));
      context.modifiers = item.system.modifiers.map((m, idx) => ({
        ...m, idx, predicate: m.predicate.map((p, aIdx) => ({ atom: p.atom, aIdx })), targets: m.target in targets ? targets : { ...targets, [m.target]: m.target },
      }));
      context.modifierModes = { add: 'add', step: 'step' };

      // Weapon binding (only meaningful for an attack ability embedded on an actor). Offer the owner's
      // weapons — gear with a set `weaponType` — as `flags.sacadia.weapon`. Blank = unarmed / no weapon;
      // the cast-time resolver falls back to the first owned weapon when unset (see actor-sheet #useAbility).
      context.hasAttack = item.system.activities.some((a) => a.type === 'attack');
      if (context.hasAttack && item.actor) {
        context.weaponChoices = { '': game.i18n.localize('SACADIA.Weapon.Auto') };
        for (const w of item.actor.items) {
          if (['gear', 'armor'].includes(w.type) && w.system.weaponType) context.weaponChoices[w.id] = w.name;
        }
        // Nothing to choose between on a creature that carries no weapons.
        if (context.onNpc && Object.keys(context.weaponChoices).length === 1) context.weaponChoices = null;
        context.boundWeapon = item.flags?.sacadia?.weapon ?? '';
      }

      // A siege engine's step, paid by whoever works it (`flags.sacadia.crew`: {ap, limbs}; rules/ability-use.mjs
      // #askCrew). Offered on any ability but a hero's own.
      if (item.actor?.type !== 'character') {
        const crew = item.flags?.sacadia?.crew;
        context.crew = { on: !!crew, ap: crew?.ap ?? CREW_DEFAULT.ap, limbs: crew?.limbs ?? CREW_DEFAULT.limbs };
      }
    }

    context.enrichedDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      item.system.description ?? '',
      { secrets: item.isOwner, rollData: item.getRollData?.() ?? {}, relativeTo: item }
    );

    context.effects = prepareActiveEffectCategories(context.isAbility ? item.effects.filter((e) => e.transfer) : item.effects);
    context.targetEffects = context.isAbility ? item.effects.filter((e) => !e.transfer) : [];
    return context;
  }

  /** The conditions an ability can give, grouped for a select, with `current` always among them. */
  static #conditionGroups(current) {
    const loc = (k) => game.i18n.localize(k);
    const options = (o) => Object.entries(o).map(([value, c]) => ({ value, label: loc(c.label), selected: value === current }));
    const states = Object.fromEntries(Object.entries(CONFIG.SACADIA.simpleConditions).filter(([k, c]) => c.tone === 'debuff' || k === current));
    return [
      { label: loc('SACADIA.Ability.Leveled'), options: options(CONFIG.SACADIA.conditions) },
      { label: loc('SACADIA.Ability.States'), options: options(states) },
      { label: loc('SACADIA.Ability.Choice'), options: [{ value: '@choice', label: loc('SACADIA.Ability.ChosenWhenUsed'), selected: current === '@choice' }] },
    ];
  }

  /**
   * @override — lay the form over what's stored, so saving never resets what the editor doesn't show (see
   * helpers/form-merge.mjs), and turn the two friendly fields (Only when, the conditions to choose from) into data.
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    if (this.item.type !== 'ability') return data;
    const { usageWhen, choiceConditions, crewOn, crewAp, crewLimbs } = data;
    delete data.usageWhen;
    delete data.choiceConditions;
    delete data.crewOn;
    delete data.crewAp;
    delete data.crewLimbs;
    const stored = this.item.system.toObject();
    for (const key of ['activities', 'modifiers']) if (data.system?.[key]) data.system[key] = overStored(stored[key], data.system[key]);
    if (usageWhen !== undefined && usageWhen !== 'custom') {
      data.system.usage = { ...data.system.usage, requires: usageWhen ? [{ atom: usageWhen }] : [],
        requiresLabel: usageWhen === (stored.usage.requires[0]?.atom ?? '') ? stored.usage.requiresLabel : (usageWhen ? game.i18n.localize('SACADIA.Usage.BelowHalf') : '') };
    }
    if (choiceConditions !== undefined) {
      const was = new Map(stored.choice.options.map((o) => [o.value, o]));
      const picked = new Set([choiceConditions].flat().filter(Boolean));
      const options = [...stored.choice.options.filter((o) => picked.has(o.value)),
        ...[...picked].filter((v) => !was.has(v)).map((v) => ({ value: v, label: game.i18n.localize(CONFIG.SACADIA.conditions[v].label) }))];
      data.system.choice = { prompt: stored.choice.prompt || game.i18n.localize('SACADIA.Ability.ChoicePrompt'), options };
    }
    // Worked by a crew: the cost is drawn only once it's ticked, so ticking it starts from The Breach's (1 AP, both arms).
    if (crewOn !== undefined) {
      const was = this.item.flags?.sacadia?.crew;
      if (!crewOn) {
        if (was) foundry.utils.setProperty(data, 'flags.sacadia.crew', deleteKey());
      } else {
        const drawn = crewAp !== undefined;
        const ap = Math.max(0, Math.round(Number(drawn ? crewAp : (was?.ap ?? CREW_DEFAULT.ap)) || 0));
        const limbs = (drawn ? [crewLimbs ?? []].flat() : (was?.limbs ?? CREW_DEFAULT.limbs)).filter((l) => l in CONFIG.SACADIA.limbs);
        foundry.utils.setProperty(data, 'flags.sacadia.crew', { ap, limbs });
      }
    }
    return data;
  }

  /** Build tab metadata from static TABS, marking the active tab. */
  #getTabs() {
    const group = 'primary';
    const config = this.constructor.TABS[group];
    this.tabGroups ??= {};
    this.tabGroups[group] ||= config.initial;
    const tabs = {};
    for (const tab of config.tabs) {
      tabs[tab.id] = { ...tab, active: tab.id === this.tabGroups[group], cssClass: tab.id === this.tabGroups[group] ? 'active' : '' };
    }
    return tabs;
  }

  /* -------------------------------------------- */

  /** Switch the active tab. */
  static #onChangeTab(event, target) {
    this.changeTab(target.dataset.tab, target.dataset.group);
  }

  /* -------------------------------------------- */
  /*  Culture & ancestry editor                   */
  /* -------------------------------------------- */

  #dropBound = false;

  /** @override — a culture or ancestry takes dropped abilities as grants (and a culture a dropped journal as its tapestry). */
  _onRender(context, options) {
    super._onRender?.(context, options);
    if (!['culture', 'ancestry'].includes(this.item.type) || !this.isEditable) return;
    // The window's root element outlives a re-render: listen on it once.
    if (!this.#dropBound) {
      this.#dropBound = true;
      this.element.addEventListener('dragover', (ev) => ev.preventDefault());
      this.element.addEventListener('drop', (ev) => this.#onOriginDrop(ev));
    }
    const subs = this.element.querySelector('input.origin-subcultures');
    subs?.addEventListener('change', (ev) => {
      ev.stopPropagation();
      const list = ev.currentTarget.value.split(',').map((x) => x.trim()).filter(Boolean);
      this.item.update({ 'system.subcultures': list });
    });
  }

  async #onOriginDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (!data?.uuid) return;
    event.preventDefault();
    event.stopPropagation();
    const doc = await fromUuid(data.uuid);
    if (data.type === 'JournalEntry' || data.type === 'JournalEntryPage') {
      if (this.item.type === 'culture') await this.item.update({ 'system.journal': doc?.uuid ?? data.uuid });
      return;
    }
    if (data.type !== 'Item' || doc?.type !== 'ability') return ui.notifications.warn(game.i18n.localize('SACADIA.Origin.GrantsEmpty'));
    // An ability on a character isn't a lasting source: grant the one it came from, if it came from somewhere.
    const uuid = doc.parent ? (doc._stats?.compendiumSource || doc.uuid) : doc.uuid;
    const grants = this.item.system.toObject().grants ?? [];
    if (grants.some((g) => g.uuid === uuid)) return;
    grants.push({ uuid, option: '' });
    await this.item.update({ 'system.grants': grants });
  }

  /** Add a law (culture) or an option. */
  static async #onAddOriginRow(event, target) {
    const field = target.dataset.field;
    const rows = this.item.system.toObject()[field] ?? [];
    rows.push(field === 'laws' ? { name: '', text: '', optional: false } : { key: `option${rows.length + 1}`, label: '' });
    return this.item.update({ [`system.${field}`]: rows });
  }

  /** Remove a law, an option or a grant. */
  static async #onDeleteOriginRow(event, target) {
    const field = target.dataset.field;
    const rows = this.item.system.toObject()[field] ?? [];
    rows.splice(Number(target.dataset.index), 1);
    return this.item.update({ [`system.${field}`]: rows });
  }

  static async #onOpenGrant(event, target) {
    (await fromUuid(target.dataset.uuid))?.sheet?.render(true);
  }

  /* -------------------------------------------- */
  /*  Ability activities editor                   */
  /* -------------------------------------------- */

  /** Add an attack, a check or plain damage (the button says which), ready to fill in. */
  static async #onAddActivity(event, target) {
    const activities = this.item.system.toObject().activities ?? [];
    const type = target.dataset.type || 'attack';
    const damage = this.item.actor?.type === 'npc' ? [{ count: '', denomination: null, formula: '' }] : [];
    activities.push({
      attack: { type, attack: { category: 'melee', defense: 'pd' }, damage },
      save: { type, save: { trait: 'power' }, inflict: [{ condition: '', amount: '1' }] },
      damage: { type, damage },
    }[type] ?? { type });
    return this.item.update({ 'system.activities': activities });
  }

  static async #onDeleteActivity(event, target) {
    const activities = this.item.system.toObject().activities;
    activities.splice(Number(target.dataset.activity), 1);
    return this.item.update({ 'system.activities': activities });
  }

  static async #onAddDamagePart(event, target) {
    const activities = this.item.system.toObject().activities;
    const act = activities[Number(target.dataset.activity)];
    (act.damage ??= []).push(this.item.actor?.type === 'npc' ? { count: '', denomination: null, formula: '' } : { count: '1', denomination: 6 });
    return this.item.update({ 'system.activities': activities });
  }

  static async #onDeleteDamagePart(event, target) {
    const activities = this.item.system.toObject().activities;
    activities[Number(target.dataset.activity)].damage.splice(Number(target.dataset.part), 1);
    return this.item.update({ 'system.activities': activities });
  }

  static async #onAddInflict(event, target) {
    const activities = this.item.system.toObject().activities;
    const act = activities[Number(target.dataset.activity)];
    (act.inflict ??= []).push({ condition: '', amount: '1' });
    return this.item.update({ 'system.activities': activities });
  }

  static async #onDeleteInflict(event, target) {
    const activities = this.item.system.toObject().activities;
    activities[Number(target.dataset.activity)].inflict.splice(Number(target.dataset.inflict), 1);
    return this.item.update({ 'system.activities': activities });
  }

  /* -------------------------------------------- */
  /*  Conditional-modifier editor                 */
  /*  (see docs/conditional-modifiers.md)         */
  /* -------------------------------------------- */

  static async #onAddModifier() {
    const modifiers = this.item.system.toObject().modifiers ?? [];
    modifiers.push({ label: '', target: 'damage', scope: 'all', mode: 'add', value: '1', predicate: [] });
    return this.item.update({ 'system.modifiers': modifiers });
  }

  static async #onDeleteModifier(event, target) {
    const modifiers = this.item.system.toObject().modifiers;
    modifiers.splice(Number(target.dataset.modifier), 1);
    return this.item.update({ 'system.modifiers': modifiers });
  }

  static async #onAddPredicate(event, target) {
    const modifiers = this.item.system.toObject().modifiers;
    (modifiers[Number(target.dataset.modifier)].predicate ??= []).push({ atom: '' });
    return this.item.update({ 'system.modifiers': modifiers });
  }

  static async #onDeletePredicate(event, target) {
    const modifiers = this.item.system.toObject().modifiers;
    modifiers[Number(target.dataset.modifier)].predicate.splice(Number(target.dataset.predicate), 1);
    return this.item.update({ 'system.modifiers': modifiers });
  }

  /* -------------------------------------------- */

  /** Create an Active Effect on this item. */
  static async #onCreateDoc(event, target) {
    // On an ability: an effect its targets are given (a round, to start with), not one its owner carries.
    if (target.dataset.for === 'targets') {
      const [effect] = await this.item.createEmbeddedDocuments('ActiveEffect', [{ name: this.item.name, img: this.item.img, origin: this.item.uuid,
        transfer: false, duration: { value: 1, units: 'rounds' } }]);
      return effect?.sheet.render({ force: true });
    }
    return this.item.createEmbeddedDocuments('ActiveEffect', [{
      name: game.i18n.format('DOCUMENT.New', { type: game.i18n.localize('DOCUMENT.ActiveEffect') }),
      img: 'icons/svg/aura.svg',
      origin: this.item.uuid,
      // Transfer to the owning actor so a passive ability's effect applies while owned (Phase 5c).
      transfer: true,
      'duration.rounds': target.dataset.effectType === 'temporary' ? 1 : undefined,
      disabled: target.dataset.effectType === 'inactive',
    }]);
  }

  static async #onViewDoc(event, target) {
    this.item.effects.get(target.closest('[data-effect-id]')?.dataset.effectId)?.sheet.render(true);
  }

  static async #onDeleteDoc(event, target) {
    await this.item.effects.get(target.closest('[data-effect-id]')?.dataset.effectId)?.delete();
  }

  static async #onToggleEffect(event, target) {
    const effect = this.item.effects.get(target.closest('[data-effect-id]')?.dataset.effectId);
    if (effect) await effect.update({ disabled: !effect.disabled });
  }
}
