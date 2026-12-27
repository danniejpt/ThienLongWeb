import type { CombatEffect, CombatSkill, CombatStatus, Elements } from "./model";
import { schoolAttributeRates } from "./school-attributes";

/** The hidden weapon: training to level 119, a quality, five basic attributes and three basic skills. Kim Sí Linh Vũ adds a five-hit
 * combo, three poison lines and eight stars. Training, quality, skill and fee tables come from the original DarkExpLevel, DarkSkillList,
 * DarkImpackStr, EquipBase and script 332207. Values marked "suy ra" have no known row. */

export const HIDDEN_WEAPON_SLOT = 17;
/** Yến Thanh, who already stands in Lạc Dương. */
export const HIDDEN_WEAPON_NPC_ID = 114;
export const HIDDEN_WEAPON_MAX_LEVEL = 119;
export const HIDDEN_WEAPON_MAX_STARS = 8;

export type HiddenWeaponGrade = 1 | 2 | 3 | 4;
export type HiddenWeaponPoison = { element: Elements; maxHp: number; attack: number; accuracy: number };
export type HiddenWeaponData = {
  level: number;
  exp: number;
  /** Original points in strength, spirit, vitality, willpower and agility. */
  points: number[];
  washes: number;
  quality: number;
  skills: (number | null)[];
  stars: number;
  combo: Elements[] | null;
  poison: HiddenWeaponPoison | null;
};

/** `quality` is the lowest roll. Every roll adds 0 to 199. The value for Kim Sí Linh Vũ fits its only recorded tooltip. */
export const HIDDEN_WEAPONS: Readonly<Record<HiddenWeaponGrade, { itemId: number; name: string; icon: string; level: number; quality: number }>> = {
  1: { itemId: 10155001, name: "Phi Hoàng Thạch", icon: "Fabao_2", level: 30, quality: 200 },
  2: { itemId: 10155003, name: "Mai Hoa Tiêu", icon: "Fabao_3", level: 50, quality: 600 },
  3: { itemId: 10155002, name: "Băng Phách Thần Châm", icon: "Fabao_1", level: 70, quality: 1000 },
  // No table lists this item, so the number is ours.
  4: { itemId: 10155009, name: "Kim Sí Linh Vũ", icon: "KimSiLinhVu", level: 90, quality: 1000 },
};
const GRADE_BY_ITEM = new Map(Object.entries(HIDDEN_WEAPONS).map(([grade, { itemId }]) => [itemId, Number(grade) as HiddenWeaponGrade]));
export const hiddenWeaponGrade = (itemId: number) => GRADE_BY_ITEM.get(itemId);
const QUALITY_SPREAD = 200;

export const HIDDEN_WEAPON_STATS = ["strength", "spirit", "vitality", "willpower", "agility"] as const;

export const HIDDEN_WEAPON_MATERIALS = {
  frost: { itemId: 30008069, name: "Hàn Băng Tinh Thạch", icon: "FabaoDaoju_9", price: 2_000,
    description: "Dùng để luyện Mai Hoa Tiêu tu luyện từ cấp 90 thành Băng Phách Thần Châm tại Yến Thanh." },
  wash: { itemId: 30503122, name: "Thần Diệc Thạch", icon: "FabaoDaoju_3", price: 10,
    description: "Dùng tại Yến Thanh để chuyển 1 điểm thuộc tính của Ám Khí sang một thuộc tính khác ngẫu nhiên." },
  skill: { itemId: 30503123, name: "Vong Vô Thạch", icon: "FabaoDaoju_2", price: 60,
    description: "Dùng tại Yến Thanh để lĩnh ngộ lại các kỹ năng của Ám Khí." },
  quality: { itemId: 30503124, name: "Bách Thối Thần Ngọc", icon: "FabaoDaoju_6", price: 40,
    description: "Dùng tại Yến Thanh để tẩy phẩm chất Ám Khí." },
  rebirth: { itemId: 30503126, name: "Dục Hỏa Thạch", icon: "FabaoDaoju_7", price: 100,
    description: "Dùng tại Yến Thanh để đưa Ám Khí về tu luyện cấp 1, tu luyện lại điểm thuộc tính." },
  fineQuality: { itemId: 30503125, name: "Thiên Thối Thần Ngọc", icon: "FabaoDaoju_4",
    description: "Dùng tại Yến Thanh để tẩy phẩm chất Ám Khí, dễ ra phẩm chất cao hơn Bách Thối Thần Ngọc. Chỉ rơi từ boss và sự kiện." },
  // The four below belong to Kim Sí Linh Vũ. No source gives their numbers.
  star: { itemId: 38001001, name: "Long Tuyền Thiết Anh", icon: "LongTuyenThietAnh",
    description: "Dùng tại Yến Thanh để luyện và tăng sao Kim Sí Linh Vũ. Chỉ rơi từ boss và sự kiện." },
  combo: { itemId: 38001002, name: "Linh Tựu Thạch", icon: "LinhTuuThach",
    description: "Dùng tại Yến Thanh để tẩy kỹ năng Liên Kích của Kim Sí Linh Vũ. Chỉ rơi từ boss và sự kiện." },
  poison: { itemId: 38001003, name: "Ngũ Độc Châu", icon: "NguDocChau",
    description: "Dùng tại Yến Thanh để luyện độc, tăng thuộc tính mở rộng của Kim Sí Linh Vũ. Chỉ rơi từ boss và sự kiện." },
} as const;
export type HiddenWeaponMaterial = keyof typeof HIDDEN_WEAPON_MATERIALS;

