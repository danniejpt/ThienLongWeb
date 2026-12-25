import type { DamageChannels, Elements } from "../lac-duong-combat/model";
import type { PetAttribute, PetAttackType, PetSkillDefinition, PetSpecies, PetTemperament } from "./model";
import { PET_MUTATION_CARRY_LEVEL, PET_MUTATION_EGGS, PET_MUTATION_PROFILES, PET_MUTATION_RANKS } from "./mutations";

export const PET_MIN_HAPPINESS = 60;
export const PET_MAX_HAPPINESS = 100;
export const PET_HAPPINESS_INTERVAL_MS = 600_000;
export const PET_ROSTER_LIMIT = 6;
export const PET_MANUAL_SLOTS = 2;
export const PET_AUTOMATIC_SLOTS = 10;
export const PET_ATTACK_INTERVAL_MS = 2_000;
export const PET_BASIC_ATTACK_DELAY_MS = 600;
export const PET_PASSIVE_INITIAL_DELAY_MS = 5_000; // AI_Pet::Init, countdown in AI_Logic_Idle.
export const PET_SKILL_ACTION_MS = 1_200;
export const PET_RUN_SPEED = 3.5;
export const PET_SPRINT_MULTIPLIER = 5;
export const PET_GROWTH_CHECK_FEE = 100;

export function petSkillIconUrl(skillId: number) {
  return `/assets/lac-duong-local/pets/ui/skill-${skillId}.png`;
}

export function petSkillCooldownKey(petId: string, skill: Pick<PetSkillDefinition, "group">) {
  return `pet:${petId}:${skill.group}`;
}

export const PET_PASSIVE_IMPACTS: Readonly<Partial<Record<number, { id: number; presentationId: number }>>> = {
  658: { id: 6807, presentationId: 366 }, 659: { id: 6808, presentationId: 367 },
  662: { id: 6811, presentationId: 402 }, 663: { id: 6823, presentationId: 403 },
  668: { id: 6883, presentationId: 408 }, 669: { id: 6895, presentationId: 409 },
  670: { id: 6907, presentationId: 410 }, 671: { id: 6919, presentationId: 411 },
  710: { id: 7152, presentationId: 388 }, 711: { id: 7153, presentationId: 389 },
};

export const PET_FOOD = {
  itemId: 30607001, name: "Trân Thú Hồi Xuân Đan", price: 100, charges: 100, heal: 10_000, level: 1,
} as const;

export const PET_REBIRTH_SCROLL = {
  itemId: 30503018, name: "Trung Cấp Trân Thú Hoàn Đồng Thiên Thư", price: 100,
  level: 10, maxCarryLevel: 65, feePercent: 90, maxStack: 250,
} as const;

export const PET_TYPE_LABELS: Record<PetAttackType, string> = {
  physical: "Ngoại", magic: "Nội", balanced: "Bình",
};

export const PET_TEMPERAMENT_LABELS: Record<PetTemperament, string> = {
  timid: "Nhát gan", careful: "Cẩn thận", loyal: "Trung thực", clever: "Nhanh nhẹn", brave: "Dũng mãnh",
};

export const PET_ATTRIBUTE_LABELS: Record<PetAttribute, string> = {
  strength: "Cường lực", spirit: "Nội lực", vitality: "Thể lực", willpower: "Trí lực", agility: "Thân pháp",
};

// Species, carry levels and aptitude profiles use the verified client rows.
const basicSpecies: readonly (PetSpecies & { eggItemId: number; eggName: string; eggPrice: number })[] = [
  {
    id: "rabbit", name: "Thố Tử Bảo Bảo", type: "magic", carryLevel: 5,
    eggItemId: 30309002, eggName: "Trứng Trân Thú: Thỏ", eggPrice: 599,
    attackTraitId: 12, lifespan: 66_236,
    aptitudes: { strength: 571, spirit: 1_060, vitality: 652, willpower: 897, agility: 652 },
    growthRates: [540, 594, 621, 702, 810], temperamentWeights: [150, 800, 20, 20, 10],
    initialSkills: [{ skillId: 688, chancePerMillion: 100_000 }, { skillId: 670, chancePerMillion: 900_000 },
      { skillId: 668, chancePerMillion: 250_000 }],
  },
  {
    id: "tortoise", name: "Quy Bảo Bảo", type: "physical", carryLevel: 5,
    eggItemId: 30309004, eggName: "Trứng Trân Thú: Ô Quy", eggPrice: 599,
    attackTraitId: 11, lifespan: 66_236,
    aptitudes: { strength: 734, spirit: 652, vitality: 1_060, willpower: 734, agility: 652 },
    growthRates: [540, 594, 621, 702, 810], temperamentWeights: [800, 150, 20, 20, 10],
    initialSkills: [{ skillId: 690, chancePerMillion: 300_000 }, { skillId: 658, chancePerMillion: 900_000 },
      { skillId: 702, chancePerMillion: 50_000 }],
  },
  {
    id: "hedgehog", name: "Nhím Bảo Bảo", type: "balanced", carryLevel: 5,
    eggItemId: 30309006, eggName: "Trứng Trân Thú: Nhím", eggPrice: 599,
    attackTraitId: 13, lifespan: 69_828,
    aptitudes: { strength: 857, spirit: 857, vitality: 857, willpower: 857, agility: 857 },
    growthRates: [642, 706, 738, 834, 963], temperamentWeights: [150, 800, 20, 20, 10],
    initialSkills: [{ skillId: 737, chancePerMillion: 200_000 }, { skillId: 710, chancePerMillion: 900_000 },
      { skillId: 659, chancePerMillion: 200_000 }],
  },
];

