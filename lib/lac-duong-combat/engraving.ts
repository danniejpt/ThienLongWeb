import table from "../../research/lac-duong-equipment/engraving.json";

/** Engravings: 42 kinds of ten levels, their advancement (tinh hội) of 50 levels and the special features it opens.
 * Tables come from the original DiaowenInfo, DWJinJieInfo, DWJinJieTeXing and DWJinJieTeXingShengJi rows. */

export const ENGRAVING_LEVEL = 52;
export const ENGRAVING_MAX_LEVEL = 10;
export const ENGRAVING_COMPOSE_FEE = 50_000;
export const ENGRAVING_REMOVE_FEE = 50_000;
export const ENGRAVING_TRANSFER_FEE = 100_000;
export const ENGRAVING_TRANSFER_LEVEL = 50;
export const ADVANCE_LEVEL = 4;
export const ADVANCE_FEE = 500_000;
export const ADVANCE_MAX = 50;
export const FEATURE_ADVANCE = 5;
export const FEATURE_MAX_LEVEL = 10;
export const ENGRAVING_MAX_COUNT = 9_999;

export const ENGRAVING_MATERIALS = {
  silk: { itemId: 20310166, name: "Kim Tàm Ti", icon: "Tattoo_1", price: 2,
    description: "Dùng để nâng cấp điêu văn và tăng tinh hội tại Trương Hàng Long." },
  solvent: { itemId: 30503149, name: "Dung Dịch Khắc Điêu Văn", icon: "Tattoo_3", price: 20,
    description: "Dùng để khắc điêu văn vào trang bị tại Trương Hàng Long." },
  powder: { itemId: 30503150, name: "Dung Kim Phấn", icon: "Tattoo_2", price: 20,
    description: "Dùng để tháo điêu văn khỏi trang bị tại Trương Hàng Long. Điêu văn giữ nguyên cấp." },
  dye: { itemId: 20310169, name: "Đan Thanh", icon: "Tattoo_5", price: 2,
    description: "Dùng cùng bản vẽ để hợp thành điêu văn tại Trương Hàng Long." },
  paper: { itemId: 20502009, name: "Hoàng Chỉ", icon: "CommonLiveSkill_8", price: 1,
    description: "Dùng cùng bản vẽ để hợp thành một số điêu văn tại Trương Hàng Long." },
  spiritSilk: { itemId: 20310174, name: "Linh Tàm Ti", icon: "LinhTamTi",
    description: "Tăng 5 điểm tinh hội điêu văn tại Trương Hàng Long. Chỉ rơi từ boss và sự kiện." },
  featurePaint: { itemId: 20310175, name: "Miêu Kim Thái", icon: "MieuKimThai",
    description: "Dùng để nâng đặc tính điêu văn từ cấp 3 trở lên tại Trương Hàng Long. Chỉ rơi từ boss và sự kiện." },
} as const;

