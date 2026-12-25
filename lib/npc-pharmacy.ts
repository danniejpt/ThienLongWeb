import catalog from "./npc-pharmacy-catalog.generated.json";
import resale from "./npc-resale-values.generated.json";
import type { CombatState, Elements } from "./lac-duong-combat/model";

type MedicineEffect = {
  kind: "element";
  element: Elements;
  amount: number;
  durationMs: number;
  impactId: number;
  presentationId: number;
  icon: string;
};

export type NpcMedicine = {
  id: number;
  name: string;
  description: string;
  type: string;
  icon: string;
  price: number;
  sellPrice: number;
  maxStack: number;
  level: number;
  cooldownMs: number;
  cooldownGroup: number;
  effect: MedicineEffect;
};

export const NPC_PHARMACY_ASSETS = "/assets/lac-duong-local/npc-pharmacy/";
export const NPC_PHARMACY_STOCK = catalog.items as readonly NpcMedicine[];
export const NPC_PHARMACY_MENU = catalog.npc;
export const NPC_SHOP_BUYBACK_SLOTS = 5;
export const NPC_SHOP_MAX_PURCHASE = 20;
export const ELEMENTAL_MEDICINE_GROUP = "elementalMedicine";

const medicineById = new Map(NPC_PHARMACY_STOCK.map(item => [item.id, item]));
const nativeResale: Readonly<Record<number, number>> = resale.copper;

export function npcMedicine(id: number) {
  return medicineById.get(id);
}

export function npcResalePrice(id: number) {
  return medicineById.get(id)?.sellPrice ?? nativeResale[id] ?? 0;
}

export function medicineCooldownKey(item: NpcMedicine) {
  return "medicine:" + item.cooldownGroup;
}

export function medicineBlocker(combat: CombatState, item: NpcMedicine) {
  if (combat.player.hp <= 0) return "Nhân vật đã gục.";
  if (combat.flight) return "Đang khinh công.";
  const statuses = combat.statuses.player.filter(({ expiresAt }) => expiresAt === null || expiresAt > combat.now);
  if (statuses.some(({ status }) => status.disoriented || status.blocksSkillUse || status.actionLocks?.includes("action1"))) {
    return "Đang bị khống chế.";
  }
  if (statuses.some(({ status }) => status.group === ELEMENTAL_MEDICINE_GROUP)) {
    return "Chỉ dùng được một loại thuốc tăng thuộc tính công cùng lúc.";
  }
  if ((combat.cooldowns[medicineCooldownKey(item)] ?? 0) > combat.now) return "Dược phẩm đang hồi.";
}
