# Changelog

## 0.3.20

Two follow-ups to the playtest of The Breach, both in the GM's ability editor.

- **A check for enemies only.** A check has a new **Who rolls** setting: *Everyone targeted*, or *Only enemies
  targeted*. For an ability that helps its user's allies and makes each enemy roll a check, target them all: the card
  names only the enemies, and the allies aren't asked to roll. With no enemy targeted, the card is open to whoever
  clicks. **Paste Stat Block** sets it when the check's sentence says "enemy" or "enemies" (but not "ally or enemy").
- **A check that only applies to some targets names only those.** Every creature targeted is now checked on its own,
  not just the first one. An ally targeted next to the enemy for Foe Transference is no longer asked to roll.
- **Siege engines of your own.** The ability editor has a **Crew** box on any ability that isn't a hero's own. Tick
  **Worked by a crew** and using the ability asks which hero works it and charges that hero, as The Breach's engines
  do. It starts at 1 AP and both arms; change the AP and the limbs there. Set the ability's own AP cost to 0. The GM
  Manual's Combats page says how.

## 0.3.19

The changes from the owner's playtest of The Breach. Import The Breach again after updating to get its new macros and
pages.

**In combat**

- **A drag on your own turn pays for the move.** The first 5ft is your 5 Foot Adjust; going further is a Move (1 AP, Legs),
  and each further Move Speed is another. Only a drag or the arrow keys count, and only for the creature whose turn it is.
  Ctrl+Z gives the feet back, and Undo on the turn log gives the AP back. Turn it off with the world setting **Charge Move
  for a drag**. Movement is now counted for every mover, a player's own drag included.
- **Height from elevation.** A token 5ft or more above its target has Height. On a map without elevation, the Height
  condition decides as before. **Climb** and **Drop** ask how far and set the token's elevation; a Drop past 5 × Finesse
  is a fall: Prone, and the rulebook's falling damage (p.245). Macros can use `game.sacadia.fall`.
- **Condition checks with disadvantage follow the book** (p.258): extra dice, and the lowest counts. Nothing fails
  without a roll.
- **Save cards name who rolls.** Only the creatures a save was used on can roll it, once each; the GM can roll for any of
  them.
- **Ask for a Check:** a GM button among the Token Controls (or `game.sacadia.askForCheck()`) posts a Trait Check card for
  the creatures targeted or selected, or the whole party, with a condition and damage on a failure.
- **An enemy's check DC is hidden from players,** on the Roll Save button and on the result. You still see it.
- **Basic reactions are offered** (Don't Leave, Reaction Attack, Ticket to Enter, Base Clobber, Grab) when an enemy's move
  opens them, and basic actions exhaust the limbs the book prints (pp.237–239).
- **Crossbow Charging** (p.184): each level of net advantage on the roll adds a dice type to the damage, up to 6. The roll
  prompt says what it adds.
- **Siege engines are paid for by their crew:** a player's hero, or the GM's pick, with a line in that hero's turn log.
- **Undo gives back more:** pool points, Lore Points, a once-per use and a spent Boost.
- **Smaller things:** the **Other** basic action asks what it is, its AP and the limbs it uses; an attack with nothing
  targeted says so; a Boost's hotbar macro arms it; a weapon's die steps show in the roll tooltip; players' hotbar macros
  are filed in a Players' Hotbar folder on your side.

**Travel**

- **Travel roles each day** (pp.288–292). The Travel Ledger lists the party with a role and a Talent each. **Ask for
  today's checks** posts one card and opens each hero's roll on their player's screen, with the pace's advantage or
  disadvantage and a helper's. Each role's result counts toward the day.
- **Terrain from the map.** With City Building's new Terrain on the hexes, the day is slowed by the slowest terrain the
  party enters, and stops at the edge of ground there is no day left for (p.285). A checkbox gives the choice back to you.
- **The day's weather follows the scene,** from Foundry's weather effect on it or from the Calendaria module, by the
  book's table (p.291). The ledger says where the weather came from, and a weather you pick there stands until it
  changes again.
- The day that ends the route posts an **Arrived** card naming the next scene.

**Maps and weather**

- **Map, Weather and Light** among the Token Controls (the cloud and moon) sets the scene's weather and its light in a
  click each: clear skies, fog, rain, a rain storm, snow, a blizzard or falling leaves, and day, dusk or night.
- **Versions of a map,** in the same window: keep the map as it stands under a name, change another, and swap between
  them in play. Tokens, notes and drawings stay where they are, and a door stays as open as it was.
- **Calendaria's weather on the scene.** With Calendaria, the active scene shows its weather with Foundry's own effect
  where there is one, and leaves the other weathers to Calendaria's FXMaster effects. Sacadia asks you once to turn off
  Calendaria's FXMaster effect for the weathers Foundry shows, so nothing shows twice. The world setting **Calendaria's
  weather on the scene** turns it off.

**City Building (preview)**

- **Terrain and a Paint tool:** pick a property and a value (a number can be a range), then click or drag over hexes.
- **Roads curve** through the points you click, keeping where in each hex you clicked. Shift-click goes through the hex's
  middle. Old roads draw as gentle curves.
- Its stats button and map tools show only on a scene with a hex map.

**The Breach**

- **The breach takes whoever stands on it down.** **Breach Chuni's Wall** lists the tokens on that stretch of wall with the
  falling damage for each, for you to change or clear; those left ticked drop to the ground, Prone. **Repair Chuni's
  Wall** puts back whoever fell and hasn't moved since, and heals the fall.
- **Pour Oil** marks its target Oil-soaked until fire burns it off, and **Ignite** asks for an oil-soaked target.
- The heroes show their Height from the start, the Wall Ballista has it, and the siege engines carry their crew.

**Fixed**

- **The Backstory boxes resize in Firefox.** Drag a box's bottom-right corner to make it taller; the sheet keeps that
  height for you, per character. In Firefox on Linux the tab's scrollbar lay over that corner.
- Undo no longer lowers AP to the maximum on a turn that began above it (Call of Fury).
- Two check cards showed a translation key instead of the Trait's name.
- A logged travel check's Roll button now leaves every player's chat, not just the roller's.

## 0.3.18

Fixes for The Breach, from a run through its demo walkthrough. Import The Breach again after updating to get them.

- **The wall only breaks for Wanabbul.** The **Breach Chuni's Wall** macro opened the wall for whichever token was selected,
  wherever it stood. It now works only with Wanabbul selected and within 5ft of the wall, and says why when it won't.
- **Players keep their heroes when you import again.** Importing The Breach over an earlier copy took away the ownership you
  had given them.
- **"A shape looms out of the mist…" shows on the wall top.** Only someone viewing the Ground level saw it, so the defenders
  never did.
- **No more false "items the compendiums have updated since" notice** about Manchuthara. The Oracle and the Sentinel both have
  a *Basic Combat Prowess*, and hers was compared with the wrong one. Refreshing an ability like that now takes the version
  from the character's own profession.
- **A missing marker at Chuni's Wall comes back.** A world closed while The Breach was being filed in Augur: Nexus could keep
  the site without its marker on the map. Importing again, or running the **Prologue** macro, now puts it right.
- **The demo walkthrough:** Selthimor jumps onto the tents, because the breach cuts him off from the hay; and *"The ground
  gives way!"* shows only when one move takes Wanabbul from clear of the grate until his middle is over it, though the trap
  springs as soon as he touches it.

## 0.3.17

City Building (still a preview): territories you can read, and the numbers on the map.

- **Faction borders show in City Building mode.** An organization's territory has a border in its color, with a dark line
  on the edge and a stronger fill, drawn over the hex grid. Where two territories meet, each keeps its own. A township's
  dashed outline still reads over them. (Territories need Augur: Nexus.)
- **Stats on the map.** A chart button, with the token tools and with the GM's City Building tools, shows what each hex is
  worth. The **Map Stats** panel it opens has two views:
  - **All stats:** a symbol and a number for arable cap, natural defense and trade access in the hex, and a city's Pop and
    food under its name. The GM also sees a township's Prosperity and complexity by its name.
  - **One stat:** pick it in the panel, and each hex is shaded by it, with its number large.

  The panel also says what each symbol and shade means. Everyone chooses for themselves, and the stats start out showing.
- **Players see these stats too,** on every hex that has any, as soon as you update. To keep a hex's numbers to yourself,
  click it and tick **Hide its stats from players**; that covers the cities in it as well.
- **Fixed:** the first value set on an empty hex saves in one step. It took two, and on a slow connection a quick second
  edit between them could undo the first.

## 0.3.16

A Prep Check for the GM, and a first look at City Building.

- **The Prep Check** reads a scene and lists what isn't ready to run, before the session or between fights. Open it on a
  scene from a macro with `game.sacadia.prepCheck()`. It only reads — it changes nothing — and flags: players with no
  character and tokens with no actor; heroes not on the players' side and enemies left Neutral (a Neutral creature is on
  neither side, so targeting and side-based traps skip it); attacks with no to-hit (they would roll at +0); and traps that
  roll a check but name no DC, or do nothing yet. Below the warnings it lists, as a heads-up, the abilities the GM runs by
  hand (the "Yours to run" side). **Scan again** after a fix, and **Copy for the Prep Tracker** puts the list on the
  clipboard. The GM Manual's *Combats* page documents it. The Breach's maps come up clean.
