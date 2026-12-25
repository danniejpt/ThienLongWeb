import type { ArenaPoint, CombatCatalog, CombatEffect, CombatState } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS, recoveryItemBlocker } from "@/lib/lac-duong-combat/recovery-items";
import { getRecoveryItem, type EquipmentState } from "./equipment-state";

export type RecoveryResource = "hp" | "mp";
export type AutoRecoveryRule = { below: number; itemId: number | null };

export type AutoRongVietSettings = {
  enabled: boolean;
  hp: AutoRecoveryRule;
  mp: AutoRecoveryRule;
  attack: boolean;
  skills: (number | null)[];
  loot: boolean;
};

export const INITIAL_AUTO_SETTINGS: AutoRongVietSettings = {
  enabled: false,
  hp: { below: 50, itemId: null },
  mp: { below: 30, itemId: null },
  attack: true,
  skills: [null, null, null],
  loot: true,
};

export function autoRecoveryOptions(equipment: EquipmentState, resource: RecoveryResource) {
  return Array.from(RECOVERY_ITEMS.values()).filter(item => item.resource === resource &&
    equipment.character.level >= item.level && (getRecoveryItem(equipment, item.id)?.remaining ?? 0) > 0);
}

export function autoRecoveryItem(state: CombatState, equipment: EquipmentState, settings: AutoRongVietSettings) {
  for (const resource of ["hp", "mp"] as const) {
    const rule = settings[resource];
    const max = resource === "hp" ? state.player.maxHp : state.player.maxMp;
    if (max <= 0 || state.player[resource] * 100 >= max * rule.below) continue;
    const available = autoRecoveryOptions(equipment, resource);
    const item = available.find(item => (rule.itemId === null || rule.itemId === item.id) &&
      !recoveryItemBlocker(state, item));
    if (item) return item.id;
  }
}

export function autoAttackOptions(catalog: CombatCatalog, schoolId: number | null) {
  const school = catalog.schools.find(entry => entry.id === schoolId);
  if (!school) return [];
  const hitsEnemy = (effect: CombatEffect) => effect.kind === "damage" && effect.recipient === "dummy";
  return [...(catalog.basicSkills ?? []), ...school.skills].filter(skill =>
    !skill.passive && skill.support === "supported" && skill.target === "dummy" && !skill.targetRule &&
    !skill.trap && !skill.area && !skill.approach && !skill.combo && !skill.mobility && !skill.teleport &&
    (skill.effects.some(hitsEnemy) || skill.tickEffects.some(hitsEnemy)));
}

export function shouldCheckAuto(now: number, lastCheckAt: number, recoveryUntil: number) {
  return now >= lastCheckAt + 180 || (recoveryUntil > lastCheckAt && recoveryUntil <= now);
}

// Distances here use map coordinates, like the encounter and combat engine.
export const AUTO_SCAN_RANGE = 18;

export function nearbyAutoTargets<T extends { position: ArenaPoint }>(source: Iterable<T>, player: ArenaPoint) {
  return Array.from(source, target => ({
    target,
    distance: Math.hypot(target.position.x - player.x, target.position.z - player.z),
  })).filter(({ distance }) => distance <= AUTO_SCAN_RANGE)
    .sort((left, right) => left.distance - right.distance);
}
