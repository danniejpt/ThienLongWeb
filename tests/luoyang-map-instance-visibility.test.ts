import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { prepareMapInstanceVisibility } from "../app/(game)/(lac-duong)/map-instance-visibility";

function viewAt(x: number, halfWidth: number) {
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, 10, -10, 1, 200);
  camera.position.set(x, 0, 100);
  camera.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
}

test("scattered map instances share one visible batch without changing the source instance IDs", () => {
  const city = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), material, 32);
  source.position.x = 14;
  city.add(source);
  const transform = new THREE.Matrix4();
  for (const [cluster, x] of [-90, -30, 30, 90].entries()) {
    for (let i = 0; i < 8; i++) source.setMatrixAt(cluster * 8 + i, transform.makeTranslation(x, 0, i * 0.5));
  }
  city.updateMatrixWorld(true);

  const update = prepareMapInstanceVisibility(city);
  const frustum = viewAt(14, 36);
  update(frustum, true);
  assert.equal(source.children.length, 1);
  const batch = source.children[0] as THREE.InstancedMesh;
  assert.equal(batch.visible, true);
  assert.equal(batch.count, 16);
  assert.equal(source.intersectsFrustum(frustum), false);
  assert.equal(source.count, 32);
  assert.deepEqual(batch.matrixWorld.elements, source.matrixWorld.elements);
  const ray = new THREE.Raycaster(new THREE.Vector3(-16, 0, 10), new THREE.Vector3(0, 0, -1));
  assert.equal(ray.intersectObject(source, false)[0].instanceId, 15);

  const version = batch.instanceMatrix.version;
  update(frustum, true);
  assert.equal(batch.instanceMatrix.version, version);
  source.setMatrixAt(8, transform.makeTranslation(-30, 0, 0).scale(new THREE.Vector3(0, 0, 0)));
  source.instanceMatrix.needsUpdate = true;
  update(frustum, false);
  assert.equal(batch.instanceMatrix.version, version + 1);
  batch.getMatrixAt(0, transform);
  assert.equal(transform.elements[0], 0);

  const wide = viewAt(14, 120);
  update(wide, true);
  assert.equal(batch.visible, false);
  assert.equal(source.intersectsFrustum(wide), true);
  const outside = viewAt(180, 20);
  update(outside, true);
  assert.equal(batch.visible, false);
  assert.equal(source.intersectsFrustum(outside), false);
  const left = viewAt(-76, 10);
  update(left, true);
  assert.equal(batch.visible, true);
  assert.equal(batch.count, 8);
  batch.getMatrixAt(0, transform);
  assert.equal(transform.elements[12], -90);
});
