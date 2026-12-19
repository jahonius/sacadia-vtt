# Taking Your Turn

## Rolling initiative

Initiative is a Courage or Finesse Check, whichever is better (book p.233). Once the GM has set up a combat, press
**Initiative** at the top of your sheet. If your token isn't in the Combat Tracker yet, this adds it, then rolls. You
roll once per combat: pressing it again just tells you your number, and the GM rerolls from the Combat Tracker.

## Starting a turn

Turn tracking needs a combat in Foundry's Combat Tracker. When your turn begins, the system:

- refills your **AP** and clears your exhausted limbs;
- **refreshes your reaction** for the round;
- applies start-of-turn effects: Hemorrhage damage, the Insane table if you're Insane, auras you
  started inside, Battle Fatigue if you're Wounded;
- clears Boosts you armed but didn't use;
- ends your Focus abilities that you didn't maintain last turn.

When your turn ends, each of your adversarial conditions drops by one level, except Enduring ones.

## AP and limbs

Every action costs AP and exhausts one or more limbs (arm, legs, body, mind). If an action needs a limb
you've already exhausted, it costs **+1 AP**. The **Abilities** tab shows:

- your **AP** (the ↺ button resets your turn if you need to fix a mistake);
- which limbs are exhausted;
- the **actions you've taken this turn**, each with an **Undo** that gives back what it took from your sheet: its AP
  and limbs, the pool points and Lore Points it spent, its once-per count, and a Boost it used up. What it did to
  anyone else (damage, conditions, AP given away) stays, and the Gamemaster's notes have the buttons for those.

The **Basic Actions** buttons (Move, 5ft Adjust, Climb, Drop, Hurdle, Disengage, Switch Item, Steady, Hide,
Make Trait Check, and so on) spend AP and limbs for actions that aren't abilities. A button with a d20 (**Attack**,
**Kick**, **Rend Armor**, **Help**) uses your own ability of that name, the same as clicking its card: it rolls and
pays once. With more than one weapon at hand, Attack asks which attack to make.

Each button exhausts the limb the rulebook prints beside the action (pp.237–239): **Move** and **Kick** use Legs;
**Climb**, **Drop**, **Disengage**, **Switch Item**, **Steady**, **Hide**, **Help** and **Make Trait Check** use Body,
so a second one of those in a turn costs +1 AP; the two Boosts, **5ft Adjust** and **Hurdle**, exhaust nothing.
**Other** is for anything else: it asks what you're doing, how many AP it costs and which limbs it exhausts, and
shows the cost before you spend it.

**Moving your token pays for itself.** In combat, on your own turn, dragging your token (or stepping it with the
arrow keys) is your movement, and the sheet logs it for you:

- The first 5ft of your turn is your free **5ft Adjust**.
- Go further and the whole trip is a **Move** (1 AP, Legs). The Adjust comes back out of the log, since you can't
  do both in a turn.
- One Move covers your Move Speed, with as many stops along it as you like. A foot past that is another Move,
  which costs 2 AP because your Legs are spent.
- Difficult terrain counts double.

A row the system logged has footprints beside it. To take a step back, press **Ctrl+Z** on the map: the token
returns and what it cost comes back. **Undo** on the row in your turn log does something else: it gives the AP back
and keeps the feet paid for, which is how the Gamemaster forgives a move (a push that happened on your turn, say).
If you press **Move** first, the drag that follows is covered by it. If you have a second 5ft Adjust in a turn
(Glidestep), press **5ft Adjust** before you step. Moving outside your turn costs nothing. If you move further
than your AP pays for, the move still happens, and you and the Gamemaster get a whisper saying so. The Gamemaster
can switch all of this off, and then you press Move yourself.

**Climb** and **Drop** ask how far and move your token up or down. A Climb goes up to 5 × your Power in feet (at
least 5ft), up a wall or down it. A Drop goes down up to 5 × your Finesse. Dropping further than that is a fall:
you land Prone and the Gamemaster rules the damage. How high you stand matters for **Height** (see *Conditions*).

The abilities are listed in the order you reach for them: **Active**, **Reactions & Boosts**, **Lore**, **Basic
Actions & Reactions**, then **Passive**. Click a heading (or the Basic Actions heading) to fold that section away;
the sheet remembers it for that character in your browser.

**From the keyboard:** Tab moves through every control on the sheet, and Enter or Space uses the one in focus (an
ability's icon, a tab, a condition's − and +, a limb).

## Using an ability

