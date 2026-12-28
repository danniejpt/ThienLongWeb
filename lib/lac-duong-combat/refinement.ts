import enhancement from "./enhancement.json";

/** Identifying, judging the aptitude of and strengthening gear. The odds, the fees and the tables come from the ItemEnhance,
 * EnchanceSetAttr and ItemAptRate rows of the original client and from their scripts. Money is in Đồng, with 10,000 Đồng per Vàng. */

export const REFINE_MATERIALS = {
  scroll: { itemId: 30505174, name: "Thông Dụng Giám Định Phù cấp 13", icon: "Scroll_5", price: 2,
    description: "Dùng để giám định trang bị từ cấp 130 trở xuống." },
  sand: { itemId: 30008034, name: "Kim Cương Sa", icon: "Treasure_13", price: 5,
    description: "Dùng để giám định lại tư chất trang bị tại Phong Hồ Tử." },
  essence: { itemId: 30900006, name: "Thiên Cương Cường Hóa Tinh Hoa", icon: "Cloth3_3",
    description: "Dùng để cường hóa trang bị từ cấp 40 trở lên tới +9 tại Phong Hồ Tử. Chỉ rơi từ quái, boss và sự kiện." },
  lowEssence: { itemId: 30900005, name: "Địa Sát Cường Hóa Tinh Hoa", icon: "Cloth3_4", price: 2,
    description: "Dùng để cường hóa trang bị dưới cấp 40 tới +9 tại Phong Hồ Tử." },
  supreme: { itemId: 38000572, name: "Chí Tôn Cường Hóa Tinh Hoa", icon: "CircularTaskTool47_12",
    description: "Dùng để cường hóa trang bị đã đạt +9 trở lên, tới +99, tại Phong Hồ Tử. Chỉ rơi từ boss và sự kiện." },
} as const;
/** Each brings gear below its level straight to that level. */
export const ENHANCE_SCROLLS = ([[38000552, 5, "CircularTaskTool46_15"], [38000553, 7, "CircularTaskTool46_16"], [38000554, 8, "CircularTaskTool47_1"], [38000555, 9, "CircularTaskTool47_2"]] as const)
  .map(([itemId, level, icon]) => ({ itemId, level, icon, name: `Cường Hóa Quyển Trục (cấp ${level})`,
    description: `Đưa trang bị có cấp cường hóa thấp hơn ${level} lên thẳng +${level} tại Phong Hồ Tử. Chỉ rơi từ boss và sự kiện.` }));

export const ENHANCE_MAX = 99;
/** From here on every try takes the supreme essence. */
export const ENHANCE_SUPREME = 9;
export const ENHANCE_LOW_GEAR = 40;
export const enhanceEssence = (gearLevel: number, enhance: number) =>
  enhance >= ENHANCE_SUPREME ? REFINE_MATERIALS.supreme : gearLevel < ENHANCE_LOW_GEAR ? REFINE_MATERIALS.lowEssence : REFINE_MATERIALS.essence;
export const ENHANCE_MAX_TRIES = 500;
/** Fee and chance in 10,000 by the current level. A failure keeps the level. */
export const ENHANCE_STEPS = enhancement.fee.map((fee, level) => ({ fee, chance: enhancement.chance[level] }));
/** Each failure adds the chance of the step once more, until it is certain. Nội suy: the client tables do not hold this. Players of the original
 * report 1% more per failure and certainty after 99 of them on the way to +8, and certainty after 200 on the way to +9. */
export const enhanceChance = (level: number, fails: number) => Math.min(10_000, ENHANCE_STEPS[level].chance * (fails + 1));
export const enhanceSure = (level: number) => Math.ceil(10_000 / ENHANCE_STEPS[level].chance);
const SMALL = [0, 10, 15, 21, 30, 44, 70, 93, 135, 195], BIG = [0, 20, 30, 42, 60, 88, 140, 186, 270, 390];
/** Weapons and clothes gain less, and so do the places where this game has no gear to strengthen. */
const SMALL_POINTS: ReadonlySet<number> = new Set([0, 2, 8, 9, 10, 16, 17, 18, 20]);
/** Above +9 the base values gain no more: those levels only add to what the piece pierces. */
export const enhancePercent = (equipPoint: number, level: number) => (SMALL_POINTS.has(equipPoint) ? SMALL : BIG)[Math.min(level, ENHANCE_SUPREME)];

/** Slots of this game. Clothes are at 16 here and at 2 in the original, a tattoo at 18 and 19, a token at 20 in both. */
const PIERCE_SLOTS: ReadonlySet<number> = new Set([0, 6, 7, 11, 12, 13, 14, 17, 18, 20]), GUARD_SLOTS: ReadonlySet<number> = new Set([1, 3, 4, 5, 15, 16]);
/** What an enhanced piece adds to the damage of every skill, or takes off what an enemy adds that way. */
export function enhancePierce(slot: number, level = 0): { pierceDamage?: number; pierceDefense?: number } {
  const value = enhancement.pierce[level - 1];
  return !value ? {} : PIERCE_SLOTS.has(slot) ? { pierceDamage: value } : GUARD_SLOTS.has(slot) ? { pierceDefense: value } : {};
}

