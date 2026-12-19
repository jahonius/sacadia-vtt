// Breach Chuni's Wall — run as the GM with Wanabbul's token selected, once he reaches the wall (within 5ft of it).
// He smashes a hole as wide as his token. On the Ground level the wall's faces there come out (and the hole's
// sides are walled, so the rest of the wall stays solid). On the Wall Top level the hole is fenced off: nobody can cross
// the walkway east–west past it. Whoever stands on that stretch of the walkway comes down with it: the macro lists them
// first, with the rulebook's falling damage (p.245) for each to change or clear, and those left ticked drop to the
// Ground, Prone. The scene keeps what was taken out and put in and who fell, so the Repair Chuni's Wall macro can put
// it all back as it was.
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

// Who stands on the stretch that comes down: tokens on the Wall Top whose middle is over the hole. A token that only
// anchors a Region's zone (the wall's own) stays put. Positions are the stored ones: a token's own follow its animation.
const anchors = new Set(scene.regions.contents.flatMap((r) => r.behaviors.map((b) => b.system?.casterTokenUuid)).filter(Boolean));
const spot = (t) => ({ x: t._source.x, y: t._source.y, level: t._source.level, elevation: Number(t._source.elevation) || 0 });
const standing = scene.tokens.filter((t) => {
  const p = spot(t);
  if (!t.actor || anchors.has(t.uuid) || p.level !== cfg.top) return false;
  const [cx, cy] = [p.x + (t.width * size) / 2, p.y + (t.height * size) / 2];
  return cx > x0 && cx < x1 && cy > cfg.north && cy < cfg.south;
});
let falling = [];
if (standing.length) {
  const esc = foundry.utils.escapeHTML;
  // Something that can't move and has no health to speak of (an oil barrel) just comes down.
  const prop = (a) => !(a.system.speed?.value > 0) && !(a.system.health?.max > 1);
  const rows = standing.map((t) => `<div class="form-group" data-token="${t.id}">`
    + `<label><input type="checkbox" name="falls" checked> ${esc(t.name)}</label>`
    + `<div class="form-fields"><input type="text" name="dice" value="${prop(t.actor) ? '' : game.sacadia.fallFormula(t.actor, spot(t).elevation)}" `
    + `placeholder="no damage" aria-label="Falling damage: ${esc(t.name)}"></div></div>`);
  const picked = await foundry.applications.api.DialogV2.wait({
    window: { title: 'The wall comes down' },
    content: `<p>These stand on the stretch of wall top that ${esc(tok.name)} smashes. Each one ticked falls to the ground: `
      + `Prone, and the Bludgeoning damage beside its name (clear the box for none).</p>${rows.join('')}`
      + `<p class="hint">The dice are the rulebook's for a fall that far (p.245); the one-shot's own falls are a gentler 6D6. `
      + `Untick anyone you rule leapt clear: they stay on the wall top, to be moved by hand.</p>`,
    buttons: [{ action: 'breach', label: 'Breach the wall', icon: 'fa-solid fa-hammer', default: true,
      callback: (event, button) => [...button.form.querySelectorAll('[data-token]')]
        .filter((row) => row.querySelector('[name="falls"]').checked)
        .map((row) => ({ id: row.dataset.token, dice: row.querySelector('[name="dice"]').value.trim() })) },
    { action: 'cancel', label: 'Not yet', icon: 'fa-solid fa-xmark' }],
    rejectClose: false,
  });
  if (!Array.isArray(picked)) return; // closed, or "Not yet": the wall stands
  falling = picked;
}

const wall = (c, level, kind) => ({ c, levels: [level], ...cfg.kinds[kind], flags: { sacadia: { breach: true } } });
const add = [];
if (x0 > sceneRect.left) add.push(wall([x0, cfg.north, x0, cfg.south], cfg.ground, 'stone'));
if (x1 < sceneRect.right) add.push(wall([x1, cfg.north, x1, cfg.south], cfg.ground, 'stone'));
add.push(wall([x0, cfg.topNorth, x0, cfg.topSouth], cfg.top, 'low'), wall([x1, cfg.topNorth, x1, cfg.topSouth], cfg.top, 'low'));

// What the Repair macro needs: the pieces taken out, whole, and the ids of the ones put in.
const removed = remove.map((id) => scene.walls.get(id).toObject());
await scene.deleteEmbeddedDocuments('Wall', remove);
const added = (await scene.createEmbeddedDocuments('Wall', add)).map((w) => w.id);
// The falls: straight down to the Ground (a displacement: nothing on the way is walked through), then the landing.
const fell = [];
for (const f of falling) {
  const t = scene.tokens.get(f.id);
  if (!t) continue;
  const from = spot(t);
  await t.move([{ x: from.x, y: from.y, level: cfg.ground, elevation: 0, action: 'displace' }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
  const landed = await game.sacadia.fall(t, { feet: from.elevation, formula: f.dice });
  fell.push({ id: t.id, name: t.name, from, damage: landed?.damage ?? 0, prone: !!landed?.prone });
}
await scene.setFlag('sacadia', 'breached', [...(scene.getFlag('sacadia', 'breached') ?? []), { removed, added, fell }]);
const names = fell.map((f) => `<strong>${foundry.utils.escapeHTML(f.name)}</strong>`);
const fallen = names.length ? `<p>${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} come` : `${names[0]} comes`} down with it.</p>` : '';
await ChatMessage.create({
  speaker: ChatMessage.getSpeaker({ token: tok }),
  content: `<p><strong>${tok.name}</strong> smashes through Chuni's Wall! The wall top is cut in two — no one can cross it east to west.</p>`
    + `${fallen}<p><em>Gamemaster: the Repair Chuni's Wall macro puts the wall back${fell.length ? ', and whoever fell with it' : ''}.</em></p>`,
});
