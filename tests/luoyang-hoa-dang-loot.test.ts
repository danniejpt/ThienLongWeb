import assert from "node:assert/strict";
import test from "node:test";
import { applyEquipmentAction, GEM_ITEMS, initialEquipmentState, STACK_LIMIT } from "../app/(game)/(lac-duong)/equipment-state";
import { HOA_DANG_DAILY_COUNT, HOA_DANG_HAMMER, HOA_DANG_ITEM, HOA_DANG_PROTECTION, HOA_DANG_PROTECTION_PRICE,
  type HoaDangDrop } from "../lib/hoa-dang";
import { HOA_DANG_VOUCHER_DROP_PERCENT } from "../lib/lac-duong-combat/auto-rong-viet-voucher";
import { SONGSHAN_CHARM, SONGSHAN_GOLD } from "../lib/lac-duong-combat/songshan";
import { rollBreakReward, rollFlightRewards } from "../lib/luoyang-online/hoa-dang-loot";

test("a full bag only accepts a purchase or daily gift when the matching stack has enough space", () => {
  const state = initialEquipmentState();
  state.bag.items = state.bag.items.map(() => ({ kind: "loot", itemId: HOA_DANG_PROTECTION, id: "item-" + state.nextId++,
    quantity: STACK_LIMIT, bound: false, locked: false }));
  const [protection] = state.bag.items;
  assert.ok(protection?.kind === "loot");
  protection.quantity--;
  const purchase = { type: "purchase", offerId: "knb-" + HOA_DANG_PROTECTION } as const;
  assert.deepEqual(applyEquipmentAction(state, { ...purchase, quantity: 2 }),
    { state, ok: false, message: "Ngăn Đạo cụ không đủ chỗ." });
  assert.equal(protection.quantity, STACK_LIMIT - 1);
  const bought = applyEquipmentAction(state, purchase);
  assert.ok(bought.ok);
  assert.equal(bought.state.wallet.knb, state.wallet.knb - HOA_DANG_PROTECTION_PRICE);
  const boughtStack = bought.state.bag.items[0];
  assert.ok(boughtStack?.kind === "loot");
  assert.equal(boughtStack.quantity, STACK_LIMIT);

  const lantern = { ...protection, itemId: HOA_DANG_ITEM, bound: true, quantity: STACK_LIMIT - HOA_DANG_DAILY_COUNT + 1 };
  state.bag.items[0] = lantern;
  const claim = { type: "grantHoaDang" } as const;
  assert.deepEqual(applyEquipmentAction(state, claim), { state, ok: false, message: "Ngăn Đạo cụ không đủ chỗ." });
  assert.equal(lantern.quantity, STACK_LIMIT - HOA_DANG_DAILY_COUNT + 1);
  lantern.quantity--;
  const given = applyEquipmentAction(state, claim);
  assert.ok(given.ok);
  const givenStack = given.state.bag.items[0];
  assert.ok(givenStack?.kind === "loot");
  assert.equal(givenStack.quantity, STACK_LIMIT);
});

function rewardType(item: HoaDangDrop) {
  if ("affixes" in item) {
    assert.ok(item.affixes.length > 0);
    return "equipment";
  }
  if ("kind" in item && (item.kind === "material" || item.kind === "medicine")) {
    assert.ok(item.quantity >= 1);
    return "material";
  }
  if ("kind" in item) return "gem" + GEM_ITEMS.get(item.itemId)?.level;
  if ("knbValue" in item) return "knb" + item.knbValue;
  if ("goldValue" in item) {
    assert.equal(item.itemId, SONGSHAN_GOLD);
    return "gold" + item.goldValue;
  }
  if (item.itemId === SONGSHAN_CHARM) return "charm";
  if (item.itemId === HOA_DANG_HAMMER) return "hammer";
  throw new Error("Unexpected Hoa Dang reward " + item.itemId);
}

test("every flight reward has its own roll with the exact configured threshold", () => {
  const rewards = ["equipment", "charm", "gem8", "gem9", "knb10000", "gold10", "hammer", "material"];
  const chances = [20, 30, 20, 10, 50, 50, 70, 20];
  assert.deepEqual(rollFlightRewards(() => 0).map(rewardType), rewards);
  for (const [index, percent] of chances.entries()) {
    function rolls(target: number) {
      let used = 0;
      return rollFlightRewards(() => used++ === index ? target : 0.99).map(rewardType);
    }
    assert.deepEqual(rolls((percent - 0.5) / 100), [rewards[index]]);
    assert.deepEqual(rolls(percent / 100), []);
  }
  assert.equal(HOA_DANG_VOUCHER_DROP_PERCENT, 3);
});

test("each broken lantern rolls a single reward across all 100 percentage points", () => {
  const frequency = new Map<string, number>();
  for (let percent = 0; percent < 100; percent++) {
    let first = true;
    const item = rollBreakReward(() => {
      if (!first) return 0.42;
      first = false;
      return (percent + 0.5) / 100;
    });
    const name = rewardType(item);
    frequency.set(name, (frequency.get(name) ?? 0) + 1);
  }
  assert.deepEqual(Object.fromEntries(frequency), { equipment: 15, charm: 15, gem8: 10, knb5000: 30, gold10: 30 });
});
