import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { equipmentAppearance } from "../app/(game)/(lac-duong)/equipped-appearance";
import { test } from "node:test";
import { applyEquipmentAction, bossEquipmentItem, EQUIPMENT_TEMPLATES, gearBase, getCharacterStats, initialEquipmentState, isPlainGear, MATERIAL_ITEMS, materialCount,
  restoreEquipmentState, rollTenStarLoot, rollUpgradeLoot, SHOP_OFFERS, trainWornSoul, UPGRADE_BUNDLES, type EquipmentAction, type EquipmentItem, type EquipmentState,
} from "../app/(game)/(lac-duong)/equipment-state";
import { FORGE_NPCS } from "../app/(game)/(lac-duong)/forge-npcs";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { createCombatState, pullDuelOpponent, pushDuelOpponent, skillReach, updateCombat } from "../lib/lac-duong-combat/engine";
import { ADVANCE_TOOL_ITEMS, advanceLeft, advanceRefund, ENGRAVING_FEATURES, ENGRAVING_MATERIALS, ENGRAVINGS, engravedSkillId, engravingProductId, engravingValue, FEATURE_BOOKS,
  FEATURE_STEPS, temperEngraving, USABLE_FEATURES, validEngraving, type EngravingData } from "../lib/lac-duong-combat/engraving";
import { newSoul, rollSoulGrowth, SOUL_COMBAT_SKILLS, SOUL_LINES, SOUL_MATERIALS, SOUL_SLOT, SOUL_STONES, soulEffectIds, soulExp, soulLineValue, soulPassivePercent, soulQuickRecipe, soulSkill, soulSkillEffect,
  soulStats, SOULS, validSoul, type SoulData } from "../lib/lac-duong-combat/martial-soul";
import { newTattoo, TATTOO_ITEM_ID } from "../lib/lac-duong-combat/dragon-tattoo";
import { HIDDEN_WEAPONS, newHiddenWeapon } from "../lib/lac-duong-combat/hidden-weapon";
import { calculateCombatDamage, pierceDamage } from "../lib/lac-duong-combat/math";
import { PHANTOM_DUST, PHANTOM_MAX_RANK, PHANTOM_SHARDS, phantomCost, phantomFull, phantomRates, PHANTOMS, phantomValue, phantomVisual, validPhantoms } from "../lib/lac-duong-combat/phantom-soul";
import { DUMMY_POSITION, type CombatState, type CombatStats } from "../lib/lac-duong-combat/model";
import APTITUDE_TABLE from "../research/lac-duong-equipment/aptitude.json";
import ENHANCEMENT_TABLE from "../research/lac-duong-equipment/enhancement.json";
import { APTITUDE_STATS, aptitudePercent, ENHANCE_SCROLLS, ENHANCE_SET_LEVELS, ENHANCE_SETS, ENHANCE_STEPS, enhancePercent, enhancePierce, REFINE_MATERIALS, refinedBase, rollAptitude } from "../lib/lac-duong-combat/refinement";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { npcMedicine } from "../lib/npc-pharmacy";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const catalog = getCombatCatalog();
const near = { nearRefineNpc: true, nearEngravingNpc: true, nearSoulNpc: true, day: "2026-12-27" };
const EXTERNAL = 10156001;

function seeded(seed = 7) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}
function rich() {
  const state = initialEquipmentState({ name: "Thử" });
  state.wallet = { ...state.wallet, gold: 10_000_000_000, knb: 1_000_000 };
  return state;
}
function stock(state: EquipmentState, itemId: number, quantity: number) {
  state.bag.materials[state.bag.materials.indexOf(null)] = { kind: "material", id: `item-${state.nextId++}`, itemId, quantity, bound: false, locked: false };
}
function apply(state: EquipmentState, action: EquipmentAction, random = seeded()) {
  const result = applyEquipmentAction(state, action, { ...near, random });
  assert.ok(result.ok, `${action.type}: ${result.message}`);
  assert.deepEqual(restoreEquipmentState(JSON.stringify(result.state)), result.state, `${action.type} must survive saving`);
  return result.state;
}
function refused(state: EquipmentState, action: EquipmentAction, pattern: RegExp, context = near) {
  const result = applyEquipmentAction(state, action, { ...context, random: seeded() });
  assert.equal(result.ok, false);
  assert.match(result.message, pattern);
  assert.equal(result.state, state);
}
const gearFor = (point: number, artifact = false) => [...EQUIPMENT_TEMPLATES.values()].filter(template =>
  isPlainGear(template) && template.equipPoint === point && !template.trungLau && !!template.artifact === artifact && template.requiredLevel >= 80 && template.requiredLevel < 90)[0];
function gear(state: EquipmentState, point: number, extra: Partial<EquipmentItem> = {}, worn = false) {
  const item: EquipmentItem = { ...bossEquipmentItem(rollTenStarLoot(seeded(3), [gearFor(point)]), `item-${state.nextId++}`), ...extra };
  if (!("unidentified" in extra)) delete item.unidentified;
  if (worn) state.equipped[point] = item;
  else state.bag.items[state.bag.items.indexOf(null)] = item;
  return item.id;
}
const find = (state: EquipmentState, id: string) => [...state.bag.items, ...Object.values(state.equipped)].find(item => item?.id === id) as EquipmentItem;

