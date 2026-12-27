import type { CombatEffect, CombatStatus, DamageChannel, Elements } from "./model";

/** The guild command token: five grades, eight stars, up to three extended lines, four Tứ Tượng jewels and one passive skill.
 * Tables come from the original RLBase, RLStar, RLAttrEx, RLGemLevel and RSSkill rows. Values marked "suy ra" have no known row. */

/** This game has no guild contribution, so each point is paid in KNB. */
const KNB_PER_CONTRIBUTION = 10;

export const TOKEN_SLOT = 20;
export const TOKEN_MAX_STARS = 8;
export const TOKEN_JEWEL_MAX_LEVEL = 50;
export const TOKEN_LEVEL = 80;
export const TOKEN_CLAIM_KNB = 100 * KNB_PER_CONTRIBUTION;
export const TOKEN_JEWEL_KNB = 50 * KNB_PER_CONTRIBUTION;
/** The skill books cost no fixed price in any source. This one is ours. */
export const TOKEN_LEARN_KNB = 3_000;
export const TOKEN_STAR_FEE = 20_000;
export const TOKEN_REFORGE_FEE = 20_000;
export const TOKEN_JEWEL_UP_FEE = 50_000;
export const TOKEN_JEWEL_FEE = 100_000;
export const TOKEN_SKILL_FEE = 100_000;
export const TOKEN_MAX_TRIES = 50;

export type TokenGrade = 1 | 2 | 3 | 4 | 5;
export type TokenStars = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type TokenJewel = { id: string; level: number };
export type TokenData = {
  stars: TokenStars;
  /** Failed tries at the next star. Enough of them guarantee it. */
  fails: number;
  lines: (string | null)[];
  jewels: (TokenJewel | null)[];
  skill: number | null;
};

/** Accuracy is known for grade 5 only (1460). The lower grades are even steps towards it, suy ra. */
export const TOKEN_GRADES: Readonly<Record<TokenGrade, { itemId: number; name: string; icon: string; accuracy: number;
  jewels: number; lines: number; upgradeKnb?: number }>> = {
  1: { itemId: 10158001, name: "Giang Hồ Lệnh", icon: "EquipLingPai_1", accuracy: 292, jewels: 1, lines: 0, upgradeKnb: 200 * KNB_PER_CONTRIBUTION },
  2: { itemId: 10158002, name: "Kim Lan Lệnh", icon: "EquipLingPai_2", accuracy: 584, jewels: 2, lines: 1, upgradeKnb: 300 * KNB_PER_CONTRIBUTION },
  3: { itemId: 10158003, name: "Tụ Nghĩa Lệnh", icon: "EquipLingPai_3", accuracy: 876, jewels: 3, lines: 2, upgradeKnb: 400 * KNB_PER_CONTRIBUTION },
  4: { itemId: 10158004, name: "Sáp Huyết Lệnh", icon: "EquipLingPai_4", accuracy: 1168, jewels: 4, lines: 3, upgradeKnb: 500 * KNB_PER_CONTRIBUTION },
  5: { itemId: 10158005, name: "Bá Vương Lệnh", icon: "EquipLingPai_5", accuracy: 1460, jewels: 4, lines: 3 },
};
const GRADE_BY_ITEM = new Map(Object.entries(TOKEN_GRADES).map(([grade, { itemId }]) => [itemId, Number(grade) as TokenGrade]));
export const tokenGrade = (itemId: number) => GRADE_BY_ITEM.get(itemId);

/** `power` scales the extended lines. `chance` and `sure` are for reaching the next star. */
export const TOKEN_STARS: Readonly<Record<TokenStars, { power: number; chance: number; sure: number }>> = {
  1: { power: 10, chance: 0.5, sure: 5 },
  2: { power: 14, chance: 0.2, sure: 20 },
  3: { power: 20, chance: 0.1, sure: 40 },
  4: { power: 28, chance: 0.02, sure: 100 },
  5: { power: 40, chance: 0.01, sure: 200 },
  6: { power: 55, chance: 0.005, sure: 200 },
  7: { power: 75, chance: 0.001, sure: 200 },
  8: { power: 100, chance: 0, sure: 0 },
};

