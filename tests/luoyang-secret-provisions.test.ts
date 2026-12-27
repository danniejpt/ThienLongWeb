import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { applyEquipmentAction, bossEquipmentItem, describeLootDrop, EQUIPMENT_TEMPLATES, initialEquipmentState, isPlainGear, restoreEquipmentState, rollTenStarLoot, SHOP_OFFERS,
  UPGRADE_BUNDLES } from "../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { combatMovementMultiplier, combatStatsFor, createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import { engravedSkillId } from "../lib/lac-duong-combat/engraving";
import { calculateCombatDamage } from "../lib/lac-duong-combat/math";
import { DUMMY_POSITION, DUMMY_STATS, type CombatState, type CombatStats } from "../lib/lac-duong-combat/model";
import { enhancePercent } from "../lib/lac-duong-combat/refinement";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld, type Multiplayer } from "../lib/luoyang-online/world";
import { NPC_PHARMACY_ASSETS, npcMedicine, SECRET_PROVISIONS } from "../lib/npc-pharmacy";
import { PROVISIONS, SECRET_FOOD_GROUP, SECRET_MEDICINE_GROUP } from "../lib/secret-provisions";

const catalog = getCombatCatalog();
const at = 1_800_000_000_000;
function fighter(stats: Partial<CombatStats> = {}): CombatState {
  const state = createCombatState(at);
  return { ...state, schoolId: 0, position: { x: DUMMY_POSITION.x, z: DUMMY_POSITION.z + 2 }, player: { ...state.player, armed: true, stats: { ...state.player.stats, ...stats } } };
}
const use = (state: CombatState, itemId: number, now = state.now) => updateCombat(state, { type: "useMedicine", itemId }, catalog, now);
const active = (state: CombatState, group: string) => state.statuses.player.filter(({ status }) => status.group === group);
const id = (name: string) => PROVISIONS.find(item => item.name === name)!.id;

test("every secret food and medicine has a picture, a text and exactly one way to get it", () => {
  assert.deepEqual([PROVISIONS.filter(({ food }) => !food).length, PROVISIONS.filter(({ food }) => food).length], [22, 28]);
  assert.equal(new Set(PROVISIONS.map(item => item.id)).size, 50);
  assert.equal(new Set(PROVISIONS.map(item => item.statusId)).size, 50);
  const dropped = new Set(UPGRADE_BUNDLES.map(([bundle]) => bundle.itemId as number));
  for (const item of SECRET_PROVISIONS) {
    assert.ok(existsSync(`public${NPC_PHARMACY_ASSETS}${item.icon}.png`), item.icon);
    assert.doesNotMatch(item.description, /undefined|NaN/);
    const { grade, food } = PROVISIONS.find(entry => entry.id === item.id)!, best = grade > (food ? 7 : 6);
    assert.equal(SHOP_OFFERS.some(offer => offer.itemId === item.id), !best, item.name);
    assert.equal(dropped.has(item.id), best, item.name);
    const used = use(fighter(), item.id);
    assert.equal(active(used, food ? SECRET_FOOD_GROUP : SECRET_MEDICINE_GROUP).length, 1, item.name);
  }
});

test("food lasts an hour and only one kind works", () => {
  const before = fighter(), full = before.player.maxHp;
  const first = use(before, id("Gà Hầm Hạt Dẻ"));
  assert.equal(first.player.maxHp, full + 9_030);
  assert.equal(active(first, SECRET_FOOD_GROUP)[0].expiresAt, at + 3_600_000);
  assert.equal(active(use(first, id("Há Cảo Thủy Tinh")), SECRET_FOOD_GROUP)[0].status.label, "Gà Hầm Hạt Dẻ", "still cooling down");
  const second = use(first, id("Chè Ngân Nhĩ Đường Phèn"), at + 10_000);
  assert.equal(second.player.maxHp, full);
  assert.deepEqual(active(second, SECRET_FOOD_GROUP).map(({ status }) => status.label), ["Chè Ngân Nhĩ Đường Phèn"]);
  const base = combatStatsFor(before, "player"), raised = combatStatsFor(second, "player");
  assert.equal(raised.attack.ice, Math.round((base.attack.ice + 100) * 1.03));
  assert.equal(raised.critical, base.critical + 20);
  assert.equal(raised.penetration.ice, base.penetration.ice + 50);
  const dead = updateCombat(first, { type: "forfeit" }, catalog, at + 1);
  assert.equal(active(updateCombat(dead, { type: "releaseSpirit" }, catalog, at + 2), SECRET_FOOD_GROUP).length, 1);
});

