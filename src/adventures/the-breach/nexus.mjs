/**
 * What's filed in Augur: Nexus when the adventure is imported (module/rules/nexus.mjs, through Nexus's API): the area's two
 * organizations and the Tianqi's own, the people in them (the demons as the reference characters, linked to their actors;
 * the heroes as player characters), its cities (who owns and rules each, and where they trade), the war between the two,
 * the quest, and which journal pages are about whom and where. Text is Markdown, built to HTML (with {{actor:…}} links)
 * into the world map's flags; the lore is the rulebook's (v1.2 pp.26, 59–63, as printed) and the one-shot's.
 */

/**
 * Organizations. `parent`: the one it's part of; `seat`: the place it's run from.
 */
export const FACTIONS = [
  {
    key: 'tianqi', name: 'The Tianqi', color: '#9a1c14', img: 'icons/environment/settlement/watchtower-castle-night.webp', seat: 'low-ballom',
    profile: { type: 'Divine monarchy', method: 'Blood glyphs and the wall', drive: 'Win the endless war against Ager',
      action: 'Man Chuni\'s Wall', theme: 'An empire at the end of ruin', focus: 'The Rootbinding' },
    md: `An empire at the end of ruin, the Tianqi stay alive through their union over a single purpose: to win an endless war
against Ager, the Cannibal King. They live in the Lower Heibrim, behind Chuni's Wall.

- **Low Ballom** is their capital. The Monarch of all Tianqi rules from the Glass Palace, which looks forever north beyond
  the wall, a reminder of the Monarch's sacred duty to kill Ager.
- **Kjerstwall**, at the wall's western end, is home to the Redwardens; Low Ballom to the Goldwardens.
- **The Cult of Glyphs** backs the Monarch, judges crimes, and writes the blood glyphs that ward the wall.
- **The firstborn** of every family is bound to the military. After hundreds of years on the wall, the Tianqi are tired of
  war, and soldiers are not treated well.
- **The Rootbinding:** every Tianqi must support the war against Ager above law, religion and family.

*Rulebook v1.2 pp.59–63.*`,
  },
  {
    key: 'ager', name: 'Ager\'s Demons', color: '#3d2a44', img: 'icons/creatures/unholy/demon-horned-winged-laughing.webp', seat: 'qianpo',
    profile: { type: 'Demon host', method: 'Hunger', drive: 'Destroy every Tianqi', action: 'Prowl the wall',
      theme: 'A curse', focus: 'The Tianqi' },
    md: `Beyond Chuni's Wall lies Qianpo, a blasted land ruled by Ager, the Cannibal King: a demon king who exists for the sole
purpose of destroying all Tianqi.

Two hundred years ago, the Tianqi besieged the city of Qianpo. Its people turned on one another and ate each other to
survive, and for that sin they were cursed as demons, with an unending hatred of the Tianqi. They poured across the
Heibrim until the Tianqi general Chunisaren of Kjerst raised the wall, it's said, by sacrificing the Tianqi city gods.

The demons of Qianpo (technically Folk Fae) prowl the north as beasts: immensely powerful, without morals, and fixated on
human flesh. Tianqi legend counts eleven Demon Generals; the Ascendant heroes Chunisaren and Babelia killed the first two.

*Rulebook v1.2 pp.26, 60, 62; The Breach.*`,
  },
  {
    key: 'glyphs', parent: 'tianqi', name: 'The Cult of Glyphs', color: '#6b4f2a', img: 'icons/sundries/scrolls/scroll-bound-sealed-red-gold.webp',
    profile: { type: 'Holy cult', method: 'Glyph papers and written records', drive: 'Back the Monarch', action: 'Judge crimes',
      theme: 'The power of the written word', focus: 'The Ascendant heroes' },
    md: `The holy cult that backs the Monarch of the Tianqi. It worships the progenitor heroes Chunisaren and Babelia, and the
Ascendant heroes who died fighting demons.

- **Judges:** it holds many ruling authorities, and crimes are judged through it rather than a civil body. It is rarely
  questioned: the Tianqi say that if the Cult of Glyphs did something wrong, they will die.
- **Records:** it keeps the state's written records, and contorts history to its own aims.
- **Glyph papers:** its oracular cult makes glyph papers of strongly hallowing power. Oracles and soldiers sneak into the
  Heibrim to place them where they will stop the demons' advance.

*Rulebook v1.2 p.62.*`,
  },
  {
    key: 'goldwardens', parent: 'tianqi', seat: 'low-ballom', name: 'The Goldwardens', color: '#c8952e', img: 'icons/equipment/shield/heater-embossed-gold.webp',
    profile: { type: 'Wardens' },
    md: `Low Ballom, the Tianqi capital at the eastern end of Chuni's Wall, is home to the Goldwardens, as Kjerstwall, at its western
end, is to the Redwardens.

*Rulebook v1.2 p.60.*`,
  },
  {
    key: 'redwardens', parent: 'tianqi', seat: 'kjerstwall', name: 'The Redwardens', color: '#b3261e', img: 'icons/magic/symbols/rune-sigil-hook-white-red.webp',
    profile: { type: 'Wardens', method: 'Cursed blood magic' },
    md: `Kjerstwall, at the western end of Chuni's Wall, is home to the Redwardens. Their cursed magicks make them Withered: the
Withered are made, not born, by too much blood magic.

The Glyphwardens, a class of Oracles unique to the Heibrim, know an ability called Redwarden's Bite.

*Rulebook v1.2 pp.60, 63.*`,
  },
];

