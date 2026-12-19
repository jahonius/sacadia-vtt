# Combats

## Setting one up beforehand

1. **Place everyone** on the scene. Hide what the players shouldn't see yet: right-click the token, and the eye icon.
2. **Check the sides.** Enemies Hostile, heroes and their allies Friendly (*Building an Enemy*, "Its token").
3. **Add them to the tracker:** select all the tokens, right-click one, and choose **Enter Combat** (the crossed swords).
4. **Order:** leave it to be rolled, or type each initiative in the tracker to set the order yourself. *The Breach* does that:
   the heroes 4 to 1, the demon 0.
5. On the day, press **Start Combat**.

The combat is saved with the scene, so you can stage several sessions ahead.

## During it

- **Next Turn** is what makes things happen: AP refills, conditions drop, Hemorrhage bleeds, zones act, effects run out. Press
  it at the end of every turn, enemies' too.
- **Enemies' turns:** open the sheet, target, use the ability. The **Actions this turn** box shows what it has spent.
- **Reinforcements:** place them hidden from the start. When they arrive, show the token, add it to the tracker and roll its
  initiative.
- **Minions dying:** your note has a **☠ Dead** button when a hit is enough.
- **Ending it:** end the combat in the tracker. Marks, temporary Health, zones made by abilities and once-per-combat uses are
  cleared. Conditions and Health stay, until a rest.

## Before the session: test it

Ten minutes on a scratch scene finds nearly everything. With one hero and the new enemy on it:

- Use **every** ability once. Does the card say what you meant? Is the to-hit right?
- Press **Apply** on a hit, then **Undo**.
- Let the hero fail a check. Does the condition land?
- Press **Next Turn** twice. Do the limits reset when they should?
- Then set the creature's Health back to full and delete the test combat.

## The Prep Check

With the scene open, run the **Prep Check** from a macro with `game.sacadia.prepCheck()` (it reads the scene you're
viewing). It only reads — it changes nothing — and lists what isn't ready to run:

- **Players with no character,** and **tokens with no actor** behind them (the Travel Ledger's party token needs none).
- **Sides.** The combat automation reads friend from foe off each token's disposition, so it flags a **hero not set to
  the players' side (Friendly)** and an **enemy left Neutral** (a Neutral creature is on neither side, and targeting and
  side-based traps skip it). A Neutral creature the players own, like a ballista for them to crew, is fine. A creature set to the players' side is listed too, in case a foe is on the wrong side.
- **Attacks with no to-hit** — they would roll at +0, unless the attack always hits. Give the attack a to-hit, or rebuild the creature with Paste Stat
  Block.
- **Traps with a check but no DC** (and no caster to lend one): there's nothing to roll against. And **traps that do
  nothing yet.**

Below the warnings it lists, as a heads-up rather than a fault, the **abilities you run by hand** — the ones with no
activities, the "Yours to run" side of each creature. Fix something, press **Scan again**, and **Copy for the Prep
Tracker** puts the whole list on your clipboard to paste into your prep notes.

## A fight that moves

What makes an encounter interesting is mostly outside the stat block. *The Breach* is one creature with five abilities, and
what carries it is a plan ("he walks 20ft south every turn"), things to use (ballistas, oil), a place that changes (the
wall breaks), and a clock (he reaches the town). Write those down with the enemy. They're yours to run, and the **Prep
Tracker** has a place for each.

## Things the players crew

A ballista, a winch or a barrel of oil is an NPC actor set to **Neutral** that every player owns, with its own
abilities at 0 AP. The engine spends nothing: whoever works it pays.

- **The quick way** is to copy one. Drag *The Breach*'s **Wall Ballista** or **Oil Barrel** out of the adventure's
  **Siege Engines & Hazards** folder, duplicate it, and change its numbers. Its abilities carry the crew's cost (1 AP and both arms), and
  using one asks who crews it and charges that hero: a player's own hero without asking, and for you whoever's turn
  it is, or no one.
- **An engine of your own:** on each of its abilities, set its own AP cost to 0 and tick **Worked by a crew** in the
  editor's **Crew** box. Ticking it starts at The Breach's cost (1 AP and both arms); change the crew member's AP and
  the limbs there. Using it then asks who crews it, as above. An ability without it charges no one: the hero who
  works it presses **Other** among their basic actions and picks the AP and the limbs.
- **A mark on the target.** The Oil Barrel's **Pour Oil** leaves *Oil-soaked* on whoever is targeted, shown on their
  token until fire damage burns it off, and **Ignite** asks first if its target doesn't have it. Copy the pair for
  anything that is set up with one step and set off with another.
