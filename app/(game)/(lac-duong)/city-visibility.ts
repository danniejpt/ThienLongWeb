import { Box3, Group, InstancedMesh, Mesh, SkinnedMesh, Vector3, type Frustum } from "three";

const CELL_SIZE = 32;

export function prepareCityVisibility(city: Group) {
  const cells = new Map<string, { group: Group; bounds: Box3 }>();
  const bounds = new Box3();
  const center = new Vector3();
  const size = new Vector3();

  for (const node of [...city.children]) {
    bounds.setFromObject(node);
    if (bounds.isEmpty()) continue;
    bounds.getSize(size);
    if (size.x > 3 * CELL_SIZE || size.z > 3 * CELL_SIZE) continue;
    bounds.getCenter(center);
    const key = `${Math.floor(center.x / CELL_SIZE)},${Math.floor(center.z / CELL_SIZE)}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = { group: new Group(), bounds: new Box3() };
      cells.set(key, cell);
      city.add(cell.group);
    }
    // Keep the parts of each original model together under an identity parent.
    cell.group.add(node);
    cell.bounds.union(bounds);
  }

  city.updateMatrixWorld(true);
  city.traverse(node => {
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
    if (!(node instanceof Mesh) || !node.frustumCulled || node instanceof SkinnedMesh
      || node.geometry.morphAttributes.position?.length) return;

    const source = node instanceof InstancedMesh ? node : node.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    const worldBounds = source.boundingBox?.clone().applyMatrix4(node.matrixWorld);
    if (worldBounds && !worldBounds.isEmpty()) {
      // Static world bounds are tighter than spheres for terrain, walls and spread-out instance batches.
      node.intersectsFrustum = frustum => frustum.intersectsBox(worldBounds);
    }
  });

  return (frustum: Frustum) => {
    for (const { group, bounds } of cells.values()) group.visible = frustum.intersectsBox(bounds);
  };
}
