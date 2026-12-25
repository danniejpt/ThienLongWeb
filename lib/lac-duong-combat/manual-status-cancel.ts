import rules from "./manual-status-cancel.generated.json";
import type { CombatStatusDisplay } from "./model";

const removable = new Set(rules.ids);

export function canCancelPlayerStatus({ status, expiresAt }: CombatStatusDisplay, now: number) {
  return status.kind === "buff" && !status.hiddenFromHud && (expiresAt === null || expiresAt > now) &&
    (status.presentationId === undefined || removable.has(status.presentationId));
}
