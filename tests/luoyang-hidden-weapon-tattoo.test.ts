import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { applyEquipmentAction, BOSS_UPGRADE_BUNDLES, equipmentSlotIds, EQUIPMENT_TEMPLATES, getCharacterStats, initialEquipmentState, MATERIAL_ITEMS, materialCount,
  restoreEquipmentState, rollBachLamHyLoot, SHOP_OFFERS, trainWornHiddenWeapon, UPGRADE_BUNDLES, type EquipmentAction, type EquipmentState,
} from "../app/(game)/(lac-duong)/equipment-state";
import { TOKEN_MATERIALS } from "../lib/lac-duong-combat/command-token";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { growTattoo, newTattoo, TATTOO_ITEM_ID, TATTOO_MATERIALS, TATTOO_SLOT, tattooGrowthLeft, tattooLineValue, tattooStats, validTattoo,
} from "../lib/lac-duong-combat/dragon-tattoo";
import { createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import { breakHiddenWeapon, HIDDEN_WEAPON_COMBO_ID, HIDDEN_WEAPON_MATERIALS, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS, hiddenWeaponAttack, hiddenWeaponBlocked,
  hiddenWeaponBreakFee, hiddenWeaponEffectIds, hiddenWeaponExp, hiddenWeaponSkillEffect, hiddenWeaponSkillText, newHiddenWeapon, trainHiddenWeapon,
  validHiddenWeapon, type HiddenWeaponData, type HiddenWeaponGrade } from "../lib/lac-duong-combat/hidden-weapon";
import { calculateCombatDamage } from "../lib/lac-duong-combat/math";
import { DUMMY_POSITION, type CombatState, type CombatStats } from "../lib/lac-duong-combat/model";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { rollTongLieuReward } from "../lib/luoyang-online/tonglieu-rewards";

const catalog = getCombatCatalog();
const KINDS = [[1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 8, 9, 10, 11], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15]];
const near = { nearHiddenWeaponNpc: true, nearTattooNpc: true };

function seeded(seed = 7) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}

function stock(state: EquipmentState, itemId: number, quantity: number) {
  const slot = state.bag.materials.indexOf(null);
  state.bag.materials[slot] = { kind: "material", id: `item-${state.nextId++}`, itemId, quantity, bound: false, locked: false };
}

function apply(state: EquipmentState, action: EquipmentAction, random = seeded()) {
  const result = applyEquipmentAction(state, action, { ...near, random });
  assert.ok(result.ok, `${action.type}: ${result.message}`);
  assert.deepEqual(restoreEquipmentState(JSON.stringify(result.state)), result.state, `${action.type} must survive saving`);
  return result.state;
}

function refused(state: EquipmentState, action: EquipmentAction, pattern: RegExp) {
  const result = applyEquipmentAction(state, action, { ...near, random: seeded() });
  assert.equal(result.ok, false);
  assert.match(result.message, pattern);
  assert.equal(result.state, state);
}

const rich = () => { const state = initialEquipmentState({ name: "Thử" }); state.wallet.gold = 10_000_000_000; return state; };

function trained(grade: HiddenWeaponGrade, level: number, random = seeded(), quality?: number) {
  const weapon = newHiddenWeapon(grade, random, quality);
  while (weapon.level < level) {
    if (hiddenWeaponBlocked(weapon.level)) breakHiddenWeapon(weapon, random);
    else trainHiddenWeapon(weapon, hiddenWeaponExp(weapon.level), random);
  }
  return weapon;
}

function wear(state: EquipmentState, slot: number, itemId: number, data: object) {
  const id = `item-${state.nextId++}`;
  state.equipped[slot] = { kind: "equipment", id, itemId, bound: false, locked: false, stars: 9, affixes: [], sockets: [null, null, null, null], ...data };
  return id;
}