const mutationSpecies = PET_MUTATION_EGGS.flatMap(({ family, name, profiles }) => PET_MUTATION_RANKS.map((rank): PetSpecies => {
  const mutationProfiles = PET_MUTATION_PROFILES.get(rank)!;
  return {
    ...(profiles?.[rank] ?? { ...mutationProfiles.get("balanced")!, mutationProfiles }),
    id: `${family}-${rank}`, name: `Biến Dị ${name}`, carryLevel: PET_MUTATION_CARRY_LEVEL, mutationRank: rank,
  };
}));
export const PET_SPECIES: ReadonlyMap<string, PetSpecies> = new Map([...basicSpecies, ...mutationSpecies].map(row => [row.id, row]));

const elementalTraits = { ice: 1, fire: 1, mystic: 1, poison: 1 };
export const PET_ATTACK_TRAITS: Readonly<Record<PetAttackType, DamageChannels>> = {
  physical: { external: 0.0529, internal: 0.0138, ...elementalTraits },
  magic: { external: 0.003565, internal: 0.06555, ...elementalTraits },
  balanced: { external: 0.04025, internal: 0.04025, ...elementalTraits },
};

const passive = { kind: "passive", cooldownMs: 1_300, range: 0, procChance: 100, fx: "buff" } as const;
const manual = { kind: "manual", procChance: 100, group: 8, rank: 1 } as const;
const automatic = { kind: "automatic", cooldownMs: 5_000, range: 15, procChance: 10 } as const;

function ownerAttributeSkill(id: number, bookItemId: number, name: string, attribute: PetAttribute,
  group: number, rank: number, price: number): PetSkillDefinition {
  const perBand = 2 + rank;
  return {
    ...passive, id, bookItemId, name, group, rank, price, description: `Tăng ${PET_ATTRIBUTE_LABELS[attribute].toLowerCase()} của chủ khi trân thú xuất chiến.`,
    effect: { kind: "owner-attribute", attribute, amount: { base: perBand, perBand } },
  };
}

function elementalSkill(id: number, bookItemId: number, name: string, channel: Elements, isArea = false): PetSkillDefinition {
  const elementNames: Record<Elements, string> = { ice: "băng", fire: "hỏa", mystic: "huyền", poison: "độc" };
  return {
    id, bookItemId, name, range: 15, fx: channel, delayMs: isArea ? 600 : 1_000,
    ...(isArea ? { ...manual, group: 25, cooldownMs: 60_000, price: 3_960 } :
      { ...automatic, group: 9, rank: 0, strategy: "magic" as const, price: 528 }),
    description: isArea ? `Tăng ${elementNames[channel]} công khi đánh tối đa 6 địch trong bán kính 5 m.` :
      `Có thể tự phát khi giao chiến, cộng ${elementNames[channel]} công cho đòn đánh.`,
    effect: {
      kind: "attack", hits: 1,
      channels: { [channel]: isArea ? { base: 335, perBand: 241, perLevel: 24 } : { base: 171, perBand: 126, perLevel: 10 } },
      ...(isArea && { radius: 5, maxTargets: 6 }),
    },
  };
}

