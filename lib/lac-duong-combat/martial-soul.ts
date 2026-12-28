import table from "../../research/lac-duong-equipment/martial-soul.json";
import type { CombatEffect, CombatSkill, CombatStatus, DamageChannels, Elements } from "./model";
import { schoolAttributeRates } from "./school-attributes";

/** The martial soul (Võ Hồn): 119 levels, growth, life, composing up to level 7, extended lines and three learned skills.
 * Tables come from the original KFSBase, KFSAttrLevelUp, KFSLevelupExp, KFSSlot, KFSAttrEx and KFSSkillLevelup rows. */

export const SOUL_SLOT = 21;
export const SOUL_LEVEL = 65;
export const SOUL_MAX_LEVEL = 119;
export const SOUL_MAX_LIFE = 300;
export const SOUL_START_GROWTH = 600;
export const SOUL_MAX_COMPOSE = 7;
export const SOUL_LINE_MAX = 10;
export const SOUL_SKILL_MAX = 6;
/** The price of a soul is ours. */
export const SOUL_KNB = 500;
/** By the composing level the soul leaves. */
export const soulComposeFee = (compose: number) => [10_000, 10_000, 15_000, 15_000, 20_000, 20_000][compose - 1];
export const SOUL_LEARN_FEE = 80_000;
export const SOUL_FORGET_FEE = 1_000;
export const SOUL_RENEW_FEE = 50_000;
export const SOUL_FEED_MAX = 999;
/** One point of life for this many blows that landed: EquipmentDamagePoint of the original server. */
export const SOUL_LIFE_HITS = 500;

export type SoulSide = "external" | "internal";
export const SOULS: Readonly<Record<number, { itemId: number; name: string; icon: string; side: SoulSide }>> = {
  10156001: { itemId: 10156001, name: "Lưu Ly Diệm", icon: "Fabao_4", side: "external" },
  10156002: { itemId: 10156002, name: "Ngự Dao Bàn", icon: "Fabao_5", side: "internal" },
};
/** The original visuals of each soul, plain and composed to level 5 or more. */
export const SOUL_VISUALS: Readonly<Record<number, readonly [number, number]>> = { 10156001: [699, 703], 10156002: [704, 705] };
export const soulVisual = (itemId: number, { compose }: SoulData) => SOUL_VISUALS[itemId]?.[compose >= 5 ? 1 : 0];
export const isSoul = (itemId: number) => Object.hasOwn(SOULS, itemId);

export type SoulLine = { family: string; level: number };
export type SoulSkill = { id: number; level: number };
export type SoulData = {
  level: number;
  exp: number;
  growth: number;
  life: number;
  compose: number;
  slots: number;
  lines: SoulLine[];
  skills: (SoulSkill | null)[];
};
export const newSoul = (): SoulData => ({ level: 1, exp: 0, growth: SOUL_START_GROWTH, life: SOUL_MAX_LIFE, compose: 1, slots: 0, lines: [], skills: [null, null, null] });

const NAMES: Readonly<Record<Elements, string>> = { ice: "băng", fire: "hỏa", mystic: "huyền", poison: "độc" };
const ELEMENTS = ["ice", "fire", "mystic", "poison"] as const;
type LineKind = "Attack" | "Resistance" | "ResistanceReduction" | "ResistanceFloor";
const RESIST = [8, 11, 16, 24, 33, 44, 56, 70, 84, 100];
const LINE_KINDS: Readonly<Record<LineKind, { stone: SoulStone; text: string; values: readonly number[]; books: number; icons: readonly number[] }>> = {
  Resistance: { stone: "guard", text: "kháng", values: RESIST, books: 30700214, icons: [16, 13, 14, 15] },
  Attack: { stone: "strike", text: "công", values: [30, 41, 63, 93, 131, 174, 223, 277, 336, 400], books: 30700218, icons: [8, 6, 5, 7] },
  ResistanceReduction: { stone: "break", text: "giảm kháng", values: RESIST, books: 30700222, icons: [9, 10, 11, 12] },
  ResistanceFloor: { stone: "burst", text: "giảm kháng âm", values: [2, 3, 4, 5, 7, 9, 12, 14, 17, 20], books: 30700226, icons: [4, 1, 3, 2] },
};
export type SoulStone = "guard" | "strike" | "break" | "burst";
/** Extended lines, by the stat they raise. */
export const SOUL_LINES: Readonly<Record<string, { stat: string; name: string; stone: SoulStone; values: readonly number[]; book: { itemId: number; name: string; icon: string; price: number; description: string } }>> =
  Object.fromEntries((Object.keys(LINE_KINDS) as LineKind[]).flatMap(kind => ELEMENTS.map((element, index) => {
    const { stone, text, values, books, icons } = LINE_KINDS[kind];
    const name = kind === "Attack" ? `${NAMES[element]} công` : `${text} ${NAMES[element]}`;
    return [element + kind, { stat: element + kind, name: name[0].toUpperCase() + name.slice(1), stone, values, book: { itemId: books + index, name: `Sách Võ Hồn: ${name}`,
      icon: `Wuhun1_${icons[index]}`, price: 50, description: `Học dòng mở rộng ${name} cho Võ Hồn tại Vũ Đồng.` } }] as const;
  })));

