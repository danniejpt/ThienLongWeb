import type { DamageChannels } from "../lac-duong-combat/model";
import { snapshotRound } from "../lac-duong-combat/math";
import {
  PET_ATTACK_TRAITS, PET_AUTOMATIC_SLOTS, PET_FOOD, PET_MANUAL_SLOTS, PET_MAX_HAPPINESS, PET_MIN_HAPPINESS,
  PET_REBIRTH_SCROLL, PET_ROSTER_LIMIT, PET_SKILLS, PET_SPECIES,
} from "./catalog";
import { PET_ATTRIBUTES, type PetAttackType, type PetAttributes, type PetDetails, type PetRecord, type PetSkillDefinition,
  type PetSkillScaling, type PetProfile, type PetSpecies, type PetStats, type PetStrategy, type PetTemperament, type PublicPetDetails } from "./model";
import { PET_MUTATION_TYPES } from "./mutations";
import { PET_DEATH_HAPPINESS_LOSS, PET_LEVEL_XP, PET_RESET_FEES, PET_STARTING_POINT_WEIGHTS } from "./source-data";

type Random = () => number;

const TEMPERAMENTS = ["timid", "careful", "loyal", "clever", "brave"] as const;
const GROWTH_LABELS = ["Sơ cấp", "Xuất sắc", "Kiệt xuất", "Trác việt", "Toàn mỹ"] as const;


const GROWTH_WEIGHTS = [887, 100, 10, 2, 1];
const APTITUDE_WEIGHTS = [500, 250, 125, 63, 31, 16, 8, 4, 2, 1];
// The supported scroll uses ruler 1, selecting RMB_GrowRate and RMBPerRate in the snapshot.
const REBIRTH_GROWTH_WEIGHTS = [0, 550, 290, 150, 10];
const REBIRTH_APTITUDE_WEIGHTS = [0, 0, 272, 340, 204, 68, 48, 34, 27, 7];
const APTITUDE_MULTIPLIERS = [1, 1.035, 1.07, 1.107, 1.145, 1.185, 1.226, 1.268, 1.312, 1.357, 1.404];
const NEW_SKILL_CHANCE_PER_THOUSAND = [1_000, 400, 150, 50, 20, 0, 0, 0, 0, 0, 0];

const LEVEL_UP_MANUAL_CHANCE = [1_500, 1_250, 1_042, 868, 723, 603, 503, 419, 349, 291, 243];
const LEVEL_UP_AI_CHANCE = [
  [3_000, 1_094, 399, 146, 53], [2_143, 781, 285, 104, 38], [1_531, 558, 204, 74, 27],
];

const STRATEGY: Record<PetStrategy, readonly number[]> = {
  physical: [0.5, 0.8, 1, 1.3, 2],
  magic: [2, 1.3, 1, 0.8, 0.5],
  protect: [0.5, 1.3, 2, 1, 0.8],
  defense: [1, 2, 1, 0.8, 0.5],
  counter: [0.5, 0.8, 1, 2, 1.3],
};

function drawWeighted(weights: readonly number[], random: Random): number {
  let ticket = Math.floor(random() * 1_000);
  for (let index = 0; index < weights.length; index += 1) {
    ticket -= weights[index];
    if (ticket < 0) return index;
  }
  return weights.length - 1;
}

function rollAptitudes(species: PetProfile, random: Random, weights: readonly number[]): PetAttributes {
  const band = drawWeighted(weights, random);
  const lower = APTITUDE_MULTIPLIERS[band];
  const span = APTITUDE_MULTIPLIERS[band + 1] - lower;
  const base = species.aptitudes;
  return {
    strength: Math.trunc(base.strength * (lower + random() * span)),
    spirit: Math.trunc(base.spirit * (lower + random() * span)),
    vitality: Math.trunc(base.vitality * (lower + random() * span)),
    willpower: Math.trunc(base.willpower * (lower + random() * span)),
    agility: Math.trunc(base.agility * (lower + random() * span)),
  };
}

