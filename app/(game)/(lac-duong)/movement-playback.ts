import { MOVE_INPUT_REFRESH_MS } from "@/lib/luoyang-online/protocol";
import { advanceWalkPath, type MapPoint } from "./navigation";

export const MOVEMENT_PLAYBACK_DELAY_MS = 110;
const MIN_PLAYBACK_DELAY_MS = 65;
const PLAYBACK_HEADROOM_MS = 12;
const MAX_REMOTE_DELAY_MS = 175;
const REMOTE_FRAME_MS = 50;
const MAX_VELOCITY_SAMPLE_MS = 125;
const MAX_MOVING_GAP_MS = 500;
const COAST_BRAKE_AT_MS = 65;
const COAST_DURATION_MS = 125;
const MAX_COAST_DISTANCE = 0.7;
const COAST_SETTLE_AT_MS = 380;
const COAST_SETTLED_MS = 560;
const MAX_SAMPLES = 8;
const MAX_REMOTE_SAMPLES = 12;
const MAX_CONTINUOUS_DISTANCE = 6;
const CATCH_UP_RATE = 1.2;
const PEER_LEAD_RATE = 0.8;
const PEER_TURN_COSINE = Math.cos(Math.PI / 6);
const PEER_STEERING_CATCH_UP_RATE = 1.65;
const PEER_STOP_CORRECTION_MS = 45;
const MIN_PEER_STEP_LIMIT_PER_MS = 0.0075;
const STEERING_CORRECTION_RATE = 14;
const STEERING_TURN_INTERVAL_MS = 50;
const CLICK_WALK_EASE_AT_SECONDS = 0.22;
const CLICK_WALK_LIMIT_SECONDS = 0.6;
const REPEAT_GROUND_CLICK_MS = 430;
const REPEAT_GROUND_CLICK_PX = 5;

export type GroundClick = { x: number; y: number; at: number; pointerType: string };

export function sameGroundPointer(previous: GroundClick, click: Pick<GroundClick, "x" | "y" | "pointerType">) {
  return previous.pointerType === click.pointerType &&
    Math.hypot(click.x - previous.x, click.y - previous.y) <= REPEAT_GROUND_CLICK_PX;
}

export function repeatsGroundClick(previous: GroundClick, click: GroundClick, walkingToDestination: boolean) {
  return sameGroundPointer(previous, click) && (walkingToDestination || click.at - previous.at <= REPEAT_GROUND_CLICK_MS);
}

export const WALK_KEYS: Readonly<Partial<Record<string, MapPoint>>> = {
  KeyW: { x: 0, z: -1 }, ArrowUp: { x: 0, z: -1 },
  KeyS: { x: 0, z: 1 }, ArrowDown: { x: 0, z: 1 },
  KeyA: { x: -1, z: 0 }, ArrowLeft: { x: -1, z: 0 },
  KeyD: { x: 1, z: 0 }, ArrowRight: { x: 1, z: 0 },
};

export function heldWalkingAxes(keys: ReadonlySet<string>): MapPoint {
  let x = 0, z = 0;
  // Set iteration is in press order. Use the latest key on each axis during a turn.
  for (const key of keys) {
    const direction = WALK_KEYS[key];
    if (!direction) continue;
    x = direction.x || x;
    z = direction.z || z;
  }
  return { x, z };
}

export function steeringSend(direction: MapPoint, previous: MapPoint, elapsedMs: number, inputChanged: boolean,
  retry = false): "update" | "renew" | undefined {
  const wasSteering = previous.x !== 0 || previous.z !== 0;
  if (direction.x === 0 && direction.z === 0) return wasSteering ? "update" : undefined;
  if (!wasSteering || inputChanged) return "update";

  // Camera orbit changes the world-space direction on each render frame while a walk key is held.
  if (elapsedMs >= STEERING_TURN_INTERVAL_MS && Math.hypot(direction.x - previous.x, direction.z - previous.z) > 0.01) {
    return "update";
  }
  if (elapsedMs >= MOVE_INPUT_REFRESH_MS) return retry ? "update" : "renew";
}

export function fitSteeringStep(position: MapPoint, dx: number, dz: number, confirmed: MapPoint, radius: number, seconds: number) {
  const x = position.x - confirmed.x, z = position.z - confirmed.z;
  const limit = Math.max(radius, Math.hypot(x, z));
  // Reconcile an existing error from a new sample while still applying the held direction.
  const reach = radius + (limit - radius) * Math.exp(-seconds * STEERING_CORRECTION_RATE);
  const nextX = x + dx, nextZ = z + dz;
  const distance = Math.hypot(nextX, nextZ);
  if (distance <= reach) return { x: dx, z: dz, limit };
  const fraction = reach / distance;
  return { x: nextX * fraction - x, z: nextZ * fraction - z, limit };
}