const skillRows: readonly PetSkillDefinition[] = [
  {
    ...passive, id: 658, bookItemId: 30402007, name: "Thô Trung Hữu Tế", group: 2, rank: 0,
    description: "Trân thú tăng 10% nội thủ và ngoại thủ, giảm 10% hội công.",
    effect: { kind: "pet-stat", statPercents: { physicalDefense: 10, magicDefense: 10, crit: -10 } },
  },
  {
    ...passive, id: 659, bookItemId: 30402008, name: "Bính Tử Tương Bác", group: 2, rank: 0,
    description: "Trân thú tăng 10% hội công, giảm 10% sinh lực tối đa.",
    effect: { kind: "pet-stat", statPercents: { maxHp: -10, crit: 10 } },
  },
  ownerAttributeSkill(662, 30402011, "Tá Lực", "strength", 3, 0, 100),
  ownerAttributeSkill(663, 30402012, "Cao Tá Lực", "strength", 3, 1, 596),
  ownerAttributeSkill(668, 30402017, "Cường Thân", "vitality", 6, 0, 100),
  ownerAttributeSkill(669, 30402018, "Cao Cường Thân", "vitality", 6, 1, 596),
  ownerAttributeSkill(670, 30402019, "Ngưng Thần", "spirit", 7, 0, 100),
  ownerAttributeSkill(671, 30402020, "Cao Ngưng Thần", "spirit", 7, 1, 596),
  {
    ...manual, id: 688, bookItemId: 30402037, price: 396, name: "Trị Liệu", fx: "heal", cooldownMs: 60_000, range: 0,
    description: "Trân thú lập tức hồi sinh lực cho chính mình.",
    effect: { kind: "heal-self", amount: { base: 80, perBand: 80, perLevel: 8 } },
  },
  {
    ...manual, id: 689, bookItemId: 30402038, price: 596, name: "Cao Trị Liệu", fx: "heal", cooldownMs: 60_000, range: 0,
    description: "Trân thú lập tức hồi sinh lực cho chính mình.",
    effect: { kind: "heal-self", amount: { base: 120, perBand: 120, perLevel: 12 } },
  },
  {
    ...manual, id: 690, bookItemId: 30402039, price: 396, name: "Nhục Tường", fx: "guard", cooldownMs: 120_000, range: 0,
    description: "Trân thú chịu thay chủ 75% sát thương trong 10 giây.",
    effect: { kind: "guard-owner", percent: 75, durationMs: 10_000 },
  },
  {
    ...manual, id: 691, bookItemId: 30402040, price: 596, name: "Cao Nhục Tường", fx: "guard", cooldownMs: 120_000, range: 0,
    description: "Trân thú chịu thay chủ toàn bộ sát thương trong 15 giây.",
    effect: { kind: "guard-owner", percent: 100, durationMs: 15_000 },
  },
  elementalSkill(702, 30402051, "Cực Băng Chú", "ice"),
  elementalSkill(703, 30402052, "Minh Hỏa Chú", "fire"),
  elementalSkill(704, 30402053, "Thị Độc Chú", "poison"),
  elementalSkill(705, 30402054, "Thiên Lôi Chú", "mystic"),
  {
    ...passive, id: 710, bookItemId: 30402059, price: 396, name: "Phản Chấn", group: 12, rank: 0,
    fx: "reflect", strategy: "counter", procChance: 20,
    description: "Khi trân thú chịu đòn, có thể phản lại 50% sát thương cho kẻ tấn công.",
    effect: { kind: "reflect", chance: 20, percent: 50 },
  },
  {
    ...passive, id: 711, bookItemId: 30402060, price: 596, name: "Cao Phản Chấn", group: 12, rank: 1,
    fx: "reflect", strategy: "counter", procChance: 30,
    description: "Khi trân thú chịu đòn, có thể phản lại 75% sát thương cho kẻ tấn công.",
    effect: { kind: "reflect", chance: 30, percent: 75 },
  },
  {
    ...automatic, id: 726, bookItemId: 30402091, price: 720, name: "Liên Kích", group: 20, rank: 0,
    hitChance: 100, delayMs: 600, strategy: "physical", fx: "hit", description: "Có thể tự phát khi giao chiến để đánh liên tiếp hai lần.",
    effect: { kind: "attack", channels: {}, hits: 2 },
  },
  {
    ...automatic, id: 727, bookItemId: 30402092, price: 1_996, name: "Cao Liên Kích", group: 20, rank: 1,
    hitChance: 100, delayMs: 600, strategy: "physical", fx: "hit", procChance: 15,
    description: "Tỷ lệ thi triển cao hơn, đánh liên tiếp hai lần khi phát động.",
    effect: { kind: "attack", channels: {}, hits: 2 },
  },
  {
    ...automatic, id: 728, bookItemId: 30402093, price: 600, name: "Thống Kích", group: 21, rank: 0,
    delayMs: 1_000, strategy: "magic", fx: "hit", description: "Có thể tự phát khi giao chiến, cộng nội công cho đòn đánh.",
    effect: { kind: "attack", hits: 1, channels: { external: { base: -7 }, internal: {
      base: 1_411, perLevel: 63.4984,
      bands: [1_411, 2_451, 3_491, 4_531, 5_571, 6_612, 7_652, 8_692, 9_732, 10_772, 11_812, 12_852, 13_892, 14_932, 15_973, 17_013],
    } } },
  },
  {
    ...automatic, id: 729, bookItemId: 30402094, price: 1_580, name: "Cao Thống Kích", group: 21, rank: 1,
    delayMs: 1_000, strategy: "magic", fx: "hit", description: "Có thể tự phát khi giao chiến, cộng nội công cho đòn đánh.",
    effect: { kind: "attack", hits: 1, channels: { external: { base: -7 }, internal: {
      base: 1_882, perLevel: 95.2476,
      bands: [1_882, 3_268, 4_655, 6_042, 7_429, 8_816, 10_202, 11_589, 12_976, 14_363, 15_750, 17_136, 18_523, 19_910, 21_297, 22_684],
    } } },
  },
  {
    ...manual, id: 737, bookItemId: 30402082, price: 396, name: "Thanh Tỉnh", fx: "cleanse", cooldownMs: 15_000, range: 15,
    description: "Giải một hiệu ứng hôn mê cho chủ trong phạm vi 15 m.",
    effect: { kind: "cleanse-owner", family: "sleep" },
  },
  elementalSkill(742, 30402087, "Băng Thiên Tuyết Địa", "ice", true),
  elementalSkill(743, 30402088, "Liệt Hỏa Liệu Nguyên", "fire", true),
  elementalSkill(744, 30402089, "Huyết Độc Vạn Lý", "poison", true),
  elementalSkill(745, 30402090, "Ngũ Lôi Hoành Đỉnh", "mystic", true),
];

