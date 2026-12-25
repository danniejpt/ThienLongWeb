import { DUMMY_POSITION, type ArenaPoint, type AppliedStatus, type CombatEffect } from "./model";

export interface TrapPlacement {
  kind: "place";
  limit: number;
  subtype: number;
  lifetimeMs: number;
  intervalMs: number;
  triggerRadius: number;
  effectRadius: number;
  targetCap?: number;
  activationCount: number;
  triggerOnExpiry: boolean;
  effects: CombatEffect[];
  defensive?: CombatEffect;
  offensive?: CombatEffect;
}

export interface TrapDetonation {
  kind: "detonate";
  subtype: number;
  range: number;
}

export interface ActiveTrap {
  id: number;
  skillId: number;
  position: ArenaPoint;
  placement: TrapPlacement;
  expiresAt: number;
  nextCheckAt: number;
  activationsLeft: number;
  effects: CombatEffect[];
  opponentMastery?: number;
}

interface TrapSourceRow {
  subtype: number;
  lifetimeMs: number;
  intervalMs: number;
  triggerRadius: number;
  effectRadius: number;
  targetCap: number;
  activationCount: number;
  triggerOnExpiry: boolean;
  effects: number[];
  defensive: { id: number; chancePercent: number };
  offensive: { id: number; chancePercent: number };
}

export const trapSourceRows: Record<number, TrapSourceRow> = {
  116: {
    subtype: 1, lifetimeMs: 30_000, intervalMs: 500, triggerRadius: 2, effectRadius: 3, targetCap: 3,
    activationCount: 1, triggerOnExpiry: false, effects: [17174],
    defensive: { id: 2572, chancePercent: 50 }, offensive: { id: 17184, chancePercent: 100 },
  },
  416: {
    subtype: 2, lifetimeMs: 30_000, intervalMs: 500, triggerRadius: 0, effectRadius: 4, targetCap: 6,
    activationCount: 1, triggerOnExpiry: true, effects: [17244, 2683],
    defensive: { id: 2572, chancePercent: 50 }, offensive: { id: 17184, chancePercent: 100 },
  },
  816: {
    subtype: 3, lifetimeMs: 10_000, intervalMs: 500, triggerRadius: 0, effectRadius: 6, targetCap: 6,
    activationCount: 1, triggerOnExpiry: true, effects: [17364, 2684],
    defensive: { id: 2572, chancePercent: 50 }, offensive: { id: 17184, chancePercent: 100 },
  },
  366: {
    subtype: 4, lifetimeMs: 30_000, intervalMs: 2_000, triggerRadius: 15, effectRadius: 15, targetCap: 4,
    activationCount: 15, triggerOnExpiry: false, effects: [29967],
    defensive: { id: 2572, chancePercent: 10 }, offensive: { id: 17184, chancePercent: 100 },
  },
};

export function placeTrap(
  placement: TrapPlacement, id: number, skillId: number, position: ArenaPoint, now: number, statuses: AppliedStatus[],
): ActiveTrap {
  const hasCollection = (id: string) => statuses.some(({ status }) => status.collections?.includes(id));
  const extra = hasCollection("35") ? placement.defensive : hasCollection("36") ? placement.offensive : undefined;
  return {
    id, skillId, placement, position: { ...position }, expiresAt: now + placement.lifetimeMs,
    nextCheckAt: placement.triggerRadius > 0 ? now + placement.intervalMs : Infinity,
    activationsLeft: placement.activationCount,
    effects: extra ? [...placement.effects, extra] : placement.effects,
  };
}

export function trapTargetInRadius(trap: ActiveTrap, radius: number) {
  return Math.hypot(trap.position.x - DUMMY_POSITION.x, trap.position.z - DUMMY_POSITION.z) <= radius;
}

export function stepTrap(trap: ActiveTrap, now: number, targetInRadius = trapTargetInRadius) {
  const expires = trap.expiresAt <= now;
  const checks = trap.nextCheckAt <= now;
  const triggers = (checks && targetInRadius(trap, trap.placement.triggerRadius)) ||
    (expires && trap.placement.triggerOnExpiry);
  const activationsLeft = trap.activationsLeft - (triggers ? 1 : 0);
  if (expires || activationsLeft <= 0) return { triggers, next: null };
  return {
    triggers,
    next: checks ? { ...trap, activationsLeft, nextCheckAt: now + trap.placement.intervalMs } : trap,
  };
}

export function canDetonateTrap(trap: ActiveTrap, rule: TrapDetonation, position: ArenaPoint) {
  return trap.opponentMastery === undefined && trap.placement.subtype === rule.subtype &&
    Math.hypot(trap.position.x - position.x, trap.position.z - position.z) <= rule.range;
}
