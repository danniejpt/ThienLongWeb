import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import {
  canTraverseChallenge, CHALLENGE_STAIRS_OUTSIDE, isChallengePosition, stairCrossing,
} from "../app/(game)/(lac-duong)/challenge-area";
import { createNavigation, type MapPoint } from "../app/(game)/(lac-duong)/navigation";
import { listLuoyangGuideDestinations } from "../app/(game)/(lac-duong)/travel-guide";
import { indexWallObstacles } from "../app/(game)/(lac-duong)/wall-collision";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { loadWorldGeometry, type PackedWorld } from "../lib/luoyang-online/geometry";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

test("only the upper stairs cross the challenge boundary", () => {
  const entry = { x: 256, z: 225.5 };
  const inside = { x: 258, z: 225 };
  const outside = { x: 254, z: 226 };
  assert.equal(isChallengePosition(inside), true);
  assert.equal(isChallengePosition(outside), false);
  assert.deepEqual(stairCrossing(outside, inside), entry);
  assert.deepEqual(stairCrossing(inside, outside), entry);
  assert.equal(canTraverseChallenge(outside, inside), true);
  assert.equal(canTraverseChallenge(inside, outside), true);
  assert.equal(canTraverseChallenge(outside, inside, false), false);

  const upperCourt = { x: 256, z: 213 };
  for (const side of [{ x: 222, z: 215 }, { x: 282, z: 215 }, { x: 241, z: 234 }]) {
    assert.equal(canTraverseChallenge(side, upperCourt), false);
    assert.equal(canTraverseChallenge(upperCourt, side), false);
    assert.equal(stairCrossing(side, upperCourt), undefined);
  }
  assert.equal(canTraverseChallenge({ x: 255, z: 91 }, { x: 255, z: 112 }), false);
  assert.equal(canTraverseChallenge({ x: 255, z: 91 }, CHALLENGE_STAIRS_OUTSIDE), false);
  assert.equal(canTraverseChallenge({ x: 220, z: 215 }, { x: 290, z: 215 }), false);
  assert.equal(canTraverseChallenge({ x: 220, z: 245 }, { x: 290, z: 245 }), true);
  assert.equal(canTraverseChallenge({ x: 220, z: 250 }, { x: 245, z: 279 }), true);
});

test("Hoanini replaces Vu Cửu Liên in the guide and can be reached through the public plaza", async () => {
  const world: PackedWorld = JSON.parse(gunzipSync(await readFile("data/luoyang-world.v1.json.gz")).toString());
  const { bounds, colliders, navigation, walls, cells } = world.maps.luoyang;
  const nav = createNavigation(bounds, colliders, { ...navigation, cells: Buffer.from(cells, "base64") }, indexWallObstacles(walls));
  const toWorld = ({ x, z }: MapPoint) => ({ x: x + bounds.minX, z: z + bounds.minZ });
  const toNative = ({ x, z }: MapPoint) => ({ x: x - bounds.minX, z: z - bounds.minZ });
  const canTravel = (from: MapPoint, to: MapPoint) => canTraverseChallenge(toNative(from), toNative(to));
  const route = (from: MapPoint, to: MapPoint, locked: boolean) =>
    nav.route(toWorld(from), toWorld(to), locked ? canTravel : undefined).map(toNative);

  const boss = { x: 255, z: 112 };
  const foot = toWorld(CHALLENGE_STAIRS_OUTSIDE);
  assert.equal(nav.canStand(foot.x, foot.z), true);
  assert.deepEqual(route(CHALLENGE_STAIRS_OUTSIDE, boss, true), [boss]);

  const directory = JSON.parse(await readFile("public/assets/lac-duong-local/npcs.json", "utf8")) as {
    models: Record<string, { url: string; idle?: string }>;
    placements: (MapPoint & { id: number | string; name: string; model: string; titleAnimation?: number })[];
  };
  assert.ok(!directory.placements.some(({ id }) => id === 124));
  assert.ok(!world.npcs.some(({ id }) => id === 124));
  const placement = directory.placements.find(({ id }) => id === "hoanini");
  assert.ok(placement);
  assert.equal(directory.models[placement.model]?.url, "/assets/lac-duong-local/npc-hoanini.glb");
  assert.equal(directory.models[placement.model]?.idle, "idle");
  assert.equal(placement.titleAnimation, 900001);
  const destination = listLuoyangGuideDestinations(bounds, directory.placements).find(({ name }) => name === "Hoanini");
  const plaza = { x: 256, z: 246 };
  assert.deepEqual(destination?.point, plaza);
  assert.equal(isChallengePosition(plaza), false);
  assert.deepEqual(toNative(placement), plaza);
  assert.ok(nav.canStand(placement.x, placement.z));
  for (const entrance of [{ x: 222, z: 241 }, { x: 284, z: 249 }, { x: 256, z: 269 }]) {
    const path = route(entrance, plaza, true);
    assert.deepEqual(path.at(-1), plaza);
    assert.ok(path.every(point => !isChallengePosition(point)));
  }
  const approach = route(plaza, boss, true);
  assert.deepEqual(approach.at(-1), boss);
  assert.equal(approach.filter((point, i) => stairCrossing(approach[i - 1] ?? plaza, point)).length, 1);
});

test("entering from the stairs pins the public position through movement and reconnect", async () => {
  const map = await loadWorldGeometry();
  const now = 1_800_000_000_000;
  const fresh = initialWorld({ ...defaultLuoyangAppearance("male"), name: "Kiếm Khách" }, now);
  fresh.state.combat.position = CHALLENGE_STAIRS_OUTSIDE;
  const shared = { playerId: "one", songshan: createSongshanState(), songshanGeneration: "test" };
  const world = new GameWorld(fresh.state, fresh.equipment, map, undefined, shared);
  assert.equal(world.view(0, false).challenging, false);
  assert.equal(world.perform({ type: "challenge" }).ok, false);
  assert.equal(world.perform({ type: "goTo", point: { x: 256, z: 219 } }).ok, true);
  world.advance(now + 4_000);
  assert.equal(world.view(0, false).challenging, true);
  assert.ok(isChallengePosition(world.view(0, false).position));
  const projection = world.peerPosition();
  assert.deepEqual(projection.position, { x: 256, z: 225.5 });
  assert.equal(projection.challenging, true);

  const saved = world.checkpoint();
  const restored = new GameWorld(structuredClone(saved.state), saved.equipment, map, undefined, shared);
  restored.reconnect(now + 4_050);
  assert.deepEqual(restored.peerPosition(), projection);
  assert.equal(restored.perform({ type: "goTo", point: CHALLENGE_STAIRS_OUTSIDE }).ok, true);
  restored.advance(now + 9_000);
  assert.equal(restored.view(0, false).challenging, false);
  assert.equal(restored.peerPosition().challenging, false);
  assert.ok(restored.peerPosition().position.z > 233);
});