test("the shop sells the basic items and none of the best ones", () => {
  const sold = new Set(SHOP_OFFERS.map(offer => offer.itemId));
  for (const id of [HIDDEN_WEAPONS[1].itemId, HIDDEN_WEAPONS[2].itemId, TATTOO_ITEM_ID, HIDDEN_WEAPON_MATERIALS.quality.itemId, TATTOO_MATERIALS.star.itemId]) assert.ok(sold.has(id));
  for (const id of [HIDDEN_WEAPONS[3].itemId, HIDDEN_WEAPONS[4].itemId, ...UPGRADE_BUNDLES.map(([{ itemId }]) => itemId)]) assert.ok(!sold.has(id), `${id} is on sale`);
  // Whatever is not sold must drop somewhere.
  const dropped = new Set<number>(UPGRADE_BUNDLES.map(([{ itemId }]) => itemId));
  for (const { itemId } of [...Object.values(HIDDEN_WEAPON_MATERIALS), ...Object.values(TATTOO_MATERIALS), ...Object.values(TOKEN_MATERIALS)]) assert.notEqual(sold.has(itemId), dropped.has(itemId));
  assert.ok(SHOP_OFFERS.every(offer => Number.isFinite(offer.price)));
});

test("bosses and Tống Liêu drop Kim Sí Linh Vũ and materials that can be picked up", () => {
  for (const items of [rollBachLamHyLoot(() => 0, { owner: true, damageShare: 1 }), rollTongLieuReward(1, true, () => 0)]) {
    const weapon = items.find(item => "hiddenWeapon" in item);
    const bundles = items.filter(item => "kind" in item && item.kind === "material");
    assert.ok(weapon);
    assert.equal(bundles.length, BOSS_UPGRADE_BUNDLES);
    let state = rich();
    for (const item of [weapon, ...bundles]) state = apply(state, { type: "pickupLoot", item });
    assert.ok(state.bag.items.some(item => item?.itemId === HIDDEN_WEAPONS[4].itemId));
    assert.equal(materialCount(state, bundles[0]), bundles.reduce((sum, { quantity }) => sum + quantity, 0));
  }
  // The simple generator above repeats a pattern that skews this count, so this one mixes its bits (mulberry32).
  let seed = 3;
  const random = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  let weapons = 0;
  for (let index = 0; index < 20_000; index++) if (rollBachLamHyLoot(random, { owner: true, damageShare: 1 }).some(item => "hiddenWeapon" in item)) weapons++;
  assert.ok(weapons > 500 && weapons < 700, String(weapons));
  const state = rich();
  refused(state, { type: "pickupLoot", item: { kind: "material", itemId: TATTOO_MATERIALS.brush3.itemId, quantity: 0 } }, /không hợp lệ/);
  refused(state, { type: "pickupLoot", item: { itemId: HIDDEN_WEAPONS[4].itemId, quantity: 1, hiddenWeapon: { ...newHiddenWeapon(4, seeded()), quality: 5_000 } } }, /không hợp lệ/);
});

test("a hidden weapon trains, breaks through and learns its three skills", () => {
  let state = apply(rich(), { type: "purchase", offerId: `knb-${HIDDEN_WEAPONS[2].itemId}` });
  const itemId = state.bag.items.find(item => item?.kind === "equipment")!.id;
  state = apply(state, { type: "equip", itemId });
  const weapon = () => state.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!;
  state = apply(state, { type: "hiddenWeaponTrain", itemId, full: false });
  assert.equal(weapon().level, 2);
  while (weapon().level < 119) {
    const before = state.wallet.gold;
    if (hiddenWeaponBlocked(weapon().level)) {
      refused(state, { type: "hiddenWeaponTrain", itemId, full: true }, /bình cảnh/);
      assert.equal(trainWornHiddenWeapon({ ...state, wallet: { ...state.wallet, gold: 0 } }, 1_000, seeded()), undefined);
      const fee = hiddenWeaponBreakFee(weapon().level);
      state = apply(state, { type: "hiddenWeaponBreak", itemId });
      assert.equal(before - state.wallet.gold, fee);
    } else state = apply(state, { type: "hiddenWeaponTrain", itemId, full: true });
    assert.deepEqual(weapon().skills.map(kind => kind !== null), [40, 70, 90].map(level => weapon().level >= level));
  }
  assert.equal(hiddenWeaponBreakFee(39), 40_000 + 20_000);
  refused(state, { type: "hiddenWeaponTrain", itemId, full: true }, /cao nhất/);

  stock(state, HIDDEN_WEAPON_MATERIALS.wash.itemId, 50);
  const total = weapon().points.reduce((sum, points) => sum + points);
  const first = weapon().points[0];
  state = apply(state, { type: "hiddenWeaponWash", itemId, stat: 0, tries: 10 });
  assert.equal(weapon().points[0], first - 10);
  assert.equal(weapon().points.reduce((sum, points) => sum + points), total);
  assert.equal(weapon().washes, 10);

  stock(state, HIDDEN_WEAPON_MATERIALS.skill.itemId, 1);
  state = apply(state, { type: "hiddenWeaponSkill", itemId });
  assert.ok(weapon().skills.every(kind => kind !== null));
  stock(state, HIDDEN_WEAPON_MATERIALS.rebirth.itemId, 1);
  state = apply(state, { type: "hiddenWeaponRebirth", itemId });
  assert.equal(weapon().level, 1);
  assert.deepEqual(weapon().skills, [null, null, null]);
});