/** Both weapons on sale are the ones players start from. The price is ours. */
export const HIDDEN_WEAPON_PRICES: Readonly<Partial<Record<HiddenWeaponGrade, number>>> = { 1: 200, 2: 1_000 };
export const HIDDEN_WEAPON_WASH_FEE = 10_000;
export const HIDDEN_WEAPON_SKILL_FEE = 50_000;
export const HIDDEN_WEAPON_QUALITY_FEE = 10_000;
export const HIDDEN_WEAPON_REBIRTH_FEE = 10_000;
export const HIDDEN_WEAPON_POISON_FEE = 1_000_000;
export const HIDDEN_WEAPON_MAX_TRIES = 50;
/** Reaching the next weapon keeps the training. The step to Kim Sí Linh Vũ is suy ra. */
export const HIDDEN_WEAPON_UPGRADES: Readonly<Partial<Record<HiddenWeaponGrade, { level: number; material: HiddenWeaponMaterial; count: number; fee: number }>>> = {
  2: { level: 90, material: "frost", count: 1, fee: 2_000_000 },
  3: { level: 90, material: "star", count: 20, fee: 5_000_000 },
};

const TRAINING_EXP = [
  0, 10, 12, 14, 18, 20, 22, 24, 28, 30, 40, 44, 46, 50, 56, 60, 66, 72, 80, 88, 98, 110, 122, 136, 152, 172, 194, 218, 246, 274,
  314, 358, 404, 454, 508, 564, 624, 690, 758, 830, 906, 988, 1076, 1170, 1268, 1372, 1482, 1598, 1720, 1848, 1982, 2124, 2274, 2428, 2592,
  2762, 2938, 3124, 3316, 3518, 3728, 3944, 4170, 4404, 4648, 4900, 5172, 5476, 5814, 6182, 6588, 7028, 7504, 8018, 8572, 9194, 9886, 10652,
  11492, 12408, 13646, 15522, 18368, 22528, 28362, 36246, 46568, 59730, 76152, 96264, 120514, 149360, 183282, 222764, 268314, 320450, 379702,
  446620, 521764, 605712, 615336, 625222, 635374, 645798, 656500, 667484, 678756, 690320, 702184, 714352, 726830, 739622, 752736, 766174,
  779944, 794052, 808500, 823296, 838446,
];
export const hiddenWeaponExp = (level: number) => level < HIDDEN_WEAPON_MAX_LEVEL ? TRAINING_EXP[level] : 0;
/** Training stops at 39, 49 and so on until the bottleneck is broken at the NPC. */
export const hiddenWeaponBlocked = (level: number) => level >= 30 && level % 10 === 9 && level < HIDDEN_WEAPON_MAX_LEVEL;
export const HIDDEN_WEAPON_SKILL_LEVELS = [40, 70, 90] as const;
const LEARN_FEES = [20_000, 100_000, 500_000];
export function hiddenWeaponBreakFee(level: number) {
  const learned = HIDDEN_WEAPON_SKILL_LEVELS.findIndex(required => required === level + 1);
  return (level + 1) * 1_000 + (learned < 0 ? 0 : LEARN_FEES[learned]);
}
/** Yến Thanh also trains the weapon for money, one Đồng for one point. This is ours. */
export const HIDDEN_WEAPON_EXP_FEE = 1;

export function hiddenWeaponExpToStop({ level, exp }: Pick<HiddenWeaponData, "level" | "exp">) {
  let need = -exp;
  for (let at = level; at < HIDDEN_WEAPON_MAX_LEVEL && !hiddenWeaponBlocked(at); at++) need += hiddenWeaponExp(at);
  return Math.max(0, need);
}

const pick = (count: number, random: () => number) => Math.min(count - 1, Math.floor(random() * count));

