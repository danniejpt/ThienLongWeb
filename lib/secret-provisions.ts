import type { CombatStatus, DamageChannel, Elements } from "./lac-duong-combat/model";
import { schoolAttributeRates } from "./lac-duong-combat/school-attributes";

/** What one item does, in the numbers its text shows. */
export type ProvisionPower = {
  hp?: number; hpPercent?: number; accuracy?: number; evasion?: number; critical?: number; criticalDefense?: number;
  attack?: number; attackPercent?: number; penetration?: number; floor?: number; elementGuardPercent?: number; guardPercent?: number;
  speedPercent?: number; hitRate?: number; dodgeRate?: number; criticalRate?: number; criticalDamagePercent?: number; damagePercent?: number; attributes?: number;
};
export type Provision = {
  id: number; name: string; icon: string; food: boolean; grade: number; seconds: number; element?: Elements; power: ProvisionPower;
  /** The game's own price. Without one it only drops. */
  knb?: number;
  statusId: number;
  /** Feeds members of the same guild nearby. */
  feast?: true;
};

export const PROVISION_LEVEL = 50;
export const PROVISION_STACK = 250;
export const SECRET_FOOD_GROUP = "secretFood";
export const SECRET_MEDICINE_GROUP = "secretMedicine";
const FOOD_MINUTES = 60;
/** The one who sets the feast counts too. The original names the number of guests; the distance is ours, nội suy. */
export const FEAST_GUESTS = 30;
export const FEAST_RANGE = 10;
export const FEAST_COOLDOWN_MS = 20_000;
/** Better grades than these are not sold. */
const SOLD_GRADES = { food: 7, medicine: 6 };
const KNB_PER_GRADE = { food: 5, medicine: 2 };

