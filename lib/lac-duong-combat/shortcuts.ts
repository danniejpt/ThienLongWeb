import { getDefaultAttackSkill } from "./catalog";
import { findCombatSkill, SHORTCUT_KEYS, type CombatCatalog, type CombatEffect, type CombatSchool, type CombatSkill, type ShortcutSlots } from "./model";
import { RECOVERY_ITEMS } from "./recovery-items";

export const EMPTY_SHORTCUTS: ShortcutSlots = SHORTCUT_KEYS.map(() => null);
export const BASIC_SHORTCUT_PROFILE = -1;
export const RECOVERY_ITEM_MIME = "application/x-lac-duong-recovery-item";

export function canAssignShortcut(skill: CombatSkill): boolean {
  return !skill.passive && !skill.mobility;
}

export function canBindShortcut(catalog: CombatCatalog, schoolId: number | null, id: number): boolean {
  if (RECOVERY_ITEMS.has(id)) return true;
  const skill = findCombatSkill(catalog, schoolId, id);
  return !!skill && canAssignShortcut(skill);
}

const restores = (effect: CombatEffect): boolean => effect.kind === "sequence" ? effect.effects.some(restores)
  : effect.kind === "heal" || effect.kind === "revive" || effect.kind === "cleanse";

function shortcutPriority(skill: CombatSkill, defaultId: number | undefined): number {
  if (skill.id === defaultId) return 0;
  if (skill.npcOnly) return 4;
  if (skill.startsCombat || skill.trap) return 1;
  return [...skill.effects, ...skill.tickEffects].some(restores) ? 2 : 3;
}

/** Fills empty slots only. A school has more skills than slots, so the least pressing ones are left out. */
export function fillShortcuts(school: CombatSchool, current: ShortcutSlots = EMPTY_SHORTCUTS): ShortcutSlots {
  const defaultId = getDefaultAttackSkill(school)?.id;
  const waiting = school.skills
    .filter(skill => canAssignShortcut(skill) && skill.support !== "unavailable" && !current.includes(skill.id))
    .sort((left, right) => shortcutPriority(left, defaultId) - shortcutPriority(right, defaultId));
  return EMPTY_SHORTCUTS.map((_, index) => current[index] ?? waiting.shift()?.id ?? null);
}

export function keyboardSlot(event: Pick<KeyboardEvent, "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">): number | null {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return null;

  if (event.altKey) {
    const digit = /^Digit([0-9])$/.exec(event.code);
    if (!digit) return null;
    return 10 + ((Number(digit[1]) + 9) % 10);
  }

  const fn = /^F([1-9]|10)$/.exec(event.code);
  return fn ? Number(fn[1]) - 1 : null;
}

export function readShortcutBindings(raw: string | null, catalog: CombatCatalog): Record<number, ShortcutSlots> {
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};

    const profiles: Record<number, ShortcutSlots> = {};
    for (const schoolId of [null, ...catalog.schools.map(school => school.id)]) {
      const profile = schoolId ?? BASIC_SHORTCUT_PROFILE;
      const slotData = (parsed as Record<string, unknown>)[profile];
      if (!Array.isArray(slotData)) continue;

      profiles[profile] = EMPTY_SHORTCUTS.map((_, index) => {
        const id: unknown = slotData[index];
        return typeof id === "number" && canBindShortcut(catalog, schoolId, id) ? id : null;
      });
    }
    return profiles;
  } catch {
    return {};
  }
}