test("kills train only the worn weapon", () => {
  const state = rich();
  assert.equal(trainWornHiddenWeapon(state, 100, seeded()), undefined);
  wear(state, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS[2].itemId, { hiddenWeapon: newHiddenWeapon(2, seeded()) });
  const result = trainWornHiddenWeapon(state, 25, seeded())!;
  assert.deepEqual([result.levels, result.state.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!.exp], [2, 3]);
  assert.equal(state.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!.level, 1);
});

test("kills break through every bottleneck while the player can pay", () => {
  const stops = [39, 49, 59, 69, 79, 89, 99, 109];
  const fees = stops.reduce((sum, level) => sum + hiddenWeaponBreakFee(level), 0);
  const train = (gold: number, exp: number, state = rich()) => {
    state.wallet.gold = gold;
    state.equipped[HIDDEN_WEAPON_SLOT] ?? wear(state, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS[2].itemId, { hiddenWeapon: newHiddenWeapon(2, seeded()) });
    const result = trainWornHiddenWeapon(state, exp, seeded())!;
    assert.ok(restoreEquipmentState(JSON.stringify(result.state)));
    return { ...result, weapon: result.state.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon! };
  };
  const full = train(fees, 99_000_000);
  assert.deepEqual([full.weapon.level, full.weapon.exp, full.levels, full.state.wallet.gold], [119, 0, 118, 0]);
  assert.ok(full.weapon.skills.every(kind => kind !== null));
  // No point is lost at a bottleneck.
  let needed = 0;
  for (let level = 1; level < 41; level++) if (level !== 39) needed += hiddenWeaponExp(level);
  const exact = train(fees, needed + 7);
  assert.deepEqual([exact.weapon.level, exact.weapon.exp], [41, 7]);
  // It waits when the fee is missing and goes on once the player has it.
  const poor = train(hiddenWeaponBreakFee(39) - 1, 99_000_000);
  assert.deepEqual([poor.weapon.level, poor.state.wallet.gold], [39, hiddenWeaponBreakFee(39) - 1]);
  assert.equal(train(hiddenWeaponBreakFee(39), 10, poor.state).weapon.level, 40);
});

test("quality never falls and the finer jade is better", () => {
  const roll = (fine: boolean) => {
    const random = seeded(11);
    let gained = 0;
    for (let index = 0; index < 200; index++) {
      const state = rich();
      const itemId = wear(state, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS[3].itemId, { hiddenWeapon: newHiddenWeapon(3, random, 1_000) });
      stock(state, HIDDEN_WEAPON_MATERIALS[fine ? "fineQuality" : "quality"].itemId, 1);
      gained += apply(state, { type: "hiddenWeaponQuality", itemId, fine, tries: 1 }, random).equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!.quality - 1_000;
    }
    return gained / 200;
  };
  const plain = roll(false), fine = roll(true);
  assert.ok(plain > 80 && plain < 120, String(plain));
  assert.ok(fine > 135 && fine < 165, String(fine));
});

