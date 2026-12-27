export type MapPoint = { x: number; z: number };
export type CityBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type WalkClearance = { center: MapPoint; radiusSquared: number };

export function clearsWalkCircle(from: MapPoint, to: MapPoint, { center, radiusSquared }: WalkClearance) {
  const x = from.x - center.x, z = from.z - center.z;
  const dx = to.x - from.x, dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  if (!lengthSquared) return true;
  // A moving owner can enter the clearance radius first. Allow a step back out.
  const along = Math.max(0, Math.min(1, -(x * dx + z * dz) / lengthSquared));
  return (x + along * dx) ** 2 + (z + along * dz) ** 2 >= Math.min(radiusSquared, x * x + z * z) - 1e-6;
}

export type GridFile = {
  url: string;
  columns: number;
  rows: number;
  minX: number;
  minZ: number;
  cellSize: number;
};

export type Grid<T extends Uint8Array | Float32Array> = GridFile & { cells: T };

const DIAGONAL = Math.SQRT2;
const PLAYER_RADIUS = 0.3;
const DIRECT_STEP = 0.2;
const CORNER_STEP = 0.02;
const WALK_STEP_EPSILON = 0.000001;
const ROUTE_SLICE_MS = 3;
const PARALLEL_ROUTES_PER_MAP = 2;
const NEIGHBORS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
] as const;

type CanTravel = (from: MapPoint, to: MapPoint) => boolean;
type RouteOptions = { signal?: AbortSignal; yieldControl?: () => Promise<void> };
type RouteScratch = { scores: Float32Array; parent: Int32Array; visited: Uint8Array };

const yieldRoute = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function overlapsRectangle(x: number, z: number, radius: number, minX: number, maxX: number, minZ: number, maxZ: number) {
  const dx = Math.max(minX - x, x - maxX, 0);
  const dz = Math.max(minZ - z, z - maxZ, 0);
  return dx * dx + dz * dz < radius * radius;
}

function overlapsGrid(x: number, z: number, radius: number, grid: Grid<Uint8Array>) {
  const { columns, rows, minX, minZ, cellSize, cells } = grid;
  const fromColumn = Math.floor((x - radius - minX) / cellSize);
  const toColumn = Math.floor((x + radius - minX) / cellSize);
  const fromRow = Math.floor((z - radius - minZ) / cellSize);
  const toRow = Math.floor((z + radius - minZ) / cellSize);
  if (fromColumn < 0 || fromRow < 0 || toColumn >= columns || toRow >= rows) return true;
  for (let row = fromRow; row <= toRow; row++) {
    const nearZ = minZ + row * cellSize;
    for (let column = fromColumn; column <= toColumn; column++) {
      if (cells[row * columns + column] === 0) continue;
      const nearX = minX + column * cellSize;
      if (overlapsRectangle(x, z, radius, nearX, nearX + cellSize, nearZ, nearZ + cellSize)) return true;
    }
  }
  return false;
}

export function sampleHeight(grid: Grid<Float32Array>, x: number, z: number, diagonals?: Uint8Array) {
  const gx = Math.max(0, Math.min(grid.columns - 1, (x - grid.minX) / grid.cellSize));
  const gz = Math.max(0, Math.min(grid.rows - 1, (z - grid.minZ) / grid.cellSize));
  const column = Math.min(grid.columns - 2, Math.floor(gx));
  const row = Math.min(grid.rows - 2, Math.floor(gz));
  const index = row * grid.columns + column;
  const tx = gx - column;
  const tz = gz - row;
  const nearLeft = grid.cells[index];
  const nearRight = grid.cells[index + 1];
  const farLeft = grid.cells[index + grid.columns];
  const farRight = grid.cells[index + grid.columns + 1];
  const diagonal = diagonals?.[row * (grid.columns - 1) + column];
  if (diagonal === 1) {
    return tx >= tz
      ? nearLeft + (nearRight - nearLeft) * tx + (farRight - nearRight) * tz
      : nearLeft + (farRight - farLeft) * tx + (farLeft - nearLeft) * tz;
  }
  if (diagonal === 2) {
    return tx + tz <= 1
      ? nearLeft + (nearRight - nearLeft) * tx + (farLeft - nearLeft) * tz
      : farRight + (farLeft - farRight) * (1 - tx) + (nearRight - farRight) * (1 - tz);
  }
  const near = nearLeft * (1 - tx) + nearRight * tx;
  const far = farLeft * (1 - tx) + farRight * tx;
  return near * (1 - tz) + far * tz;
}