function gainLevel(weapon: HiddenWeaponData, random: () => number) {
  weapon.level++;
  for (let points = 1 + pick(5, random); points > 0; points--) weapon.points[pick(5, random)]++;
  HIDDEN_WEAPON_SKILL_LEVELS.forEach((required, slot) => {
    if (weapon.level >= required && weapon.skills[slot] === null) weapon.skills[slot] = rollHiddenWeaponSkill(slot, random);
  });
}

/** Changes the weapon and tells how many levels it gained. */
export function trainHiddenWeapon(weapon: HiddenWeaponData, exp: number, random: () => number) {
  const before = weapon.level;
  if (weapon.level >= HIDDEN_WEAPON_MAX_LEVEL || hiddenWeaponBlocked(weapon.level)) return 0;
  weapon.exp += Math.max(0, Math.trunc(exp));
  while (weapon.level < HIDDEN_WEAPON_MAX_LEVEL && !hiddenWeaponBlocked(weapon.level) && weapon.exp >= hiddenWeaponExp(weapon.level)) {
    weapon.exp -= hiddenWeaponExp(weapon.level);
    gainLevel(weapon, random);
  }
  if (weapon.level >= HIDDEN_WEAPON_MAX_LEVEL || hiddenWeaponBlocked(weapon.level)) weapon.exp = 0;
  return weapon.level - before;
}

export function breakHiddenWeapon(weapon: HiddenWeaponData, random: () => number) {
  weapon.exp = 0;
  gainLevel(weapon, random);
}

export const rollHiddenWeaponQuality = (grade: HiddenWeaponGrade, random: () => number) => HIDDEN_WEAPONS[grade].quality + pick(QUALITY_SPREAD, random);
/** The original only says the finer jade has better odds. Three rolls, keeping the best, is ours. */
export const HIDDEN_WEAPON_FINE_ROLLS = 3;
export const hiddenWeaponQualityMax = (grade: HiddenWeaponGrade) => HIDDEN_WEAPONS[grade].quality + QUALITY_SPREAD - 1;
export const hiddenWeaponQualityName = (quality: number) => quality >= 1_000 ? "Toàn mỹ" : quality >= 600 ? "Trác việt" : "Sơ cấp";

export function newHiddenWeapon(grade: HiddenWeaponGrade, random: () => number, quality = rollHiddenWeaponQuality(grade, random)): HiddenWeaponData {
  return { level: 1, exp: 0, points: [1, 1, 1, 1, 1], washes: 0, quality, skills: [null, null, null], stars: 1,
    combo: grade === 4 ? rollHiddenWeaponCombo(random) : null, poison: null };
}

export const hiddenWeaponWashLimit = (level: number) => (level - 1) * 3;

/** 32 at level 1 and 799 at level 98 are recorded. The straight line between them is suy ra. */
export const hiddenWeaponAttack = (level: number) => Math.round(32 + (level - 1) * 767 / 97);

export const hiddenWeaponAttribute = (points: number, quality: number) => Math.ceil(points * quality / 1_000);

// Kim Sí Linh Vũ.
export const HIDDEN_WEAPON_POISON_MAX = { maxHp: 10_688, attack: 176, accuracy: 2_175 } as const;
export type HiddenWeaponPoisonLine = keyof typeof HIDDEN_WEAPON_POISON_MAX;
/** Where a fresh coat starts, as recorded on one weapon. */
const POISON_START = { maxHp: 404, attack: 11, accuracy: 79 } as const;
export const newHiddenWeaponPoison = (element: Elements): HiddenWeaponPoison => ({ element, ...POISON_START });
const poisonShare = (poison: HiddenWeaponPoison, line: HiddenWeaponPoisonLine) => poison[line] / HIDDEN_WEAPON_POISON_MAX[line];
/** The original only says that a stronger line needs more pearls and money. These steps are ours. */
export const hiddenWeaponPoisonCost = (poison: HiddenWeaponPoison, line: HiddenWeaponPoisonLine) => 1 + Math.floor(Math.min(0.99, poisonShare(poison, line)) * 3);
export const HIDDEN_WEAPON_REFINE_FEE = 10_000;
export function refineHiddenWeaponPoison(poison: HiddenWeaponPoison, line: HiddenWeaponPoisonLine, random: () => number) {
  const max = HIDDEN_WEAPON_POISON_MAX[line], before = poison[line];
  poison[line] = Math.min(max, before + Math.max(1, Math.round(max * (0.02 + 0.02 * random()))));
  return poison[line] - before;
}

