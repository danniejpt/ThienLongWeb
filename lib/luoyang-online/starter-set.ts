import type { EquipmentItem } from "../../app/(game)/(lac-duong)/equipment-state";
import { defaultLuoyangAppearance } from "../luoyang-character";
import { BOT_TIERS, outfitBot } from "./bots/gear";

/** The same shopping trip the strongest bots make, so the set never exceeds what KNB can buy. */
export const starterSet = (schoolId: number, random: () => number): EquipmentItem[] =>
  Object.values(outfitBot({ ...defaultLuoyangAppearance("male"), name: "" }, schoolId, BOT_TIERS.length - 1, random).equipped).filter(item => item !== undefined);