/** Which equip points each rule of the table fits. */
const RULES: Readonly<Record<number, { name: string; points: readonly number[] }>> = {
  1: { name: "Nhẫn, hộ phù", points: [6, 11, 12, 13] }, 2: { name: "Hạng liên", points: [7] }, 3: { name: "Hài", points: [4] },
  4: { name: "Yêu đai", points: [5] }, 5: { name: "Vũ khí", points: [0] }, 6: { name: "Mão", points: [1] },
  7: { name: "Y phục", points: [16] }, 8: { name: "Hộ thủ", points: [3] }, 9: { name: "Hộ uyển", points: [14] }, 10: { name: "Hộ kiên", points: [15] },
};
const ELEMENT_NAMES = { ice: "Băng", fire: "Hỏa", mystic: "Huyền", poison: "Độc" };
const STAT_NAMES: Readonly<Record<string, string>> = {
  strength: "Cường Lực", spirit: "Nội Lực", vitality: "Thể Lực", willpower: "Trí Lực", agility: "Thân Pháp",
  skill1: "Vong Vô", skill2: "Minh Tưởng", skill5: "Ngự Kình", skill6: "Bạo Nộ",
  ...Object.fromEntries(Object.entries(ELEMENT_NAMES).flatMap(([element, name]) => [
    [`${element}Attack`, `${name} Công`], [`${element}Resistance`, `Kháng ${name}`], [`${element}ResistanceReduction`, `Giảm Kháng ${name}`]])),
};
/** The skill each necklace engraving strengthens, by its place in the list of a school. */
const SKILL_PLACES = { skill1: 0, skill2: 2, skill5: 14, skill6: 17 } as const;
export type EngravedSkill = keyof typeof SKILL_PLACES;
const SKILL_TEXTS: Readonly<Record<EngravedSkill, string>> = {
  skill1: "chiêu đầu của tâm pháp 1", skill2: "chiêu đầu của tâm pháp 2", skill5: "chiêu 2 của tâm pháp 5", skill6: "chiêu đầu của tâm pháp 6",
};
export const engravedSkillId = (schoolId: number, skill: EngravedSkill) => 281 + 30 * schoolId + SKILL_PLACES[skill];
const isSkill = (stat: string): stat is EngravedSkill => Object.hasOwn(SKILL_PLACES, stat);

const FIRST_PRODUCT = 30110001, FIRST_BLUEPRINT = 30120001;
export const ENGRAVINGS = table.kinds.map((kind, index) => ({
  ...kind, id: index, name: `${STAT_NAMES[kind.stat]} (${RULES[kind.rule].name.toLowerCase()})`, slotName: RULES[kind.rule].name, points: RULES[kind.rule].points,
  blueprintId: FIRST_BLUEPRINT + index, blueprintIcon: kind.blueprint,
}));
export type EngravingKind = typeof ENGRAVINGS[number];
export const engravingProductId = (kind: number, level: number) => FIRST_PRODUCT + kind * 10 + level - 1;
export function engravingProduct(itemId: number) {
  const index = itemId - FIRST_PRODUCT;
  if (index < 0 || index >= ENGRAVINGS.length * 10) return;
  return { kind: Math.floor(index / 10), level: index % 10 + 1 };
}
const productIcon = (kind: EngravingKind, level: number) => kind.icons[Math.floor((level - 1) / 3)];
export const engravingIcon = (kind: number, level: number) => productIcon(ENGRAVINGS[kind], level);

export const ENGRAVING_PRODUCTS = ENGRAVINGS.flatMap(kind => Array.from({ length: ENGRAVING_MAX_LEVEL }, (_, index) => ({
  itemId: engravingProductId(kind.id, index + 1), name: `Điêu Văn: ${kind.name} cấp ${index + 1}`, icon: productIcon(kind, index + 1),
  description: `Khắc vào ${kind.slotName.toLowerCase()} tại Trương Hàng Long.` })));
/** The price of a blueprint is ours. */
export const ENGRAVING_BLUEPRINTS = ENGRAVINGS.map(kind => ({ itemId: kind.blueprintId, name: `Bản Vẽ Điêu Văn: ${kind.name}`, icon: kind.blueprintIcon, price: 50,
  description: `Dùng để hợp thành điêu văn ${kind.name} cấp 1 tại Trương Hàng Long.` }));

const ADVANCE_TOOLS: Readonly<Record<number, number>> = { 0: 30900200, 7: 30900204, 16: 30900205, 1: 30900206, 15: 30900207, 14: 30900208, 3: 30900209, 5: 30900210,
  4: 30900211, 6: 30900212, 11: 30900212, 12: 30900213, 13: 30900213 };
const TOOL_NAMES: Readonly<Record<number, string>> = { 30900200: "Vũ Khí", 30900204: "Hạng Liên", 30900205: "Y Phục", 30900206: "Mão", 30900207: "Hộ Kiên", 30900208: "Hộ Uyển",
  30900209: "Hộ Thủ", 30900210: "Yêu Đai", 30900211: "Hài", 30900212: "Nhẫn", 30900213: "Hộ Phù" };
