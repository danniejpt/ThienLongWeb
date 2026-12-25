import assert from "node:assert/strict";
import test from "node:test";
import { getCombatCatalog, getDefaultAttackSkill } from "../lib/lac-duong-combat/catalog";
import { combatIsStealthed, createCombatState, isHostileTarget, updateCombat } from "../lib/lac-duong-combat/engine";
import type { CombatCommand, CombatPeerTarget, CombatState } from "../lib/lac-duong-combat/model";

const catalog = getCombatCatalog();
const recipient: CombatPeerTarget = {
  id: "peer:second", name: "Tiểu Linh", level: 89, position: { x: 186, z: 322 }, challenging: false,
  hp: 5_000, maxHp: 40_000, mp: 0, maxMp: 12_000, rage: 0, maxRage: 100,
};

function step(state: CombatState, command: CombatCommand, now = state.now) {
  return updateCombat(state, command, catalog, now, () => 0);
}

function selectsPeer(schoolId: number, target = recipient) {
  let state: CombatState = { ...createCombatState(), position: { x: 185, z: 322 }, unreadSupport: [] };
  state = step(state, { type: "joinSchool", schoolId });
  state = step(state, { type: "syncPeers", peers: [target] });
  return step(state, { type: "selectTarget", selected: true, target: target.id });
}

test("Xuân Hoa Thu Nguyệt heals a peer with the source mastery through a single internal delivery", () => {
  let sender = selectsPeer(4);
  sender = step(sender, { type: "syncEquipment", armed: true, stats: sender.player.stats,
    proficiency: { masteryLevel: 180, trainingScore: 0 } });
  const cast = step(sender, { type: "cast", skillId: 426 });
  assert.equal(cast.selectedTarget, recipient.id);
  assert.equal(cast.distance, 1);
  assert.equal(cast.mobs, undefined);
  assert.equal(cast.player.hp, sender.player.hp);
  assert.equal(cast.player.mp, sender.player.mp - 558);
  assert.equal(cast.peers?.[recipient.id]?.hp, recipient.hp);
  assert.equal(cast.events.at(-1)?.target, recipient.id);
  assert.equal(sender.unreadSupport?.length, 0);
  assert.equal(cast.unreadSupport?.length, 1);
  const support = cast.unreadSupport![0];
  assert.equal(support.target, recipient.id);
  assert.equal(support.masteryLevel, 180);
  assert.deepEqual(support.effects.map(({ recipient, kind }) => [recipient, kind]), [["player", "heal"]]);

  const base = createCombatState();
  const received = step({ ...base, player: { ...base.player, hp: recipient.hp } }, { type: "receivePeerSupport", support });
  assert.equal(received.schoolId, null);
  assert.equal(received.player.hp, recipient.hp + 8_470 + 20 * 40);
  assert.equal(received.events.at(-1)?.kind, "heal");
  assert.equal(received.unreadSupport, undefined);
});

test("Khởi Tử Hồi Sinh requires a fallen peer and keeps the charged target after a reselection", () => {
  let healer = selectsPeer(4);
  healer = step(healer, { type: "cast", skillId: 408 });
  assert.equal(healer.cast, null);
  assert.equal(healer.events.at(-1)?.label, "Cần đồng đội đã gục");
  healer = step(healer, { type: "syncPeers", peers: [{ ...recipient, hp: 0 }] });
  healer = step(healer, { type: "cast", skillId: 408 });
  assert.equal(healer.cast?.endsAt, 10_000);
  assert.equal(healer.cast?.target, recipient.id);

  const retargeted = step(healer, { type: "selectTarget", selected: true, target: "player" }, 1_000);
  const released = step(retargeted, { type: "advance" }, 10_000);
  assert.equal(released.unreadSupport?.length, 1);
  assert.equal(released.unreadSupport?.[0]?.target, recipient.id);
  assert.equal(released.player.mp, healer.player.mp - 250);
  const fallen = step(createCombatState(), { type: "forfeit" });
  assert.ok(fallen.defeatedAt !== undefined);
  const revived = step(fallen, { type: "receivePeerSupport", support: released.unreadSupport![0] }, 10_000);
  assert.equal(revived.player.hp, 4_000);
  assert.equal(revived.player.mp, 1_200);
  assert.equal(revived.defeatedAt, undefined);
});

test("entering the challenge blocks charge completion and leaves the public peer selectable", () => {
  const caster = selectsPeer(7);
  const charging = step(caster, { type: "cast", skillId: 514 });
  assert.equal(charging.cast?.endsAt, 1_000);
  const challenging = step(charging, { type: "syncPeers", peers: [{ ...recipient, challenging: true }] }, 1_000);
  assert.equal(challenging.cast, null);
  assert.equal(challenging.selectedTarget, recipient.id);
  assert.equal(challenging.player.mp, caster.player.mp);
  assert.equal(challenging.unreadSupport?.length, 0);
  const retry = step(challenging, { type: "cast", skillId: 514 });
  assert.equal(retry.events.at(-1)?.label, "Không thể hỗ trợ người đang khiêu chiến Thiên Tử.");

  const vanished = step(charging, { type: "syncPeers", peers: [] }, 1_000);
  assert.equal(vanished.cast, null);
  assert.equal(vanished.selectedTarget, null);
  assert.equal(vanished.unreadSupport?.length, 0);
});

test("peer selection supports a directed buff without enabling attacks or area support", () => {
  const caster = selectsPeer(1);
  assert.equal(isHostileTarget(caster, recipient.id), false);
  const attack = getDefaultAttackSkill(catalog.schools.find(school => school.id === 1))!;
  const blocked = step(caster, { type: "cast", skillId: attack.id });
  assert.equal(blocked.events.at(-1)?.kind, "blocked");
  assert.equal(blocked.player.mp, caster.player.mp);
  assert.equal(blocked.unreadSupport?.length, 0);

  const cast = step(caster, { type: "cast", skillId: 318 });
  assert.equal(cast.statuses.player.length, 0);
  const buffed = step(createCombatState(), { type: "receivePeerSupport", support: cast.unreadSupport![0] });
  assert.ok(buffed.statuses.player.some(({ status }) => status.revival?.hpPercent === 32));

  const area = step(selectsPeer(7), { type: "cast", skillId: 496 });
  assert.equal(area.cast?.target, "player");
  const areaReleased = step(area, { type: "advance" }, 5_000);
  assert.equal(combatIsStealthed(areaReleased), true);
  assert.equal(areaReleased.unreadSupport?.length, 0);
});
