/**
 * An adventure filed in Augur: Nexus (the `augur-nexus` module), through Nexus's own API: The Breach's world map as the
 * world's Nexus scene, its battle map as a site inside it, the organizations, people, places and quest, how they stand
 * (organizations within organizations, seats, owners, rulers, trade, who's at war with whom), and the journal pages about
 * each. Importing the adventure does it (with Nexus active); a world that had the adventure before Nexus is
 * offered it once; and the Prologue macro does it again on request. What's filed is the adventure's data
 * (src/adventures/the-breach/nexus.mjs, built into the world map's flags).
 *
 * Every part looks for itself first, so running it again only adds what's missing.
 *
 * Nexus 1.5.9 and later make organizations, people, places and quests only with one of Augur's premium modules enabled
 * (their API refuses otherwise). Without one, the maps are filed, and the pages and the heroes' and demons' actors are
 * linked to them instead.
 */
import { sacDialog } from '../helpers/dialogs.mjs';
import { reportError } from './requests.mjs';

const NEXUS = 'augur-nexus';
/** Augur's modules that let Nexus 1.5.9 and later make organizations, people, places and quests. */
const PREMIUM = ['augur-fantasy', 'augur-scifi', 'hexlands', 'instant-dungeons'];
/** Raise it when there's more to file: worlds filed at a lower number are offered the rest, once. */
const FILING = 2; // 2 (0.3.15): the Tianqi's own organizations, owners, rulers, trade, the war

const loc = (key, data) => (data ? game.i18n.format(`SACADIA.Nexus.${key}`, data) : game.i18n.localize(`SACADIA.Nexus.${key}`));
const nexusActive = () => game.modules.get(NEXUS)?.active === true;
const nexusApi = (file) => import(foundry.utils.getRoute(`modules/${NEXUS}/scripts/api/${file}.js`));
/** The imported adventure's world map, whose flags hold what to file. */
const worldMap = () => game.scenes.find((s) => s.flags?.sacadia?.prologue);

/** What to file, from the compendium's current copy of the adventure, so a world imported earlier gets today's. */
async function contentFor(world) {
  const pack = game.packs.get('sacadia.adventures');
  const adventures = await pack?.getDocuments().catch(() => []) ?? [];
  const source = adventures.find((a) => a.flags?.sacadia?.adventure === world.flags.sacadia.adventure);
  return source?.scenes.find((s) => s.id === world.id)?.flags.sacadia.prologue ?? world.flags.sacadia.prologue;
}

let running = null;
/**
 * File the adventure in Nexus. One run at a time: a second call gets the first one's result.
 * @param {Scene} [world]  the adventure's world map
 * @returns {Promise<{filed: boolean, locked: string}>}  `locked`: why Nexus wouldn't make the organizations, people,
 *                                                       places or quest that weren't there yet ('' when it did)
 */
export function fileInNexus(world = worldMap()) {
  if (!game.user.isGM || !world || !nexusActive()) return Promise.resolve({ filed: false, locked: '' });
  running ??= file(world).finally(() => { running = null; });
  return running;
}

