import { combatComboCapacity } from "@/lib/lac-duong-combat/engine";
import type { CombatState } from "@/lib/lac-duong-combat/model";
import data from "./relive-data.json";

export const LONG_BA_THIEN = data.healer;

// Long Bá Thiên charges one tenth of the server's standard treatment fee.
export function quoteTreatment(level: number, state: CombatState) {
  const { hp, maxHp, mp, maxMp, rage, maxRage } = state.player;
  if (hp === maxHp && mp === maxMp && rage === maxRage &&
    (state.schoolId !== 2 || state.comboPoints >= combatComboCapacity(state))) return null;
  if (level < 10) return 0;
  const { rates, factor } = LONG_BA_THIEN.fee;
  const [hpRate, mpRate] = rates[Math.min(rates.length - 1, Math.floor(level / 10))];
  const standard = Math.floor((maxHp - hp) * hpRate + (maxMp - mp) * mpRate);
  return Math.floor((standard < 1 ? 100 : standard) * factor);
}
