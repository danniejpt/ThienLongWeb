import type { DamageChannel } from "../lac-duong-combat/model";

export const PET_ATTRIBUTES = ["strength", "spirit", "vitality", "willpower", "agility"] as const;
export type PetAttribute = typeof PET_ATTRIBUTES[number];
export type PetAttributes = Record<PetAttribute, number>;
export type PetAttackType = "physical" | "magic" | "balanced";
export type PetTemperament = "timid" | "careful" | "loyal" | "clever" | "brave";
export type PetStrategy = "physical" | "magic" | "protect" | "defense" | "counter";
export type PetMutationRank = 7 | 8;
export type PetAptitudeRange = { attribute: PetAttribute; min: number; max: number; maxOtherReduction: number };

export type PetProfile = {
  type: PetAttackType;
  attackTraitId: number;
  lifespan: number;
  aptitudes: PetAttributes;
  growthRates: readonly number[];
  temperamentWeights: readonly number[];
  initialSkills: readonly { skillId: number; chancePerMillion: number }[];
};

export type PetSpecies = PetProfile & {
  id: string;
  name: string;
  carryLevel: number;
  mutationRank?: PetMutationRank;
  mutationProfiles?: ReadonlyMap<PetAttackType, PetProfile>;
  hatchAptitude?: PetAptitudeRange;
};

export type PetRecord = {
  id: string;
  speciesId: string;
  name?: string;
  type?: PetAttackType;
  level: number;
  xp: number;
  hp: number;
  happiness: number;
  growth: number;
  growthKnown: boolean;
  aptitudes: PetAttributes;
  baseAttributes: PetAttributes;
  allocated: PetAttributes;
  temperament: PetTemperament;
  skillIds: number[];
};

export type PetRoster = {
  pets: PetRecord[];
  activePetId: string | null;
};

export type PetStats = {
  maxHp: number;
  physicalAttack: number;
  magicAttack: number;
  physicalDefense: number;
  magicDefense: number;
  hit: number;
  dodge: number;
  crit: number;
  critDefense: number;
};

export type PublicPetDetails = Pick<PetRecord, "id" | "speciesId" | "level" | "hp" |
  "temperament" | "aptitudes" | "skillIds"> & {
  name: string;
  type: PetAttackType;
  growth: number | null;
  attributes: PetAttributes;
  stats: PetStats;
};

type PetPrivateStats = Pick<PetRecord, "xp" | "happiness">;
export type PetDetails = PublicPetDetails & PetPrivateStats;
export type PetInspection = PublicPetDetails & Partial<PetPrivateStats>;

export type PetSkillKind = "manual" | "automatic" | "passive";
export type PetSkillFx = "hit" | "ice" | "fire" | "mystic" | "poison" | "heal" | "guard" | "cleanse" | "reflect" | "buff";
export type PetSkillScaling = { base: number; perBand?: number; perLevel?: number; bands?: readonly number[] };
export type PetSkillEffect =
  | { kind: "attack"; channels: Partial<Record<DamageChannel, PetSkillScaling>>; hits: number; radius?: number; maxTargets?: number }
  | { kind: "heal-self"; amount: PetSkillScaling }
  | { kind: "guard-owner"; percent: number; durationMs: number }
  | { kind: "cleanse-owner"; family: "sleep" }
  | { kind: "reflect"; chance: number; percent: number }
  | { kind: "owner-attribute"; attribute: PetAttribute; amount: PetSkillScaling }
  | { kind: "pet-stat"; statPercents: Partial<PetStats> };

export type PetSkillDefinition = {
  id: number;
  name: string;
  description: string;
  bookItemId: number;
  price?: number;
  kind: PetSkillKind;
  group: number;
  rank: number;
  cooldownMs: number;
  delayMs?: number;
  range: number;
  procChance: number;
  strategy?: PetStrategy;
  fx: PetSkillFx;
  hitChance?: number;
  effect: PetSkillEffect;
};
