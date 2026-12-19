# Running the Game

## World settings

**Game Settings → Configure Settings → Sacadia:**

- **Combat resolution**
  - *Default:* damage from player characters applies automatically; damage to player characters
    waits for your click.
  - *Fully automatic:* damage applies automatically in both directions.
  - *Manual:* the system decides hit or miss only; you apply all damage yourself.
- **Condition stacking**
  - *Book* (default): a creature that already has a condition can't be given it again.
  - *Additive:* a house rule where new levels add to existing ones.
- **Charge Move for a drag** (on by default): in combat, a creature dragged on its own turn pays for the move
  (under Turns, below). Off, movement is only counted and everyone presses Move themselves.
- **Calendaria's weather on the scene** (on by default; shown only with the Calendaria module): the active scene
  shows Calendaria's weather with Foundry's own weather effects (under Weather and light, below).

Players never see NPC defenses, DR, or Health in any resolution mode.

## Your private notes

Every attack and save sends you a private note with the numbers players don't see. It includes buttons
for:

- **Apply** (with DR), **No DR**, and **Undo** for damage, all setting Health to an exact value so
  you can click them in any order;
- applying or undoing condition levels;
- the attacker's **critical choice**;
- **after-the-roll reactions** (Block, Remaneuver, Black Rebuke …), labelled with who can use them;
- giving a **custom effect** to a target (see *Custom Effects*);
- marking an NPC **Dead**.

## Turns

Start a combat in the Combat Tracker. Everything tied to a turn (AP refresh, condition decay, Hemorrhage,
the Insane table, auras, zones, Battle Fatigue, Focus upkeep) runs on **your** client as the active GM.
Keep one GM connected during combat.

Players roll initiative with the **Initiative** button on their sheets, which also adds their tokens to the combat.
NPC sheets have the same button. Pressed with no combat running, it starts one on the scene you're viewing. Foundry
only offers a roll to a combatant with no initiative. To roll again, use **Reset Initiative** in the Combat Tracker's
**⋮** menu, or right-click one combatant and choose **Re-roll Initiative**.

**Movement** in a started combat is counted and paid for. Whoever drags a token, you or its player, its **Moved**
counter on the Abilities tab goes up by the path Foundry measured. When the token is the creature whose turn it
is, the drag is also charged: the first 5ft is its free 5ft Adjust, going further is a Move (1 AP, Legs), and each
further Move Speed is another Move. Your enemies pay as the heroes do. Never charged: a move outside the
creature's turn, and anything a macro, a paste or the token's own configuration moves.

- **To take a move back,** press Ctrl+Z on the map. The token returns and the charge goes with it.
- **To forgive a move** (you dragged a hero as a push on their own turn, or you rule a step free), press **Undo**
  on the Move's row in that creature's turn log. The AP comes back, the feet stay paid for, and the next step
  isn't charged again. Rows the system wrote have footprints beside them.
- **Going over:** a creature that moves further than its AP pays for still moves. You and its owner get a whisper
  saying what the Move cost and what was left.
- A creature with a Move Speed of 0 is never charged; the whisper says it moved.

**Climb** and **Drop** on a sheet ask how far and change the token's elevation. They don't change which level of a
map the token is on: that stays with the stairs.

**Falls.** A Drop that goes further than 5 × Finesse leaves the creature Prone and posts the rulebook's dice for a
fall that far (p.245): the feet over ten, squared and rounded down, in the dice of the faller's size (D6 for a Medium
hero, two dice types more for a monster). Whether it takes them is yours to rule. To run a fall yourself, a script
macro does it for the selected token: `game.sacadia.fall(token, { feet: 40 })` lands it Prone and rolls and applies
the damage as Bludgeoning. `{ feet: 40, formula: '6d6' }` rolls your dice instead, and `formula: ''` none.

