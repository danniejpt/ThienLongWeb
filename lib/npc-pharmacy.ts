import catalog from "./npc-pharmacy-catalog.generated.json";
import resale from "./npc-resale-values.generated.json";
import type { CombatState, Elements } from "./lac-duong-combat/model";
import { FEAST_COOLDOWN_MS, FEAST_GUESTS, PROVISION_LEVEL, PROVISION_STACK, PROVISIONS, provisionText, SECRET_MEDICINE_GROUP, weakerProvision, type Provision } from "./secret-provisions";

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
  effect: MedicineEffect | { kind: "provision"; provision: Provision };
};
export type PharmacyMedicine = NpcMedicine & { effect: MedicineEffect };

export const NPC_PHARMACY_ASSETS = "/assets/lac-duong-local/npc-pharmacy/";
export const NPC_PHARMACY_STOCK = catalog.items as readonly PharmacyMedicine[];
export const NPC_PHARMACY_MENU = catalog.npc;
export const NPC_SHOP_BUYBACK_SLOTS = 5;
export const NPC_SHOP_MAX_PURCHASE = 20;
export const ELEMENTAL_MEDICINE_GROUP = "elementalMedicine";

/** Secret food and medicine. No NPC trades in them. */
export const SECRET_PROVISIONS: readonly NpcMedicine[] = PROVISIONS.map(provision => {
  const { id, name, icon, food, seconds, grade, knb, feast } = provision;
  const cooldownMs = feast ? FEAST_COOLDOWN_MS : food ? 10_000 : 60_000;
  const lasting = food ? `${seconds / 60} phút, chết cũng không mất` : `${seconds} giây`;
  return { id, name, icon, type: food ? "Món ăn bí chế" : "Dược phẩm bí chế", price: 0, sellPrice: 0, maxStack: PROVISION_STACK, level: PROVISION_LEVEL,
    // Food shares its cooldown with the potions of the pharmacy.
    cooldownGroup: feast ? 119 : food ? 77 : 179, cooldownMs, effect: { kind: "provision", provision },
    description: `#G${provisionText(provision, provision.power)}#W, duy trì ${lasting}.${feast ? ` Bày ngoài thành, tối đa ${FEAST_GUESTS} người cùng bang ở gần cùng ăn.` : ""}#rBậc ${grade}. ${food ? "Mỗi lúc chỉ một món ăn bí chế có hiệu lực."
      : "Mỗi lúc chỉ một dược phẩm bí chế có hiệu lực."}#rHồi chiêu ${cooldownMs / 1_000} giây.${knb ? "" : " Chỉ rơi từ boss và sự kiện."}#r#c00FF00 (Nhấn chuột phải sử dụng)` };
});
const medicineById = new Map<number, NpcMedicine>([...NPC_PHARMACY_STOCK, ...SECRET_PROVISIONS].map(item => [item.id, item]));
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
  const { effect } = item;
  if (effect.kind === "provision" && statuses.some(({ status }) => status.group === SECRET_MEDICINE_GROUP && weakerProvision(effect.provision, status.id))) {
    return "Dược phẩm cùng loại mạnh hơn đang có hiệu lực.";
  }
  if (effect.kind === "element" && statuses.some(({ status }) => status.group === ELEMENTAL_MEDICINE_GROUP)) {
    return "Chỉ dùng được một loại thuốc tăng thuộc tính công cùng lúc.";
  }
  if ((combat.cooldowns[medicineCooldownKey(item)] ?? 0) > combat.now) return "Dược phẩm đang hồi.";
}