/** Long Tuyền Thiết Anh for the next star. 15, 50, 100 and 200 are recorded. The first three steps and all bonuses are suy ra. */
export const HIDDEN_WEAPON_STARS: Readonly<Record<number, { cost: number; bonus: number }>> = {
  1: { cost: 3, bonus: 0 }, 2: { cost: 6, bonus: 0 }, 3: { cost: 10, bonus: 0 }, 4: { cost: 15, bonus: 0 },
  5: { cost: 50, bonus: 10 }, 6: { cost: 100, bonus: 20 }, 7: { cost: 200, bonus: 35 }, 8: { cost: 0, bonus: 50 },
};
export const HIDDEN_WEAPON_STAR_FEE = 100_000;
export const hiddenWeaponPoisonValue = (poison: HiddenWeaponPoison, line: HiddenWeaponPoisonLine, stars: number) =>
  Math.round(poison[line] * (100 + HIDDEN_WEAPON_STARS[stars].bonus) / 100);

const ELEMENTS: readonly Elements[] = ["ice", "fire", "mystic", "poison"];
export const ELEMENT_LABELS: Readonly<Record<Elements, string>> = { ice: "Băng", fire: "Hỏa", mystic: "Huyền", poison: "Độc" };
/** Share of the element attack each strike adds. */
export const HIDDEN_WEAPON_COMBO = [10, 12, 15, 20, 30] as const;
export const rollHiddenWeaponCombo = (random: () => number): Elements[] => HIDDEN_WEAPON_COMBO.map(() => ELEMENTS[pick(4, random)]);
export const hiddenWeaponComboPercent = (strike: number, stars: number) => HIDDEN_WEAPON_COMBO[strike] * (100 + HIDDEN_WEAPON_STARS[stars].bonus) / 100;

export const hiddenWeaponBase = (level: number): Record<string, number> => ({ externalAttack: hiddenWeaponAttack(level), internalAttack: hiddenWeaponAttack(level) });
export function hiddenWeaponStats({ level, points, quality, poison, stars }: HiddenWeaponData): Record<string, number> {
  const stats = hiddenWeaponBase(level);
  HIDDEN_WEAPON_STATS.forEach((stat, index) => { stats[stat] = hiddenWeaponAttribute(points[index], quality); });
  if (poison) {
    stats.maxHp = hiddenWeaponPoisonValue(poison, "maxHp", stars);
    stats[`${poison.element}Attack`] = hiddenWeaponPoisonValue(poison, "attack", stars);
    stats.accuracy = hiddenWeaponPoisonValue(poison, "accuracy", stars);
  }
  return stats;
}

// Basic skills.
/** Odds inside each slot. Every key is a skill kind. */
const SKILL_WEIGHTS: readonly Readonly<Record<number, number>>[] = [
  { 1: 85, 2: 85, 3: 55, 4: 55, 5: 55, 6: 55, 7: 75, 8: 75 },
  { 1: 300, 2: 300, 3: 150, 4: 30, 5: 30, 6: 30, 8: 23, 9: 23, 10: 30, 11: 30 },
  { 1: 240, 2: 240, 3: 200, 4: 320, 5: 320, 6: 20, 7: 40, 8: 40, 9: 40, 10: 45, 11: 45, 13: 50, 14: 50, 15: 55 },
];
export function rollHiddenWeaponSkill(slot: number, random: () => number) {
  const weights = Object.entries(SKILL_WEIGHTS[slot]);
  let roll = random() * weights.reduce((sum, [, weight]) => sum + weight, 0);
  return Number((weights.find(([, weight]) => (roll -= weight) < 0) ?? weights[weights.length - 1])[0]);
}

export function validHiddenWeapon(value: unknown, grade: HiddenWeaponGrade): value is HiddenWeaponData {
  if (!value || typeof value !== "object") return false;
  const { level, exp, points, washes, quality, skills, stars, combo, poison } = value as HiddenWeaponData;
  const whole = (number: unknown, min: number, max: number) => Number.isInteger(number) && (number as number) >= min && (number as number) <= max;
  if (!whole(level, 1, HIDDEN_WEAPON_MAX_LEVEL) || !whole(exp, 0, Math.max(0, hiddenWeaponBlocked(level) ? 0 : hiddenWeaponExp(level) - 1)) ||
    !whole(washes, 0, hiddenWeaponWashLimit(level)) || !whole(quality, HIDDEN_WEAPONS[grade].quality, hiddenWeaponQualityMax(grade)) ||
    !whole(stars, 1, grade === 4 ? HIDDEN_WEAPON_MAX_STARS : 1)) return false;
  if (!Array.isArray(points) || points.length !== 5 || !points.every(point => whole(point, 1, 5 * level)) ||
    points.reduce((sum, point) => sum + point, 0) > 5 * level) return false;
  if (!Array.isArray(skills) || skills.length !== 3 || !skills.every((kind, slot) => level >= HIDDEN_WEAPON_SKILL_LEVELS[slot]
    ? typeof kind === "number" && Object.hasOwn(SKILL_WEIGHTS[slot], kind) : kind === null)) return false;
  if (grade !== 4) return combo === null && poison === null;
  if (!Array.isArray(combo) || combo.length !== 5 || !combo.every(element => ELEMENTS.includes(element))) return false;
  return poison === null || (!!poison && typeof poison === "object" && ELEMENTS.includes(poison.element) &&
    (Object.keys(HIDDEN_WEAPON_POISON_MAX) as HiddenWeaponPoisonLine[]).every(line => whole(poison[line], POISON_START[line], HIDDEN_WEAPON_POISON_MAX[line])));
}