test("Sinh Tân strengthens food and Di Thần prolongs only the 20-second medicine", () => {
  const state = fighter({ features: { 7: 15, 8: 10 } });
  assert.equal(use(state, id("Gà Hầm Hạt Dẻ")).player.maxHp - state.player.maxHp, Math.round(9_030 * 1.15));
  assert.equal(active(use(state, id("Minh Ngộ Đan")), SECRET_MEDICINE_GROUP)[0].expiresAt, at + 30_000);
  const quick = use(state, id("Kiện Hành Tán"));
  assert.equal(active(quick, SECRET_MEDICINE_GROUP)[0].expiresAt, at + 8_000);
  assert.equal(combatMovementMultiplier(quick), combatMovementMultiplier(state) + 0.25);
});

test("medicine changes rates, and a weaker one of the same kind is refused", () => {
  const strong = use(fighter(), id("Cực Phẩm Tồi Hàn Đan"));
  assert.equal(combatStatsFor(strong, "player").resistanceFloor!.ice, 20);
  assert.equal(strong.cooldowns["medicine:179"], at + 60_000);
  const ready = { ...strong, cooldowns: {} };
  assert.equal(active(use(ready, id("Tồi Hàn Đan")), SECRET_MEDICINE_GROUP)[0].status.label, "Cực Phẩm Tồi Hàn Đan");
  assert.equal(active(use(ready, id("Tồi Hàn Đan")), SECRET_MEDICINE_GROUP).length, 1);
  assert.equal(active(use(ready, id("Luyện Diễm Đan")), SECRET_MEDICINE_GROUP)[0].status.label, "Luyện Diễm Đan");
  assert.equal(combatStatsFor(use(fighter({ features: { 18: 2 } }), id("Ngưng Thần Hoàn")), "player").features![18], 17);
  const all = use(fighter(), id("Thập Toàn Diệu Dược"));
  assert.ok(all.player.maxHp > fighter().player.maxHp && combatStatsFor(all, "player").attack.external > fighter().player.stats.attack.external);
  const guarded = combatStatsFor(use(fighter(), id("Canh Nhân Sâm Quế Chi")), "player");
  const traits = { external: 0, internal: 0, ice: 1, fire: 0, mystic: 0, poison: 0 }, blow = { kind: "damage", recipient: "dummy", attackAdd: { ice: 10_000 } } as const;
  const hurt = (defender: CombatStats) => calculateCombatDamage(DUMMY_STATS, defender, traits, blow, false).channels.ice;
  assert.equal(hurt(guarded), Math.round(hurt(fighter().player.stats) * 0.95));
});

test("critical medicine deepens critical blows", () => {
  const skillId = engravedSkillId(0, "skill1");
  const damage = (medicine?: number) => {
    let state = fighter({ attack: { external: 10_000, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 }, accuracy: 1_000_000, critical: 1_000_000 });
    state = { ...state, selectedTarget: "dummy", position: { x: DUMMY_POSITION.x, z: DUMMY_POSITION.z + 1 }, player: { ...state.player, rage: 1_000 } };
    if (medicine) state = use(state, medicine);
    let next = updateCombat(state, { type: "cast", skillId }, catalog, at, () => 0.5);
    for (let now = at + 100; now <= at + 3_000; now += 100) next = updateCombat(next, { type: "advance" }, catalog, now, () => 0.5);
    return next.events.filter(event => event.kind === "damage" && event.target === "dummy").map(event => event.amount!)[0];
  };
  assert.ok(damage() > 0);
  assert.ok(Math.abs(damage(id("Phá Nhạc Tán")) - damage() * 1.3) <= 1);
});

test("Ngự Kháng also stops the blows of ordinary monsters", () => {
  const hit = (chance: number) => updateCombat(fighter({ features: { 13: chance } }), { type: "takeDamage", amount: 500, source: "mob:one" }, catalog, at);
  assert.equal(hit(100).player.hp, fighter().player.hp);
  assert.equal(hit(100).events.at(-1)!.label, "Ngự Kháng");
  assert.equal(hit(0).player.hp, fighter().player.hp - 500);
});

