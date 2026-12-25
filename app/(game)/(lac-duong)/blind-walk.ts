import { blindWalkDestination, BLIND_TURN_MS } from "@/lib/lac-duong-combat/math";
import type { AppliedStatus } from "@/lib/lac-duong-combat/model";
import type { MapPoint } from "./navigation";

export const BLIND_WALK_SPEED_MULTIPLIER = 0.65;

export function createBlindWalk(route: (from: MapPoint, to: MapPoint) => MapPoint[], random = Math.random) {
  let walk: { id: number; appliedAt: number; origin: MapPoint; turnAt: number; path: MapPoint[] } | undefined;

  return (status: AppliedStatus | undefined, position: MapPoint, now: number) => {
    if (!status) {
      walk = undefined;
      return;
    }
    if (walk?.id !== status.instanceId || walk.appliedAt !== status.appliedAt) {
      walk = { id: status.instanceId, appliedAt: status.appliedAt, origin: { x: position.x, z: position.z },
        turnAt: now, path: [] };
    }
    if (now >= walk.turnAt) {
      walk.turnAt = now + BLIND_TURN_MS;
      walk.path = [];
      for (let attempt = 0; attempt < 5; attempt++) {
        const path = route(position, blindWalkDestination(walk.origin, random));
        const end = path.at(-1);
        if (end && Math.hypot(end.x - position.x, end.z - position.z) >= 0.35) {
          walk.path = path;
          break;
        }
      }
    }
    return walk.path;
  };
}
