import type { ArenaPoint } from "./model";

// The offline character uses the snapshot Human/DefaultMoveSpeed, in milliunits/s.
export const DEFAULT_CLIENT_MOVE_SPEED = 4_000 / 1_000;
const CLIENT_FLIGHT_SPEED_SCALE = Math.fround(1.2);
const BACK_FLIGHT_ANGLE = 2.3561248779296875;

export function isLightStepBackwards(facing: number, direction: number) {
  const fullTurn = Math.PI * 2;
  const angle = (value: number) => (value % fullTurn + fullTurn) % fullTurn;
  return Math.abs(angle(facing) - angle(direction)) >= BACK_FLIGHT_ANGLE;
}

export function limitLightStepDestination(from: ArenaPoint, to: ArenaPoint, range: number): ArenaPoint {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const limit = Math.fround(range * Math.fround(0.9));
  if (distance <= limit) return to;
  const t = limit / distance;
  return { x: from.x + t * dx, z: from.z + t * dz };
}

export function lightStepTravelMs(distance: number, baseMoveSpeed: number) {
  const scaled = Math.fround(baseMoveSpeed * CLIENT_FLIGHT_SPEED_SCALE);
  const seconds = distance / (scaled > Math.fround(0.01) ? scaled : 1);
  return seconds > Math.fround(0.01) ? seconds * 1_000 : 1_000;
}

export type LightStepClipLengths = readonly [takeoffMs: number, glideMs: number, finishMs: number];

export function planLightStepAnimation(lengths: LightStepClipLengths, travelMs: number) {
  const [takeoffMs, glideMs, finishMs] = lengths;
  const glideCount = glideMs > 0 ? Math.max(0, Math.ceil((travelMs - takeoffMs - finishMs) / glideMs - 0.5)) : 0;
  return { lengths, glideCount, scale: (takeoffMs + glideCount * glideMs + finishMs) / travelMs };
}

export function sampleLightStepAnimation(plan: ReturnType<typeof planLightStepAnimation>, elapsedMs: number) {
  const [takeoffMs, glideMs, finishMs] = plan.lengths;
  const animationMs = Math.max(0, elapsedMs) * plan.scale;
  if (animationMs < takeoffMs) return { phase: 0 as const, elapsedMs: animationMs };
  const afterTakeoff = animationMs - takeoffMs;
  const glidesDuration = plan.glideCount * glideMs;
  if (afterTakeoff < glidesDuration) return { phase: 1 as const, elapsedMs: afterTakeoff % glideMs };
  return { phase: 2 as const, elapsedMs: Math.min(finishMs, afterTakeoff - glidesDuration) };
}

export function lightStepArcHeight(from: ArenaPoint, to: ArenaPoint, previous: ArenaPoint) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance <= 3) return 0;
  const radius = (distance - 2) / 2;
  const midX = (from.x + to.x) / 2;
  const midZ = (from.z + to.z) / 2;
  const normalized = Math.min(1, Math.hypot(previous.x - midX, previous.z - midZ) / radius);
  return Math.min(3, radius / 2) * (1 - normalized * normalized);
}

export function lightStepGroundHeight(terrainY: number, fromY: number, toY: number, distance: number, progress: number) {
  if (distance <= Math.fround(0.1)) return terrainY;
  return Math.max(terrainY, fromY + (toY - fromY) * progress);
}