/**
 * How the organizations regard each other: a connection with that role, and each side's opinion of the other (-100 to
 * 100; Nexus calls -75 and below bitter) with the reason, as Nexus's opinion adjustments.
 */
export const RELATIONS = [
  { between: ['tianqi', 'ager'], role: 'At war',
    opinions: {
      tianqi: { value: -90, reason: 'The Rootbinding: the war against Ager comes before law, religion and family' },
      ager: { value: -100, reason: 'Cursed, for eating one another under the Tianqi siege, with an unending hatred of the Tianqi' },
    } },
];

/**
 * People: their organization, the actor they're linked to (if any), what they are, and the journal pages about them. Ager
 * and the Monarch lead. A `secret` one (the demons) is hidden from the players in Nexus until the GM shows it.
 */
export const PEOPLE = [
  { key: 'monarch', faction: 'tianqi', leader: true, name: 'The Monarch of the Tianqi', img: 'icons/equipment/head/crown-gold-red.webp',
    role: 'Monarch', descriptor: 'Rules from the Glass Palace in Low Ballom',
    md: 'The divinely empowered monarch of all Tianqi rules from the Glass Palace in Low Ballom, which looks forever north beyond the wall, a reminder of the Monarch\'s sacred duty to kill Ager. The Cult of Glyphs backs the throne, and the ruling family struggles for power within it. *Rulebook v1.2 pp.60, 62.*' },
  { key: 'ager', faction: 'ager', leader: true, name: 'Ager, the Cannibal King', img: 'icons/creatures/unholy/demon-horned-black-yellow.webp',
    role: 'Demon king', descriptor: 'The demon king beyond the wall',
    md: 'Ager rules the blasted land of Qianpo, beyond Chuni\'s Wall, and exists to destroy every Tianqi. The Tianqi have fought him for hundreds of years.' },
  { key: 'wanabbul', faction: 'ager', actor: 'wanabbul', secret: true, pages: ['gm/running-the-encounter', 'players/demonology'], role: 'Demon', descriptor: 'A shadow as tall as the wall, trailing black smoke',
    md: '{{actor:wanabbul}}: the demon who comes for the gate in the introductory fight. How he fights is on the GM Guide\'s *Running the Encounter* page.' },
  { key: 'grubnut', faction: 'ager', actor: 'grubnut', secret: true, pages: ['gm/optional-demons'], role: 'Demon', descriptor: 'One of the one-shot\'s optional demons',
    md: '{{actor:grubnut}}: one of the full one-shot\'s demons (the GM Guide\'s *Optional Demons* page).' },
  { key: 'csenorras', faction: 'ager', actor: 'csenorras', secret: true, pages: ['gm/optional-demons'], role: 'Demon', descriptor: 'A demon that splits into swarms',
    md: '{{actor:csenorras}}: one of the full one-shot\'s demons, which splits into swarms (the GM Guide\'s *Optional Demons* page).' },
  { key: 'weaver', faction: 'ager', actor: 'weavers_daughter', secret: true, pages: ['gm/optional-demons'], role: 'Demon', descriptor: 'She spins Weaverspools',
    md: '{{actor:weavers_daughter}}: one of the full one-shot\'s demons, with her Weaverspools (the GM Guide\'s *Optional Demons* page).' },
  { key: 'honnasusara', faction: 'tianqi', actor: 'honnasusara', pc: true, pages: ['players/honnasusara', 'players/the-characters'], role: 'Wall guard (Soldier)', descriptor: 'An honored soldier of the wall',
    md: '{{actor:honnasusara}}: an honored soldier who has manned Chuni\'s Wall since she was a youth. Mother of Manchuthara.' },
  { key: 'manchuthara', faction: 'tianqi', actor: 'manchuthara', pc: true, pages: ['players/manchuthara', 'players/the-characters'], role: 'Wall guard (Sentinel)', descriptor: 'A crossbowman of the wall',
    md: '{{actor:manchuthara}}: an accomplished crossbowman and expert marksman of the wall. Daughter of Honnasusara.' },
  { key: 'selthimor', faction: 'tianqi', actor: 'selthimor', pc: true, pages: ['players/selthimor', 'players/the-characters'], role: 'Wall guard (Thug)', descriptor: 'Newest to the wall',
    md: '{{actor:selthimor}}: newer to the group, from Tian Chun, a religious capital of the Tianqi. He mans the great ballista.' },
  { key: 'chunrudar', faction: 'tianqi', actor: 'chunrudar', pc: true, pages: ['players/chunrudar', 'players/the-characters'], role: 'Wall guard (Fatebound)', descriptor: 'Pact-bound to a demon of the mists',
    md: '{{actor:chunrudar}}: bound by a pact to a demon of the mists, whose power he wields as a misty sword.' },
];

