# Custom Effects

Use a condition when the rules have one that fits: the system knows how each one works, fades and is resisted. When nothing
fits (a curse that weakens armor, a war cry that helps the pack), make an **effect**: a name, an icon, what it changes, and
how long it lasts.

## An effect an ability gives

1. Open the ability and go to its **Effects** tab.
2. Press **+ Effect for its targets**. Foundry's effect editor opens.
3. **Details:** name it and choose its icon. The icon shows on the token of whoever has it.
4. **Duration:** it starts at 1 round. Change the number, or clear it for an effect that stays until you remove it.
5. **Changes:** press **+**, and start typing what it changes in the *key* box ("PD", "speed"). Pick one from the
   suggestions. Leave the type on **Add**, and type the number: `-2` takes away.

When the ability is used, your private note has a **Give to …** button for every target. Press it for the ones it lands on.
Giving it again starts its time over; it doesn't double.

**Example: Brittle Hex.** A check the target fails, and −2 PD for a round. Make an ability with **+ Check** (Wiles), and no
condition. On its Effects tab add *Brittle*, with the change `system.bonuses.defense.pd`, Add, `-2`. Use it, let the target
roll, and press **Give to** if they fail.

## An effect a creature has

For something always true of the creature, or a state you switch on and off, use the **Effects** tab of the creature's own
sheet: **+** beside *Passive*. The toggle switches it off without deleting it, which suits "while it stands in its
lair".

## Giving one by hand

Open the hero's or creature's sheet, and drag the effect onto it from another sheet's Effects tab. To end one early, delete it
from their Effects tab.

## What an effect can change

All of these work on heroes and creatures alike, with the type **Add**:

| To change | Key |
| --- | --- |
| AD | `system.bonuses.defense.ad` |
| PD | `system.bonuses.defense.pd` |
| TD | `system.bonuses.defense.td` |
| MD | `system.bonuses.defense.md` |
| DR | `system.bonuses.defense.dr` |
| To-hit, every attack | `system.bonuses.toHit.all` |
| To-hit, melee | `system.bonuses.toHit.melee` |
| To-hit, ranged | `system.bonuses.toHit.ranged` |
| To-hit, magic | `system.bonuses.toHit.magic` |
| Damage, every attack | `system.bonuses.damage.all` |
| Damage, melee | `system.bonuses.damage.melee` |
| Damage, ranged | `system.bonuses.damage.ranged` |
| Damage, magic | `system.bonuses.damage.magic` |
| Advantage on attacks | `system.advantage.toHit` |
| Disadvantage on attacks | `system.disadvantage.toHit` |
| Advantage on checks | `system.advantage.trait` |
| Disadvantage on checks | `system.disadvantage.trait` |
| Every check | `system.bonuses.trait` |
| Advantage of attacks against it | `system.bonuses.incomingAdvantage` |
| Extra damage from every hit it takes | `system.damageTaken` |
| Move Speed (feet) | `system.bonuses.speed` |
| Reactions each round | `system.bonuses.reactions` |

## What an effect can't do

An effect changes numbers while it lasts. It can't deal damage every turn, move anyone, or react to something happening.
For those:

- **Damage each turn:** give **Hemorrhage**, or use a zone that acts at the start of a turn.
- **A place that gives an effect:** Foundry's own **Apply Active Effect** Region behavior (*Maps, Traps and Zones*).
- **Something when a condition ends, or when they're hit:** write it in the ability's text and run it.

If you find yourself running the same thing by hand every session, write it down in your **Prep Tracker** under *Worth
automating*. That list is what to bring to whoever maintains the system.
