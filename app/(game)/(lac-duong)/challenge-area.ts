import type { MapPoint } from "./navigation";

// Quảng trường Tiền Phủ is on the public level south of the upper stairs.
// The private court continues north to Thiên Tử at (255, 112).
const WEST = 230;
const EAST = 281;
const NORTH = 100;
const SOUTH = 225.5;

// luoyang_new_SP.Scene places the upper stair edges at (251, 225) and (262, 225).
const STAIRS_WEST = 251;
const STAIRS_EAST = 262;
export const CHALLENGE_STAIRS_OUTSIDE: Readonly<MapPoint> = { x: 256, z: 234 };

export function isChallengePosition(point: MapPoint) {
  return point.x >= WEST && point.x <= EAST && point.z >= NORTH && point.z <= SOUTH;
}

function stairX(from: MapPoint, to: MapPoint) {
  if ((from.z > SOUTH) === (to.z > SOUTH)) return;
  const x = from.x + (to.x - from.x) * ((SOUTH - from.z) / (to.z - from.z));
  if (x >= STAIRS_WEST && x <= STAIRS_EAST) return x;
}

export function stairCrossing(from: MapPoint, to: MapPoint): MapPoint | undefined {
  if (isChallengePosition(from) === isChallengePosition(to)) return;
  const x = stairX(from, to);
  return x === undefined ? undefined : { x, z: SOUTH };
}

export function canTraverseChallenge(from: MapPoint, to: MapPoint, allowStairs = true) {
  if (Math.max(from.x, to.x) < WEST || Math.min(from.x, to.x) > EAST ||
      Math.max(from.z, to.z) < NORTH || Math.min(from.z, to.z) > SOUTH) return true;

  const insideFrom = isChallengePosition(from);
  const insideTo = isChallengePosition(to);
  if (insideFrom && insideTo) return true;
  if (insideFrom || insideTo) return allowStairs && stairX(from, to) !== undefined;

  // Both endpoints are public. Reject any segment that cuts through the enclosed area.
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const west = dx === 0 ? -Infinity : (WEST - from.x) / dx;
  const east = dx === 0 ? Infinity : (EAST - from.x) / dx;
  const north = dz === 0 ? -Infinity : (NORTH - from.z) / dz;
  const south = dz === 0 ? Infinity : (SOUTH - from.z) / dz;
  const first = Math.max(0, Math.min(west, east), Math.min(north, south));
  const last = Math.min(1, Math.max(west, east), Math.max(north, south));
  return first > last;
}