const RATES = [1, 1.902857, 2.697297, 3.375635, 3.967143, 4.435556, 4.8176];
export const soulLineValue = (family: string, level: number, { growth, compose }: Pick<SoulData, "growth" | "compose">) =>
  Math.ceil(SOUL_LINES[family].values[level - 1] * growth / 1000 * compose / RATES[compose - 1]);

const STONES: Readonly<Record<SoulStone, { name: string; first: number; icons: readonly string[] }>> = {
  guard: { name: "Ngự", first: 20310122, icons: ["Wuhun3_10", "Wuhun3_11", "Wuhun3_12", "Wuhun3_13", "Wuhun3_14"] },
  strike: { name: "Kích", first: 20310131, icons: ["Wuhun2_16", "Wuhun3_1", "Wuhun3_2", "Wuhun3_3", "Wuhun3_4"] },
  break: { name: "Phá", first: 20310140, icons: ["Wuhun3_5", "Wuhun3_6", "Wuhun3_7", "Wuhun3_8", "Wuhun3_9"] },
  burst: { name: "Bạo", first: 20310149, icons: ["Wuhun2_11", "Wuhun2_12", "Wuhun2_13", "Wuhun2_14", "Wuhun2_15"] },
};
const FIRST_BEAD = 20310117;
type SoulItem = { itemId: number; name: string; icon: string; description: string; price?: number; source?: string };
const COMPOSED = { source: "Hợp từ loại thấp hơn 1 cấp" };
export const SOUL_STONES: readonly (SoulItem & { stone: SoulStone; level: number })[] = (Object.keys(STONES) as SoulStone[]).flatMap(stone =>
  Array.from({ length: 9 }, (_, index) => ({ stone, level: index + 1, itemId: STONES[stone].first + index, name: `Nhuận Hồn Thạch - ${STONES[stone].name} (cấp ${index + 1})`,
    icon: STONES[stone].icons[index >> 1], ...(index === 0 ? { price: 10 } : index < 7 && COMPOSED),
    description: `Nâng dòng mở rộng của Võ Hồn từ cấp ${index + 1} lên cấp ${index + 2} tại Vũ Đồng.` + (index > 6 ? " Chỉ rơi từ boss và sự kiện." : "") })));
export const SOUL_BEADS: readonly (SoulItem & { level: number })[] = Array.from({ length: 5 }, (_, index) => ({ level: index + 1, itemId: FIRST_BEAD + index,
  name: `Hồn Băng Châu (cấp ${index + 1})`, icon: `Wuhun2_${index + 1}`, ...(index === 0 ? { price: 15 } : COMPOSED),
  description: `Nâng kỹ năng Võ Hồn từ cấp ${index + 1} lên cấp ${index + 2} tại Vũ Đồng.` }));
const soulStoneOf = (stone: SoulStone, level: number) => SOUL_STONES.find(item => item.stone === stone && item.level === level)!;
export const soulStone = (family: string, level: number) => soulStoneOf(SOUL_LINES[family].stone, level);
export const soulBead = (level: number) => SOUL_BEADS[level - 1];