test("Mai Hoa Tiêu becomes Băng Phách Thần Châm and then a full Kim Sí Linh Vũ", () => {
  let state = rich();
  const itemId = wear(state, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS[2].itemId, { hiddenWeapon: trained(2, 89, seeded(), 650) });
  const weapon = () => state.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!;
  const material = HIDDEN_WEAPON_MATERIALS;
  refused(state, { type: "hiddenWeaponUpgrade", itemId }, /cấp 90/);
  state = apply(state, { type: "hiddenWeaponBreak", itemId });
  refused(state, { type: "hiddenWeaponUpgrade", itemId }, /Hàn Băng Tinh Thạch/);
  stock(state, material.frost.itemId, 1);
  state = apply(state, { type: "hiddenWeaponUpgrade", itemId });
  assert.deepEqual([state.equipped[HIDDEN_WEAPON_SLOT]!.itemId, weapon().quality, weapon().level], [HIDDEN_WEAPONS[3].itemId, 1_050, 90]);
  refused(state, { type: "hiddenWeaponStar", itemId }, /Kim Sí/);
  stock(state, material.star.itemId, 9_999);
  state = apply(state, { type: "hiddenWeaponUpgrade", itemId });
  assert.equal(state.equipped[HIDDEN_WEAPON_SLOT]!.itemId, HIDDEN_WEAPONS[4].itemId);
  assert.equal(weapon().combo?.length, 5);
  for (let star = 2; star <= 8; star++) state = apply(state, { type: "hiddenWeaponStar", itemId });
  assert.equal(materialCount(state, material.star), 9_999 - 20 - (3 + 6 + 10 + 15 + 50 + 100 + 200));
  refused(state, { type: "hiddenWeaponStar", itemId }, /8 sao/);
  stock(state, material.combo.itemId, 1);
  state = apply(state, { type: "hiddenWeaponCombo", itemId });
  refused(state, { type: "hiddenWeaponRefine", itemId, line: "attack", tries: 1 }, /tôi độc/);
  state = apply(state, { type: "hiddenWeaponPoison", itemId, element: "fire" });
  stock(state, material.poison.itemId, 9_999);
  for (const line of ["maxHp", "attack", "accuracy"] as const) state = apply(state, { type: "hiddenWeaponRefine", itemId, line, tries: 50 });
  assert.deepEqual(weapon().poison, { element: "fire", maxHp: 10_688, attack: 176, accuracy: 2_175 });
  state = apply(state, { type: "hiddenWeaponPoison", itemId, element: "ice" });
  assert.deepEqual(weapon().poison, { element: "ice", maxHp: 10_688, attack: 176, accuracy: 2_175 });
  const bare = structuredClone(state);
  delete bare.equipped[HIDDEN_WEAPON_SLOT];
  // Eight stars give half as much again.
  assert.equal(getCharacterStats(state, 0).iceAttack - getCharacterStats(bare, 0).iceAttack, 264);
});

test("a level 98 weapon shows the recorded attack", () => assert.equal(hiddenWeaponAttack(98), 799));

test("saved data with impossible values is refused", () => {
  const good = trained(4, 100);
  assert.ok(validHiddenWeapon(good, 4));
  const bad: Partial<HiddenWeaponData>[] = [{ level: 120 }, { quality: 1_200 }, { points: [999, 1, 1, 1, 1] }, { skills: [null, null, null] }, { stars: 9 }, { combo: null }, { washes: -1 }, { exp: 9e9 }];
  for (const change of bad) assert.ok(!validHiddenWeapon({ ...good, ...change }, 4), JSON.stringify(change));
  assert.ok(!validHiddenWeapon(good, 3));
  const tattoo = newTattoo(seeded());
  assert.ok(validTattoo(tattoo));
  for (const change of [{ level: 101 }, { stars: 10 }, { growth: 5 }, { lines: ["maxHp", "maxHp"] }, { lines: ["toString"] }, { extended: { ...tattoo.extended, life: { element: "ice", level: 1 } } }]) {
    assert.ok(!validTattoo({ ...tattoo, ...change }), JSON.stringify(change));
  }
});