test("the bag sells, picks up, uses and saves secret provisions but the pharmacy does not trade them", () => {
  let state = initialEquipmentState({ name: "Thử" });
  state.wallet = { ...state.wallet, gold: 1_000_000_000, knb: 1_000 };
  const chicken = id("Gà Hầm Hạt Dẻ"), best = id("Kim Thang Phật Nhảy Tường");
  assert.equal(applyEquipmentAction(state, { type: "buyMedicine", templateId: chicken, quantity: 1 }, { nearPharmacy: true }).ok, false);
  const bought = applyEquipmentAction(state, { type: "purchase", offerId: `knb-${chicken}`, quantity: 3 });
  assert.ok(bought.ok, bought.message);
  assert.equal(bought.state.wallet.knb, 1_000 - 105);
  const drop = { kind: "medicine", itemId: best, quantity: 5 } as const;
  assert.equal(describeLootDrop(drop, "x").name, "Kim Thang Phật Nhảy Tường");
  const picked = applyEquipmentAction(bought.state, { type: "pickupLoot", item: drop });
  assert.ok(picked.ok, picked.message);
  state = picked.state;
  assert.deepEqual(restoreEquipmentState(JSON.stringify(state)), state);
  const stack = state.bag.items.find(item => item?.kind === "medicine" && item.itemId === best)!;
  const eaten = applyEquipmentAction(state, { type: "useMedicine", itemId: stack.id }, { combat: fighter() });
  assert.equal(eaten.medicineId, best);
  assert.equal(npcMedicine(best)!.sellPrice, 0);
});

test("Sinh Tân stays in place while the food works", () => {
  const template = [...EQUIPMENT_TEMPLATES.values()].find(item => isPlainGear(item) && item.equipPoint === 6 && item.requiredLevel >= 80)!;
  const state = initialEquipmentState({ name: "Thử" });
  const item = bossEquipmentItem(rollTenStarLoot(() => 0.5, [template]), "item-900");
  delete item.unidentified;
  item.engraving = { kind: 0, level: 10, advance: 50, exp: 0, feature: 7 };
  state.equipped[6] = item;
  const full = use(fighter(), id("Gà Hầm Hạt Dẻ"));
  const refused = applyEquipmentAction(state, { type: "unequip", slot: 6 }, { combat: full });
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Sinh Tân/);
  const carved = applyEquipmentAction(state, { type: "engravingFeature", itemId: item.id, feature: null }, { combat: full, nearEngravingNpc: true });
  assert.match(carved.message, /Sinh Tân/);
  assert.ok(applyEquipmentAction(state, { type: "unequip", slot: 6 }, { combat: { ...full, now: at + 3_600_001 } }).ok);
});

test("enhancement uses the small column of the original at these places", () => {
  for (let point = 0; point <= 18; point++) assert.equal(enhancePercent(point, 9), [0, 2, 8, 9, 10, 12, 13, 16, 17, 18].includes(point) ? 195 : 390, String(point));
});

test("a guild feast feeds the members nearby, at most thirty, and only outside the city", async () => {
  const map = await loadWorldGeometry(), songshan = createSongshanState();
  const feast = id("Yến Tiệc Dê Bò Nướng"), worlds: GameWorld[] = [];
  const connectedPeers: Multiplayer["connectedPeers"] = () => worlds.map(world => ({ world, character: { ...defaultLuoyangAppearance("male"), name: "Khách" }, wake() {} }));
  const add = (guild: "thanh-long" | "bach-ho", x: number, place: "songshan" | "luoyang" = "songshan") => {
    const { state, equipment } = initialWorld({ ...defaultLuoyangAppearance("male"), name: `Khách ${worlds.length}` }, at);
    const spot = map.maps[place].spawn;
    state.map = place;
    state.combat.position = { x: spot.x + x, z: spot.z };
    equipment.bag.items[equipment.bag.items.indexOf(null)] = { kind: "medicine", id: "item-900", itemId: feast, quantity: 2, bound: false, locked: false };
    const world = new GameWorld(state, equipment, map, undefined, { playerId: `p${worlds.length}`, songshan, songshanGeneration: "test", connectedPeers });
    world.setGuild(guild);
    worlds.push(world);
    return world;
  };
  const host = add("thanh-long", 0), rival = add("bach-ho", 0.1), far = add("thanh-long", 30), city = add("thanh-long", 0, "luoyang");
  const guests = Array.from({ length: 31 }, (_, index) => add("thanh-long", index / 100));
  const eat = (world: GameWorld) => world.perform({ type: "equipment", intent: { type: "useMedicine", itemId: "item-900" } });
  assert.match(eat(city).message ?? "", /ngoài thành/);
  const result = eat(host);
  assert.ok(result.ok, result.message ?? "");
  for (const world of worlds) world.advance(at + 100);
  const fed = (world: GameWorld) => active(world.view(0, false).combat, SECRET_FOOD_GROUP).length === 1;
  assert.deepEqual([fed(host), fed(rival), fed(far), fed(city)], [true, false, false, false]);
  assert.equal(guests.filter(fed).length, 29);
  const guest = guests[0].view(0, false).combat;
  assert.equal(guest.cooldowns["medicine:119"], undefined);
  assert.equal(host.view(0, false).combat.cooldowns["medicine:119"], at + 20_000);
});