- **City Building (preview).** Hex maps for building settlements, off until you turn on **City Building** in the system's
  settings. The GM gets a City Building control that puts a hex overlay on a scene, even one with a square grid.
  The designer's rules aren't in yet: every value is the GM's to set, and any of them can be pinned.
  - **Hexes:** click one for its arable cap, natural defense and trade access.
  - **Buildings:** put a mine, a logging site or a city in a hex, with a name on the map, hidden from players if you like.
    Cities have Pop and food.
  - **Roads:** the road tool lays a dashed road from one building to another, through the hexes you click.
  - **Townships:** make one from a hex, paint its hexes on the map, and set its Prosperity and complexity. Only the GM sees
    their outlines.
  - **With Augur: Nexus,** an organization can own hexes, which fill with its color; a township can start from every hex it
    holds, and opens from its dossier; and a city can stand for one of Nexus's Locations. A Nexus older than 1.5.7 may
    lack the dossier actions and the Locations.
  - **It's kept on the scene.** Importing an adventure again replaces its maps, and any City Building on them goes too.

## 0.3.15

More from Augur: Nexus and Augur: Fantasy.

- **Nexus shops sell Sacadia's goods.** With Augur: Nexus and Augur: Fantasy, a shop's **Shop Type** can be one of eleven
  Sacadia kinds: Outfitter, Weaponsmith, Bowyer, Armorer, Tailor, Jeweler, Scribe, Crafter's Supplier, Cookware, Stable or
  Trader. Each is stocked from the system's goods by Bargain Type (p.266), at the rulebook's prices. A trade is paid from a
  character's purse in gc and sc, goods stack with the ones they have, and each trade posts a note to chat. A shop won't buy
  what's equipped, lit or unpriced. **Set a shop's Buys for to 50%:** a merchant pays half (p.266), and Nexus's default is
  75%.