test("everything has an icon and is either sold or dropped or made", () => {
  const sold = new Set(SHOP_OFFERS.map(({ itemId }) => itemId)), dropped = new Set<number>(UPGRADE_BUNDLES.map(([{ itemId }]) => itemId));
  for (const { itemId, icon, name } of MATERIAL_ITEMS.values()) assert.ok(existsSync(`public/assets/lac-duong-local/equipment-icons/${icon}.png`), `${name}: ${icon}`);
  for (const id of dropped) assert.ok(!sold.has(id) && (MATERIAL_ITEMS.has(id) || npcMedicine(id)), `${id}`);
  for (const { itemId } of [REFINE_MATERIALS.essence, REFINE_MATERIALS.supreme, ...ENHANCE_SCROLLS, ENGRAVING_MATERIALS.spiritSilk, ENGRAVING_MATERIALS.featurePaint, SOUL_MATERIALS.fineArrow, SOUL_MATERIALS.fineGrowth, PHANTOM_DUST.sand, PHANTOM_DUST.stone, ...PHANTOM_SHARDS,
    ...ADVANCE_TOOL_ITEMS, ...FEATURE_BOOKS, ...SOUL_STONES.filter(({ level }) => level >= 8)]) assert.ok(dropped.has(itemId), `${itemId}`);
  for (const { itemId } of [REFINE_MATERIALS.scroll, REFINE_MATERIALS.sand, ENGRAVING_MATERIALS.silk, SOUL_MATERIALS.arrow, SOUL_MATERIALS.growth, PHANTOM_DUST.dust, ...Object.values(SOULS), ...Object.values(SOUL_LINES).map(({ book }) => book)]) {
    assert.ok(sold.has(itemId), `${itemId}`);
  }
  for (const { iconUrl, name } of SOUL_COMBAT_SKILLS) assert.ok(existsSync("public" + iconUrl), `${name}: ${iconUrl}`);
  const random = seeded(5), seen = new Set(Array.from({ length: 20_000 }, () => rollUpgradeLoot(random).itemId));
  assert.equal(seen.size, dropped.size);
});

test("old saves with 45 places for materials grow to 90", () => {
  const state = rich();
  stock(state, REFINE_MATERIALS.scroll.itemId, 3);
  const old = structuredClone(state);
  old.bag.materials.length = 45;
  assert.deepEqual(restoreEquipmentState(JSON.stringify(old)), state);
  old.bag.materials.length = 44;
  assert.throws(() => assert.deepEqual(restoreEquipmentState(JSON.stringify(old)), state));
});

test("loot stays unidentified until a scroll is used", () => {
  const state = rich();
  const id = gear(state, 1, { unidentified: true });
  refused(state, { type: "equip", itemId: id }, /giám định/);
  refused(state, { type: "refineEnhance", itemId: id, target: 1, tries: 1 }, /giám định/);
  refused(state, { type: "refineIdentify", itemId: id }, /Giám Định Phù/);
  stock(state, REFINE_MATERIALS.scroll.itemId, 1);
  const known = applyEquipmentAction(state, { type: "refineIdentify", itemId: id }, {});
  assert.ok(known.ok, "a scroll works anywhere");
  assert.equal(find(known.state, id).unidentified, undefined);
  assert.equal(materialCount(known.state, REFINE_MATERIALS.scroll), 0);
  assert.ok(applyEquipmentAction(known.state, { type: "equip", itemId: id }, {}).ok);
});

test("aptitude follows the original table and only raises base values", () => {
  assert.deepEqual([0, 1, 13, 14, 63, 64, 239, 249].map(points => aptitudePercent("externalAttack", points)), [0, 2, 2, 3, 5, 6, 19, 19]);
  assert.deepEqual([250, 251, 252, 253, 254, 255].map(points => aptitudePercent("externalAttack", points)), [20, 25, 30, 35, 45, 60]);
  assert.deepEqual([250, 254, 255].map(points => aptitudePercent("evasion", points)), [19, 19, 20]);
  const random = seeded(9);
  for (const [artifact, [low, high]] of [[false, APTITUDE_TABLE.roll.gear], [true, APTITUDE_TABLE.roll.artifact]] as const) {
    assert.deepEqual(rollAptitude(artifact, () => 0), Array(6).fill(low));
    assert.deepEqual(rollAptitude(artifact, () => 0.999999), Array(6).fill(high));
    for (let turn = 0; turn < 500; turn++) for (const value of rollAptitude(artifact, random)) assert.ok(value >= low && value <= high);
  }
  for (const stat of APTITUDE_STATS) {
    const column = stat === "evasion" || stat === "accuracy" ? APTITUDE_TABLE.evasionAccuracy : APTITUDE_TABLE.attackDefense;
    assert.deepEqual(column.map((_, index) => aptitudePercent(stat, index + 1)), column, stat);
  }
  assert.equal(refinedBase(1000, "externalAttack", 0, 9, [255, 1, 1, 1, 1, 1]), 2950 + 1770);
  assert.equal(refinedBase(1000, "externalAttack", 3, 9), 4900);
  assert.equal(refinedBase(100, "maxHp", 3, 0, [255, 255, 255, 255, 255, 255]), 100);

  let state = rich();
  const id = gear(state, 1, {}, true), before = getCharacterStats(state);
  state = apply(state, { type: "refineAptitude", itemId: id });
  assert.equal(find(state, id).aptitude!.length, APTITUDE_STATS.length);
  refused(state, { type: "refineAptitude", itemId: id }, /Kim Cương Sa/);
  assert.ok(getCharacterStats(state).externalDefense > before.externalDefense);
});