/**
 * Places on the world map besides Chuni's Wall (which is a map of its own): the cities the rulebook describes. `ownedBy`:
 * the organization that holds it; `ruledBy`: the person; `tradesThrough`: the place its trade goes through (the rulebook:
 * the Tianqi trade through Tianqis); `disclosure: 'limited'`: the players see it as unvisited until the GM opens it up.
 */
export const PLACES = [
  { key: 'low-ballom', name: 'Low Ballom', kind: 'City', color: '#c8952e', img: 'icons/environment/settlement/city-entrance.webp',
    ownedBy: 'tianqi', ruledBy: 'monarch', tradesThrough: 'tianqis',
    summary: 'Capital of the Tianqi, at the wall\'s eastern end',
    md: `The capital of the Heibrim and the Tianqi seat of power, sprawling at the eastern end of Chuni's Wall. It is home to the
Goldwardens and to the Monarch of all Tianqi, whose Glass Palace looks forever north beyond the wall.

*Rulebook v1.2 p.60.*` },
  { key: 'kjerstwall', name: 'Kjerstwall', kind: 'City', color: '#9a1c14', img: 'icons/environment/settlement/watchtower-cliff.webp',
    ownedBy: 'tianqi', tradesThrough: 'tianqis',
    summary: 'The second city of the Heibrim, at the wall\'s western end',
    md: `The second largest city in the Heibrim (*Kjerst* on the map), at the western end of Chuni's Wall and home to the Redwardens.
Shrimp farmers trawl the lake's salty green waters for krill. The general who raised the wall was Chunisaren of Kjerst.
Smoke signals run along the wall's forts between here and Low Ballom, several days' journey apart.

*Rulebook v1.2 p.60.*` },
  { key: 'tianqis', name: 'Tianqis', kind: 'Port city', color: '#4f7f8f', img: 'icons/environment/settlement/ship.webp',
    ownedBy: 'tianqi',
    summary: 'The Tianqi port, where the road to the wall begins',
    md: `The port through which the Tianqi trade with the cultures of the Friyu Yauga, to the east. The war with Ager shows in its many
ruined buildings. It is not a city on the rise, and it would welcome trade and anyone who might help.

The road to the wall starts here: past Valli Falls to Low Ballom, then north.

*Rulebook v1.2 pp.61–62.*` },
  { key: 'qianpo', name: 'Qianpo', kind: 'Cursed land', color: '#3d2a44', img: 'icons/environment/settlement/building-rubble.webp',
    ownedBy: 'ager', ruledBy: 'ager', disclosure: 'limited',
    summary: 'The blasted land of demons north of the wall',
    md: `Just north of Chuni's Wall, a blasted land of demons ruled by Ager, the Cannibal King. It was once a prosperous city, grown rich
on the gold of the northern mountains, until the Tianqi besieged it and its starving people ate one another.

*Rulebook v1.2 pp.26, 60.*` },
];

