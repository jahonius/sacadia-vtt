# Demo Walkthrough

A guided tour of The Breach for showing the one-shot to someone: what Foundry does with it, and what the Sacadia system adds. It runs a little over an hour with everything in it; the optional parts are marked. It isn't a full playthrough. Each part shows a few turns, then skips ahead.

Each part has what to **do** and what to **point out**. *Foundry* marks what any Foundry game has; *Sacadia* marks what this system adds.

## Before you start (10 minutes, beforehand)

- **Update** the Sacadia system from Foundry's setup screen, then import The Breach from the **Adventures** compendium. Import it again if you imported it before updating.
- **Players:** give each player a hero and make it their character (steps 3–4 of {{page:gm/overview}}). Showing it alone? Make a player user for yourself and open a private browser window logged in as them: half the demo is how the two views differ.
- **The prologue** needs the **Indy Route** and **Augur: Nexus** modules enabled. Without them, skip part 2. Part 9 also needs **Augur: Fantasy**.
- **Turn the volume up** and pick a **Combat Theme** in the Combat Tracker's settings, for the sound at each turn.

## 1. The import (2 minutes)

**Do:** open the **Adventures** compendium, open **The Breach** and show its contents, then open the **Actors**, **Scenes** and **Journal** tabs to show what the import added, each in a **The Breach** folder.

**Point out:**

- *Foundry:* an Adventure is one click: two scenes, sixteen actors, two journals with linked pages, macros, a roll table, and a combat ready in the tracker.
- *Sacadia:* the four heroes are rules-legal level-5 characters built from the system's own compendiums, so every ability on their sheets is the real one and works. {{page:gm/conversion-notes}} lists what changed from the 2024 one-shot.

## 2. The road to the wall (10 minutes, optional)

**Do:** follow {{page:gm/prologue}}:

1. Run the **Prologue: The Ardus Yauga** macro. Everyone is taken to the rulebook's world map.
2. Open the **Nexus** tab and show the tree: the Ardus Yauga, with Chuni's Wall inside it. Open the wall to show its guards and its journal pages. With one of Augur's premium modules, also show the Tianqi and Ager's Demons, their people and cities, and the quest (part 9 goes further).
3. Run the **Travel Ledger** macro. Travel a day or two: the leg draws in red, the party token rides it, and the day posts to chat.
4. Play **Smoke Along the Wall** in Indy Route's Route Manager: the alarm running from fort to fort.
5. Click the **Chuni's Wall** site to step everyone into the battle map.

**Point out:**

- *Foundry modules:* Indy Route draws routes for everyone at once; Augur: Nexus files a campaign as maps inside maps. Importing the adventure filed all of this.
- *Sacadia:* the Travel Ledger is the rulebook's travel rules (pp.283–297): hexes by method and road, slowed by weather and terrain, and the food and water eaten. **Undo** takes a day back.

## 3. The wall at night (5 minutes)

**Do:** with {{scene:chunis-wall}} active, zoom out over the whole map. Switch between the **Wall Top** and **Ground** levels (top left of the canvas). Hover a map pin, then click one to open its page. Draw from {{table:which-demon}} and show that its result is the demon's actor. Read {{page:players/demonology}} aloud.

**Point out:**

- *Foundry:* **Scene Levels**: the wall top 40ft up and the ground are two levels of one scene, each with its own walls. The defenders stand on the wall top.
- *Foundry:* **lighting and vision**: night, with glyphs glowing on the wall, torches and lanterns, and mist north of the wall that a Region keeps off the camp. Players see only what their hero can see. Show it in the player window.
- *Sacadia:* the **Wall Top** Region gives every defender **Height** (1X advantage on attacks), shown on their tokens, and takes it away when they step off.

## 4. A hero's sheet (5 minutes)

**Do:** open Manchuthara's sheet. Walk the header, then the **Abilities**, **Inventory** and **Character** tabs. On the Inventory tab, light a torch (she has no flint and tinder, so confirm the prompt: another flame will do).

**Point out:**

- *Sacadia:*
  - **The header:** the five defenses, Health, AP as bolts, the reaction pip and the Lore Point.
  - **The Abilities tab:** the turn panel (AP, pools, the seven limbs as tiles that turn red when spent), the basic actions, and every ability as a card. Click an ability's name for its full rules text; hover its icon to see what it will roll.
  - **The Character tab:** the Tianqi's Binding Laws, from her culture.
  - **The torch** lights her token on the map, for everyone.

## 5. The siege (15 minutes)

**Do:** press **Start Combat**. The order is already set: the four heroes, then Wanabbul. On each turn, open that hero's sheet (or have the player do it).

