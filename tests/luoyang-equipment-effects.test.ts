import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { applyEquipmentAction, bossEquipmentItem, EQUIPMENT_TEMPLATES, getCharacterStats, initialEquipmentState, restoreEquipmentState,
  rollTenStarLoot, type EquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { EQUIPMENT_EFFECTS } from "../lib/lac-duong-combat/equipment-effects";
import { createCombatState, pullDuelOpponent, pushDuelOpponent, updateCombat } from "../lib/lac-duong-combat/engine";
import { canCancelPlayerStatus } from "../lib/lac-duong-combat/manual-status-cancel";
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
  delete item.unidentified;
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
  for (const [id, { effects = [], aura }] of Object.entries(EQUIPMENT_EFFECTS)) {
    assert.ok(EQUIPMENT_TEMPLATES.has(Number(id)), id);
    if (aura) assert.ok(existsSync(new URL("../public" + aura.iconUrl, import.meta.url)), aura.label);
    for (const effect of effects) if (effect.kind === "status") {
      assert.ok(existsSync(new URL("../public" + effect.status.iconUrl, import.meta.url)), effect.status.label);
    }
  }
  for (const item of EQUIPMENT_TEMPLATES.values()) if (item.artifact || item.trungLau) assert.ok(item.itemId in EQUIPMENT_EFFECTS, item.name);
});

test("Trùng Lâu always carries all nine lines and can be worn from level 50", () => {
  for (const id of [10422016, 10423024, 10423025, 10420088, 10420089, 10413102, 10413104, 10415055, 10415056]) {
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

test("the Trùng Lâu necklace blinds, and its robe raises health by a percentage", () => {
  assert.ok(fight(10420088).seen.has(5983), "the necklace never blinded");
  assert.ok(fight(10420089).seen.has(5985), "the true necklace never blinded");
  for (const [id, percent] of [[10413102, 5], [10413104, 10]]) {
    const { state } = wear(initialEquipmentState(avatar), id);
    const raised = getCharacterStats(state, 0).maxHp;
    const plain = raised / (1 + percent / 100);
    assert.equal(getCharacterStats(state, 0).maxHpPercent, percent);
    state.equipped[16]!.itemId = 10415055;
    assert.ok(Math.abs(getCharacterStats(state, 0).maxHp - plain) < 1);
  }
});

test("the Trùng Lâu shoulder guard softens blows, sometimes shrugs off control, and leaves with the item", () => {
  const now = 1_800_000_000_000;
  const plain = equipmentCombatCommand(initialEquipmentState(avatar), 0, true);
  const guarded = (id: number) => equipmentCombatCommand(wear(initialEquipmentState(avatar), id).state, 0, true);
  const auras = (state: ReturnType<typeof createCombatState>) => state.statuses.player.filter(({ status }) => status.controlResistPercent);
  // The same attacker strikes the same defender, who differs only by the aura.
  const strike = (command: typeof plain, randomSeed = 5, roll = 0.5, equipmentEffects: number[] = []) => {
    const self = "mob:duel:a" as const, other = "mob:duel:b" as const;
    const defender = updateCombat(createCombatState(now), { ...command, stats: plain.stats, resources: { maxHp: 1e9, maxMp: 1e4, maxRage: 1e3, hp: 1e9, mp: 1e4 } }, catalog, now);
    let attacker = updateCombat({ ...createCombatState(now), schoolId: 0, randomSeed }, { ...plain, armed: true, equipmentEffects }, catalog, now);
    defender.position = { x: attacker.position.x + 1, z: attacker.position.z };
    attacker = pullDuelOpponent(attacker, self, { id: other, name: "B", level: 119, state: defender });
    const first = attacker.nextId;
    let time = now;
    const run = (next: Parameters<typeof updateCombat>[1]) => { attacker = updateCombat(attacker, next, catalog, time, () => roll); };
    run({ type: "selectTarget", selected: true, target: other });
    run({ type: "cast", skillId: STRIKE });
    for (let step = 0; step < 20; step++) { time += 200; run({ type: "advance" }); }
    const back = pushDuelOpponent(attacker, defender, self, other, first, catalog);
    assert.deepEqual(auras(back).map(({ status }) => status.id), auras(defender).map(({ status }) => status.id));
    return back;
  };
  const struck = (command: typeof plain) => 1e9 - strike(command).player.hp;
  const full = struck(plain);
  assert.ok(full > 100, String(full));
  assert.ok(Math.abs(struck(guarded(10415055)) / full - 0.95) < 0.01);
  assert.ok(Math.abs(struck(guarded(10415056)) / full - 0.90) < 0.01);

  // With a roll of 0 the attacker's ring seals on every hit, so only the guard can stop it.
  const shoulder = guarded(10415055);
  let resisted = 0;
  for (let index = 1; index <= 2_000; index++) {
    const after = strike(shoulder, Math.imul(index, 2_654_435_761) >>> 0 || 1, 0, [10422016]);
    if (!after.statuses.player.some(({ status }) => status.id === 5954)) resisted++;
  }
  assert.ok(resisted > 60 && resisted < 140, String(resisted));
  assert.ok(strike(plain, 5, 0, [10422016]).statuses.player.some(({ status }) => status.id === 5954));

  let state = updateCombat(createCombatState(now), guarded(10415055), catalog, now);
  const [aura] = auras(state);
  assert.equal(aura.status.id, 5988);
  assert.equal(canCancelPlayerStatus(aura, now), false);
  state = updateCombat(state, guarded(10415055), catalog, now + 1);
  assert.equal(auras(state)[0].instanceId, aura.instanceId);
  state = updateCombat(state, { type: "joinSchool", schoolId: 3 }, catalog, now + 2);
  assert.equal(auras(state).length, 1);
  state = updateCombat(state, guarded(10415056), catalog, now + 3);
  assert.deepEqual(auras(state).map(({ status }) => status.id), [5989]);
  assert.equal(auras(updateCombat(state, plain, catalog, now + 4)).length, 0);
});

test("artifacts weaken the enemy, strengthen the wearer, slow or drain health", () => {
  const golden = fight(10300004, 120);
  assert.ok(golden.seen.has(9049) && golden.seen.has(9099));
  assert.ok(fight(10305200, 60).seen.has(9186));
  const drained = fight(10300100, 60);
  assert.ok(drained.healed > 0 && !drained.locked);
});
