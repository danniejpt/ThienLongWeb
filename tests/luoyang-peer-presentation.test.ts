import assert from "node:assert/strict";
import test from "node:test";
import { GAME_MAPS } from "../app/(game)/(lac-duong)/game-maps";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { PEER_EVENT_WINDOW_MS } from "../lib/luoyang-online/presence";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const now = 1_800_000_000_000;
const geometry = loadWorldGeometry();

function actor() {
  const fresh = initialWorld({ ...defaultLuoyangAppearance("male"), name: "Phong Vân" }, now);
  fresh.state.combat.schoolId = 4;
  fresh.state.combat.player.armed = true;
  return fresh;
}

test("a public ground cast expires on entering the private challenge and private casts never enter presence", async () => {
  const fresh = actor();
  fresh.state.combat.position = { x: 256, z: 227 };
  const world = new GameWorld(fresh.state, fresh.equipment, await geometry, () => 0.2,
    { playerId: "caster", songshan: createSongshanState(), songshanGeneration: "test" });
  const ground = { x: 255, z: 227 };
  const result = world.perform({ type: "cast", skillId: 402, ground });
  assert.equal(result.ok, true, result.message ?? result.code ?? "ground cast rejected");
  const cast = world.recentPeerEvents().find(event => event.kind === "cast");
  assert.equal(cast?.phase, "release");
  assert.deepEqual(cast?.ground, ground);

  assert.equal(world.perform({ type: "goTo", point: { x: 256, z: 223 } }).ok, true);
  world.advance(now + 1_050);
  assert.equal(world.peerPresentation().challenging, true);
  assert.deepEqual(world.peerPresentation().position, { x: 256, z: 225.5 });
  assert.deepEqual(world.recentPeerEvents(), []);

  assert.equal(world.perform({ type: "cast", skillId: 412 }).ok, true);
  assert.equal(world.view(0, false).combat.cast?.skillId, 412);
  assert.equal(world.peerPresentation().cast, undefined);
  assert.equal(world.peerPresentation().recoveryUntil, undefined);
  assert.equal(world.peerPresentation().statuses, undefined);
  assert.deepEqual(world.recentPeerEvents(), []);

  assert.equal(world.perform({ type: "goTo", point: { x: 256, z: 226.5 } }).ok, true);
  world.advance(now + 2_100);
  assert.equal(world.peerPresentation().challenging, false);
  assert.deepEqual(world.recentPeerEvents(), []);
});

test("a portal clears the previous map's recent casts and jump", async () => {
  const fresh = actor();
  fresh.state.combat.position = { ...GAME_MAPS.luoyang.gate };
  const world = new GameWorld(fresh.state, fresh.equipment, await geometry, () => 0.2,
    { playerId: "caster", songshan: createSongshanState(), songshanGeneration: "test" });
  const result = world.perform({ type: "cast", skillId: 402, ground: { x: 257, z: 464 } });
  assert.equal(result.ok, true, result.message ?? result.code ?? "ground cast rejected");
  assert.equal(world.perform({ type: "jump" }).ok, true);
  assert.ok(world.peerPresentation().jump);
  assert.ok(world.recentPeerEvents().some(event => event.skillId === 402));

  assert.equal(world.perform({ type: "portal", destination: "songshan" }).ok, true);
  assert.equal(world.peerPresentation().map, "songshan");
  assert.equal(world.peerPresentation().jump, undefined);
  assert.equal(world.peerPresentation().recoveryUntil, undefined);
  assert.deepEqual(world.recentPeerEvents(), []);
});

test("a teleport publishes its origin and one movement discontinuity at the validated landing point", async () => {
  const fresh = actor();
  fresh.state.combat.schoolId = 3;
  const origin = fresh.state.combat.position;
  const ground = { x: origin.x + 1, z: origin.z - 1 };
  const world = new GameWorld(fresh.state, fresh.equipment, await geometry, () => 0.2,
    { playerId: "caster", songshan: createSongshanState(), songshanGeneration: "test" });
  assert.equal(world.peerPresentation().relocatedId, undefined);
  assert.equal(world.perform({ type: "jump" }).ok, true);

  const result = world.perform({ type: "cast", skillId: 379, ground });
  assert.equal(result.ok, true, result.message ?? result.code ?? "teleport rejected");
  const presentation = world.peerPresentation();
  assert.deepEqual(presentation.position, ground);
  assert.ok(presentation.relocatedId);
  assert.equal(presentation.jump, undefined);
  const cast = world.recentPeerEvents().find(event => event.phase === "release");
  assert.deepEqual(cast?.origin, origin);
  assert.deepEqual(cast?.ground, ground);

  world.advance(now + 100);
  assert.equal(world.peerPresentation().relocatedId, presentation.relocatedId);
});

test("a delayed hit publishes the authoritative monster target once and drops aged visual events", async () => {
  const map = await geometry;
  const ape = map.songshan.placements.find(spawn => spawn.typeId === 928);
  assert.ok(ape);
  const songshan = createSongshanState(undefined, () => 0.2);
  songshan.initialize([{ ...ape, maxHp: 10_000_000, attack: 0, magicAttack: 0 }], {});
  const fresh = actor();
  fresh.state.map = "songshan";
  fresh.state.combat.schoolId = 3;
  fresh.state.combat.position = { x: ape.x + 2, z: ape.z };
  fresh.state.combat.randomSeed = 1;
  const world = new GameWorld(fresh.state, fresh.equipment, map, () => 0.2,
    { playerId: "caster", songshan, songshanGeneration: "test" });
  const target = `mob:${ape.id}:0` as const;

  const ground = { x: ape.x, z: ape.z };
  const result = world.perform({ type: "cast", skillId: 395, ground });
  assert.equal(result.ok, true, result.message ?? result.code ?? "ground cast rejected");
  const release = world.recentPeerEvents().find(event => event.phase === "release");
  assert.deepEqual(release?.ground, ground);
  assert.ok(release?.castId);
  assert.equal(world.recentPeerEvents().some(event => event.kind === "impact"), false);

  world.advance(now + 1_050);
  const impacts = world.recentPeerEvents().filter(event => event.kind === "impact");
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].target, target);
  assert.deepEqual(impacts[0].targetPosition, ground);
  assert.ok(impacts[0].id > release.id);
  assert.ok(impacts[0].at > release.at);
  assert.deepEqual(world.recentPeerEvents(impacts[0].at + PEER_EVENT_WINDOW_MS + 1), []);
});