export function advancePredictedWalk(
  position: MapPoint, path: MapPoint[], speed: number, seconds: number, confirmed: MapPoint,
  canStep: (from: MapPoint, to: MapPoint) => boolean,
) {
  const next = path[0];
  if (!next || speed <= 0) return true;
  // Ease into the prediction limit so late movement samples do not repeatedly stop the walk.
  const dx = position.x - confirmed.x, dz = position.z - confirmed.z;
  const movingAway = dx * (next.x - position.x) + dz * (next.z - position.z) >= 0;
  const lead = movingAway ? Math.hypot(dx, dz) / speed : 0;
  const ease = Math.min(1, Math.max(0, (lead - CLICK_WALK_EASE_AT_SECONDS) /
    (CLICK_WALK_LIMIT_SECONDS - CLICK_WALK_EASE_AT_SECONDS)));
  return advanceWalkPath(position, path, speed * seconds * (1 - 0.55 * ease), canStep,
    { center: confirmed, radius: speed * CLICK_WALK_LIMIT_SECONDS });
}

type MovementPose = { heading: number; moving?: true };
type Sample<Pose> = { position: MapPoint; serverTime: number; mayCoast: boolean; pose?: Pose };

export function createMovementPlayback<Pose extends MovementPose = never>({
  coasting = false, initialDelay = MOVEMENT_PLAYBACK_DELAY_MS, maxSpeed,
}: { coasting?: boolean; initialDelay?: number; maxSpeed?: number } = {}) {
  const maxSpeedPerMs = maxSpeed === undefined ? undefined : maxSpeed / 1000;
  const speedLimit = maxSpeedPerMs ?? MAX_COAST_DISTANCE / COAST_DURATION_MS;
  const minStepLimit = Math.max(MIN_PEER_STEP_LIMIT_PER_MS, (maxSpeedPerMs ?? 0) * CATCH_UP_RATE);
  const samples: Sample<Pose>[] = [];
  let offset = Infinity;
  let delay = initialDelay;
  let targetDelay = delay;
  let playbackTime: number | undefined;
  let lastRenderAt: number | undefined;
  let velocity: MapPoint | undefined;
  let painted: MapPoint | undefined;
  let correction: MapPoint | undefined;
  let peerStepLimit = minStepLimit;
  let pose: { actor: Pose; heading: number; moving: boolean; serverTime: number } | undefined;
  let peerStart: { serverTime: number; receivedAt: number } | undefined;
  let steeringChange: { serverTime: number; receivedAt: number; turn: boolean } | undefined;
  let settling = false;

  function clear() {
    samples.length = 0;
    offset = Infinity;
    delay = initialDelay;
    targetDelay = delay;
    playbackTime = undefined;
    lastRenderAt = undefined;
    velocity = painted = correction = undefined;
    peerStepLimit = minStepLimit;
    pose = undefined;
    peerStart = undefined;
    steeringChange = undefined;
    settling = false;
  }

  function samplePose(from: Sample<Pose>, to: Sample<Pose>, blend: number, time: number) {
    if (!from.pose) return;
    const angle = (to.pose?.heading ?? from.pose.heading) - from.pose.heading;
    pose = { actor: from.pose, heading: from.pose.heading + Math.atan2(Math.sin(angle), Math.cos(angle)) * blend,
      moving: !!(from.pose.moving || to.pose?.moving), serverTime: time };
  }

  function positionAt(time: number, poseTime?: number) {
    const newest = samples.at(-1)!;
    if (time >= newest.serverTime) {
      if (poseTime !== undefined) samplePose(newest, newest, 0, poseTime);
      if (!velocity) return newest.position;
      const elapsed = time - newest.serverTime;
      const coast = Math.min(COAST_DURATION_MS, elapsed);
      const brake = Math.max(0, coast - COAST_BRAKE_AT_MS);
      const distanceMs = coast - brake * brake / (2 * (COAST_DURATION_MS - COAST_BRAKE_AT_MS));
      const settled = Math.min(1, Math.max(0, (elapsed - COAST_SETTLE_AT_MS) / (COAST_SETTLED_MS - COAST_SETTLE_AT_MS)));
      const fraction = Math.min(distanceMs, MAX_COAST_DISTANCE / Math.hypot(velocity.x, velocity.z)) * (1 - settled);
      return { x: newest.position.x + velocity.x * fraction, z: newest.position.z + velocity.z * fraction };
    }
    const previous = samples[0];
    if (time <= previous.serverTime) {
      if (poseTime !== undefined) samplePose(previous, previous, 0, poseTime);
      return previous.position;
    }
    const nextIndex = samples[1].serverTime > time ? 1 : samples.findIndex(sample => sample.serverTime > time);
    const from = samples[nextIndex - 1];
    const to = samples[nextIndex];
    const blend = (time - from.serverTime) / (to.serverTime - from.serverTime);
    if (poseTime !== undefined) samplePose(from, to, blend, poseTime);
    return {
      x: from.position.x + (to.position.x - from.position.x) * blend,
      z: from.position.z + (to.position.z - from.position.z) * blend,
    };
  }

  return {
    clear,
    isSettling: () => settling,
    pose: () => pose,
    push(position: MapPoint, serverTime: number, receivedAt: number, relocated = false, mayCoast = true, actor?: Pose) {
      const newest = samples.at(-1);
      if (newest && serverTime <= newest.serverTime) return false;
      const dx = position.x - (newest?.position.x ?? position.x);
      const dz = position.z - (newest?.position.z ?? position.z);
      const distance = Math.hypot(dx, dz);
      const interval = newest ? serverTime - newest.serverTime : 0;
      // A missed group of frames can cover more than the normal snap threshold at sprint speed.
      const continuousDistance = Math.max(MAX_CONTINUOUS_DISTANCE,
        newest?.pose?.moving && actor?.moving ? (maxSpeedPerMs ?? 0) * interval : 0);
      const jumped = !newest || relocated || distance > continuousDistance;
      if (jumped) clear();
      const arrivalOffset = receivedAt - serverTime;
      offset = Math.min(offset, arrivalOffset);
      if (newest && !jumped) {
        const lateness = arrivalOffset - offset;
        if (coasting) {
          const fromRest = !!actor?.moving && !!newest.pose && !newest.pose.moving && distance > 0.0001 &&
            (playbackTime ?? -Infinity) >= newest.serverTime;
          const turning = !!actor?.moving && mayCoast && !!newest.pose?.moving && newest.mayCoast &&
            interval <= MAX_VELOCITY_SAMPLE_MS && Math.cos(actor.heading - newest.pose.heading) < PEER_TURN_COSINE;
          const stopping = !!actor && !actor.moving && !!newest.pose?.moving && newest.mayCoast && interval <= MAX_MOVING_GAP_MS;
          if (turning || stopping) steeringChange = { serverTime, receivedAt, turn: turning };
          else if (actor && (!mayCoast || fromRest)) steeringChange = undefined;
          const quiet = interval > MAX_MOVING_GAP_MS || (!velocity && interval > 2 * initialDelay);
          if (quiet || fromRest) {
            // Servers omit unchanged presence. Reuse the last stationary point just before the new movement.
            const start = serverTime - Math.min(interval, REMOTE_FRAME_MS);
            samples.length = 0;
            samples.push({ ...newest, serverTime: start });
            playbackTime = start;
            if (fromRest) peerStart = { serverTime: start, receivedAt };
          } else {
            const needed = Math.min(MAX_REMOTE_DELAY_MS, Math.max(MIN_PLAYBACK_DELAY_MS,
              Math.min(interval, MAX_VELOCITY_SAMPLE_MS) + lateness + PLAYBACK_HEADROOM_MS));
            targetDelay = Math.max(needed, targetDelay + (needed - targetDelay) * 0.12);
          }
          const previousSpeed = velocity && Math.hypot(velocity.x, velocity.z);
          const speedScale = Math.min(1 / interval, speedLimit / distance);
          velocity = mayCoast && distance > 0.0001 && interval <= MAX_VELOCITY_SAMPLE_MS
            ? { x: dx * speedScale, z: dz * speedScale } : undefined;
          if (maxSpeedPerMs === undefined && actor?.moving && velocity && interval >= REMOTE_FRAME_MS) {
            // Use normal snapshot intervals to allow faster sustained movement without a short burst raising the limit.
            const observedLimit = 1.35 * distance / interval;
            peerStepLimit = Math.max(minStepLimit, peerStepLimit + (observedLimit - peerStepLimit) * 0.22);
          }
          if (turning && previousSpeed) {
            // The first turn frame can still include travel along the preceding heading.
            velocity = { x: Math.sin(actor.heading) * previousSpeed, z: Math.cos(actor.heading) * previousSpeed };
          }
        } else {
          const needed = Math.min(MOVEMENT_PLAYBACK_DELAY_MS,
            Math.max(MIN_PLAYBACK_DELAY_MS, interval + lateness + PLAYBACK_HEADROOM_MS));
          delay = Math.max(needed, delay + (needed - delay) * 0.35);
        }
      }
      samples.push({ position, serverTime, mayCoast, pose: actor });
      if (samples.length > (coasting ? MAX_REMOTE_SAMPLES : MAX_SAMPLES)) samples.shift();
      if (coasting && newest && painted && playbackTime !== undefined && playbackTime >= newest.serverTime) {
        const corrected = positionAt(playbackTime);
        correction = { x: painted.x - corrected.x, z: painted.z - corrected.z };
      }
      return jumped;
    },
    at(now: number): MapPoint | undefined {
      const newest = samples.at(-1);
      if (!newest) return;
      const elapsed = Math.max(0, now - (lastRenderAt ?? now));
      if (coasting) {
        // Slew the delay so raising the buffer target cannot stop the playback clock.
        delay += Math.max(-elapsed * 0.12, Math.min(elapsed * 0.24, targetDelay - delay));
      }
      const lastTime = newest.serverTime + (velocity ? COAST_SETTLED_MS : 0);
      const displayTime = now - offset - delay;
      // Blend out of a confirmed idle position as soon as fresh movement arrives. The steady playback clock catches up.
      let targetTime = displayTime;
      if (peerStart) {
        const fromRest = peerStart.serverTime + Math.max(0, now - peerStart.receivedAt) * PEER_LEAD_RATE;
        if (fromRest > displayTime && newest.pose?.moving) targetTime = fromRest;
        else peerStart = undefined;
      }
      let acceleratingSteering = false;
      if (steeringChange) {
        // Lead into the confirmed change, then keep advancing while the regular clock catches up.
        const { serverTime, receivedAt, turn } = steeringChange;
        const steeringTime = serverTime + (turn ? Math.max(0, now - receivedAt) * PEER_LEAD_RATE : 0);
        acceleratingSteering = (playbackTime ?? targetTime) < serverTime;
        targetTime = Math.max(targetTime, steeringTime);
        if (!acceleratingSteering && displayTime >= steeringTime) steeringChange = undefined;
      }
      const target = Math.min(lastTime, targetTime);
      while (samples.length > 1 && samples[1].serverTime <= target) {
        const [from, to] = samples;
        if (from.position.x !== to.position.x || from.position.z !== to.position.z) break;
        playbackTime = Math.max(playbackTime ?? from.serverTime, to.serverTime);
        samples.shift();
      }
      // Resume gradually after a late frame so the actor does not jump over the missed movement.
      const budget = elapsed * (acceleratingSteering ? PEER_STEERING_CATCH_UP_RATE : CATCH_UP_RATE);
      const cursor = playbackTime ?? target;
      const time = cursor + Math.max(0, Math.min(budget, target - cursor));
      playbackTime = time;
      lastRenderAt = now;
      if (steeringChange && !steeringChange.turn && time >= steeringChange.serverTime) {
        steeringChange = undefined;
      }
      while (samples.length > 1 && samples[1].serverTime <= time) samples.shift();
      const position = positionAt(time, newest.pose && (time >= newest.serverTime ? Math.max(time, displayTime) : time));
      settling = time > newest.serverTime + COAST_SETTLE_AT_MS || (!!correction && !velocity && time >= newest.serverTime);
      if (correction) {
        const decay = Math.exp(-elapsed / (newest.pose && !newest.pose.moving ? PEER_STOP_CORRECTION_MS : 75));
        correction.x *= decay;
        correction.z *= decay;
        if (Math.hypot(correction.x, correction.z) < 0.002) correction = undefined;
      }
      const next = correction ? { x: position.x + correction.x, z: position.z + correction.z } : position;
      if (coasting && newest.pose && painted) {
        const dx = next.x - painted.x, dz = next.z - painted.z;
        const distance = Math.hypot(dx, dz);
        const limit = peerStepLimit * elapsed;
        if (distance > limit) {
          const step = { x: painted.x + dx * limit / distance, z: painted.z + dz * limit / distance };
          correction = { x: step.x - position.x, z: step.z - position.z };
          return painted = step;
        }
      }
      return painted = next;
    },
  };
}
