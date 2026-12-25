import assert from "node:assert/strict";
import { test } from "node:test";
import { createNavigation } from "../app/(game)/(lac-duong)/navigation";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";

test("a direct route starts immediately and respects the travel rule", () => {
  const bounds = { minX: 0, minZ: 0, maxX: 12, maxZ: 12 };
  const nav = createNavigation(bounds, []);
  const from = { x: 1, z: 1 };
  const goal = { x: 4, z: 3 };
  assert.deepEqual(nav.scheduleRoute(from, goal), [goal]);
  assert.deepEqual(nav.scheduleRoute(from, goal, () => false), []);
});

test("cancelling a long route lets a competing route complete on the same map", async () => {
  const { maps: { luoyang } } = await loadWorldGeometry();
  const from = { x: 180.9596, z: 294.2921 };
  const controller = new AbortController();
  const blocked = luoyang.schedulePlayerRoute(from, { x: 161.6411, z: 299.4685 }, controller.signal);
  assert(blocked instanceof Promise);
  const goal = { x: 160.9596, z: 328.9331 };
  const detour = luoyang.schedulePlayerRoute(from, goal);
  setImmediate(() => controller.abort());
  assert.deepEqual(await blocked, []);
  const path = await detour;
  assert(path.length > 1);
  assert.deepEqual(path, luoyang.playerRoute(from, goal));
  const landing = path.at(-1)!;
  assert(luoyang.canStand(landing));
  assert(Math.hypot(landing.x - goal.x, landing.z - goal.z) < 4);
  assert.deepEqual(luoyang.schedulePlayerRoute(from, goal, controller.signal), []);
});
