import type { CityBounds, GridFile, MapPoint } from "./navigation";

// A raised square stage in the middle of a small walled yard. Fighters cannot step off the stage.
export const DUEL_ARENA_SIZE = 96;
export const DUEL_STAGE_HALF = 18;
export const DUEL_STAGE_HEIGHT = 1.2;
const CENTER = DUEL_ARENA_SIZE / 2;
const NAV_CELL = 0.5;

export const DUEL_ARENA_BOUNDS: CityBounds = { minX: -CENTER, maxX: CENTER, minZ: -CENTER, maxZ: CENTER };
export const DUEL_CORNERS: readonly [MapPoint, MapPoint] = [{ x: CENTER - 9, z: CENTER }, { x: CENTER + 9, z: CENTER }];

export function duelArenaLayout() {
  const size = DUEL_ARENA_SIZE / NAV_CELL;
  const cells = new Uint8Array(size * size).fill(1);
  const first = (CENTER - DUEL_STAGE_HALF) / NAV_CELL;
  const last = (CENTER + DUEL_STAGE_HALF) / NAV_CELL;
  for (let row = first; row < last; row++) cells.fill(0, row * size + first, row * size + last);
  const navigation: GridFile = { url: "", columns: size, rows: size, minX: -CENTER, minZ: -CENTER, cellSize: NAV_CELL };
  return { bounds: DUEL_ARENA_BOUNDS, spawn: { x: 0, z: 0 }, navigation, cells };
}