async function file(world) {
  const nexus = await nexusApi('index');
  const { site, nexus: content } = await contentFor(world);
  const battle = game.scenes.get(content.battleMap) ?? game.scenes.find((s) => s.flags?.sacadia?.breach);
  const adventure = world.flags.sacadia.adventure;

  await makeRoot(world);
  const siteId = battle ? await makeSite(nexus, world, battle, site) : null;

  /* ---- what Nexus already has ---- */

  // A record is a journal entry marked with its key. The macro's, before 0.3.13, weren't marked: they're known by the ids
  // it kept on the map or, where importing again lost those, by type, name and the adventure's tag.
  const old = world.flags.sacadia.prologue.nexusIds ?? {};
  const oldId = (key) => ({ faction: old.factions, person: old.people }[key.split(':')[0]]?.[key.split(':')[1]] ?? (key === 'quest' ? old.quest : ''));
  const names = new Map([...content.factions.map((f) => [`faction:${f.key}`, ['faction', f.name]]), ...content.people.map((p) => [`person:${p.key}`, ['npc', p.name]]),
    ['quest', ['quest', content.quest?.title]]]);
  const unmarked = (test) => game.journal.find((j) => j.flags?.[NEXUS]?.campaignEntity && !j.flags.sacadia?.nexus && test(j, j.flags[NEXUS].campaignEntity));
  const entry = (key) => game.journal.find((j) => j.flags?.sacadia?.nexus === `${adventure}:${key}`)
    ?? (oldId(key) ? unmarked((j, e) => [j.id, e.id].includes(oldId(key))) : undefined)
    ?? (names.has(key) ? unmarked((j, e) => e.type === names.get(key)[0] && j.name === names.get(key)[1]
      && (e.type === 'quest' || e.tags?.includes(content.tag))) : undefined);
  const entityId = (key) => entry(key)?.flags[NEXUS]?.campaignEntity?.id ?? '';

  // A connection's end, as Nexus makes one from something dropped on it: a site, a journal page, an actor.
  const dropped = (data) => nexus.resolveConnectionDrop({ dataTransfer: { getData: () => JSON.stringify(data) } }, { convertActors: false });
  const documentEnd = async (uuid) => {
    const doc = uuid ? await fromUuid(uuid).catch(() => null) : null;
    return doc ? dropped({ type: doc.documentName, uuid }) : null;
  };

  /* ---- organizations, people and places ---- */

  let locked = '';
  /** Find a record, or make it and write its page. Once Nexus has refused one, the rest aren't tried. */
  const record = async (key, html, create) => {
    const held = entry(key);
    if (held) {
      if (!held.flags.sacadia?.nexus) await held.setFlag('sacadia', 'nexus', `${adventure}:${key}`);
      return { made: false };
    }
    if (locked) return null;
    let made;
    try { made = await create(); } catch (err) {
      if (!/premium/i.test(err.message)) throw err; // something else went wrong: say so
      locked = err.message;
      console.log(`Sacadia | Augur: Nexus: ${err.message}`);
      return null;
    }
    const doc = game.journal.find((j) => j.id === made.id || j.flags?.[NEXUS]?.campaignEntity?.id === made.id);
    await doc.setFlag('sacadia', 'nexus', `${adventure}:${key}`);
    if (html) await doc.pages.find((p) => p.type === 'text')?.update({ 'text.content': html });
    return { made: true };
  };
  const tags = [content.tag];

  for (const f of content.factions) {
    await record(`faction:${f.key}`, f.html, () => nexus.createFaction({
      display: { name: f.name, imageSrc: f.img, color: f.color }, profile: f.profile, tags }));
  }
  for (const p of content.people) {
    const done = await record(`person:${p.key}`, p.html, () => nexus.createNpc({
      display: { name: p.name, imageSrc: p.img, tokenImageSrc: p.img }, identity: { personKind: p.pc ? 'player-character' : 'npc' },
      role: { roleLabel: p.role }, flavor: { descriptor: p.descriptor }, tags,
      // A demon is the players' to meet: the GM shows it in Nexus when they have.
      access: { playerVisibility: p.secret ? 'hide' : 'inherit' },
      // Linked to its actor; the actor's art is left alone.
      projections: { actorUuid: p.actorUuid, syncActorPortrait: false, syncActorToken: false },
    }));
    if (!done?.made) continue;
    const [faction, person] = [nexus.getFactionConnectionTarget(entityId(`faction:${p.faction}`)), nexus.getNpcConnectionTarget(entityId(`person:${p.key}`))];
    // Filed earlier without people, with their actor standing in: the person takes over its connections.
    const actor = await documentEnd(p.actorUuid);
    if (actor && person) await nexus.replaceConnectionTarget(actor, person);
    if (faction && person) await (p.leader ? nexus.setFactionLeader(faction, person) : nexus.setFactionMember(faction, person));
  }
  for (const l of content.places) {
    const done = await record(`place:${l.key}`, l.html, () => nexus.createLocation({
      display: { name: l.name, imageSrc: l.img, color: l.color }, profile: { kindId: 'location', kindLabel: l.kind, summary: l.summary },
      hierarchy: { parent: { kind: 'scene', sceneId: world.id } }, dossier: { defaultTab: 'journal' }, tags }));
  }

  /* ---- how they stand: organizations within organizations, seats, owners, rulers, trade, war ---- */

  // Each is set only where it isn't yet: what the GM has changed since stays as it is.
  const target = (kind, key) => {
    const id = key ? entityId(`${kind}:${key}`) : '';
    if (!id) return null;
    return { faction: nexus.getFactionConnectionTarget, place: nexus.getLocationConnectionTarget, person: nexus.getNpcConnectionTarget }[kind](id);
  };
  const all = { includeHidden: true };
  const asFaction = (role) => ({ category: 'faction', role });
  for (const f of content.factions) {
    const [self, parent, seat] = [target('faction', f.key), target('faction', f.parent), target('place', f.seat)];
    // As Nexus's own "parent organization" does it. A connection the two already have is left as it is.
    if (self && parent) await nexus.addConnection(parent, self, { factionHierarchy: { schemaVersion: 1, parentNodeId: parent.id, childNodeId: self.id },
      sourceView: asFaction('Related Organization'), targetView: asFaction('Related Organization') });
    if (self && seat && !nexus.getFactionSeat(self, all)) await nexus.setFactionSeat(self, seat);
  }
  for (const l of content.places) {
    const self = target('place', l.key);
    if (!self) continue;
    const [owner, ruler, center] = [target('faction', l.ownedBy), target('person', l.ruledBy), target('place', l.tradesThrough)];
    if (owner && !nexus.getOwnership(self, all)) await nexus.setOwner(self, owner);
    if (ruler && !nexus.getLocationLeader(self, all)) await nexus.setLocationLeader(self, ruler);
    if (center && !nexus.getTradingCenter(self, all)) await nexus.setTradingCenter(self, center);
    const id = entityId(`place:${l.key}`);
    if (l.disclosure && nexus.getLocationPlayerDisclosureOverride(id) === 'inherit') await nexus.setLocationPlayerDisclosure(id, l.disclosure);
  }
  if (content.relations?.length) {
    const opinions = await nexusApi('opinions');
    for (const { between, role, opinions: held } of content.relations) {
      const [a, b] = between.map((key) => target('faction', key));
      if (!a || !b) continue;
      const edge = await nexus.addConnection(a, b, { role, sourceView: asFaction(role), targetView: asFaction(role), trackOpinions: true });
      if (!edge) continue;
      await opinions.enableConnectionOpinions(edge.id); // (already on for two organizations, unless the GM turned it off)
      for (const [key, { value, reason }] of Object.entries(held)) {
        const observer = target('faction', key).id;
        const now = opinions.resolveConnectionOpinion(edge.id, observer);
        if (!now || now.base || now.adjustments.length) continue; // not tracked, or someone's set it already: leave it
        await opinions.addConnectionOpinionAdjustment(edge.id, observer, { id: `sacadia-${key}`, label: reason, value });
      }
    }
  }

  /* ---- what's about what ---- */

  const end = async (ref) => {
    if (ref === 'world') return nexus.getSceneConnectionTarget(world);
    if (ref === 'battle') return siteId ? dropped({ kind: 'nexus-site', parentSceneId: world.id, siteId }) : null;
    const [kind, key] = ref.split(':');
    const id = entityId(ref);
    if (kind === 'faction') return id ? nexus.getFactionConnectionTarget(id) : null;
    if (kind === 'place') return id ? nexus.getLocationConnectionTarget(id) : null;
    // Without people in Nexus, a person is their actor.
    if (kind === 'person') return id ? nexus.getNpcConnectionTarget(id) : documentEnd(content.people.find((p) => p.key === key)?.actorUuid);
    return documentEnd(ref); // a document's uuid
  };
  // The maps' own pages, unless they have one.
  for (const [ref, html] of Object.entries(content.maps)) {
    const map = await end(ref);
    if (map && !(await nexus.getJournalPage(map))) await (await nexus.getOrCreateJournalPage(map))?.update({ 'text.content': html });
  }
  for (const { from, to, role, people } of content.links) {
    // `people: true`: a link for someone who's a person in Nexus; `false`: for when their actor stands in for them.
    const who = [from, to].find((ref) => ref.startsWith('person:'));
    if (people !== undefined && people !== !!entityId(who)) continue;
    const [a, b] = [await end(from), await end(to)];
    if (a && b) await nexus.addConnection(a, b, role ? { role } : {}); // an existing one is left as it is
  }

  if (content.quest) await makeQuest(content.quest, { record, entry });

  // Kept for the macro as it was before 0.3.13, whose copy in a world looks here for what's filed.
  const ids = (kind, list) => Object.fromEntries(list.map((x) => [x.key, entityId(`${kind}:${x.key}`)]).filter(([, id]) => id));
  await world.update({ 'flags.sacadia.prologue': { nexusFiled: FILING,
    nexusIds: { factions: ids('faction', content.factions), people: ids('person', content.people), quest: entry('quest')?.id ?? '' } } });
  return { filed: true, locked };
}