test("strengthening follows every row of the original client", () => {
  assert.equal(ENHANCE_STEPS.length, 99);
  // Our slot by the place in the original. Clothes, tattoos and outfits have other numbers there.
  const slots: Record<number, number> = { 2: 16, 16: 2, 19: 18, 18: 21 };
  let cells = 0;
  for (const point of [0, 1, 2, 3, 4, 5, 6, 7, 12, 14, 15, 17, 19, 20]) {
    const row = ENHANCEMENT_TABLE.points[String(point) as "0"], slot = slots[point] ?? point;
    for (let level = 1; level <= 99; level++) {
      assert.equal(enhancePercent(slot, level), row.percent[level - 1], `${point} +${level}`);
      const { pierceDamage: damage = 0, pierceDefense: defense = 0 } = enhancePierce(slot, level);
      assert.deepEqual([damage, defense], [row.damage[level - 1], row.defense[level - 1]], `${point} +${level}`);
      cells += 3;
    }
  }
  assert.equal(cells, 14 * 99 * 3);
  assert.deepEqual(enhancePierce(SOUL_SLOT, 99), {});
  for (const [, type, from, , ...values] of ENHANCEMENT_TABLE.sets.filter(row => row[2] > 0)) {
    const { stats, pierce = 0 } = ENHANCE_SETS[type].tiers[ENHANCE_SET_LEVELS.indexOf(from as 30)];
    assert.deepEqual([type ? stats.evasion : stats.accuracy, (type ? stats.maxHp : stats.iceAttack) ?? 0, (type ? stats.poisonResistance : stats.poisonResistanceReduction) ?? 0, pierce], values);
  }
});

test("a failure keeps the level and makes success certain in the end", () => {
  let state = rich();
  const id = gear(state, 1, { enhance: 5 });
  stock(state, REFINE_MATERIALS.essence.itemId, 9_999);
  const once = (target: number, luck: number) => { state = apply(state, { type: "refineEnhance", itemId: id, target, tries: 1 }, () => luck); return find(state, id); };
  // The sixth step succeeds below 2,000 in 10,000, then below 4,000.
  assert.deepEqual([once(6, 0.2).enhance, find(state, id).enhanceFails], [5, 1]);
  assert.deepEqual([once(6, 0.39).enhance, find(state, id).enhanceFails], [6, undefined]);
  find(state, id).enhance = 8;
  // Half a percent, so the 200th try cannot fail.
  state = apply(state, { type: "refineEnhance", itemId: id, target: 9, tries: 199 }, () => 0.99999);
  assert.deepEqual([find(state, id).enhance, find(state, id).enhanceFails], [8, 199]);
  assert.equal(once(9, 0.99999).enhance, 9);

  refused(state, { type: "refineEnhance", itemId: id, target: 10, tries: 1 }, /Chí Tôn/);
  stock(state, REFINE_MATERIALS.supreme.itemId, 9_999);
  const plain = materialCount(state, REFINE_MATERIALS.essence);
  state = apply(state, { type: "refineEnhance", itemId: id, target: 99, tries: 11 }, () => 0.99999);
  assert.equal(find(state, id).enhance, 20);
  assert.equal(plain, materialCount(state, REFINE_MATERIALS.essence));
  const random = seeded(11);
  while (find(state, id).enhance! < 99) state = apply(state, { type: "refineEnhance", itemId: id, target: 99, tries: 500 }, random);
  refused(state, { type: "refineEnhance", itemId: id, target: 99, tries: 1 }, /cao nhất/);

  const other = gear(state, 1), shoes = gear(state, 4), gold = state.wallet.gold;
  refused(state, { type: "refineTransfer", itemId: id, targetId: shoes }, /cùng loại/);
  find(state, other).enhance = 7;
  find(state, other).enhanceFails = 3;
  state = apply(state, { type: "refineTransfer", itemId: id, targetId: other });
  assert.deepEqual([find(state, other).enhance, find(state, other).enhanceFails, find(state, id).enhance], [99, undefined, undefined]);
  assert.equal(gold - state.wallet.gold, 100 * 10_000);

  for (const { itemId } of ENHANCE_SCROLLS) stock(state, itemId, 1);
  state = apply(state, { type: "refineScroll", itemId: id, level: 7 });
  assert.equal(find(state, id).enhance, 7);
  refused(state, { type: "refineScroll", itemId: id, level: 5 }, /thấp hơn/);
  state = apply(state, { type: "refineScroll", itemId: id, level: 9 });
  refused(state, { type: "refineScroll", itemId: other, level: 6 }, /không hợp lệ/);
  const broken = structuredClone(state);
  find(broken, id).enhanceFails = 1;
  assert.notDeepEqual(restoreEquipmentState(JSON.stringify(broken)), broken, "+9 to +10 never fails");
});

test("tokens, hidden weapons and tattoos are judged and strengthened as well", () => {
  let state = rich();
  const extra = (itemId: number, slot: number, data: Partial<EquipmentItem>) => {
    state.equipped[slot] = { kind: "equipment", id: `item-${state.nextId++}`, itemId, bound: false, locked: false, stars: 9, affixes: [], sockets: [null, null, null, null], ...data };
    return state.equipped[slot]!.id;
  };
  const stone = extra(HIDDEN_WEAPONS[1].itemId, 17, { hiddenWeapon: newHiddenWeapon(1, seeded()) });
  const tattoo = extra(TATTOO_ITEM_ID, 18, { tattoo: newTattoo(seeded()) });
  stock(state, REFINE_MATERIALS.essence.itemId, 9_999);
  const before = getCharacterStats(state), attack = gearBase(find(state, stone)).externalAttack, dodge = gearBase(find(state, tattoo));
  refused(state, { type: "refineIdentify", itemId: stone }, /không cần/);
  // The stone is level 30, so it takes the lesser essence.
  refused(state, { type: "refineEnhance", itemId: stone, target: 1, tries: 1 }, /Địa Sát/);
  stock(state, REFINE_MATERIALS.lowEssence.itemId, 9_999);
  for (const itemId of [stone, tattoo]) {
    state = apply(state, { type: "refineEnhance", itemId, target: 9, tries: 9 }, () => 0);
    state = apply(state, { type: "refineAptitude", itemId }, () => 0.9999);
  }
  const after = getCharacterStats(state), grown = (stat: string, value: number) => { const strong = value + Math.floor(value * 195 / 100); return strong + Math.floor((strong * aptitudePercent(stat, 250) + 50) / 100) - value; };
  assert.equal(after.externalAttack - before.externalAttack, grown("externalAttack", attack));
  assert.equal(after.evasion - before.evasion, grown("evasion", dodge.evasion));
  assert.equal(after.pierceDamage, 84);
  const soul = extra(EXTERNAL, SOUL_SLOT, { soul: newSoul() });
  refused(state, { type: "refineEnhance", itemId: soul, target: 1, tries: 1 }, /./);
  assert.equal(restoreEquipmentState(JSON.stringify(state))!.equipped[17]!.enhance, 9);
});

