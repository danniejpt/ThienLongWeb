import { RANK_16_MASTERY, type CombatCommand } from "../lac-duong-combat/model";
import { tokenEffectId } from "../lac-duong-combat/command-token";
import { hiddenWeaponEffectIds } from "../lac-duong-combat/hidden-weapon";
import { engravedSkillId, engravingSkill } from "../lac-duong-combat/engraving";
import { soulEffectIds } from "../lac-duong-combat/martial-soul";
import { phantomRates } from "../lac-duong-combat/phantom-soul";
import { EQUIPMENT_EFFECTS } from "../lac-duong-combat/equipment-effects";
import { activePhantoms, GEM_ITEMS, getCharacterStats, wornFeatures, type EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";

const GEM_TRAINING_POINTS = [0, 1, 2, 4, 7, 10, 15, 20, 30, 50];

export function equipmentCombatCommand(equipment: EquipmentState, schoolId: number | null, initial = false):
  Extract<CombatCommand, { type: "syncEquipment" }> {
  const stats = getCharacterStats(equipment, schoolId);
  const { hp, mp, rage, maxRage } = equipment.character;
  let trainingScore = 0;
  for (const item of Object.values(equipment.equipped)) {
    for (const gemId of item?.sockets ?? []) {
      const gem = gemId === null ? undefined : GEM_ITEMS.get(gemId);
      if (gem) trainingScore += GEM_TRAINING_POINTS[Math.min(9, Math.max(gem.level, gem.secondaryLevel ?? 0))] ?? 0;
    }
  }
  const floor = stats.iceResistanceFloor || stats.fireResistanceFloor || stats.mysticResistanceFloor || stats.poisonResistanceFloor
    ? { ice: stats.iceResistanceFloor, fire: stats.fireResistanceFloor, mystic: stats.mysticResistanceFloor, poison: stats.poisonResistanceFloor } : undefined;
  // Two copies of an item count once, as in the original game.
  const equipmentEffects = [...new Set(Object.values(equipment.equipped).flatMap(item => {
    if (!item) return [];
    if (item.hiddenWeapon) return hiddenWeaponEffectIds(item.hiddenWeapon);
    if (item.soul) return soulEffectIds(item.soul);
    const token = item.token && tokenEffectId(item.token);
    return token ? [token] : item.itemId in EQUIPMENT_EFFECTS ? [item.itemId] : [];
  }))];
  // Features 4 and 5 are already part of the totals.
  const features = Object.fromEntries(Object.entries(wornFeatures(equipment)).filter(([id]) => id !== "4" && id !== "5"));
  const phantoms = activePhantoms(equipment), channelRates = phantoms && phantomRates(phantoms);
  // Only a necklace takes an engraving that strengthens a skill.
  const engraving = equipment.equipped[7]?.engraving, engraved = schoolId !== null && engraving ? engravingSkill(engraving) : undefined;
  return {
    type: "syncEquipment", armed: !!equipment.equipped[0], equipmentEffects,
    proficiency: { masteryLevel: RANK_16_MASTERY, trainingScore },
    resources: { maxHp: stats.maxHp, maxMp: stats.maxMp, maxRage, ...(initial && { hp, mp, rage }) },
    stats: {
      attack: { external: stats.externalAttack, internal: stats.internalAttack,
        ice: stats.iceAttack, fire: stats.fireAttack, mystic: stats.mysticAttack, poison: stats.poisonAttack },
      defense: { external: stats.externalDefense, internal: stats.internalDefense,
        ice: stats.iceResistance, fire: stats.fireResistance, mystic: stats.mysticResistance, poison: stats.poisonResistance },
      penetration: { ice: stats.iceResistanceReduction, fire: stats.fireResistanceReduction,
        mystic: stats.mysticResistanceReduction, poison: stats.poisonResistanceReduction },
      ...(floor && { resistanceFloor: floor }),
      ...((stats.pierceDamage > 0 || stats.pierceDefense > 0) && { pierce: { damage: stats.pierceDamage, defense: stats.pierceDefense } }),
      ...(Object.keys(features).length > 0 && { features }),
      ...(channelRates && { channelRates }),
      ...(engraved && { engravedSkill: { skillId: engravedSkillId(schoolId!, engraved.skill), [engraved.skill === "skill1" ? "flat" : "percent"]: engraved.value } }),
      accuracy: stats.accuracy, evasion: stats.evasion,
      critical: stats.criticalAttack, criticalDefense: stats.criticalDefense,
    },
  };
}