/** What a line gives at full power, and how often it comes up out of 10,000. */
export const TOKEN_LINES: Readonly<Record<string, { value: number; weight: number }>> = {
  maxHp: { value: 10190, weight: 600 },
  maxMp: { value: 9396, weight: 1300 },
  iceResistanceReduction: { value: 40, weight: 400 },
  fireResistanceReduction: { value: 40, weight: 400 },
  mysticResistanceReduction: { value: 40, weight: 400 },
  poisonResistanceReduction: { value: 40, weight: 400 },
  allPrimaryAttributes: { value: 42, weight: 1300 },
  criticalAttack: { value: 12, weight: 1300 },
  criticalDefense: { value: 10, weight: 1300 },
  externalAttackPercent: { value: 10, weight: 1300 },
  internalAttackPercent: { value: 10, weight: 1300 },
};
const LINE_WEIGHT = Object.values(TOKEN_LINES).reduce((sum, { weight }) => sum + weight, 0);

export const tokenLineValue = (stat: string, stars: TokenStars) => Math.round(TOKEN_LINES[stat].value * TOKEN_STARS[stars].power / 100);

export function rollTokenLine(random: () => number) {
  let pick = random() * LINE_WEIGHT;
  const lines = Object.entries(TOKEN_LINES);
  return (lines.find(([, { weight }]) => (pick -= weight) < 0) ?? lines[lines.length - 1])[0];
}

export type TokenJewelColor = "red" | "green" | "blue" | "yellow";
export const TOKEN_JEWEL_COLORS: Readonly<Record<TokenJewelColor, { name: string; icon: string }>> = {
  red: { name: "Chu Tước Bảo Châu", icon: "BaoChau_ChuTuoc" },
  green: { name: "Thanh Long Bảo Châu", icon: "BaoChau_ThanhLong" },
  blue: { name: "Huyền Vũ Bảo Châu", icon: "BaoChau_HuyenVu" },
  yellow: { name: "Bạch Hổ Bảo Châu", icon: "BaoChau_BachHo" },
};

/** Value at level 50. Health, mystic attack, poison resistance and evasion match recorded tooltips. The rest are suy ra. */
export const TOKEN_JEWELS: Readonly<Record<string, { color: TokenJewelColor; value: number }>> = {
  strength: { color: "red", value: 139 },
  spirit: { color: "red", value: 139 },
  willpower: { color: "red", value: 138 },
  vitality: { color: "red", value: 138 },
  agility: { color: "red", value: 75 },
  maxHp: { color: "red", value: 12359 },
  iceAttack: { color: "green", value: 170 },
  fireAttack: { color: "green", value: 170 },
  mysticAttack: { color: "green", value: 170 },
  poisonAttack: { color: "green", value: 170 },
  iceResistance: { color: "blue", value: 47 },
  fireResistance: { color: "blue", value: 47 },
  mysticResistance: { color: "blue", value: 47 },
  poisonResistance: { color: "blue", value: 47 },
  externalAttack: { color: "yellow", value: 676 },
  internalAttack: { color: "yellow", value: 676 },
  externalDefense: { color: "yellow", value: 673 },
  internalDefense: { color: "yellow", value: 673 },
  accuracy: { color: "yellow", value: 753 },
  evasion: { color: "yellow", value: 251 },
};

/** Every jewel grows along the health jewel: 2069 at level 1 and 210 more each level. */
export function tokenJewelValue({ id, level }: TokenJewel) {
  return Math.round(TOKEN_JEWELS[id].value * (2069 + 210 * (level - 1)) / 12359);
}

