import type { MapPoint } from "./navigation";

// The original Lôi Đài of Lạc Dương: a walled yard paved around a dragon tile.
export const DUEL_ARENA_SIZE = 64;
/** The dragon tile in the middle of the yard. */
export const DUEL_CENTER: MapPoint = { x: 30, z: 35 };
export const DUEL_CORNERS: readonly [MapPoint, MapPoint] = [{ x: DUEL_CENTER.x - 9, z: DUEL_CENTER.z }, { x: DUEL_CENTER.x + 9, z: DUEL_CENTER.z }];