1. **Target** the creature or creatures first (T, or right-click → target).
2. Click the ability's **icon** on your sheet. (Clicking its **name** opens its description.)
3. Answer any prompts:
   - **Advantage:** pick Normal, Advantage, or Disadvantage, or enter a level. Conditions, effects,
     cover, Surrounded, and so on are added on top automatically.
   - **Consistent Roll** (attacks, p.237): spend extra AP for 1X advantage each, up to the AP you have left after the
     ability's cost. It's paid with the action, so the turn's log shows the whole spend (Crossbow Mastery's 4+ AP).
   - **A choice** the ability needs, such as which defense to boost or which condition to remove.
   - **A variable cost**, such as how many pool points to spend.
4. The result posts to chat as a card showing every roll and every modifier that applied.

The sheet warns (and lets you continue) if you're short on AP, the ability is out of its usage limit,
its condition isn't met ("only while raging"), or the target is out of range or Hidden.

## Boosts

A Boost changes your *next* matching action. To use one:

1. Click the Boost's **icon** (it shows a bolt) to **arm** it. Armed Boosts are marked *Armed* and
   listed in the **On your next attack** tray on the Abilities tab, with any buff banked for your next
   attack (such as Critical Strike's); click a Boost there to disarm it.
2. Use the action it applies to. The Boost's effect is included and it's used up.

Only **one Boost per action**, and **none on reactions** (book p.236). Exceptions: Boostbuster and
Close Quarter allow one on certain reactions, and Boosted Attack / Boost Stack allow two or three on a
divine-weapon attack. If more Boosts are armed than the action allows, you choose which to spend. A
Boost whose condition isn't met stays armed.

A Boost dragged to your macro bar arms the same way: press its macro to arm it, and again to disarm it. A
note says which, and nothing is posted to chat until the action it rides.

## Reactions

You have one reaction per round, shown as pips in the header. Some abilities give you more. When a
reaction becomes possible (an ally is hit, an enemy moves next to you, an attack is about to land on
you), the system whispers you a reminder or shows buttons on the GM's resolution card.
Reaction-tagged abilities spend your reaction when you use them.

When an enemy moves in combat, the basic reactions are offered to whoever could take them, from where the
move started and ended: **Don't Leave** when the enemy was within 5ft of you, **Reaction Attack** when it left
your melee weapon's reach, **Ticket to Enter** when it came within 10ft of your long weapon, **Base Clobber**
when it closed to 5ft of your ranged weapon, and **Grab** when it moved off from 5ft while you're Steadied. Your allies' moves offer none.
The reminder reads only where the move began and ended, so a path that dips in and out of reach is yours to
call.

## Focus

A **Focus** ability lasts as long as you **maintain** it, which means using its Focus action again on
each of your turns. If you don't, it ends at the start of your next turn, along with anything it
created (marks, grants on allies, zones). Going Insane ends all your Focus abilities at once.

## Lore abilities

Your **Lore points** (from level 4, more with Fate 3 and 6) refill at the end of a Long Rest (p.168), not after a
night's Fitful Rest. Every character has
**Rousing Success**; at levels 4, 9, and 13 you add one more from the **Lore Abilities** compendium
(prerequisites such as an ancestry or profession are listed on each).

- A Lore ability marked **L** in the book costs only the Lore point: no AP, Boost, Reaction or Focus.
  Using one spends the point, and warns if you have none left.
- **Lore Boosts** (Blasting Strike, The Hunted, Divine Volley …) arm like any Boost but don't count
  against the one-Boost limit. Their point is spent when they're used.
- A few are actions or Focus too (Kickbuck, Shockflock, Summon Beasts) and cost AP as well.
- **Oozing Flow** shows up as a button on the GM's card when you're hit.
- **Webcraft** targets one enemy per Madness you spend, up to your Proficiency. Target the enemies; it spends one
  Madness each, and its 5M damage uses your Madness from before the spend.
- The book lets you decide when a Lore use triggers. Use it on the sheet at the moment you want, and
  ask the GM to apply anything the card can't (Still Up, for example, is used as you would drop below
  0 HP).

## Usage limits

"Once per turn", "once per quick rest", and "once per combat" are counted for you. Using an ability past
its limit asks for confirmation first. A limit "on a single target" (Beastly Presence) is counted per creature:
using it on someone new is fine.

Abilities that may target only so many creatures warn when more are targeted.

## Resting

The book's three rests (p.235) are in the header:

- **Quick Rest:** refills pools, clears most conditions, restores one point of Rend to your armor, and offers to spend
  Health Pools. Oracles with Slightly Cracked roll their saved d3s.
- **Fitful Rest** (a night): full Health, refills Health Pools and ability pools, clears conditions and all Rend, and
  repairs broken armor.
- **Long Rest** (a week or more of downtime): opens the Long Rest window, a Long Rest Action a week, and ends with a
  Fitful Rest and your Lore points refilled. See **Downtime and Money**.

Every rest puts out your lights: a lit candle or torch burns out, a lantern goes dark, and a burning smudge is used up.
A Fitful or Long Rest also ends a Chickenglitter glow.