export function walkGoalsMatch(goal: MapPoint | null | undefined, point: MapPoint, tolerance = 0.001) {
  return !!goal && Math.hypot(goal.x - point.x, goal.z - point.z) <= tolerance;
}

export function advanceWalkPath(
  position: MapPoint, path: MapPoint[], budget: number, canStep: (from: MapPoint, to: MapPoint) => boolean,
  prediction?: { center: MapPoint; radius: number },
) {
  while (path.length && budget > WALK_STEP_EPSILON) {
    const next = path[0];
    const dx = next.x - position.x, dz = next.z - position.z;
    const length = Math.hypot(dx, dz);
    if (length <= WALK_STEP_EPSILON) {
      path.shift();
      continue;
    }
    let step = Math.min(length, budget, DIRECT_STEP);
    if (prediction) {
      const x = position.x - prediction.center.x, z = position.z - prediction.center.z;
      const along = (x * dx + z * dz) / length;
      const room = Math.max(0, prediction.radius ** 2 - x ** 2 - z ** 2);
      // Limit forward progress along the route even when a delayed sample is already behind us.
      step = Math.min(step, Math.sqrt(along ** 2 + room) - along);
      if (step <= WALK_STEP_EPSILON) break;
    }
    const along = (distance: number) => distance === length ? next
      : { x: position.x + dx * distance / length, z: position.z + dz * distance / length };
    let to = along(step);
    if (!canStep(position, to)) {
      // Routes are checked every DIRECT_STEP, so a walker can land on a corner the route grazes between two checks.
      const reach = Math.min(length, step + DIRECT_STEP);
      do {
        if (step >= reach) return false;
        step = Math.min(reach, step + CORNER_STEP);
        to = along(step);
      } while (!canStep(position, to));
    }
    position.x = to.x;
    position.z = to.z;
    budget -= step;
    if (step === length) path.shift();
  }
  return true;
}

function priorityQueue() {
  type Entry = { index: number; score: number };
  const heap: Entry[] = [];
  return {
    add(entry: Entry) {
      let i = heap.length;
      heap.push(entry);
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent].score <= entry.score) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = entry;
    },
    remove() {
      const first = heap[0];
      const last = heap.pop();
      if (!last || !heap.length) return first;
      let i = 0;
      while (2 * i + 1 < heap.length) {
        let child = 2 * i + 1;
        if (child + 1 < heap.length && heap[child + 1].score < heap[child].score) child++;
        if (heap[child].score >= last.score) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = last;
      return first;
    },
  };
}

