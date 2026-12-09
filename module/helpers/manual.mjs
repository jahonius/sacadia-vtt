/**
 * Opening the in-system manuals: the User Manual (the `user-manual` compendium, built from src/manual/*.md) and the GM's
 * (`gm-manual`, from src/gm-manual). Reachable from Game Settings (a menu button each) and every actor sheet's header menu.
 */

/** Open the User Manual, or the GM Manual (`{ gm: true }`), optionally at a page, by name. */
export async function openManual(pageName = '', { gm = false } = {}) {
  const pack = game.packs.get(gm ? 'sacadia.gm-manual' : 'sacadia.user-manual');
  if (!pack) return ui.notifications.warn(game.i18n.localize('SACADIA.Manual.Missing'));
  const index = await pack.getIndex();
  const hit = index.find((e) => e.name === (gm ? 'Sacadia GM Manual' : 'Sacadia User Manual')) ?? index.contents?.[0] ?? [...index][0];
  const entry = hit ? await pack.getDocument(hit._id) : null;
  if (!entry) return ui.notifications.warn(game.i18n.localize('SACADIA.Manual.Missing'));
  const page = pageName ? entry.pages.find((p) => p.name === pageName) : null;
  return entry.sheet.render(true, page ? { pageId: page.id } : {});
}

/**
 * The Game Settings menu entry. Settings menus instantiate and render an application; this one opens the
 * manual instead of drawing a window of its own.
 */
export class ManualLauncher extends foundry.applications.api.ApplicationV2 {
  async render() {
    await openManual();
    return this;
  }
}

/** The same, for the GM Manual. */
export class GmManualLauncher extends foundry.applications.api.ApplicationV2 {
  async render() {
    await openManual('', { gm: true });
    return this;
  }
}
