/**
 * Ask for a check (Gamemaster): a Trait Check called for at the table, outside any ability. It posts the check card a
 * trap posts, naming who it is for: only they roll it, each once (helpers/save-targets.mjs), and the dice say who passed.
 * The DC stays with the GM unless they choose to show it.
 */
import { actorCheckDc } from './damage.mjs';
import { checkRequest, checkRoster } from '../helpers/ask-check.mjs';
import { sacDialog } from '../helpers/dialogs.mjs';
import { zoneSaveCard } from './saves.mjs';

/** What the dialog opens with next time (this session). */
const last = { trait: 'finesse', dc: 12 };

/** The name of the tool among the tokens' scene controls. */
export const ASK_TOOL = 'sacadiaAskCheck';

/** The Gamemaster's button, with the tokens' tools. */
export const askCheckTool = (order) => ({ name: ASK_TOOL, order, title: 'SACADIA.AskCheck.Tool', icon: 'fa-solid fa-dice-d20', button: true,
  visible: game.user.isGM, onChange: () => { askForCheck(); } });

const lists = () => ({ traits: Object.keys(CONFIG.SACADIA.stats), conditions: Object.keys(CONFIG.SACADIA.conditions),
  simple: Object.keys(CONFIG.SACADIA.simpleConditions), damageTypes: Object.keys(CONFIG.SACADIA.damageTypes) });

/**
 * Ask creatures on the viewed scene for a Trait Check.
 * @param {object} [preset]  what to ask, for a macro: `{ what, trait, dc, who, against, condition, level, damage,
 *   damageType, half, showDc }` (`who` and `against` are token UUIDs). Anything left out is asked for.
 * @param {object} [options]
 * @param {boolean} [options.prompt=true]  false posts `preset` as it stands, without the dialog
 * @returns {Promise<ChatMessage|null>}  the card, or null when nothing was asked
 */
export async function askForCheck(preset = {}, { prompt = true } = {}) {
  const loc = (k) => game.i18n.localize(k);
  if (!game.user.isGM) { ui.notifications.warn(loc('SACADIA.AskCheck.GmOnly')); return null; }
  const tokens = (canvas?.ready ? canvas.tokens.placeables : []).filter((t) => t.actor);
  const byKey = new Map(tokens.map((t) => [t.document.uuid, t]));
  const keys = (list) => list.filter((t) => t.actor).map((t) => t.document.uuid);
  const controlled = canvas?.ready ? canvas.tokens.controlled : [];
  const roster = checkRoster({
    heroes: keys(tokens.filter((t) => t.actor.type === 'character')),
    targets: keys([...game.user.targets]),
    controlled: keys(controlled),
    npcs: keys(controlled.filter((t) => t.actor?.type === 'npc' && !t.actor.hasPlayerOwner)),
  });
  // A macro's own word on who rolls, and against whom, stands in for the roster's.
  const offered = [...new Set([...roster.list, ...(Array.isArray(preset.who) ? preset.who : [])])].filter((k) => byKey.has(k));
  // (Posted without the dialog, nothing is read off the selection: the check is against no one unless the macro says.)
  const against = 'against' in preset || !prompt ? (byKey.has(preset.against) ? preset.against : '') : roster.against;
  const start = { ...last, ...(against ? { dc: actorCheckDc(byKey.get(against).actor) ?? last.dc } : {}), ...preset,
    who: Array.isArray(preset.who) ? preset.who : roster.checked, against };
  if (!offered.length) { ui.notifications.warn(loc('SACADIA.AskCheck.NoOne')); return null; }

  let asked = start;
  if (prompt) {
    asked = await askDialog(start, { offered, against, byKey });
    if (!asked) return null;
  }
  const req = checkRequest(asked, lists());
  req.who = req.who.filter((k) => byKey.has(k));
  if (!req.trait || !req.who.length) { ui.notifications.warn(loc('SACADIA.AskCheck.Nothing')); return null; }
  if (req.damage && !Roll.validate(req.damage)) {
    ui.notifications.warn(game.i18n.format('SACADIA.AskCheck.BadDamage', { formula: req.damage }));
    return prompt ? askForCheck({ ...asked, damage: '' }, { prompt }) : null;
  }
  last.trait = req.trait;
  if (!req.against) last.dc = req.dc;

  const esc = foundry.utils.escapeHTML;
  const caster = req.against ? byKey.get(req.against)?.actor ?? null : null;
  const names = req.who.map((k) => byKey.get(k).document.name).join(', ');
  const traitLabel = loc(CONFIG.SACADIA.stats[req.trait]);
  const fail = [];
  if (req.condition) {
    const label = loc(CONFIG.SACADIA.conditions[req.condition]?.label ?? CONFIG.SACADIA.simpleConditions[req.condition]?.label);
    fail.push(req.condition in CONFIG.SACADIA.simpleConditions ? label : `${label} ${req.level}`);
  }
  if (req.damage) {
    const type = req.damageType ? loc(CONFIG.SACADIA.damageTypes[req.damageType].label) : '';
    fail.push(game.i18n.format(req.half ? 'SACADIA.AskCheck.DamageHalf' : 'SACADIA.AskCheck.Damage', { formula: req.damage, type }).replace(/\s+/g, ' '));
  }
  const text = (req.what ? `<b>${esc(req.what)}.</b> ` : '')
    + esc(game.i18n.format(caster ? 'SACADIA.AskCheck.CardAgainst' : 'SACADIA.AskCheck.Card', { trait: traitLabel, names, against: byKey.get(req.against)?.document.name ?? '' }))
    + (fail.length ? ` ${esc(game.i18n.format('SACADIA.AskCheck.OnFail', { effects: fail.join(', ') }))}` : '');
  return zoneSaveCard({ caster, target: req.who.map((k) => byKey.get(k).document), trait: req.trait, damage: req.damage, damageType: req.damageType,
    onSuccess: req.half ? 'half' : 'none', inflict: req.condition ? [{ condition: req.condition, level: req.level }] : [], dc: req.dc,
    label: game.user.name, text, showDc: req.showDc });
}