type Row = readonly [id: number, statusId: number, grade: number, name: string, icon: string, power: ProvisionPower, element?: Elements, seconds?: number];
// Numbers, grades and cooldowns come from CommonItem.txt and SkillData_V1.txt of the original game. The pictures are close ones from older sheets.
const MEDICINES: readonly Row[] = [
  [30007012, 334418, 1, "Kiện Hành Tán", "Medicine1_2", { speedPercent: 25 }, undefined, 8],
  [30007013, 334419, 2, "Tồi Hàn Đan", "Medicine4_2", { floor: 5 }, "ice"],
  [30007014, 334420, 2, "Luyện Diễm Đan", "Medicine2_8", { floor: 5 }, "fire"],
  [30007015, 334421, 2, "Huyền Minh Tán", "Medicine2_9", { floor: 5 }, "mystic"],
  [30007016, 334422, 2, "Độc Sương Hoàn", "Medicine3_9", { floor: 5 }, "poison"],
  [30007017, 334423, 3, "Minh Mục Đan", "Medicine2_3", { hitRate: 8 }],
  [30007018, 334424, 3, "Dật Thân Tán", "Medicine2_14", { dodgeRate: 8 }],
  [30007021, 334427, 4, "Thập Toàn Diệu Dược", "Medicine2_1", { attributes: 50 }],
  [30007022, 334428, 5, "Minh Ngộ Đan", "Medicine2_7", { criticalRate: 8 }],
  [30007023, 334429, 5, "Đoạn Vân Tán", "Medicine1_3", { criticalDamagePercent: 15 }],
  [30007024, 334430, 6, "Thượng Phẩm Tồi Hàn Đan", "Medicine3_15", { floor: 10 }, "ice"],
  [30007025, 334431, 6, "Thượng Phẩm Luyện Diễm Đan", "Medicine3_4", { floor: 10 }, "fire"],
  [30007026, 334432, 6, "Thượng Phẩm Huyền Minh Tán", "Medicine3_8", { floor: 10 }, "mystic"],
  [30007027, 334433, 6, "Thượng Phẩm Độc Sương Hoàn", "Medicine3_1", { floor: 10 }, "poison"],
  [30007031, 334437, 8, "Ngưng Thần Hoàn", "Medicine4_1", { hitRate: 15 }],
  [30007032, 334438, 8, "Thần Hành Tán", "Medicine3_7", { dodgeRate: 15 }],
  [30007033, 334439, 8, "Quyết Tâm Đan", "Medicine4_5", { criticalRate: 15 }],
  [30007034, 334440, 8, "Phá Nhạc Tán", "Medicine2_16", { criticalDamagePercent: 30 }],
  [30007035, 334441, 9, "Cực Phẩm Tồi Hàn Đan", "Medicine4_10", { floor: 20 }, "ice"],
  [30007036, 334442, 9, "Cực Phẩm Luyện Diễm Đan", "Medicine4_11", { floor: 20 }, "fire"],
  [30007037, 334443, 9, "Cực Phẩm Huyền Minh Tán", "Medicine4_9", { floor: 20 }, "mystic"],
  [30007038, 334444, 9, "Cực Phẩm Độc Sương Hoàn", "Medicine4_12", { floor: 20 }, "poison"],
];
const FOODS: readonly Row[] = [
  [30103091, 333443, 1, "Thịt Xào Mộc Tu", "Food2_10", { hp: 3575 }],
  [30103092, 333444, 2, "Cà Tím Thịt Băm", "Food3_1", { accuracy: 816 }],
  [30103093, 333445, 2, "Há Cảo Thủy Tinh", "Food_8", { critical: 11 }],
  [30103094, 333446, 3, "Giăm Bông Cần Tây", "Food3_10", { hp: 3860, evasion: 255 }],
  [30103095, 333447, 3, "Sò Trắng Xào Hành", "Food_3", { hp: 3860, criticalDefense: 10 }],
  [30103098, 333450, 4, "Thịt Hấp Tương", "Food3_12", { hp: 6088 }],
  [30103099, 333451, 5, "Bánh Đậu Xanh Ướp Lạnh", "Food_1", { attackPercent: 1, attack: 60 }, "ice"],
  [30103100, 333452, 5, "Cá Chép Rồng Kho", "Food_12", { attackPercent: 1, attack: 60 }, "fire"],
  [30103101, 333453, 5, "Canh Hải Sản Hạt Sen", "Food_7", { attackPercent: 1, attack: 60 }, "mystic"],
  [30103102, 333454, 5, "Nấm Sợi Xào Song Tiêu", "Food_2", { attackPercent: 1, attack: 60 }, "poison"],
  [30103103, 333455, 6, "Tôm Nõn Ngọc Đới", "Food_13", { hp: 6575, evasion: 412 }],
  [30103104, 333456, 6, "Sườn Heo Chua Ngọt", "Food3_13", { hp: 6575, criticalDefense: 15 }],
  [30103107, 333459, 7, "Gà Hầm Hạt Dẻ", "Food_11", { hp: 9030 }],
  [30103108, 333460, 8, "Bánh Sữa Quế Hương", "Food3_6", { attackPercent: 2, attack: 80, critical: 15 }, "ice"],
  [30103109, 333461, 8, "Dạ Dày Xào Dầu Đỏ", "Food3_11", { attackPercent: 2, attack: 80, critical: 15 }, "fire"],
  [30103110, 333462, 8, "Canh Trân Châu Ngũ Bảo", "Food2_6", { attackPercent: 2, attack: 80, critical: 15 }, "mystic"],
  [30103111, 333463, 8, "Canh Tùng Nhung Ngũ Nấm", "Food2_5", { attackPercent: 2, attack: 80, critical: 15 }, "poison"],
  [30103113, 333465, 9, "Canh Nhân Sâm Quế Chi", "Food3_7", { hpPercent: 5, elementGuardPercent: 5 }, "ice"],
  [30103114, 333466, 9, "Canh Vịt Thanh La", "Food3_4", { hpPercent: 5, elementGuardPercent: 5 }, "fire"],
  [30103115, 333467, 9, "Canh Sò Rong Biển", "Food_5", { hpPercent: 5, elementGuardPercent: 5 }, "mystic"],
  [30103116, 333468, 9, "Nấm Hoàng Ti Xào Chay", "Food2_3", { hpPercent: 5, elementGuardPercent: 5 }, "poison"],
  [30103118, 333470, 10, "Chè Ngân Nhĩ Đường Phèn", "Food3_15", { attackPercent: 3, attack: 100, critical: 20, penetration: 50 }, "ice"],
  [30103119, 333471, 10, "Thịt Mai Hoa Nướng", "Food3_14", { attackPercent: 3, attack: 100, critical: 20, penetration: 50 }, "fire"],
  [30103120, 333472, 10, "Canh Phỉ Thúy Bạch Ngọc", "Food_9", { attackPercent: 3, attack: 100, critical: 20, penetration: 50 }, "mystic"],
  [30103121, 333473, 10, "Rượu Hồng Sâm Mật Rắn", "Medicine2_12", { attackPercent: 3, attack: 100, critical: 20, penetration: 50 }, "poison"],
  [30103122, 333474, 10, "Kim Thang Phật Nhảy Tường", "Food3_5", { hpPercent: 8, guardPercent: 8 }],
];

