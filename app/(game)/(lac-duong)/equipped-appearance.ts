import { SOUL_SLOT, soulVisual } from "../../../lib/lac-duong-combat/martial-soul";
import { phantomVisual } from "../../../lib/lac-duong-combat/phantom-soul";
import { activePhantoms, GEM_ITEMS, type EquipmentState } from "./equipment-state";
import { MOUNT_SLOT, OUTFIT_SLOT, WEAPON_SKIN_SLOT } from "./shop-appearance";

export type EquippedAppearance = {
  weaponId?: number | null;
  weaponGemId?: number;
  weaponSkinId?: number;
  armorId?: number | null;
  outfitId?: number | null;
  mountId?: number | null;
  /** The original visual of the martial soul or phantom on show. */
  soulVisual?: number;
};
export type AppearanceSource = Pick<EquipmentState, "character" | "equipped" | "phantoms" | "soulLook">;

function shownSoul(source: AppearanceSource) {
  const worn = source.equipped[SOUL_SLOT];
  if (!worn?.soul || source.soulLook === "hidden") return;
  const phantoms = activePhantoms(source);
  return phantoms && phantomVisual(phantoms, source.soulLook) || soulVisual(worn.itemId, worn.soul);
}

export function equipmentAppearance(source: AppearanceSource): EquippedAppearance {
  const { equipped } = source;
  const weapon = equipped[0];
  let weaponGem: ReturnType<typeof GEM_ITEMS.get>;
  for (const itemId of weapon?.sockets ?? []) {
    const gem = itemId === null ? undefined : GEM_ITEMS.get(itemId);
    if (gem && (!weaponGem || gem.level > weaponGem.level)) weaponGem = gem;
  }
  return {
    weaponId: weapon?.itemId,
    weaponGemId: weaponGem?.itemId,
    weaponSkinId: equipped[WEAPON_SKIN_SLOT]?.itemId,
    armorId: equipped[16]?.itemId,
    outfitId: equipped[OUTFIT_SLOT]?.itemId,
    mountId: equipped[MOUNT_SLOT]?.itemId,
    soulVisual: shownSoul(source),
  };
}