1. **Selthimor aims the Wall Ballista:** target Wanabbul, open the ballista's sheet and use **Aim the Ballista**. A prompt asks who crews it, with Selthimor offered because it's his turn: press **Crew it**.
2. **Chunrudar fires it:** **Fire the Ballista**, crewed by Chunrudar. Press **Apply** on your private note to deal the damage. Each step took 1 AP and both arms from the hero who crewed it: look at their Abilities tab.
3. **Honnasusara:** use **Call of Fury** on Manchuthara and give her 2 AP.
4. **Manchuthara**, now with 5 AP: on her Abilities tab, arm **Head Strike**, then use the **Crossbow Attack** on Wanabbul. In the prompt, click four of the AP bolts: one roll at 4X advantage, plus Height.
5. **Wanabbul's turn:** drag him 20ft south in one move. As he leaves the mist, everyone sees *"A shape looms out of the mist…"*. (Shorter moves don't show it.)
6. **Skip ahead** a round or two, moving him 20ft each turn, until he's within 30ft of Chunrudar. Then **Chunrudar** targets him and uses **Lucky Break**: a check card appears in chat, naming Wanabbul. Press **Roll Save** on it: the roll is his. If he fails, a Fumble icon with its level appears on his token. Chunrudar then starts **Targeted Foe** on him.

**Point out:**

- *Sacadia:* the attack prompt: the advantage stepper, the AP bolts for a Consistent Roll, and a live line of what will be rolled and what it costs.
- *Sacadia:* the card names every modifier and where it came from: Proficiency, Finesse, the Trickshot's Wiles, Height, the Consistent Roll, the crossbow's Charging (five dice types at 5X advantage: 1D8 becomes 3D8), Boltshot and Pullback's dice, Favoritism against a demon.
- *Sacadia:* **Crossbow Mastery**: at 4 AP or more from Height the shot hits whatever the dice say. Her damage applies on its own, while the ballista's waited for your button.
- *Sacadia:* the Fumble Chunrudar gave is spent on Wanabbul's next roll, and his next card shows it.
- *Foundry + Sacadia:* the public card says only **Hit** or **Miss**. The comparison (for example "27 vs TD 19") and the damage buttons are in the GM's private note. Show the player window: neither is there.

## 6. Wanabbul's turn (5 minutes)

**Do:** move Wanabbul to the foot of the wall, target a defender and use **Punch** (15ft reach). If Honnasusara stands within 5ft of that defender, a **Sacrifice** button appears on your private note: press it.

**Point out:**

- *Sacadia:* the demon's damage waits for the GM. **Apply**, **No DR** and **Undo** set Health to an exact value, so any order of clicks is safe.
- *Sacadia:* reactions that come after the roll (Sacrifice, Block, Drunken Fisticuff …) are offered as buttons on the GM's note, labelled with who can use them.

## 7. The breach (10 minutes)

**Do:**

