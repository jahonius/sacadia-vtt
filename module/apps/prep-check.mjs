/**
 * The Prep Check window: one read of a scene, listing what isn't ready to run (helpers/prep-check.mjs does the
 * reading). GM-only, and it changes nothing — it reports. Open it on a scene from a macro with
 * `game.sacadia.prepCheck()` (the viewed scene by default), rescan after fixing something, and copy the list to
 * paste into the GM Prep Tracker.
 */
import { scanPrep, prepReportText } from '../helpers/prep-check.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k) => game.i18n.localize(k);
const fmt = (k, d) => game.i18n.format(k, d);

export class PrepCheck extends HandlebarsApplicationMixin(ApplicationV2) {
  /** One window per scene. */
  static #open = new Map();

  /** Open the Prep Check for a scene (the viewed one by default). */
  static open(scene = canvas.scene) {
    if (!game.user.isGM) return ui.notifications.warn(loc('SACADIA.Prep.GMOnly'));
    if (!scene) return ui.notifications.warn(loc('SACADIA.Prep.NoScene'));
    const app = this.#open.get(scene.id) ?? new this({ scene });
    this.#open.set(scene.id, app);
    return app.render({ force: true });
  }

  constructor({ scene, ...options } = {}) {
    super({ id: `sacadia-prep-${scene.id}`, ...options });
    this.scene = scene;
    this._report = '';
  }

  static DEFAULT_OPTIONS = {
    classes: ['sacadia-dialog', 'sacadia-prep'],
    window: { icon: 'fa-solid fa-clipboard-check', resizable: true },
    position: { width: 540, height: 'auto' },
    actions: {
      rescan: PrepCheck.#onRescan,
      copyReport: PrepCheck.#onCopy,
    },
  };

  static PARTS = { prep: { template: 'systems/sacadia/templates/apps/prep-check.hbs' } };

  get title() { return fmt('SACADIA.Prep.Title', { name: this.scene.name }); }

  /** The live scene as the pure scanner's input: tokens with their actor's abilities, traps, and the players. */
  #gather() {
    const abilitiesOf = (actor) => actor.items.filter((i) => i.type === 'ability')
      .map((i) => ({ name: i.name, tag: i.system.tag, activities: i.system.activities ?? [] }));
    // The players' to work: owned by one, or by everyone (which hasPlayerOwner misses in a world with no players yet).
    const playerOwned = (actor) => actor.hasPlayerOwner || actor.ownership.default >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    const party = this.scene.flags?.sacadia?.travel?.tokenId; // the Travel Ledger's marker (apps/travel-ledger.mjs)
    const tokens = this.scene.tokens.map((td) => ({
      name: td.name, disposition: td.disposition, actorId: td.actor?.id ?? td.actorId, marker: !!party && td.id === party,
      actor: td.actor ? { type: td.actor.type, name: td.actor.name, playerOwned: playerOwned(td.actor), abilities: abilitiesOf(td.actor) } : null,
    }));
    const regions = this.scene.regions.map((r) => ({
      name: r.name,
      traps: r.behaviors.filter((b) => b.type === 'zone').map((b) => ({
        label: b.system.label || b.name, effect: b.system.effect ?? {}, hasCaster: !!b.system.casterUuid,
      })),
    }));
    const players = game.users.filter((u) => !u.isGM).map((u) => ({ name: u.name, hasCharacter: !!u.character }));
    return { tokens, regions, players };
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const result = scanPrep(this.#gather());
    this._report = prepReportText(this.scene, result);
    context.sceneName = this.scene.name;
    context.ok = result.ok;
    context.counts = result.counts;
    context.summary = result.counts.warn ? fmt('SACADIA.Prep.ToSetUp', { n: result.counts.warn })
      : result.findings.length ? loc('SACADIA.Prep.ReadyNotes') : loc('SACADIA.Prep.Ready');
    context.findings = result.findings.map((f) => ({ ...f, warn: f.severity === 'warn' }));
    return context;
  }

  static #onRescan() { this.render(); }

  static async #onCopy() {
    await (game.clipboard?.copyPlainText?.(this._report) ?? navigator.clipboard?.writeText?.(this._report));
    ui.notifications.info(loc('SACADIA.Prep.Copied'));
  }

  async _onClose(options) {
    await super._onClose(options);
    PrepCheck.#open.delete(this.scene.id);
  }
}
