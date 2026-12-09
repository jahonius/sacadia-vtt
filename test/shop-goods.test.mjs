import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SHOPS, priceSilver, quantityOf, merchandiseKind, shopTags, availability, isStock, saleRefusal, deliveries } from "../module/helpers/shop-goods.mjs";
import { BARGAIN_TYPES } from "../module/helpers/downtime.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKS = ["equipment-goods", "equipment-trinkets", "equipment-home", "equipment-weapons", "equipment-armor", "equipment-shields", "equipment-adornments"];
const docs = PACKS.flatMap((pack) => fs.readdirSync(path.join(ROOT, "src/packs", pack)).filter((f) => f.endsWith(".json") && !f.startsWith("_"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "src/packs", pack, f), "utf8"))));
const named = (name) => docs.find((d) => d.name === name);
const lang = JSON.parse(fs.readFileSync(path.join(ROOT, "lang/en.json"), "utf8")).SACADIA.Shops;

test("shops: prices are whole silver at the world's rate", () => {
  assert.equal(priceSilver(named("Candle").system, 100), 1, "a 1sc Candle");
  assert.equal(priceSilver(named("Longsword").system, 100), 5500, "55gc");
  assert.equal(priceSilver(named("Longsword").system, 10), 550, "at 10 silver to the gold");
  assert.equal(quantityOf(named("Longsword")), 1);
  assert.equal(quantityOf({ type: "armor", system: {} }), 1, "armor has no quantity: one");
});

test("shops: weapons, armor and shields are the kinds Nexus knows; ranged weapons are tagged so", () => {
  assert.equal(merchandiseKind(named("Longsword")), "weapon");
  assert.equal(merchandiseKind(named("Candle")), "");
  assert.equal(merchandiseKind(named("Torch")), "", "a good you can swing is still a good");
  assert.deepEqual(shopTags(named("Torch")), ["illumination"]);
  assert.equal(deliveries(named("Torch"), 3).length, 1, "torches stack");
  assert.ok(docs.filter((d) => d.type === "armor").every((d) => ["armor", "shield"].includes(merchandiseKind(d))));
  assert.ok(docs.some((d) => merchandiseKind(d) === "shield"));
  assert.deepEqual(shopTags(named("Shortbow")), ["basic-weapons", "ranged-weapon"]);
  assert.deepEqual(shopTags(named("Longsword")), ["military-weapons", "melee-weapon"]);
  assert.ok(shopTags(named("Amphora (Bronze)")).includes("baggage"));
});

test("shops: imbued weapons, and weapons in no Bargain Type, are special orders", () => {
  assert.equal(availability(named("Longsword")), "standard");
  assert.equal(availability(named("Athame")), "special", "imbued");
  assert.equal(availability(named("Shuriken")), "special", "no Bargain Type");
  assert.equal(availability(named("Candle")), "standard");
});

test("shops: every priced good in the compendiums is sold by one of the shops; property isn't stock", () => {
  const stock = docs.filter(isStock);
  assert.ok(stock.length > 250, `${stock.length}`);
  assert.ok(!stock.some((d) => d.flags.sacadia?.goods?.table === "property"), "no houses over the counter");
  const unsold = stock.filter((d) => !SHOPS.some((s) => s.tags.some((t) => shopTags(d).includes(t))));
  // Furnishings and illumination with no Bargain Type are the GM's to stock (Nexus's catalog has them).
  const left = unsold.filter((d) => !["furnishings"].includes(d.flags.sacadia?.goods?.table));
  assert.deepEqual(left.map((d) => d.name), []);
});

test("shops: each shop sells real Bargain Types (or a goods table, or melee/ranged), and has its name and description", () => {
  const tags = new Set(docs.flatMap(shopTags));
  const bargain = new Set(BARGAIN_TYPES.map((t) => t.table).filter(Boolean));
  for (const s of SHOPS) {
    for (const t of s.tags) assert.ok(tags.has(t), `${s.id}: ${t} is on some item`);
    assert.ok(s.tags.some((t) => bargain.has(t) || t.endsWith("-weapon")), `${s.id} sells a Bargain Type`);
    assert.ok(lang[s.id]?.Name && lang[s.id]?.Description, s.id);
  }
  // Every Bargain Type a shop could sell (not homes, not the GM's magic items) has a shop.
  for (const t of BARGAIN_TYPES.filter((b) => b.table && b.table !== "homes")) assert.ok(SHOPS.some((s) => s.tags.includes(t.table)), t.name);
});

test("shops: a character can't sell what's worn, lit or used up", () => {
  const torch = structuredClone(named("Torch") ?? named("Candle"));
  assert.equal(saleRefusal(torch), "");
  assert.equal(saleRefusal({ ...torch, system: { ...torch.system, equipped: true } }), "SACADIA.Shops.Equipped");
  assert.equal(saleRefusal({ ...torch, flags: { sacadia: { ...torch.flags.sacadia, lit: true } } }), "SACADIA.Shops.Lit");
  assert.equal(saleRefusal({ ...torch, system: { ...torch.system, quantity: 0 } }), "SACADIA.Shops.NoneLeft");
  assert.equal(saleRefusal({ type: "ability", system: {} }), "SACADIA.Shops.NotGoods");
});

test("shops: goods bought arrive as one stack; weapons and armor one each", () => {
  const candles = deliveries(named("Candle"), 5);
  assert.equal(candles.length, 1);
  assert.equal(candles[0].system.quantity, 5);
  const swords = deliveries(named("Longsword"), 2);
  assert.deepEqual(swords.map((d) => d.system.quantity), [1, 1]);
  assert.equal(deliveries(named("Buckler") ?? docs.find((d) => d.type === "armor"), 2).length, 2);
  assert.deepEqual(deliveries(named("Candle"), 0), []);
  swords[0].system.quantity = 9;
  assert.equal(named("Longsword").system.quantity ?? 1, 1, "copies, not the source");
});