type SkillStep = { text: string; effect: CombatEffect };
type Roll = { low: number; high: number };
type SkillContext = { tier: number; bucket: number; value: (roll: Roll) => number; schoolId: number | null };

const combatIcon = (name: string) => `/assets/lac-duong-local/combat/icons/${name}.png`;
const fmt = (value: number) => value.toLocaleString("vi-VN");
const range = ({ low, high }: Roll) => `${fmt(low)}-${fmt(high)}`;
/** Values by training decade, from 40 to 110. The five quality tiers scale them by 1 to 1.4. */
const scaled = (base: readonly number[], spread: number | readonly number[]) => ({ tier, bucket }: SkillContext): Roll => {
  const low = Math.round(base[bucket] * (10 + tier) / 10);
  return { low, high: low + (typeof spread === "number" ? spread : spread[bucket]) };
};
const ATTACK = scaled([10626, 12597, 14572, 16547, 18519, 20493, 22468, 24443], 1710);
const ELEMENT = scaled([1034, 1226, 1419, 1610, 1802, 1995, 2187, 2378], 135);
const DIRECT = scaled([1335, 1584, 1831, 2079, 2327, 2575, 2621, 2667], [180, 180, 180, 180, 180, 27, 27, 27]);
const LASTING = scaled([456, 540, 626, 710, 794, 880, 910, 940], [54, 54, 54, 54, 54, 54, 18, 18]);
const WEAKEN = scaled([1254, 1482, 1711, 1940, 2168, 2397, 2625, 2853], 162);
const primary = ({ tier, bucket }: SkillContext): Roll => {
  const low = Math.round((25 + 5 * bucket) * [1, 1.2, 1.44, 1.68, 1.92][tier]);
  return { low, high: low + 4 };
};

const STATUS_BASE = 7_100_000;
function status(slot: number, kind: number, label: string, icon: string, seconds: number, side: CombatStatus["kind"], text: string, rest: Partial<CombatStatus>): CombatEffect {
  return { kind: "status", recipient: side === "buff" ? "player" : "dummy", status: { id: STATUS_BASE + slot * 100 + kind, label, iconUrl: combatIcon(icon),
    clientDescription: `${label}: ${text}`, kind: side, durationMs: seconds * 1_000,
    // One protection at a time, as one skill sets them all.
    exclusiveGroup: slot === 2 ? STATUS_BASE + 200 : STATUS_BASE + slot * 100 + kind, priority: 100, ...rest } };
}

const damage = (rest: Partial<Extract<CombatEffect, { kind: "damage" }>>): CombatEffect => ({ kind: "damage", recipient: "dummy", ...rest });

function throwSkill(kind: number, context: SkillContext): SkillStep {
  if (kind <= 2) {
    const roll = ATTACK(context), channel = kind === 1 ? "external" : "internal";
    return { text: `ra đòn với ${range(roll)} ${kind === 1 ? "ngoại" : "nội"} công cộng thêm`, effect: damage({ attackAdd: { [channel]: context.value(roll) } }) };
  }
  if (kind <= 6) {
    const roll = ELEMENT(context), element = ELEMENTS[kind - 3];
    return { text: `ra đòn với ${range(roll)} ${ELEMENT_LABELS[element].toLowerCase()} công cộng thêm`, effect: damage({ attackAdd: { [element]: context.value(roll) } }) };
  }
  if (kind === 7) {
    const roll = DIRECT(context);
    return { text: `ra đòn, gây thêm ${range(roll)} sát thương trực tiếp`, effect: damage({ flat: context.value(roll) }) };
  }
  const roll = LASTING(context);
  const text = `mục tiêu mất ${range(roll)} Huyết mỗi 3 giây trong 15 giây`;
  return { text, effect: status(0, kind, "Ám Khí Xuất Huyết", "Buff1_4", 15, "debuff", text, { intervalMs: 3_000,
    tickEffects: [damage({ flat: context.value(roll), flatOnly: true, noCritical: true })] }) };
}

