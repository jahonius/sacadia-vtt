/**
 * Hotbar macros for abilities.
 *
 * A player's drag to their hotbar makes a Macro document, and the Gamemaster's Macros tab lists every macro in the
 * world: after one session it was mostly the players' attacks. The GM's client files each one, once, in a folder named
 * for its player under "Players' Hotbar" (the hotbar slot doesn't care where a macro is filed). A macro the GM then
 * moves somewhere else stays where it was put.
 */

const loc = (k) => game.i18n.localize(k);
/** One filing at a time, so two macros made together don't each make the folder. */
let filing = Promise.resolve();

async function playerFolder(user) {
  const find = (key) => game.folders.find((f) => f.type === 'Macro' && f.flags?.sacadia?.playerMacros === key);
  const root = find('root') ?? await Folder.create({ name: loc('SACADIA.Macros.PlayersFolder'), type: 'Macro', sorting: 'a',
    flags: { sacadia: { playerMacros: 'root' } } });
  return find(user.id) ?? Folder.create({ name: user.name, type: 'Macro', folder: root.id, sorting: 'a', flags: { sacadia: { playerMacros: user.id } } });
}

/**
 * File a player's hotbar macro (GM's client; called when one is made, and for those already there when the GM arrives).
 * Only item macros this system made, by a user who isn't a Gamemaster, not yet filed and in no folder.
 */
export function filePlayerMacro(macro) {
  if (game.users.activeGM !== game.user) return filing;
  const mine = (m) => m?.flags?.sacadia?.itemMacro && !m.flags.sacadia.filed && !m.folder && m.author && !m.author.isGM;
  if (!mine(macro)) return filing;
  filing = filing.then(async () => {
    if (!game.macros.has(macro.id) || !mine(macro)) return;
    const folder = await playerFolder(macro.author);
    await macro.update({ folder: folder.id, 'flags.sacadia.filed': true });
  }).catch((err) => console.error(`Sacadia | filing the hotbar macro "${macro.name}"`, err));
  return filing;
}

/** File every player's hotbar macro not yet filed. */
export function filePlayerMacros() {
  for (const macro of game.macros) filePlayerMacro(macro);
  return filing;
}

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {Object} data     The dropped data
 * @param {number} slot     The hotbar slot to use
 * @returns {Promise}
 */
export async function createItemMacro(data, slot) {
  // First, determine if this is a valid owned item.
  if (data.type !== 'Item') return;
  if (!data.uuid.includes('Actor.') && !data.uuid.includes('Token.')) {
    return ui.notifications.warn(
      'You can only create macro buttons for owned Items'
    );
  }
  // If it is, retrieve it based on the uuid.
  const item = await Item.fromDropData(data);

  // Create the macro command using the uuid.
  const command = `game.sacadia.rollItemMacro("${data.uuid}");`;
  let macro = game.macros.find(
    (m) => m.name === item.name && m.command === command
  );
  if (!macro) {
    macro = await Macro.create({
      name: item.name,
      type: 'script',
      img: item.img,
      command: command,
      flags: { 'sacadia.itemMacro': true },
    });
  }
  game.user.assignHotbarMacro(macro, slot);
  return false;
}

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {string} itemUuid
 */
export function rollItemMacro(itemUuid) {
  // Reconstruct the drop data so that we can load the item.
  const dropData = {
    type: 'Item',
    uuid: itemUuid,
  };
  // Load the item from the uuid.
  Item.fromDropData(dropData).then((item) => {
    // Determine if the item loaded and if it's an owned item.
    if (!item || !item.parent) {
      const itemName = item?.name ?? itemUuid;
      return ui.notifications.warn(
        `Could not find item ${itemName}. You may need to delete and recreate this macro.`
      );
    }

    // Abilities do what clicking their card does, via the owning actor's sheet and without opening it: the full
    // activation flow (costs, attack + damage, rich chat card), or, for a Boost, arming it for the next matching action.
    const sheet = item.actor?.sheet;
    if (item.type === 'ability' && typeof sheet?.activate === 'function') return sheet.activate(item, { say: true });
    if (item.type === 'ability' && typeof sheet?.useAbility === 'function') {
      return sheet.useAbility(item);
    }

    // Other item types (or a non-Sacadia sheet) fall back to the generic roll (posts to chat).
    item.roll();
  });
}
