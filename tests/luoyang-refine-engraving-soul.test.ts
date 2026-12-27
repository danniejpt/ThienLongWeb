import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { applyEquipmentAction, bossEquipmentItem, EQUIPMENT_TEMPLATES, getCharacterStats, initialEquipmentState, isPlainGear, MATERIAL_ITEMS, materialCount,
  restoreEquipmentState, rollTenStarLoot, rollUpgradeLoot, SHOP_OFFERS, trainWornSoul, UPGRADE_BUNDLES, type EquipmentAction, type EquipmentItem, type EquipmentState,
} from "../app/(game)/(lac-duong)/equipment-state";
import { FORGE_NPCS } from "../app/(game)/(lac-duong)/forge-npcs";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { createCombatState, skillReach, updateCombat } from "../lib/lac-duong-combat/engine";
import { ADVANCE_TOOL_ITEMS, advanceLeft, advanceRefund, ENGRAVING_FEATURES, ENGRAVING_MATERIALS, ENGRAVINGS, engravedSkillId, engravingProductId, engravingValue, FEATURE_BOOKS,
  FEATURE_STEPS, temperEngraving, USABLE_FEATURES, validEngraving, type EngravingData } from "../lib/lac-duong-combat/engraving";
import { newSoul, SOUL_COMBAT_SKILLS, SOUL_LINES, SOUL_MATERIALS, SOUL_SLOT, SOUL_STONES, soulEffectIds, soulExp, soulLineValue, soulPassivePercent, soulSkill, soulSkillEffect,
  soulStats, SOULS, validSoul, type SoulData } from "../lib/lac-duong-combat/martial-soul";
import { DUMMY_POSITION, type CombatState, type CombatStats } from "../lib/lac-duong-combat/model";
import { APTITUDE_STATS, aptitudePercent, enhancePercent, REFINE_MATERIALS, refinedBase, rollAptitude } from "../lib/lac-duong-combat/refinement";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";

const catalog = getCombatCatalog();
const near = { nearRefineNpc: true, nearEngravingNpc: true, nearSoulNpc: true };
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
  for (const id of dropped) assert.ok(!sold.has(id) && MATERIAL_ITEMS.has(id), `${id}`);
  for (const { itemId } of [REFINE_MATERIALS.essence, ENGRAVING_MATERIALS.spiritSilk, ENGRAVING_MATERIALS.featurePaint, SOUL_MATERIALS.fineArrow, SOUL_MATERIALS.growth,
    ...ADVANCE_TOOL_ITEMS, ...FEATURE_BOOKS, ...SOUL_STONES.filter(({ level }) => level >= 8)]) assert.ok(dropped.has(itemId), `${itemId}`);
  for (const { itemId } of [REFINE_MATERIALS.scroll, REFINE_MATERIALS.sand, ENGRAVING_MATERIALS.silk, SOUL_MATERIALS.arrow, ...Object.values(SOULS), ...Object.values(SOUL_LINES).map(({ book }) => book)]) {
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
  for (let turn = 0; turn < 500; turn++) for (const value of rollAptitude(true, random)) assert.ok(value >= 126 && value <= 255);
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

test("strengthening uses the original odds and falls", () => {
  assert.deepEqual([1, 5, 9].map(level => [enhancePercent(0, level), enhancePercent(1, level)]), [[10, 20], [44, 88], [195, 390]]);
  let state = rich();
  const id = gear(state, 1, { enhance: 5 });
  stock(state, REFINE_MATERIALS.essence.itemId, 9_999);
  // The sixth step succeeds below 2,000 in 10,000 and a failure keeps +5.
  assert.equal(find(apply(state, { type: "refineEnhance", itemId: id, target: 6, tries: 1 }, () => 0.19), id).enhance, 6);
  assert.equal(find(apply(state, { type: "refineEnhance", itemId: id, target: 6, tries: 1 }, () => 0.2), id).enhance, 5);
  find(state, id).enhance = 4;
  assert.equal(find(apply(state, { type: "refineEnhance", itemId: id, target: 5, tries: 1 }, () => 0.99), id).enhance, 1);
  const used = materialCount(state, REFINE_MATERIALS.essence);
  const random = seeded(11);
  while ((find(state, id).enhance ?? 0) < 9 && materialCount(state, REFINE_MATERIALS.essence)) state = apply(state, { type: "refineEnhance", itemId: id, target: 9, tries: 500 }, random);
  assert.equal(find(state, id).enhance, 9);
  assert.ok(used > materialCount(state, REFINE_MATERIALS.essence));
  refused(state, { type: "refineEnhance", itemId: id, target: 9, tries: 1 }, /cao nhất/);

  const other = gear(state, 1), shoes = gear(state, 4), gold = state.wallet.gold;
  refused(state, { type: "refineTransfer", itemId: id, targetId: shoes }, /cùng loại/);
  state = apply(state, { type: "refineTransfer", itemId: id, targetId: other });
  assert.equal(find(state, other).enhance, 9);
  assert.equal(find(state, id).enhance, undefined);
  assert.equal(gold - state.wallet.gold, 45 * 10_000);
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
  assert.ok(!valid({ kind, level: 4, advance: 5, exp: 0, feature: 7 }));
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
  state = apply(state, { type: "soulGrowth", itemId: id, tries: 50 }, random);
  assert.ok(soul().growth > growth && soul().growth <= 900);
  state = apply(state, { type: "soulForget", itemId: id, family: "iceAttack" });
  assert.equal(soul().lines.length, 0);
  state = apply(state, { type: "soulStone", material: SOUL_STONES[0].itemId, count: 5 });
  assert.equal(materialCount(state, SOUL_STONES[0]), 999 - 9 - 0 + 9 - 15);
});

test("a soul without life gives nothing, and kills wear it down", () => {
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

test("each action needs its own NPC and has a network form", () => {
  const state = rich();
  for (const [action, name] of [[{ type: "refineAptitude", itemId: "item-1" }, /Phong Hồ Tử/], [{ type: "engravingRaise", itemId: "item-1" }, /Trương Hàng Long/],
    [{ type: "soulStudy", itemId: "item-1" }, /Vũ Đồng/]] as const) refused(state, action, name, {} as typeof near);
  const parse = (intent: object) => parseGameMessage(JSON.stringify({ type: "action", id: 1, action: { type: "equipment", intent } }));
  for (const bad of [{ type: "refineEnhance", itemId: "item-1", target: 10, tries: 1 }, { type: "soulSkillUp", itemId: "item-1", slot: 3 }]) assert.equal(parse(bad), null);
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

test("the three NPCs stand where a player can reach them", async () => {
  const { luoyang } = (await loadWorldGeometry()).maps;
  for (const { name, point, heading } of Object.values(FORGE_NPCS)) assert.ok(luoyang.canStand({ x: point.x, z: point.z + (Math.abs(heading) < 1 ? 2 : -2) }), name);
});
