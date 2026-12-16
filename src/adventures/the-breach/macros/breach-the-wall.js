// Breach Chuni's Wall — run as the GM with Wanabbul's token selected, once he reaches the wall (within 5ft of it).
// He smashes a hole as wide as his token. On the Ground level the wall's faces there come out (and the hole's
// sides are walled, so the rest of the wall stays solid). On the Wall Top level the hole is fenced off: nobody can cross
// the walkway east–west past it. The scene keeps what was taken out and put in, so the Repair Chuni's Wall macro can
// put the wall back as it was.
const scene = canvas.scene;
const cfg = scene?.getFlag('sacadia', 'breach');
if (!game.user.isGM) return ui.notifications.warn('Only the GM can breach the wall.');
if (!cfg) return ui.notifications.warn("This scene has no breachable wall (open Chuni's Wall).");
const tok = canvas.tokens.controlled[0]?.document;
if (tok?.actorId !== cfg.demon) return ui.notifications.warn("Select Wanabbul's token first: only he can breach the wall.");

const size = scene.grid.size;
// At the wall: no more than one square between his token and either face.
if (tok.y + tok.height * size < cfg.north - size || tok.y > cfg.south + size) {
  return ui.notifications.warn("Wanabbul isn't at the wall yet: move him within 5ft of it, then run this again.");
}
const { sceneRect } = scene.dimensions;
const x0 = Math.max(sceneRect.left, Math.round(tok.x / size) * size);
const x1 = Math.min(sceneRect.right, x0 + Math.round(tok.width) * size);
// The wall's breachable pieces inside the hole: its faces, and anything crossing it (the gate is smashed too).
const inHole = (w) => {
  const [ax, ay, bx, by] = w.c;
  if (!w.flags?.sacadia?.breach || !w.levels.has(cfg.ground)) return false;
  if (Math.min(ay, by) < cfg.north || Math.max(ay, by) > cfg.south) return false;
  return ax === bx ? (ax >= x0 && ax <= x1) : (Math.max(ax, bx) > x0 && Math.min(ax, bx) < x1);
};
const remove = scene.walls.filter(inHole).map((w) => w.id);
if (!remove.length) return ui.notifications.warn("The selected token isn't over the wall.");

const wall = (c, level, kind) => ({ c, levels: [level], ...cfg.kinds[kind], flags: { sacadia: { breach: true } } });
const add = [];
if (x0 > sceneRect.left) add.push(wall([x0, cfg.north, x0, cfg.south], cfg.ground, 'stone'));
if (x1 < sceneRect.right) add.push(wall([x1, cfg.north, x1, cfg.south], cfg.ground, 'stone'));
add.push(wall([x0, cfg.topNorth, x0, cfg.topSouth], cfg.top, 'low'), wall([x1, cfg.topNorth, x1, cfg.topSouth], cfg.top, 'low'));

// What the Repair macro needs: the pieces taken out, whole, and the ids of the ones put in.
const removed = remove.map((id) => scene.walls.get(id).toObject());
await scene.deleteEmbeddedDocuments('Wall', remove);
const added = (await scene.createEmbeddedDocuments('Wall', add)).map((w) => w.id);
await scene.setFlag('sacadia', 'breached', [...(scene.getFlag('sacadia', 'breached') ?? []), { removed, added }]);
await ChatMessage.create({
  speaker: ChatMessage.getSpeaker({ token: tok }),
  content: `<p><strong>${tok.name}</strong> smashes through Chuni's Wall! The wall top is cut in two — no one can cross it east to west.</p>`
    + `<p><em>Gamemaster: the Repair Chuni's Wall macro puts the wall back.</em></p>`,
});