export const ADVANCE_TOOL_ITEMS = Object.entries(TOOL_NAMES).map(([id, name]) => ({ itemId: Number(id), name: `Tinh Hội Thạch - ${name}`, icon: "TinhHoiCu",
  description: `Dùng để mở tinh hội cho điêu văn trên ${name.toLowerCase()} tại Trương Hàng Long. Chỉ rơi từ boss và sự kiện.` }));
export const advanceTool = (equipPoint: number) => ADVANCE_TOOL_ITEMS.find(({ itemId }) => itemId === ADVANCE_TOOLS[equipPoint]);

export const ENGRAVING_FEATURES: Readonly<Record<number, { id: number; name: string; text: (value: number) => string; values: readonly number[]; cap: number; divisor: number; bookId: number; idle?: true }>> =
  Object.fromEntries(([
    [2, "Băng Tiễn", v => `Chiêu đầu của tâm pháp 1 có 2% cơ hội gây thêm sát thương bằng ${v}% thuộc tính công cao nhất lên tối đa 6 mục tiêu trong 5 mét`],
    [3, "Mãnh Kích", v => `Chiêu đầu của tâm pháp 1 có ${v}% cơ hội gây sát thương gấp đôi`],
    [4, "Phá Phủ", v => `Chuyển ${v}% ngoại thủ thành ngoại công`],
    [5, "Trầm Chu", v => `Chuyển ${v}% nội thủ thành nội công`],
    [6, "Tấn Ảnh", v => `Ẩn độn sơ cấp hồi nhanh hơn ${v} giây`],
    [7, "Sinh Tân", v => `Món ăn bí chế mạnh hơn ${v}%`],
    [8, "Di Thần", v => `Dược phẩm bí chế 20 giây kéo dài thêm ${v} giây`],
    [9, "Tàn Độc", v => `Mỗi lần mục tiêu mất Huyết vì trúng độc hoặc nguyền rủa mất thêm ${v}`],
    [10, "Phần Nội", v => `Mỗi lần mục tiêu mất Huyết vì thiêu đốt mất thêm ${v}`],
    [11, "Tật Hành", v => `Tốc độ di chuyển tăng ${v}%, không tính khi cưỡi thú`],
    [13, "Ngự Kháng", v => `${v}% cơ hội miễn sát thương phải nhận`],
    [14, "Cấp Thủ", v => `Khi gây sát thương, 6% cơ hội hồi Huyết bằng ${v}% sát thương, tối đa 5% giới hạn Huyết mỗi chiêu. Đánh quái chỉ hồi một nửa`],
    [15, "Vụ Viễn", v => `Chiêu đầu của tâm pháp 1 đánh xa thêm ${v} mét, không quá 15 mét`],
    [16, "Thừa Hư", (v, raw) => `Khi gây sát thương, 10% cơ hội làm mục tiêu mất thêm ${v}% sát thương đó vào Huyết và ${format(raw / 3)}% vào Khí`],
    [17, "Quyết Tâm", v => `Tỷ lệ hội tâm tăng ${v}%`],
    [18, "Ngưng Vọng", v => `Tỷ lệ đánh trúng tăng ${v}%`],
    [20, "Xuyên Tâm", v => `Khi đánh hội tâm, 25% cơ hội tăng ${v}% sát thương`],
    [22, "Ai Băng", v => `Mỗi 200 điểm giảm kháng băng vượt kháng băng mục tiêu thành ${v} điểm giảm kháng âm, tối đa 16`],
    [23, "Khấp Hỏa", v => `Mỗi 200 điểm giảm kháng hỏa vượt kháng hỏa mục tiêu thành ${v} điểm giảm kháng âm, tối đa 16`],
    [24, "Bi Huyền", v => `Mỗi 200 điểm giảm kháng huyền vượt kháng huyền mục tiêu thành ${v} điểm giảm kháng âm, tối đa 16`],
    [25, "Thê Độc", v => `Mỗi 200 điểm giảm kháng độc vượt kháng độc mục tiêu thành ${v} điểm giảm kháng âm, tối đa 16`],
    [26, "Vô Ảnh", v => `Tỷ lệ né tránh tăng ${v}%`],
    [27, "Bế Tức", v => `Phong huyệt do bạn gây ra kéo dài thêm ${v}%`],
    [28, "Cương Tử", v => `Tê liệt do bạn gây ra kéo dài thêm ${v}%`],
    [29, "Dao Dạ", v => `Thất minh do bạn gây ra kéo dài thêm ${v}%`],
    [30, "Vĩnh Cố", v => `Phong ấn do bạn gây ra kéo dài thêm ${v}%`],
    [31, "Tán Khí", v => `Tán công do bạn gây ra kéo dài thêm ${v}%`],
    [32, "Thông Mạch", v => `Bạn bị phong huyệt ngắn hơn ${v}%`],
    [33, "Phục Kiện", v => `Bạn bị tê liệt ngắn hơn ${v}%`],
    [34, "Trục Quang", v => `Bạn bị thất minh ngắn hơn ${v}%`],
    [35, "Phá Cấm", v => `Bạn bị phong ấn ngắn hơn ${v}%`],
    [36, "An Thần", v => `Bạn bị tán công ngắn hơn ${v}%`],
  ] as [number, string, (value: string, raw: number) => string][]).map(([id, name, text]) => {
    const { values, cap, divisor, book } = table.features[String(id) as keyof typeof table.features];
    // This game has no feast and no 20-second medicine, so these two would do nothing.
    return [id, { id, name, text: (value: number) => text(format(value), value), values, cap, divisor, bookId: book, ...((id === 7 || id === 8) && { idle: true as const }) }];
  }));
