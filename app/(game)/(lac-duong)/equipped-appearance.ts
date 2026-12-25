import { GEM_ITEMS, type EquipmentState } from "./equipment-state";
import { MOUNT_SLOT, OUTFIT_SLOT, WEAPON_SKIN_SLOT } from "./shop-appearance";

export type EquippedAppearance = {
  weaponId?: number | null;
  weaponGemId?: number;
  weaponSkinId?: number;
  armorId?: number | null;
  outfitId?: number | null;
  mountId?: number | null;
};

export function equipmentAppearance(equipped: EquipmentState["equipped"]): EquippedAppearance {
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
  };
}