test("six pieces at +30 to +60 wake Thiên Nhuệ and Địa Bàn", () => {
  const state = rich();
  for (const slot of [0, 6, 7, 12, 14]) gear(state, slot, { enhance: 60 }, true);
  for (const slot of [1, 3, 4, 5, 15, 16]) gear(state, slot, { enhance: 40 }, true);
  const five = getCharacterStats(state);
  assert.equal(five.pierceDamage, 5 * 680);
  assert.equal(five.pierceDefense, 6 * 350);
  state.equipped[11] = { ...find(state, state.equipped[6]!.id), id: `item-${state.nextId++}`, enhance: 30, affixes: [] };
  const base = getCharacterStats({ ...state, equipped: { ...state.equipped, 11: { ...state.equipped[11]!, enhance: 29 } } });
  assert.equal(getCharacterStats(state).accuracy - base.accuracy, 874);
  state.equipped[11]!.enhance = 60;
  const full = getCharacterStats(state);
  assert.equal(full.accuracy - base.accuracy, 1_881);
  assert.equal(full.fireAttack - base.fireAttack, 54);
  assert.equal(full.poisonResistanceReduction - base.poisonResistanceReduction, 46);
  assert.equal(full.pierceDamage, Math.floor(6 * 680 * 1.05));
  state.equipped[1]!.enhance = 39;
  const lower = getCharacterStats(state);
  assert.equal(full.evasion - lower.evasion, 547 - 436);
  assert.ok(full.maxHp - lower.maxHp >= 7_045);
  const { stats } = equipmentCombatCommand(state, 0);
  assert.deepEqual(stats!.pierce, { damage: lower.pierceDamage, defense: lower.pierceDefense });
});

test("piercing passes defense, five times as strong on monsters", () => {
  const fighter = (damage: number, defense: number) => ({ pierce: { damage, defense } }) as unknown as CombatStats;
  assert.equal(pierceDamage(fighter(1_000, 0), fighter(0, 400), true, false), 600);
  assert.equal(pierceDamage(fighter(1_000, 0), fighter(0, 400), true, true), 1_200);
  assert.equal(pierceDamage(fighter(1_000, 0), {} as CombatStats, false, false), 5_000);
  assert.equal(pierceDamage(fighter(100, 0), fighter(0, 400), true, true), 0);

  const blows = (damage: number) => {
    return strike(fight(damage ? { pierce: { damage, defense: 0 } } : {}), 281).events.filter(event => event.kind === "damage" && event.target === "dummy").map(event => event.amount!);
  };
  const plain = blows(0), pierced = blows(1_000);
  assert.ok(plain.length > 0);
  assert.equal(pierced[0] - plain[0], 5_000);
});

test("in a duel piercing costs the other player one point each, less what they guard", () => {
  const self = "mob:duel:a" as const, other = "mob:duel:b" as const;
  // Both sides carry real enhanced gear and their stats go through the command the server sends.
  const suit = (slots: number[], enhance: number) => {
    const state = rich();
    for (const slot of slots) gear(state, slot, { enhance }, true);
    return equipmentCombatCommand(state, 0).stats!.pierce;
  };
  const spear = suit([0, 6, 7], 60), shield = suit([1, 3, 4], 40);
  assert.deepEqual([spear, shield], [{ damage: 3 * 680, defense: 0 }, { damage: 0, defense: 3 * 350 }]);
  const lost = (pierce?: typeof spear, guard?: typeof spear, roll = 0.5, critical = 0) => {
    const defender = createCombatState();
    Object.assign(defender.player, { maxHp: 1e8, hp: 1e8 });
    defender.baseResourceLimits = { ...defender.baseResourceLimits, hp: 1e8 };
    if (guard) defender.player.stats = { ...defender.player.stats, pierce: guard };
    let attacker = fight({ critical, ...(pierce && { pierce }) });
    defender.position = { x: attacker.position.x + 1, z: attacker.position.z };
    attacker = pullDuelOpponent(attacker, self, { id: other, name: "B", level: 119, state: defender });
    const first = attacker.nextId;
    attacker = updateCombat(attacker, { type: "selectTarget", selected: true, target: other }, catalog, 0, () => roll);
    return 1e8 - pushDuelOpponent(strike(attacker, 281, roll), defender, self, other, first, catalog).player.hp;
  };
  const plain = lost();
  assert.ok(plain > 0);
  assert.equal(lost(spear) - plain, 2_040);
  assert.equal(lost(spear, shield) - plain, 2_040 - 1_050);
  assert.equal(lost(shield, spear), plain);
  assert.equal(lost(spear, shield, 0.5, 1e6) - lost(undefined, undefined, 0.5, 1e6), 2 * (2_040 - 1_050));
});