function format(value: number) { return Number(value.toFixed(2)).toLocaleString("vi-VN"); }
export const USABLE_FEATURES = Object.values(ENGRAVING_FEATURES).filter(feature => !feature.idle);
export const featureValue = (id: number, level: number) => ENGRAVING_FEATURES[id].values[level - 1] / ENGRAVING_FEATURES[id].divisor;
export const FEATURE_BOOKS = USABLE_FEATURES.map(({ bookId, name, text, values, divisor }) => ({ itemId: bookId, name: `Văn Khắc: ${name}`, icon: "DacTinhThu",
  description: `Học hoặc nâng đặc tính điêu văn ${name} tại Trương Hàng Long. Cấp 10: ${text(values[9] / divisor)}. Chỉ rơi từ boss và sự kiện.` }));
/** Books, money and Miêu Kim Thái for the next level, by the current level. */
export const FEATURE_STEPS = [[1, 200_000, 0], [1, 200_000, 0], [2, 400_000, 0], [3, 600_000, 2], [4, 800_000, 8], [5, 1_000_000, 15], [6, 1_200_000, 25],
  [7, 1_400_000, 40], [8, 1_600_000, 65], [9, 1_800_000, 100]].map(([books, fee, paint]) => ({ books, fee, paint }));

export type EngravingData = {
  kind: number;
  level: number;
  /** Advancement level, and the points towards the next one. */
  advance?: number;
  exp?: number;
  feature?: number;
};

export const fitsEngraving = (kind: number, equipPoint: number) => !!ENGRAVINGS[kind]?.points.includes(equipPoint);
export const engravingRaiseCost = ({ kind, level }: Pick<EngravingData, "kind" | "level">) => ENGRAVINGS[kind].silk[level - 1] ?? 0;
export const advanceCap = (level: number) => Math.min(ADVANCE_MAX, level * 5);
export const advanceNeed = (advance: number) => advance >= ADVANCE_MAX ? 0 : table.advance[advance - 1][0];