function rollStartingAttributes(random: Random): PetAttributes {
  const startingPool = 75;
  const index = Math.min(PET_STARTING_POINT_WEIGHTS.length - 1, Math.floor(random() * PET_STARTING_POINT_WEIGHTS.length));
  const [strengthWeight, vitalityWeight, spiritWeight, agilityWeight, willpowerWeight] =
    PET_STARTING_POINT_WEIGHTS[index];
  const totalWeight = strengthWeight + vitalityWeight + spiritWeight + agilityWeight + willpowerWeight;
  const strength = Math.trunc(startingPool * strengthWeight / totalWeight);
  const vitality = Math.trunc(startingPool * vitalityWeight / totalWeight);
  const spirit = Math.trunc(startingPool * spiritWeight / totalWeight);
  const agility = Math.trunc(startingPool * agilityWeight / totalWeight);
  return { strength, spirit, vitality, agility, willpower: startingPool - strength - spirit - vitality - agility };
}

export function petRosterLimit(ownerLevel: number): number {
  return Math.min(PET_ROSTER_LIMIT, 2 + Math.floor((Math.max(1, ownerLevel) - 1) / 20));
}

export function petMaxLevel(ownerLevel: number): number {
  return Math.min(Math.max(1, ownerLevel) + 5, PET_LEVEL_XP.length - 1);
}

export function petXpToNext(level: number): number {
  return PET_LEVEL_XP[level] ?? 0;
}

export function petExperienceForKill(baseMonsterXp: number, monsterLevel: number, petLevel: number): number {
  const difference = Math.abs(monsterLevel - petLevel);
  const rate = difference >= 80 ? 0.4 : difference >= 25 ? 0.5 : difference > 20 ? (30 - difference) / 10 : 1;
  return 30 * Math.max(0, Math.trunc(baseMonsterXp * Math.fround(rate)));
}

export function petResetFee(pet: PetRecord): number {
  const carryLevel = PET_SPECIES.get(pet.speciesId)?.carryLevel ?? 0;
  const base = PET_RESET_FEES[carryLevel] ?? 0;
  return Math.max(1, Math.trunc(base * PET_REBIRTH_SCROLL.feePercent / 100));
}

export function petSkillLessonFee(pet: PetRecord, skillId: number): number {
  const carryLevel = PET_SPECIES.get(pet.speciesId)?.carryLevel ?? 0;
  const skill = PET_SKILLS.get(skillId);
  const otherManual = pet.skillIds.some(id => PET_SKILLS.get(id)?.kind === "manual");
  const sameGroup = pet.skillIds.some(id => PET_SKILLS.get(id)?.group === skill?.group);
  return skill?.kind === "manual" && otherManual && !sameGroup ? 990_000 : carryLevel * 200;
}

export function petGrowthLabel(speciesId: string, growth: number | null): string {
  if (growth === null) return "Chưa biết";
  const band = PET_SPECIES.get(speciesId)?.growthRates.indexOf(growth) ?? -1;
  return band < 0 ? String(growth) : `${GROWTH_LABELS[band]} · ${growth}`;
}

export function petAttributes(pet: PetRecord): PetAttributes {
  const bonus = pet.level - 1;
  const base = pet.baseAttributes;
  const points = pet.allocated;
  return {
    strength: base.strength + bonus + points.strength,
    spirit: base.spirit + bonus + points.spirit,
    vitality: base.vitality + bonus + points.vitality,
    willpower: base.willpower + bonus + points.willpower,
    agility: base.agility + bonus + points.agility,
  };
}

export function petFreePoints(pet: PetRecord): number {
  const spent = PET_ATTRIBUTES.reduce((sum, attribute) => sum + pet.allocated[attribute], 0);
  return Math.max(0, (pet.level - 1) * 5 - spent);
}

