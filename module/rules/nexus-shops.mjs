/**
 * Sacadia's goods and money in Augur: Nexus's shops. Nexus keeps shops (made with one of Augur's content modules, such as
 * Augur: Fantasy) and trades through whichever game system says how: this is Sacadia saying it, through Nexus's public
 * shop API (`scripts/api/shops.js`), as Nexus does itself for dnd5e, pf2e, OSE and Shadowdark.
 *
 * - **Money:** prices are in silver, Sacadia's smallest coin, so a 1sc Candle is a whole price; the purse is a character's
 *   gc and sc, at the world's silver rate. A trade pays and gives change as the rest of the system does (helpers/downtime.mjs).
 * - **Stock:** the priced goods, weapons, armor and shields in Sacadia's compendiums, and what characters have sold.
 * - **Shops:** one kind for each group of the rulebook's Bargain Types (p.266; helpers/shop-goods.mjs SHOPS): an outfitter,
 *   a weaponsmith, a tailor … each stocked from its types.
 *
 * Making a shop is still Augur's: without one of its content modules Nexus doesn't offer it, and none of this changes that.
 * A shop buys at its own rate (Nexus's default is 75%); the rulebook's merchants pay half (p.266), which is the shop's
 * Sale setting.
 */
import { SHOP_CURRENCY, PHYSICAL, priceSilver, quantityOf, merchandiseKind, shopTags, availability, isStock, saleRefusal,
  deliveries, SHOPS } from '../helpers/shop-goods.mjs';
import { BARGAIN_TYPES, inSilver, pay, receive, formatCoins } from '../helpers/downtime.mjs';
import { reportError } from './requests.mjs';

const NEXUS = 'augur-nexus';
const COMPENDIUM = 'sacadia:compendium-goods';
const ACQUIRED = 'sacadia:acquired-goods';
const INDEX_FIELDS = ['img', 'type', 'system.value', 'system.coin', 'system.quantity', 'system.slots', 'system.weaponType',
  'system.range', 'system.shieldSize', 'system.description', 'flags.sacadia'];
const loc = (k) => game.i18n.localize(k);
const rate = () => Math.max(1, Number(game.settings.get('sacadia', 'silverPerGold')) || 100);
const OWNER = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

/** A tag's label: a Bargain Type's name, or the goods table's. */
const TAG_LABELS = () => ({
  ...Object.fromEntries(BARGAIN_TYPES.filter((t) => t.table).map((t) => [t.table, t.name])),
  'melee-weapon': loc('SACADIA.Shops.Melee'), 'ranged-weapon': loc('SACADIA.Shops.Ranged'),
});
const tagLabel = (tag) => TAG_LABELS()[tag] ?? tag.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/* -------------------------------------------- */
/*  Products                                    */
/* -------------------------------------------- */

/** An item (or a compendium index entry) as something a shop sells. */
function product(item, { id, providerId = COMPENDIUM, sourceUuid = '', itemData = null, pack = null }) {
  const tags = shopTags(item);
  const source = pack?.metadata?.label ?? loc('SACADIA.Shops.BoughtIn');
  const typeLabel = loc(item.type === 'armor' ? 'SACADIA.Shops.ArmorType' : 'SACADIA.Shops.GoodsType');
  return {
    id, providerId, productId: id, name: item.name, lotLabel: item.name, category: item.type, typeLabel,
    subtypeLabel: tags[0] ? tagLabel(tags[0]) : typeLabel, sourceLabel: source, imageSrc: item.img,
    description: String(item.system?.description ?? ''),
    price: { amount: priceSilver(item.system, rate()), currencyId: SHOP_CURRENCY }, requiresPrice: true,
    weight: { value: Math.max(0, Number(item.system?.slots ?? 1) || 0), units: 'slots' }, cargoSlots: 1,
    sourceData: { sourceUuid, itemData, type: item.type, unitsPerPurchase: 1 },
    facets: { type: item.type, merchandiseKind: merchandiseKind(item), shopTags: tags, availability: availability(item),
      rulesSource: source, stableKey: `${item.type}:${item.name.toLowerCase()}` },
    ...(pack ? { packId: pack.collection, packLabel: pack.metadata.label } : {}),
  };
}

/** The system's Item compendiums. */
const systemPacks = () => game.packs.filter((p) => p.documentName === 'Item' && p.metadata.packageType === 'system'
  && p.metadata.packageName === game.system.id);