/** Phỉ Thúy Tâm Tinh for each step up. Every three levels the price rises by one more than it last did. */
export const TOKEN_JEWEL_COSTS: readonly number[] = Array.from({ length: TOKEN_JEWEL_MAX_LEVEL - 1 }, (_, index) => {
  const tier = Math.floor(index / 3);
  return 6 + tier * (tier + 1) / 2;
});

export function tokenJewelCost(level: number, levels: number) {
  return TOKEN_JEWEL_COSTS.slice(level - 1, level - 1 + levels).reduce((sum, cost) => sum + cost, 0);
}

/** Breaking a jewel returns what went into it. The original table gives 126 of the 142 stones of the last level back. */
export function tokenJewelRefund(level: number) {
  return tokenJewelCost(1, level - 1) - (level === TOKEN_JEWEL_MAX_LEVEL ? 16 : 0);
}

/** A material without a price is not on sale. It drops from bosses and events. */
export const TOKEN_MATERIALS = {
  star: { itemId: 38000961, name: "Hoán Linh Dịch", icon: "HoanLinhDich",
    description: "Dùng để tăng cấp sao Lệnh Bài tại Khổng Tướng Như. Rơi từ boss và sự kiện." },
  reforge: { itemId: 38000962, name: "Thiên Hoang Tinh Thạch", icon: "ThienHoangTinhThach", price: 10,
    description: "Dùng để tẩy luyện thuộc tính mở rộng của Lệnh Bài tại Khổng Tướng Như." },
  jewel: { itemId: 38000963, name: "Phỉ Thúy Tâm Tinh", icon: "PhiThuyTamTinh", price: 3,
    description: "Dùng để thăng cấp Tứ Tượng Bảo Châu trên Lệnh Bài tại Khổng Tướng Như." },
} as const;
export const TOKEN_MATERIAL_STACK = 9_999;

export function newToken(): TokenData {
  return { stars: 1, fails: 0, lines: [], jewels: [null], skill: null };
}

/** Lines and jewels only. The base accuracy belongs to the item. */
export function tokenStats({ stars, lines, jewels }: TokenData): Record<string, number> {
  const stats: Record<string, number> = {};
  const add = (stat: string, value: number) => { stats[stat] = (stats[stat] ?? 0) + value; };
  for (const stat of lines) if (stat) add(stat, tokenLineValue(stat, stars));
  for (const jewel of jewels) if (jewel) add(jewel.id, tokenJewelValue(jewel));
  return stats;
}

export function validToken(value: unknown, grade: TokenGrade): value is TokenData {
  if (!value || typeof value !== "object") return false;
  const { stars, fails, lines, jewels, skill } = value as TokenData;
  const whole = (number: unknown, min: number, max: number) => Number.isInteger(number) && (number as number) >= min && (number as number) <= max;
  if (!whole(stars, 1, TOKEN_MAX_STARS) || !whole(fails, 0, Math.max(0, TOKEN_STARS[stars].sure - 1))) return false;
  const open = TOKEN_GRADES[grade];
  if (!Array.isArray(lines) || lines.length !== open.lines || !Array.isArray(jewels) || jewels.length !== open.jewels) return false;
  if (!lines.every(stat => stat === null || (typeof stat === "string" && Object.hasOwn(TOKEN_LINES, stat)))) return false;
  const colors = new Set<string>();
  for (const jewel of jewels) {
    if (jewel === null) continue;
    if (typeof jewel !== "object" || !Object.hasOwn(TOKEN_JEWELS, jewel.id) || !whole(jewel.level, 1, TOKEN_JEWEL_MAX_LEVEL)) return false;
    const { color } = TOKEN_JEWELS[jewel.id];
    if (colors.has(color)) return false;
    colors.add(color);
  }
  return skill === null || (grade === 5 && TOKEN_SKILLS.has(skill));
}

type SkillStep = { text: string; effect: CombatEffect; cooldownMs?: number };
type TokenSkill = { id: number; name: string; icon: string; step: (star: number) => SkillStep };