export function petStats(pet: PetRecord, activeSkillIds: readonly number[] = pet.skillIds): PetStats {
  const a = petAttributes(pet);
  const apt = pet.aptitudes;
  const growth = Math.fround(pet.growth / 1_000);
  // Historical PetAttrCalculator applies both terms before truncating, then adds the base.
  const stat = (base: number, levelRate: number, attr: number, aptitude: number, attrRate: number) =>
    base + Math.trunc(pet.level * Math.fround(levelRate) * growth + attr * aptitude * Math.fround(attrRate) / 1_000);
  const values: PetStats = {
    maxHp: stat(44, 60, a.vitality, apt.vitality, 18),
    physicalAttack: stat(50, 29, a.strength, apt.strength, 11),
    magicAttack: stat(50, 29, a.spirit, apt.spirit, 11),
    physicalDefense: stat(12, 28.8, a.vitality, apt.vitality, 10.8),
    magicDefense: stat(12, 28.8, a.willpower, apt.willpower, 10.8),
    hit: stat(16, 7.8, a.agility, apt.agility, 2.6),
    dodge: stat(5, 2.6, a.agility, apt.agility, 0.863),
    crit: stat(6, 0.06, a.agility, apt.agility, 0.02),
    critDefense: stat(6, 0.06, a.agility, apt.agility, 0.02),
  };
  for (const id of activeSkillIds) {
    const effect = PET_SKILLS.get(id)?.effect;
    if (effect?.kind !== "pet-stat") continue;
    for (const key of Object.keys(effect.statPercents) as (keyof PetStats)[]) {
      values[key] = Math.max(0, values[key] + Math.trunc(values[key] * (effect.statPercents[key] ?? 0) / 100));
    }
  }
  return values;
}

export const PET_NAME_MIN = 2;
export const PET_NAME_MAX = 12;

export function petDisplayName(pet: Pick<PetRecord, "name" | "speciesId">): string {
  return pet.name ?? PET_SPECIES.get(pet.speciesId)?.name ?? "Trân thú";
}