- **The Breach files more in Nexus** (with one of Augur's premium modules): who holds and rules each city, the Tianqi's seat
  at Low Ballom and Ager's at Qianpo, the Tianqi's three orders (the Cult of Glyphs, the Goldwardens and the Redwardens),
  their war with Ager's Demons with each side's opinion of the other, Low Ballom and Kjerstwall trading through Tianqis, and
  Qianpo shown to players as unvisited. A world that filed The Breach before is offered the rest once, on opening; what's
  already in Nexus stays as it is.
- **The Travel Ledger moves the world's clock** a day for each travel day, for calendar modules and anything else that
  keeps time by it. Undo and Start Over move it back.
- **The Demo Walkthrough** has a new optional part, **Beyond the wall**: the Tianqi's dossier, a village made with Fantasy,
  a Sacadia shop in it, and a trade. The GM Manual has a **Shops** section.

## 0.3.14

Building your own enemies, combats and maps, without code.

- **Fix: the ability editor no longer breaks abilities.** Changing anything in it (an icon, an AP cost) saved only the
  fields it showed and reset the rest, and its lists swapped values they didn't have for others. 11 of The Breach's
  abilities and 136 in the compendiums were affected: Wanabbul's Stomp stopped knocking anyone Prone, Rending Bite lost the
  check that resists it, Trait Expertise stopped giving advantage. **If you edited an ability before this version,** open it
  and check it, or Refresh it from the compendium. Re-import The Breach for its demons.
- **The ability editor** has everything a demon uses, in plain words: **+ Attack**, **+ Check** and **+ Damage**; a stat
  block's printed to-hit; conditions and states (Prone), the check that resists one, or a choice made when it's used; half
  damage on a success; and **Limits** (once per turn, combat or rest, for each target, only below half Health). On a
  creature it leaves out what only characters use.
- **Paste Stat Block** builds abilities that work: to-hit, checks, conditions, areas, limits, limbs, size, creature type,
  Traits with their advantage, resistances, immunities and armor that can be rended. It reads a short form and most printed
  sentences. Afterwards it lists what the system runs and what's left for the GM. Before, pasted enemies attacked at +0, and
  only attacks were read.
- **Custom effects.** An ability can have effects **for its targets** (its Effects tab). When it's used, the GM gets a button
  to give each one to each target. Foundry's effect editor suggests what an effect can change, by name.
- **Traps and zones.** The **Sacadia Trap or Zone** Region behavior has a proper editor (it was four unlabeled boxes): who it
  affects, when, damage, a check and its DC, a condition, a status while inside, and **Only once**. It no longer needs an
  actor behind it.
- **NPC sheet:** the advantage each Trait's checks roll with, and **Immune to**. A speed of 0 stays 0 (editing a ballista
  gave it 30ft). The roll preview shows a creature's real Check DC (it always said 10).
- **The Sacadia GM Manual,** a new compendium for the GM: running the game, building an enemy, its abilities, custom effects,
  combats, maps with traps and zones, and reusing what you build. Open it from Game Settings or a sheet's ⋮ menu. Beside it,
  the **GM Prep Tracker** is a journal to copy and fill in: enemies, combats, maps, a session checklist.
- **The Breach:** a **What Runs Itself** page says, for each demon, what the system does and what the GM does. The demons use
  the new fields, so they're good ones to copy. Csenorras's Swallow is once for each target, as written.

## 0.3.13

- **The Breach sets up Augur: Nexus for you.** With the module active, importing the adventure files it there (before,
  you had to run the Prologue macro):
  - the Ardus Yauga as the Nexus scene (it asks before replacing one), with Chuni's Wall inside it, each with its own
    page and the GM Guide and handout pages about it linked;
  - each hero linked to the wall and to their own handout, and each demon to its actor and its GM Guide page;
  - four places from the rulebook: Low Ballom, Kjerstwall, Tianqis and Qianpo, beside the organizations, people and
    quest it already made.
  - The demons are hidden from the players in Nexus until you show them.
  - A world that had The Breach first is offered this once, when the GM next opens it. What's already filed is kept.
- **Fix:** with the free Augur: Nexus 1.5.9 or later, the Prologue macro stopped with an error before showing the map.
  Those versions make organizations, people, places and quests only with one of Augur's premium modules. Without one,
  the maps and pages are filed, with the characters' actors linked to them, and you're told what was left out. Import
  The Breach again to get the new macro.
- **Fix:** importing The Breach over an earlier copy no longer takes its maps out of Nexus. (Running the Prologue macro
  after that also filed everyone a second time. If yours did, delete the extra copies in Nexus.)

## 0.3.12

- **The Breach: a Demo Walkthrough.** A new GM Guide page tours the one-shot in nine parts, about an hour, for showing
  it to someone: the import, the prologue, the wall at night, a hero's sheet, the siege, Wanabbul's turn, the breach,
  the road south and the wrap-up. Each part says what to do and what to point out, marked by what Foundry does and
  what the Sacadia system adds.
- **The Breach's setup** now has the player's Character set in User Configuration (so they roll for their hero with
  nothing selected), what to do after updating the system, and how a crew member pays for a siege engine. The pacing
  notes say why the heroes can't resist Stomp or Grab.
- **The handouts:** Rousing Success is armed before the roll (the rulebook also allows it after; the GM applies that
  by hand for now), and Selthimor's Pained Bash reads +5 to-hit and 3D4+3, as it rolls.
- **The User Manual:** the GM chapter's "Compendium changes" describes Refresh (it still said to re-drag changed
  abilities), and the Welcome page lists the Heritages, Cultures and Adventures compendiums.

## 0.3.11

Rule fixes found by playing The Breach through with its pregens, dice forced, in a new scripted-fight test.

- **Trickshots add Wiles to the to-hit** (Sentinel, Trickshot: "Whenever you apply a Trickshot, add your Wiles score to
  your to-hit"). An attack that spends Trickshot points, itself or through a Boost riding it (Head Strike, Charging
  Strike …), adds the Sentinel's Wiles, and the card names it. With Skilled Warrior on the same attack, Wiles counts once.
- **Pained Bash is a skull, not a fist** (Thug). No weapon is bound to it, so Strong Fists no longer makes its dice D6s
  and Fist Mastery no longer adds +1: it rolls XD4 + Power. **Consecutive Threat** now joins it only with
  **Bloodthreat**, once that target has taken four hits in the turn.
- **Forceful Strike deals no damage** (Sentinel): it rolled the crossbow's.
- **Hits on one target are counted.** The per-target tally never got past 1, so what waits on "four hits on that
  target" or "three targets hit" never came: Biting Pankration, Bloodthreat, Exhaustive Rage, Covering Fire, Step and
  Stop.