test("engravings are made, set, raised, advanced, undone and taken off", () => {
  let state = rich();
  const materials = ENGRAVING_MATERIALS, kind = ENGRAVINGS.find(entry => entry.points.includes(1) && entry.stat === "willpower")!;
  const id = gear(state, 1, {}, true);
  for (const { itemId } of [materials.dye, materials.paper, materials.solvent, materials.powder]) stock(state, itemId, 999);
  for (let pile = 0; pile < 6; pile++) stock(state, materials.silk.itemId, 9_999);
  stock(state, kind.blueprintId, 1);
  state = apply(state, { type: "engravingCompose", kind: kind.id, count: 1 });
  refused(state, { type: "engravingApply", itemId: gear(state, 4), product: engravingProductId(kind.id, 1) }, /không khắc được/);
  const plain = getCharacterStats(state).willpower;
  state = apply(state, { type: "engravingApply", itemId: id, product: engravingProductId(kind.id, 1) });
  assert.equal(getCharacterStats(state).willpower - plain, kind.values[0]);
  while (find(state, id).engraving!.level < 10) state = apply(state, { type: "engravingRaise", itemId: id });
  assert.equal(getCharacterStats(state).willpower - plain, kind.values[9]);

  refused(state, { type: "engravingAdvance", itemId: id }, /Tinh Hội Thạch - Mão/);
  stock(state, 30900206, 1);
  state = apply(state, { type: "engravingAdvance", itemId: id });
  refused(state, { type: "engravingRemove", itemId: id }, /tinh hội/);
  while (advanceLeft(find(state, id).engraving!)) state = apply(state, { type: "engravingTemper", itemId: id, fine: false, count: 9_999 });
  const full = find(state, id).engraving!;
  assert.deepEqual([full.advance, full.exp], [50, 0]);
  assert.ok(engravingValue(full).value > kind.values[9]);

  // Features are learned once and need advancement level 5.
  const feature = USABLE_FEATURES[0];
  refused(state, { type: "engravingFeature", itemId: id, feature: feature.id }, /học/);
  stock(state, feature.bookId, 99);
  stock(state, materials.featurePaint.itemId, 999);
  for (let level = 0; level < 10; level++) state = apply(state, { type: "engravingLearn", feature: feature.id });
  assert.equal(99 - materialCount(state, { itemId: feature.bookId }), FEATURE_STEPS.reduce((sum, { books }) => sum + books, 0));
  state = apply(state, { type: "engravingFeature", itemId: id, feature: feature.id });
  assert.equal(equipmentCombatCommand(state, 0).stats?.features?.[feature.id], Math.min(feature.cap, feature.values[9]) / feature.divisor);

  const refund = advanceRefund(find(state, id).engraving!), { knb } = state.wallet;
  state = apply(state, { type: "engravingRevert", itemId: id });
  assert.equal(knb - state.wallet.knb, refund.knb);
  assert.equal(materialCount(state, materials.spiritSilk), refund.silk);
  state = apply(state, { type: "engravingRemove", itemId: id });
  assert.equal(materialCount(state, { itemId: engravingProductId(kind.id, 10) }), 1);
});

test("saved engravings that break the rules are refused", () => {
  const kind = ENGRAVINGS.find(entry => entry.points.includes(1))!.id;
  const valid = (engraving: EngravingData, point = 1) => validEngraving(engraving, point);
  assert.ok(valid({ kind, level: 4, advance: 5, exp: 0, feature: 2 }));
  assert.ok(!valid({ kind, level: 4 }, 0));
  assert.ok(!valid({ kind, level: 3, advance: 1, exp: 0 }));
  assert.ok(!valid({ kind, level: 4, advance: 21, exp: 0 }));
  assert.ok(!valid({ kind, level: 4, advance: 4, exp: 0, feature: 2 }));
  assert.ok(!valid({ kind, level: 4, advance: 5, exp: 0, feature: 12 }));
  const engraving: EngravingData = { kind, level: 4, advance: 1, exp: 0 };
  temperEngraving(engraving, 1_000_000);
  assert.deepEqual([engraving.advance, engraving.exp], [20, 0]);
});

function putOnSoul(state: EquipmentState, changes: Partial<SoulData> = {}) {
  const id = `item-${state.nextId++}`;
  state.equipped[SOUL_SLOT] = { kind: "equipment", id, itemId: EXTERNAL, bound: false, locked: false, stars: 9, affixes: [], sockets: [null, null, null, null], soul: { ...newSoul(), ...changes } };
  return id;
}

test("a martial soul grows, composes, opens lines and learns skills", () => {
  let state = rich();
  const id = putOnSoul(state), soul = () => find(state, id).soul!;
  for (const { itemId } of [...Object.values(SOUL_MATERIALS), ...SOUL_STONES, ...[1, 2, 3, 4, 5].map(level => ({ itemId: 20310116 + level }))]) stock(state, itemId, 999);
  stock(state, SOUL_LINES.iceAttack.book.itemId, 5);
  state = apply(state, { type: "soulFeed", itemId: id, material: "shard3", count: 999 });
  assert.ok(soul().level >= 90);
  assert.equal(soul().level, state.character.level, "a soul never passes its owner");
  state = apply(state, { type: "purchase", offerId: `knb-${EXTERNAL}` });
  const food = state.bag.items.find(item => item?.itemId === EXTERNAL)!;
  state = apply(state, { type: "soulCompose", itemId: id, foodId: food.id });
  assert.equal(soul().compose, 2);
  state = apply(state, { type: "soulSlot", itemId: id, fine: false, tries: 100 });
  state = apply(state, { type: "soulLearn", itemId: id, family: "iceAttack" });
  refused(state, { type: "soulLearn", itemId: id, family: "iceAttack" }, /đã có/);
  while (soul().lines[0].level < 10) state = apply(state, { type: "soulRaise", itemId: id, family: "iceAttack" });
  assert.equal(soulStats(EXTERNAL, soul()).iceAttack, soulLineValue("iceAttack", 10, soul()));
  assert.equal(soulLineValue("iceAttack", 10, { growth: 1000, compose: 1 }), 400);
  const random = seeded(4);
  for (let slot = 0; slot < 3; slot++) state = apply(state, { type: "soulStudy", itemId: id }, random);
  for (let level = 1; level < 6; level++) state = apply(state, { type: "soulSkillUp", itemId: id, slot: 1 });
  state = apply(state, { type: "soulReroll", itemId: id }, random);
  assert.deepEqual(soul().skills.map(skill => skill!.level), [1, 6, 1]);
  const { growth } = soul();
  state = apply(state, { type: "soulGrowth", itemId: id, fine: true, tries: 50 }, random);
  assert.ok(soul().growth > growth && soul().growth <= 900);
  state = apply(state, { type: "soulForget", itemId: id, family: "iceAttack" });
  assert.equal(soul().lines.length, 0);
  state = apply(state, { type: "soulStone", material: SOUL_STONES[0].itemId, count: 5 });
  assert.equal(materialCount(state, SOUL_STONES[0]), 999 - 9 - 0 + 9 - 15);
});

