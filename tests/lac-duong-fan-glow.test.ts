import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Quaternion, Vector3 } from "three";

test("Vạn Hác Tùng Phong Phiến emits its two glow arcs along the face of the fan", () => {
  const weapon = readFileSync(new URL("../public/assets/lac-duong-local/equipment-weapons/10304004.glb", import.meta.url));
  const document = JSON.parse(weapon.toString("utf8", 20, 20 + weapon.readUInt32LE(12))) as {
    nodes: { rotation?: number[]; extras?: { weaponEffect?: {
      emitters: { particles: number[][] }[];
    } } }[];
  };
  const anchor = document.nodes.find(node => node.extras?.weaponEffect);
  assert.ok(anchor?.rotation && anchor.extras?.weaponEffect);
  const rotation = new Quaternion().fromArray(anchor.rotation);
  const [outer, inner] = anchor.extras.weaponEffect.emitters;
  for (const [emitter, radius, count] of [[outer, 50, 50], [inner, 30, 30]] as const) {
    assert.equal(emitter.particles.length, count);
    for (const particle of emitter.particles) {
      const offset = new Vector3().fromArray(particle).applyQuaternion(rotation);
      assert.ok(Math.abs(offset.x) < 0.001, "the origin stays in the fan's YZ plane");
      assert.ok(offset.z > 0, "the semicircle opens toward the tip of the fan");
      assert.ok(Math.abs(offset.length() - radius) < 0.001);
    }
  }
});
