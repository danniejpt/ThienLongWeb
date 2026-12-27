import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { applyEquipmentAction, bossEquipmentItem, EQUIPMENT_TEMPLATES, getCharacterStats, initialEquipmentState, restoreEquipmentState,
  rollTenStarLoot, type EquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { EQUIPMENT_EFFECTS } from "../lib/lac-duong-combat/equipment-effects";
import { createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import { DUMMY_POSITION } from "../lib/lac-duong-combat/model";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";

const avatar = { ...defaultLuoyangAppearance("male"), name: "Kiếm Khách" };
const catalog = getCombatCatalog();
const STRIKE = catalog.schools[0].skills.find(skill => skill.target === "dummy" && !skill.cost.rage && !skill.area &&
  skill.effects.some(effect => effect.kind === "damage"))!.id;

function wear(state: EquipmentState, itemId: number) {
  const template = EQUIPMENT_TEMPLATES.get(itemId)!;
  const draft = structuredClone(state);
  const item = bossEquipmentItem(rollTenStarLoot(() => 0.5, [template]), "item-" + draft.nextId++);
  draft.bag.items[draft.bag.items.indexOf(null)] = item;
  const worn = applyEquipmentAction(draft, { type: "equip", itemId: item.id });
  assert.ok(worn.ok, template.name);
  return { state: worn.state, item };
}

/** Strikes the practice enemy with plain attacks until the seconds run out. */
function fight(itemId: number, seconds = 600) {
  const { state: equipment } = wear(initialEquipmentState(avatar), itemId);
  let now = 1_800_000_000_000;
  let state = createCombatState(now);
  const run = (command: Parameters<typeof updateCombat>[1]) => { state = updateCombat(state, command, catalog, now); };
  state = { ...state, schoolId: 0, randomSeed: 99 };
  run({ ...equipmentCombatCommand(equipment, 0, true), armed: true });
  run({ type: "selectTarget", selected: true, target: "dummy" });
  state.position = { x: DUMMY_POSITION.x + 1, z: DUMMY_POSITION.z };
  const seen = new Set<number>();
  let locked = 0, healed = 0;
  for (let step = 0; step < seconds * 5; step++) {
    now += 200;
    state.player.hp = 1_000;
    state.player.mp = state.player.maxMp;
    run({ type: "advance" });
    if (step % 5 === 0) run({ type: "cast", skillId: STRIKE });
    if (state.player.hp > 1_000) healed++;
    for (const { status } of [...state.statuses.dummy, ...state.statuses.player]) seen.add(status.id);
    if (state.statuses.dummy.some(({ status }) => status.moveLocked)) locked++;
  }
  return { state, seen, locked, healed };
}

test("every effect belongs to a real item and its icons exist", () => {
  for (const [id, { effects }] of Object.entries(EQUIPMENT_EFFECTS)) {
    assert.ok(EQUIPMENT_TEMPLATES.has(Number(id)), id);
    for (const effect of effects) if (effect.kind === "status") {
      assert.ok(existsSync(new URL("../public" + effect.status.iconUrl, import.meta.url)), effect.status.label);
    }
  }
  for (const item of EQUIPMENT_TEMPLATES.values()) if (item.artifact || item.trungLau) assert.ok(item.itemId in EQUIPMENT_EFFECTS, item.name);
});

test("Trùng Lâu always carries all nine lines and can be worn from level 50", () => {
  for (const id of [10422016, 10423024, 10423025]) {
    const template = EQUIPMENT_TEMPLATES.get(id)!;
    assert.equal(template.requiredLevel, 50);
    const { state, item } = wear(initialEquipmentState(avatar), id);
    assert.deepEqual(item.affixes.map(({ stat }) => stat).sort(), Object.keys(template.rollOptions).sort());
    assert.equal(item.affixes.length, 9);
    assert.deepEqual(restoreEquipmentState(JSON.stringify(state)), state);
  }
});

test("a level 102 artifact can add a percentage of health, and older ones with five lines still load", () => {
  const { state } = wear(initialEquipmentState(avatar), 10301200);
  const weapon = state.equipped[0]!;
  assert.equal(weapon.affixes.length, 6);
  weapon.affixes = weapon.affixes.filter(({ stat }) => stat !== "maxHpPercent").slice(0, 5);
  assert.deepEqual(restoreEquipmentState(JSON.stringify(state)), state);
  const before = getCharacterStats(state, 0).maxHp;
  weapon.affixes.push({ stat: "maxHpPercent", value: 6 });
  assert.ok(restoreEquipmentState(JSON.stringify(state)));
  assert.equal(getCharacterStats(state, 0).maxHp, before + Math.round(before * 0.09));
});

test("two rings count once", () => {
  const first = wear(initialEquipmentState(avatar), 10422016).state;
  const both = wear(first, 10422016).state;
  assert.deepEqual(equipmentCombatCommand(both, 0).equipmentEffects, [10422016]);
});

test("Trùng Lâu seals the enemy now and then, and taking it off ends that", () => {
  const { seen, locked, state } = fight(10422016);
  assert.ok(seen.has(5954), "the ring never sealed");
  assert.ok(locked > 0 && locked < 1_500, String(locked));
  const bare = updateCombat(state, equipmentCombatCommand(initialEquipmentState(avatar), 0), catalog, state.now);
  assert.equal(bare.player.equipmentEffects, undefined);
});

test("artifacts weaken the enemy, strengthen the wearer, slow or drain health", () => {
  const golden = fight(10300004, 120);
  assert.ok(golden.seen.has(9049) && golden.seen.has(9099));
  assert.ok(fight(10305200, 60).seen.has(9186));
  const drained = fight(10300100, 60);
  assert.ok(drained.healed > 0 && !drained.locked);
});