/** Composing stones stops at level 7, and beads at level 5. */
export function soulComposeRecipe(itemId: number) {
  const stone = SOUL_STONES.find(item => item.itemId === itemId);
  if (stone && stone.level < 7) return { result: SOUL_STONES.find(item => item.itemId === itemId + 1)!, count: stone.level <= 4 ? 3 : 2, fee: [5_000, 10_000, 10_000, 15_000, 15_000, 20_000][stone.level - 1] };
  const bead = SOUL_BEADS.find(item => item.itemId === itemId);
  if (bead && bead.level < 5) return { result: SOUL_BEADS[bead.level], count: 5, fee: [5_000, 5_000, 10_000, 10_000][bead.level - 1] };
}
/** Straight from level 1 to this product. */
export function soulQuickRecipe(productId: number) {
  const stone = SOUL_STONES.find(item => item.itemId === productId), bead = SOUL_BEADS.find(item => item.itemId === productId);
  if (stone && stone.level > 1 && stone.level <= 7) {
    return { result: stone, source: soulStoneOf(stone.stone, 1), count: [3, 9, 27, 81, 162, 324][stone.level - 2], fee: [5_000, 20_000, 70_000, 220_000, 455_000, 925_000][stone.level - 2] };
  }
  if (bead && bead.level > 1) return { result: bead, source: SOUL_BEADS[0], count: 5 ** (bead.level - 1), fee: [5_000, 30_000, 160_000, 810_000][bead.level - 2] };
}

export const SOUL_MATERIALS = {
  arrow: { itemId: 20310158, name: "Lân Mộc Tiễn", icon: "Fabao_6", price: 10, description: "Dùng để mở ô thuộc tính mở rộng của Võ Hồn tại Vũ Đồng." },
  fineArrow: { itemId: 20310159, name: "Phá Thiên Tiễn", icon: "Fabao_7",
    description: "Mở ô thuộc tính mở rộng của Võ Hồn tại Vũ Đồng, tỷ lệ cao hơn Lân Mộc Tiễn. Chỉ rơi từ boss và sự kiện." },
  reroll: { itemId: 30700213, name: "Ức Hồn Thạch", icon: "Wuhun3_16", price: 60, description: "Đổi các kỹ năng của Võ Hồn, giữ nguyên cấp kỹ năng, tại Vũ Đồng." },
  life: { itemId: 30700233, name: "Võ Hồn Diên Thọ Đan", icon: "Wuhun3_15", price: 20, description: "Hồi đầy 300 tuổi thọ cho Võ Hồn tại Vũ Đồng." },
  growth: { itemId: 30700237, name: "Hồi Thiên Tinh Thạch", icon: "CircularTaskTool8_8", price: 40,
    description: "Tẩy độ trưởng thành của Võ Hồn tại Vũ Đồng. Chỉ giữ kết quả không thấp hơn cũ." },
  fineGrowth: { itemId: 30700240, name: "Hồi Thiên Thần Thạch", icon: "CircularTaskTool8_9",
    description: "Tẩy độ trưởng thành của Võ Hồn tại Vũ Đồng, dễ ra mức cao hơn Hồi Thiên Tinh Thạch. Chỉ giữ kết quả không thấp hơn cũ. Chỉ rơi từ boss và sự kiện." },
  shard1: { itemId: 30700230, name: "Linh Hồn Toái Phiến - Xích", icon: "Wuhun2_7", price: 3, description: "Tăng 3.000 kinh nghiệm cho Võ Hồn tại Vũ Đồng." },
  shard2: { itemId: 30700231, name: "Linh Hồn Toái Phiến - Tranh", icon: "Wuhun2_6", price: 4, description: "Tăng 4.000 kinh nghiệm cho Võ Hồn tại Vũ Đồng." },
  shard3: { itemId: 30700232, name: "Linh Hồn Toái Phiến - Hoàng", icon: "Wuhun2_8", price: 5, description: "Tăng 5.000 kinh nghiệm cho Võ Hồn tại Vũ Đồng." },
} as const;
export const SOUL_SHARD_EXP = { shard1: 3_000, shard2: 4_000, shard3: 5_000 } as const;

/** Chances in 1,000 of a plain and of a fine arrow, by composing level. The item text promises better odds for the fine arrow, so the second column of the table is read as its odds. */
export const soulSlotStep = (compose: number) => ({ chance: [1_000, 700, 350, 200, 100, 40, 20][compose - 1], fineChance: [1_000, 800, 500, 300, 150, 80, 40][compose - 1], fee: 10_000 * compose });
export const SOUL_SLOT_MAX_TRIES = 500;
export const soulLineFee = (level: number) => [5_000, 5_000, 10_000, 10_000, 15_000, 15_000, 20_000, 20_000, 25_000][level - 1];
export const soulSkillFee = (level: number) => [10_000, 10_000, 15_000, 15_000, 20_000][level - 1];
export const SOUL_SKILL_LEVELS = [40, 70, 90] as const;
export const SOUL_STUDY_FEES = [50_000, 100_000, 150_000] as const;

