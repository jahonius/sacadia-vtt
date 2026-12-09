/**
 * Sacadia's goods in a shop of Augur: Nexus's (rules/nexus-shops.mjs), the pure parts: what an item costs in silver (the
 * shop's unit), what kind of merchandise it is, which shops sell it, and whether a character can sell it.
 *
 * Which shop sells what follows the rulebook's Bargain Types (p.266, helpers/downtime.mjs BARGAIN_TYPES): every compendium
 * item carries its type in `flags.sacadia.bargain` (src/build-goods.mjs), and each shop below sells a few of them. Its tags
 * are the item's Bargain Type and its goods table, so a shop can pick by either.
 */
import { priceGc } from './goods.mjs';

/** The shop's currency: silver coins, so a 1sc Candle is a whole price. A gold is the world's silver rate. */
export const SHOP_CURRENCY = 'sacadia-sc';
export const PHYSICAL = new Set(['gear', 'armor']);
/** Goods that aren't shop stock: a house is bought, but not over a counter. */
const NOT_STOCK = new Set(['property']);
/** Weapons any merchant of arms keeps; the rest (imbued, or foreign ones with no Bargain Type) are special orders. */
const COMMON_WEAPONS = new Set(['basic-weapons', 'military-weapons']);

/** An item's price in silver (rounded to a whole coin). */
export const priceSilver = (system, rate = 100) => Math.round(priceGc(system, rate) * rate);

/** An item's quantity (armor has none: one). */
export const quantityOf = (item) => Math.max(0, Math.floor(Number(item?.system?.quantity ?? 1) || 0));

/**
 * What kind of merchandise Nexus knows it as: a weapon, armor, a shield, or nothing in particular. A personal good that can
 * be swung (a Torch) is still a good.
 */
export function merchandiseKind(item) {
  if (item?.type === 'armor') return item.system?.shieldSize ? 'shield' : 'armor';
  return item?.system?.weaponType && !item.flags?.sacadia?.goods ? 'weapon' : '';
}

/** The tags a shop picks by: the item's Bargain Type and goods table, and for a weapon, melee or ranged. */
export function shopTags(item) {
  const flags = item?.flags?.sacadia ?? {};
  const tags = [flags.bargain, flags.goods?.table];
  if (merchandiseKind(item) === 'weapon') tags.push(item.system?.range?.type === 'ranged' ? 'ranged-weapon' : 'melee-weapon');
  return [...new Set(tags.filter(Boolean))];
}

/** Whether every merchant of its kind keeps it ('standard'), or it's a special order. */
export function availability(item) {
  const bargain = item?.flags?.sacadia?.bargain;
  if (merchandiseKind(item) === 'weapon') return COMMON_WEAPONS.has(bargain) ? 'standard' : 'special';
  return bargain === 'imbued-weapons' ? 'special' : 'standard';
}

/** Whether an item (or a compendium index entry) belongs in a shop's stock: a priced physical good that isn't property. */
export const isStock = (item) => PHYSICAL.has(item?.type) && !NOT_STOCK.has(item?.flags?.sacadia?.goods?.table)
  && priceSilver(item?.system) > 0;

/**
 * Why a character can't sell an item, or '' when they can. A price of nothing is the shop's to refuse.
 * @param {object} item  an owned item
 * @returns {string} an i18n key, or ''
 */
export function saleRefusal(item) {
  if (!PHYSICAL.has(item?.type)) return 'SACADIA.Shops.NotGoods';
  if (!quantityOf(item)) return 'SACADIA.Shops.NoneLeft';
  if (item.system?.equipped) return 'SACADIA.Shops.Equipped';
  if (item.flags?.sacadia?.lit) return 'SACADIA.Shops.Lit';
  return '';
}

/**
 * The items to create for a purchase of `quantity`: goods stack in one item; weapons and armor are one item each (a
 * weapon brings its own attack).
 * @param {object} data  the item's source data
 * @returns {object[]}
 */
export function deliveries(data, quantity) {
  const n = Math.max(0, Math.floor(quantity));
  if (!n) return [];
  const one = (q) => { const d = structuredClone(data); d.system = { ...d.system, quantity: q }; return d; };
  return merchandiseKind(data) ? Array.from({ length: n }, () => one(1)) : [one(n)];
}

/**
 * The shops: each sells some of the rulebook's Bargain Types (p.266), by their tags. `special` stocks special orders by
 * default (imbued weapons). Names and descriptions are i18n keys (SACADIA.Shops.<id>.Name / .Description).
 */
export const SHOPS = [
  { id: 'outfitter', icon: 'fas fa-backpack', image: 'adventurer', tags: ['adventuring', 'travel', 'baggage', 'illumination'] },
  { id: 'weaponsmith', icon: 'fas fa-hammer', image: 'weaponsmith', tags: ['basic-weapons', 'military-weapons', 'imbued-weapons', 'melee-weapon'] },
  { id: 'bowyer', icon: 'fas fa-bullseye', image: 'bowyer', tags: ['ranged-weapon'] },
  { id: 'armorer', icon: 'fas fa-shield-halved', image: 'armorer', tags: ['armor', 'shields', 'adornments'] },
  { id: 'tailor', icon: 'fas fa-shirt', tags: ['clothes', 'clothing-add-ons'] },
  { id: 'jeweler', icon: 'fas fa-gem', image: 'curio', tags: ['armor-trinkets', 'miscellany'] },
  { id: 'scribe', icon: 'fas fa-feather', tags: ['literary'] },
  { id: 'crafter', icon: 'fas fa-screwdriver-wrench', tags: ['crafting-kits', 'craft-ingredients'] },
  { id: 'cookware', icon: 'fas fa-mortar-pestle', tags: ['cooking'] },
  { id: 'stable', icon: 'fas fa-horse', tags: ['mounts'] },
  { id: 'trader', icon: 'fas fa-scale-balanced', tags: ['trade-goods'] },
];