/** Casts one skill at the practice dummy and lets six seconds pass. */
function cast(skillId: number, weapon?: HiddenWeaponData) {
  let now = 1_800_000_000_000;
  const equipment = rich();
  if (weapon) wear(equipment, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPONS[4].itemId, { hiddenWeapon: weapon });
  let state: CombatState = { ...createCombatState(now), schoolId: 0, randomSeed: 7 };
  const run = (command: Parameters<typeof updateCombat>[1]) => { state = updateCombat(state, command, catalog, now); };
  const worn = equipmentCombatCommand(equipment, 0, true);
  run({ ...worn, armed: true, stats: { ...worn.stats, accuracy: 100_000_000 } });
  run({ type: "selectTarget", selected: true, target: "dummy" });
  state.position = { x: DUMMY_POSITION.x + 1, z: DUMMY_POSITION.z };
  state.player.hp = Math.floor(state.player.maxHp / 2);
  const before = state;
  run({ type: "cast", skillId });
  const after = state, seen = [...state.events];
  for (let step = 0; step < 30; step++) { now += 200; run({ type: "advance" }); seen.push(...state.events.filter(event => !seen.some(old => old.id === event.id))); }
  return { before, after, hits: seen.filter(event => event.kind === "damage" && event.target === "dummy").length, blocked: seen.find(event => event.kind === "blocked")?.label };
}

test("the basic skills need a worn weapon and then work", () => {
  for (const skillId of [274, 275, 276, HIDDEN_WEAPON_COMBO_ID]) {
    assert.match(cast(skillId).blocked ?? "", /Ám Khí|Kim Sí/);
    const skill = catalog.basicSkills!.find(({ id }) => id === skillId)!;
    assert.ok(existsSync(new URL("../public" + skill.iconUrl, import.meta.url)));
  }
  const full = trained(4, 119);
  for (const [slot, kinds] of KINDS.entries()) for (const kind of kinds) {
    const skillId = 274 + slot, name = `${skillId}/${kind}`;
    const { before, after, hits, blocked } = cast(skillId, { ...full, skills: full.skills.map((other, index) => index === slot ? kind : other) });
    assert.equal(blocked, undefined, name);
    assert.ok(after.cooldowns[`basic/group/${114 + slot}`] > after.now, name);
    assert.ok(after.player.mp < before.player.mp, name);
    const statuses = [...after.statuses.dummy, ...after.statuses.player].map(({ status }) => status);
    for (const { iconUrl } of statuses) assert.ok(iconUrl && existsSync(new URL("../public" + iconUrl, import.meta.url)), `${name} ${iconUrl}`);
    if (slot === 0) assert.ok(hits > 0, name);
    else if (slot === 1) assert.equal(after.statuses.dummy.length, 1, name);
    else if (kind === 15) assert.ok(after.player.hp > before.player.hp, name);
    else assert.equal(after.statuses.player.length, 1, name);
  }
  assert.equal(cast(HIDDEN_WEAPON_COMBO_ID, full).hits, 5);
});

test("every skill kind has text and an effect inside its range", () => {
  const attack = { ice: 100, fire: 200, mystic: 300, poison: 400 };
  for (const [slot, list] of KINDS.entries()) for (const kind of list) for (const quality of [200, 650, 1_199]) for (const level of [90, 119]) {
    const weapon = { ...trained(4, 90), level, quality, skills: [1, 1, 1].map((other, index) => index === slot ? kind : other) };
    assert.ok(hiddenWeaponSkillText(weapon, slot));
    assert.ok(hiddenWeaponSkillEffect(hiddenWeaponEffectIds(weapon), 274 + slot, () => 0.5, { schoolId: 3, strike: 0, attack }));
  }
  const weapon: HiddenWeaponData = { ...trained(4, 90), level: 110, quality: 1_100, stars: 8, skills: [1, 1, 1], combo: ["poison", "ice", "fire", "mystic", "poison"] };
  const ids = hiddenWeaponEffectIds(weapon);
  assert.equal(hiddenWeaponSkillText(weapon, 0), "ra đòn với 34.220-35.930 ngoại công cộng thêm");
  const low = hiddenWeaponSkillEffect(ids, 274, () => 0, { schoolId: 0, strike: 0, attack });
  assert.deepEqual(low?.kind === "damage" && low.attackAdd, { external: 34_220 });
  const last = hiddenWeaponSkillEffect(ids, HIDDEN_WEAPON_COMBO_ID, () => 0, { schoolId: 0, strike: 4, attack });
  assert.deepEqual(last?.kind === "damage" && last.attackAdd, { poison: 180 });
});