const between = (low: number, high: number, random: () => number) => low + Math.min(high - low, Math.floor(random() * (high - low + 1)));
/** The six tiers of growth, and in 1,000 how often each stone reaches them (KFSBase). The table does not say where inside
 * a tier a roll lands, so it is even up to the next tier. */
const GROWTH_TIERS = [600, 650, 700, 750, 820, 900];
export const SOUL_GROWTH_ODDS = { plain: [738, 200, 50, 9, 2, 1], fine: [0, 875, 100, 18, 6, 1] } as const;
export function rollSoulGrowth(fine: boolean, random: () => number) {
  let luck = random() * 1_000, tier = 0;
  for (const odds of SOUL_GROWTH_ODDS[fine ? "fine" : "plain"]) {
    if (luck < odds) break;
    luck -= odds;
    tier++;
  }
  tier = Math.min(tier, GROWTH_TIERS.length - 1);
  return tier === GROWTH_TIERS.length - 1 ? GROWTH_TIERS[tier] : between(GROWTH_TIERS[tier], GROWTH_TIERS[tier + 1] - 1, random);
}

export const soulExp = (level: number) => level >= SOUL_MAX_LEVEL ? 0 : table.exp[level - 1];
/** The soul never grows past its owner. */
export function growSoul(soul: SoulData, amount: number, characterLevel: number) {
  const cap = Math.min(SOUL_MAX_LEVEL, characterLevel);
  soul.exp += amount;
  while (soul.level < cap && soul.exp >= soulExp(soul.level)) soul.exp -= soulExp(soul.level++);
  if (soul.level >= cap) soul.exp = 0;
}
export function soulExpLeft({ level, exp }: Pick<SoulData, "level" | "exp">, characterLevel: number) {
  let left = -exp;
  for (let at = level; at < Math.min(SOUL_MAX_LEVEL, characterLevel); at++) left += soulExp(at);
  return Math.max(0, left);
}

const PRIMARY = ["strength", "spirit", "vitality", "willpower", "agility"] as const;
export function soulStats(itemId: number, soul: SoulData): Record<string, number> {
  if (soul.life <= 0) return {};
  const { side } = SOULS[itemId], stats: Record<string, number> = {};
  for (const [index, base] of table.points[side][soul.level].entries()) {
    const value = index === (side === "external" ? 0 : 1) ? Math.ceil(base * (soul.growth + 850) / 1000) : base;
    stats[PRIMARY[index]] = Math.ceil(value * soul.growth / 1000);
  }
  for (const { family, level } of soul.lines) stats[family] = soulLineValue(family, level, soul);
  return stats;
}

type SoulSkillInfo = { id: number; slot: number; name: string; icon: string; text: (level: number) => string };
const icon = (name: string) => `/assets/lac-duong-local/combat/icons/${name}.png`;
const fmt = (value: number) => value.toLocaleString("vi-VN");
const passiveValue = (level: number) => 48 + 12 * level;
const passives: SoulSkillInfo[] = ([[1361, "Thanh Dật Chi Hồn", "ngoại công và nội công cơ bản của phiến, hoàn"], [1367, "Hàn Phong Chi Hồn", "ngoại công và nội công cơ bản của đơn đoản, song đoản"],
  [1373, "Vũ Dũng Chi Hồn", "ngoại công và nội công cơ bản của đao phủ, thương bổng"], [1379, "Ngự Thể Chi Hồn", "ngoại thủ và nội thủ cơ bản của phòng cụ"]] as const)
  .map(([id, name, what], index) => ({ id, slot: 0, name, icon: icon(`WuhunSkill1_${index + 1}`), text: level => `Tăng ${passiveValue(level)}% ${what}` }));
/** Percent the first skill adds to the base attack of this weapon, or to the base defence of armour. */
export function soulPassivePercent(soul: SoulData | undefined, part: { weaponType: number } | "armor") {
  const skill = soul && soul.life > 0 ? soul.skills[0] : null;
  if (!skill) return 0;
  const fits = part === "armor" ? skill.id === 1379 : skill.id === (part.weaponType >= 4 ? 1361 : part.weaponType >= 2 ? 1367 : 1373);
  return fits ? passiveValue(skill.level) : 0;
}

