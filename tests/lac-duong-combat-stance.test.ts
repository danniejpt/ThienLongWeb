import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Bone, Object3D, Quaternion, Vector3 } from "three";
import { bindCombatStatusAttachment } from "../app/(game)/(lac-duong)/combat-projectiles";
import { getCombatCatalog, getDefaultAttackSkill } from "../lib/lac-duong-combat/catalog";
import {
  combatPreventsActionPose, combatStanceActive, createCombatState, updateCombat,
} from "../lib/lac-duong-combat/engine";
import type { CombatCommand, CombatState } from "../lib/lac-duong-combat/model";

const catalog = getCombatCatalog();
const school = catalog.schools.find(entry => entry.id === 4)!;

function step(state: CombatState, command: CombatCommand, now = state.now) {
  return updateCombat(state, command, catalog, now, () => 0);
}

test("hostile skill casts refresh the eight-second combat stance hold", () => {
  const skill = getDefaultAttackSkill(school)!;
  assert.equal(skill.startsCombat, true);
  let state = step(createCombatState(), { type: "joinSchool", schoolId: school.id });
  state = step(state, { type: "selectTarget", selected: true });
  assert.equal(combatStanceActive(state), false);

  state = step(state, { type: "cast", skillId: skill.id }, 1_000);
  assert.equal(combatStanceActive(state), true);
  assert.equal(combatStanceActive(state, 8_999), true);
  assert.equal(combatStanceActive(state, 9_000), false);

  state = step(state, { type: "cast", skillId: skill.id }, 6_000);
  state = step(state, { type: "selectTarget", selected: false });
  assert.equal(combatStanceActive(step(state, { type: "advance" }, 13_999)), true);
  assert.equal(combatStanceActive(step(state, { type: "advance" }, 14_000)), false);
});

test("taking damage enters combat stance and incapacitation preserves it", () => {
  const idle = createCombatState();
  const damaged = step(idle, { type: "takeDamage", source: "dummy", amount: 100 }, 2_000);
  assert.equal(damaged.player.hp, idle.player.hp - 100);
  assert.equal(combatStanceActive(damaged), true);

  const stunned = step(damaged, {
    type: "applyStatus", recipient: "player", status: {
      id: 14, label: "Ma tí", kind: "debuff", durationMs: 12_000,
      moveLocked: true, actionLocks: ["action1", "action2"],
    },
  }, 3_000);
  assert.equal(combatPreventsActionPose(stunned), true);
  assert.equal(combatStanceActive(stunned), true);
  assert.equal(combatStanceActive(step(stunned, { type: "advance" }, 9_999)), true);
  const expired = step(stunned, { type: "advance" }, 10_000);
  assert.equal(combatPreventsActionPose(expired), true);
  assert.equal(combatStanceActive(expired), false);
});

test("control effects follow the pose of a player target", () => {
  const root = new Object3D();
  const head = new Bone();
  head.name = "m_Bip01_Head";
  head.position.y = 2;
  root.rotation.y = 0.85;
  root.add(head);

  const sample = bindCombatStatusAttachment({ effect: "buff_hunmi_01", point: "头顶状态点" }, {
    bone: head.name, translation: [0, 0.25, 0], rotation: [0, 0, 0, 1],
  }, new Object3D(), { root, hitHeight: 1.25, headHeight: 2, animatedAttachments: true });
  assert.ok(sample);
  const position = new Vector3();
  const rotation = new Quaternion();
  sample(0, position, rotation);
  assert.equal(position.y, 2.25);
  head.position.y = 1.75;
  sample(1, position, rotation);
  assert.equal(position.y, 2);
  assert.deepEqual(rotation.toArray(), [0, 0, 0, 1]);
});

test("the Nga My aura follows the animated chest with the client's world orientation", () => {
  const bytes = readFileSync(new URL("../public/assets/lac-duong-local/combat/projectiles.glb", import.meta.url));
  const { statuses, femaleLocators, femaleActions } = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))).asset.extras;
  const binding = statuses[145].persistent;
  const locator = femaleLocators[binding.point];
  const root = new Object3D();
  const spine = new Bone();
  spine.name = locator.bone;
  root.add(spine);
  const sample = bindCombatStatusAttachment(binding, locator, root);
  assert.ok(sample);
  const offset = new Vector3(...locator.translation as [number, number, number]);
  const position = new Vector3();
  const rotation = new Quaternion();
  root.scale.setScalar(0.01);
  for (const heading of [0, 1.2]) {
    root.position.set(heading, 0, 3);
    root.rotation.y = heading;
    spine.position.set(0, 130, 1);
    spine.rotation.z = 0.33 + heading;
    sample(heading, position, rotation);
    assert.ok(position.distanceTo(spine.localToWorld(offset.clone())) < 1e-8);
    assert.deepEqual(rotation.toArray(), [0, 0, 0, 1]);
  }
  assert.equal(femaleActions[404].charge[0].point, "Bone08");
  assert.deepEqual(femaleActions[409].release[0].offset, [0, 20, 0]);
});

test("healing an ally from peace leaves the combat stance inactive", () => {
  const skill = school.skills.find(entry => entry.id === 426)!;
  assert.equal(skill.startsCombat, undefined);
  let state = step({ ...createCombatState(), unreadSupport: [] }, { type: "joinSchool", schoolId: school.id });
  const target = "peer:ally";
  state = step(state, { type: "syncPeers", peers: [{
    id: target, name: "Đồng đội", level: 89, position: state.position, challenging: false,
    hp: 5_000, maxHp: 40_000, mp: 0, maxMp: 12_000, rage: 0, maxRage: 100,
  }] });
  state = step(state, { type: "selectTarget", selected: true, target });
  state = step(state, { type: "cast", skillId: skill.id }, 1_000);
  assert.equal(state.unreadSupport?.[0]?.effects[0]?.kind, "heal");
  assert.equal(combatStanceActive(state), false);
});