test("a soul without life gives nothing, and its blows wear it down", () => {
  const state = rich();
  const bare = getCharacterStats(state), id = putOnSoul(state, { level: 50, life: 2, skills: [{ id: 1361, level: 6 }, null, null] });
  assert.ok(getCharacterStats(state).strength > bare.strength);
  const trained = trainWornSoul(state, soulExp(50), 2)!;
  assert.deepEqual([find(trained.state, id).soul!.level, find(trained.state, id).soul!.life, trained.changed], [51, 0, true]);
  assert.equal(getCharacterStats(trained.state).strength, bare.strength);
  assert.equal(trainWornSoul(trained.state, 100, 1), undefined);
  refused(trained.state, { type: "soulFeed", itemId: id, material: "shard1", count: 1 }, /Toái Phiến/);
  assert.equal(soulPassivePercent(find(state, id).soul, { weaponType: 4 }), 120);
  assert.equal(soulPassivePercent(find(state, id).soul, { weaponType: 1 }), 0);
  assert.ok(!validSoul({ ...newSoul(), slots: 2 }));
  assert.ok(!validSoul({ ...newSoul(), skills: [{ id: 1361, level: 1 }, null, null] }));
});

test("the two growth stones and the quick recipes follow the original tables", () => {
  const random = seeded(11), share = (fine: boolean, from: number) => Array.from({ length: 50_000 }, () => rollSoulGrowth(fine, random)).filter(value => value >= from).length / 50;
  assert.equal(rollSoulGrowth(true, () => 0.9999), 900);
  assert.equal(rollSoulGrowth(false, () => 0), 600);
  assert.ok(Math.abs(share(false, 650) - 262) < 12 && Math.abs(share(false, 700) - 62) < 8);
  assert.ok(share(true, 650) === 1_000 && Math.abs(share(true, 700) - 125) < 10);
  let state = rich();
  stock(state, SOUL_STONES[0].itemId, 400);
  const recipe = soulQuickRecipe(SOUL_STONES[6].itemId)!, { gold } = state.wallet;
  assert.deepEqual([recipe.count, recipe.fee, recipe.source.itemId], [324, 925_000, SOUL_STONES[0].itemId]);
  state = apply(state, { type: "soulQuick", product: SOUL_STONES[6].itemId, count: 1 });
  assert.deepEqual([materialCount(state, SOUL_STONES[0]), materialCount(state, SOUL_STONES[6]), gold - state.wallet.gold], [76, 1, 925_000]);
  refused(state, { type: "soulQuick", product: SOUL_STONES[7].itemId, count: 1 }, /không hợp thành/);
});

test("phantoms are unlocked, raised, advanced and placed", () => {
  let state = rich();
  for (const { itemId } of [...PHANTOM_SHARDS, ...Object.values(PHANTOM_DUST)]) stock(state, itemId, 9_999);
  refused(state, { type: "phantomRaise", phantom: 3, tries: 1 }, /kích hoạt/);
  state = apply(state, { type: "phantomAdvance", phantom: 3 });
  assert.equal(materialCount(state, PHANTOMS[3].shard), 9_949);
  refused(state, { type: "phantomAdvance", phantom: 3 }, /cấp 10/);
  // The odds start at 100 and fall to 40 with each success of the day.
  const raise = (roll: number) => { state = apply(state, { type: "phantomRaise", phantom: 3, tries: 5 }, () => roll); };
  raise(0.39);
  assert.deepEqual([state.phantoms!.ranks[3], state.phantoms!.tries, state.phantoms!.wins], [5, 5, 5]);
  const dust = materialCount(state, PHANTOM_DUST.dust);
  raise(0.4);
  assert.deepEqual([state.phantoms!.ranks[3], state.phantoms!.tries, state.phantoms!.wins, dust - materialCount(state, PHANTOM_DUST.dust)], [5, 10, 5, 20]);
  raise(0);
  assert.ok(phantomFull(state.phantoms!.ranks[3]));
  assert.deepEqual([phantomCost(3, 10).material, phantomCost(3, 10).count, phantomCost(3, 10).fee], [PHANTOMS[3].shard, 20, 200_000]);
  state = apply(state, { type: "phantomAdvance", phantom: 3 });
  assert.equal(state.phantoms!.ranks[3], 11);
  state.phantoms!.tries = 100;
  refused(state, { type: "phantomRaise", phantom: 3, tries: 1 }, /ngày mai/);
  const tomorrow = applyEquipmentAction(state, { type: "phantomRaise", phantom: 3, tries: 1 }, { ...near, day: "2026-12-28", random: () => 0.99 });
  assert.deepEqual([tomorrow.state.phantoms!.ranks[3], tomorrow.state.phantoms!.tries], [12, 1]);
  state = apply(state, { type: "phantomDust", product: "stone", count: 10 });
  assert.equal(materialCount(state, PHANTOM_DUST.stone), 10_009);

  state.phantoms = { ranks: { 3: PHANTOM_MAX_RANK, 4: 0 } };
  refused(state, { type: "phantomAdvance", phantom: 3 }, /cao nhất/);
  state = apply(state, { type: "phantomPlace", phantom: 3, side: "can" });
  state = apply(state, { type: "phantomPlace", phantom: 3, side: "khon" });
  assert.deepEqual([state.phantoms!.can, state.phantoms!.khon], [undefined, 3], "one phantom has one place");
  state = apply(state, { type: "phantomPlace", phantom: 3, side: "can" });
  assert.deepEqual([phantomValue(3, PHANTOM_MAX_RANK, "can"), phantomValue(3, PHANTOM_MAX_RANK, "khon"), phantomValue(3, PHANTOM_MAX_RANK), phantomValue(1, PHANTOM_MAX_RANK, "can")], [330, 247, 165, 4_950]);

  // Only a worn soul composed to level 5, with life, wakes them.
  const stats = () => { const command = equipmentCombatCommand(state, 0); return [command.stats.attack.ice, command.stats.channelRates?.dealt?.ice]; };
  const id = putOnSoul(state, { compose: 4 }), [bare] = stats();
  assert.equal(stats()[1], undefined);
  find(state, id).soul!.compose = 5;
  assert.deepEqual(stats(), [bare! + 330, 1_500]);
  find(state, id).soul!.life = 0;
  assert.deepEqual(stats(), [bare, undefined]);
});

