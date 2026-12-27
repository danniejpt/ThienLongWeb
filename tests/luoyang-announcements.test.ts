import assert from "node:assert/strict";
import test from "node:test";
import { AUTO_RONG_VIET_VOUCHER_ID } from "../lib/lac-duong-combat/auto-rong-viet-voucher";
import { restoreEquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { BACH_LAM_HY_ARENA, BACH_LAM_HY_ID } from "../lib/lac-duong-combat/bach-lam-hy";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { THIEN_DAO, THIEN_TU, THIEN_TU_ROSTER, THIEN_Y, createThienTuGuardBattle } from "../lib/lac-duong-combat/thien-tu";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { createGameHunts, GameWorld } from "../lib/luoyang-online/world";

const now = 1_800_000_000_000;
const geometry = loadWorldGeometry();
const appearance = defaultLuoyangAppearance("male");
const random = () => 0.1;

function attacker(name: string) {
  const fresh = initialWorld({ ...appearance, name }, now);
  const combat = fresh.state.combat;
  combat.schoolId = 5;
  combat.randomSeed = 11123111;
  combat.player.armed = true;
  combat.player.stats.accuracy = 100_000_000;
  return fresh;
}

function preparedThienTuChallenge(maps: Awaited<typeof geometry>) {
  const hunts = createGameHunts(maps, random, "songshan");
  const player = { ...hunts, playerId: "challenger", songshanGeneration: "test" };
  const { state, equipment } = attacker("Kiếm Khách");
  const guards = createThienTuGuardBattle(getCombatCatalog(), maps.maps.luoyang).checkpoint();
  state.guards = { ...guards, phase: "cleared" };
  state.challengeEntry = { position: { x: 256, z: 269 }, heading: 0 };
  const { x, z } = THIEN_TU_ROSTER[0].home;
  state.combat.position = { x: x - 2, z };
  const initial = new GameWorld(state, equipment, maps, random, player);
  assert.ok(initial.perform({ type: "challenge" }).ok);

  const prepared = initial.checkpoint().state;
  const boss = prepared.combat.mobs?.[THIEN_TU];
  assert.ok(boss);
  boss.hp = 1;
  delete prepared.combat.statuses[THIEN_TU];
  return { state: prepared, equipment, player };
}

test("Thiên Tử's lethal hit ends the fight, drops his retainers, and unlocks one confirmation", async () => {
  const maps = await geometry;
  const { state, equipment, player } = preparedThienTuChallenge(maps);
  const world = new GameWorld(state, equipment, maps, random, player);
  assert.ok(world.perform({ type: "attack", target: THIEN_TU }).ok);
  world.advance(now + 650);

  const view = world.view(0, false);
  assert.equal(view.combat.mobs, undefined);
  assert.equal(view.boss.phase, "won");
  assert.equal(view.boss.victory, "pending");
  assert.ok(THIEN_TU_ROSTER.every(({ id }) => view.boss.corpses?.[id]));
  const saved = world.checkpoint();
  const damage = saved.changes.filter(change => change.type === "boss_damage");
  assert.deepEqual(damage.map(change => change.killedBy), ["Kiếm Khách"]);
  assert.equal(damage[0].event.amount, damage[0].event.hpBefore);
  assert.equal(saved.changes.find(change => change.type === "encounter_ended")?.result, "won");

  const resumed = new GameWorld(saved.state, saved.equipment, maps, random, player);
  resumed.advance(now + 750);
  assert.ok(!resumed.checkpoint().changes.some(change => change.type === "boss_damage" && change.killedBy));
  assert.equal(resumed.view(0, false).boss.victory, "pending");
  assert.equal(resumed.perform({ type: "challenge" }).code, "thien_tu_already_defeated");
  assert.ok(resumed.perform({ type: "confirmThienTuVictory" }).ok);
  const confirmed = resumed.view(0, false);
  assert.equal(confirmed.boss.victory, "acknowledged");
  for (const { id } of THIEN_TU_ROSTER) assert.equal(confirmed.boss.corpses?.[id], undefined);
  assert.equal(confirmed.combat.mobs, undefined);
  const reloaded = new GameWorld(resumed.checkpoint().state, saved.equipment, maps, random, player).view(0, false);
  assert.equal(reloaded.boss.victory, "acknowledged");
  for (const { id } of THIEN_TU_ROSTER) assert.equal(reloaded.boss.corpses?.[id], undefined);
  const leftPalace = resumed.checkpoint();
  leftPalace.state.combat.position = { x: 256, z: 265 };
  const returned = new GameWorld(leftPalace.state, leftPalace.equipment, maps, random, player);
  assert.equal(returned.view(0, false).boss.victory, "acknowledged");
  assert.equal(returned.perform({ type: "challenge" }).code, "thien_tu_already_defeated");
});

test("a lethal reflection is announced when the boss battle clears the last fighter", async () => {
  const maps = await geometry;
  const { state, equipment, player } = preparedThienTuChallenge(maps);
  for (const { id } of THIEN_TU_ROSTER.slice(1)) {
    const retainer = state.combat.mobs?.[id];
    assert.ok(retainer);
    retainer.hp = 0;
  }
  state.combat.statuses.player.push({
    instanceId: state.combat.nextId++, appliedAt: now, expiresAt: null, nextTickAt: null,
    status: { id: 1, label: "Phản sát thương", kind: "buff", durationMs: null,
      reflectDamage: { percent: 100, chancePercent: 100, maxAmount: 100_000 } },
  });
  const world = new GameWorld(state, equipment, maps, random, player);
  world.advance(now + 4_000);

  const view = world.view(0, false);
  assert.equal(view.boss.phase, "won");
  assert.equal(view.combat.mobs, undefined);
  const damage = world.checkpoint().changes.filter(change => change.type === "boss_damage");
  assert.deepEqual(damage.map(change => change.killedBy), ["Kiếm Khách"]);
  assert.equal(damage[0].event.playerReflection, true);
});

test("Thiên Tử defeating the challenger has a distinct announcement", async () => {
  const maps = await geometry;
  const { state, equipment, player } = preparedThienTuChallenge(maps);
  state.combat.player.hp = 1;
  const world = new GameWorld(state, equipment, maps, random, player);
  world.advance(now + 5_000);

  const view = world.view(0, false);
  assert.equal(view.boss.phase, "lost");
  assert.equal(view.combat.player.hp, 0);
  assert.ok(view.combat.defeatedAt);
  const finalHit = view.combat.events.findLast(event => event.kind === "damage" && event.target === "player");
  assert.equal(finalHit?.source, THIEN_TU);
  assert.equal(finalHit.hpBefore, 1);
  assert.equal(finalHit.amount, 1);
  const saved = world.checkpoint();
  const ended = saved.changes.filter(change => change.type === "encounter_ended");
  assert.equal(ended.length, 1);
  assert.equal(ended[0].result, "lost");
  assert.equal(ended[0].defeatedPlayer, "Kiếm Khách");

  const resumed = new GameWorld(saved.state, saved.equipment, maps, random, player);
  resumed.advance(now + 5_500);
  assert.ok(!resumed.checkpoint().changes.some(change => change.type === "encounter_ended" && change.defeatedPlayer));
});

test("a finishing hit by Thiên Đạo does not announce a Thiên Tử kill", async () => {
  const maps = await geometry;
  const { state, equipment, player } = preparedThienTuChallenge(maps);
  const boss = state.combat.mobs?.[THIEN_TU];
  const healer = state.combat.mobs?.[THIEN_Y];
  const retainer = state.combat.mobs?.[THIEN_DAO];
  assert.ok(boss && healer && retainer);
  const leader = state.boss?.actors.find(([id]) => id === THIEN_TU)?.[1];
  assert.ok(leader);
  leader.engageAt = leader.thinkAt = now + 10_000;
  healer.hp = 0;
  state.combat.player.hp = 1;
  state.combat.position = { x: retainer.position.x - 2, z: retainer.position.z };
  const world = new GameWorld(state, equipment, maps, random, player);
  world.advance(now + 5_000);

  const view = world.view(0, false);
  assert.equal(view.boss.phase, "lost");
  assert.equal(view.combat.player.hp, 0);
  assert.equal(view.combat.events.findLast(event => event.kind === "damage" && event.target === "player")?.source, THIEN_DAO);
  const ended = world.checkpoint().changes.find(change => change.type === "encounter_ended");
  assert.equal(ended?.result, "lost");
  assert.equal(ended.defeatedPlayer, undefined);
});

test("a lethal hit canceled by immediate revival does not announce a defeat", async () => {
  const maps = await geometry;
  const { state, equipment, player } = preparedThienTuChallenge(maps);
  state.combat.player.hp = 1;
  state.combat.statuses.player.push({
    instanceId: state.combat.nextId++, appliedAt: now, expiresAt: null, nextTickAt: null,
    status: { id: 1, label: "Hồi sinh", kind: "buff", durationMs: null, revival: { hpPercent: 100, mpPercent: 100 } },
  });
  const world = new GameWorld(state, equipment, maps, random, player);
  let view = world.view(0, false);
  let revival;
  for (let elapsed = 50; elapsed <= 5_000; elapsed += 50) {
    world.advance(now + elapsed);
    view = world.view(0, false);
    revival = view.combat.events.find(event => event.kind === "heal" && event.target === "player" && event.label === "Hồi sinh");
    if (revival) break;
  }

  assert.ok(revival);
  assert.equal(view.combat.events.findLast(event => event.kind === "damage" && event.target === "player")?.source, THIEN_TU);
  assert.equal(view.boss.phase, "fighting");
  assert.ok(view.combat.player.hp > 0);
  assert.equal(view.combat.defeatedAt, undefined);
  assert.ok(!world.checkpoint().changes.some(change => change.type === "encounter_ended"));
});

test("Bạch Lâm Hy's final hitter can claim a separate voucher and keep it after submitting Zalo", async () => {
  const maps = await geometry;
  const hunts = createGameHunts(maps, random, "luoyang");
  const { arena } = hunts;
  const id = `${BACH_LAM_HY_ID}:0`;
  const target = `mob:${id}` as const;
  const boss = arena?.target(id);
  assert.ok(arena && boss);
  const position = { x: BACH_LAM_HY_ARENA.x + 2, z: BACH_LAM_HY_ARENA.z };
  assert.equal(arena.hit(id, boss.hp - 1, now, position, "owner"), false);

  const { state, equipment } = attacker("Vân Khách");
  state.combat.position = position;
  const killers: string[] = [];
  const world = new GameWorld(state, equipment, maps, () => 0.0599, {
    ...hunts, playerId: "helper", songshanGeneration: "test",
    onBachLamHyKill: killer => killers.push(killer),
  });
  assert.ok(world.perform({ type: "attack", target }).ok);
  world.advance(now + 650);

  assert.equal(arena.target(id)?.phase, "dead");
  assert.equal([...arena.bagsFor("helper")].length, 3);
  assert.ok([...arena.bagsFor("owner")].length > 0);
  world.advance(now + 1_000);
  assert.deepEqual(killers, ["Vân Khách"]);
  const drops = world.checkpoint().changes.filter(change => change.type === "auto_voucher_drop");
  assert.equal(drops.length, 1);
  assert.equal(drops[0].name, "Vân Khách");
  world.showVoucherDrop({ serial: 1, dropKey: drops[0].dropKey, ground: drops[0].ground });
  const drop = world.view(0, false).bags.find(bag => bag.item.itemId === AUTO_RONG_VIET_VOUCHER_ID);
  assert.ok(drop);
  assert.equal(drop.id, drops[0].dropKey);
  assert.equal(arena.reservePickup(drop.id, position, () => true, now + 1_000, "owner"), false);
  assert.ok(world.perform({ type: "pickUp", lootId: drop.id }).ok);
  assert.equal(world.perform({ type: "pickUp", lootId: drop.id }).ok, false);
  const { pickups, changes } = world.checkpoint();
  assert.deepEqual(changes, [{ type: "auto_voucher_picked_up", serial: 1, dropKey: drop.id, at: now + 1_000 }]);
  world.finishPickups(pickups, true);

  const voucher = world.equipment.bag.items.find(item => item?.kind === "voucher");
  assert.ok(voucher);
  const submit = (zaloPhone: string) => world.perform({ type: "equipment", intent: { type: "submitAutoVoucher", itemId: voucher.id, zaloPhone } });
  assert.equal(submit("123").ok, false);
  assert.equal(submit("+84 900 000 000").ok, true);
  assert.equal(submit("0900000001").ok, false);
  const saved = world.checkpoint();
  assert.deepEqual(saved.changes, [{ type: "auto_voucher_contact", serial: 1, zaloPhone: "0900000000" }]);
  const restored = restoreEquipmentState(JSON.stringify(saved.equipment));
  assert.deepEqual(restored.bag.items.find(item => item?.kind === "voucher"), { ...voucher, zaloLast4: "0000" });
  assert.equal(world.perform({ type: "equipment", intent: { type: "destroy", itemId: voucher.id } }).ok, false);
});

test("clients cannot send a boss kill announcement", () => {
  const announcement = { type: "boss-kill-announcement", text: "Kiếm Khách đã hạ Thiên Tử." };
  assert.equal(parseGameMessage(announcement), null);
  assert.equal(parseGameMessage({ type: "action", seq: 1, action: announcement }), null);
});
