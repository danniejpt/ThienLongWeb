import tattooTable from "../../research/lac-duong-equipment/dragon-tattoo.json";
import type { Elements } from "./model";

/** The dragon tattoo: 100 levels, nine stars, up to seven main lines and three extended lines of ten levels.
 * Tables come from the original ItemSegValue, LongWenBase, LongWenRateBase and LongWenAddAttr rows. Values marked "suy ra" have no known row. */

export const TATTOO_SLOT = 18;
export const TATTOO_ITEM_ID = 10157001;
export const TATTOO_NAME = "Long Văn";
export const TATTOO_LEVEL = 80;
export const TATTOO_MAX_LEVEL = 100;
export const TATTOO_MAX_STARS = 9;
export const TATTOO_EXTENDED_MAX = 10;
/** The price of a new tattoo is ours. */
export const TATTOO_KNB = 1_000;
export const TATTOO_FEE = 10_000;
export const TATTOO_FEED_MAX = 999;

export type TattooExtendedKind = "life" | "pierce" | "attack";
export type TattooLine = { element: Elements | null; level: number };
export type TattooData = {
  level: number;
  /** Points towards the next level. */
  growth: number;
  stars: number;
  lines: string[];
  extended: Record<TattooExtendedKind, TattooLine | null>;
};

export const TATTOO_MATERIALS = {
  star: { itemId: 20310176, name: "Ngọc Long Tủy", icon: "NgocLongTuy", price: 5,
    description: "Dùng để tăng cấp sao Long Văn tại Tiêu Ưng." },
  brush1: { itemId: 20310177, name: "Sơ Cấp Câu Thiên Thái", icon: "CauThienThaiSo", price: 40,
    description: "Dùng để tăng Long Văn 5 sao lên 6 sao tại Tiêu Ưng." },
  brush2: { itemId: 20310178, name: "Trung Cấp Câu Thiên Thái", icon: "CauThienThaiTrung", price: 80,
    description: "Dùng để tăng Long Văn 6 sao lên 7 sao tại Tiêu Ưng. Thay được loại Sơ Cấp." },
  brush3: { itemId: 20310179, name: "Cao Cấp Câu Thiên Thái", icon: "CauThienThai",
    description: "Dùng để tăng Long Văn 7 sao lên 8 sao tại Tiêu Ưng. Thay được loại thấp hơn. 5 cái đổi được 1 Huyễn Sắc Câu Thiên Thái. Chỉ rơi từ boss và sự kiện." },
  brush4: { itemId: 20310196, name: "Huyễn Sắc Câu Thiên Thái", icon: "CauThienThaiHuyen",
    description: "Dùng để tăng Long Văn 8 sao lên 9 sao tại Tiêu Ưng. Thay được loại thấp hơn. Chỉ rơi từ boss và sự kiện." },
  life: { itemId: 20310181, name: "Xuyết Long Thạch - Nguyên", icon: "XuyetLongThachNguyen",
    description: "Dùng để học và tăng cấp dòng giới hạn Huyết của Long Văn tại Tiêu Ưng. Chỉ rơi từ boss và sự kiện." },
  pierce: { itemId: 20310182, name: "Xuyết Long Thạch - Bạo", icon: "XuyetLongThachBao",
    description: "Dùng để học và tăng cấp dòng giảm kháng âm của Long Văn tại Tiêu Ưng. Chỉ rơi từ boss và sự kiện." },
  attack: { itemId: 20310183, name: "Xuyết Long Thạch - Thương", icon: "XuyetLongThachThuong",
    description: "Dùng để học và tăng cấp dòng công thuộc tính của Long Văn tại Tiêu Ưng. Chỉ rơi từ boss và sự kiện." },
  // No source gives numbers for the three below.
  reroll: { itemId: 38001011, name: "Tịnh Vân Thủy", icon: "TinhVanThuy", price: 60,
    description: "Dùng để tẩy thuộc tính chính của Long Văn tại Tiêu Ưng." },
  growth: { itemId: 38001012, name: "Chú Văn Huyết Ngọc", icon: "ChuVanHuyetNgoc", price: 25,
    description: "Tăng 5 điểm trưởng thành cho Long Văn tại Tiêu Ưng." },
  fineGrowth: { itemId: 38001013, name: "Chú Văn Tinh Ngọc", icon: "ChuVanTinhNgoc",
    description: "Tăng 10 điểm trưởng thành cho Long Văn tại Tiêu Ưng. Chỉ rơi từ boss và sự kiện." },
} as const;
export type TattooMaterial = keyof typeof TATTOO_MATERIALS;
export const TATTOO_GROWTH = { growth: 5, fineGrowth: 10 } as const;
/** The original allows this trade once a day. Here it has no limit. */
export const TATTOO_BRUSH_TRADE = 5;

const decade = (level: number) => Math.min(9, Math.floor(level / 10));
/** Growth points for the next level. */
export const tattooGrowthNeed = (level: number) => level >= TATTOO_MAX_LEVEL ? 0 : [1, 2, 3, 5, 8, 13, 21, 34, 55, 89][decade(level)];

export function growTattoo(tattoo: TattooData, points: number) {
  tattoo.growth += points;
  while (tattoo.level < TATTOO_MAX_LEVEL && tattoo.growth >= tattooGrowthNeed(tattoo.level)) tattoo.growth -= tattooGrowthNeed(tattoo.level++);
  if (tattoo.level >= TATTOO_MAX_LEVEL) tattoo.growth = 0;
}

export function tattooGrowthLeft({ level, growth }: Pick<TattooData, "level" | "growth">) {
  let left = -growth;
  for (let at = level; at < TATTOO_MAX_LEVEL; at++) left += tattooGrowthNeed(at);
  return Math.max(0, left);
}