- **Tests.** `sacadia.adventure.fight` plays The Breach beat by beat (the siege, the breach, a hero going down) and
  checks every number, and what the GM is shown. `npm run test:seats` runs it from two seats, a GM and a player in a
  browser each: what the player sees and can do, what stays with the GM, and what reaches creatures they don't own.
  Two tests that took the items they created by position now find them by type or catalog id, since Foundry v14 doesn't
  always return created documents in order: the Long Rest test, and Favored Style's Fontmade dropdown (the "flaky" one).
- Re-import The Breach, or use Refresh on the pregens' sheets, to get Consecutive Threat's change.

## 0.3.10

- **Readied slots are a limit** (p.180): more readied items than readied slots shows as "N over" by the counter. A new
  item goes into a bag when the readied slots are full and a bag has room, with a note saying so. Carrying more than
  readied and stored hold together is still Overburdened.
- **Specializations read like talents** on the Stats tab: in the talents' columns, the rank in the checkbox's square
  (gold once it has a rank), the name (click to roll), and the talent it specializes where a talent's Trait is. The
  pencil switches to editing them; adding one does too.
- **Talent checkboxes** sit level with their names, with room between.

## 0.3.9

Fixes from a design review of the character sheet.

- **The Story reads as written.** The Character tab's Story (and an NPC's notes) is formatted text now: The Breach's
  pregens showed their story as raw HTML (`<p><em>Fatebound, level 5…`). The pen opens the editor. A story typed
  as plain text keeps its paragraphs.
- **The Character tab keeps its place.** It jumped back to the top after every edit.
- **Keyboard.** Every control on the sheet can be reached with Tab and used with Enter or Space: the tabs, an
  ability's icon, a Trait's or talent's roll, a condition's − and +, the basic actions, the rests, the limbs. The
  focus returns to the control you used once the sheet has redrawn.
- **Abilities tab.**
  - The groups are in the order they're reached for in a fight: Active, Reactions & Boosts, Lore, Basic Actions &
    Reactions, then Passive (it sat second, ten cards between your actions and your reactions).
  - A group with nothing in it isn't shown (every non-Lore character had an empty Lore list).
  - Click a group's heading, or the Basic Actions heading, to fold it away. The sheet remembers, per character, in
    your browser.
  - "+ Ability" moved from its own row at the top to the foot of the tab, beside the Combat Skill Points.
- **One Kick.** The Basic Actions buttons for **Attack**, **Kick**, **Rend Armor** and **Help** now use your own
  ability of that name (they carry a d20): before, the button only spent the AP while the card of the same name
  rolled and spent it again. Attack asks which attack when you have several.
- **A defense that's been moved shows it.** A defense that conditions, a token state (Prone, Cover) or another
  creature's buff is changing is red (down) or green (up) in the header, and its tooltip has a **Conditions** line.
  On an NPC, whose boxes hold the stat block's numbers, what attacks roll against is beside the box ("16 → 14").
