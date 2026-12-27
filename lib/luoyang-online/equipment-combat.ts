import { RANK_16_MASTERY, type CombatCommand } from "../lac-duong-combat/model";
import { EQUIPMENT_EFFECTS } from "../lac-duong-combat/equipment-effects";
import { GEM_ITEMS, getCharacterStats, type EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";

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
  // Two copies of an item count once, as in the original game.
  const equipmentEffects = [...new Set(Object.values(equipment.equipped).flatMap(item => item && item.itemId in EQUIPMENT_EFFECTS ? [item.itemId] : []))];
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
      accuracy: stats.accuracy, evasion: stats.evasion,
      critical: stats.criticalAttack, criticalDefense: stats.criticalDefense,
    },
  };
}
