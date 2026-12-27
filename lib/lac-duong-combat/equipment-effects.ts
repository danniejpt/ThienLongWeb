import type { CombatEffect, CombatStatus } from "./model";

/** What a worn item may set off when the wearer damages an enemy. */
export interface EquipmentEffect {
  name: string;
  description: string;
  chancePercent: number;
  effects: readonly CombatEffect[];
}

const icon = (name: string) => `/assets/lac-duong-local/combat/icons/${name}.png`;

function lasting(status: CombatStatus): CombatEffect {
  return { kind: "status", recipient: status.kind === "buff" ? "player" : "dummy", status };
}

/** Trùng Lâu locks skills and movement, and nothing can cleanse it. */
function seal(id: number, label: string, seconds: number, group: string, exclusiveGroup: number, presentationId: number, iconName: string) {
  return lasting({ id, label, presentationId, iconUrl: icon(iconName), clientDescription: `${label}: Không thể di chuyển và ra chiêu, không thể giải.`,
    kind: "debuff", durationMs: seconds * 1_000, group, collections: [group, "60", "88", "143"], exclusiveGroup, priority: 1000,
    dispellable: false, actionLocks: ["action1", "action2"], moveLocked: true });
}

const buff = (id: number, label: string, description: string, iconName: string, exclusiveGroup: number, statChanges: CombatStatus["statChanges"]) =>
  lasting({ id, label, iconUrl: icon(iconName), clientDescription: `${label}: ${description}`, kind: "buff", durationMs: 10_000,
    exclusiveGroup, priority: 90, statChanges });
const weaken = (id: number, label: string, description: string, iconName: string, presentationId: number | undefined, exclusiveGroup: number,
  priority: number, statChanges: CombatStatus["statChanges"]) =>
  lasting({ id, label, presentationId, iconUrl: icon(iconName), clientDescription: `${label}: ${description}`, kind: "debuff", durationMs: 10_000,
    exclusiveGroup, priority, statChanges });
const strike: CombatEffect = { kind: "damage", recipient: "dummy", flat: 172, flatOnly: true, schoolImpact: true, noCritical: true };

const lifesteal = (name: string): EquipmentEffect => ({
  name, chancePercent: 20, description: "gây thêm 200 sát thương và hút lại thành Huyết",
  effects: [{ kind: "damage", recipient: "dummy", flat: 200, flatOnly: true, schoolImpact: true, healthTransferPercent: 100 }],
});

/** Keyed by the item that carries the effect. Numbers and status IDs come from the original game's EquipBase and StandardImpact tables. */
export const EQUIPMENT_EFFECTS: Readonly<Record<number, EquipmentEffect>> = {
  10300004: { name: "Dung Kim Lạc Nhật", chancePercent: 18,
    description: "gây thêm 172 sát thương; trong 10 giây tăng 477 ngoại công bản thân, giảm 477 ngoại phòng đối thủ",
    effects: [buff(9049, "Phấn Lực", "Tăng ngoại công", "Buff2_12", 650, { attack: { external: 477 } }), strike,
      weaken(9099, "Phá Trán", "Giảm ngoại phòng", "Buff1_4", 28, 28, 85, { defense: { external: -477 } })] },
  10302004: { name: "Thu Thủy Vô Ngấn", chancePercent: 18,
    description: "gây thêm 172 sát thương; trong 10 giây tăng 477 nội công bản thân, giảm 477 nội phòng đối thủ",
    effects: [buff(9059, "Súc Lực", "Tăng nội công", "Buff2_13", 651, { attack: { internal: 477 } }), strike,
      weaken(9109, "Phá Trán", "Giảm nội phòng", "Buff1_4", undefined, 148, 85, { defense: { internal: -477 } })] },
  10304004: { name: "Vạn Hác Tùng Phong", chancePercent: 18,
    description: "gây thêm 172 sát thương; trong 10 giây tăng 532 chính xác bản thân, giảm 177 né tránh đối thủ",
    effects: [buff(9079, "Tinh Diệu", "Tăng chính xác", "Buff2_8", 653, { accuracy: 532 }), strike,
      weaken(9129, "Cương Ngạnh", "Giảm né tránh", "Buff1_5", undefined, 98, 90, { evasion: -177 })] },
  10305004: { name: "Bích Hải Ngân Đào", chancePercent: 18,
    description: "gây thêm 172 sát thương; trong 10 giây tăng 4 hội công bản thân, giảm 4 hội thủ đối thủ",
    effects: [buff(9069, "Tuyệt Diệu", "Tăng hội công", "Buff2_10", 652, { critical: 4 }), strike,
      weaken(9119, "Phá Trán", "Giảm hội thủ", "Buff1_3", undefined, 1011, 90, { criticalDefense: -4 })] },
  10300100: lifesteal("Đại Hạ Long Tước"),
  10301100: lifesteal("Đại Tần Phong Đích"),
  10301200: lifesteal("Đại Đường Côn Nhạc"),
  10302100: lifesteal("Đại Thương Trần Ảnh"),
  10303100: lifesteal("Đại Chu Lam Dạ"),
  10303200: lifesteal("Đại Tấn Tinh Ngân"),
  10304100: lifesteal("Đại Tống Quân Sầm"),
  10305100: lifesteal("Đại Hán Hoằng Cương"),
  10305200: { name: "Đại Tùy Ngưng Sương", chancePercent: 30, description: "giảm 40% tốc độ di chuyển của đối thủ trong 15 giây",
    effects: [lasting({ id: 9186, label: "Giảm tốc", presentationId: 23, iconUrl: icon("Buff1_1"), clientDescription: "Giảm tốc: Tốc độ di chuyển giảm 40%",
      kind: "debuff", durationMs: 15_000, exclusiveGroup: 23, priority: 112, movementSpeedPercent: -40 })] },
  10422016: { name: "Trùng Lâu Vọng Nguyệt", chancePercent: 2, description: "phong huyệt đối thủ 15 giây, không thể giải",
    effects: [seal(5954, "Phong huyệt", 15, "40", 13, 464, "Buff0_9")] },
  10423024: { name: "Trùng Lâu Nghịch Thiên", chancePercent: 2, description: "tê liệt đối thủ 15 giây, không thể giải",
    effects: [seal(5955, "Tê liệt", 15, "47", 14, 465, "Buff6_13")] },
  10423025: { name: "Chân Trùng Lâu", chancePercent: 3, description: "tê liệt đối thủ 20 giây, không thể giải",
    effects: [seal(5966, "Tê liệt", 20, "47", 55, 465, "Buff6_13")] },
};