/** Group, icon, native family and what the control does. The wording follows the skill table. */
const CONTROLS: Readonly<Record<number, { label: string; text: string; seconds: readonly number[]; icon: string; group: string; family: number;
  presentationId?: number; rest: Partial<CombatStatus> }>> = {
  4: { label: "Định thân", text: "không thể di chuyển", seconds: [6, 7, 7, 8, 8], icon: "Buff1_2", group: "43", family: 19, presentationId: 19, rest: { moveLocked: true } },
  5: { label: "Tán công", text: "không thể dùng tuyệt kỹ", seconds: [6, 6, 6, 7, 7], icon: "Buff1_6", group: "44", family: 21, presentationId: 101, rest: { actionLocks: ["action2"] } },
  6: { label: "Thất minh", text: "chạy loạn, không thể ra chiêu", seconds: [5, 5, 5, 6, 6], icon: "FightSkillGaiBang1_8", group: "42", family: 17, presentationId: 125,
    rest: { moveLocked: true, disoriented: true, actionLocks: ["action1", "action2"] } },
  8: { label: "Phong huyệt", text: "không thể di chuyển và ra chiêu", seconds: [4, 4, 4, 5, 5], icon: "Buff0_9", group: "40", family: 13, presentationId: 113,
    rest: { moveLocked: true, actionLocks: ["action1", "action2"] } },
  9: { label: "Tê liệt", text: "không thể di chuyển và ra chiêu", seconds: [4, 4, 4, 5, 5], icon: "Buff6_13", group: "47", family: 14, presentationId: 294,
    rest: { moveLocked: true, actionLocks: ["action1", "action2"] } },
  10: { label: "Vây khốn", text: "không thể di chuyển", seconds: [6, 6, 6, 7, 7], icon: "Buff1_7", group: "39", family: 19, presentationId: 19, rest: { moveLocked: true } },
  11: { label: "Hôn mê", text: "không thể di chuyển và ra chiêu, tỉnh lại khi trúng đòn", seconds: [6, 6, 6, 7, 7], icon: "Buff0_3", group: "41", family: 15, presentationId: 97,
    rest: { moveLocked: true, breakOnDamage: true, actionLocks: ["action1", "action2"] } },
};

function pointSkill(kind: number, context: SkillContext): SkillStep {
  if (kind <= 2) {
    const roll = WEAKEN(context), stat = kind === 1 ? "attack" : "defense";
    const text = `giảm ${range(roll)} ${kind === 1 ? "nội ngoại công" : "nội ngoại thủ"} trong 30 giây`;
    const value = -context.value(roll);
    return { text: `mục tiêu bị ${text}`, effect: status(1, kind, kind === 1 ? "Ám Khí Phá Công" : "Ám Khí Phá Thủ", kind === 1 ? "Buff1_3" : "Buff1_4", 30, "debuff", text,
      { statChanges: { [stat]: { external: value, internal: value } } }) };
  }
  if (kind === 3) {
    const seconds = [10, 11, 11, 12, 12][context.tier], text = `giảm 50% tốc độ di chuyển trong ${seconds} giây`;
    return { text: `mục tiêu bị ${text}`, effect: status(1, kind, "Giảm tốc", "Buff1_1", seconds, "debuff", text, { movementSpeedPercent: -50, exclusiveGroup: 23 }) };
  }
  const { label, text, seconds, icon, group, family, presentationId, rest } = CONTROLS[kind];
  const time = seconds[context.tier];
  return { text: `${label.toLowerCase()} mục tiêu ${time} giây (${text})`, effect: status(1, kind, label, icon, time, "debuff", text,
    { group, collections: [group, "60", "88", "143"], exclusiveGroup: family, presentationId, priority: 160, ...rest }) };
}

const PRIMARY_NAMES = ["Cường lực", "Nội lực", "Thể lực", "Trí lực", "Thân pháp"];
const NONE = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
const PROTECT_SECONDS = 1_800;

