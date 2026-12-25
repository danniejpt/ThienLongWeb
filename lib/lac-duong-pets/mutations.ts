import type { PetAptitudeRange, PetAttackType, PetMutationRank, PetProfile } from "./model";

export const PET_MUTATION_RANKS = [7, 8] as const;
export const PET_MUTATION_TYPES = ["physical", "magic", "balanced"] as const;

const defaultPrice = 100_000;
type MutationEgg = {
  family: string;
  name: string;
  itemId: number;
  price: number;
  profiles?: Readonly<Record<PetMutationRank, PetProfile & { hatchAptitude: PetAptitudeRange }>>;
};

const lucNhiProfile = {
  type: "balanced", attackTraitId: 13, lifespan: 98_563,
  growthRates: [1459, 1604, 1677, 1896, 2188], temperamentWeights: [100, 450, 200, 150, 100],
  initialSkills: [
    { skillId: 692, chancePerMillion: 300_000 }, { skillId: 712, chancePerMillion: 900_000 },
    { skillId: 658, chancePerMillion: 250_000 }, { skillId: 668, chancePerMillion: 100_000 },
    { skillId: 718, chancePerMillion: 50_000 },
  ],
} satisfies Omit<PetProfile, "aptitudes">;

export const PET_MUTATION_EGGS: readonly MutationEgg[] = [
  { family: "huyen-lang-nguyen-quan", name: "Huyền Lăng Nguyên Quân", itemId: 99_000_001, price: defaultPrice },
  { family: "thien-phong-chien-hat", name: "Thiên Phong Chiến Hạt", itemId: 99_000_002, price: defaultPrice },
  { family: "luyen-ai-thien-su", name: "Luyến Ái Thiên Sứ", itemId: 30311603, price: defaultPrice },
  { family: "nam-minh-long-quy", name: "Nam Minh Long Quy", itemId: 30311618, price: defaultPrice },
  {
    family: "luc-nhi-my-hau", name: "Lục Nhĩ Mỹ Hầu", itemId: 30310143, price: 500_000,
    profiles: {
      7: {
        ...lucNhiProfile, aptitudes: { strength: 1194, spirit: 1045, vitality: 2090, willpower: 1194, agility: 896 },
        hatchAptitude: { attribute: "vitality", min: 3000, max: 4000, maxOtherReduction: 500 },
      },
      8: {
        ...lucNhiProfile, aptitudes: { strength: 1230, spirit: 1076, vitality: 2153, willpower: 1230, agility: 922 },
        hatchAptitude: { attribute: "vitality", min: 4400, max: 5500, maxOtherReduction: 500 },
      },
    },
  },
];

export const PET_MUTATION_CARRY_LEVEL = 85;

// The level-95 rows cover both colors and all three types. Nam Minh's matching rows
// (#5687–5688, #5757–5758, #5827–5828) have the same attributes as those for Luyến Ái.
const growthRates = [1459, 1604, 1677, 1896, 2388];

const nativeProfiles = {
  physical: {
    // PetAttrTable rows 5477 and 5478.
    aptitudes: [[2090, 1493, 746, 1344, 1045], [2153, 1537, 768, 1384, 1076]],
    temperamentWeights: [100, 100, 200, 100, 500],
    initialSkills: [[694, 600_000], [722, 900_000], [726, 550_000], [661, 400_000], [653, 350_000]],
    attackTraitId: 11,
  },
  magic: {
    // PetAttrTable rows 5547 and 5548.
    aptitudes: [[746, 1120, 2105, 1194, 1493], [768, 1153, 2168, 1230, 1537]],
    temperamentWeights: [500, 100, 200, 100, 100],
    initialSkills: [[692, 600_000], [728, 900_000], [657, 550_000], [730, 400_000], [653, 350_000]],
    attackTraitId: 12,
  },
  balanced: {
    // PetAttrTable rows 5617 and 5618.
    aptitudes: [[1344, 1941, 1194, 1194, 1344], [1384, 1999, 1230, 1230, 1384]],
    temperamentWeights: [100, 200, 500, 100, 100],
    initialSkills: [[688, 600_000], [718, 900_000], [658, 550_000], [710, 400_000]],
    attackTraitId: 13,
  },
} as const;

export const PET_MUTATION_PROFILES: ReadonlyMap<PetMutationRank, ReadonlyMap<PetAttackType, PetProfile>> =
  new Map(PET_MUTATION_RANKS.map((rank, index) => [rank, new Map(PET_MUTATION_TYPES.map(type => {
    const profile = nativeProfiles[type];
    const [strength, vitality, spirit, agility, willpower] = profile.aptitudes[index];
    return [type, {
      type, growthRates, attackTraitId: profile.attackTraitId, lifespan: 98_563,
      temperamentWeights: profile.temperamentWeights, aptitudes: { strength, spirit, vitality, willpower, agility },
      initialSkills: profile.initialSkills.map(([skillId, chancePerMillion]) => ({ skillId, chancePerMillion })),
    }];
  }))]));