type GuardKind = "strength" | "spirit" | "vitality" | "willpower" | "agility" | "externalAttack" | "internalAttack" | "externalDefense" | "internalDefense" | "accuracy" | "evasion" | "all";
const GUARD_LABELS: Readonly<Record<GuardKind, string>> = { strength: "Cường lực", spirit: "Nội lực", vitality: "Thể lực", willpower: "Trí lực", agility: "Thân pháp", externalAttack: "ngoại công",
  internalAttack: "nội công", externalDefense: "ngoại thủ", internalDefense: "nội thủ", accuracy: "chính xác", evasion: "né tránh", all: "mọi thuộc tính" };
type Guard = { kind: GuardKind | "damage" | "mp"; side: "buff" | "debuff" };
const GUARD_KINDS: GuardKind[] = ["strength", "spirit", "vitality", "willpower", "agility", "externalAttack", "internalAttack", "externalDefense", "internalDefense", "accuracy", "evasion"];
const GUARD_NAMES = ["Ngưng Lực", "Tụ Linh", "Cường Thể", "Cố Định", "Du Thân", "Lệ Cương", "Toàn Nhu", "Võ Nhận", "Âm Miên", "Tinh Chuẩn", "Linh Sái",
  "Phạp Lực", "Diệt Linh", "Phá Thể", "Loạn Định", "Trọng Thân", "Đoạn Cương", "Liệt Nhu", "Ảm Nhận", "Thích Miên", "Nhiễu Chuẩn", "Tuyệt Sái", "Cường Kích", "Tuyệt Khí", "Thượng Võ", "Tuyệt Tình"];
const GUARD_ICONS = [...[1, 2, 3, 4, 5].map(n => `FightSkillXinXiu1_${n}`), ...[3, 4, 5, 6, 7, 8].map(n => `WuhunSkill2_${n}`), "FightSkillTianShan_1", "FightSkillTianShan_2", "FightSkillTianShan_3",
  "FightSkillDaLi_1", "FightSkillDaLi_2", ...[9, 10, 11, 12, 13, 14, 15, 16].map(n => `WuhunSkill2_${n}`), "WuhunSkill3_1", "WuhunSkill3_2"];
const GUARDS: readonly Guard[] = [...GUARD_KINDS.map((kind): Guard => ({ kind, side: "buff" })), ...GUARD_KINDS.map((kind): Guard => ({ kind, side: "debuff" })),
  { kind: "damage", side: "debuff" }, { kind: "mp", side: "debuff" }, { kind: "all", side: "buff" }, { kind: "all", side: "debuff" }];
const FIRST_GUARD = 1385, FIRST_STRIKE = 1541;
const guardValue = (id: number, level: number) => table.guards[String(id) as keyof typeof table.guards][level - 1];
const guardText = ({ kind, side }: Guard, value: number) => kind === "damage" ? `gây thêm ${fmt(value)} sát thương` : kind === "mp" ? `làm mục tiêu mất ${fmt(value)} Khí`
  : `${side === "buff" ? "tăng" : "giảm"} ${fmt(value)} ${GUARD_LABELS[kind]}${side === "buff" ? "" : " của mục tiêu"}${kind === "all" ? ", thân pháp chỉ tính một nửa," : ""} trong 10 giây`;
const guards: SoulSkillInfo[] = GUARDS.map((guard, index) => {
  const id = FIRST_GUARD + index * 6;
  return { id, slot: 1, name: `${GUARD_NAMES[index]} Chi Hồn`, icon: icon(GUARD_ICONS[index]),
    text: level => `Thủ hộ 120 giây. Mỗi đòn đánh có 20% cơ hội ${guardText(guard, guardValue(id, level))}` };
});

const STRIKE_KINDS = ["external", "internal", "ice", "fire", "mystic", "poison", "flat"] as const;
const STRIKE_NAMES = ["Cương Mãnh Trọng Kích", "Nhu Xà Đột Tập", "Hàn Băng Xuyên Thích", "Liệt Diệm Chước Thân", "Thiên Lôi Oanh Đỉnh", "Vụ Hủ Thực Độc", "Lôi Đình Mãnh Kích",
  "Diệt Thế Bát Phương", "Tuyệt Cảnh Tán Sát", "Băng Phong Vạn Lý", "Thiên Hỏa Liệu Nguyên", "Cuồng Lôi Thiên Giáng", "Kịch Độc Ôn Dịch", "Nộ Đào Liên Kích"];
