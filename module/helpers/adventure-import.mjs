/**
 * Importing a Sacadia adventure over an earlier copy. Foundry replaces each document whole, so what the GM has set up on it
 * has to be carried into what's written. (What Augur: Nexus keeps is in rules/nexus.mjs.)
 */

/**
 * preImportAdventure: each player keeps the actors they were given. Only what was set for a player by name is carried over;
 * what everyone gets is the adventure's.
 * @param {{flags?: object}} adventure
 * @param {{Actor?: object[]}} toUpdate                 the documents about to be written over, as data
 * @param {(id: string) => ({ownership?: object}|undefined)} current  the world's actor with that id
 */
export function keepOwnership(adventure, toUpdate, current) {
  if (!adventure.flags?.sacadia?.adventure) return;
  for (const data of toUpdate?.Actor ?? []) {
    const { default: everyone, ...players } = current(data._id)?.ownership ?? {};
    data.ownership = { ...data.ownership, ...players };
  }
}
