/** Identifying, judging the aptitude of and strengthening ordinary gear. The odds, the fees and the tables come from the original
 * EquipEnance, ItemEnhance and ItemAptRate rows and from their scripts. Money is in Đồng, with 10,000 Đồng per Vàng. */

export const REFINE_MATERIALS = {
  scroll: { itemId: 30505174, name: "Thông Dụng Giám Định Phù cấp 13", icon: "Scroll_5", price: 2,
    description: "Dùng để giám định trang bị từ cấp 130 trở xuống." },
  sand: { itemId: 30008034, name: "Kim Cương Sa", icon: "Treasure_13", price: 5,
    description: "Dùng để giám định lại tư chất trang bị tại Phong Hồ Tử." },
  essence: { itemId: 30900006, name: "Thiên Cương Cường Hóa Tinh Hoa", icon: "Cloth3_3",
    description: "Dùng để cường hóa trang bị từ cấp 40 trở lên tại Phong Hồ Tử. Chỉ rơi từ quái, boss và sự kiện." },
} as const;

export const ENHANCE_MAX = 9;
export const ENHANCE_MAX_TRIES = 500;
/** Fee, chance in 10,000 and the level a failure leaves behind, by the current level. */
export const ENHANCE_STEPS = [
  { fee: 100, chance: 7_500, fall: 0 }, { fee: 115, chance: 6_000, fall: 1 }, { fee: 132, chance: 5_000, fall: 1 },
  { fee: 151, chance: 4_500, fall: 1 }, { fee: 173, chance: 1_500, fall: 1 }, { fee: 199, chance: 2_000, fall: 5 },
  { fee: 228, chance: 1_000, fall: 5 }, { fee: 261, chance: 100, fall: 7 }, { fee: 300, chance: 200, fall: 8 },
] as const;
const SMALL = [0, 10, 15, 21, 30, 44, 70, 93, 135, 195], BIG = [0, 20, 30, 42, 60, 88, 140, 186, 270, 390];
/** Weapons, clothes and charms gain less, and so do the places where this game has no gear to strengthen. */
const SMALL_POINTS: ReadonlySet<number> = new Set([0, 2, 8, 9, 10, 12, 13, 16, 17, 18]);
export const enhancePercent = (equipPoint: number, level: number) => (SMALL_POINTS.has(equipPoint) ? SMALL : BIG)[level] ?? 0;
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
export function validAptitude(points: unknown, artifact: boolean): points is number[] {
  return Array.isArray(points) && points.length === APTITUDE_STATS.length &&
    points.every(value => Number.isInteger(value) && value >= aptitudeLow(artifact) && value <= APTITUDE_MAX);
}