const STRIKE_TEXTS = ["ngoại công", "nội công", "băng công", "hỏa công", "huyền công", "độc công"];
const strikeValue = (id: number, level: number) => table.strikes[String(id) as keyof typeof table.strikes][level - 1];
const strikes: SoulSkillInfo[] = STRIKE_NAMES.map((name, index) => {
  const id = FIRST_STRIKE + index * 6, what = STRIKE_TEXTS[index % 7];
  return { id, slot: 2, name, icon: icon(index < 12 ? `WuhunSkill1_${index + 5}` : `WuhunSkill2_${index - 11}`),
    text: level => `Đánh ${index < 7 ? "một mục tiêu" : "tối đa 3 mục tiêu trong 5 mét quanh mục tiêu"} trong 15 mét, ` +
      (what ? `${what} tăng ${fmt(strikeValue(id, level))}` : `gây thêm ${fmt(strikeValue(id, level))} sát thương`) };
});
const SKILLS = new Map([...passives, ...guards, ...strikes].map(skill => [skill.id, skill]));
export const soulSkill = (id: number) => SKILLS.get(id);
const POOLS = [passives, guards, strikes].map(pool => pool.map(({ id }) => id));
export const rollSoulSkill = (slot: number, random: () => number) => POOLS[slot][between(0, POOLS[slot].length - 1, random)];

// Combat keeps one number for each active skill the worn soul grants, beside the item effects.
const EFFECT_BASE = 4_000_000;
export const soulEffectIds = ({ skills, life }: SoulData) => life <= 0 ? [] : skills.slice(1).flatMap(skill => skill ? [EFFECT_BASE + skill.id * 10 + skill.level] : []);
export const isSoulSkill = (skillId: number) => skillId >= FIRST_GUARD && SKILLS.has(skillId);
export function soulSkillLevel(ids: readonly number[] | undefined, skillId: number) {
  const code = ids?.find(id => Math.floor((id - EFFECT_BASE) / 10) === skillId);
  return code === undefined ? 0 : code % 10;
}

const NONE = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
const STATUS_BASE = 7_200_000;
type Changes = Pick<CombatStatus, "statChanges" | "resourceLimitChanges">;
function guardChanges(kind: GuardKind, value: number, schoolId: number | null): Changes {
  const [hp, mp, external, internal, externalDefense, internalDefense, accuracy, evasion, critical, criticalDefense] = schoolAttributeRates[schoolId ?? -1] ?? [5500, 2900, 507, 507, 507, 507, 750, 250, 5, 5];
  const all = kind === "all", share = (stat: GuardKind, rate: number, part = 1) => kind === stat || all ? Math.round(value * (all ? part : 1) * rate / 100) : 0;
  const direct = (stat: GuardKind) => kind === stat ? value : 0;
  return {
    statChanges: {
      attack: { ...NONE, external: share("strength", external) + direct("externalAttack"), internal: share("spirit", internal) + direct("internalAttack") },
      defense: { ...NONE, external: share("vitality", externalDefense) + direct("externalDefense"), internal: share("willpower", internalDefense) + direct("internalDefense") },
      accuracy: share("agility", accuracy, 0.5) + direct("accuracy"), evasion: share("agility", evasion, 0.5) + direct("evasion"),
      critical: share("agility", critical, 0.5), criticalDefense: share("agility", criticalDefense, 0.5),
    },
    ...((all || kind === "vitality" || kind === "willpower") && { resourceLimitChanges: { hp: share("vitality", hp), mp: share("willpower", mp) } }),
  };
}

