/**
 * The editor for a "Sacadia Trap or Zone" Region behavior (helpers/zones.mjs): a pit, a fire, a fog bank, high ground. The
 * behavior keeps its effect as one object (a zone made by an ability fills in parts this form doesn't show), so the form
 * is laid over it and saving keeps the rest.
 */
import { zoneEffect, zoneForm } from '../helpers/zone-form.mjs';
import { replaceWith } from '../helpers/update-ops.mjs';

const { RegionBehaviorConfig } = foundry.applications.sheets;

export class ZoneConfig extends RegionBehaviorConfig {
  static DEFAULT_OPTIONS = { classes: ['sacadia-zone-config'], position: { width: 560 } };

  static PARTS = {
    form: { template: 'systems/sacadia/templates/region/zone-config.hbs', scrollable: [''] },
    footer: { template: 'templates/generic/form-footer.hbs' },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const loc = (k) => game.i18n.localize(k);
    const { system } = this.document._source;
    const hasCaster = !!system.casterUuid;
    const z = zoneForm(system.effect, { hasCaster });
    const labels = (o) => Object.fromEntries(Object.entries(o).map(([k, c]) => [k, loc(c.label ?? c)]));
    const sides = { all: loc('SACADIA.Trap.All'), friendly: loc('SACADIA.Trap.Friendly'), hostile: loc('SACADIA.Trap.Hostile') };
    if (hasCaster || ['enemies', 'allies'].includes(z.affects)) Object.assign(sides, { enemies: loc('SACADIA.Trap.Enemies'), allies: loc('SACADIA.Trap.Allies') });
    return Object.assign(context, {
      name: this.document._source.name, disabled: this.document._source.disabled, label: system.label, z, sides,
      avoid: { always: loc('SACADIA.Trap.AvoidNot'), negates: loc('SACADIA.Trap.AvoidAll'), half: loc('SACADIA.Trap.AvoidHalf') },
      traits: labels(CONFIG.SACADIA.stats), damageTypes: labels(CONFIG.SACADIA.damageTypes),
      conditionGroups: [[loc('SACADIA.Ability.Leveled'), labels(CONFIG.SACADIA.conditions)], [loc('SACADIA.Ability.States'), labels(CONFIG.SACADIA.simpleConditions)]]
        .map(([label, o]) => ({ label, options: Object.entries(o).map(([value, text]) => ({ value, text, selected: value === z.condition })) })),
      statuses: labels(CONFIG.SACADIA.simpleConditions),
    });
  }

  /** @override */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const { z } = data;
    delete data.z;
    if (z) {
      // An object field merges on update, so a part taken out has to go by replacing the whole.
      data.system = { ...data.system, label: data.name, effect: replaceWith(zoneEffect(this.document._source.system.effect ?? {}, z)) };
    }
    return data;
  }
}
