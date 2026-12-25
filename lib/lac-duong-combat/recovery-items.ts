import type { CombatState } from "./model";

export type RecoveryItemDefinition = {
  id: number;
  name: string;
  resource: "hp" | "mp";
  icon: string;
  dose: number;
  capacity: number;
  price: number;
  level: number;
};

const RECOVERY_STOCK: readonly RecoveryItemDefinition[] = [
  { id: 31000000, name: "Kim Đan Hồ Lô", resource: "hp", icon: "Cloth2_4", dose: 2500, capacity: 500_000, price: 168, level: 10 },
  { id: 31000002, name: "Ngọc Dịch Tịnh Bình", resource: "mp", icon: "Cloth2_6", dose: 1000, capacity: 500_000, price: 160, level: 10 },
  { id: 31000001, name: "Tiên Đan Hồ Lô", resource: "hp", icon: "Cloth2_5", dose: 5000, capacity: 125_000, price: 200, level: 10 },
  { id: 31000003, name: "Tiên Lộ Tịnh Bình", resource: "mp", icon: "Cloth2_7", dose: 2000, capacity: 50_000, price: 200, level: 10 },
];

export const RECOVERY_ITEMS: ReadonlyMap<number, RecoveryItemDefinition> = new Map(
  RECOVERY_STOCK.map(item => [item.id, item]),
);
export const RECOVERY_ITEM_COOLDOWN_MS = 10_000;

export function recoveryCooldownKey(item: RecoveryItemDefinition): string {
  // SkillTemplate_V1 groups 84 and 85 each share a cooldown across both bottles of that resource.
  return item.resource === "hp" ? "item:84" : "item:85";
}

export function recoveryItemBlocker(state: CombatState, item: RecoveryItemDefinition): string | undefined {
  if (state.player.hp <= 0) return "Nhân vật đã gục.";
  if (state.mounted) return "Không thể dùng dược phẩm khi đang cưỡi thú.";
  if (state.flight) return "Đang khinh công.";
  if (state.statuses.player.some(({ status, expiresAt }) => (expiresAt === null || expiresAt > state.now) &&
    (status.disoriented || status.blocksSkillUse || status.actionLocks?.includes("action1")))) {
    return "Đang bị khống chế.";
  }
  if ((state.cooldowns[recoveryCooldownKey(item)] ?? 0) > state.now) return "Dược phẩm đang hồi.";
  const max = item.resource === "hp" ? state.player.maxHp : state.player.maxMp;
  if (state.player[item.resource] >= max) return item.resource === "hp" ? "Máu đầy" : "Khí đầy";
}