function protectSkill(kind: number, context: SkillContext): SkillStep {
  const { tier } = context;
  const step = (text: string, icon: string, rest: Partial<CombatStatus>): SkillStep => {
    const full = `${text} trong 30 phút`;
    return { text: full, effect: status(2, kind, "Ám Khí Hộ Thể", icon, PROTECT_SECONDS, "buff", full, rest) };
  };
  if (kind <= 5) {
    const roll = primary(context), value = context.value(roll);
    const rates = schoolAttributeRates[context.schoolId ?? -1] ?? [5500, 2900, 507, 507, 507, 507, 750, 250, 5, 5];
    const share = (index: number) => Math.round(value * rates[index] / 100);
    const gains: Partial<CombatStatus>[] = [
      { statChanges: { attack: { external: share(2) } } }, { statChanges: { attack: { internal: share(3) } } },
      { statChanges: { defense: { external: share(4) } }, resourceLimitChanges: { hp: share(0) } },
      { statChanges: { defense: { internal: share(5) } }, resourceLimitChanges: { mp: share(1) } },
      { statChanges: { accuracy: share(6), evasion: share(7), critical: share(8), criticalDefense: share(9) } },
    ];
    return step(`tăng ${range(roll)} ${PRIMARY_NAMES[kind - 1]}`, "Buff2_12", gains[kind - 1]);
  }
  const attack = [15, 15, 16, 17, 18][tier], guard = [5, 5, 6, 6, 8][tier], limit = [10, 10, 11, 11, 12][tier];
  switch (kind) {
    case 6: return step(`tăng ${limit}% giới hạn Huyết và ${guard}% giới hạn Khí`, "Buff5_6", { resourceLimitPercentChanges: { hp: limit, mp: guard } });
    case 7: case 8: {
      const channel = kind === 7 ? "external" : "internal", word = kind === 7 ? "ngoại" : "nội";
      return step(`tăng ${attack}% ${word} công và ${guard}% ${word} thủ`, "Buff2_13",
        { statPercentChanges: { attack: { ...NONE, [channel]: attack }, defense: { ...NONE, [channel]: guard } } });
    }
    case 9: return step(`tăng ${limit}% giới hạn Huyết`, "Buff5_6", { resourceLimitPercentChanges: { hp: limit } });
    case 10: return step(`tăng ${limit}% giới hạn Khí`, "Buff5_6", { resourceLimitPercentChanges: { mp: limit } });
    case 11: return step(`tăng ${attack}% ngoại công`, "Buff2_12", { statPercentChanges: { attack: { ...NONE, external: attack }, defense: NONE } });
    case 13: return step(`tăng ${attack}% ngoại thủ`, "Buff5_1", { statPercentChanges: { attack: NONE, defense: { ...NONE, external: attack } } });
    case 14: return step(`tăng ${attack}% nội thủ`, "Buff5_1", { statPercentChanges: { attack: NONE, defense: { ...NONE, internal: attack } } });
    default: {
      const amount = [5, 5, 6, 7, 8][tier];
      return { text: `hồi ${amount}% Huyết`, effect: { kind: "heal", recipient: "player", amount, percentOfMax: true } };
    }
  }
}

const BUILDERS = [throwSkill, pointSkill, protectSkill];
export const hiddenWeaponTier = (quality: number) => Math.max(0, Math.min(4, Math.floor(quality / 200) - 1));
const bucketOf = (level: number) => Math.min(7, Math.floor(level / 10) - 4);

export function hiddenWeaponSkillText(weapon: Pick<HiddenWeaponData, "level" | "quality" | "skills">, slot: number) {
  const kind = weapon.skills[slot];
  if (kind === null) return;
  return BUILDERS[slot](kind, { tier: hiddenWeaponTier(weapon.quality), bucket: bucketOf(weapon.level), value: ({ low }) => low, schoolId: null }).text;
}

// Combat keeps one number for each skill the worn weapon grants, beside the item effects.
const EFFECT_BASE = 2_000_000;
const COMBO_BASE = 3_000_000;
export function hiddenWeaponEffectIds({ level, quality, skills, combo, stars }: HiddenWeaponData) {
  const ids = skills.flatMap((kind, slot) => kind === null ? [] : [EFFECT_BASE + slot * 100_000 + kind * 100 + hiddenWeaponTier(quality) * 10 + bucketOf(level)]);
  if (combo) ids.push(COMBO_BASE + combo.reduce((sum, element) => sum * 4 + ELEMENTS.indexOf(element), 0) * 10 + stars);
  return ids;
}

export const HIDDEN_WEAPON_SKILL_IDS = [274, 275, 276] as const;
export const HIDDEN_WEAPON_COMBO_ID = 7_000_274;

const slotOf = (skillId: number) => HIDDEN_WEAPON_SKILL_IDS.findIndex(id => id === skillId);
export const isHiddenWeaponSkill = (skillId: number) => skillId === HIDDEN_WEAPON_COMBO_ID || slotOf(skillId) >= 0;
const effectFor = (ids: readonly number[] | undefined, skillId: number) => ids?.find(id => skillId === HIDDEN_WEAPON_COMBO_ID ? id >= COMBO_BASE
  : id < COMBO_BASE && Math.floor((id - EFFECT_BASE) / 100_000) === slotOf(skillId));

