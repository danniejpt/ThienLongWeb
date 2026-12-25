import * as THREE from "three";

type WallEdge = { ax: number; az: number; bx: number; bz: number };
type GroundPoint = { x: number; z: number };
export type WallObstacle = WallEdge | { outline: GroundPoint[] };

const WALL_NAME = /城墙|城门|民居墙|民居门|短墙|围墙|围栏|栅栏|栏杆|牌坊|\bwall\b/i;
const WALL_MATERIAL = /墙|木门|围栏|栅栏|栏杆/;
const SOLID_PROP_NAME = /(?:新洛阳小箱子0[123]|货箱|镖箱|新石桌|新药碾椅子)\.?mesh(?=$|[\s_#])/i;
const SECTION_HEIGHT = 0.72;
const STEP_HEIGHT = 0.18;
const PLAYER_HEIGHT = 1.85;
const CELL_SIZE = 4;
const cell = (coordinate: number) => Math.floor(coordinate / CELL_SIZE);
const key = (x: number, z: number) => x + "," + z;

function turn(a: GroundPoint, b: GroundPoint, c: GroundPoint) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function convexOutline(points: GroundPoint[]) {
  points.sort((a, b) => a.x - b.x || a.z - b.z);
  function half(ordered: GroundPoint[]) {
    const outline: GroundPoint[] = [];
    for (const point of ordered) {
      while (outline.length >= 2 && turn(outline[outline.length - 2], outline[outline.length - 1], point) <= 0) {
        outline.pop();
      }
      outline.push(point);
    }
    return outline.slice(0, -1);
  }
  return half(points).concat(half(points.reverse()));
}

function nearEdge(point: GroundPoint, radiusSquared: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = THREE.MathUtils.clamp(((point.x - ax) * dx + (point.z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return (point.x - (ax + dx * t)) ** 2 + (point.z - (az + dz * t)) ** 2 < radiusSquared;
}

function overlaps(point: GroundPoint, radiusSquared: number, obstacle: WallObstacle) {
  if (!("outline" in obstacle)) return nearEdge(point, radiusSquared, obstacle.ax, obstacle.az, obstacle.bx, obstacle.bz);
  const { outline } = obstacle;
  let inside = true;
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    if (turn(a, b, point) < 0) inside = false;
    if (nearEdge(point, radiusSquared, a.x, a.z, b.x, b.z)) return true;
  }
  return inside;
}

export function indexWallObstacles(source: readonly WallObstacle[]) {
  const obstacles = new Map<string, WallObstacle[]>();
  for (const obstacle of source) {
    const xPoints = "outline" in obstacle ? obstacle.outline.map(point => point.x) : [obstacle.ax, obstacle.bx];
    const zPoints = "outline" in obstacle ? obstacle.outline.map(point => point.z) : [obstacle.az, obstacle.bz];
    const [minX, maxX] = [Math.min(...xPoints), Math.max(...xPoints)];
    const [minZ, maxZ] = [Math.min(...zPoints), Math.max(...zPoints)];
    for (let z = cell(minZ); z <= cell(maxZ); z++) {
      for (let x = cell(minX); x <= cell(maxX); x++) {
        const bucket = key(x, z);
        const found = obstacles.get(bucket);
        if (found) found.push(obstacle);
        else obstacles.set(bucket, [obstacle]);
      }
    }
  }
  return function overlapsWall(x: number, z: number, radius: number) {
    const point = { x, z };
    const radiusSquared = radius * radius;
    for (let j = cell(z - radius); j <= cell(z + radius); j++) {
      for (let i = cell(x - radius); i <= cell(x + radius); i++) {
        for (const obstacle of obstacles.get(key(i, j)) ?? []) {
          if (overlaps(point, radiusSquared, obstacle)) return true;
        }
      }
    }
    return false;
  };
}

export function collectWallObstacles(city: THREE.Object3D, terrainY: (x: number, z: number) => number) {
  const obstacles: WallObstacle[] = [];
  const local = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const vertex = new THREE.Vector3();

  function storeEdge(edge: WallEdge) {
    if (Math.hypot(edge.bx - edge.ax, edge.bz - edge.az) < 0.001) return;
    obstacles.push(edge);
  }

  function addSolidProp(geometry: THREE.BufferGeometry, transform: THREE.Matrix4) {
    const position = geometry.getAttribute("position");
    if (!position) return;
    const points: GroundPoint[] = [];
    let bottom = Infinity;
    let top = -Infinity;
    for (let index = 0; index < position.count; index++) {
      vertex.fromBufferAttribute(position, index).applyMatrix4(transform);
      points.push({ x: vertex.x, z: vertex.z });
      const aboveGround = vertex.y - terrainY(vertex.x, vertex.z);
      bottom = Math.min(bottom, aboveGround);
      top = Math.max(top, aboveGround);
    }
    if (top <= STEP_HEIGHT || bottom >= PLAYER_HEIGHT) return;
    // Filled footprints also cover low seats and tabletops that miss the wall slice.
    const outline = convexOutline(points);
    if (outline.length < 3) return;
    obstacles.push({ outline });
  }

  function section(geometry: THREE.BufferGeometry, transform: THREE.Matrix4) {
    const position = geometry.getAttribute("position");
    if (!position) return;
    const x = new Float32Array(position.count);
    const z = new Float32Array(position.count);
    const offset = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(transform);
      x[i] = vertex.x;
      z[i] = vertex.z;
      offset[i] = vertex.y - terrainY(vertex.x, vertex.z) - SECTION_HEIGHT;
    }
    const index = geometry.index;
    const count = index?.count ?? position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      const first = offset[a] >= 0;
      const second = offset[b] >= 0;
      const third = offset[c] >= 0;
      if (first === second && second === third) continue;
      const pivot = first === second ? c : first === third ? b : a;
      const near = pivot === a ? b : a;
      const far = pivot === c ? b : c;
      const u = offset[pivot] / (offset[pivot] - offset[near]);
      const v = offset[pivot] / (offset[pivot] - offset[far]);
      storeEdge({
        ax: x[pivot] + (x[near] - x[pivot]) * u,
        az: z[pivot] + (z[near] - z[pivot]) * u,
        bx: x[pivot] + (x[far] - x[pivot]) * v,
        bz: z[pivot] + (z[far] - z[pivot]) * v,
      });
    }
  }

  city.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    let owner: THREE.Object3D | null = mesh;
    while (owner && owner !== city && !WALL_NAME.test(owner.name) && !SOLID_PROP_NAME.test(owner.name)) owner = owner.parent;
    if (!owner || owner === city) {
      // Some walls and doors are individual materials inside a complete building mesh.
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (!materials.some(material => material.visible && !material.transparent
        && material.alphaTest === 0 && WALL_MATERIAL.test(material.name))) return;
    }
    const addGeometry = owner && owner !== city && SOLID_PROP_NAME.test(owner.name) ? addSolidProp : section;
    const batch = mesh as THREE.InstancedMesh;
    if (batch.isInstancedMesh) {
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, local);
        addGeometry(batch.geometry, world.multiplyMatrices(batch.matrixWorld, local));
      }
    } else addGeometry(mesh.geometry, mesh.matrixWorld);
  });

  return obstacles;
}

export function createWallCollision(city: THREE.Object3D, terrainY: (x: number, z: number) => number) {
  return indexWallObstacles(collectWallObstacles(city, terrainY));
}