/** The dialog: what for, the Trait and DC, who rolls, and what a failure brings. Null when the GM backs out. */
async function askDialog(start, { offered, against, byKey }) {
  const loc = (k) => game.i18n.localize(k);
  const esc = foundry.utils.escapeHTML;
  const opt = (value, label, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  const traits = Object.entries(CONFIG.SACADIA.stats).map(([k, v]) => opt(k, loc(v), k === start.trait)).join('');
  const conds = [opt('', loc('SACADIA.AskCheck.Nothing0'), !start.condition),
    ...Object.entries({ ...CONFIG.SACADIA.conditions, ...CONFIG.SACADIA.simpleConditions })
      .map(([k, v]) => [k, loc(v.label)]).sort((a, b) => a[1].localeCompare(b[1])).map(([k, l]) => opt(k, l, k === start.condition))].join('');
  const types = [opt('', loc('SACADIA.AskCheck.NoType'), !start.damageType),
    ...Object.entries(CONFIG.SACADIA.damageTypes).map(([k, v]) => opt(k, loc(v.label), k === start.damageType))].join('');
  const who = offered.map((k) => `<label class="ask-one"><input type="checkbox" name="who" value="${esc(k)}"${start.who.includes(k) ? ' checked' : ''}/>`
    + `<span>${esc(byKey.get(k).document.name)}</span></label>`).join('');
  const againstName = against ? byKey.get(against).document.name : '';
  const againstDc = against ? actorCheckDc(byKey.get(against).actor) : null;
  const read = (root) => {
    const val = (name) => root.querySelector(`[name="${name}"]`)?.value ?? '';
    const on = (name) => !!root.querySelector(`[name="${name}"]`)?.checked;
    return { what: val('what'), trait: val('trait'), dc: val('dc'), who: [...root.querySelectorAll('[name="who"]:checked')].map((el) => el.value),
      against: against && on('against') ? against : '', condition: val('condition'), level: val('level'), damage: val('damage'),
      damageType: val('damageType'), half: on('half'), showDc: on('showDc') };
  };
  const picked = await sacDialog.wait({
    window: { title: loc('SACADIA.AskCheck.Title') },
    position: { width: 420 },
    content: `<div class="sac-prompt roll-prompt other-prompt ask-prompt">
      <div class="sp-row"><span class="sac-label">${loc('SACADIA.AskCheck.What')}</span><input type="text" name="what" value="${esc(start.what ?? '')}" placeholder="${esc(loc('SACADIA.AskCheck.WhatPlaceholder'))}" autofocus/></div>
      <div class="sp-row"><span class="sac-label">${loc('SACADIA.AskCheck.Trait')}</span><select name="trait">${traits}</select></div>
      <div class="sp-row"><span class="sac-label">${loc('SACADIA.Defense.CheckDC')}</span><input type="number" name="dc" value="${Number(start.dc) || 10}" min="1" max="99" step="1"/></div>
      ${against ? `<label class="ask-one ask-against"><input type="checkbox" name="against" checked/><span>${esc(game.i18n.format('SACADIA.AskCheck.Against', { name: againstName, dc: againstDc ?? '?' }))}</span></label>` : ''}
      <div class="sp-block"><span class="sac-label">${loc('SACADIA.AskCheck.Who')}</span><div class="ask-who">${who}</div></div>
      <div class="sp-block"><span class="sac-label">${loc('SACADIA.AskCheck.Fail')}</span>
        <div class="sp-row"><select name="condition">${conds}</select><input type="number" name="level" value="${Number(start.level) || 1}" min="1" max="10" step="1" aria-label="${esc(loc('SACADIA.AskCheck.Levels'))}" data-tooltip="${esc(loc('SACADIA.AskCheck.Levels'))}"/></div>
        <div class="sp-row"><input type="text" name="damage" value="${esc(start.damage ?? '')}" placeholder="${esc(loc('SACADIA.AskCheck.DamagePlaceholder'))}"/><select name="damageType">${types}</select></div>
        <label class="ask-one"><input type="checkbox" name="half"${start.half ? ' checked' : ''}/><span>${loc('SACADIA.AskCheck.Half')}</span></label>
      </div>
      <label class="ask-one"><input type="checkbox" name="showDc"${start.showDc ? ' checked' : ''}/><span>${loc('SACADIA.AskCheck.ShowDc')}</span></label>
      <p class="sp-hint">${loc('SACADIA.AskCheck.Hint')}</p>
    </div>`,
    buttons: [{ action: 'ask', label: loc('SACADIA.AskCheck.Post'), icon: 'fa-solid fa-dice-d20', default: true,
      callback: (event, button, dialog) => read(dialog.element) }],
    rejectClose: false,
  });
  if (picked == null || picked === false) return null;
  // A stubbed answer (tests) may be a bare value: what the dialog opened with.
  return typeof picked === 'object' ? picked : start;
}
