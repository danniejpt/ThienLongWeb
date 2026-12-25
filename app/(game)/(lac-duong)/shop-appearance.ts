import catalog from "../../../research/lac-duong-equipment/shop-appearance.json";
import weaponSkinCatalog from "../../../research/lac-duong-equipment/weapon-skins.json";
import type { Gender } from "@/lib/luoyang-character";

export const OUTFIT_SLOT = 2;
export const MOUNT_SLOT = 8;
export const WEAPON_SKIN_SLOT = 19;
export const WEAPON_SKIN_ASSETS = "/assets/lac-duong-local/weapon-skins/";
const MOUNT_SPEED_MULTIPLIER_PERCENT = 115;

const standardStats = {
  maxHp: 7200, strength: 188, spirit: 188, vitality: 186, willpower: 186, agility: 135, allPrimaryAttributes: 51,
};
const starterStats = Object.fromEntries(
  Object.entries(standardStats).map(([stat, value]) => [stat, Math.floor(value / 3)]),
);

const fixedStats: Readonly<Record<number, Record<string, number>>> = {
  5_000: { ...starterStats, maxHp: 2_000 },
  20_000: standardStats,
  50_000: { maxHp: 12000, strength: 260, spirit: 260, vitality: 258, willpower: 258, agility: 185, allPrimaryAttributes: 70 },
  100_000: { maxHp: 18000, strength: 320, spirit: 320, vitality: 420, willpower: 380, agility: 245, allPrimaryAttributes: 100 },
};

const costumesAndMounts = catalog.map(item => ({
  ...item,
  category: item.kind === "mount" ? "mount" as const : "outfit" as const,
  equipPoint: item.kind === "mount" ? MOUNT_SLOT : OUTFIT_SLOT,
  stats: fixedStats[item.price],
  ...(item.kind === "mount" && {
    speedBonus: item.fixedSpeedBonus ?? ((100 + (item.speedBonus ?? 0)) * MOUNT_SPEED_MULTIPLIER_PERCENT / 100 - 100),
  }),
}));

const weaponSkinStats = {
  iceAttack: 300, fireAttack: 300, mysticAttack: 300, poisonAttack: 300,
  maxHp: 18_000, vitality: 200,
};

export type ShopAppearanceCategory = "mount" | "outfit" | "weaponSkin";
type ShopAppearance = Omit<(typeof costumesAndMounts)[number], "category"> & {
  category: ShopAppearanceCategory;
  displayedWeaponType?: number;
};

export const SHOP_APPEARANCE: readonly ShopAppearance[] = [
  ...costumesAndMounts,
  ...weaponSkinCatalog.map((item): ShopAppearance => ({
    ...item,
    kind: "weaponSkin",
    category: "weaponSkin",
    displayedWeaponType: item.equipmentType,
    equipPoint: WEAPON_SKIN_SLOT,
    price: 200_000,
    requiredLevel: 1,
    description: "Thời trang dành cho ô Huyễn sắc vũ khí. Mặc cùng vũ khí đang dùng.",
    stats: weaponSkinStats,
  })),
];

const byItem = new Map(SHOP_APPEARANCE.map(item => [item.itemId, item]));

export function shopAppearance(itemId: number | null | undefined) {
  return itemId == null ? undefined : byItem.get(itemId);
}

export function shopOutfitAsset(item: ReturnType<typeof shopAppearance>, gender?: Gender) {
  if (item?.category !== "outfit") return undefined;
  const path = `shop-appearance/outfit-${item.visualId}`;
  if (gender !== "female") return path;
  return item.femaleVariant ? path + "-female" : undefined;
}
