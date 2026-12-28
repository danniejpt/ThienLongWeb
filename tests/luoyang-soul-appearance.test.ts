import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import { createSoulAppearance } from "../app/(game)/(lac-duong)/soul-appearance";
import { releaseElapsed } from "../app/(game)/(lac-duong)/actor";
import { SOUL_STRIKE_MS, soulAuraStyle, soulStrike } from "../app/(game)/(lac-duong)/soul-aura";
import type { ModelStore } from "../app/(game)/(lac-duong)/shared-models";

test("the soul stays behind the right shoulder when the body turns, and goes with the gear", async () => {
  const root = new THREE.Group(), body = new THREE.Group(), left = new THREE.Object3D(), right = new THREE.Object3D();
  left.name = "m_Bip01_L_UpperArm";
  right.name = "m_Bip01_R_UpperArm";
  left.position.set(0.2, 1.43, 0);
  right.position.set(-0.2, 1.43, 0);
  root.add(body.add(left, right));
  root.position.set(50, 3, -20);
  root.updateMatrixWorld(true);
  const loaded: string[] = [], models = { load: async (url: string) => { loaded.push(url); return { scene: new THREE.Group() }; } } as unknown as ModelStore;
  const soul = createSoulAppearance(root, { models });
  await soul.set(731);
  const shown = () => root.children.find(child => child !== body)!;
  assert.match(loaded[0], /souls\/731\.glb$/);
  assert.ok(shown().position.x < -0.4 && shown().position.z < -0.2, "right and behind of a body that faces +z");
  body.rotation.y = Math.PI;
  root.updateMatrixWorld(true);
  for (let step = 0; step < 60; step++) soul.update(1 / 30);
  assert.ok(shown().position.x > 0.4 && shown().position.z > 0.2, "a turned body takes it along");
  assert.equal(soul.set(731), undefined, "the same soul is not loaded twice");
  soul.set(undefined);
  assert.equal(shown(), undefined);
  soul.dispose();
});

test("soul models are complete and light", () => {
  for (const visual of [699, 703, 704, 705, ...Array.from({ length: 18 }, (_, index) => 729 + index)]) {
    const file = readFileSync(`public/assets/lac-duong-local/souls/${visual}.glb`), json = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
    assert.ok(file.length < 300_000, String(visual));
    assert.equal(json.asset.extras.visual, visual);
    assert.ok(json.meshes[0].primitives.every((part: { material?: number; attributes: object }) => part.material !== undefined && "TEXCOORD_0" in part.attributes));
  }
});

test("every soul model has a light of its own kind, and a strike leaves and comes back", async () => {
  const styles = Object.fromEntries([699, 703, 704, 705, ...Array.from({ length: 18 }, (_, index) => 729 + index)].map(visual => [visual, soulAuraStyle(visual)]));
  assert.deepEqual(styles[699], { channel: "external", tier: 0 });
  assert.deepEqual(styles[705], { channel: "internal", tier: 1 });
  assert.deepEqual(styles[731], { channel: "poison", tier: 2 });
  assert.deepEqual(styles[732], { channel: "ice", tier: 0 });
  assert.ok(Object.values(styles).every(Boolean));
  assert.equal(soulAuraStyle(700), undefined);

  assert.equal(soulStrike(undefined), undefined);
  assert.equal(soulStrike(SOUL_STRIKE_MS), undefined);
  const root = new THREE.Group(), models = { load: async () => ({ scene: new THREE.Group() }) } as unknown as ModelStore, soul = createSoulAppearance(root, { models });
  await soul.set(731);
  const [model, light] = root.children, still = model.position.z;
  soul.update(0);
  assert.ok(light.visible);
  soul.update(0, true, undefined, { strikeMs: SOUL_STRIKE_MS * 0.35 });
  assert.ok(model.position.z > still + 1, "out in front of a body that faces +z");
  assert.ok(light.position.equals(model.position));
  soul.update(0, true, undefined, { strikeMs: SOUL_STRIKE_MS, stealthed: true });
  assert.ok(Math.abs(model.position.z - still) < 0.01);
  assert.equal(light.visible, false, "stealth shows no light");
  soul.update(0, false, undefined, { strikeMs: SOUL_STRIKE_MS * 0.35 });
  assert.ok(Math.abs(model.position.z - still) < 0.01 && !light.visible, "low graphics keep it plain");
  soul.dispose();
  assert.equal(root.children.length, 0);
});

test("only a released skill makes the soul strike", () => {
  assert.equal(releaseElapsed({ actionGroup: "a", elapsedMs: 40 }), 40);
  assert.equal(releaseElapsed({ actionGroup: "a", elapsedMs: 40, repeat: true }), undefined);
  assert.equal(releaseElapsed({ clip: "jump", elapsedMs: 40 }), undefined);
});