- **Easier to read.**
  - One scale of six type sizes on the sheet in place of thirty-three, and nothing below 11px (the limb labels were
    8px; they're in sentence case now so they fit).
  - Secondary text is a step lighter, and the olive, dark-gold and red used for small text have lighter versions that
    pass 4.5:1 on a panel. A condition's − and +, its d20 and a talent's Trait tag are no longer faded out.
- **Easier to hit.** A condition's − and +, a talent's checkbox and every row's icons are 24px targets. An inventory
  row's edit, sell and delete sit in a column of fixed width, so the slot counts line up, and they're always shown on
  a touch screen (they appeared on hover only).
- **A sheet can't be squeezed until it breaks.** An actor sheet stops narrowing at 690px (it opens at 720): below
  that the tabs ran off their bar and the header's Health line ran into AP, Reaction and Lore.

## 0.3.8

- **Personal goods** (rulebook pp.197–212), in three new compendiums in the Equipment folder, a folder per table:
  - **Personal Goods:** clothing and its add-ons, crafting kits and ingredients, illumination, mounts and vehicles,
    stored and readied baggage, climbing, first aid, locks, navigation, holy and literary tools, travel gear, and weapon
    and armor kits (126 items).
  - **Trinkets:** the full table now, with prices: the baubles, the 14 kinds of jewelry and the 9 runes (37).
  - **Home Goods:** property, trade goods and furnishings (90).
  - Each carries its rules and its properties' rules (Worn, Winter, Shoes …), its Item Slots and its price, in gold or
    **silver** (a Candle is 1sc, priced right at any silver rate).
- **On the sheet:**
  - **Buy** an item by dropping it from a compendium on the purse: its price is paid, or you're told you can't afford it.
  - **Bags and baggage give slots:** a backpack, handbag, jar, pot, chest or pouch gives stored slots (only the largest
    backpack, and one chest, box or pouch); a bandolier, holster, vial, dagger belt or pocket gives readied slots.
  - **Light:** a torch, candle or lantern lights on its row, and the character's tokens give off its light. A lantern
    burns oil, takes a diffuser, hood or black lens, and a lit torch hits for Fire. Every rest puts the lights out (a
    candle or torch burns out). Chickenglitter Dye glows until a Nightly Rest.
  - **Use** a consumable (a Healing Date, Bandages, an oil, Rations …): one is used up, with its card.
  - **Jewelry** gives 1X Advantage against its condition. **Runes** change the defenses as chosen on their sheet, one
    active at a time, worn with armor.
  - The **Brass Horn** (Advantage on Initiative), **Gold Wings** (+5ft with Sandals) and the **Sage Smudge** (against
    melee attacks) work too.
- **The Long Rest uses them:** an Offering counts at its price toward its Advantage (the Holy Tools' Offering is 100gc),
  Pray for Guidance looks for a Holy Symbol, and **Shop for Bargains** rolls the actual items on deal, linked on the
  card with their bargain prices.
- **Gear sheets** show the coin, the Item Slots and the slots a bag gives. Item links on chat cards are readable on the
  dark cards.
- **The Breach:** the pregens' torches light their tokens on the night scene.

- **The three rests** (rulebook p.235), in the header as **Quick · Fitful · Long**:
  - **Quick Rest:** as before (it was "Short Rest").
  - **Fitful Rest** (a night): what "Long Rest" did before (full Health, pools, Rend), except Lore, which the rulebook
    refills "at the end of every Long Rest" (p.168).
  - **Long Rest** (a week or more of downtime) is new: a window to plan a Long Rest Action for each week, then one card
    with every week's result, a Fitful Rest, and Lore refilled.
- **Long Rest Actions** (pp.263–266), resolved by the rules:
  - **Earn Money:** odd jobs pay by Proficiency (10–250gc), or an inherited business pays (the Shrimp Trawler, the
    Restaurant of Forever Stew by its rarity, a Ministry, the Cheese Boat, the Red Herring Tavern; Suan of the Family
    triples odd jobs).
  - **Acquire Influence:** +1 with a group, at most 2 a Long Rest.
  - **Make an Offering:** expends an Offering and rolls 1D20 at a level of Advantage per Religion rank, 100gc offered and
    week given; a natural 20 gains a Lore point.
  - **Pray for Guidance:** a Religion Check against 20, once answered.
  - **Shop for Bargains:** rolls the Bargain Sale and Bargain Buy and the Economy: Bargaining Checks for each.
  - **Train:** removes an ability, talent or specialization rank (not one another ability needs), its points back.
  - **Investigate a Lead, Harvest, Craft** and anything else go on the card for the GM. The window shows where the book's
    limits stop a week counting.
- **Money:** a purse of gold and silver coins on the Inventory tab, with each profession's starting gold, change both
  ways, prices on items (armor now carries its price too), and **Sell** for half the price (p.266). How many silver make
  a gold is a world setting (default 100): the rulebook never says.
- **Influence:** a list on the Character tab, gained in downtime and **Spent** while the group is present (take action,
  a hint about a lead, get a thing).
- **User Manual:** a new **Downtime and Money** page.

- **Heritage, ancestry and culture are built in** (rulebook Chapters II–III). On the Character tab, under Identity:
  - **Heritage:** its HP at Level 1 is now added to Max HP for you, and its abilities are added to the sheet. A
    Daemonai chooses Intuit or Speak, and a Fontborne Lightly or Heavily Warped.
  - **Ancestry:** chosen from a list of your Heritage's ancestries. It sets the Heritage and adds its abilities. A
    Hulinari's ancestry is their form, and sets their Hulinari Warrior form.
  - **Culture:** one of the five starter cultures. Its Binding Laws and Customs show on the tab, and its cultural talent
    and language are added. A talent's specialized-talent rank (Heibrim Lore's Religion: Demon Lore) goes on the Stats
    tab, needing no general talent. The Cunei choose their subculture and talent.
  - What they grant is taken back when they change. An ancestry or culture can also be dragged onto the sheet.
  - **Prerequisites** now check culture, subculture, ancestry and Heritage ("Tianqi Oracle", "Black Cunei Subculture",
    "Withered Human Ancestry").
  - **A table's own:** a Culture or Ancestry item made in the world (or on the sheet) is offered too, with its laws,
    options and the abilities it grants.
- **New compendiums,** in a Heritage & Culture folder:
  - **Heritages & Ancestries:** the six heritages' abilities and the 14 global ancestries (the three Hulinari forms included),
    with their abilities.
  - **Cultures:** the Myrgha, Cunei Myrgha, Olganyar, Tianqi and Kishai. Each has its culture item, talents and language,
    unique ancestries, cultural abilities, and inheritance: 80 businesses, crafts, rituals, relics and craft ingredients.
  - **Cultures of the Ardus Yauga** (journal): the chapter's opening with the map, and each culture's history, Cultural
    Tapestry, Ways and Inheritance, linked to the items.
- **Automated where the rules allow:**
  - Max HP: Strong Constitution and Brutish Constitution. Move Speed: Brutish Figure.
  - Damage resistance: Elemental Resistance (Proficiency against the element picked on its card) and Stoneskin.
  - Hulinari forms: their Check Expertise; With All Haste and With Cunning's Finesse or Wiles to-hit and damage; With
    Force's die.
  - Tianqi: Dying Strength, Ambushed Resiliency, and Anemic Tolerance (Hemorrhage a die smaller).
  - Cunei: Perfect Polishing, On-the-Fly Restoration, Meditative Will, and Farmer's Eye (+2 to Wilderness checks).
  - Inheritance: the Red Glyph of Armor's +1. Inherited armor and weapons are real armor and weapons (Just A Good Suit
    of Armor, Goldweave Blade, the Grass Pole …).
- **Characters from earlier versions:** a culture or ancestry typed in shows "as written" until one is chosen. Heritage
  HP typed into Max HP adjustment is taken back out once, when the GM loads the world (a notice says whose).
- **The Breach:** the pregens hold the Tianqi culture item and their ancestries, with what those grant. Their laws are
  on the Character tab rather than in their Story. Selthimor's Water resistance comes from his Elemental Resistance.
  The adventure's own copies of the Tianqi abilities are gone: they're in the Cultures compendium.

- **The Travel Ledger: Sacadia's travel rules, a day at a time** (rulebook pp.283–297). A GM window for the party's
  journey on a scene, opened with `game.sacadia.travelLedger()`.
  - **The journey:** the route, the party's token, the destination, how they travel, their pace, and their food and water.
  - **Each day:** pick the road, the weather, the terrain and the travel Check DC, then **Travel Day**:
    - **Distance:** the hexes for the method of travel on that road, one more pushing it or one fewer going slowly, and
      one to three fewer each for bad weather and hard terrain. At 0 the party is stuck; a laden wagon or cart goes at
      half speed.
    - **Supply:** the party eats 1 food and 1 water a day, each set of mounts as much again, one more pushing it, and
      no water along fresh water.
    - **Chat:** the day posts a card with the distance, the supply left, the sightlines, the Check DC and the hexes still
      ahead.
  - **With the Indy Route module,** the day's leg draws on the map, the party token rides it, and the leg stays on the
    map as a tile. Without it, the token moves to where the day ends.
  - **Undo** and **Start Over** take days back. The journey is kept on the scene.