export function createNavigation(
  bounds: CityBounds, colliders: CityBounds[], grid?: Grid<Uint8Array>,
  overlapsWall?: (x: number, z: number, radius: number) => boolean,
) {
  const radius = PLAYER_RADIUS;
  const checkedCells = grid ? new Uint8Array(grid.cells.length) : undefined;
  const checkedEdges = grid ? new Uint8Array(grid.cells.length) : undefined;
  const openEdges = grid ? new Uint8Array(grid.cells.length) : undefined;
  let spare: RouteScratch | undefined;
  let activeRoutes = 0;

  function canStand(x: number, z: number) {
    return x > bounds.minX + radius && x < bounds.maxX - radius
      && z > bounds.minZ + radius && z < bounds.maxZ - radius
      && !colliders.some(box => overlapsRectangle(x, z, radius, box.minX, box.maxX, box.minZ, box.maxZ))
      && (!grid || !overlapsGrid(x, z, radius, grid))
      && !overlapsWall?.(x, z, radius);
  }

  function direct(start: MapPoint, end: MapPoint) {
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / DIRECT_STEP);
    for (let n = 1; n <= steps; n++) {
      if (!canStand(start.x + dx * n / steps, start.z + dz * n / steps)) return false;
    }
    return true;
  }

  function directLanding(from: MapPoint, to: MapPoint): MapPoint | undefined {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / DIRECT_STEP);
    for (let index = 1; index <= steps; index++) {
      const fraction = index / steps;
      if (canStand(from.x + dx * fraction, from.z + dz * fraction)) continue;
      let low = (index - 1) / steps;
      let high = fraction;
      for (let sample = 0; sample < 6; sample++) {
        const mid = (low + high) / 2;
        if (canStand(from.x + dx * mid, from.z + dz * mid)) low = mid;
        else high = mid;
      }
      return low > 0 ? { x: from.x + dx * low, z: from.z + dz * low } : undefined;
    }
    return steps > 0 ? to : undefined;
  }

  function* findRoute(from: MapPoint, destination: MapPoint, canTravel: CanTravel | undefined, sliced: boolean): Generator<void, MapPoint[]> {
    const connects = canTravel
      ? (start: MapPoint, end: MapPoint) => canTravel(start, end) && direct(start, end)
      : direct;
    const precise = canStand(destination.x, destination.z);
    if (precise && connects(from, destination)) return [destination];
    if (!grid || !checkedCells || !checkedEdges || !openEdges) return [];
    const checked = checkedCells;

    const { columns, rows, minX, minZ, cellSize, cells } = grid;
    const center = (column: number, row: number): MapPoint => ({
      x: minX + (column + 0.5) * cellSize,
      z: minZ + (row + 0.5) * cellSize,
    });
    function walkable(column: number, row: number) {
      if (column < 0 || row < 0 || column >= columns || row >= rows || cells[row * columns + column] !== 0) {
        return false;
      }
      const index = row * columns + column;
      if (checked[index] === 0) {
        const point = center(column, row);
        checked[index] = canStand(point.x, point.z) ? 1 : 2;
      }
      return checked[index] === 1;
    }
    function nearest(point: MapPoint, distance: number, connects?: (candidate: MapPoint) => boolean) {
      const column = Math.floor((point.x - minX) / cellSize);
      const row = Math.floor((point.z - minZ) / cellSize);
      let best = -1;
      let bestDistance = Infinity;
      for (let j = row - distance; j <= row + distance; j++) {
        for (let i = column - distance; i <= column + distance; i++) {
          if (!walkable(i, j)) continue;
          const candidate = center(i, j);
          const dist = (candidate.x - point.x) ** 2 + (candidate.z - point.z) ** 2;
          if (dist < bestDistance && (!connects || connects(candidate))) {
            best = j * columns + i;
            bestDistance = dist;
          }
        }
      }
      return best;
    }
    const start = nearest(from, 2, candidate => connects(from, candidate));
    const goal = precise
      ? nearest(destination, 2, candidate => connects(candidate, destination))
      : nearest(destination, 8, canTravel && (candidate => canTravel(candidate, destination)));
    if (start < 0 || goal < 0) return [];
    const gx = goal % columns;
    const gz = Math.floor(goal / columns);
    const target = precise ? destination : center(gx, gz);
    if (connects(from, target)) return [target];

    while (sliced && activeRoutes >= PARALLEL_ROUTES_PER_MAP) yield;
    const { scores, parent, visited } = spare ?? {
      scores: new Float32Array(cells.length), parent: new Int32Array(cells.length), visited: new Uint8Array(cells.length),
    };
    spare = undefined;
    activeRoutes++;
    const pending = priorityQueue();
    scores[start] = 0;
    visited[start] = 1;
    pending.add({ index: start, score: 0 });

    let deadline = sliced ? performance.now() + ROUTE_SLICE_MS : Infinity;
    let iterations = 0;
    try {
      for (let next = pending.remove(); next; next = pending.remove()) {
        if (sliced && ++iterations % 64 === 0 && performance.now() >= deadline) {
          yield;
          deadline = performance.now() + ROUTE_SLICE_MS;
        }
        const index = next.index;
        if (index === goal) {
          const chain = [target];
          for (let at = goal; at !== start; at = parent[at]) {
            chain.push(center(at % columns, Math.floor(at / columns)));
          }
          chain.push(center(start % columns, Math.floor(start / columns)));
          chain.reverse();
          const waypoints = [];
          let current = from;
          for (let first = 0; first < chain.length;) {
            let next = Math.min(first + 48, chain.length - 1);
            while (next > first && !connects(current, chain[next])) {
              if (sliced && performance.now() >= deadline) {
                yield;
                deadline = performance.now() + ROUTE_SLICE_MS;
              }
              next--;
            }
            current = chain[next];
            waypoints.push(current);
            first = next + 1;
          }
          return waypoints;
        }
        if (visited[index] === 2) continue;
        visited[index] = 2;
        const x = index % columns;
        const z = Math.floor(index / columns);
        const point = center(x, z);
        for (let edge = 0; edge < NEIGHBORS.length; edge++) {
          const [dx, dz] = NEIGHBORS[edge];
          const nx = x + dx;
          const nz = z + dz;
          const diagonal = dx !== 0 && dz !== 0;
          if (!walkable(nx, nz) || (diagonal && (!walkable(nx, z) || !walkable(x, nz)))) continue;
          const neighbor = nz * columns + nx;
          const nextScore = scores[index] + (diagonal ? DIAGONAL : 1);
          if (visited[neighbor] && nextScore >= scores[neighbor]) continue;
          const end = center(nx, nz);
          if (canTravel && !canTravel(point, end)) continue;
          // A wall can cross between walkable cell centers. Cache static geometry only.
          const bit = 1 << edge;
          if (!(checkedEdges[index] & bit)) {
            checkedEdges[index] |= bit;
            if (direct(point, end)) openEdges[index] |= bit;
          }
          if (!(openEdges[index] & bit)) continue;
          scores[neighbor] = nextScore;
          if (!visited[neighbor]) visited[neighbor] = 1;
          parent[neighbor] = index;
          const remainingX = Math.abs(nx - gx);
          const remainingZ = Math.abs(nz - gz);
          const estimate = Math.max(remainingX, remainingZ) + (DIAGONAL - 1) * Math.min(remainingX, remainingZ);
          pending.add({ index: neighbor, score: nextScore + estimate });
        }
      }
      return [];
    } finally {
      activeRoutes--;
      if (!spare) {
        visited.fill(0);
        spare = { scores, parent, visited };
      }
    }
  }

  function route(from: MapPoint, to: MapPoint, canTravel?: CanTravel) {
    const work = findRoute(from, to, canTravel, false);
    let result = work.next();
    while (!result.done) result = work.next();
    return result.value;
  }

  function scheduleRoute(from: MapPoint, to: MapPoint, canTravel?: CanTravel,
    { signal, yieldControl = yieldRoute }: RouteOptions = {}): MapPoint[] | Promise<MapPoint[]> {
    if (signal?.aborted) return [];
    const work = findRoute(from, to, canTravel, true);
    const first = work.next();
    if (first.done) return first.value;
    return (async () => {
      try {
        for (;;) {
          await yieldControl();
          if (signal?.aborted) return [];
          const next = work.next();
          if (next.done) return next.value;
        }
      } finally {
        work.return([]);
      }
    })();
  }

  return { canStand, direct, directLanding, route, scheduleRoute };
}
