import { findCombatSkill, SHORTCUT_KEYS, type CombatCatalog, type CombatSkill, type ShortcutSlots } from "./model";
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