- **The Breach's prologue, reworked:**
  - **The road isn't scripted:** the Travel Ledger walks the party to the wall from Tianqis, on foot, with a token of
    its own and 3 food and 2 water. They'll need to buy more on the way.
  - **Augur: Nexus:** the **Prologue: The Ardus Yauga** macro files the area there, through Nexus's API:
    - the map as the world's Nexus scene (it asks before replacing one);
    - the battle map inside it, behind the Chuni's Wall site;
    - two organizations, the Tianqi and Ager's Demons, with the rulebook's lore;
    - their people: the demons, linked to their actors and led by Ager, the Cannibal King; and the heroes as player
      characters under their Monarch;
    - the quest **Man the Wall**: hold the gate, raise the alarm, kill the demon.

    Running it again only adds what's missing.
  - **Fix:** in 0.3.7 the road's line stayed on screen over the battle map. Indy Route draws over the canvas, not the
    scene, so nothing the adventure plays is left up now; the ledger's days stay on the map as tiles.
  - **Fix:** the Tianqi port is **Tianqis**. 0.3.7 misread the map as "Tianois".

## 0.3.7

- **The Breach: a prologue on the world map.** A new scene, **The Ardus Yauga**, is the rulebook's world map (v1.2 p.25),
  for an optional opening before the fight. A **Prologue: The Road to the Wall** macro shows it to everyone, and the
  GM Guide's new **Prologue** page has a read-aloud and the steps. It works without modules. With these two, it also
  shows them off:
  - **Indy Route:** the road from Tianois north past Valli Falls and Low Ballom to Chuni's Wall plays as an animated
    route, with Selthimor riding it. A second route, *Smoke Along the Wall*, sends the alarm west from fort to fort. The
    macro offers to add Sacadia's land travel speeds (on foot, light mount, wagon, heavy cart and mount relay, by road
    type; rulebook p.286) to Indy Route's travel modes, so the road's tooltip gives the days it takes.
  - **Augur: Nexus:** the macro makes Chuni's Wall a site on the map, through Nexus's API. Clicking the site steps
    everyone into the battle map, and Nexus's Back tool returns to the map. If the world has no Nexus scene yet, the
    map becomes it.

  The map has no scale in the rulebook. The scene takes about 1 km per pixel of the rulebook's copy, which makes the
  road about 140 km, or 35 travel hexes. The GM Guide says so and how to change it.

## 0.3.6

Every choice an ability makes when you take it is now made on that ability's row on the Abilities tab, not elsewhere on
the sheet.

- **Sentinel.**
  - **Favored Enemy:** choose the type in its dropdown (Humanoid isn't offered). **I Favor All Enemies** and **Favored
    Mastery** each add a type in their own dropdowns. The Abilities tab's Favored Enemies box is gone.
  - **Favored Mastery** has a second dropdown, "½ Wiles vs": the one favored type its to-hit and damage bonus applies
    against. Before, it applied against every favored type.
  - **Bigger Stones**, taken twice, is two copies of the ability, each with its own weapon, and each costs its CSP. Two
    copies on different weapons step each weapon's die once. Before, the counts were in a box on the Abilities tab.
  - **Favored Style:** when you favor Fontmade, a "Fontmade" dropdown chooses the element you resist, and you resist it
    by your Proficiency. Before, Fontmade's option did nothing.
  - **Sling Mastery:** its condition is a dropdown. Your Check DC is 1 higher when you give a target that condition, by
    a save or by their Trait Checks. Before, only its +1 to-hit with slings applied.
- **Fatebound: Fated Strike** chooses your divine weapon, from your melee weapons. Its +Fate now applies only to attacks
  with that weapon. Before, it applied to every melee attack. The Inventory's Signature toggle is gone; a "Divine
  weapon" chip marks the weapon.
- **Bladedancer: Named Weapons.** Sharp Weapon, Jagged Blade, Exploding Weapon, Tricky Boy and Weapon Tail each choose
  the versatile weapon they name. **The Vengeance** chooses its weapon beside its enemy. Before, a weapon's own sheet
  chose its name. The Inventory marks a named weapon with its name.
- **Existing characters** come along on the GM's next load:
  - the abilities above are refreshed from the compendium, so they have their dropdowns;
  - a Sentinel's old Favored Enemy and Bigger Stones settings move onto the abilities, and the second Bigger Stones copy
    is added;
  - a Fatebound with no divine weapon marked, who owns one melee weapon, has it marked.
- **Ability picks read like the card's other facts:** a pin (a star for a weapon), the choice in gold, and a caret.
  Before, the pick was a full-size dropdown. One not yet chosen says "— choose —" in red.

## 0.3.5

- **"Affecting you now" covers everything on you.** On the Conditions tab, each state on your token (Prone, Height …)
  is its own row saying what it does, and each buff another creature gave you has a row with who gave it and how it
  ends ("From Manchuthara · consumed on attack"). Buffs moved here from the Abilities tab's turn panel, and the tab's
  count includes them. Rows are tinted by kind: debuffs red, buffs green, and the rest parchment. That covers Height,
  whose advantage depends on where your target stands, and Madness.
- **"On your next attack."** The Abilities tab's Armed Boosts tray is renamed. It also shows buffs banked for your next
  attack, such as Critical Strike's advantage, with what each adds.
- **Marks are named by their ability** in the turn panel ("Targeted Foe → Goblin"), not by their internal key.
- **The roll prompt's modifiers read as a ledger:** the value at the left, its source right-aligned, a dotted leader
  between.
- **Fix:** a talent's specializations sit two to a row, so their names have room. They had been squeezed to about one
  character wide.

## 0.3.4

- **The roll prompt shows its modifiers.** Before you roll a Trait, talent or specialty check, or an attack, the prompt
  lists what's already on the roll, each with its source: "+2 · Courage", "+3 · Proficiency", "1× Disadv · Frenzy 1",
  a Trait-check bonus by the effect or ability that gives it, an Informative Scroll, a pending Fumble, Untrained, a
  specialty's rank. Its summary counts them ("Rolls 2d20, keeps the lowest, +5"). For an attack, what depends on the
  target (cover, height, marks) is still added when it rolls, as the prompt says. A check's chat card names the same
  sources.
- **Conditions tab.** The condition tracker moved off the Stats tab onto its own tab, after Abilities. It opens with
  what's affecting the creature now: each held condition with its level and what that level does (click the name to
  roll against it), and the states on its token (Prone, Steadied …). The tab's label counts them, so it shows from any
  tab.
