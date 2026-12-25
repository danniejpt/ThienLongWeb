import { Box3, InstancedMesh, Vector3, type Mesh, type Raycaster } from "three";

const CELL_SIZE = 32;
const BOUNDS_PADDING = 0.0001;

type Entry = { mesh: Mesh; bounds: Box3 };

function cell(position: number) {
  return Math.floor(position / CELL_SIZE);
}

function key(x: number, z: number) {
  return `${x},${z}`;
}

export function createMapPickingTargets(meshes: Mesh[]) {
  const cells = new Map<string, Entry[]>();
  for (const mesh of meshes) {
    const shape = mesh instanceof InstancedMesh ? mesh : mesh.geometry;
    if (!shape.boundingBox) shape.computeBoundingBox();
    if (!shape.boundingBox || shape.boundingBox.isEmpty()) continue;
    const bounds = new Box3().copy(shape.boundingBox).applyMatrix4(mesh.matrixWorld).expandByScalar(BOUNDS_PADDING);
    const entry = { mesh, bounds };
    for (let z = cell(bounds.min.z); z <= cell(bounds.max.z); z++) {
      for (let x = cell(bounds.min.x); x <= cell(bounds.max.x); x++) {
        const id = key(x, z);
        const bucket = cells.get(id);
        if (bucket) bucket.push(entry);
        else cells.set(id, [entry]);
      }
    }
  }

  const candidates: Mesh[] = [];
  const visited = new Set<Entry>();
  const end = new Vector3();
  const hit = new Vector3();

  return ({ ray, far }: Raycaster) => {
    if (!Number.isFinite(far)) return meshes;
    candidates.length = 0;
    if (far < 0) return candidates;
    visited.clear();
    ray.at(far, end);
    const { origin } = ray;
    const maxDistance = far * far;
    for (let z = cell(Math.min(origin.z, end.z)); z <= cell(Math.max(origin.z, end.z)); z++) {
      for (let x = cell(Math.min(origin.x, end.x)); x <= cell(Math.max(origin.x, end.x)); x++) {
        const bucket = cells.get(key(x, z));
        if (!bucket) continue;
        for (const entry of bucket) {
          if (visited.has(entry)) continue;
          visited.add(entry);
          if (entry.bounds.containsPoint(origin) || (ray.intersectBox(entry.bounds, hit) &&
            origin.distanceToSquared(hit) <= maxDistance)) candidates.push(entry.mesh);
        }
      }
    }
    return candidates;
  };
}