const FEASTS: readonly Row[] = [
  [38003070, 38003070, 8, "Yến Tiệc Sâm Sí Ngọc Khoái", "Food_4", { damagePercent: 5, criticalRate: 2 }],
  [38003071, 38003071, 9, "Yến Tiệc Dê Bò Nướng", "Food2_4", { hpPercent: 5, guardPercent: 5 }],
];

function provision(food: boolean) {
  const kind = food ? "food" as const : "medicine" as const;
  return ([id, statusId, grade, name, icon, power, element, seconds = food ? FOOD_MINUTES * 60 : 20]: Row): Provision => ({
    id, statusId, grade, name, icon, power, food, seconds, ...(element && { element }), ...(grade <= SOLD_GRADES[kind] && { knb: KNB_PER_GRADE[kind] * grade }) });
}
export const PROVISIONS: readonly Provision[] = [...MEDICINES.map(provision(false)), ...FOODS.map(provision(true)),
  ...FEASTS.map(row => ({ ...provision(true)(row), feast: true as const }))];

const ELEMENT_NAMES: Readonly<Record<Elements, string>> = { ice: "Băng", fire: "Hỏa", mystic: "Huyền", poison: "Độc" };
const POWER_TEXT: Readonly<Record<keyof ProvisionPower, (value: string, element: string) => string>> = {
  hp: v => `Huyết tối đa +${v}`, hpPercent: v => `Huyết tối đa +${v}%`, accuracy: v => `Chính xác +${v}`, evasion: v => `Né tránh +${v}`,
  critical: v => `Hội tâm công +${v}`, criticalDefense: v => `Hội tâm phòng +${v}`, attackPercent: (v, e) => `${e} công +${v}%`, attack: (v, e) => `${e} công +${v}`,
  penetration: (v, e) => `Giảm kháng ${e} +${v}`, floor: (v, e) => `Giới hạn giảm kháng ${e} thêm ${v}`, elementGuardPercent: (v, e) => `Sát thương ${e} phải nhận giảm ${v}%`,
  guardPercent: v => `Sát thương phải nhận giảm ${v}%`, speedPercent: v => `Tốc độ di chuyển +${v}%`, hitRate: v => `Tỷ lệ đánh trúng +${v}%`, dodgeRate: v => `Tỷ lệ né tránh +${v}%`,
  criticalRate: v => `Tỷ lệ hội tâm +${v}%`, criticalDamagePercent: v => `Sát thương hội tâm +${v}%`, damagePercent: v => `Sát thương gây ra +${v}%`, attributes: v => `Mọi thuộc tính +${v}`,
};
export function provisionText({ element }: Pick<Provision, "element">, power: ProvisionPower) {
  return Object.entries(power).map(([key, value]) => POWER_TEXT[key as keyof ProvisionPower](value.toLocaleString("vi-VN"), element ? ELEMENT_NAMES[element] : "")).join(", ");
}

