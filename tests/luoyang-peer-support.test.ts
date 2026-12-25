import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { combatStatsFor } from "../lib/lac-duong-combat/engine";
import { type PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type LuoyangCharacter } from "../lib/luoyang-character";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const geometry = loadWorldGeometry();
const now = 1_800_000_000_000;
const targetId: PeerRecipient = `peer:${randomUUID()}`;

async function nearStairs(skillId: number, targetPosition = { x: 256, z: 227 }) {
  const map = await geometry;
  const songshan = createSongshanState();
  const school = getCombatCatalog().schools.find(entry => entry.skills.some(skill => skill.id === skillId));
  assert.ok(school);
  const character: LuoyangCharacter = { ...defaultLuoyangAppearance("male"), name: "Kiếm Thử" };
  const recipient = initialWorld(character, now);
  recipient.state.combat.position = targetPosition;
  recipient.state.combat.player.hp = 100;
  const target = new GameWorld(recipient.state, recipient.equipment, map, undefined,
    { playerId: "recipient", songshan, songshanGeneration: "test" });

  const actor = initialWorld({ ...character, name: "Y Sư" }, now);
  actor.state.combat.position = { x: 256, z: 230 };
  actor.state.combat.schoolId = school.id;
  actor.state.combat.player.armed = true;
  const source = new GameWorld(actor.state, actor.equipment, map, undefined,
    { playerId: "caster", songshan, songshanGeneration: "test", lookupPeer: id => id === targetId
      ? { world: target, character, wake() {} } : undefined });
  return { source, target };
}

test("player IDs are valid for selection and unavailable as attack or effect commands", () => {
  const action = { type: "action", seq: 1, action: { type: "select", target: targetId } };
  assert.deepEqual(parseGameMessage(action), action);
  assert.equal(parseGameMessage({ ...action, action: { type: "select", target: "peer:invalid" } }), null);
  assert.equal(parseGameMessage({ ...action, action: { type: "attack", target: targetId } }), null);
  assert.equal(parseGameMessage({ ...action, action: { type: "receivePeerSupport", target: targetId } }), null);
});

test("healing another player updates their HP and the caster target panel", async () => {
  const { source, target } = await nearStairs(426);
  assert.equal(source.perform({ type: "select", target: targetId }).ok, true);
  assert.equal(source.view(0, false).combat.peers?.[targetId]?.hp, 100);
  assert.equal(source.perform({ type: "cast", skillId: 426 }).ok, true);
  target.advance(now + 50);
  source.advance(now + 50);
  const healed = target.view(0, false).combat;
  assert.equal(healed.player.hp, Math.min(8570, healed.player.maxHp));
  assert.equal(source.view(0, false).combat.peers?.[targetId]?.hp, healed.player.hp);
  assert.ok(healed.events.some(event => event.kind === "heal" && event.skillId === 426));
});

test("Bách Độc Bất Xâm increases only the selected player's poison resistance", async () => {
  const { source, target } = await nearStairs(452);
  const casterResistance = combatStatsFor(source.view(0, false).combat, "player").defense.poison;
  const targetResistance = combatStatsFor(target.view(0, false).combat, "player").defense.poison;
  assert.equal(source.perform({ type: "select", target: targetId }).ok, true);
  assert.equal(source.perform({ type: "cast", skillId: 452 }).ok, true);
  const beforeBuff = source.view(0, false);
  assert.equal(beforeBuff.combat.peers?.[targetId]?.buffs, undefined);
  target.advance(now + 50);
  source.advance(now + 50);
  const caster = source.view(0, false).combat;
  const recipient = target.view(0, false).combat;
  const buffs = caster.peers?.[targetId]?.buffs;
  const buff = buffs?.find(entry => entry.status.id === 16634);
  assert.ok(buff && buff.expiresAt !== null);
  assert.ok(source.needsFullView(beforeBuff));
  assert.equal(combatStatsFor(recipient, "player").defense.poison, targetResistance + 35);
  assert.equal(combatStatsFor(caster, "player").defense.poison, casterResistance);
  assert.ok(caster.events.some(event => event.kind === "cast" && event.skillId === 452 && event.target === targetId));

  const active = source.view(0, false);
  source.advance(now + 100);
  assert.equal(source.view(0, false).combat.peers?.[targetId]?.buffs, buffs);
  target.advance(buff.expiresAt);
  source.advance(buff.expiresAt);
  assert.equal(source.view(0, false).combat.peers?.[targetId]?.buffs, undefined);
  assert.ok(source.needsFullView(active));
});

test("Bách Độc Bất Xâm honors the selected player's range and can be cast on self with no selection", async () => {
  const { source, target } = await nearStairs(452, { x: 256, z: 246 });
  const before = source.view(0, false).combat;
  assert.equal(source.perform({ type: "select", target: targetId }).ok, true);
  assert.deepEqual(source.perform({ type: "cast", skillId: 452 }), {
    ok: false, code: "combat_blocked", message: "Mục tiêu ngoài tầm",
  });
  assert.equal(source.view(0, false).combat.player.mp, before.player.mp);

  assert.equal(source.perform({ type: "select", target: null }).ok, true);
  assert.equal(source.perform({ type: "cast", skillId: 452 }).ok, true);
  target.advance(now + 50);
  assert.ok(source.view(0, false).combat.statuses.player.some(({ status }) => status.id === 16634));
  assert.ok(!target.view(0, false).combat.statuses.player.some(({ status }) => status.id === 16634));
});

test("native buff applies outside the challenge and is interrupted if the recipient walks inside", async () => {
  const active = await nearStairs(514);
  assert.equal(active.source.perform({ type: "select", target: targetId }).ok, true);
  assert.equal(active.source.perform({ type: "cast", skillId: 514 }).ok, true);
  active.source.advance(now + 1_050);
  active.target.advance(now + 1_050);
  assert.ok(active.target.view(0, false).combat.statuses.player.some(({ status }) => status.id === 17154));

  const interrupted = await nearStairs(514);
  assert.equal(interrupted.source.perform({ type: "select", target: targetId }).ok, true);
  assert.equal(interrupted.source.perform({ type: "cast", skillId: 514 }).ok, true);
  assert.equal(interrupted.target.perform({ type: "goTo", point: { x: 256, z: 223 } }).ok, true);
  interrupted.target.advance(now + 500);
  assert.ok(interrupted.target.view(0, false).challenging);
  interrupted.source.advance(now + 1_050);
  interrupted.target.advance(now + 1_050);
  assert.ok(!interrupted.target.view(0, false).combat.statuses.player.some(({ status }) => status.id === 17154));
  assert.ok(interrupted.source.view(0, false).combat.peers?.[targetId]?.challenging);
  assert.equal(interrupted.source.perform({ type: "cast", skillId: 514 }).ok, false);
});