/** Points until the advancement reaches the cap of this engraving level. */
export function advanceLeft({ level, advance = 0, exp = 0 }: EngravingData) {
  let left = -exp;
  for (let at = advance; at < advanceCap(level); at++) left += advanceNeed(at);
  return Math.max(0, left);
}
export function temperEngraving(engraving: EngravingData, points: number) {
  let { advance = 0, exp = 0 } = engraving;
  exp += points;
  while (advance < advanceCap(engraving.level) && exp >= advanceNeed(advance)) exp -= advanceNeed(advance++);
  // A last Linh Tàm Ti may give more than is needed.
  if (advance >= advanceCap(engraving.level)) exp = 0;
  engraving.advance = advance;
  engraving.exp = exp;
}
/** What undoing the advancement gives back, and its fee in KNB. */
export function advanceRefund({ advance = 0, exp = 0 }: EngravingData) {
  let points = exp;
  for (let at = 1; at < advance; at++) points += advanceNeed(at);
  const silk = Math.ceil(points / 5);
  return { silk, knb: Math.ceil(silk * 98 * 0.4) };
}

export function engravingValue({ kind, level, advance = 0 }: EngravingData) {
  const { stat, values } = ENGRAVINGS[kind];
  const [, primary, element, flat, tenfold] = advance ? table.advance[advance - 1] : [0, 0, 0, 0, 0];
  const extra = stat === "skill1" ? flat : isSkill(stat) ? tenfold / 10 : /Attack|Resistance/.test(stat) ? element : primary;
  return { stat, value: values[level - 1] + extra };
}
export function engravingStats(engraving: EngravingData): Record<string, number> {
  const { stat, value } = engravingValue(engraving);
  return isSkill(stat) ? {} : { [stat]: value };
}
export function engravingSkill(engraving: EngravingData) {
  const { stat, value } = engravingValue(engraving);
  return isSkill(stat) ? { skill: stat, value } : undefined;
}
export function engravingText(engraving: EngravingData, statName: (stat: string) => string) {
  const { stat, value } = engravingValue(engraving);
  if (!isSkill(stat)) return `${statName(stat)} +${format(value)}`;
  return `Sát thương ${SKILL_TEXTS[stat]} +${format(value)}${stat === "skill1" ? "" : "%"}`;
}

/** The level this character has learned of each feature. */
export type EngravingFeatures = Record<number, number>;
/** The same feature on several pieces adds up to its cap. */
export function activeFeatures(engravings: Iterable<EngravingData | undefined>, learned: EngravingFeatures | undefined) {
  const totals: Record<number, number> = {};
  for (const engraving of engravings) {
    const id = engraving?.feature;
    const level = id === undefined ? 0 : learned?.[id] ?? 0;
    if (!id || !level) continue;
    const { values, cap } = ENGRAVING_FEATURES[id];
    totals[id] = Math.min(cap, (totals[id] ?? 0) + values[level - 1]);
  }
  return Object.fromEntries(Object.entries(totals).map(([id, value]) => [id, value / ENGRAVING_FEATURES[Number(id)].divisor]));
}

const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
export function validEngraving(value: unknown, equipPoint: number): value is EngravingData {
  if (!value || typeof value !== "object") return false;
  const { kind, level, advance, exp, feature } = value as EngravingData;
  if (!whole(kind, 0, ENGRAVINGS.length - 1) || !whole(level, 1, ENGRAVING_MAX_LEVEL) || !fitsEngraving(kind, equipPoint)) return false;
  if (advance === undefined) return exp === undefined && feature === undefined;
  if (level < ADVANCE_LEVEL || !whole(advance, 1, advanceCap(level)) || !whole(exp, 0, Math.max(0, advanceNeed(advance) - 1))) return false;
  return feature === undefined || (advance >= FEATURE_ADVANCE && !!ENGRAVING_FEATURES[feature] && !ENGRAVING_FEATURES[feature].idle);
}
export function validFeatures(value: unknown): value is EngravingFeatures {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value as EngravingFeatures).every(([id, level]) => !!ENGRAVING_FEATURES[Number(id)] && !ENGRAVING_FEATURES[Number(id)].idle &&
    String(Number(id)) === id && whole(level, 1, FEATURE_MAX_LEVEL));
}