- **Fix:** the section headings on the Stats and Character tabs went back to small capitals. 0.3.3 left them as large
  headlines.

## 0.3.3

- **Consistent Roll** (p.237). When you use an ability that makes an attack roll, the prompt offers extra AP for 1X
  advantage each, up to the AP you have left after its cost. The extra AP is paid with the action and logged with it,
  and the card's to-hit line names it ("2× Adv · Consistent Roll"). That makes the crossbow Sentinel's features work as
  written: Crossbow Mastery's "4 AP or more in a consistent attack", Boltshot's "at least 2 AP" and Bowling Bolt's "6×
  advantage". Before, the advantage prompt gave advantage without charging AP.
- **Abilities tab redesign.**
  - **The turn panel** reads like the header: AP and pools as big numbers (pools edit in place), and Cover without a
    box. The seven limbs are glyph tiles (hands, body, mind, focus, legs, reaction) that turn red when spent.
  - **Basic actions** are grouped into Move, Offense and Utility. Nearly all cost 1 AP, so only the Boosts are marked
    (5-Foot Adjust, Hurdle), and each one's tooltip gives its cost, the limbs it uses and the book's rule.
  - **Ability cards:** the kind of action is a word (Action, Reaction…), the one boxed chip is a cost you spend (1 Call,
    Lore, Madness), and the facts read plainly with small glyphs ("vs TD · 5 ft · Spear", the full defense in the
    tooltip). Passive abilities show the first two lines of what they do. Group headings count their abilities.
  - Foundry's plain white weapon and armor glyphs are tinted gold, on the Abilities and Inventory tabs.
- **Prompts.** Every prompt the system opens is in the sheet's look (umber, a display-face title, the button Enter
  presses in gold), sized to fit.
  - **Attack and check prompt:** a header with what you're rolling, an Advantage stepper ("Normal", "1× Advantage",
    "2× Disadvantage"), the Consistent Roll as AP bolts to click, and a live line of what will be rolled and its cost
    ("Rolls 3d20, keeps the highest · 2 AP"). One Roll button; Enter rolls and the arrow keys step the advantage.
  - The prompts' own styles (the resist form, the research list…) had never applied, since dialogs open outside the
    sheet; they do now.

## 0.3.2

- **A richer sheet header, the same height.** The nine equal tiles are now in tiers:
  - **Defenses:** the five are one framed plate, with larger numbers, since they're what attacks roll against.
  - **Prof, DC and Speed:** an open ledger, with no boxes and smaller numbers.
  - **Health:** the current value is the big number, with the maximum small beside it. Faint ticks on the bar mark
    half and a quarter, where it turns amber and red.
  - **AP, reactions and Lore** sit above the ledger in the same columns. AP pips are bolts (like the AP badge on ability
    icons), reactions are round pips, and Lore moved up from the tiles, since it's a resource you spend.
  - **Madness**, when it's in play, sits at the end of the Health line: a brain glyph and six pips.
  - The build line reads like a book's running head: "Soldier **5** ◆ Level **5** ◆ Medium", in the display face with
    the numbers in gold.
  - **Initiative** is the name row's one outlined button, and the rests are quiet links. The portrait has the icons'
    bronze edge and gold ring.

## 0.3.1

- **Fix:** in The Breach, the defenders on the wall top can now see past the wall to the ground below. Before, the
  wall they stood on hid everything below them, except from right above the gate. Foundry v14 checks a sightline
  between Scene Levels against each level's walls wherever the line passes through that level's heights, and the
  Ground level reached up to 40ft. It now ends at 5ft, so ground walls only count where a sightline from the wall top
  drops below head height. Re-import The Breach from its compendium to get the fix.
- **Docs:** The Breach's player handout points to the laws in the *Story* on the sheet's Character tab (it was the
  Biography tab before 0.3.0).

## 0.3.0

- **Character sheet redesign.**
  - **Header:** it now says who the sheet is for. The portrait fills the header's height, and under the name a single
    line sums up the build (professions, level, size, resistances). Health has a bar that turns amber at half and red at
    a quarter, beside the AP and reaction pips, and the defenses and derived numbers sit in one row of tiles.
  - **Character tab** (was Biography): a character's build lives here now, under **Build** (professions and their
    levels, level, size, Max HP adjustment, resistances), with **Identity** and **Background**.
  - **Look:** one small-caps label style, values in parchment, and gold kept for what matters. Fields have no boxes until
    you hover or type. The system ships the Alegreya typeface, so every player sees the same one.
  - **Abilities:** denser cards. The icon (the Use button) is larger and carries the AP cost; edit and delete show on
    hover.
  - **Inventory:** two-line rows, the name and then what it does. A hand or a box shows whether an item is readied or
    stored, with its slots, and the counters read Readied and Stored.
  - **Fixes:** the Effects tabs showed `EFFECT.TabDuration`; the inventory overflowed the window at its default width;
    talent specializations and the "Roll Save to Negate" row had lost their styling; the Trait roll tooltip read
    "Roll {label}". The narrative size field is now **Stature**, so it isn't confused with Size.