/** The map as the world's Nexus scene, the top of the Nexus browser's tree: there's one per world, so ask to take over. */
async function makeRoot(world) {
  const root = game.scenes.find((s) => s.getFlag(NEXUS, 'nexusRoot'));
  if (root?.id === world.id) return;
  const esc = foundry.utils.escapeHTML;
  if (root && !(await sacDialog.confirm({ window: { title: loc('RootTitle') }, rejectClose: false,
    content: `<p>${loc('RootAsk', { map: esc(world.name), root: esc(root.name) })}</p>` }))) return;
  for (const s of game.scenes.filter((x) => x.id !== world.id && x.getFlag(NEXUS, 'nexusRoot'))) await s.setFlag(NEXUS, 'nexusRoot', false);
  await world.setFlag(NEXUS, 'nexusRoot', true);
}

/**
 * The battle map as a site on the world map: filed inside it, and clicking the site opens it. Returns the site's id.
 * Nexus writes the site's record first, then its marker, then files the map. A world closed in between keeps a record with no
 * marker: make the site again under the same id, so what's connected to it stays connected.
 */
async function makeSite(nexus, world, battle, site) {
  const held = Object.values(world.getFlag(NEXUS, 'sites')?.records ?? {}).find((s) => s.linkedSceneId === battle.id);
  if (held && world.tiles.some((t) => t.flags?.[NEXUS]?.marker?.target?.siteId === held.siteId)) return held.siteId;
  const made = await nexus.createLinkedSceneSite(world, battle, {
    ...(held && { siteId: held.siteId }),
    siteName: site.name, x: site.x, y: site.y, iconSize: site.iconSize, showLabel: false, // the map names the wall
    siteGenre: 'fantasy', siteGenreLabel: 'Fantasy', siteSceneType: 'existing', siteSceneTypeLabel: 'Existing Scene',
    siteTheme: 'castle', siteThemeLabel: 'Castle', siteIconRole: 'landmark', siteIconRoleLabel: 'Landmark',
    iconId: 'citadel', iconSrc: `modules/${NEXUS}/assets/site_icons/fantasy/citadel.png`,
    mapColorId: 'red', mapColorLabel: 'Red', siteColor: '#f3e7c9',
  });
  return made.siteId;
}

