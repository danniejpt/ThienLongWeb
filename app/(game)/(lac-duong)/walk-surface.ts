import * as THREE from "three";

type WalkTriangle = {
  x: number; y: number; z: number;
  abx: number; aby: number; abz: number;
  acx: number; acy: number; acz: number;
  inverseArea: number;
  onBridge: boolean;
  maxRise: number;
};

const FLOOR_MATERIAL = /^新洛阳(?:地板\d+|民居地砖|(?:民房台阶|民居台阶|阶梯)\d+)$/;
const TRAINING_HALL = /新洛阳练武场主楼/;
const TRAINING_CARPET = "新洛阳练武场地毯";
const STAIR_RAIL = /台阶边/;
export const BRIDGE_MODEL = /公用桥|武当剑河桥|石桥|木桥|^Walk[ _]Surface/;
/** A map may bring its floors as one unseen mesh. */
export const HIDDEN_WALK_SURFACE = /^Walk[ _]Surface/;
const CELL_SIZE = 4;
const MAX_SURFACE_RISE = 1.4;
const MAX_BRIDGE_RISE = 12;
/** Floors a map brings itself hold only places to walk on, some of them far above the bed of a lake. */
const MAX_MAP_FLOOR_RISE = 16;
const MIN_UPWARD_NORMAL = 0.5;
const BRIDGE_GAP_DISTANCES = [0.12, 0.24, 0.36, 0.48];
const cell = (position: number) => Math.floor(position / CELL_SIZE);
const key = (x: number, z: number) => `${x},${z}`;

export function createWalkSurface(
  city: THREE.Object3D,
  terrainY: (x: number, z: number) => number,
  onWalkableMesh?: (mesh: THREE.Mesh, onBridge: boolean) => void,
) {
  const trianglesByCell = new Map<string, WalkTriangle[]>();
  const bridgeCells = new Set<string>();
  const instance = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  city.updateWorldMatrix(true, true);
  city.traverseVisible(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    let onTrainingHall = false;
    let onBridge = false;
    let maxRise = MAX_SURFACE_RISE;
    for (let owner: THREE.Object3D | null = mesh; owner && owner !== city; owner = owner.parent) {
      if (STAIR_RAIL.test(owner.name)) return;
      onTrainingHall ||= TRAINING_HALL.test(owner.name);
      onBridge ||= BRIDGE_MODEL.test(owner.name);
      if (HIDDEN_WALK_SURFACE.test(owner.name)) maxRise = MAX_MAP_FLOOR_RISE;
      else if (onBridge) maxRise = Math.max(maxRise, MAX_BRIDGE_RISE);
    }

    const { geometry, material } = mesh;
    const position = geometry.getAttribute("position");
    if (!position) return;
    const index = geometry.index;
    const count = index?.count ?? position.count;
    const isFloor = (surface: THREE.Material | undefined) => surface?.visible && !surface.transparent
      && (onBridge || FLOOR_MATERIAL.test(surface.name) || (onTrainingHall && surface.name === TRAINING_CARPET));
    const ranges = Array.isArray(material)
      ? geometry.groups.filter(group => isFloor(material[group.materialIndex ?? 0]))
      : isFloor(material) ? [{ start: 0, count }] : [];
    if (!ranges.length) return;
    onWalkableMesh?.(mesh, onBridge);

    function addFaces(transform: THREE.Matrix4) {
      for (const range of ranges) {
        const end = Math.min(count, range.start + range.count);
        for (let offset = range.start; offset + 2 < end; offset += 3) {
          a.fromBufferAttribute(position, index ? index.getX(offset) : offset).applyMatrix4(transform);
          b.fromBufferAttribute(position, index ? index.getX(offset + 1) : offset + 1).applyMatrix4(transform);
          c.fromBufferAttribute(position, index ? index.getX(offset + 2) : offset + 2).applyMatrix4(transform);
          ab.subVectors(b, a);
          ac.subVectors(c, a);
          normal.crossVectors(ab, ac);
          if (normal.y < 1e-7 || normal.y < normal.length() * MIN_UPWARD_NORMAL) continue;
          const triangle: WalkTriangle = {
            x: a.x, y: a.y, z: a.z,
            abx: ab.x, aby: ab.y, abz: ab.z,
            acx: ac.x, acy: ac.y, acz: ac.z,
            inverseArea: 1 / normal.y,
            onBridge, maxRise,
          };
          for (let z = cell(Math.min(a.z, b.z, c.z)); z <= cell(Math.max(a.z, b.z, c.z)); z++) {
            for (let x = cell(Math.min(a.x, b.x, c.x)); x <= cell(Math.max(a.x, b.x, c.x)); x++) {
              const bucket = key(x, z);
              if (onBridge) bridgeCells.add(bucket);
              const found = trianglesByCell.get(bucket);
              if (found) found.push(triangle);
              else trianglesByCell.set(bucket, [triangle]);
            }
          }
        }
      }
    }

    const batch = mesh as THREE.InstancedMesh;
    if (batch.isInstancedMesh) {
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, instance);
        addFaces(world.multiplyMatrices(batch.matrixWorld, instance));
      }
    } else addFaces(mesh.matrixWorld);
  });

  function sample(x: number, z: number, terrain: number, bridgesOnly = false) {
    let height = terrain;
    for (const face of trianglesByCell.get(key(cell(x), cell(z))) ?? []) {
      if (bridgesOnly && !face.onBridge) continue;
      const dx = x - face.x;
      const dz = z - face.z;
      const u = (face.acx * dz - face.acz * dx) * face.inverseArea;
      const v = (face.abz * dx - face.abx * dz) * face.inverseArea;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const top = face.y + u * face.aby + v * face.acy;
      if (top <= terrain + face.maxRise) height = Math.max(height, top);
    }
    return height;
  }

  function bridgeEdge(x: number, z: number, dx: number, dz: number, terrain: number) {
    for (const distance of BRIDGE_GAP_DISTANCES) {
      const height = sample(x + dx * distance, z + dz * distance, terrain, true);
      if (height > terrain) return { height, distance };
    }
  }

  return (x: number, z: number) => {
    const terrain = terrainY(x, z);
    const height = sample(x, z, terrain);
    if (height > terrain || !bridgeCells.has(key(cell(x), cell(z)))) return height;
    // A player's footprint spans the gaps between the planks and between neighboring bridge sections.
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const before = bridgeEdge(x, z, -dx, -dz, terrain);
      const after = before && bridgeEdge(x, z, dx, dz, terrain);
      if (before && after && Math.abs(before.height - after.height) < 0.5) {
        return THREE.MathUtils.lerp(before.height, after.height, before.distance / (before.distance + after.distance));
      }
    }
    return height;
  };
}
