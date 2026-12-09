// Prologue: The Ardus Yauga — run as the GM to open The Breach on the world map (the GM guide's Prologue page). It
// shows The Ardus Yauga to everyone. With Augur: Nexus it also files the area there, if importing the adventure didn't,
// or fills in whatever's missing. The journey itself is the Travel Ledger's (the other macro).
if (!game.user.isGM) return ui.notifications.warn('Only the GM can run the prologue.');
const world = game.scenes.find((s) => s.flags?.sacadia?.prologue);
if (!world) return ui.notifications.warn('Import The Breach first: its world map, The Ardus Yauga, is missing.');

// Whatever happens in Nexus, the map still opens.
const { filed } = await game.sacadia.fileInNexus(world).catch((err) => {
  console.error('The Breach | filing in Augur: Nexus', err);
  ui.notifications.warn('Augur: Nexus couldn\'t file everything (the console, F12, says why).');
  return { filed: true };
});

await world.activate();
if (!filed) ui.notifications.info('Augur: Nexus isn\'t active: open Chuni\'s Wall from the Scenes tab when you\'re ready.');
ui.notifications.info('Take the road with the Travel Ledger macro, a day at a time.');