/** The two maps' own pages in Nexus. The players can read them. */
export const MAPS = {
  world: `The Ardus Yauga, three hundred and forty years after the Fontspill. In the east lie the Tianqi lands: hard country, held by a
people who are tired, and who know they are on the side of good.

- **Chuni's Wall** splits the Heibrim, from Kjerstwall in the west to Low Ballom in the east.
- **Low Ballom**, at the wall's eastern end, is the Tianqi capital.
- **Kjerstwall**, at its western end, is their second city (*Kjerst* on the map).
- **Tianqis** is their port. The road to the wall begins there.
- **Qianpo**, north of the wall, is a blasted land of demons.

*Rulebook v1.2 pp.25–26, 60–62.*`,
  battle: `A fortified stone wall about 40ft tall, between the Lake of Western Lights and the Lake of the Jiangshi. South of it lies the
empire of the Tianqi; north of it, Qianpo and its demons. It is named for Chunisaren of Kjerst, the general who raised it.

Forts dot the wall at regular intervals and signal one another with smoke when there's an attack. Its guards are most of the
Tianqi's military strength, and they are trained to fight demons.

> Chuni's Wall is a pale and desolate place. Your station here is an isolated and cold one, as you watch northward into the Upper Heibrim.`,
};

/**
 * Which journal pages are about the maps and the organizations (a person's are in PEOPLE). The ends are `world` (the
 * Ardus Yauga), `battle` (Chuni's Wall) or a faction, and pages by `journal/slug`.
 */
export const ABOUT = {
  world: ['gm/prologue', 'gm/background'],
  battle: ['gm/battlefield', 'gm/running-the-encounter', 'players/the-characters'],
  'faction:tianqi': ['gm/background'],
  'faction:ager': ['gm/background', 'gm/optional-demons'],
};

/** The quest. Its objectives' intents are Nexus's (defend, eliminate, custom …). */
export const QUEST = {
  title: 'Man the Wall', image: 'cover.webp', status: 'ongoing', audience: 'all',
  md: `> Chuni's Wall is a pale and desolate place. Your station here is an isolated and cold one, as you watch northward into the Upper Heibrim. Demons prowl the lands north of here. It is a quiet and tense post. Until it isn't.

Tonight, one of Ager's demons comes for the gate.`,
  gmNotes: 'The fight is on the GM Guide\'s Running the Encounter page. Wanabbul is the introductory demon.',
  objectives: [
    { key: 'hold', text: 'Hold the gate', intent: 'defend',
      description: 'Keep the demon from breaching Chuni\'s Wall. The ballistas, the oil and the height are yours.' },
    { key: 'alarm', text: 'Raise the alarm', intent: 'custom', customIntent: 'Signal',
      description: 'Send smoke along the wall, fort to fort, so the next forts take up arms.' },
    { key: 'kill', text: 'Kill the demon', intent: 'eliminate',
      description: 'If it breaks through, kill it before it reaches the towns of the Lower Heibrim.' },
  ],
  reward: 'The Right to Victory: whoever deals the final blow claims the spoils, the honors and the accolades (Tianqi custom).',
  // Connections: [slot, objective key (or none), who].
  links: [['giver', '', 'faction:tianqi'], ['opposition', 'hold', 'faction:ager'], ['target', 'kill', 'person:wanabbul']],
};