const PERCENTS: ReadonlySet<string> = new Set(["damagePercent", "criticalRate", "hpPercent", "attackPercent", "elementGuardPercent", "guardPercent"]);
/** Sinh Tân makes food stronger. Points stay whole. */
export function strongerFood(power: ProvisionPower, percent: number): ProvisionPower {
  return Object.fromEntries(Object.entries(power).map(([key, value]) => {
    const strong = value * (100 + percent) / 100;
    return [key, PERCENTS.has(key) ? Number(strong.toFixed(3)) : Math.round(strong)];
  }));
}

const NONE = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
/** Engraving features that raise a chance in the same way: critical, hit and dodge. */
const CRITICAL_RATE = 17, HIT_RATE = 18, DODGE_RATE = 26;

export function provisionStatus(item: Provision, schoolId: number | null, features: Readonly<Record<number, number>> | undefined, iconUrl: string): CombatStatus {
  const { element, food } = item;
  const power = food ? strongerFood(item.power, features?.[7] ?? 0) : item.power;
  const seconds = item.seconds + (!food && item.seconds === 20 ? features?.[8] ?? 0 : 0);
  const all = power.attributes ?? 0;
  const [hp, mp, external, internal, externalDefense, internalDefense, accuracy, evasion, critical, criticalDefense] =
    (schoolAttributeRates[schoolId ?? -1] ?? [5500, 2900, 507, 507, 507, 507, 750, 250, 5, 5]).map(rate => Math.round(all * rate / 100));
  const rates = Object.fromEntries([[CRITICAL_RATE, power.criticalRate], [HIT_RATE, power.hitRate], [DODGE_RATE, power.dodgeRate]].flatMap(([feature, value]) =>
    value ? [[feature, value]] : [])) as Record<number, number>;
  const one = <T extends DamageChannel>(value: number | undefined) => value && element ? { [element]: value } as Partial<Record<T, number>> : undefined;
  return {
    id: item.statusId, label: item.name, kind: "buff", durationMs: seconds * 1_000, iconUrl, clientDescription: provisionText(item, power),
    group: food ? SECRET_FOOD_GROUP : SECRET_MEDICINE_GROUP, exclusiveGroup: food ? 9_000_001 : 9_000_002,
    statChanges: {
      attack: { external, internal, ...one(power.attack) }, defense: { external: externalDefense, internal: internalDefense },
      accuracy: accuracy + (power.accuracy ?? 0), evasion: evasion + (power.evasion ?? 0),
      critical: critical + (power.critical ?? 0), criticalDefense: criticalDefense + (power.criticalDefense ?? 0),
      ...(power.penetration && { penetration: one<Elements>(power.penetration) }), ...(power.floor && { resistanceFloor: one<Elements>(power.floor) }),
      ...(power.elementGuardPercent && { taken: one(power.elementGuardPercent * 100) }), ...(Object.keys(rates).length && { features: rates }),
    },
    ...(power.attackPercent && { statPercentChanges: { attack: { ...NONE, ...one(power.attackPercent) }, defense: NONE } }),
    ...((power.hp || all) && { resourceLimitChanges: { hp: hp + (power.hp ?? 0), ...(all && { mp }) } }),
    ...(power.hpPercent && { resourceLimitPercentChanges: { hp: power.hpPercent } }),
    ...(power.guardPercent && { incomingDamagePercent: -power.guardPercent }),
    ...(power.speedPercent && { movementSpeedPercent: power.speedPercent }),
    ...(power.damagePercent && { outgoingDamagePercent: power.damagePercent }),
    ...(power.criticalDamagePercent && { criticalDamagePercent: power.criticalDamagePercent }),
  };
}

const byStatus = new Map(PROVISIONS.map(item => [item.statusId, item]));
/** Of two medicines that do the same thing, only the stronger one works. */
export function weakerProvision(item: Provision, activeStatusId: number) {
  const active = byStatus.get(activeStatusId);
  if (!active || item.food || active.food || active.element !== item.element) return false;
  const [[kind, value]] = Object.entries(item.power), [[activeKind, activeValue]] = Object.entries(active.power);
  return kind === activeKind && activeValue > value;
}