export const TOKEN_SKILL_CHANCE = 21;
export const TOKEN_SKILL_COOLDOWN_MS = 30_000;
/** All skills share this cooldown, so changing tokens or skills cannot reset it. */
export const TOKEN_COOLDOWN_KEY = "commandToken";
/** The first six come with the token. The others are learned once. */
export const TOKEN_FREE_SKILLS = 6;

const combatIcon = (name: string) => `/assets/lac-duong-local/combat/icons/${name}.png`;
const CONTROL_COOLDOWN = [65, 60, 55, 50, 45, 40, 35, 30].map(seconds => seconds * 1_000);
/** The original data gives no length for the transformation. */
const POLYMORPH_MS = 3_000;
const decimal = (value: number) => String(value).replace(".", ",");
const EVERY_LOCK: Pick<CombatStatus, "actionLocks"> = { actionLocks: ["action1", "action2"] };

function status(skill: number, star: number, label: string, icon: string, seconds: number, kind: CombatStatus["kind"],
  description: string, rest: Partial<CombatStatus>): CombatEffect {
  return { kind: "status", recipient: kind === "buff" ? "player" : "dummy", status: {
    id: 7_000_000 + skill * 100 + star * 10, label, iconUrl: combatIcon(icon), clientDescription: `${label}: ${description}`, kind,
    durationMs: seconds * 1_000, exclusiveGroup: 7_000_000 + skill, priority: star, ...rest } };
}

const ELEMENT_NAMES: Readonly<Record<Elements, string>> = { ice: "băng", fire: "hỏa", mystic: "huyền", poison: "độc" };
const CHANNEL_NAMES: Readonly<Record<DamageChannel, string>> = { external: "ngoại công", internal: "nội công", ice: "băng công",
  fire: "hỏa công", mystic: "huyền công", poison: "độc công" };

function elementBoost(id: number, name: string, element: Elements): TokenSkill {
  return { id, name, icon: "LingPaiskillbook_1", step: star => {
    const value = [200, 280, 400, 560, 800, 1100, 1500, 2000][star - 1];
    const text = `tăng ${value} ${CHANNEL_NAMES[element]} bản thân trong 2 giây`;
    return { text, effect: status(id, star, name, "Buff2_12", 2, "buff", text, { statChanges: { attack: { [element]: value } } }) };
  } };
}

function elementUnity(id: number, element: Elements): TokenSkill {
  const name = `Tứ Tượng Quy Nhất - ${element === "ice" ? "Băng" : element === "fire" ? "Hỏa" : element === "mystic" ? "Huyền" : "Độc"}`;
  return { id, name, icon: "LingPaiskillbook_2", step: star => {
    const seconds = [2, 3, 4, 5, 6, 7, 8, 10][star - 1];
    const text = `dồn cả bốn loại công thuộc tính thành ${ELEMENT_NAMES[element]} công trong ${seconds} giây`;
    return { text, effect: status(id, star, name, "Buff2_13", seconds, "buff", text, { convertElements: element }) };
  } };
}

const SMALL_PERCENT = [1, 1, 2, 2, 4, 5, 7, 10];
const BLOCK_SECONDS = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5];

