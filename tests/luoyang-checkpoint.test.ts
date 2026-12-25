import assert from "node:assert/strict";
import test from "node:test";
import { GAME_MAPS } from "../app/(game)/(lac-duong)/game-maps";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import type { MobRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const now = 1_800_000_000_000;
const character = { ...defaultLuoyangAppearance("male"), name: "Kiếm sĩ" };
const geometry = loadWorldGeometry();

test("walking position can wait for a slower checkpoint while combat and disconnection still require a normal save", async () => {
  const { state, equipment } = initialWorld(character, now);
  const world = new GameWorld(state, equipment, await geometry);
  assert.equal(world.commitRequired(), false);
  assert.equal(world.perform({ type: "move", direction: { x: 0, z: 1 } }).ok, true);
  world.advance(now + 150);
  assert.notDeepEqual(world.view(0, false).position, state.combat.position);
  assert.equal(world.commitRequired(), true);
  assert.equal(world.hasNonMovementCheckpoint(), false);

  assert.equal(world.perform({ type: "select", target: "dummy" }).ok, true);
  assert.equal(world.hasNonMovementCheckpoint(), true);
  const saved = world.checkpoint();
  assert.deepEqual(saved.state.combat.position, world.view(0, false).position);
  assert.equal(saved.state.combat.selectedTarget, "dummy");
  assert.equal(world.commitRequired(), false);

  world.advance(now + 300);
  assert.equal(world.commitRequired(), true);
  assert.equal(world.hasNonMovementCheckpoint(), false);
  world.disconnect(now + 300);
  assert.equal(world.hasNonMovementCheckpoint(), true);
  const disconnected = world.checkpoint();
  assert.equal(disconnected.state.absentAt, now + 300);
  assert.notDeepEqual(disconnected.state.combat.position, saved.state.combat.position);
  assert.equal(world.commitRequired(), false);
});

test("a portal reached by movement requires a normal checkpoint for the new map", async () => {
  const { state, equipment } = initialWorld(character, now);
  state.combat.position = GAME_MAPS.luoyang.gate;
  const world = new GameWorld(state, equipment, await geometry);
  world.advance(now + 50);
  assert.equal(world.mapId(), "songshan");
  assert.equal(world.hasNonMovementCheckpoint(), true);
  assert.equal(world.movementCheckpoint(), undefined);
  const saved = world.checkpoint().state;
  assert.equal(saved.map, "songshan");
  assert.deepEqual(saved.combat.position, GAME_MAPS.songshan.arrival);
});

test("a walking-only capture carries the confirmed pose and leaves durable progress to the full checkpoint", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const world = new GameWorld(state, equipment, map, undefined, {
    playerId: "walker", songshan: createSongshanState(), songshanGeneration: "walking-test",
  });
  const saved = world.checkpoint();
  assert.equal(world.perform({ type: "move", direction: { x: 0, z: 1 } }).ok, true);
  world.advance(now + 150);
  const captured = world.movementCheckpoint();
  assert.ok(captured);
  const full = world.checkpoint();
  assert.deepEqual({ ...saved.state, ...captured.state, combat: { ...saved.state.combat, ...captured.combat } }, full.state);
  assert.equal(world.commitRequired(), false);
  assert.equal(world.perform({ type: "select", target: "dummy" }).ok, true);
  world.advance(now + 300);
  assert.equal(world.movementCheckpoint(), undefined);
  assert.equal(world.checkpoint().state.combat.selectedTarget, "dummy");
});

test("online checkpoints rebuild idle mob rows and retain combat references from saved worlds", async () => {
  const map = await geometry;
  const spawn = map.songshan.placements[0];
  const targets = ["selected", "pending", "affected", "source", "effect-target", "idle"];
  const songshan = createSongshanState(undefined, () => 0);
  songshan.initialize(targets.map((id, index) => ({ ...spawn, id, x: 100 + index * 2, z: 100 })), {});
  const target = (id: string): MobRecipient => `mob:${id}:0`;
  const multiplayer = { playerId: "swordsman", songshan, songshanGeneration: "test" };
  const { state, equipment } = initialWorld(character, now);
  state.map = "songshan";
  state.combat.position = { x: 100, z: 100 };
  const world = new GameWorld(state, equipment, map, undefined, multiplayer);
  const live = world.view(0, false).combat;
  assert.equal(Object.keys(live.mobs ?? {}).length, targets.length);
  assert.deepEqual(world.checkpoint().state.combat.mobs, {});

  // Older saves have a full combat target dictionary and no compaction metadata.
  const old = structuredClone({ ...state, combat: live });
  old.combat.selectedTarget = target("selected");
  old.combat.selected = true;
  old.combat.pendingHits = [{ recipient: target("pending"), skillId: 462, dueAt: now + 500 }];
  old.combat.statuses[target("affected")] = [{ instanceId: 40, source: target("source"), target: target("effect-target"),
    appliedAt: now, expiresAt: now + 1_000, nextTickAt: now + 250,
    status: { id: 2171, label: "Trạng thái thử", kind: "debuff", durationMs: 1_000 } }];
  const restored = new GameWorld(old, equipment, map, undefined, multiplayer);
  assert.equal(Object.keys(restored.view(0, false).combat.mobs ?? {}).length, targets.length);
  const saved = restored.checkpoint().state;
  assert.deepEqual(Object.keys(saved.combat.mobs ?? {}).sort(), targets.slice(0, -1).map(target).sort());
  assert.equal(Object.keys(restored.view(0, false).combat.mobs ?? {}).length, targets.length);

  const resumedWorld = new GameWorld(structuredClone(saved), equipment, map, undefined, multiplayer);
  const resumed = resumedWorld.view(0, false).combat;
  assert.deepEqual(Object.keys(resumed.mobs ?? {}).sort(), targets.map(target).sort());
  assert.equal(resumed.selectedTarget, target("selected"));
  const persisted = resumedWorld.checkpoint().state.combat;
  assert.deepEqual(persisted.pendingHits, old.combat.pendingHits);
  assert.deepEqual(persisted.statuses[target("affected")], old.combat.statuses[target("affected")]);

  const casting = structuredClone(old);
  casting.combat.cast = { id: 44, target: target("idle"), skillId: 462, phase: "charge",
    startedAt: now, endsAt: now + 1_000, nextTickAt: null, totalMs: 1_000 };
  const active = new GameWorld(casting, equipment, map, undefined, multiplayer).checkpoint().state.combat;
  assert.equal(active.cast?.target, target("idle"));
  assert.equal(Object.keys(active.mobs ?? {}).length, targets.length);
});
