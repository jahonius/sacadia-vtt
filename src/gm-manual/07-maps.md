# Maps, Traps and Zones

## A map

1. In the **Scenes** tab, **Create Scene**, and choose the image as its background.
2. **Grid:** square, **5 ft** to a square. Line the grid up with the image's, if it has one. Distances, reach and Surrounded
   all come from it.
3. **Walls** (Wall Controls): draw them where sight or movement stops. Doors are walls with a door type.
4. **Light:** for a night map, raise the Darkness Level and add lights. Give heroes' tokens **Vision** so each player sees
   only what their hero does.
5. **Pins:** drag a journal page onto the map to leave yourself notes where they matter.

A picture and a grid are enough to play on. Walls, lights and levels can come later, or never.

**Two floors:** a scene can have **Levels**, each with its own walls. *The Breach's* wall top is one, and its GM Guide
explains the stairs and the jumps.

## Versions of a map

When a map changes in play (a wall comes down, a bridge burns, the inn is wrecked) you can keep each state as a
**version** and swap between them in a click. Open **Map, Weather and Light** among the Token Controls (the cloud and
moon) with the map in view.

1. With the map as it first stands, type a name ("The wall whole") and press **Keep as a new version**.
2. Type the next name ("The wall breached") and keep again. The new version starts as a copy and is now the one on
   show, marked with an eye. Change it: give it another picture with the picture button on its row, delete the walls
   that fall, add a rubble tile, move a light.
3. Press **Show** on the first version to put the map back before the game.

In play, press **Show** on the version you want. Everyone's map changes at once, and the pictures are loaded ahead of
time so nobody waits for them.

- **A version keeps** each level's pictures, and the walls, lights, sounds and tiles.
- **What you change on the map belongs to the version on show.** It is kept for that version when you show another,
  so each one comes back as you left it.
- **What a swap leaves alone:** tokens stay where they stand. A door that both versions have stays as open or shut
  as it is. Notes, drawings and regions (zones and traps) belong to no version, and neither do the markers Augur:
  Nexus places or the days the Travel Ledger marks.
- **Rename** a version by typing over its name. The bin forgets it; the map on show never changes when you do.
- **From a macro:** `game.sacadia.showMapVersion('The wall breached')` shows a version by name, for a hotbar button.

## A trap or a zone

A **Region** is an area of the map that does something. To make one:

1. Open **Region Controls** on the left, and draw a rectangle, circle or other shape.
2. Open the Region (double-click it), go to **Behaviors**, and press **Add Behavior**.
3. Choose **Sacadia Trap or Zone**, then fill in only what it does.

| It's a | Fill in |
| --- | --- |
| **Spike pit:** 3D10, then Finesse or Pinned 2 | Affects the players' side; acts on entering; **Only once**. Damage `3d10` Piercing; check Finesse, DC 15; passing **doesn't change the damage**; failing gives Pinned 2. |
| **Fire:** 2D6 Fire, half on a Finesse check | Everyone; entering and starting a turn inside. Damage `2d6` Fire; check Finesse, DC 14; passing **halves the damage**. |
| **Poison mist:** Power or 1 Nausea | Everyone; starting a turn inside. Check Power, DC 13; failing gives Nausea 1. |
| **High ground** | Everyone; **While inside**, creatures have **Height**. For a map without elevation: where tokens have an elevation, that decides Height instead. |
| **Fog, or thick brush** | Everyone; **While inside**, creatures have **Obscured**. |
| **A shrine that throws off enemies' aim** | Hostile creatures; tick **Attack at 1X disadvantage**. |

What happens:

- **Damage no check can change** is applied at once. Your private note has **Undo**.
- **A check** posts a card in the trap's name. The creature's player presses **Roll Save**.
- Each creature is caught at most once a turn.
- Players don't see the Region. To show them one (a fire, a fog bank), change its **Visibility**.

**Difficult terrain** and other things that aren't Sacadia's own are Foundry behaviors, added the same way: **Modify Movement
Cost**, **Teleport Token**, **Change Level**, **Display Scrolling Text**, **Apply Active Effect**.

## An aura

A zone can follow a creature. Draw a circle around it, give it a **Sacadia Trap or Zone** behavior set to act on creatures
**starting a turn inside**, and on the Region's **Placement** tab set its **Attached Token** to the creature. It affects the
creature too if you choose Everyone, so pick the players' side.

When the creature dies, delete the Region or switch its behavior off.

## Traps you want to reuse

Copy and paste works on Regions (**Ctrl+C**, **Ctrl+V** with Region Controls open), on the same scene or another one.