/** What the skill does at the level the worn soul has reached. A target's own school rates are not known here, so weakening uses the common ones. */
export function soulSkillEffect(ids: readonly number[] | undefined, skillId: number, schoolId: number | null): CombatEffect | undefined {
  const level = soulSkillLevel(ids, skillId), skill = SKILLS.get(skillId);
  if (!level || !skill) return;
  if (skill.slot === 2) {
    const kind = STRIKE_KINDS[((skillId - FIRST_STRIKE) / 6) % 7], value = strikeValue(skillId, level);
    return { kind: "damage", recipient: "dummy", ...(kind === "flat" ? { flat: value } : { attackAdd: { [kind]: value } as Partial<DamageChannels> }) };
  }
  const guard = GUARDS[(skillId - FIRST_GUARD) / 6], value = guardValue(skillId, level), text = guardText(guard, value);
  const effect: CombatEffect = guard.kind === "damage" ? { kind: "damage", recipient: "dummy", flat: value, flatOnly: true, noCritical: true }
    : guard.kind === "mp" ? { kind: "drain", recipient: "dummy", resource: "mp", amount: value }
      : { kind: "status", recipient: guard.side === "buff" ? "player" : "dummy", status: { id: STATUS_BASE + skillId, label: skill.name, iconUrl: skill.icon,
        clientDescription: `${skill.name}: ${text}`, kind: guard.side, durationMs: 10_000, exclusiveGroup: STATUS_BASE + skillId, priority: 100,
        ...guardChanges(guard.kind, guard.side === "buff" ? value : -value, guard.side === "buff" ? schoolId : null) } };
  return { kind: "status", recipient: "player", status: { id: STATUS_BASE + 9_999, label: skill.name, iconUrl: skill.icon, clientDescription: skill.text(level), kind: "buff", durationMs: 120_000,
    exclusiveGroup: 31_709, priority: 100, onHit: { chancePercent: 20, effects: [effect] } } };
}

export const SOUL_COMBAT_SKILLS: readonly CombatSkill[] = [...guards, ...strikes].map((skill): CombatSkill => {
  const strike = skill.slot === 2, area = strike && skill.id >= FIRST_STRIKE + 42;
  const recipient = strike ? "dummy" : "player";
  return { id: skill.id, rankId: skill.id, rank: 1, name: skill.name, iconUrl: skill.icon, passive: false, support: "supported", target: strike ? "dummy" : "self",
    ...(strike && { startsCombat: true as const }), ...(area && { area: { center: "target" as const, radius: 5, angle: 360 as const, targetCap: 3 } }),
    cooldownMs: strike ? area ? 90_000 : 60_000 : 180_000, cooldownGroup: strike ? 9_103 : 9_102, chargeMs: 0, channelMs: 0, intervalMs: 0, actionMs: 600, delayMs: 0,
    range: { min: 0, max: strike ? 15 : -1 }, requiresWeapon: false, actionRestrictions: [true, true], cost: strike ? { mp: area ? 422 : 124 } : {},
    presentation: { chargeActionGroup: null, releaseActionGroup: "367", projectileId: -1, mountedRestricted: true, actionType: 0 },
    disturbance: { fraction: 0.1, chancePercent: 50, variancePercent: 10 }, effects: [{ kind: "martialSoul", recipient }], tickEffects: [],
    clientDescription: `${skill.text(1)} ở cấp 1. ${strike ? `Tốn ${area ? 422 : 124} Khí. Hồi chiêu ${area ? 90 : 60} giây` : "Hồi chiêu 180 giây"}. Cần đeo Võ Hồn có kỹ năng này.` };
});

const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
export function validSoul(value: unknown): value is SoulData {
  if (!value || typeof value !== "object") return false;
  const { level, exp, growth, life, compose, slots, lines, skills } = value as SoulData;
  if (!whole(level, 1, SOUL_MAX_LEVEL) || !whole(exp, 0, Math.max(0, soulExp(level) - 1)) || !whole(growth, SOUL_START_GROWTH, 900) || !whole(life, 0, SOUL_MAX_LIFE) ||
    !whole(compose, 1, SOUL_MAX_COMPOSE) || !whole(slots, 0, compose)) return false;
  if (!Array.isArray(lines) || lines.length > slots || new Set(lines.map(line => line?.family)).size !== lines.length ||
    !lines.every(line => line && Object.hasOwn(SOUL_LINES, line.family) && whole(line.level, 1, SOUL_LINE_MAX))) return false;
  // Skills come in order, one for each step of levels.
  return Array.isArray(skills) && skills.length === 3 && skills.every((skill, slot) => skill === null ? skills.slice(slot).every(next => next === null)
    : level >= SOUL_SKILL_LEVELS[slot] && POOLS[slot].includes(skill.id) && whole(skill.level, 1, SOUL_SKILL_MAX));
}
