# Enemy Abilities

Open an ability from the creature's Abilities tab (the pencil on its card) and go to the **Attributes** tab. To start a new
one, use **+ Ability** at the foot of the list. Everything saves as you change it.

## What it does

Three buttons add what the system can run. An ability can have several.

- **+ Attack:** rolls to hit against a defense, then damage.
- **+ Check:** every target rolls a Trait against the creature's Check DC. Failing takes the damage or the condition.
- **+ Damage:** just damage, for something that needs neither.

## Recipes

| The stat block says | Build it like this |
| --- | --- |
| +12 to-hit against PD, 2D10+5 Piercing | **+ Attack**: Melee, against Physical Defense, To Hit `12`, damage `2d10+5`, type Piercing |
| … and the target makes a Power Check against 3 Hemorrhage | On that attack, add a condition: Hemorrhage, `3`, and **Power** as the check that resists it |
| … and the target gains 1 Pin, no check | The same, with **No check**. You're given a button to apply it. |
| … instead of dealing damage | Tick **Deals no damage** |
| Every creature within 30ft makes a Power Check or is knocked Prone | **+ Check**: the target rolls Power; condition **Prone** (under *States*). Range: Area, 30. |
| Finesse Checks against 3 levels of Pin | **+ Check**: Finesse; Pinned `3`. Each level is its own check, so it can land in part. |
| 3D10 Fire, half on a successful Finesse Check | **+ Check**: Finesse; add damage `3d10` Fire; **On a success: Half damage** |
| 4 levels of Delirium or Nausea, your choice | **+ Check**: condition **Chosen when used**, `4`; then pick both under **Choose from** |
| 1D6 Fumble | Type `1d6` as the levels |
| One more level, even if they already have it | Tick **Adds to levels the target already has**. Otherwise a held condition isn't given again (p.258). |
| Once per combat, once per turn | **Limits → Can be used** |
| Only once on each creature | The same, and tick **Counted for each target** |
| Only below half Health | **Limits → Only when** |
| It can't miss | Tick **Always hits** |
| A check against a fixed number (DC 15) | Type it in **Check DC**. Left empty, it's the creature's own. |
| Allies gain something, and each enemy nearby makes a check | Target them all; on the check, **Who rolls: Only enemies targeted**. The allies aren't asked to roll. Paste Stat Block sets this when the check's sentence says "enemy" or "enemies". |
| Two claws in one action | Press **+ Attack** twice. Each rolls on its own, against everyone targeted. |
| A curse, a weakness, a mark: anything that isn't a condition | A **custom effect** (next page) |

**Limits ask; they never block.** Past a limit, or above half Health, the system asks "Use it anyway?" and you decide.

## Using one

1. **Target** the creatures it reaches: hover a token and press **T**, with Shift held to add more. For an area, you decide
   who is in it.
2. Press the ability's icon on its card.
3. For an **attack**, the card says Hit or Miss and your private note has the numbers. Damage to heroes waits for your
   **Apply**.
4. For a **check**, the card names the creatures you targeted, and only they can roll it, once each. A check set to
   **Only enemies targeted** names only the creatures on the other side from yours. Each of their players presses
   **Roll Save** on the card. For a creature of yours, press it yourself: with several still to roll, it asks which
   one. Used with nothing targeted (or no enemy, for an enemies-only check), the card is open, and whoever presses it
   rolls for the token they have selected.

## Phases and tricks

- **A second phase:** give its abilities **Only when: Below half Health**, and write what changes in a Passive, so you see it
  on the sheet.
- **A new form:** build it as a second creature, and swap the tokens when it changes. Csenorras does this when it splits.
- **Minions:** one creature with Link Actor Data off. Drag out as many tokens as you need.
- **An aura:** a zone attached to its token. See *Maps, Traps and Zones*.

## Text that helps you

Write the description for yourself at the table. Put the trigger first ("When he reaches the wall…"), then what happens,
then the numbers. A text-only ability still spends its AP and limbs when you use it, and posts its text for everyone. Use
**Passive** for reminders nobody should see posted.

## Modifiers (advanced)

The last box gives the creature a standing bonus, optionally only in some situation. Most enemies need none: use **Immune
to**, **X adv.** and custom effects instead. The compendium abilities use it heavily, so they're the place to look
for examples.