- **Chat cards.** Everything the system posts now matches the ability card.
  - **Checks:** Trait, talent and specialty checks show the Trait's icon, the advantage they rolled at, the dice, and a
    chip for each part of the total (Power +2 · Proficiency +3 · Fumbled −2).
  - **Saves and condition checks:** one row per die (the roll, what was added, the total), marked passed or failed, and
    the result as a banner. A save names the creature that imposed it.
  - **Initiative**, from the sheet or the Combat Tracker, is a check card. A hidden combatant's roll stays GM-only.
  - **Rests** list what they recovered (Health, HP pools spent, conditions cleared, Rend, pools, Lore, Slightly Cracked
    dice). Save prompts and notices are slim dark notes. An item rolled from a hotbar macro shows as a card, and the
    last plain rolls (critical and on-kill temp HP, Death Mastery, Mind Map, Moonstone Earrings, zone damage) are
    titled cards.
  - **GM-only whispers** sit on a darker panel, with the button the system chose in gold.
- **Trait icons:** Power, Finesse, Wiles, Courage and Fate have pixel-art icons in the ability icons' style. They're on
  the Stats tab, where clicking one rolls the check, and on check, save and initiative cards. The icon generator has a
  `traits` group (src/generate-icons.mjs).
- **User manual:** *Building a Character* follows the new layout.

## 0.2.2

- **Initiative button:** character and NPC sheets have an **Initiative** button in the header. It rolls a Courage or
  Finesse Check, whichever is better (p.233), and adds the creature's token to the combat first if it isn't in it yet.
  With no combat running, a GM's button starts one on the viewed scene, and a player is told there's no combat. A
  creature that has already rolled keeps its number; the GM rerolls from the Combat Tracker. The manual's *Taking
  Your Turn* and GM pages explain it.
- **The Breach fixes.** Re-import The Breach from its compendium to get them. Importing again overwrites your imported
  copy.
  - **Stairs:** they work in both directions. The level change now happens at the foot of the stairs, so a hero walking
    down lands on the ground there instead of inside the wall. The stairs are railed on the Wall Top and solid on the
    Ground.
  - **Gate:** the wall top over the front gate no longer glows blue. The glyphs' light can't reach into the gate
    passage under the walkway anymore.
  - **"A shape looms out of the mist…"** now shows the first time the demon walks out of the fog. A bug in Foundry
    14.364's Display Scrolling Text "once" option stopped it, so a Toggle Behavior switches the text off instead.
  - **Initiative:** the GM pages explain how to roll initiative instead of using the preset turn order: Reset
    Initiative (the ⋮ menu at the top of the Combat Tracker), then Roll All, or each player's Initiative button.

## 0.2.1

- **Ability icons:** every ability, profession feature and basic action in the compendiums has its own icon (978 in
  all), in one pixel-art style with an identical gold frame, set in Sacadia's Bronze Age. They're 256 px WebP, so the
  whole set is about 28 MB. Items characters already own get their new icon through the compendium refresh the system
  offers after an update. `npm run icons`
  generates icons (src/generate-icons.mjs; needs a Gemini API key).
- **Adventure: The Breach.** Connor Brashar's level-5 one-shot on Chuni's Wall, converted to v1.2, in a new
  **Adventures** compendium (import it from the compendium). It includes:
  - the battle map as a two-level scene built on Foundry v14's Scene Levels: the Ground and the Wall Top, 40ft up. It has
    walls and line of sight (the wall blocks the view from the ground, while the wall top sees everything), stairs and
    jump-down spots that move tokens between the levels, a locked front gate, tokens and map pins;
  - a night setting: blue Tianqi glyph lights along the wall, torches and lanterns, fog over the Upper Heibrim that the
    wall holds back, a smoky haze around Wanabbul, and scrolling text when he looms out of the mist or the pit gives way;
  - the fight staged in the Combat Tracker in the one-shot's turn order;
  - a **Breach Chuni's Wall** macro that opens a hole as wide as the demon and cuts the wall top in two;
  - four pregenerated Tianqi wall guards built as rules-legal level-5 characters;
  - Wanabbul the Vast and three optional demons (with Csenorras's split swarms and the Weaverspools);
  - player-owned ballistas and oil barrels to crew;
  - a pit trap that springs on its own, and a wall walkway that gives defenders Height;
  - a GM guide (with conversion notes), player handouts, and the Tianqi cultural abilities and inheritance.
- **NPC Move Speed:** NPCs have a Speed field, and Paste Stat Block reads `Speed` / `Move`.
- **Tests:** `QUENCH_SCREENSHOTS=<dir>` lets the in-Foundry tests save screenshots.
- **Fixes:**
  - The second pick of Bigger Stones now counts toward Combat Skill Points spent.
  - Heavy weapons carry the `heavy` trait, so Heavy Weapons Mastery applies to them.

## 0.2.0

The first full release, for Foundry VTT v14.

- **Rules:** Sacadia's Art of War v1.2, with the Prestige Professions addendum (Magus and Witch) and the Lore
  abilities.
- **Rulings:** the designer's rulings of 2026-10-03 are built in:
  - Rend never reduces DR, can rend shields, and can't rend a creature wearing no armor.
  - Conditions you give yourself stack onto the levels you already have.
  - Surrounded Brute ignores Surrounded, and Tripped Up is a Finesse Check.
  - Coordinated Flock doubles your Clouded Foe cloud, and Greater Glaring grows faster while you stay still.
- **Combat automation:** attacks, Trait Checks, conditions, Focus, zones, Swarm clouds and turn upkeep. The GM's
  client applies them.
- **Compendium refresh:** owned items update from the compendiums when the system updates.
- **Tests:** unit tests, plus in-Foundry tests that use every ability and render every sheet.