test("the worn soul shows its original model, and the phantoms change it", () => {
  let state = rich();
  const shown = () => equipmentAppearance(state).soulVisual;
  assert.equal(shown(), undefined);
  const id = putOnSoul(state, { compose: 4 }), soul = find(state, id).soul!;
  assert.equal(shown(), 699);
  soul.compose = 5;
  assert.equal(shown(), 703);
  const grade = (value: number) => (value - 1) * 11;
  state.phantoms = { ranks: { 1: grade(4), 6: grade(8) } };
  assert.equal(shown(), 703, "a phantom needs a place");
  state.phantoms.khon = 6;
  assert.equal(shown(), 731, "an empty place shows the other phantom");
  state.phantoms.can = 1;
  assert.equal(shown(), 744);
  state.phantoms.ranks[1] = grade(5);
  assert.equal(shown(), 745);
  state = apply(state, { type: "showSoul", look: "khon" });
  assert.equal(shown(), 731);
  state = apply(state, { type: "showSoul", look: "hidden" });
  assert.equal(shown(), undefined);
  state = apply(state, { type: "showSoul", look: "can" });
  assert.equal(state.soulLook, undefined);
  find(state, id).soul!.life = 0;
  assert.equal(shown(), 703, "phantoms need life");
  assert.deepEqual(restoreEquipmentState(JSON.stringify({ ...state, soulLook: "both" })).equipped, {}, "a wrong choice is not a valid save");

  const visuals = new Set([699, 703, 704, 705]);
  for (const phantom of Object.keys(PHANTOMS).map(Number)) for (const rank of [0, grade(5), grade(8)]) visuals.add(phantomVisual({ ranks: { [phantom]: rank }, can: phantom })!);
  assert.equal(visuals.size, 22);
  for (const visual of visuals) assert.ok(existsSync(`public/assets/lac-duong-local/souls/${visual}.glb`), String(visual));
});

test("phantoms change the damage of their own channel", () => {
  const stats = (changes: Partial<CombatStats>): CombatStats => ({ attack: { ...ZERO, ice: 1_000, fire: 1_000 }, defense: ZERO, penetration: { ice: 0, fire: 0, mystic: 0, poison: 0 },
    accuracy: 1, evasion: 1, critical: 1, criticalDefense: 1, ...changes });
  const top = PHANTOM_MAX_RANK, traits = { external: 1, internal: 1, ice: 1, fire: 1, mystic: 1, poison: 1 };
  const hit = (attacker: CombatStats, defender: CombatStats) => calculateCombatDamage(attacker, defender, traits, { kind: "damage", recipient: "dummy" }, false).channels;
  const dealt = stats({ channelRates: phantomRates({ ranks: { 3: top }, can: 3 }) }), taken = stats({ channelRates: phantomRates({ ranks: { 3: top }, khon: 3 }) });
  assert.deepEqual([hit(dealt, stats({})).ice, hit(dealt, stats({})).fire], [1_150, 1_000]);
  assert.deepEqual([hit(stats({}), taken).ice, hit(dealt, taken).ice], [850, 1_000]);
  for (const bad of [{ ranks: { 7: 0 } }, { ranks: { 1: 110 } }, { ranks: {}, can: 1 }, { ranks: { 1: 0 }, can: 1, khon: 1 }, { ranks: { 1: 0 }, day: "2026-12-27", tries: 1, wins: 2 }, []]) assert.ok(!validPhantoms(bad));
});

test("each action needs its own NPC and has a network form", () => {
  const state = rich();
  for (const [action, name] of [[{ type: "refineAptitude", itemId: "item-1" }, /Phong Hồ Tử/], [{ type: "engravingRaise", itemId: "item-1" }, /Trương Hàng Long/],
    [{ type: "soulStudy", itemId: "item-1" }, /Vũ Đồng/], [{ type: "phantomAdvance", phantom: 1 }, /Vũ Đồng/]] as const) refused(state, action, name, {} as typeof near);
  const parse = (intent: object) => parseGameMessage({ type: "action", seq: 1, id: "00000000-0000-4000-8000-000000000001", action: { type: "equipment", intent } });
  for (const good of [{ type: "phantomRaise", phantom: 6, tries: 100 }, { type: "phantomPlace", phantom: 1, side: null }, { type: "phantomPlace", phantom: 1, side: "khon" }, { type: "phantomDust", product: "sand", count: 10 }, { type: "showSoul", look: "hidden" },
    { type: "soulQuick", product: SOUL_STONES[1].itemId, count: 1 }, { type: "soulGrowth", itemId: "item-1", fine: false, tries: 1 }]) assert.ok(parse(good), good.type);
  for (const bad of [{ type: "phantomAdvance", phantom: 7 }, { type: "phantomPlace", phantom: 1, side: "both" }, { type: "refineEnhance", itemId: "item-1", target: 100, tries: 1 }, { type: "soulSkillUp", itemId: "item-1", slot: 3 }]) assert.equal(parse(bad), null);
});