const catalogs = new Map();
/** A compendium's stock, read once. */
function catalogOf(pack) {
  if (!catalogs.has(pack.collection)) {
    catalogs.set(pack.collection, pack.getIndex({ fields: INDEX_FIELDS }).then((index) => index.filter(isStock).map((e) => {
      const uuid = `Compendium.${pack.collection}.Item.${e._id}`;
      return product(e, { id: uuid, sourceUuid: uuid, pack });
    })).catch((err) => { catalogs.delete(pack.collection); throw err; }));
  }
  return catalogs.get(pack.collection);
}

const visiblePacks = (packIds = []) => game.packs.filter((p) => p.documentName === 'Item' && p.visible && (!packIds.length || packIds.includes(p.collection)));

const compendiumProvider = {
  id: COMPENDIUM, label: 'Sacadia', merchandiseKinds: ['weapon', 'armor', 'shield'], cacheProducts: true,
  async getProduct(id) {
    const pack = visiblePacks().find((p) => String(id).startsWith(`Compendium.${p.collection}.Item.`));
    return pack ? (await catalogOf(pack)).find((x) => x.id === id) ?? null : null;
  },
  async getCatalog({ packIds = [], limit = 5000 } = {}) {
    const out = [];
    for (const pack of visiblePacks(packIds)) {
      out.push(...await catalogOf(pack));
      if (out.length >= limit) break;
    }
    return out.slice(0, limit).sort((a, b) => a.name.localeCompare(b.name));
  },
  async getAvailablePacks({ packIds = [], recommendedOnly = false } = {}) {
    const ours = new Set(systemPacks().map((p) => p.collection));
    const out = [];
    for (const pack of visiblePacks(packIds)) {
      if (recommendedOnly && !ours.has(pack.collection)) continue;
      const products = await catalogOf(pack);
      if (!products.length) continue;
      const world = pack.collection.startsWith('world.');
      out.push({ id: pack.collection, label: pack.metadata.label, eligibleCount: products.length, recommended: ours.has(pack.collection),
        group: ours.has(pack.collection) ? 'official' : world ? 'world' : 'module',
        originLabel: ours.has(pack.collection) ? game.system.title : world ? loc('SACADIA.Shops.ThisWorld')
          : game.modules.get(pack.metadata.packageName)?.title ?? pack.metadata.packageName });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  },
  getCatalogSchema: () => ({
    id: 'sacadia-goods-v1',
    types: [{ id: 'gear', label: loc('SACADIA.Shops.GoodsType') }, { id: 'armor', label: loc('SACADIA.Shops.ArmorType') }],
    filterGroups: [
      { id: 'shopTags', label: loc('SACADIA.Shops.BargainType'), dynamic: true, optionLabels: TAG_LABELS() },
      { id: 'availability', label: loc('SACADIA.Shops.Availability'), dynamic: true,
        optionLabels: { standard: loc('SACADIA.Shops.Standard'), special: loc('SACADIA.Shops.Special') } },
      { id: 'rulesSource', label: loc('SACADIA.Shops.Source'), dynamic: true, placement: 'bottom' },
    ],
  }),
};

const acquiredProvider = {
  id: ACQUIRED, label: 'Sacadia: sold by characters',
  async getProduct(id, { shop } = {}) {
    const held = shop?.providerData?.[ACQUIRED]?.[id];
    if (!held?.itemData) return null;
    return product(held.itemData, { id, providerId: ACQUIRED, sourceUuid: held.sourceUuid ?? '', itemData: foundry.utils.deepClone(held.itemData) });
  },
};

/** An item as it goes into a character's inventory or a shop's stock: no id, folder or place on a sheet, not worn or lit. */
function clean(item) {
  const data = foundry.utils.deepClone(typeof item.toObject === 'function' ? item.toObject() : item);
  for (const key of ['_id', 'folder', 'sort', 'ownership']) delete data[key];
  data.system ??= {};
  if ('equipped' in data.system) data.system.equipped = false;
  if (data.flags?.sacadia?.lit) data.flags.sacadia.lit = false;
  return data;
}

/* -------------------------------------------- */
/*  Trading                                     */
/* -------------------------------------------- */

const isCharacter = (actor, user = game.user) => actor?.documentName === 'Actor' && actor.type === 'character'
  && (user?.isGM || actor.testUserPermission(user, OWNER()));
/** Remembered per user: which character pays, and (for each) whose pack it goes in. */
const remembered = (key) => game.user?.getFlag('sacadia', key);
const slotKey = (uuid) => String(uuid ?? '').replaceAll('.', '%2E');

const adapter = {
  id: 'sacadia', label: 'Sacadia', currencyId: SHOP_CURRENCY,
  isAvailable: () => game.system?.id === 'sacadia',

  async resolveActor(uuid) {
    const actor = uuid ? await fromUuid(uuid).catch(() => null) : null;
    return actor?.documentName === 'Actor' ? actor : null;
  },
  isEligibleWallet: (actor, user) => isCharacter(actor, user),
  isEligibleInventoryHolder: (actor, user) => isCharacter(actor, user),
  getEligibleWallets: (user = game.user) => game.actors.filter((a) => isCharacter(a, user)).sort((a, b) => a.name.localeCompare(b.name)),
  getEligibleInventoryHolders: (user = game.user) => game.actors.filter((a) => isCharacter(a, user)).sort((a, b) => a.name.localeCompare(b.name)),
  async getDefaultWallet() {
    const held = await this.resolveActor(remembered('shopWallet'));
    if (isCharacter(held)) return held;
    if (isCharacter(game.user?.character)) return game.user.character;
    const mine = this.getEligibleWallets();
    return mine.length === 1 ? mine[0] : null;
  },
  async getDefaultInventoryHolder(wallet) {
    if (!wallet) return null;
    const held = await this.resolveActor((remembered('shopInventories') ?? {})[slotKey(wallet.uuid)]);
    return isCharacter(held) ? held : wallet;
  },
  async rememberWallet(actor) {
    if (!isCharacter(actor)) throw new Error(loc('SACADIA.Shops.ChooseCharacter'));
    await game.user.setFlag('sacadia', 'shopWallet', actor.uuid);
    return actor;
  },
  async rememberInventoryHolder(wallet, actor) {
    if (!isCharacter(wallet) || !isCharacter(actor)) throw new Error(loc('SACADIA.Shops.ChooseCharacter'));
    await game.user.setFlag('sacadia', 'shopInventories', { ...(remembered('shopInventories') ?? {}), [slotKey(wallet.uuid)]: actor.uuid });
    return actor;
  },
  groupActors(actors, selectedUuid = '') {
    const group = actors.filter((a) => a.type === 'character').map((a) => ({ uuid: a.uuid, name: a.name, img: a.img, selected: a.uuid === selectedUuid }));
    return group.length ? [{ id: 'character', label: loc('SACADIA.Shops.Characters'), actors: group }] : [];
  },
  async getActorView(actor) {
    if (!actor) return null;
    const slots = actor.system.itemSlots;
    const used = slots ? slots.ris.used + slots.sis.used : null;
    const max = slots ? slots.ris.max + slots.sis.max : null;
    const walletValue = inSilver(actor.system.money, rate());
    return { uuid: actor.uuid, name: actor.name, img: actor.img, type: actor.type, typeLabel: loc('SACADIA.Shops.Character'),
      wallet: this.formatPrice(walletValue), walletValue, weight: slots ? `${used} / ${max} ${loc('SACADIA.Shops.Slots')}` : '',
      weightValue: used, weightMax: max, weightUnits: 'slots' };
  },

  formatPrice: (amount) => formatCoins(Math.max(0, Math.round(Number(amount) || 0)) / rate(), rate()),
  canAfford: (actor, amount) => inSilver(actor?.system?.money, rate()) >= Math.max(0, Math.round(Number(amount) || 0)),
  getItemQuantity: quantityOf,

  async getSaleQuote(item) {
    const refusal = saleRefusal(item);
    const baseAmount = refusal ? 0 : priceSilver(item.system, rate());
    const reason = refusal ? loc(refusal) : baseAmount ? '' : loc('SACADIA.Shops.NoPrice');
    return { eligible: !reason, reason, baseAmount };
  },
  async getInventoryItems(actor, { shop } = {}) {
    if (!actor) return [];
    const rateOut = shop?.configuration?.customerSaleMultiplier ?? 0.75;
    const out = [];
    for (const item of actor.items.filter((i) => PHYSICAL.has(i.type))) {
      const quote = await this.getSaleQuote(item);
      out.push({ itemId: item.id, uuid: item.uuid, name: item.name, imageSrc: item.img, type: item.type, quantity: quantityOf(item),
        equipped: !!item.system.equipped, attuned: false, eligible: quote.eligible, reason: quote.reason, baseAmount: quote.baseAmount,
        saleAmount: Math.floor(quote.baseAmount * rateOut), weight: { value: Number(item.system.slots ?? 0) || 0, units: 'slots' } });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },

  /** What a purchase creates: the item, marked as Nexus marks a shop's goods, and linked to its compendium entry. */
  async buildItemData(product, quantity, context = {}) {
    let data = product.sourceData?.itemData ? foundry.utils.deepClone(product.sourceData.itemData) : null;
    const uuid = product.sourceData?.sourceUuid;
    if (!data && uuid) {
      const item = await fromUuid(uuid).catch(() => null);
      if (item?.documentName !== 'Item') throw new Error(`${product.name}: ${loc('SACADIA.Shops.SourceGone')}`);
      data = clean(item);
      data._stats = { compendiumSource: item.uuid };
    }
    if (!data || !PHYSICAL.has(data.type)) throw new Error(`${product.name}: ${loc('SACADIA.Shops.NotGoods')}`);
    data.system.quantity = Math.max(1, Math.floor(quantity));
    data.flags ??= {};
    data.flags[NEXUS] = { ...data.flags[NEXUS], shopProduct: { providerId: product.providerId, productId: product.productId,
      shopUuid: context.shopUuid ?? '', transactionId: context.transactionId ?? '', walletUuid: context.walletUuid ?? '',
      inventoryUuid: context.inventoryUuid ?? '', acquisitionPrice: context.priceEach ?? 0 } };
    return data;
  },
  /** A GM putting an item into a shop's stock: a compendium item by reference, anything else as a copy. */
  async createStockProduct(item) {
    if (item?.documentName !== 'Item' || !PHYSICAL.has(item.type)) throw new Error(loc('SACADIA.Shops.NotGoods'));
    if (item.pack) return { providerId: COMPENDIUM, productId: item.uuid, quantity: 1, sourceUuid: item.uuid };
    return { providerId: ACQUIRED, productId: foundry.utils.randomID(), quantity: Math.max(1, quantityOf(item)),
      sourceUuid: item.uuid, productData: { itemData: { ...clean(item), system: { ...clean(item).system, quantity: 1 } },
        unitsPerPurchase: 1, sourceUuid: item.uuid, stockedByUserId: game.user?.id ?? '' } };
  },
  /** What a character sells becomes the shop's stock. */
  async createSaleProduct(item, quantity, context = {}) {
    const data = clean(item);
    data.system.quantity = 1;
    return { providerId: ACQUIRED, productId: foundry.utils.randomID(), quantity,
      productData: { itemData: data, unitsPerPurchase: 1, sourceUuid: item._stats?.compendiumSource ?? '',
        sellerUuid: context.sellerUuid ?? '', transactionId: context.transactionId ?? '', acquisitionPrice: context.acquisitionPrice ?? 0 } };
  },

  /**
   * One trade, done in a piece or undone: the goods bought go in (a stack the character already has grows), the goods sold
   * come out, and the purse pays or is paid, making change.
   */
  async createActorTradeSession({ wallet, inventoryActor, shop, purchasedItemData = [], sales = [], netAmount = 0 } = {}) {
    const r = rate();
    const purse = foundry.utils.deepClone(wallet.system.money);
    const soldBefore = sales.map((s) => s.item.toObject());
    const incoming = purchasedItemData.flatMap((d) => deliveries(d, d.system?.quantity ?? 1));
    const created = [];
    const grown = []; // [id, quantity before]
    let paid = false;
    return {
      apply: async () => {
        for (const s of sales) {
          const live = inventoryActor.items.get(s.item.id);
          if (!live || quantityOf(live) !== s.available || saleRefusal(live)) throw new Error(loc('SACADIA.Shops.InventoryChanged'));
        }
        const after = netAmount > 0 ? pay(purse, netAmount / r, r) : receive(purse, -netAmount / r, r);
        if (!after) throw new Error(game.i18n.format('SACADIA.Shops.CantAfford', { name: wallet.name }));
        const left = sales.filter((s) => s.available > s.line.quantity).map((s) => ({ _id: s.item.id, 'system.quantity': s.available - s.line.quantity }));
        const gone = sales.filter((s) => s.available <= s.line.quantity).map((s) => s.item.id);
        if (left.length) await inventoryActor.updateEmbeddedDocuments('Item', left);
        if (gone.length) await inventoryActor.deleteEmbeddedDocuments('Item', gone);
        const make = [];
        for (const data of incoming) {
          const source = data._stats?.compendiumSource;
          const stack = !merchandiseKind(data) && source
            && inventoryActor.items.find((i) => i.type === data.type && i._stats?.compendiumSource === source && !merchandiseKind(i));
          if (stack) {
            grown.push([stack.id, quantityOf(stack)]);
            await stack.update({ 'system.quantity': quantityOf(stack) + data.system.quantity });
          } else make.push(data);
        }
        if (make.length) created.push(...(await inventoryActor.createEmbeddedDocuments('Item', make)).map((i) => i.id));
        if (netAmount) { paid = true; await wallet.update({ 'system.money': after }); }
        await tradeNote(wallet, shop, { bought: purchasedItemData.map((d) => [d.name, d.system?.quantity ?? 1]),
          sold: sales.map((x) => [x.item.name, x.line.quantity]), net: netAmount });
      },
      rollback: async () => {
        const ours = created.filter((id) => inventoryActor.items.has(id));
        if (ours.length) await inventoryActor.deleteEmbeddedDocuments('Item', ours);
        const back = grown.filter(([id]) => inventoryActor.items.has(id)).map(([_id, q]) => ({ _id, 'system.quantity': q }));
        if (back.length) await inventoryActor.updateEmbeddedDocuments('Item', back);
        const still = soldBefore.filter((d) => inventoryActor.items.has(d._id));
        const missing = soldBefore.filter((d) => !inventoryActor.items.has(d._id));
        if (still.length) await inventoryActor.updateEmbeddedDocuments('Item', still.map((d) => ({ _id: d._id, 'system.quantity': d.system.quantity ?? 1 })));
        if (missing.length) await inventoryActor.createEmbeddedDocuments('Item', missing, { keepId: true });
        if (paid) await wallet.update({ 'system.money': purse });
      },
    };
  },
};

/** A trade in chat, as buying on the sheet is: who bought and sold what, and what they paid or were paid. */
async function tradeNote(actor, shop, { bought, sold, net }) {
  const esc = foundry.utils.escapeHTML;
  const list = (rows) => rows.map(([name, n]) => (n > 1 ? `${esc(name)} ×${n}` : esc(name))).join(', ');
  const parts = [bought.length ? game.i18n.format('SACADIA.Shops.Buys', { items: list(bought) }) : '',
    sold.length ? game.i18n.format('SACADIA.Shops.Sells', { items: list(sold) }) : '',
    net ? game.i18n.format(net > 0 ? 'SACADIA.Shops.Pays' : 'SACADIA.Shops.IsPaid', { price: adapter.formatPrice(Math.abs(net)) }) : '']
    .filter(Boolean).join('; ');
  const content = game.i18n.format('SACADIA.Shops.Note', { name: esc(actor.name), shop: esc(shop?.name ?? loc('SACADIA.Shops.AShop')), parts });
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="sacadia chat-card note-card">${content}</div>` });
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/** ready: with Augur: Nexus active (and a version with shops), tell it how Sacadia trades. */
export async function registerNexusShops() {
  if (!game.modules.get(NEXUS)?.active) return false;
  let shops;
  try { shops = await import(foundry.utils.getRoute(`modules/${NEXUS}/scripts/api/shops.js`)); } catch { return false; }
  if (typeof shops.registerShopSystemAdapter !== 'function') return false;
  try {
    shops.registerShopProductProvider(compendiumProvider);
    shops.registerShopProductProvider(acquiredProvider);
    shops.registerShopSystemAdapter(adapter);
    for (const s of SHOPS) {
      const name = loc(`SACADIA.Shops.${s.id}.Name`);
      shops.registerShopPreset({
        id: `sacadia:${s.id}`, moduleId: 'sacadia', name, defaultName: name, description: loc(`SACADIA.Shops.${s.id}.Description`),
        icon: s.icon, themeId: 'fantasy', supportedSystems: ['sacadia'], catalogRules: { default: { includeTags: s.tags } },
        ...(s.image && game.modules.get('augur-fantasy')?.active ? { defaultImageId: `augur-fantasy:shops:${s.image}` } : {}),
        defaults: { size: 'standard', includeSpecial: false, maximumLevel: null },
      });
    }
    return true;
  } catch (err) {
    reportError('trading in Augur: Nexus shops', err);
    return false;
  }
}

/** For tests: the adapter and the compendium provider. */
export const nexusShops = { adapter, compendiumProvider, acquiredProvider, product };