/** Skill 18 does not exist, and the sources disagree about 12 and 14, so those stay out. */
const SKILL_LIST: readonly TokenSkill[] = [
  elementBoost(1, "Hàn Băng Hóa Kình", "ice"),
  elementBoost(2, "Viêm Khí Hóa Kình", "fire"),
  elementBoost(3, "Huyền Pháp Hóa Kình", "mystic"),
  elementBoost(4, "Bách Độc Hóa Kình", "poison"),
  { id: 5, name: "Liễm Thần Quan Quang", icon: "LingPaiskillbook_3", step: star => {
    const text = `giảm ${SMALL_PERCENT[star - 1]}% chính xác của mục tiêu trong 10 giây`;
    return { text, effect: status(5, star, "Liễm Thần Quan Quang", "Buff1_5", 10, "debuff", text, { accuracyPercent: -SMALL_PERCENT[star - 1] }) };
  } },
  { id: 6, name: "Bằng Hư Ngự Phong", icon: "LingPaiskillbook_3", step: star => {
    const text = `tăng ${SMALL_PERCENT[star - 1]}% né tránh bản thân trong 10 giây`;
    return { text, effect: status(6, star, "Bằng Hư Ngự Phong", "Buff2_8", 10, "buff", text, { evasionPercent: SMALL_PERCENT[star - 1] }) };
  } },
  elementUnity(7, "ice"),
  elementUnity(8, "fire"),
  elementUnity(9, "mystic"),
  elementUnity(10, "poison"),
  { id: 11, name: "Khí Định Thần Nhàn", icon: "LingPaiskillbook_3", step: star => {
    const value = [10, 20, 30, 50, 70, 90, 120, 150][star - 1];
    const text = `tăng ${value} hội thủ bản thân trong 10 giây`;
    return { text, effect: status(11, star, "Khí Định Thần Nhàn", "Buff2_10", 10, "buff", text, { statChanges: { criticalDefense: value } }) };
  } },
  { id: 13, name: "Cương Khí Hộ Thể", icon: "LingPaiskillbook_4", step: star => {
    const amount = [3000, 5000, 7000, 10000, 13000, 16000, 20000, 25000][star - 1];
    const text = `tạo khiên chặn ${amount.toLocaleString("vi-VN")} sát thương trong 10 giây`;
    return { text, effect: status(13, star, "Cương Khí Hộ Thể", "Buff5_1", 10, "buff", text, { absorb: { amount, percent: 100 } }) };
  } },
  { id: 15, name: "Khí Xung Tiêu Hán", icon: "LingPaiskillbook_3", step: star => {
    const value = [30, 50, 70, 90, 110, 130, 150, 180][star - 1];
    const text = `tăng ${value}% nộ khí nhận được trong 10 giây`;
    return { text, effect: status(15, star, "Khí Xung Tiêu Hán", "Buff5_6", 10, "buff", text, { rageGainPercent: value }) };
  } },
  { id: 16, name: "Thập Tam Thái Bảo", icon: "LingPaiskillbook_4", step: star => {
    const seconds = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5][star - 1];
    const choices = (Object.keys(CHANNEL_NAMES) as DamageChannel[]).map((channel, index) => {
      const effect = status(16, star, "Thập Tam Thái Bảo", "Buff5_1", seconds, "buff",
        `miễn sát thương ${CHANNEL_NAMES[channel]} trong ${decimal(seconds)} giây`, { immuneChannels: [channel] });
      if (effect.kind !== "status") throw new Error("Expected a status");
      return { ...effect.status, id: effect.status.id + index + 1 };
    });
    return { text: `miễn sát thương của một trong sáu hệ công, chọn ngẫu nhiên, trong ${decimal(seconds)} giây`,
      effect: { kind: "randomStatus", recipient: "player", choices } };
  } },
  { id: 17, name: "Dục Huyết Tàn Thương", icon: "LingPaiskillbook_5", step: star => {
    const seconds = [15, 17, 19, 22, 25, 28, 31, 35][star - 1];
    const text = `làm mục tiêu mất 100 Huyết mỗi giây trong ${seconds} giây`;
    return { text, effect: status(17, star, "Dục Huyết Tàn Thương", "Buff1_4", seconds, "debuff", text, { intervalMs: 1_000,
      tickEffects: [{ kind: "damage", recipient: "dummy", flat: 100, flatOnly: true, noCritical: true }] }) };
  } },
  { id: 19, name: "Vu Cổ Kỳ Thuật", icon: "LingPaiskillbook_6", step: star => {
    const text = `biến hình mục tiêu, không thể ra chiêu trong ${POLYMORPH_MS / 1_000} giây`;
    return { text, cooldownMs: CONTROL_COOLDOWN[star - 1],
      effect: status(19, star, "Vu Cổ Kỳ Thuật", "Buff0_9", POLYMORPH_MS / 1_000, "debuff", text, EVERY_LOCK) };
  } },
  { id: 20, name: "Hoành Hành Vô Kỵ", icon: "LingPaiskillbook_4", step: star => {
    const text = "miễn mọi sát thương trong 1 giây";
    return { text, cooldownMs: CONTROL_COOLDOWN[star - 1], effect: status(20, star, "Hoành Hành Vô Kỵ", "Buff5_1", 1, "buff", text, { immuneToDamage: true }) };
  } },
  { id: 21, name: "Hư Bất Thụ Bổ", icon: "LingPaiskillbook_5", step: star => {
    const value = 15 + 5 * star;
    const text = `giảm ${value}% trị liệu mục tiêu nhận được trong 5 giây`;
    return { text, effect: status(21, star, "Hư Bất Thụ Bổ", "Buff1_3", 5, "debuff", text, { healingPercent: -value }) };
  } },
  { id: 22, name: "Mục Huyễn Thần Mê", icon: "LingPaiskillbook_6", step: star => {
    const text = "làm mục tiêu choáng trong 0,5 giây";
    return { text, cooldownMs: (32 - 2 * star) * 1_000, effect: status(22, star, "Mục Huyễn Thần Mê", "Buff6_13", 0.5, "debuff", text,
      { ...EVERY_LOCK, moveLocked: true }) };
  } },
  { id: 23, name: "Tu La Lâm Thế", icon: "LingPaiskillbook_1", step: star => {
    const text = "chắc chắn hội công trong 5 giây hoặc 2 đòn đánh";
    return { text, cooldownMs: CONTROL_COOLDOWN[star - 1], effect: status(23, star, "Tu La Lâm Thế", "Buff2_12", 5, "buff", text, { criticalHits: 2 }) };
  } },
  { id: 24, name: "Hồi Thiên Phạp Thuật", icon: "LingPaiskillbook_5", step: star => {
    const seconds = BLOCK_SECONDS[star - 1];
    const text = `mục tiêu không nhận được trị liệu trong ${decimal(seconds)} giây`;
    return { text, cooldownMs: star === TOKEN_MAX_STARS ? 45_000 : 50_000,
      effect: status(24, star, "Hồi Thiên Phạp Thuật", "Buff1_3", seconds, "debuff", text, { healingPercent: -100 }) };
  } },
];
export const TOKEN_SKILLS: ReadonlyMap<number, TokenSkill> = new Map(SKILL_LIST.map(skill => [skill.id, skill]));

export function tokenSkillText(id: number, stars: number) {
  const step = TOKEN_SKILLS.get(id)!.step(stars);
  return `Đánh trúng có ${TOKEN_SKILL_CHANCE}% cơ hội ${step.text}. Hồi ${(step.cooldownMs ?? TOKEN_SKILL_COOLDOWN_MS) / 1_000} giây.`;
}

const EFFECT_BASE = 1_000_000;

/** One number names both the skill and its strength, so combat can keep it beside the item effects. */
export function tokenEffectId({ skill, stars }: Pick<TokenData, "skill" | "stars">) {
  return skill === null ? undefined : EFFECT_BASE + skill * 10 + stars;
}

const effects = new Map(SKILL_LIST.flatMap(({ id, step }) => Array.from({ length: TOKEN_MAX_STARS }, (_, index) => {
  const { effect, cooldownMs = TOKEN_SKILL_COOLDOWN_MS } = step(index + 1);
  return [EFFECT_BASE + id * 10 + index + 1, { effect, cooldownMs }] as const;
})));
export const tokenSkillEffect = (effectId: number) => effects.get(effectId);
