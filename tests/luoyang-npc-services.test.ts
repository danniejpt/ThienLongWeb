import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyEquipmentAction, initialEquipmentState, restoreEquipmentState, type BagItem,
  type EquipmentAction, type EquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { listLuoyangGuideDestinations } from "../app/(game)/(lac-duong)/travel-guide";
import { GAME_MAPS } from "../app/(game)/(lac-duong)/game-maps";
import { AUTO_RONG_VIET_VOUCHER_ID } from "../lib/lac-duong-combat/auto-rong-viet-voucher";
import { combatStatsFor, createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { BASIC_STEALTH } from "../lib/lac-duong-combat/basic-skills";
import styles from "../lib/luoyang-appearance-services.generated.json";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { APPEARANCE_FEE, APPEARANCE_NPC_IDS, PHARMACY_NPC_ID } from "../lib/luoyang-npc-services";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";
import { ELEMENTAL_MEDICINE_GROUP, NPC_PHARMACY_STOCK } from "../lib/npc-pharmacy";

const character = { ...defaultLuoyangAppearance("female"), name: "Khách Thử" };
const at = 1_000;
const buy = (templateId: number, quantity = 1) =>
  ({ type: "buyMedicine", templateId, quantity } as const);

function itemInBag(equipment: EquipmentState, templateId: number): BagItem {
  const found = Object.values(equipment.bag).flat().find(item => item?.itemId === templateId);
  assert.ok(found);
  return found;
}

test("pharmacy sells elemental medicines only and preserves sold stacks and original resale values", () => {
  const initial = initialEquipmentState(character);
  initial.wallet.gold = 1_500 * 10_000;
  assert.equal(applyEquipmentAction(initial, buy(30005033)).ok, false);
  const adjust = (state: EquipmentState, action: EquipmentAction) => applyEquipmentAction(state, action, { nearPharmacy: true });
  assert.equal(adjust(initial, buy(30001001)).ok, false);
  assert.equal(adjust(initial, buy(30002001)).ok, false);
  const bought = adjust(initial, buy(30005033, 2));
  assert.ok(bought.ok);
  assert.equal(bought.state.wallet.gold, initial.wallet.gold - 1_000 * 10_000);
  const gem = itemInBag(bought.state, 50313004);
  const sold = adjust(bought.state, { type: "sellAtPharmacy", itemId: gem.id });
  assert.ok(sold.ok);
  assert.equal(sold.state.wallet.gold - bought.state.wallet.gold, 2_000);
  assert.ok(!sold.state.bag.materials.some(item => item?.id === gem.id));
  const [entry] = sold.state.npcShopBuyback!;
  assert.deepEqual(entry.item, gem);
  const restored = restoreEquipmentState(JSON.stringify(sold.state));
  const repurchased = adjust(restored, { type: "buyBackAtPharmacy", saleId: entry.saleId });
  assert.ok(repurchased.ok);
  assert.deepEqual(itemInBag(repurchased.state, gem.itemId), gem);
  assert.equal(repurchased.state.wallet.gold, bought.state.wallet.gold);
  assert.equal(adjust(repurchased.state, { type: "buyBackAtPharmacy", saleId: entry.saleId }).ok, false);

  const withVoucher = applyEquipmentAction(initial, { type: "pickupLoot",
    item: { itemId: AUTO_RONG_VIET_VOUCHER_ID, quantity: 1, voucherSerial: 1 } }).state;
  const voucher = itemInBag(withVoucher, AUTO_RONG_VIET_VOUCHER_ID);
  const denied = adjust(withVoucher, { type: "sellAtPharmacy", itemId: voucher.id });
  assert.equal(denied.state, withVoucher);
  assert.equal(denied.ok, false);
  assert.match(denied.message, /phiếu thưởng Auto/);
});

test("one elemental potion changes actual combat attack for one minute and can be cancelled", async () => {
  const geometry = await loadWorldGeometry();
  const { state, equipment } = initialWorld(character, at);
  state.combat.position = geometry.npcs.get(PHARMACY_NPC_ID)!;
  equipment.wallet.gold = 2_000 * 10_000;
  const world = new GameWorld(state, equipment, geometry, undefined, undefined, character);
  const potions = NPC_PHARMACY_STOCK;
  assert.equal(potions.length, 4);
  for (const potion of potions) {
    assert.equal(potion.price, 500 * 10_000);
    assert.ok(world.perform({ type: "equipment", intent: buy(potion.id) }).ok);
  }
  const take = (id: number) => world.perform({
    type: "equipment", intent: { type: "useMedicine", itemId: itemInBag(world.equipment, id).id },
  });
  const first = potions[0];
  const initialAttack = combatStatsFor(world.view(0, false).combat, "player").attack;
  assert.ok(take(first.id).ok);
  const combat = world.view(0, false).combat;
  const status = combat.statuses.player.find(entry => entry.status.group === ELEMENTAL_MEDICINE_GROUP)!;
  assert.equal(status.expiresAt, at + 60_000);
  assert.equal(combatStatsFor(combat, "player").attack[first.effect.element], initialAttack[first.effect.element] + 500);
  assert.equal(take(potions[1].id).ok, false);
  assert.ok(world.perform({ type: "cancelBuff", instanceId: status.instanceId }).ok);
  assert.deepEqual(combatStatsFor(world.view(0, false).combat, "player").attack, initialAttack);
  assert.equal(take(potions[1].id).message, "Dược phẩm đang hồi.");
  world.advance(at + 10_000);
  const next = take(potions[1].id);
  assert.ok(next.ok, next.message ?? "Medicine should be usable after its cooldown");
  world.advance(at + 70_000);
  assert.equal(world.view(0, false).combat.statuses.player.some(entry => entry.status.group === ELEMENTAL_MEDICINE_GROUP), false);
});

test("manual cancellation uses the original flag and refuses harmful effects", () => {
  const catalog = getCombatCatalog();
  const positive = BASIC_STEALTH.effects.find(effect => effect.kind === "status");
  assert.ok(positive?.kind === "status");
  const apply = (state: ReturnType<typeof createCombatState>, status: typeof positive.status) =>
    updateCombat(state, { type: "applyStatus", recipient: "player", status }, catalog, at);
  let combat = apply(createCombatState(at), positive.status);
  combat = apply(combat, { id: 1, label: "Định thân", kind: "debuff", presentationId: 1, durationMs: 10_000, moveLocked: true });
  const [buff, debuff] = combat.statuses.player;
  const rejected = updateCombat(combat, { type: "cancelBuff", instanceId: debuff.instanceId }, catalog, at);
  assert.equal(rejected.statuses.player.length, 2);
  const cancelled = updateCombat(rejected, { type: "cancelBuff", instanceId: buff.instanceId }, catalog, at);
  assert.deepEqual(cancelled.statuses.player.map(entry => entry.status.label), ["Định thân"]);
});

test("the three appearance services charge five gold only at the correct NPC and preserve the new look", async () => {
  const geometry = await loadWorldGeometry();
  const cases = [
    { kind: "hair", color: "#811d2f" },
    { kind: "hairstyle", hairId: styles.hairstyle.female.find(id => id !== character.hairId)! },
    { kind: "face", faceId: styles.face.female.find(id => id !== character.faceId)! },
  ] as const;
  for (const choice of cases) {
    const { state, equipment } = initialWorld(character, at);
    state.combat.position = geometry.npcs.get(APPEARANCE_NPC_IDS[choice.kind])!;
    const world = new GameWorld(state, equipment, geometry, undefined, undefined, character);
    assert.ok(world.perform({ type: "changeAppearance", choice }).ok);
    const next = world.view(0, true).appearance!;
    assert.equal(next[choice.kind === "hair" ? "hairColor" : choice.kind === "face" ? "faceId" : "hairId"],
      choice.kind === "hair" ? choice.color : choice.kind === "face" ? choice.faceId : choice.hairId);
    assert.equal(world.equipment.wallet.gold, equipment.wallet.gold - APPEARANCE_FEE);
    assert.equal(world.perform({ type: "changeAppearance", choice }).code, "appearance_unchanged");
    assert.equal(world.equipment.wallet.gold, equipment.wallet.gold - APPEARANCE_FEE);
    assert.deepEqual(world.checkpoint().changes, [{ type: "appearance", appearance: next }]);
  }
  const { state, equipment } = initialWorld(character, at);
  const world = new GameWorld(state, equipment, geometry, undefined, undefined, character);
  assert.equal(world.perform({ type: "changeAppearance", choice: cases[0] }).code, "npc_out_of_range");
});

test("the travel guide keeps all four service NPC IDs and command receipts validate the new inputs", async () => {
  const geometry = await loadWorldGeometry();
  const points = { 47: [91, -30], 113: [95, -30], 115: [93, -30], 131: [-24, 8] };
  const npcs = Object.entries(points).map(([id, [x, z]]) => ({ id: Number(id), name: id, x, z }));
  const { bounds } = JSON.parse(await readFile("public/assets/lac-duong-local/" + GAME_MAPS.luoyang.layout, "utf8"));
  const listed = listLuoyangGuideDestinations(bounds, npcs);
  for (const npc of npcs) {
    const destination = listed.find(entry => entry.serviceNpc === npc.id);
    assert.ok(destination);
    assert.deepEqual(destination.point, geometry.npcs.get(npc.id));
  }
  const envelope = { type: "action", seq: 1, id: randomUUID() };
  assert.ok(parseGameMessage({ ...envelope, action: { type: "changeAppearance", choice: { kind: "hair", color: "#811d2f" } } }));
  assert.equal(parseGameMessage({ ...envelope, action: { type: "equipment", intent: buy(30005033, 21) } }), null);
  assert.equal(parseGameMessage({ ...envelope, id: undefined, action: { type: "cancelBuff", instanceId: 3 } }), null);
});