const elemental = (kind: string, value: number) => Object.fromEntries(["ice", "fire", "mystic", "poison"].map(element => [element + kind, value]));
export const ENHANCE_SET_PIECES = 6;
export const ENHANCE_SET_LEVELS = [30, 40, 50, 60] as const;
type EnhanceSetTier = { stats: Readonly<Record<string, number>>; pierce?: number };
/** Six pieces of a group at +30, +40, +50 or +60. */
export const ENHANCE_SETS: readonly { name: string; group: string; slots: ReadonlySet<number>; pierced: "pierceDamage" | "pierceDefense"; tiers: readonly EnhanceSetTier[] }[] = [
  { name: "Thiên Nhuệ", group: "vũ khí, trang sức, Ám Khí, Long Văn, Lệnh Bài", slots: PIERCE_SLOTS, pierced: "pierceDamage", tiers: [
    { stats: { accuracy: 874 } }, { stats: { accuracy: 1_096, ...elemental("Attack", 23) } },
    { stats: { accuracy: 1_377, ...elemental("Attack", 40), ...elemental("ResistanceReduction", 26) } },
    { stats: { accuracy: 1_881, ...elemental("Attack", 54), ...elemental("ResistanceReduction", 46) }, pierce: 5 }] },
  { name: "Địa Bàn", group: "đồ phòng thủ", slots: GUARD_SLOTS, pierced: "pierceDefense", tiers: [
    { stats: { evasion: 436 } }, { stats: { evasion: 547, maxHp: 7_045 } },
    { stats: { evasion: 688, maxHp: 12_586, ...elemental("Resistance", 40) } },
    { stats: { evasion: 940, maxHp: 16_207, ...elemental("Resistance", 69) }, pierce: 5 }] },
];
/** How many tiers of a set the worn pieces reach. */
export function enhanceSetTier(slots: ReadonlySet<number>, equipped: Readonly<Partial<Record<number, { enhance?: number }>>>) {
  const levels = Object.entries(equipped).flatMap(([slot, item]) => slots.has(Number(slot)) ? [item?.enhance ?? 0] : []);
  return ENHANCE_SET_LEVELS.filter(needed => levels.filter(level => level >= needed).length >= ENHANCE_SET_PIECES).length;
}
export const enhanceTransferFee = (level: number) => Math.min(level * 5, 100) * 10_000;

export const APTITUDE_STATS = ["externalAttack", "internalAttack", "externalDefense", "internalDefense", "evasion", "accuracy"] as const;
/** The table goes to 255, but every row of gear in the original rolls to 250 at most. Only gear with a fixed aptitude has 255. */
export const APTITUDE_MAX = 255;
export const APTITUDE_ROLL_MAX = 250;
const APTITUDE_STEPS = [1, 14, 39, 63, 64, 80, 95, 110, 125, 133, 147, 161, 175, 188, 189, 206, 222, 239];
const APTITUDE_TOP = [[255, 60], [254, 45], [253, 35], [252, 30], [251, 25], [250, 20]] as const;
/** Percent of the base value that a judged point total adds. */
export function aptitudePercent(stat: string, points: number) {
  if (points <= 0) return 0;
  if (stat === "evasion" || stat === "accuracy") {
    if (points >= APTITUDE_MAX) return 20;
  } else {
    const top = APTITUDE_TOP.find(([from]) => points >= from);
    if (top) return top[1];
  }
  return APTITUDE_STEPS.filter(from => points >= from).length + 1;
}
export const aptitudeLow = (artifact: boolean) => artifact ? 126 : 1;
export function rollAptitude(artifact: boolean, random: () => number) {
  const low = aptitudeLow(artifact);
  return APTITUDE_STATS.map(() => low + Math.min(APTITUDE_ROLL_MAX - low, Math.floor(random() * (APTITUDE_ROLL_MAX - low + 1))));
}
const APTITUDE_FEES = [10, 100, 1_000, 3_000, 4_000, 5_000, 6_000, 7_000, 8_000, 10_000, 20_000, 30_000, 40_000];
export const aptitudeFee = (level: number, again: boolean) => again ? 20 * level + 50 : APTITUDE_FEES[Math.min(12, Math.floor(level / 10))];

/** A base value after strengthening and aptitude. The two do not multiply lines, gems or engravings. */
export function refinedBase(value: number, stat: string, equipPoint: number, enhance = 0, aptitude?: readonly number[]) {
  const strong = value + Math.floor(enhancePercent(equipPoint, enhance) * value / 100);
  const index = APTITUDE_STATS.findIndex(entry => entry === stat);
  return strong + (aptitude && index >= 0 ? Math.floor((aptitudePercent(stat, aptitude[index]) * strong + 50) / 100) : 0);
}

export const validEnhance = (level: unknown) => Number.isInteger(level) && (level as number) >= 1 && (level as number) <= ENHANCE_MAX;
export const validEnhanceFails = (fails: unknown, level = 0) => Number.isInteger(fails) && (fails as number) >= 1 && level < ENHANCE_MAX && (fails as number) < enhanceSure(level);
export function validAptitude(points: unknown, artifact: boolean): points is number[] {
  return Array.isArray(points) && points.length === APTITUDE_STATS.length &&
    points.every(value => Number.isInteger(value) && value >= aptitudeLow(artifact) && value <= APTITUDE_MAX);
}