**Enemy moves and reactions.** When a creature moves in combat, the creatures opposed to it are reminded of the
basic reactions that move opens for them (Don't Leave, Reaction Attack, Ticket to Enter, Base Clobber, Grab), by
their gear and by where the move started and ended. The players' manual lists them under Reactions.

## Asking for a check

For a Trait Check no ability rolls for you (a rope bridge, a collapsing wall, an enemy's power you run by hand),
press **Ask for a Check** among the Token Controls (the d20), or call `game.sacadia.askForCheck()` from a macro.
Choose the Trait and the DC, tick who rolls, and press **Ask**. A card goes to chat with a **Roll Save** button
that only the creatures you ticked can roll, once each.

- **Who rolls** starts as your targets. With none, it's the tokens you have selected, and with none of those, the
  party.
- **Against a creature.** With heroes targeted and one enemy selected, the check is against that enemy: its Check
  DC is filled in, and its size counts on physical effects, as it would for its own abilities.
- **On a failure** you can name a condition and its levels, and damage as dice. One check is rolled per level of
  the condition, and each failure is a level taken. The damage is rolled once, when you ask, and applies the way
  an enemy's save damage does: you get the **Apply** buttons in a private note.
- **The DC is yours.** Players see the Trait and their dice marked passed or failed, without the number. Tick
  **Show the players the DC** to print it. The same goes for every enemy's ability and for traps: a check
  against a creature no player owns shows its DC to you alone.

## Players' macros

An ability a player drags to their macro bar becomes a macro in the world, and you'd otherwise see every one of
them loose in your Macros directory. While you're connected they're filed for you: a **Players' Hotbar** folder,
with a folder inside it for each player. The macros stay on the players' bars and work as before. Move one out of
its folder and it stays where you put it.

## Adventures

The **Adventures** compendium holds ready-to-run adventures. Open it, then open an adventure and click
**Import**. Its scenes, actors, journals, items, and tables are added to your world in their own folders.
Importing again replaces them with fresh copies.

- **The Breach** is a level-5 combat one-shot for four players on Chuni's Wall. Start with its **GM Guide**
  journal, which covers setup, the four pregenerated heroes, the demons, and the battlefield. Its ballistas
  and oil barrels are actors every player owns, so anyone can crew them. Its pit trap is a scene Region that
  springs on its own. An optional prologue on the rulebook's world map walks the party to the wall with the
  Travel Ledger. With the Augur: Nexus module active, importing it also files the area there: the battle map
  inside the world map, with the characters and journal pages that belong to it. With one of Augur's premium
  modules, it adds the Tianqi and Ager's Demons, their people and cities, and a quest: who holds and rules each
  city, the Tianqi's three orders, and their war with Ager.

## Weather and light

**Map, Weather and Light** among the Token Controls (the cloud and moon) sets the scene's weather and its light in a
click each: clear skies, fog, rain, a rain storm, snow, a blizzard or falling leaves, and day, dusk or night. These
are Foundry's own weather effect and Darkness Level, the same ones as in the scene's settings, so every player sees
the change at once. From a macro: `game.sacadia.setWeather({ weather: 'fog', light: 'night' })`.

- **Night** is full darkness. On a map with token vision, heroes then see only by their lights and their own sight,
  so light the map or use **Dusk**.
- **On a scene with a journey,** the Travel Ledger takes the day's weather from the effect on show (p.291): fog or
  rain slows the day by 1, a rain storm or snow by 2, a blizzard by 3. That holds whoever sets it: this window, the
  scene's settings, or a calendar or weather module that sets the scene's weather effect. You can still change the
  day's weather in the ledger afterwards.
- **With the Calendaria module,** the day also follows Calendaria's weather for that scene: a drizzle, mist or wind
  slows nothing; fog, rain, hail or a sandstorm slows the day by 1; snow, sleet or a heavy storm by 2; a blizzard by
  3. The ledger says where the day's weather came from ("Calendaria: Rain"). Whichever changes last, the calendar or
  the scene's effect, stands. A weather you pick in the ledger stands until the calendar's own weather changes.
- **Calendaria's weather on the scene.** The active scene also shows Calendaria's weather with Foundry's own effect
  where there is one: drizzle, rain, sleet and light hail as rain; thunderstorms, hurricanes, monsoons and heavy hail
  as a rain storm; snow; a blizzard; fog and mist; autumn leaves. Other weathers (cloud, wind, heat, sandstorms, ash)
  and the fantasy ones have no Foundry effect, so they're left to Calendaria's FXMaster effects, if its FXMaster
  option is on. So that a weather doesn't show twice, Sacadia asks you once to set those weathers' FXMaster effect to
  None in Calendaria. You can set each one again in Calendaria's Weather Editor. A weather you pick in **Map, Weather
  and Light** stands until the calendar's weather changes. A scene whose Calendaria settings turn weather effects off
  is left alone. The game setting **Calendaria's weather on the scene** turns it all off.
- The weather and the dark change no rolls. What fog and night do in a fight is yours to rule.

The same window keeps **versions of a map** to swap between in play (see *Maps, Traps and Zones*).

## Travel

The **Travel Ledger** runs Sacadia's travel rules (pp.283–297) a day at a time, on the scene the party travels.
Open it from a macro with `game.sacadia.travelLedger()` (The Breach has a **Travel Ledger** macro).

- **The journey:** the route (one drawn with the Indy Route module, on that scene), the party's token, the
  destination, how they travel, their pace, and their food and water.
- **Each day:** pick the road, the weather and the terrain, and the travel Check DC, then **Travel Day**. It
  works out the hexes and the supply eaten, moves the party along the route, and posts the day to chat. The
  world's clock moves on a day, for anything that keeps time by it (a calendar module, say). The day's weather
  follows the scene's weather effect when that changes (see Weather and light, above).
- **Terrain from the map:** you can paint the terrain onto the map once instead of choosing it each day. Turn on
  **City Building** in the system's settings, open its control in the scene tools and take the **Paint** tool (the
  bucket). In its palette choose **Terrain** and Hills, Forest, Jungle, Mountains or Swamp, then click a hex or drag
  across several. Where the map has terrain, the ledger reads it along the route: the party is slowed by the slowest
  terrain it enters that day, and stops at the edge of ground it has no day left for (p.285). The day's row shows
  what it read. Untick **Read the terrain from the map's hexes** to choose the day's terrain yourself.
- **With Indy Route,** the day's leg draws on the map, the party token rides it, and the leg stays on the map as a
  tile. Without it, the token moves to where the day ends.
- **Arriving:** the day that reaches the end of the route posts an **Arrived** card after the day's own, and
  the ledger shows the journey as over. Travel Day is switched off from then on, so nothing more is eaten or
  logged. Pick a **Scene on arrival** in the journey and the card names it, with a button for you that activates it.
- **Undo** and **Start Over** take days back, clock and all. The journey is kept on the scene, so it picks up where
  it left off.
- **Travel roles** (pp.288–292): the ledger lists the heroes your players own. Give each one a role for the day,
  and the Talent they roll it with (the book's Talents for the role come first in the list; any other may be
  chosen). Whoever helps names the hero they help. The roles stay from day to day until you change them.
  - **Ask for today's checks** sends each roll to the hero's player, on their own screen. You get the prompt for a
    hero whose player is away. The pace's advantage or disadvantage is on the roll already (p.291), and so is a
    helper's. Each total is logged in the ledger against the day's Check DC, with a tick or a cross. The cross
    by a logged check clears it, to roll it again.
  - **Role notes** are the choices the book gives once the DC is known (p.292): a hero stops what they were doing
    to give an ally a helping hand (their own role fails, the ally's check gains their Proficiency); a fire keeper
    spends Fire Points on an ally's check; a diviner's D20 takes the place of an ally's; and the party may eat
    double the day's supply for +1 on every check.
  - **Travel Day** counts it all. An observer or a scout adds a hex to the sightlines. A leader who meets the DC
    adds half their Proficiency to the others' checks. Foragers who succeed two days running save a food on the
    second. The day's card says how each role came out, and **Undo** gives the day's checks back.
  - The roles are rolled every day, which is this table's ruling: the book rolls them once for a journey (p.288).

## Shops

With the **Augur: Nexus** and **Augur: Fantasy** modules, a Nexus shop sells Sacadia's goods for Sacadia's coin.
In a place's dossier, choose **New Shop** and pick one of the system's eleven **Shop Types**: Outfitter,
Weaponsmith, Bowyer, Armorer, Tailor, Jeweler, Scribe, Crafter's Supplier, Cookware, Stable or Trader. Each is
stocked from the system's goods by Bargain Type (p.266), at the rulebook's prices.

- **Set Buys for to 50%** in the shop's Store Settings. A merchant pays half an item's price (p.266); Nexus's
  default is 75%.
- **Buying:** a player picks which of their characters pays and which receives the goods. The purse pays in gc
  and sc, goods stack with what the character already has, and each trade posts a note to chat.
- **Selling:** a shop buys goods, weapons and armor that have a price, but not what's equipped or lit.
- **Treasury:** Nexus labels it in gp. It counts hundreds of silver, so it reads as gc at the default 100
  silver to a gold.

## What you adjudicate

- **Movement:** any push, pull, knock-back, charge path, or "move up to your speed". The check that
  decides it is rolled for you; you move the tokens.
- **The battlefield:** Cover, Cornered, Obscured, Shadowed, Height, and Hidden (after a successful
  Sneak). Toggle them on tokens; the system applies their effects.
- **Height** is read from elevation wherever a token has one: an attacker standing 5ft or more above its target
  has Height for that attack, and one level with its target doesn't, whatever a zone says. Set a token's elevation
  on its HUD (right-click the token). On a map where every token stands at 0, Height is the condition: a
  high-ground zone or the toggle, and it gives nothing over a target that has it too. This is the table's reading
  (higher than the target's base, whatever its size) in place of p.254's "above the top of the head".
- **Zones:** moving them (drag the Region) and whether they were placed within range. You can delete
  a stray zone like any other Region.
- **Rend on NPCs:** a monster wearing no armor can't be rended. To let Rend reach one that wears
  armor, give it the armor as an equipped item. Its stat-block defenses already include that armor, so
  only the points rended off the item come off them.
- **Anything the card marks "GM applies":** Pull the Strand, and an Insane-table result chosen by
  Incredulous Will.

## If something looks wrong

- **A number is off:** every card lists the modifiers that applied and where each came from. Check
  the ability's dropdown settings (weapon family, chosen condition) and the token statuses (Raging,
  Steadied, Beast Form).
- **A turn effect didn't fire:** confirm the combat has started and a GM is connected.
- **Compendium changes:** items on actors are copies. When the system updates the compendiums, a sheet with
  out-of-date items says so in its header: press **Refresh**. To update every actor at once, use **Refresh compendium
  items** at the top of the Actors tab. Equipped and stored items, quantities, Rend, picks and named weapons are kept.
  An imported adventure is refreshed the same way, or import it again for fresh copies.