test("a dragon tattoo grows to level 100 and nine stars", () => {
  let state = apply(rich(), { type: "purchase", offerId: `knb-${TATTOO_ITEM_ID}`, quantity: 2 });
  const [first, food] = state.bag.items.filter(item => item?.itemId === TATTOO_ITEM_ID);
  const itemId = first!.id;
  state = apply(state, { type: "equip", itemId });
  const tattoo = () => state.equipped[TATTOO_SLOT]!.tattoo!;
  state = apply(state, { type: "tattooFeed", itemId, foodId: food!.id });
  assert.equal(tattoo().level, 2);
  assert.equal(tattooGrowthLeft({ level: 1, growth: 0 }), 2_309);
  stock(state, TATTOO_MATERIALS.growth.itemId, 999);
  state = apply(state, { type: "tattooGrow", itemId, material: "growth", count: 999 });
  assert.deepEqual([tattoo().level, tattoo().growth], [100, 0]);
  assert.equal(materialCount(state, TATTOO_MATERIALS.growth), 999 - Math.ceil(2_308 / 5));

  stock(state, TATTOO_MATERIALS.star.itemId, 9_999);
  for (let star = 2; star <= 5; star++) state = apply(state, { type: "tattooStar", itemId });
  refused(state, { type: "tattooStar", itemId }, /Sơ Cấp/);
  stock(state, TATTOO_MATERIALS.brush1.itemId, 10);
  stock(state, TATTOO_MATERIALS.brush3.itemId, 1_700);
  state = apply(state, { type: "tattooStar", itemId });
  assert.deepEqual([materialCount(state, TATTOO_MATERIALS.brush1), materialCount(state, TATTOO_MATERIALS.brush3)], [0, 1_680]);
  state = apply(state, { type: "tattooStar", itemId });
  state = apply(state, { type: "tattooStar", itemId });
  refused(state, { type: "tattooStar", itemId }, /Huyễn Sắc/);
  state = apply(state, { type: "tattooBrush", count: 300 });
  state = apply(state, { type: "tattooStar", itemId });
  assert.equal(tattoo().stars, 9);
  assert.equal(materialCount(state, TATTOO_MATERIALS.star), 9_999 - 2_250);
  refused(state, { type: "tattooStar", itemId }, /9 sao/);

  stock(state, TATTOO_MATERIALS.reroll.itemId, 40);
  for (let index = 0; index < 40; index++) {
    state = apply(state, { type: "tattooReroll", itemId }, seeded(index));
    assert.ok(tattoo().lines.length >= 4 && tattoo().lines.length <= 7);
  }
});

test("tattoo values match the recorded level 100 item with eight stars", () => {
  const value = (stat: string) => tattooLineValue(stat, 100, 8);
  assert.deepEqual(["maxHp", "maxMp", "iceAttack", "internalDefense", "accuracy", "vitality"].map(value), [14_945, 7_695, 231, 2_621, 1_458, 136]);
  const tattoo = newTattoo(seeded());
  growTattoo(tattoo, 2_309);
  assert.ok(tattooStats({ ...tattoo, lines: [] }).accuracy === 1_230 && tattooStats({ ...tattoo, lines: [] }).evasion === 410);
});