1. Walk Honnasusara down the **stairs** (east). At their foot Foundry asks whether to change level: yes. View the Ground level, or the player window if she's that player's hero: from the ground the wall hides Wanabbul.
2. With Wanabbul at the foot of the wall, select his token and run the **Breach Chuni's Wall** macro. (It does nothing for any other token, or before he gets there.) A hole as wide as he is opens in the wall, the walkway is fenced off at both edges, and anyone on the ground in line with the hole can now see him.
3. Set Selthimor's movement to **Jump** in the token HUD, walk him down from the tower to the walkway, then move him off the wall over the **tents**, on his side of the hole. (The hay is east of it, so he can't reach it now.) Confirm the level change, then toggle **Prone** on him (he lands unhurt).
4. **Wanabbul:** use **Stomp** with the heroes beneath him targeted. The card names them, and only they can roll it: each of their players presses **Roll Save** in their own chat log (or press it yourself and pick the hero).
5. **Selthimor:** punch Wanabbul with the **Fist Wraps Attack**, again and again. Each hit in a row adds +1 to hit and 1D4 to damage.
6. **Chunrudar:** keep **Targeted Foe** going (it's a Focus: use it again each turn), and swing the greatsword.

**Point out:**

- *Foundry:* **Change Level** Regions, sight across levels, and a macro that edits the scene's walls live. The **Repair Chuni's Wall** macro puts the wall back.
- *Sacadia:* Stomp is hard for a Medium hero to resist: Wanabbul is three sizes bigger, so the check is at 3X disadvantage (v1.2 p.224). Four dice are rolled and the lowest counts (p.258), so most heroes end up **Prone**.
- *Sacadia:* the check card names the heroes Stomp was used on. Nobody else can roll it, and each of them rolls once.
- *Sacadia:* Selthimor's streak (**Chained Advance**, **Consecutive Threat**), and a miss ending it.
- *Sacadia:* Chunrudar's greatsword against his Targeted Foe goes against **AD 14**, not PD 19 (**Imbued Fury**), +1 to hit and damage, as Rot damage. His **Resilient Foe** takes 3 off whatever Wanabbul deals him.

## 8. Down the road (5 minutes, optional)

**Do:**

1. On the Ground level, drag Wanabbul south down the road and stop him just short of the grate. Then drag him 20ft onto it in one move. The pit trap springs: 3D10, and a DC 18 Finesse Check against 5 Pin. Roll it for him. *"The ground gives way!"* shows to anyone viewing the Ground level. (The trap springs as soon as he touches the grate, but the text shows only when a single move takes him from clear of it until the middle of his token is over it.)
2. Fire the **Fixed Ballista** (12D10, once).
3. Set a hero's Health below 0 and pass the turn back to them. At the start of their turn a private note reports their **Battle Fatigue**, and their AP drops.

**Point out:**

- *Foundry:* Regions that act on their own, here a trap that fires when a hostile token enters.
- *Sacadia:* his size helps him against the Pin (3X advantage this time).
- *Sacadia:* the v1.2 dying rules: a hero below 0 is Wounded and gains a Battle Fatigue each turn. They fall Unconscious when it takes their last AP, and die at negative half their maximum Health.

## 9. Beyond the wall (10 minutes, optional)

How the one-shot grows into a campaign. This part needs **Augur: Nexus** and **Augur: Fantasy**. Without them, skip it.

**Do:**

1. Open **Campaign Nexus** from the Augur tools and open **the Tianqi**. Show:
   - their leader, the Monarch, and their seat, Low Ballom;
   - their **Holdings**: Low Ballom, Kjerstwall and Tianqis;
   - their **Suborganizations**: the Cult of Glyphs, the Goldwardens and the Redwardens;
   - their **Diplomacy**: at war with Ager's Demons, and how bitterly each side sees it.
2. Open **Low Ballom**: who holds it, who rules it, and that it trades through Tianqis. Then open **Qianpo** in the player window: players see only that it's unvisited.
3. **Make a village.** In Campaign Nexus, choose **New Location**, then set:
   - **Generator:** **Fantasy Location**;
   - **Type:** **Agricultural Village**;
   - **Parent Place:** the Ardus Yauga.

   Press **Generate Candidate**, **Reroll** until you like it, then **Accept**.
4. **Open a shop there.** In the village's dossier, choose **New Shop**. Pick **Outfitter** as its **Shop Type** and apply it. Under **Store Settings**, set **Buys for** to 50%.
5. **Trade.** The heroes carry no coins, so first give Manchuthara 100 gc on her Inventory tab. Then press **Open Shop** and pick her as the **Wallet** and as the inventory. Buy two of something (shift-click takes the whole stack) and complete the trade. Then sell one back in a second trade.
6. Open **Player Setup** and link each player to their hero. Each player's **Player Wheel** then shows their character and anything else you give them.

**Point out:**

- *Foundry modules:* Augur: Nexus keeps a campaign's factions, people and places: who holds, rules and fights whom. The Breach files the rulebook's account of the Tianqi and Ager (pp.60–63). Fantasy generates the rest: villages, factions and their people.
- *Foundry modules:* Fantasy's people are its own (Human, Dwarf, Elf …), not Sacadia's. Rename them, or add Sacadia's peoples in **Nexus Templates**.
- *Sacadia:* the shop is one of the system's eleven kinds, from the Outfitter to the Stable. Each is stocked from Sacadia's own goods at the rulebook's prices. Each trade is paid from her purse in gc and sc, what she buys lands in her inventory (stacked, for goods that stack), and a note posts to chat.
- *Sacadia:* a shop buys goods back at half their price (p.266); that's what the 50% setting is for. It won't buy what a hero has equipped or lit.
- *Sacadia:* every Travel Ledger day in part 2 also moved the world's clock forward a day, and **Undo** moved it back.

## 10. Wrapping up (3 minutes)

**Do:** open the **Sacadia User Manual** and the **Sacadia GM Manual** (from Game Settings, or the **⋮** menu in any sheet's header). In the GM Manual, show *Building an Enemy*: paste its example into a new NPC and read the report. Then end the combat.

**Point out:**

- *Sacadia:* what's automated (rolls, resolution, conditions, turn upkeep, nearly every ability) and what stays with the GM: movement, range, and judgment calls. When something looks wrong, the system asks *"Use it anyway?"* rather than refusing.
- *Sacadia:* ending the combat clears marks, temporary Health and once-per-combat uses.
- *Sacadia:* the demons aren't built into the system. A pasted stat block makes a creature that fights the same way, and the report says which abilities are the GM's to run ({{page:gm/what-runs-itself}} has that for each demon here).
- Where to go next: {{page:gm/running-the-encounter}} to run the fight for real, and {{page:gm/optional-demons}} for the three harder demons.