const BASE_ACCURACY = [90, 150, 270, 390, 510, 630, 750, 870, 990, 1110, 1230];
const BASE_EVASION = [30, 50, 90, 130, 170, 210, 250, 290, 330, 370, 410];
export const tattooBase = (level: number) => ({ accuracy: BASE_ACCURACY[Math.floor(level / 10)], evasion: BASE_EVASION[Math.floor(level / 10)] });

/** Percent of the main lines each star gives, and what the next star costs. */
export const TATTOO_STARS: Readonly<Record<number, { power: number; jade: number; brush?: TattooMaterial; brushes?: number }>> = {
  1: { power: 11, jade: 30 },
  2: { power: 15, jade: 60 },
  3: { power: 22, jade: 120 },
  4: { power: 27, jade: 240 },
  5: { power: 36, jade: 400, brush: "brush1", brushes: 30 },
  6: { power: 49, jade: 400, brush: "brush2", brushes: 60 },
  7: { power: 65, jade: 400, brush: "brush3", brushes: 120 },
  8: { power: 90, jade: 600, brush: "brush4", brushes: 300 },
  9: { power: 118, jade: 0 },
};
export const TATTOO_BRUSHES = ["brush1", "brush2", "brush3", "brush4"] as const;

const LINE_VALUES: Readonly<Record<string, readonly number[]>> = tattooTable.lines;
export const TATTOO_LINES = Object.keys(LINE_VALUES);
export const tattooLineValue = (stat: string, level: number, stars: number) => Math.ceil(LINE_VALUES[stat][level - 1] * TATTOO_STARS[stars].power / 100);
export function tattooLineCount(level: number): readonly [min: number, max: number] {
  return ([[1, 1], [2, 2], [2, 3], [3, 4], [3, 5], [4, 6]] as const)[Math.floor(level / 10)] ?? [4, 7];
}

/** No table gives the odds of each line, so all of them are equal. */
export function rollTattooLines(level: number, random: () => number) {
  const [min, max] = tattooLineCount(level);
  const pool = [...TATTOO_LINES];
  const count = min + Math.min(max - min, Math.floor(random() * (max - min + 1)));
  return Array.from({ length: count }, () => pool.splice(Math.min(pool.length - 1, Math.floor(random() * pool.length)), 1)[0]);
}

export const TATTOO_EXTENDED: Readonly<Record<TattooExtendedKind, { name: string; values: readonly number[]; elements: boolean }>> = {
  life: { name: "Giới hạn Huyết", values: [2, 3, 4, 5, 7, 9, 11, 14, 17, 20], elements: false },
  pierce: { name: "Giảm kháng âm", values: [2, 3, 5, 7, 10, 13, 17, 21, 25, 30], elements: true },
  attack: { name: "Công thuộc tính", values: [40, 60, 80, 120, 160, 220, 280, 340, 420, 500], elements: true },
};
/** Stones to learn the line, then to raise it from each level. */
const EXTENDED_COSTS = [10, 20, 30, 50, 70, 90, 120, 150, 180, 200];
export const tattooExtendedCost = (level: number) => EXTENDED_COSTS[level] ?? 0;
export function tattooExtendedStat(kind: TattooExtendedKind, element: Elements | null) {
  return kind === "life" ? "maxHpPercent" : `${element}${kind === "pierce" ? "ResistanceFloor" : "Attack"}`;
}

export function newTattoo(random: () => number): TattooData {
  return { level: 1, growth: 0, stars: 1, lines: rollTattooLines(1, random), extended: { life: null, pierce: null, attack: null } };
}

export function tattooStats({ level, stars, lines, extended }: TattooData): Record<string, number> {
  const stats: Record<string, number> = { ...tattooBase(level) };
  const add = (stat: string, value: number) => { stats[stat] = (stats[stat] ?? 0) + value; };
  for (const stat of lines) add(stat, tattooLineValue(stat, level, stars));
  for (const kind of Object.keys(TATTOO_EXTENDED) as TattooExtendedKind[]) {
    const line = extended[kind];
    if (line) add(tattooExtendedStat(kind, line.element), TATTOO_EXTENDED[kind].values[line.level - 1]);
  }
  return stats;
}

export function validTattoo(value: unknown): value is TattooData {
  if (!value || typeof value !== "object") return false;
  const { level, growth, stars, lines, extended } = value as TattooData;
  const whole = (number: unknown, min: number, max: number) => Number.isInteger(number) && (number as number) >= min && (number as number) <= max;
  if (!whole(level, 1, TATTOO_MAX_LEVEL) || !whole(growth, 0, Math.max(0, tattooGrowthNeed(level) - 1)) || !whole(stars, 1, TATTOO_MAX_STARS)) return false;
  // Growing keeps the lines, so an old roll can have fewer than its level now allows.
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > tattooLineCount(level)[1] || new Set(lines).size !== lines.length ||
    !lines.every(stat => typeof stat === "string" && Object.hasOwn(LINE_VALUES, stat))) return false;
  if (!extended || typeof extended !== "object" || Object.keys(extended).length !== 3) return false;
  return (Object.keys(TATTOO_EXTENDED) as TattooExtendedKind[]).every(kind => {
    const line = extended[kind];
    if (line === null) return true;
    return !!line && typeof line === "object" && whole(line.level, 1, TATTOO_EXTENDED_MAX) &&
      (TATTOO_EXTENDED[kind].elements ? ["ice", "fire", "mystic", "poison"].includes(line.element!) : line.element === null);
  });
}