/** Whether the worn weapon grants this skill. */
export const knowsHiddenWeaponSkill = (ids: readonly number[] | undefined, skillId: number) => effectFor(ids, skillId) !== undefined;

/** What the skill does with the worn weapon. `strike` counts from 0 within the combo. */
export function hiddenWeaponSkillEffect(ids: readonly number[] | undefined, skillId: number, random: () => number,
  { schoolId, strike, attack }: { schoolId: number | null; strike: number; attack: Readonly<Record<Elements, number>> }): CombatEffect | undefined {
  const id = effectFor(ids, skillId);
  if (id === undefined) return;
  if (skillId === HIDDEN_WEAPON_COMBO_ID) {
    const at = Math.max(0, Math.min(4, strike)), code = Math.floor((id - COMBO_BASE) / 10);
    const element = ELEMENTS[Math.floor(code / 4 ** (4 - at)) % 4];
    return damage({ attackAdd: { [element]: Math.round(attack[element] * hiddenWeaponComboPercent(at, id % 10) / 100) } });
  }
  const code = id % 100_000;
  return BUILDERS[slotOf(skillId)](Math.floor(code / 100), { tier: Math.floor(code / 10) % 10, bucket: code % 10, schoolId,
    value: ({ low, high }) => low + pick(high - low + 1, random) }).effect;
}

/** SkillTemplate_V1 and SkillData_V1 rows 274 to 276. The original throw poses do not exist here, so a shared pose stands in. */
const basic = { rank: 1 as const, passive: false, support: "supported" as const, chargeMs: 0, channelMs: 0, intervalMs: 0, delayMs: 0, requiresWeapon: false,
  actionRestrictions: [true, true] as [boolean, boolean], cost: { mpPercent: 5 }, tickEffects: [],
  presentation: { chargeActionGroup: null, releaseActionGroup: "367", projectileId: -1, mountedRestricted: true, actionType: 0 },
  disturbance: { fraction: 0.1, chancePercent: 50, variancePercent: 10 } };
const special = (recipient: "player" | "dummy"): CombatEffect => ({ kind: "hiddenWeapon", recipient });

export const HIDDEN_WEAPON_SKILLS: readonly CombatSkill[] = [
  { ...basic, id: 274, rankId: 274, name: "Ném Ám Khí", iconUrl: combatIcon("FabaoSkill_1"), target: "dummy", startsCombat: true, cooldownMs: 60_000, cooldownGroup: 114,
    actionMs: 600, range: { min: 0, max: 15 }, effects: [special("dummy")],
    clientDescription: "Dùng ám khí tấn công đối thủ, xuất kỳ bất ý. Tốn 5% Khí. Hồi chiêu 60 giây. Cần Ám Khí tu luyện từ cấp 40." },
  { ...basic, id: 275, rankId: 275, name: "Ám Khí Đả Huyệt", iconUrl: combatIcon("FabaoSkill_2"), target: "dummy", startsCombat: true, cooldownMs: 300_000, cooldownGroup: 115,
    actionMs: 600, range: { min: 0, max: 15 }, effects: [special("dummy")],
    clientDescription: "Dùng ám khí chế ngự đối thủ. Tốn 5% Khí. Hồi chiêu 5 phút. Cần Ám Khí tu luyện từ cấp 70." },
  { ...basic, id: 276, rankId: 276, name: "Ám Khí Hộ Thể", iconUrl: combatIcon("FabaoSkill_3"), target: "self", cooldownMs: 120_000, cooldownGroup: 116,
    actionMs: 1_200, range: { min: 0, max: -1 }, effects: [special("player")],
    clientDescription: "Dùng ám khí hộ thân. Tốn 5% Khí. Hồi chiêu 2 phút. Cần Ám Khí tu luyện từ cấp 90." },
  // No table has the combo. Its cooldown and cost are ours.
  { ...basic, id: HIDDEN_WEAPON_COMBO_ID, rankId: HIDDEN_WEAPON_COMBO_ID, name: "Liên Kích Ám Khí", iconUrl: combatIcon("FabaoSkill_4"), target: "dummy", startsCombat: true,
    cooldownMs: 60_000, cooldownGroup: null, actionMs: 0, channelMs: 5_000, intervalMs: 1_000, range: { min: 0, max: 15 }, effects: [special("dummy")], tickEffects: [special("dummy")],
    clientDescription: "Ra năm đòn liên tiếp trong 5 giây, đòn cuối mạnh nhất. Tốn 5% Khí. Hồi chiêu 60 giây. Cần Kim Sí Linh Vũ." },
];
