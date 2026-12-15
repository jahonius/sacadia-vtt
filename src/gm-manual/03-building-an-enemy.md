# Building an Enemy

There are three ways, and they mix. Paste a stat block for the bulk of it, then adjust on the sheet.

- **Paste a stat block:** fastest when you have it written down.
- **Copy one:** right-click a creature in the Actors tab and choose **Duplicate**, or drag single abilities from one
  sheet to another. An attack keeps its printed to-hit.
- **By hand:** Create Actor → NPC, and fill in the sheet.

## Paste Stat Block

The button is at the top of every NPC sheet. This block uses every kind of line it reads:

```
Name: Mire Tyrant
Huge Beast, CR 6
HP 180  AP 3  Speed 25  Check DC 15
AD 12  PD 17 (2)  TD 16  MD 12  DR 0
Power +7 (2X)  Finesse +3  Wiles +1  Courage +5  Fate +2
Resist rot 5
Immune to Prone, Fatigue

Abilities:
- Maw (1AP, mind): +9 melee attack vs PD, 2d8+4 piercing. 10ft. Power check or Hemorrhage 2.
- Tail Sweep (1AP, body): All creatures within 15ft: Power check or Prone. Once per turn.
- Bog Breath (1AP, mind): All creatures within 30ft: Finesse check or 4d6 rot, half on a success. Once per combat. Only below half health.
- Grasping Vines (1AP, one arm): Finesse check or Pin 3. 20ft. Once per combat.
- Amphibious (Passive): Moves through water at full speed.
```

Copy it into the paste box to try it.

Order and capitals don't matter, and a printed stat block's full sentences mostly work too ("+12 to-hit against PD. Deal
2D10+5 Piercing on a hit."). Some details:

- **`PD 17 (2)`:** 2 of the 17 is armor, so **Rend** can take it off. Without the brackets, the creature can't be rended.
- **`Power +7 (2X)`:** its Power checks roll with 2X advantage.
- **In the brackets after a name:** the AP, the limb it uses (one arm, two arms, body, mind, leg, focus), or what kind of
  ability it is (Passive, Reaction, Boost, Focus).

When it's done, it lists **what the system runs** and what's **yours to run**. If something you expected to run is in the
second list, reword the line or open the ability and add it (*Enemy Abilities*).

Pasting again updates the numbers and **adds** the abilities again. Delete the old ones first.

## The numbers on the sheet

| Field | What it's for |
| --- | --- |
| **AD, PD, TD, MD, DR** | What attacks roll against, and what comes off damage. Type the final number: a creature's defenses aren't worked out from anything. |
| **DC** | The Check DC heroes roll against when it gives a condition. |
| **Traits** (Stats tab) | The full number its checks add. An attack with no printed to-hit uses them too. |
| **X adv.** (under each Trait) | A stat block's "rolls with 3X Advantage": type 3. |
| **Size** | The bigger creature has 1X advantage for each size step against physical effects, up to 3X. |
| **Creature type** | What a Sentinel's Favored Enemy looks for. |
| **Resistances** | Damage types: `fire 5`, `rot immune`, `physical 2`. A minus is a weakness: `salt -5`. |
| **Immune to** | Conditions and states it can't be given. |
| **AP** (Abilities tab) | The number after the slash is its AP each turn. |

**Size is worth a second look.** A creature three sizes above the heroes gives them 3X disadvantage against its physical
effects: they roll three extra checks and the three highest are removed (p.258). A Prone from it is resisted only when
all four dice pass, and most of three levels of Pin will land. Give a Gigantic creature those abilities sparingly, or
limit them.

## How strong should it be?

The rulebook has no rules for building enemies yet, so there's no formula here. These are the creatures from *The Breach*,
made to fight four level-5 heroes, as something to measure against:

| Creature | CR | Health | AP | PD / MD | To-hit | A typical hit | DC |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Wanabbul the Vast (alone) | 9 | 600 | 3 | 19 / 14 | +12 | 2D10+5 | 17 |
| Grubnut (alone, harder) | 9 | 700 | 4 | 20 / 15 | +12 | 3D8+6 | 17 |
| The Weaver's Daughter (with 4 Weaverspools) | 8 | 400 | 4 | 18 / 15 | +9 | 2D6+4 | 18 |
| Weaverspool | 2 | 100 | 3 | 16 / 13 | +5 | 1D8+4 | 15 |

The heroes in that fight have 50 to 65 Health, hit at +5 to +7, force checks at DC 15, and together deal roughly 80 to 100
damage a round once they're all in reach. *The Breach* also gives them ballistas and a wall, so against the same
creature on open ground they'd do worse.

## Its token

On the sheet's header menu, open **Prototype Token**:

- **Token Disposition:** Hostile for enemies. It decides who counts as an enemy: for Surrounded, for zones, for abilities
  that reach "all enemies". A Neutral token is on nobody's side.
- **Link Actor Data:** on for a boss, so its token and its sheet share one Health. Off for minions, so every token you drag
  out has its own.
- **Size:** pasting a stat block sets the footprint (Large 2×2, Huge 3×3, Gigantic 5×5).
