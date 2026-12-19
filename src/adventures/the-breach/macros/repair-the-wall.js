// Repair Chuni's Wall — run as the GM on the battle map to undo the last Breach Chuni's Wall: the pieces it took out go
// back as they were (the gate too), and the hole's sides and the walkway's fences come out. Whoever fell with the wall
// and still lies where they landed goes back up, with the fall's damage healed and its Prone lifted; someone who has
// moved since is left alone. Run it once for each breach.
const scene = canvas.scene;
if (!game.user.isGM) return ui.notifications.warn('Only the GM can repair the wall.');
const breaches = scene?.getFlag('sacadia', 'breached') ?? [];
if (!scene?.getFlag('sacadia', 'breach')) return ui.notifications.warn("This scene has no breachable wall (open Chuni's Wall).");
if (!breaches.length) return ui.notifications.warn("There is no breach to repair. (A hole made before this macro existed is mended by importing the adventure again.)");

const last = breaches.at(-1);
const added = (last.added ?? []).filter((id) => scene.walls.has(id));
const removed = (last.removed ?? []).filter((w) => !scene.walls.has(w._id));
if (added.length) await scene.deleteEmbeddedDocuments('Wall', added);
if (removed.length) await scene.createEmbeddedDocuments('Wall', removed, { keepId: true });
const cfg = scene.getFlag('sacadia', 'breach');
const [back, left] = [[], []];
for (const f of last.fell ?? []) {
  const t = scene.tokens.get(f.id);
  if (!t) continue;
  const here = t._source;
  if (here.level !== cfg.ground || here.x !== f.from.x || here.y !== f.from.y) { left.push(t.name); continue; }
  await t.move([{ ...f.from, action: 'displace' }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
  const health = t.actor?.system.health;
  if (f.damage > 0 && health) await t.actor.update({ 'system.health.value': Math.min(health.max, health.value + f.damage) });
  if (f.prone) await t.actor?.toggleStatusEffect('prone', { active: false });
  back.push(t.name);
}
await scene.setFlag('sacadia', 'breached', breaches.slice(0, -1));
const esc = foundry.utils.escapeHTML;
await ChatMessage.create({
  whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id),
  content: "<p>Chuni's Wall is whole again where the last breach was.</p>"
    + (back.length ? `<p>Back on the wall top, the fall undone: ${esc(back.join(', '))}.</p>` : '')
    + (left.length ? `<p>Left where they are, as they have moved since they fell: ${esc(left.join(', '))}.</p>` : ''),
});
