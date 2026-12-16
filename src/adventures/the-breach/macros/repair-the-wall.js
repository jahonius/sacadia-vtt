// Repair Chuni's Wall — run as the GM on the battle map to undo the last Breach Chuni's Wall: the pieces it took out go
// back as they were (the gate too), and the hole's sides and the walkway's fences come out. Run it once for each breach.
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
await scene.setFlag('sacadia', 'breached', breaches.slice(0, -1));
await ChatMessage.create({
  whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id),
  content: "<p>Chuni's Wall is whole again where the last breach was.</p>",
});