test("extended lines cost stones and a new element starts over", () => {
  let state = rich();
  const itemId = wear(state, TATTOO_SLOT, TATTOO_ITEM_ID, { tattoo: { ...newTattoo(seeded()), lines: ["maxMp"] } });
  const tattoo = () => state.equipped[TATTOO_SLOT]!.tattoo!;
  for (const kind of ["life", "pierce"] as const) stock(state, TATTOO_MATERIALS[kind].itemId, 2_000);
  const plain = getCharacterStats(state, 0);
  refused(state, { type: "tattooExtend", itemId, kind: "life", element: "ice" }, /chọn thuộc tính/);
  for (let level = 1; level <= 10; level++) {
    state = apply(state, { type: "tattooExtend", itemId, kind: "life", element: null });
    state = apply(state, { type: "tattooExtend", itemId, kind: "pierce", element: "fire" });
  }
  assert.equal(materialCount(state, TATTOO_MATERIALS.life), 2_000 - 920);
  refused(state, { type: "tattooExtend", itemId, kind: "life", element: null }, /cao nhất/);
  assert.equal(getCharacterStats(state, 0).maxHp, plain.maxHp + Math.round(plain.maxHp * 0.2));
  assert.deepEqual(equipmentCombatCommand(state, 0).stats.resistanceFloor, { ice: 0, fire: 30, mystic: 0, poison: 0 });
  state = apply(state, { type: "tattooExtend", itemId, kind: "pierce", element: "ice" });
  assert.deepEqual(tattoo().extended.pierce, { element: "ice", level: 1 });
});

test("the resistance floor lets penetration go below zero, but no further", () => {
  const none = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
  const stats = (rest: Partial<CombatStats>): CombatStats => ({ attack: none, defense: none, penetration: { ice: 0, fire: 0, mystic: 0, poison: 0 }, accuracy: 1, evasion: 1, critical: 0, criticalDefense: 0, ...rest });
  const hit = (penetration: number, floor: number) => calculateCombatDamage(stats({ attack: { ...none, ice: 1_000 }, penetration: { ice: penetration, fire: 0, mystic: 0, poison: 0 },
    ...(floor && { resistanceFloor: { ice: floor, fire: 0, mystic: 0, poison: 0 } }) }), stats({ defense: { ...none, ice: 20 } }),
  { ...none, ice: 1 }, { kind: "damage", recipient: "dummy" }, false).channels.ice;
  assert.deepEqual([hit(0, 0), hit(100, 0), hit(100, 30), hit(35, 30)], [800, 1_000, 1_300, 1_150]);
});

test("far away and by broken messages nothing changes", () => {
  const state = rich();
  const itemId = wear(state, TATTOO_SLOT, TATTOO_ITEM_ID, { tattoo: newTattoo(seeded()) });
  assert.match(applyEquipmentAction(state, { type: "tattooStar", itemId }).message, /Tiêu Ưng/);
  assert.match(applyEquipmentAction(state, { type: "hiddenWeaponBreak", itemId }).message, /Yến Thanh/);
  const send = (intent: object) => parseGameMessage({ type: "action", seq: 1, id: "00000000-0000-4000-8000-000000000001", action: { type: "equipment", intent } });
  assert.ok(send({ type: "hiddenWeaponWash", itemId, stat: 4, tries: 50 }));
  assert.ok(send({ type: "tattooExtend", itemId, kind: "life", element: null }));
  const broken = [{ type: "hiddenWeaponWash", itemId, stat: 5, tries: 1 }, { type: "hiddenWeaponRefine", itemId, line: "toString", tries: 1 }, { type: "tattooExtend", itemId, kind: "life", element: "x" },
    { type: "tattooGrow", itemId, material: "star", count: 1 }];
  for (const intent of broken) {
    let accepted: unknown;
    try { accepted = send(intent); } catch { accepted = null; }
    assert.ok(!accepted, JSON.stringify(intent));
  }
});

test("both items have their own slot and every material has a picture entry", () => {
  assert.deepEqual([HIDDEN_WEAPONS[4].itemId, TATTOO_ITEM_ID].map(id => equipmentSlotIds(EQUIPMENT_TEMPLATES.get(id)!.equipPoint)), [[17], [18]]);
  for (const { itemId } of [...Object.values(HIDDEN_WEAPON_MATERIALS), ...Object.values(TATTOO_MATERIALS)]) {
    const icon = MATERIAL_ITEMS.get(itemId)?.icon;
    assert.ok(icon && existsSync(new URL(`../public/assets/lac-duong-local/equipment-icons/${icon}.png`, import.meta.url)), String(itemId));
  }
});
