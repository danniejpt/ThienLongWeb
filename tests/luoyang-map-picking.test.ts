import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { createMapPickingTargets } from "../app/(game)/(lac-duong)/map-picking";

test("map picking preserves hits across cell boundaries and within transformed instance bounds", () => {
  const geometry = new BoxGeometry(2, 2, 2);
  const material = new MeshBasicMaterial();
  const boundary = new Mesh(geometry, material);
  boundary.position.set(-32, 0, 0);
  const instances = new InstancedMesh(geometry, material, 2);
  instances.setMatrixAt(0, new Matrix4().makeTranslation(-32, 0, -42));
  instances.setMatrixAt(1, new Matrix4().makeTranslation(-32, 0, 42));
  instances.position.z = -20;
  const distant = new Mesh(geometry, material);
  distant.position.set(-32, 0, 100);
  const root = new Group().add(boundary, instances, distant);
  root.position.z = 9;
  root.updateMatrixWorld(true);

  const meshes = [boundary, instances, distant];
  const candidates = createMapPickingTargets(meshes);
  const raycaster = new Raycaster(new Vector3(-32, 0, -10), new Vector3(0, 0, 1), 0, 42);
  const describe = (meshList: Mesh[]) => raycaster.intersectObjects(meshList, false)
    .map(hit => ({ object: hit.object, distance: hit.distance, instanceId: hit.instanceId }));
  for (const x of [-32, -32.001, -31.999]) {
    raycaster.ray.origin.x = x;
    const near = candidates(raycaster);
    assert.ok(!near.includes(distant));
    assert.deepEqual(describe(near), describe(meshes));
  }

  raycaster.set(new Vector3(-32, 20, 109), new Vector3(0, -1, 0));
  assert.deepEqual(candidates(raycaster), [distant]);
  assert.deepEqual(describe(candidates(raycaster)), describe(meshes));
});