export function petNameInput(value: string): string | undefined {
  if (!value.isWellFormed()) return;
  const name = value.normalize("NFC");
  const length = Array.from(name).length;
  // Pet_AmendName_Clicked checks 2–12. CGSetPetAttribHandler forwards the name to StrSafeCheck.
  if (length < PET_NAME_MIN || length > PET_NAME_MAX || /["'()=\\\p{Cc}\p{Cf}]/u.test(name)) return;
  return name;
}

export function publicPetDetails(pet: PetRecord): PublicPetDetails {
  return {
    id: pet.id, speciesId: pet.speciesId, name: petDisplayName(pet), type: petAttackType(pet), level: pet.level, hp: pet.hp,
    temperament: pet.temperament, aptitudes: pet.aptitudes, skillIds: pet.skillIds,
    growth: pet.growthKnown ? pet.growth : null, attributes: petAttributes(pet), stats: petStats(pet),
  };
}

export function petDetails(pet: PetRecord): PetDetails {
  return { ...publicPetDetails(pet), xp: pet.xp, happiness: pet.happiness };
}

function petAttackType(pet: Pick<PetRecord, "speciesId" | "type">) {
  return pet.type ?? PET_SPECIES.get(pet.speciesId)?.type ?? "balanced";
}

export function petAttackTraits(pet: Pick<PetRecord, "speciesId" | "type">): DamageChannels {
  return PET_ATTACK_TRAITS[petAttackType(pet)];
}

export function petSkillMagnitude(scaling: PetSkillScaling, level: number): number {
  const progress = Math.max(0, Math.trunc(level));
  const index = Math.min(15, Math.floor(progress / 10));
  const bandLevel = progress % 10;
  const bandValue = scaling.bands?.[index] ?? scaling.base + index * (scaling.perBand ?? 0);
  return bandValue + snapshotRound(bandLevel * Math.fround(scaling.perLevel ?? 0));
}

export function petSkillProcChance(skill: PetSkillDefinition, temperament: PetTemperament): number {
  if (!skill.strategy || skill.kind !== "automatic") return skill.procChance;
  return Math.min(100, Math.round(skill.procChance * STRATEGY[skill.strategy][TEMPERAMENTS.indexOf(temperament)]));
}

export function hatchPet(speciesId: string, id: string, random: Random = Math.random): PetRecord | null {
  const species = PET_SPECIES.get(speciesId);
  if (!species) return null;
  const type = species.mutationProfiles
    ? PET_MUTATION_TYPES[Math.min(PET_MUTATION_TYPES.length - 1, Math.floor(PET_MUTATION_TYPES.length * random()))]
    : species.type;
  const profile = petProfile(species, type);
  const growth = profile.growthRates[drawWeighted(GROWTH_WEIGHTS, random)];
  let aptitudes: PetAttributes;
  if (species.hatchAptitude) {
    const { attribute, min, max, maxOtherReduction } = species.hatchAptitude;
    const primary = Math.min(max, min + Math.floor(random() * (max - min + 1)));
    aptitudes = { ...profile.aptitudes, [attribute]: primary };
    for (const other of PET_ATTRIBUTES) {
      if (other === attribute) continue;
      const reduction = Math.min(maxOtherReduction, Math.floor(random() * (maxOtherReduction + 1)));
      aptitudes[other] = primary - reduction;
    }
  } else {
    aptitudes = rollAptitudes(profile, random, APTITUDE_WEIGHTS);
  }
  const pet: PetRecord = {
    id, speciesId, level: 1, xp: 0, hp: 0, happiness: PET_MAX_HAPPINESS, growthKnown: false,
    ...(species.mutationRank && { type }),
    growth, aptitudes, baseAttributes: rollStartingAttributes(random),
    allocated: { strength: 0, spirit: 0, vitality: 0, willpower: 0, agility: 0 },
    temperament: TEMPERAMENTS[drawWeighted(profile.temperamentWeights, random)],
    skillIds: profile.initialSkills.filter(row => random() * 1_000_000 < row.chancePerMillion && PET_SKILLS.has(row.skillId))
      .map(row => row.skillId),
  };
  return { ...pet, hp: petStats(pet).maxHp };
}

export function petSummonBlocker(pet: PetRecord, ownerLevel: number): string | undefined {
  const species = PET_SPECIES.get(pet.speciesId);
  if (!species || ownerLevel < species.carryLevel) return "Chưa đủ cấp mang trân thú này.";
  if (pet.level > petMaxLevel(ownerLevel)) return "Cấp trân thú vượt giới hạn xuất chiến.";
  if (pet.hp <= 0) return "Trân thú cần được hồi sinh lực.";
  if (pet.happiness < PET_MIN_HAPPINESS) return "Trân thú cần ít nhất 60 điểm hoan hỉ để xuất chiến.";
}

export function allocatePetPoints(pet: PetRecord, points: Partial<PetAttributes>): PetRecord | null {
  if (Object.keys(points).some(attribute => !PET_ATTRIBUTES.includes(attribute as keyof PetAttributes))) return null;
  const allocated = { ...pet.allocated };
  let spent = 0;
  for (const attribute of PET_ATTRIBUTES) {
    const amount = points[attribute] ?? 0;
    if (!Number.isSafeInteger(amount) || amount < 0) return null;
    spent += amount;
    allocated[attribute] += amount;
  }
  if (spent <= 0 || spent > petFreePoints(pet)) return null;
  return { ...pet, allocated };
}

export function feedPet(pet: PetRecord): PetRecord | null {
  const maxHp = petStats(pet).maxHp;
  if (pet.hp >= maxHp && pet.happiness >= PET_MAX_HAPPINESS) return null;
  return { ...pet, hp: Math.min(maxHp, pet.hp + PET_FOOD.heal), happiness: Math.min(PET_MAX_HAPPINESS, pet.happiness + 1) };
}

export function playWithPet(pet: PetRecord): PetRecord | null {
  return pet.happiness < PET_MIN_HAPPINESS ? { ...pet, happiness: PET_MIN_HAPPINESS } : null;
}

export function downPet(pet: PetRecord): PetRecord {
  if (pet.hp <= 0) return pet;
  const loss = PET_DEATH_HAPPINESS_LOSS[pet.level] ?? 0;
  return { ...pet, hp: 0, happiness: Math.max(0, pet.happiness - loss) };
}

export function revealPetGrowth(pet: PetRecord): PetRecord {
  return pet.growthKnown ? pet : { ...pet, growthKnown: true };
}

export function resetPet(pet: PetRecord, random: Random = Math.random): PetRecord {
  const species = PET_SPECIES.get(pet.speciesId);
  if (!species || species.mutationRank) return pet;
  const next = {
    ...pet,
    growth: species.growthRates[drawWeighted(REBIRTH_GROWTH_WEIGHTS, random)],
    growthKnown: false,
    aptitudes: rollAptitudes(species, random, REBIRTH_APTITUDE_WEIGHTS),
  };
  return { ...next, hp: Math.min(next.hp, petStats(next).maxHp) };
}

function petProfile(species: PetSpecies, type: PetAttackType): PetProfile {
  return species.mutationProfiles?.get(type) ?? species;
}

export function isMutatedPet(pet: Pick<PetRecord, "speciesId">) {
  return PET_SPECIES.get(pet.speciesId)?.mutationRank !== undefined;
}

function learnOnLevelUp(species: PetProfile, known: number[], random: Random): number[] {
  const manualCount = known.filter(id => PET_SKILLS.get(id)?.kind === "manual").length;
  const aiCount = known.length - manualCount;
  const manualChance = manualCount === 0 ? LEVEL_UP_MANUAL_CHANCE[aiCount] ?? 0 : 0;
  const aiChance = LEVEL_UP_AI_CHANCE[manualCount]?.[aiCount] ?? 0;
  const roll = Math.floor(random() * 100_000);
  if (roll >= manualChance + aiChance) return known;

  const manual = roll < manualChance;
  const template = species.initialSkills.find(({ skillId }) => {
    const skill = PET_SKILLS.get(skillId);
    return skill && !known.includes(skillId) && (skill.kind === "manual") === manual;
  });
  const skill = template && PET_SKILLS.get(template.skillId);
  if (!skill) return known;

  // Native Realize selects the first missing innate skill and replaces a matching group only at a higher rank.
  const sameGroup = known.findIndex(id => PET_SKILLS.get(id)?.group === skill.group);
  if (sameGroup >= 0) {
    if (skill.rank <= (PET_SKILLS.get(known[sameGroup])?.rank ?? 0)) return known;
    return known.map((id, index) => index === sameGroup ? skill.id : id);
  }
  if (manual ? manualCount >= PET_MANUAL_SLOTS : aiCount >= PET_AUTOMATIC_SLOTS) return known;
  return [...known, skill.id];
}

export function gainPetExperience(pet: PetRecord, amount: number, ownerLevel: number, random: Random = Math.random): PetRecord {
  return awardPetExperience(pet, amount, ownerLevel, random).record;
}

export function awardPetExperience(pet: PetRecord, amount: number, ownerLevel: number, random: Random = Math.random) {
  const levelCap = petMaxLevel(ownerLevel);
  if (!Number.isFinite(amount) || amount < 1 || pet.level >= levelCap) return { record: pet, gained: 0 };
  let gained = Math.trunc(amount);
  let xp = pet.xp + gained;
  let level = pet.level;
  let skillIds = pet.skillIds;
  let spent = 0;
  const species = PET_SPECIES.get(pet.speciesId);
  let required = petXpToNext(level);
  while (level < levelCap && xp >= required) {
    xp -= required;
    spent += required;
    level += 1;
    required = petXpToNext(level);
    if (species) skillIds = learnOnLevelUp(petProfile(species, petAttackType(pet)), skillIds, random);
  }
  if (level >= levelCap) {
    gained = Math.max(0, spent - pet.xp);
    xp = 0;
  }
  if (level === pet.level) return { record: { ...pet, xp }, gained };
  const next = { ...pet, xp, level, skillIds, happiness: PET_MAX_HAPPINESS };
  return { record: { ...next, hp: petStats(next).maxHp }, gained };
}

export function learnPetSkill(pet: PetRecord, skillId: number, random: Random = Math.random): PetRecord | null {
  const skill = PET_SKILLS.get(skillId);
  if (!skill || pet.skillIds.includes(skillId)) return null;
  const skillIds = [...pet.skillIds];
  const similar = skillIds.findIndex(id => PET_SKILLS.get(id)?.group === skill.group);
  if (similar >= 0) {
    skillIds[similar] = skillId;
  } else if (skill.kind === "manual") {
    if (skillIds.filter(id => PET_SKILLS.get(id)?.kind === "manual").length >= PET_MANUAL_SLOTS) return null;
    skillIds.push(skillId);
  } else {
    const automaticSlots = skillIds.flatMap((id, index) => PET_SKILLS.get(id)?.kind === "manual" ? [] : [index]);
    const chance = NEW_SKILL_CHANCE_PER_THOUSAND[Math.min(automaticSlots.length, PET_AUTOMATIC_SLOTS)];
    if (!automaticSlots.length || random() * 1_000 < chance) skillIds.push(skillId);
    else {
      const replacement = Math.min(automaticSlots.length - 1, Math.floor(random() * automaticSlots.length));
      skillIds[automaticSlots[replacement]] = skillId;
    }
  }
  const next = { ...pet, skillIds };
  return { ...next, hp: Math.min(next.hp, petStats(next).maxHp) };
}