const ZERO = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
function fight(stats: Partial<CombatStats> = {}, equipmentEffects: number[] = [], schoolId = 0): CombatState {
  const state = createCombatState();
  state.schoolId = schoolId;
  state.selectedTarget = "dummy";
  state.position = { x: DUMMY_POSITION.x, z: DUMMY_POSITION.z + 1 };
  Object.assign(state.player, { armed: true, equipmentEffects, maxHp: 1_000_000, hp: 500_000, maxMp: 100_000, mp: 100_000, rage: 1_000, maxRage: 1_000 });
  state.player.stats = { ...state.player.stats, attack: { ...ZERO, external: 10_000 }, accuracy: 1_000_000, critical: 0, ...stats };
  return state;
}
function strike(state: CombatState, skillId: number, roll = 0.5) {
  let next = updateCombat(state, { type: "cast", skillId }, catalog, 0, () => roll);
  for (let now = 100; now <= 3_000; now += 100) next = updateCombat(next, { type: "advance" }, catalog, now, () => roll);
  return next;
}
const damage = (state: CombatState) => state.events.filter(event => event.kind === "damage" && event.target === "dummy").reduce((sum, event) => sum + event.amount!, 0);

test("soul skills work only while the soul that knows them is worn", () => {
  const soul: SoulData = { ...newSoul(), level: 90, skills: [{ id: 1361, level: 1 }, { id: 1415, level: 6 }, { id: 1577, level: 6 }] };
  assert.ok(validSoul(soul));
  const ids = soulEffectIds(soul);
  assert.deepEqual(ids, [4_014_156, 4_015_776]);
  assert.equal(damage(strike(fight(), 1577)), 0);
  assert.ok(damage(strike(fight({}, ids), 1577)) >= 4_000);
  const guarded = strike(fight({}, ids), 1415);
  assert.ok(guarded.statuses.player.some(({ status }) => status.onHit?.chancePercent === 20));
  for (const { id } of SOUL_COMBAT_SKILLS) for (let level = 1; level <= 6; level++) {
    assert.ok(soulSkillEffect([4_000_000 + id * 10 + level], id, 3), `${id}`);
    assert.doesNotMatch(soulSkill(id)!.text(level), /undefined|NaN/);
  }
});

test("a blow that lands is counted once", () => {
  const state = { ...fight(), unreadStrikes: 0 };
  assert.equal(strike(state, SOUL_COMBAT_SKILLS[0].id).unreadStrikes, 0);
  const worn = { ...fight({}, soulEffectIds({ ...newSoul(), level: 90, skills: [{ id: 1361, level: 1 }, { id: SOUL_COMBAT_SKILLS[0].id, level: 1 }, { id: SOUL_COMBAT_SKILLS.at(-1)!.id, level: 1 }] })), unreadStrikes: 0 };
  assert.equal(strike(worn, SOUL_COMBAT_SKILLS.at(-1)!.id).unreadStrikes, 1);
});

test("engravings and features change damage and reach", () => {
  const first = engravedSkillId(0, "skill1"), base = damage(strike(fight(), first));
  assert.ok(base > 0);
  assert.equal(damage(strike(fight({ engravedSkill: { skillId: first, flat: 777 } }), first)), base + 777);
  assert.equal(damage(strike(fight({ features: { 3: 60 } }), first)), base * 2);
  assert.equal(damage(strike(fight({ features: { 3: 40 } }), first)), base);
  const healed = strike(fight({ features: { 14: 10 } }), first, 0.01);
  assert.ok(healed.events.some(event => event.kind === "heal" && event.label === "Cấp Thủ"));
  for (const school of catalog.schools) for (const place of ["skill1", "skill2", "skill5", "skill6"] as const) {
    assert.ok(school.skills.some(({ id }) => id === engravedSkillId(school.id, place)), `${school.name} ${place}`);
  }
  const skill = catalog.schools[0].skills.find(({ id }) => id === first)!;
  const reach = skillReach(fight({ features: { 15: 2 } }), skill);
  assert.ok(skill.range.max < 0 || skill.range.max >= 15 || reach === Math.min(15, skill.range.max + 2));
  for (const feature of Object.values(ENGRAVING_FEATURES)) for (const value of feature.values) assert.doesNotMatch(feature.text(value / feature.divisor), /undefined|NaN/);
});

test("500 blows take one point of life from the worn soul", async () => {
  const made = initialWorld({ ...defaultLuoyangAppearance("male"), name: "Thử" }, 1_800_000_000_000);
  const id = putOnSoul(made.equipment, { level: 50, life: 10 });
  const world = new GameWorld(made.state, made.equipment, await loadWorldGeometry());
  // Reaches past the walls of the class: no public call lands hundreds of blows quickly.
  const inside = world as unknown as { soulHits: number; wearSoul(): void };
  for (const [hits, life, rest] of [[500, 9, 0], [1_250, 7, 250]]) {
    inside.soulHits = hits;
    inside.wearSoul();
    assert.deepEqual([find(world.equipment, id).soul!.life, inside.soulHits], [life, rest]);
  }
});

test("the three NPCs stand where a player can reach them", async () => {
  const { luoyang } = (await loadWorldGeometry()).maps;
  for (const { name, point, heading } of Object.values(FORGE_NPCS)) assert.ok(luoyang.canStand({ x: point.x, z: point.z + (Math.abs(heading) < 1 ? 2 : -2) }), name);
});
