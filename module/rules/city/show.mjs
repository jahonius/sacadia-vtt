/**
 * City Building: bring a place on a hex map into view for the GM, with the hex control on (its inspect tool, unless the GM
 * has another of its tools in hand).
 */
export async function showOnMap(scene, point) {
  if (canvas.scene?.id !== scene.id) await scene.view();
  if (ui.controls.control?.name !== 'sacadiaHexes') await ui.controls.activate({ control: 'sacadiaHexes', tool: 'inspect' });
  if (point) canvas.animatePan({ x: point.x, y: point.y });
}
