import type { ArenaPoint } from "../lac-duong-combat/model";
import type { SongshanMob } from "../lac-duong-combat/songshan";
import { MOB_MOTION_SCALE, type MobMotion } from "./protocol";

const NEAR_RANGE = 32;
const DISTANT_SAMPLE_MS = 100;
const encode = (value: number) => Math.round(value * MOB_MOTION_SCALE);

export function createMobMotion(mobs: readonly SongshanMob[], snapshotTime: number) {
  const slots = new Map<string, number>();
  const sent = mobs.map((mob, slot) => {
    slots.set(mob.id, slot);
    return { x: encode(mob.position.x), z: encode(mob.position.z), heading: encode(mob.heading),
      phase: mob.phase, phaseAt: mob.phaseAt, serverTime: snapshotTime };
  });

  return {
    diff(active: readonly MobMotion[], position: ArenaPoint, serverTime: number, selected?: string) {
      const moves: MobMotion<number>[] = [];
      for (const [id, x, z, heading, phase, phaseAt] of active) {
        const slot = slots.get(id);
        if (slot === undefined) continue;
        const before = sent[slot];
        const phaseChanged = phase !== undefined && (phase !== before.phase || phaseAt !== before.phaseAt);
        const px = encode(x), pz = encode(z), facing = encode(heading);
        if (phaseChanged) {
          moves.push([slot, px, pz, facing, phase, phaseAt]);
        } else if (px !== before.x || pz !== before.z || facing !== before.heading) {
          const dx = x - position.x, dz = z - position.z;
          if (id === selected || dx * dx + dz * dz <= NEAR_RANGE ** 2 || serverTime >= before.serverTime + DISTANT_SAMPLE_MS) {
            moves.push([slot, px, pz, facing]);
          }
        }
      }
      return moves;
    },
    record(moves: readonly MobMotion<number>[], serverTime: number) {
      for (const [slot, x, z, heading, phase, phaseAt] of moves) {
        const before = sent[slot];
        before.x = x;
        before.z = z;
        before.heading = heading;
        before.phase = phase ?? before.phase;
        before.phaseAt = phaseAt ?? before.phaseAt;
        before.serverTime = serverTime;
      }
    },
  };
}