/** The quest, with who gave it, who opposes it and whom to kill as connections on its objectives. */
async function makeQuest(q, { record, entry }) {
  const quests = await nexusApi('quests');
  let quest = null;
  await record('quest', '', async () => {
    quest = await quests.createQuest({
      title: q.title, image: q.image, journalHtml: q.html, gmNotes: q.gmNotes, status: q.status, audience: q.audience,
      objectives: q.objectives.map(({ key, ...o }) => o), rewardNotes: q.reward ? [{ text: q.reward }] : [],
    });
    return quest;
  });
  if (!quest) return; // it was there already, or Nexus makes none
  const goals = Object.fromEntries(q.objectives.map((o, i) => [o.key, quest.objectives[i]?.id ?? '']));
  for (const [slot, goal, ref] of q.links) {
    const uuid = entry(ref)?.uuid;
    if (!uuid) continue;
    await quests.connectQuestEntity(quest.id, quest.revision, { targetUuid: uuid, slot, goalId: goals[goal] ?? '' });
    quest = await quests.getQuest(quest.id);
  }
}

/** File it, and say what was done (or that something went wrong: the adventure itself is fine either way). */
async function fileAndTell(world) {
  try {
    const { filed, locked } = await fileInNexus(world);
    if (filed) ui.notifications.info(loc(locked ? 'FiledMaps' : 'Filed', { map: world.name }), { permanent: !!locked });
  } catch (err) {
    reportError('filing in Augur: Nexus', err);
    ui.notifications.warn(loc('Failed'));
  }
}