export const PET_SKILLS: ReadonlyMap<number, PetSkillDefinition> = new Map(skillRows.map(row => [row.id, row]));
export const PET_BOOKS_BY_ITEM: ReadonlyMap<number, PetSkillDefinition> = new Map(skillRows.map(row => [row.bookItemId, row]));

type ShopItem = { itemId: number; name: string; description: string; level: number; price?: number };
type PetEgg = ShopItem & { kind: "egg"; speciesIds: readonly string[]; price: number };
export type PetShopItem = ShopItem & (
  | PetEgg
  | { kind: "skill"; skillId: number }
  | { kind: "food"; charges: number }
  | { kind: "reset"; maxCarryLevel: number; maxStack: number }
);

const eggs: readonly PetEgg[] = [
  ...basicSpecies.map((row): PetEgg => ({
    kind: "egg", itemId: row.eggItemId, speciesIds: [row.id], level: row.carryLevel, price: row.eggPrice,
    name: row.eggName, description: `Nở thành trân thú ${PET_TYPE_LABELS[row.type]} cấp 1.`,
  })),
  ...PET_MUTATION_EGGS.map(({ family, itemId, name, price, profiles }): PetEgg => ({
    kind: "egg", itemId, speciesIds: PET_MUTATION_RANKS.map(rank => `${family}-${rank}`),
    level: PET_MUTATION_CARRY_LEVEL, price, name: `Trứng Biến Dị: ${name}`,
    description: (profiles
      ? "Nở thành biến dị đời 7 hoặc 8 loại Bình. Tư chất Thể lực đời 7 từ 3.000 đến 4.000, đời 8 từ 4.400 đến 5.500. Mỗi tư chất còn lại bằng Thể lực trừ ngẫu nhiên 0–500 điểm."
      : "Nở thành một trong hai biến dị cuối. Loại Ngoại, Nội hoặc Bình được chọn ngẫu nhiên.") +
      " Trân thú biến dị không thể hoàn đồng.",
  })),
];
export const PET_EGGS_BY_ITEM: ReadonlyMap<number, PetEgg> = new Map(eggs.map(row => [row.itemId, row]));

const petShopItems: readonly PetShopItem[] = [
  ...eggs,
  ...skillRows.map((row): PetShopItem => ({
    kind: "skill", itemId: row.bookItemId, skillId: row.id, level: 1, price: row.price,
    name: `Bí kíp ${row.name}`, description: row.description,
  })),
  {
    ...PET_FOOD, kind: "food",
    description: "Mỗi lần cho ăn hồi 10.000 sinh lực và thêm 1 điểm hoan hỉ. Chơi với trân thú để nâng hoan hỉ lên 60 khi đang dưới mức đó.",
  },
  {
    ...PET_REBIRTH_SCROLL, kind: "reset",
    description: "Dùng tại Vân Diêu Diêu để rút lại trưởng thành và tư chất cho trân thú có cấp mang theo tối đa 65.",
  },
];

export const PET_SHOP_ITEMS: ReadonlyMap<number, PetShopItem> = new Map(petShopItems.map(row => [row.itemId, row]));