/** importAdventure: an imported adventure with something to file is filed. (Only the GM who imports gets the hook.) */
export function adventureImported(adventure, created, updated) {
  const scenes = [...(created?.Scene ?? []), ...(updated?.Scene ?? [])];
  const world = scenes.find((s) => s.flags?.sacadia?.prologue?.nexus);
  return world && nexusActive() ? fileAndTell(world) : Promise.resolve();
}

/**
 * preImportAdventure: importing over an earlier copy replaces each document whole, which would take what Nexus keeps on
 * it: its flags (the Nexus scene, the sites, an actor's person) and, on a map, its markers and labels, and the folder it
 * filed the map in. Carry them into what's written, with the world map's note of what was filed.
 */
export function keepNexusData(adventure, toUpdate) {
  if (!adventure.flags?.sacadia?.adventure) return;
  for (const [name, list] of Object.entries(toUpdate ?? {})) {
    for (const data of list) {
      const doc = game.collections.get(name)?.get(data._id);
      const filed = doc?.flags?.sacadia?.prologue?.nexusIds;
      if (filed) data.flags.sacadia.prologue.nexusIds = foundry.utils.deepClone(filed);
      const flags = doc?.flags?.[NEXUS];
      if (!flags) continue;
      data.flags = { ...data.flags, [NEXUS]: foundry.utils.deepClone(flags) };
      if (name !== 'Scene') continue;
      data.folder = doc.folder?.id ?? data.folder;
      for (const embedded of ['tiles', 'drawings']) {
        const have = new Set((data[embedded] ?? []).map((d) => d._id));
        data[embedded] = [...(data[embedded] ?? []), ...doc[embedded].filter((d) => d.flags?.[NEXUS] && !have.has(d.id)).map((d) => d.toObject())];
      }
    }
  }
}

/** ready: the adventure is in this world, but came before Nexus (or before there was this much to file). Offer, once. */
export async function offerNexus() {
  const world = worldMap();
  const { nexusFiled = 0, nexusIds } = world?.flags.sacadia.prologue ?? {};
  if (!world || !nexusActive() || nexusFiled >= FILING) return;
  // Filed already, when Nexus made no organizations (no premium module), and still none: there's nothing more it would make.
  if (nexusFiled && !Object.keys(nexusIds?.factions ?? {}).length && !PREMIUM.some((id) => game.modules.get(id)?.active)) return;
  const yes = await sacDialog.confirm({ window: { title: loc('OfferTitle') }, rejectClose: false, yes: { default: true }, no: { default: false },
    content: `<p>${loc(nexusFiled ? 'OfferMore' : 'Offer', { map: foundry.utils.escapeHTML(world.name) })}</p>` });
  if (yes) await fileAndTell(world);
  else if (yes === false) await world.update({ 'flags.sacadia.prologue.nexusFiled': FILING }); // closed: asked again next time
}
