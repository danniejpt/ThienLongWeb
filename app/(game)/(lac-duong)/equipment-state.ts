import equipmentCatalog from "../../../research/lac-duong-equipment/equipment-8x.json";
import highLevelCatalog from "../../../research/lac-duong-equipment/equipment-11x.json";
import gemCatalog from "../../../research/lac-duong-equipment/gem-catalog.json";
import gemComposeClient from "./gem-compose-client.json";
import { AUTO_RONG_VIET_VOUCHER_ID, AUTO_RONG_VIET_VOUCHER_NAME, AUTO_RONG_VIET_VOUCHER_PENDING,
  isAutoRongVietVoucherSerial, type AutoRongVietVoucherSerial } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import { HOA_DANG_DAILY_COUNT, HOA_DANG_ITEM, HOA_DANG_ITEMS, HOA_DANG_PROTECTION, HOA_DANG_PROTECTION_PRICE,
  isHoaDangItem, type HoaDangDrop, type HoaDangItemId } from "@/lib/hoa-dang";
import { schoolAttributeRates } from "@/lib/lac-duong-combat/school-attributes";
import { newToken, rollTokenLine, TOKEN_CLAIM_KNB, TOKEN_FREE_SKILLS, TOKEN_GRADES, TOKEN_JEWEL_COLORS, TOKEN_JEWEL_FEE, TOKEN_JEWEL_KNB,
  TOKEN_JEWEL_MAX_LEVEL, TOKEN_JEWEL_UP_FEE, TOKEN_JEWELS, TOKEN_LEARN_KNB, TOKEN_LEVEL, TOKEN_MATERIAL_STACK, TOKEN_MATERIALS, TOKEN_MAX_STARS,
  TOKEN_MAX_TRIES, TOKEN_REFORGE_FEE, TOKEN_SKILL_FEE, TOKEN_SKILLS, TOKEN_SLOT, TOKEN_STAR_FEE, TOKEN_STARS, tokenGrade, tokenJewelCost,
  tokenJewelRefund, tokenStats, validToken, type TokenData, type TokenGrade, type TokenStars } from "@/lib/lac-duong-combat/command-token";
import { growTattoo, newTattoo, rollTattooLines, TATTOO_BRUSH_TRADE, TATTOO_BRUSHES, TATTOO_EXTENDED, TATTOO_EXTENDED_MAX, TATTOO_FEE, TATTOO_FEED_MAX,
  TATTOO_GROWTH, TATTOO_ITEM_ID, TATTOO_KNB, TATTOO_LEVEL, TATTOO_MATERIALS, TATTOO_MAX_LEVEL, TATTOO_MAX_STARS, TATTOO_NAME, TATTOO_SLOT, TATTOO_STARS,
  tattooBase, tattooExtendedCost, tattooGrowthLeft, tattooStats, validTattoo, type TattooData, type TattooExtendedKind,
} from "@/lib/lac-duong-combat/dragon-tattoo";
import { breakHiddenWeapon, HIDDEN_WEAPON_EXP_FEE, HIDDEN_WEAPON_FINE_ROLLS, HIDDEN_WEAPON_MATERIALS, HIDDEN_WEAPON_MAX_LEVEL, HIDDEN_WEAPON_MAX_STARS,
  HIDDEN_WEAPON_MAX_TRIES, HIDDEN_WEAPON_POISON_FEE, HIDDEN_WEAPON_POISON_MAX, HIDDEN_WEAPON_PRICES, HIDDEN_WEAPON_QUALITY_FEE, HIDDEN_WEAPON_REBIRTH_FEE,
  HIDDEN_WEAPON_REFINE_FEE, HIDDEN_WEAPON_SKILL_FEE, HIDDEN_WEAPON_SLOT, HIDDEN_WEAPON_STAR_FEE, HIDDEN_WEAPON_STARS, HIDDEN_WEAPON_UPGRADES,
  HIDDEN_WEAPON_WASH_FEE, HIDDEN_WEAPONS, hiddenWeaponBase, hiddenWeaponBlocked, hiddenWeaponBreakFee, hiddenWeaponExp, hiddenWeaponExpToStop, hiddenWeaponGrade,
  hiddenWeaponPoisonCost, hiddenWeaponQualityMax, hiddenWeaponStats, hiddenWeaponWashLimit, newHiddenWeapon, newHiddenWeaponPoison,
  refineHiddenWeaponPoison, rollHiddenWeaponCombo, rollHiddenWeaponQuality, rollHiddenWeaponSkill, trainHiddenWeapon, validHiddenWeapon,
  type HiddenWeaponData, type HiddenWeaponGrade, type HiddenWeaponPoisonLine } from "@/lib/lac-duong-combat/hidden-weapon";
import { ADVANCE_FEE, ADVANCE_LEVEL, ADVANCE_TOOL_ITEMS, advanceCap, advanceLeft, advanceRefund, advanceTool, activeFeatures, ENGRAVING_BLUEPRINTS, ENGRAVING_COMPOSE_FEE,
  ENGRAVING_FEATURES, ENGRAVING_LEVEL, ENGRAVING_MATERIALS, ENGRAVING_MAX_COUNT, ENGRAVING_MAX_LEVEL, ENGRAVING_PRODUCTS, ENGRAVING_REMOVE_FEE, ENGRAVING_TRANSFER_FEE,
  ENGRAVING_TRANSFER_LEVEL, ENGRAVINGS, engravingProduct, engravingProductId, engravingRaiseCost, engravingStats, FEATURE_ADVANCE, FEATURE_BOOKS, FEATURE_MAX_LEVEL,
  FEATURE_STEPS, fitsEngraving, temperEngraving, USABLE_FEATURES, validEngraving, validFeatures, type EngravingData, type EngravingFeatures } from "@/lib/lac-duong-combat/engraving";
import { APTITUDE_STATS, aptitudeFee, ENHANCE_LOW_GEAR, ENHANCE_MAX, ENHANCE_MAX_TRIES, ENHANCE_SCROLLS, ENHANCE_SETS, ENHANCE_STEPS, enhanceChance, enhanceEssence, enhancePierce,
  enhanceSetTier, enhanceTransferFee, REFINE_MATERIALS, refinedBase, rollAptitude, validAptitude, validEnhance, validEnhanceFails } from "@/lib/lac-duong-combat/refinement";
import { growSoul, isSoul, newSoul, rollSoulGrowth, rollSoulSkill, SOUL_BEADS, SOUL_FEED_MAX, SOUL_FORGET_FEE, SOUL_KNB, SOUL_LEARN_FEE, SOUL_LEVEL,
  SOUL_LINE_MAX, SOUL_LINES, SOUL_MATERIALS, SOUL_MAX_COMPOSE, SOUL_MAX_LIFE, SOUL_RENEW_FEE, SOUL_SHARD_EXP, SOUL_SKILL_LEVELS, SOUL_SKILL_MAX, SOUL_SLOT,
  SOUL_SLOT_MAX_TRIES, SOUL_STONES, SOUL_STUDY_FEES, soulBead, soulComposeFee, soulComposeRecipe, soulExpLeft, soulLineFee, soulPassivePercent, soulQuickRecipe, soulSkill, soulSkillFee, soulSlotStep, soulStats,
  soulStone, SOULS, validSoul, type SoulData } from "@/lib/lac-duong-combat/martial-soul";
import { PHANTOM_COMPOSE, PHANTOM_DAILY_TRIES, PHANTOM_DUST, PHANTOM_DUST_RECIPES, PHANTOM_LEVEL, PHANTOM_MAX_RANK, PHANTOM_SHARDS, PHANTOM_UNLOCK, phantomChance, phantomCost,
  phantomFull, phantomGrade, phantomLevel, PHANTOMS, phantomStats, phantomToday, validPhantoms, type PhantomData, type PhantomSide, type SoulLook } from "@/lib/lac-duong-combat/phantom-soul";
import { EQUIPMENT_EFFECTS } from "@/lib/lac-duong-combat/equipment-effects";
import type { CombatState, Elements } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS, recoveryItemBlocker } from "@/lib/lac-duong-combat/recovery-items";
import { SONGSHAN_CHARM, SONGSHAN_GOLD, SONGSHAN_KNB, type BossEquipmentDrop, type HiddenWeaponDrop, type SongshanLootItem } from "@/lib/lac-duong-combat/songshan";
import { PET_FOOD, PET_SHOP_ITEMS } from "@/lib/lac-duong-pets/catalog";
import { medicineBlocker, NPC_PHARMACY_STOCK, npcMedicine, npcResalePrice, NPC_SHOP_BUYBACK_SLOTS, NPC_SHOP_MAX_PURCHASE } from "@/lib/npc-pharmacy";
import { PROVISION_LEVEL, PROVISIONS, SECRET_FOOD_GROUP } from "@/lib/secret-provisions";
import { normalizeZaloPhoneNumber } from "@/lib/zalo-phone";
import { LONG_BA_THIEN, quoteTreatment } from "./long-ba-thien";

import { MOUNT_SLOT, OUTFIT_SLOT, SHOP_APPEARANCE, WEAPON_SKIN_SLOT, shopAppearance, type ShopAppearanceCategory } from "./shop-appearance";

export type BagTab = "items" | "materials" | "quest";
type Stars = typeof STAR_VALUES[number];

export type Stats = Record<string, number>;
type EquipmentTemplate = {
  itemId: number;
  name: string;
  artifact?: true;
  /** One of the Trùng Lâu treasures, which always carry every line. */
  trungLau?: true;
  /** A command token. It grows through its own actions and never rolls lines. */
  token?: true;
  /** A hidden weapon and a dragon tattoo grow in the same way. */
  hiddenWeapon?: true;
  tattoo?: true;
  soul?: true;
  fixedStats?: Stats;
  icon: string;
  requiredLevel: number;
  equipPoint: number;
  equipmentType: number;
  equipmentTypeName: string;
  durability: number;
  initialValueSegment: number;
  minimumAttributeCount: number;
  maximumAttributeCount: number;
  baseStats: Stats;
  rollOptions: Stats;
  visualId: number | null;
};

type Gem = {
  itemId: number;
  name: string;
  icon: string;
  level: number;
  secondaryLevel?: number;
  family: string;
  typeCode: number;
  gemIndex: number;
  stats: Stats;
  catalogVariant: string;
  sameEffectStandardItemId?: number;
};

type Material = {
  itemId: number;
  name: string;
  icon: string;
  description?: string;
  level: number;
  service: "socket" | "remove" | "token" | "hiddenWeapon" | "tattoo" | "refine" | "engraving" | "soul";
};

type ItemIdentity = {
  id: string;
  itemId: number;
  bound: boolean;
  locked: boolean;
};

export type EquipmentItem = ItemIdentity & {
  kind: "equipment";
  stars: Stars;
  affixes: { stat: string; value: number }[];
  sockets: [] | [number | null, number | null, number | null, number | null];
  /** Gear from bosses and events hides its lines, and cannot be worn, until a scroll identifies it. */
  unidentified?: true;
  /** Judged points for each of APTITUDE_STATS. */
  aptitude?: number[];
  enhance?: number;
  /** Failures since the last success. Each makes the next try likelier. */
  enhanceFails?: number;
  engraving?: EngravingData;
  soul?: SoulData;
  /** Only a command token, a hidden weapon or a dragon tattoo has its own one of these. */
  token?: TokenData;
  hiddenWeapon?: HiddenWeaponData;
  tattoo?: TattooData;
};

export type StackItem = ItemIdentity & {
  kind: "gem" | "material" | "loot" | "medicine";
  quantity: number;
  denomination?: number;
  remaining?: number;
};

export type RecoveryItem = ItemIdentity & { kind: "recovery"; quantity: 1; remaining: number };

export type AutoRongVietVoucherItem = ItemIdentity & {
  kind: "voucher";
  itemId: typeof AUTO_RONG_VIET_VOUCHER_ID;
  quantity: 1;
  voucherSerial: AutoRongVietVoucherSerial;
  zaloLast4?: string;
};

export type BagItem = EquipmentItem | StackItem | RecoveryItem | AutoRongVietVoucherItem;

export type NpcShopBuybackEntry = { saleId: string; item: BagItem; price: number };

export type EquipmentState = {
  version: 1;
  revision: number;
  nextId: number;
  character: {
    name: string;
    level: number;
    school: string;
    hp: number;
    mp: number;
    rage: number;
    maxRage: number;
    unspentPoints: number;
    allocatedPoints: PrimaryAllocation;
  };
  wallet: { knb: number; gold: number; jiaozi?: number };
  bag: Record<BagTab, (BagItem | null)[]>;
  equipped: Partial<Record<number, EquipmentItem>>;
  npcShopBuyback?: NpcShopBuybackEntry[];
  /** Command token skills this character has learned. */
  tokenSkills?: number[];
  /** The level learned of each engraving feature. */
  engravingFeatures?: EngravingFeatures;
  phantoms?: PhantomData;
  /** Unset shows the phantom in Càn. */
  soulLook?: Exclude<SoulLook, "can">;
};

export type EquipmentAction = (
  | { type: "purchase"; offerId: string; quantity?: number }
  | { type: "buyMedicine"; templateId: number; quantity: number }
  | { type: "sellAtPharmacy"; itemId: string }
  | { type: "buyBackAtPharmacy"; saleId: string }
  | { type: "useMedicine"; itemId: string }
  | { type: "allocatePoints"; points: PrimaryAllocation }
  | { type: "pickupLoot"; item: HoaDangDrop }
  | { type: "grantHoaDang" }
  | { type: "grantSet"; items: readonly EquipmentItem[] }
  | { type: "consumeHoaDang"; itemId: HoaDangItemId }
  | { type: "useLoot"; itemId: string }
  | { type: "submitAutoVoucher"; itemId: string; zaloPhone: string }
  | { type: "useRecovery"; itemId: string | number }
  | { type: "treatAtHealer"; fee: number }
  | { type: "equip"; itemId: string; slot?: number }
  | { type: "unequip"; slot: number }
  | { type: "move"; tab: BagTab; from: number; to: number }
  | { type: "sort"; tab: BagTab }
  | { type: "toggleLock"; itemId: string }
  | { type: "split"; itemId: string; quantity: number }
  | { type: "destroy"; itemId: string }
  | { type: "socket"; equipmentId: string; gemId: string; materialId?: string }
  | { type: "removeGem"; equipmentId: string; socket: number; materialId?: string }
  | { type: "composeGem"; gemIds: readonly string[]; charmId?: string; confirmed: boolean }
  | { type: "tokenClaim" }
  | { type: "tokenUpgrade"; itemId: string }
  | { type: "tokenStar"; itemId: string; tries: number }
  | { type: "tokenReforge"; itemId: string; lines: readonly number[] }
  | { type: "tokenJewel"; itemId: string; slot: number; jewel: string }
  | { type: "tokenJewelUp"; itemId: string; slot: number; levels: number }
  | { type: "tokenShatter"; itemId: string; slot: number }
  | { type: "tokenLearn"; skill: number }
  | { type: "tokenSkill"; itemId: string; skill: number }
  | { type: "hiddenWeaponTrain"; itemId: string; full: boolean }
  | { type: "hiddenWeaponBreak"; itemId: string }
  | { type: "hiddenWeaponWash"; itemId: string; stat: number; tries: number }
  | { type: "hiddenWeaponSkill"; itemId: string }
  | { type: "hiddenWeaponQuality"; itemId: string; fine: boolean; tries: number }
  | { type: "hiddenWeaponRebirth"; itemId: string }
  | { type: "hiddenWeaponUpgrade"; itemId: string }
  | { type: "hiddenWeaponStar"; itemId: string }
  | { type: "hiddenWeaponCombo"; itemId: string }
  | { type: "hiddenWeaponPoison"; itemId: string; element: Elements }
  | { type: "hiddenWeaponRefine"; itemId: string; line: HiddenWeaponPoisonLine; tries: number }
  | { type: "tattooGrow"; itemId: string; material: keyof typeof TATTOO_GROWTH; count: number }
  | { type: "tattooFeed"; itemId: string; foodId: string }
  | { type: "tattooStar"; itemId: string }
  | { type: "tattooReroll"; itemId: string }
  | { type: "tattooExtend"; itemId: string; kind: TattooExtendedKind; element: Elements | null }
  | { type: "tattooBrush"; count: number }
  | { type: "refineIdentify"; itemId: string }
  | { type: "refineAptitude"; itemId: string }
  | { type: "refineEnhance"; itemId: string; target: number; tries: number }
  | { type: "refineScroll"; itemId: string; level: number }
  | { type: "refineTransfer"; itemId: string; targetId: string }
  | { type: "engravingCompose"; kind: number; count: number }
  | { type: "engravingApply"; itemId: string; product: number }
  | { type: "engravingRaise"; itemId: string }
  | { type: "engravingRemove"; itemId: string }
  | { type: "engravingTransfer"; itemId: string; targetId: string }
  | { type: "engravingAdvance"; itemId: string }
  | { type: "engravingTemper"; itemId: string; fine: boolean; count: number }
  | { type: "engravingRevert"; itemId: string }
  | { type: "engravingLearn"; feature: number }
  | { type: "engravingFeature"; itemId: string; feature: number | null }
  | { type: "soulCompose"; itemId: string; foodId: string }
  | { type: "soulSlot"; itemId: string; fine: boolean; tries: number }
  | { type: "soulLearn"; itemId: string; family: string }
  | { type: "soulForget"; itemId: string; family: string }
  | { type: "soulRaise"; itemId: string; family: string }
  | { type: "soulStone"; material: number; count: number }
  | { type: "soulQuick"; product: number; count: number }
  | { type: "soulStudy"; itemId: string }
  | { type: "soulSkillUp"; itemId: string; slot: number }
  | { type: "soulReroll"; itemId: string }
  | { type: "soulLife"; itemId: string }
  | { type: "soulGrowth"; itemId: string; fine: boolean; tries: number }
  | { type: "soulFeed"; itemId: string; material: keyof typeof SOUL_SHARD_EXP; count: number }
  | { type: "phantomAdvance"; phantom: number }
  | { type: "phantomRaise"; phantom: number; tries: number }
  | { type: "phantomPlace"; phantom: number; side: PhantomSide | null }
  | { type: "showSoul"; look: SoulLook }
  | { type: "phantomDust"; product: keyof typeof PHANTOM_DUST_RECIPES; count: number }
) & { expectedRevision?: number };

export type ShopOffer = {
  id: string;
  itemId: number;
  kind: Exclude<BagItem["kind"], "voucher">;
  category?: ShopAppearanceCategory | "token" | "hiddenWeapon" | "tattoo" | "refine" | "engraving" | "soul" | "provision" | "petEgg" | "petSkill" | "petChest";
  price: number;
  name: string;
  level: number;
  icon: string;
};

export const EQUIPMENT_SAVE_KEY = "luoyang-equipment-v1";
export const STACK_LIMIT = 99;
export const AUTO_RONG_VIET_VOUCHER_DESCRIPTION = "Lệnh thưởng của Kiếm Khách Bạch Lâm Hy, đổi một tháng sử dụng Auto Rồng Việt.#r" +
  "#cFFCC00Máy chủ trao tối đa hai phiếu.";
export const LOOT_ITEMS = new Map<number, { name: string; description: string }>([
  ...Object.entries(HOA_DANG_ITEMS).map(([id, entry]) => [Number(id), entry] as const),
  ...Array.from(PET_SHOP_ITEMS, ([id, { name, description }]) => [id, { name, description }] as const),
  [SONGSHAN_CHARM, {
    name: gemComposeClient.charm.name,
    description: gemComposeClient.charm.description,
  }],
  [SONGSHAN_KNB, {
    name: "Phiếu Kim Nguyên Bảo",
    description: "Sau khi sử dụng sẽ có thể đổi thành Kim Nguyên Bảo. #r#c00FF00 (Nhấn chuột phải sử dụng)",
  }],
  [SONGSHAN_GOLD, {
    name: "Ngân Phiếu",
    description: "Đây là 1 tấm ngân phiếu.#r#RKhông thể giao dịch#r#c00FF00Ấn chuột phải để sử dụng: Gia tăng số lượng tiền vàng nhất định.",
  }],
]);

export function getLootItemName(itemId: number, denomination?: number) {
  const name = LOOT_ITEMS.get(itemId)?.name ?? "Vật phẩm";
  if (!denomination) return name;
  return name + " · " + denomination.toLocaleString("vi-VN") + (itemId === SONGSHAN_KNB ? " KNB" : " vàng");
}

function validLootDenomination(itemId: number, denomination: number | undefined) {
  if (itemId === SONGSHAN_GOLD) return denomination === 10 || denomination === 20;
  if (itemId === SONGSHAN_KNB) return denomination === 1000 || denomination === 5000 || denomination === 10000;
  return (itemId === SONGSHAN_CHARM || isHoaDangItem(itemId) || PET_SHOP_ITEMS.has(itemId)) && denomination === undefined;
}
export const BAG_SIZES: Record<BagTab, number> = { items: 45, materials: 90, quest: 10 };
/** Older saves have a smaller tab for materials. It grows when they load. */
const OLD_MATERIAL_SLOTS = 45;
const BAG_TABS: BagTab[] = ["items", "materials", "quest"];
const STAR_VALUES = [6, 7, 8, 9, 10] as const;
export const PRIMARY_STATS = ["strength", "spirit", "vitality", "willpower", "agility"] as const;
export type PrimaryAllocation = Partial<Record<(typeof PRIMARY_STATS)[number], number>>;

/** Every character plays at the level cap. */
export const CHARACTER_LEVEL = 119;

function potentialAtLevel(level: number) {
  return Math.max(0, Math.min(level, 39) - 29) +
    2 * Math.max(0, Math.min(level, 49) - 39) + 3 * Math.max(0, level - 49);
}

function allocationTotal(points: unknown): number | undefined {
  if (!points || typeof points !== "object" || Array.isArray(points)) return;
  const entries = Object.entries(points);
  if (!entries.every(([stat, value]) => PRIMARY_STATS.some(primary => primary === stat) && isCount(value))) return;
  const sum = entries.reduce((total, [, value]) => total + value, 0);
  return isCount(sum) ? sum : undefined;
}
const INSERT_CHARM = 30900010;
const FIRST_REMOVE_CHARM = 30900036;

export const EQUIP_SLOTS = [
  { id: 0, name: "Vũ khí" },
  { id: 1, name: "Mão" },
  { id: 16, name: "Y phục" },
  { id: 15, name: "Hộ kiên" },
  { id: 14, name: "Hộ uyển" },
  { id: 3, name: "Hộ thủ" },
  { id: 5, name: "Yêu đai" },
  { id: 4, name: "Hài" },
  { id: 7, name: "Hạng liên" },
  { id: 6, name: "Nhẫn 1" },
  { id: 11, name: "Nhẫn 2" },
  { id: 12, name: "Hộ phù 1" },
  { id: 13, name: "Hộ phù 2" },
  { id: OUTFIT_SLOT, name: "Thời trang" },
  { id: MOUNT_SLOT, name: "Kỵ" },
  { id: WEAPON_SKIN_SLOT, name: "Huyễn sắc vũ khí" },
  { id: TOKEN_SLOT, name: "Lệnh bài" },
  { id: HIDDEN_WEAPON_SLOT, name: "Ám khí" },
  { id: TATTOO_SLOT, name: "Long văn" },
  { id: SOUL_SLOT, name: "Võ hồn" },
];

function catalogStats(source: Record<string, number | undefined>): Stats {
  return Object.fromEntries(Object.entries(source).filter((line): line is [string, number] => line[1] !== undefined));
}

const artifactOptions = { accuracy: 1, criticalAttack: 1, agility: 1, allPrimaryAttributes: 1 };
const externalArtifactOptions: Stats = { ...artifactOptions, externalAttack: 1, strength: 1, vitality: 1 };
const internalArtifactOptions: Stats = { ...artifactOptions, internalAttack: 1, spirit: 1, willpower: 1 };

// EquipBase lists several variants of each level-82 artifact. Use the base four IDs.
const artifactWeapons: EquipmentTemplate[] = [
  { itemId: 10300004, name: "Dung Kim Lạc Nhật Đao", icon: "Shenqi_3", equipmentType: 0,
    equipmentTypeName: "Đao Búa", visualId: 646, rollOptions: externalArtifactOptions },
  { itemId: 10302004, name: "Thu Thủy Vô Ngấn Kiếm", icon: "Shenqi_2", equipmentType: 2,
    equipmentTypeName: "Đơn Đoản", visualId: 647, rollOptions: internalArtifactOptions },
  { itemId: 10304004, name: "Vạn Hác Tùng Phong Phiến", icon: "Shenqi_4", equipmentType: 4,
    equipmentTypeName: "Phiến", visualId: 649, rollOptions: internalArtifactOptions },
  { itemId: 10305004, name: "Bích Hải Ngân Đào Hoàn", icon: "Shenqi_5", equipmentType: 5,
    equipmentTypeName: "Khuyên", visualId: 648, rollOptions: externalArtifactOptions },
].map(weapon => ({
  ...weapon, artifact: true, requiredLevel: 82, equipPoint: 0, durability: 195,
  initialValueSegment: 92, minimumAttributeCount: 3, maximumAttributeCount: 7,
  baseStats: { externalAttack: 799, internalAttack: 799 },
}));

export const EQUIPMENT_TEMPLATES: ReadonlyMap<number, EquipmentTemplate> = new Map([
  ...equipmentCatalog.templates.map((item): [number, EquipmentTemplate] => [item.itemId, {
    ...item, baseStats: catalogStats(item.baseStats), rollOptions: catalogStats(item.rollOptions),
  }]),
  ...highLevelCatalog.templates.map(({ artifact, trungLau, ...item }): [number, EquipmentTemplate] => [item.itemId, {
    ...item, ...(artifact && { artifact: true }), ...(trungLau && { trungLau: true }), baseStats: catalogStats(item.baseStats), rollOptions: catalogStats(item.rollOptions),
  }]),
  ...artifactWeapons.map((item): [number, EquipmentTemplate] => [item.itemId, item]),
  ...SHOP_APPEARANCE.map((item): [number, EquipmentTemplate] => [item.itemId, {
    itemId: item.itemId, name: item.name, icon: item.icon, requiredLevel: item.requiredLevel,
    equipPoint: item.equipPoint, equipmentType: item.category === "mount" ? 41 : 24,
    equipmentTypeName: item.category === "weaponSkin" ? "Huyễn Sắc Vũ Khí" : item.category === "mount" ? "Kỵ Thuật" : "Thời Trang",
    durability: item.durability ?? 0, initialValueSegment: 0, minimumAttributeCount: 7, maximumAttributeCount: 7,
    baseStats: {}, rollOptions: {}, fixedStats: item.stats, visualId: item.visualId,
  }]),
  ...Object.values(TOKEN_GRADES).map((grade): [number, EquipmentTemplate] => [grade.itemId, {
    itemId: grade.itemId, name: grade.name, icon: grade.icon, token: true, requiredLevel: TOKEN_LEVEL, equipPoint: TOKEN_SLOT,
    equipmentType: 20, equipmentTypeName: "Bang Hội Lệnh Bài", durability: 200, initialValueSegment: 0,
    minimumAttributeCount: 0, maximumAttributeCount: 0, baseStats: { accuracy: grade.accuracy }, rollOptions: {}, visualId: null,
  }]),
  ...Object.values(HIDDEN_WEAPONS).map(({ itemId, name, icon, level }): [number, EquipmentTemplate] => [itemId, {
    itemId, name, icon, hiddenWeapon: true, requiredLevel: level, equipPoint: HIDDEN_WEAPON_SLOT,
    equipmentType: 42, equipmentTypeName: "Ám Khí", durability: 200, initialValueSegment: 0,
    minimumAttributeCount: 0, maximumAttributeCount: 0, baseStats: {}, rollOptions: {}, visualId: null,
  }]),
  [TATTOO_ITEM_ID, {
    itemId: TATTOO_ITEM_ID, name: TATTOO_NAME, icon: "LongVan", tattoo: true, requiredLevel: TATTOO_LEVEL, equipPoint: TATTOO_SLOT,
    equipmentType: 43, equipmentTypeName: TATTOO_NAME, durability: 200, initialValueSegment: 0,
    minimumAttributeCount: 0, maximumAttributeCount: 0, baseStats: {}, rollOptions: {}, visualId: null,
  }],
  ...Object.values(SOULS).map(({ itemId, name, icon }): [number, EquipmentTemplate] => [itemId, {
    itemId, name, icon, soul: true, requiredLevel: SOUL_LEVEL, equipPoint: SOUL_SLOT, equipmentType: 44, equipmentTypeName: "Võ Hồn", durability: 200, initialValueSegment: 0,
    minimumAttributeCount: 0, maximumAttributeCount: 0, baseStats: {}, rollOptions: {}, visualId: null,
  }]),
]);
/** These items keep their strength in data of their own, not in stars and rolled lines. */
const growsAlone = (template: EquipmentTemplate) => !!(template.token || template.hiddenWeapon || template.tattoo || template.soul);
/** Ordinary gear: only this can be identified and engraved. */
export const isPlainGear = (template: EquipmentTemplate | undefined): template is EquipmentTemplate => !!template && !template.fixedStats && !growsAlone(template);
/** Command tokens, hidden weapons and dragon tattoos can be judged and strengthened too. Martial souls and outfits cannot. */
export const isRefinable = (template: EquipmentTemplate | undefined): template is EquipmentTemplate => !!template && !template.fixedStats && !template.soul;
const LEVEL_8X_EQUIPMENT = [...EQUIPMENT_TEMPLATES.values()].filter(template =>
  !template.fixedStats && !growsAlone(template) && template.requiredLevel >= 80 && template.requiredLevel <= 89);
/** Only bosses drop gear above 8x and Trùng Lâu. */
const BOSS_ONLY_EQUIPMENT = [...EQUIPMENT_TEMPLATES.values()].filter(template =>
  !template.fixedStats && (template.requiredLevel >= 100 || template.trungLau));
export const LEVEL_11X_EQUIPMENT = BOSS_ONLY_EQUIPMENT.filter(template => !template.artifact && !template.trungLau);
export const HIGH_ARTIFACTS = BOSS_ONLY_EQUIPMENT.filter(template => template.artifact);
export const TRUNG_LAU_EQUIPMENT = BOSS_ONLY_EQUIPMENT.filter(template => template.trungLau);
/** The stronger Chân versions. */
export const TRUE_TRUNG_LAU = new Set([10413104, 10415056, 10420089, 10423025]);
const NINE_STAR_EQUIPMENT_IDS = new Set([...LEVEL_8X_EQUIPMENT, ...highLevelCatalog.templates].map(template => template.itemId));

export function shopEquipmentStars(itemId: number): Stars | undefined {
  return NINE_STAR_EQUIPMENT_IDS.has(itemId) ? 9 : undefined;
}

export const GEM_ITEMS: ReadonlyMap<number, Gem> = new Map(
  gemCatalog.gems.map(item => [item.itemId, { ...item, stats: catalogStats(item.stats) }]),
);

const composeFees: Readonly<Partial<Record<number, number>>> = gemComposeClient.fees;
const composeRates: Readonly<Partial<Record<number, { base: number; withCharm: number }>>> = gemComposeClient.rates;

export function gemComposeRecipe(itemId: number) {
  const gem = GEM_ITEMS.get(itemId);
  if (gem === undefined || gem.level >= gemComposeClient.maxLevel) return;
  const fee = composeFees[gem.level];
  // The NPC's compose script adds 100000 to the template ID. Verify the target in GemInfo.
  const result = GEM_ITEMS.get(itemId + 100_000);
  if (fee === undefined || !result || result.level !== gem.level + 1 || result.level > gemComposeClient.maxLevel ||
      result.typeCode !== gem.typeCode || result.gemIndex !== gem.gemIndex) return;
  return { gem, result, fee };
}

export function gemComposeOdds(count: number, hasCharm: boolean) {
  const rate = composeRates[count];
  return hasCharm ? rate?.withCharm : rate?.base;
}

export function isGemComposeCharm(item: BagItem | null | undefined): item is StackItem & { kind: "loot" } {
  return item?.kind === "loot" && item.itemId === gemComposeClient.charm.itemId;
}

function plainGemComposeMessage(text: string) {
  return text.replace(/#(?:[cg][\da-f]{6}|[GHWY])/gi, "").replace(/#r/g, " ").replace(/\s+/g, " ").trim();
}
export const GEM_FAMILIES: Readonly<Record<string, { label: string; typeCodes: number[]; tooltipEquipLabels: string[] }>> =
  gemCatalog.families;
type UpgradeMaterial = { itemId: number; name: string; icon: string; description: string; price?: number; level?: number };
const UPGRADE_MATERIALS: readonly (readonly [Exclude<Material["service"], "socket" | "remove">, readonly UpgradeMaterial[]])[] = [
  ["token", Object.values(TOKEN_MATERIALS)], ["hiddenWeapon", Object.values(HIDDEN_WEAPON_MATERIALS)], ["tattoo", Object.values(TATTOO_MATERIALS)],
  ["refine", [...Object.values(REFINE_MATERIALS), ...ENHANCE_SCROLLS]],
  ["engraving", [...Object.values(ENGRAVING_MATERIALS), ...ENGRAVING_BLUEPRINTS, ...ENGRAVING_PRODUCTS, ...ADVANCE_TOOL_ITEMS, ...FEATURE_BOOKS]],
  ["soul", [...Object.values(SOUL_MATERIALS), ...Object.values(SOUL_LINES).map(({ book }) => book), ...SOUL_STONES, ...SOUL_BEADS,
    ...Object.values(PHANTOM_DUST), ...PHANTOM_SHARDS]],
];
export const MATERIAL_ITEMS: ReadonlyMap<number, Material> = new Map(
  Object.values(gemCatalog.socketMaterials).flatMap<[number, Material]>(item => {
    if (item.itemId === INSERT_CHARM) return [[item.itemId, { ...item, service: "socket", level: 0 }]];
    const level = item.itemId - FIRST_REMOVE_CHARM + 1;
    if (level < 1 || level > 9) return [];
    return [[item.itemId, { ...item, service: "remove", level }]];
  }).concat(UPGRADE_MATERIALS.flatMap(([service, items]) => items.map((item): [number, Material] => [item.itemId, { ...item, service, level: item.level ?? 0 }]))),
);
/** What the shop asks for upgrade materials. The best ones have no price: only bosses and events give them. */
const UPGRADE_MATERIAL_PRICES: ReadonlyMap<number, number | undefined> = new Map(UPGRADE_MATERIALS.flatMap(([, items]) =>
  items.map((item): [number, number | undefined] => [item.itemId, item.price])));
export const STAT_LABELS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(equipmentCatalog.attributeDefinitions).map(([key, value]) => [key, value.label])),
  iceResistanceReduction: "Giảm kháng băng",
  fireResistanceReduction: "Giảm kháng hỏa",
  mysticResistanceReduction: "Giảm kháng huyền",
  poisonResistanceReduction: "Giảm kháng độc",
  iceResistanceFloor: "Giảm kháng âm băng",
  fireResistanceFloor: "Giảm kháng âm hỏa",
  mysticResistanceFloor: "Giảm kháng âm huyền",
  poisonResistanceFloor: "Giảm kháng âm độc",
  maxHpPercent: "Giới hạn huyết",
  externalAttackPercent: "Ngoại công",
  internalAttackPercent: "Nội công",
  pierceDamage: "Xuyên Thích",
  pierceDefense: "Kháng Xuyên Thích",
};
// The gem tooltips allow every family on a token, as on a dragon tattoo (point 18). The table itself has no row for it.
const ALLOWED_GEM_TYPES: Readonly<Record<number, number[]>> = { ...gemCatalog.uiGemTypesByEquipPoint, [TOKEN_SLOT]: gemCatalog.uiGemTypesByEquipPoint[18],
  [SOUL_SLOT]: gemCatalog.uiGemTypesByEquipPoint[18] };
const GEM_PRICES = [0, 20, 70, 200, 440, 900, 1800, 3600, 7200, 14400];
const REMOVE_PRICES = [0, 4, 8, 16, 24, 40, 80, 150, 300, 600];
const SHOP_GEM_LEVEL = 6;

function gemPrice(gem: Gem) {
  const price = GEM_PRICES[gem.level] + (GEM_PRICES[gem.secondaryLevel ?? 0] ?? 0);
  return gem.family === "destiny" && gem.stats.maxHp !== undefined ? Math.ceil(price * 110 / 100) : price;
}

export const SHOP_OFFERS: readonly ShopOffer[] = [
  { id: "knb-" + HOA_DANG_PROTECTION, itemId: HOA_DANG_PROTECTION, kind: "loot", level: 1,
    ...HOA_DANG_ITEMS[HOA_DANG_PROTECTION], price: HOA_DANG_PROTECTION_PRICE },
  ...Array.from(EQUIPMENT_TEMPLATES.values())
    .filter(item => !item.fixedStats && !growsAlone(item) && (item.equipPoint !== 0 || item.artifact) && !BOSS_ONLY_EQUIPMENT.includes(item))
    .map(item => ({
      id: "knb-" + item.itemId, itemId: item.itemId, name: item.name, icon: item.icon,
      price: 350, kind: "equipment" as const, level: item.requiredLevel,
    })),
  ...(Object.entries(HIDDEN_WEAPON_PRICES) as unknown as [HiddenWeaponGrade, number][]).map(([grade, price]): ShopOffer => {
    const { itemId, name, icon, level } = HIDDEN_WEAPONS[grade];
    return { id: "knb-" + itemId, itemId, name, icon, price, kind: "equipment", category: "hiddenWeapon", level };
  }),
  { id: "knb-" + TATTOO_ITEM_ID, itemId: TATTOO_ITEM_ID, name: TATTOO_NAME, icon: "LongVan", price: TATTOO_KNB, kind: "equipment", category: "tattoo", level: TATTOO_LEVEL },
  ...Object.values(SOULS).map(({ itemId, name, icon }): ShopOffer => ({ id: "knb-" + itemId, itemId, name, icon, price: SOUL_KNB, kind: "equipment", category: "soul", level: SOUL_LEVEL })),
  ...SHOP_APPEARANCE.map(item => ({
    id: "knb-" + item.itemId, itemId: item.itemId, name: item.name, icon: item.icon,
    kind: "equipment" as const, category: item.category, price: item.price, level: item.requiredLevel,
  })),
  ...Array.from(GEM_ITEMS.values())
    .filter(gem => gem.catalogVariant === "standard" && gem.level === SHOP_GEM_LEVEL &&
      (gem.secondaryLevel ?? SHOP_GEM_LEVEL) === SHOP_GEM_LEVEL)
    .map(gem => ({
      id: "knb-" + gem.itemId, itemId: gem.itemId, name: gem.name, icon: gem.icon,
      price: gemPrice(gem), kind: "gem" as const, level: gem.level,
    })),
  ...Array.from(MATERIAL_ITEMS.values()).filter(({ itemId }) => !UPGRADE_MATERIAL_PRICES.has(itemId) || UPGRADE_MATERIAL_PRICES.get(itemId) !== undefined).map(material => ({
    id: "knb-" + material.itemId, itemId: material.itemId, name: material.name, icon: material.icon,
    price: UPGRADE_MATERIAL_PRICES.get(material.itemId) ?? (material.service === "socket" ? 16 : REMOVE_PRICES[material.level]),
    kind: "material" as const, level: material.level, ...(material.service !== "socket" && material.service !== "remove" && { category: material.service }),
  })),
  ...PROVISIONS.flatMap(({ id, name, icon, knb }): ShopOffer[] => knb === undefined ? [] : [{ id: "knb-" + id, itemId: id, name, icon, price: knb, kind: "medicine", category: "provision", level: PROVISION_LEVEL }]),
  ...Array.from(RECOVERY_ITEMS.values(), item => ({
    id: "knb-" + item.id, itemId: item.id, name: item.name, icon: item.icon,
    price: item.price, kind: "recovery" as const, level: item.level,
  })),
  ...Array.from(PET_SHOP_ITEMS.values()).flatMap((item): ShopOffer[] => item.price === undefined ? [] : [{
    id: "knb-" + item.itemId, itemId: item.itemId, name: item.name, icon: item.kind,
    price: item.price, kind: "loot", level: item.level,
    category: item.kind === "egg" ? "petEgg" : item.kind === "skill" ? "petSkill" :
      item.kind === "reset" ? "petChest" : undefined,
  }]),
];

const offersById = new Map(SHOP_OFFERS.map(offer => [offer.id, offer]));
const valueSegments: ReadonlyMap<number, Stats> = new Map([
  ...[...equipmentCatalog.valueSegments, ...highLevelCatalog.valueSegments].map((segment): [number, Stats] => [segment.segmentId, catalogStats(segment.values)]),
  [92, { externalAttack: 1021, internalAttack: 1021, accuracy: 1134, criticalAttack: 9, strength: 107,
    spirit: 107, vitality: 106, willpower: 106, agility: 58, allPrimaryAttributes: 20 }],
]);

const BASE_STATS: Stats = {
  maxHp: 21500, maxMp: 9800, strength: 160, spirit: 316, vitality: 370, willpower: 242, agility: 174,
  externalAttack: 1680, internalAttack: 2710, externalDefense: 1480, internalDefense: 1450,
  accuracy: 1890, evasion: 905, criticalAttack: 12, criticalDefense: 11,
};

const BASE_CHARACTER: EquipmentState["character"] = {
  name: "ThiênNhật",
  school: "Tinh Túc",
  level: CHARACTER_LEVEL,
  hp: BASE_STATS.maxHp,
  mp: BASE_STATS.maxMp,
  rage: 1000,
  maxRage: 1000,
  unspentPoints: potentialAtLevel(CHARACTER_LEVEL),
  allocatedPoints: {},
};

export function initialEquipmentState(profile?: { name: string }): EquipmentState {
  const state: EquipmentState = {
    version: 1,
    revision: 0,
    nextId: 1,
    character: { ...BASE_CHARACTER, name: profile?.name ?? BASE_CHARACTER.name,
      school: profile ? "Vô môn phái" : BASE_CHARACTER.school, allocatedPoints: {} },
    // The wallet stores Vàng in Đồng, with 10,000 Đồng per Vàng.
    wallet: profile ? { knb: 1_000_000, gold: 2_000 * 10_000 } : { knb: 25_000, gold: 2_500_000 },
    bag: { items: Array(BAG_SIZES.items).fill(null), materials: Array(BAG_SIZES.materials).fill(null),
      quest: Array(BAG_SIZES.quest).fill(null) },
    equipped: {},
  };

  for (const [itemId, quantity] of [[50313004, 2], [50302004, 2], [50303001, 2]]) {
    addStack(state, "gem", itemId, quantity, false);
  }
  addStack(state, "material", INSERT_CHARM, 8, false);
  addStack(state, "material", FIRST_REMOVE_CHARM + 2, 4, false);
  return state;
}

export function getBagItemName(item: BagItem) {
  if (item.kind === "voucher") return AUTO_RONG_VIET_VOUCHER_NAME;
  if (item.kind === "loot") return getLootItemName(item.itemId, item.denomination);
  if (item.kind === "medicine") return npcMedicine(item.itemId)?.name ?? "Dược phẩm";
  if (item.kind === "recovery") return RECOVERY_ITEMS.get(item.itemId)?.name ?? "Dược phẩm";
  const catalog = item.kind === "equipment" ? EQUIPMENT_TEMPLATES : item.kind === "gem" ? GEM_ITEMS : MATERIAL_ITEMS;
  return catalog.get(item.itemId)?.name ?? "Vật phẩm";
}

export function getRecoveryItem(state: EquipmentState, templateId: number): RecoveryItem | undefined {
  return state.bag.items.find((item): item is RecoveryItem =>
    item?.kind === "recovery" && item.itemId === templateId && !item.locked);
}

export function equipmentSlotIds(equipPoint: number): number[] {
  if (equipPoint === 6 || equipPoint === 11) return [6, 11];
  if (equipPoint === 12 || equipPoint === 13) return [12, 13];
  return [equipPoint];
}

export function canEquipGem(templateEquipPoint: number, gemItemId: number): boolean {
  const gem = GEM_ITEMS.get(gemItemId);
  if (!gem) return false;
  const base = GEM_ITEMS.get(gem.sameEffectStandardItemId ?? gemItemId);
  return !!base && (ALLOWED_GEM_TYPES[templateEquipPoint]?.includes(base.typeCode) ?? false);
}

export function getSocketFee(gemLevel: number, occupied: number): number {
  return (4000 + 1000 * gemLevel) * (occupied + 1);
}

export function equipmentStatValue(value: number, stars: Stars | undefined): number {
  return stars === 10 ? Math.round(value * 143 / 100) : value;
}

function collectStats(totals: Stats, entry: Stats) {
  for (const [stat, value] of Object.entries(entry)) {
    if (stat === "allPrimaryAttributes") {
      for (const primary of PRIMARY_STATS) totals[primary] = (totals[primary] ?? 0) + value;
    } else {
      totals[stat] = (totals[stat] ?? 0) + value;
    }
  }
}

const EXTERNAL_MASTERY = [125, 0] as const;
const INTERNAL_MASTERY = [0, 125] as const;
const BALANCED_MASTERY = [105, 105] as const;

// Rank 16 SkillData c25/c27 and c29/c31, checked against ArmorMastery_T and WeaponMastery_T.
// The client shows the weapon rates in its tooltips. The numeric weapon rates come from the server snapshot.
const SCHOOL_MASTERY: readonly (readonly [rates: readonly [number, number], weaponTypes: readonly number[]])[] = [
  [EXTERNAL_MASTERY, [0, 1]], // Thiếu Lâm
  [EXTERNAL_MASTERY, [0, 1]], // Minh Giáo
  [EXTERNAL_MASTERY, [0, 1]], // Cái Bang
  [INTERNAL_MASTERY, [2, 3]], // Võ Đang
  [INTERNAL_MASTERY, [2, 3]], // Nga My
  [INTERNAL_MASTERY, [2, 3]], // Tinh Túc
  [BALANCED_MASTERY, [4, 5]], // Thiên Long
  [EXTERNAL_MASTERY, [4, 5]], // Thiên Sơn
  [INTERNAL_MASTERY, [4, 5]], // Tiêu Dao
];

const ARMOR_MASTERY_SLOTS = new Set([1, 3, 4, 5, 12, 13, 14, 16]);

function addMastery(stats: Stats, stat: string, percent: number) {
  const value = stats[stat];
  if (value && percent) stats[stat] += Math.round(value * percent / 100);
}

/** The base values that strengthening and aptitude work on, before they do. */
export function gearBase(item: EquipmentItem): Stats {
  if (item.hiddenWeapon) return hiddenWeaponBase(item.hiddenWeapon.level);
  if (item.tattoo) return tattooBase(item.tattoo.level);
  return Object.fromEntries(Object.entries(EQUIPMENT_TEMPLATES.get(item.itemId)?.baseStats ?? {}).map(([stat, value]) => [stat, equipmentStatValue(value, item.stars)]));
}
export const gearRefined = (item: EquipmentItem): Stats => {
  const { equipPoint } = EQUIPMENT_TEMPLATES.get(item.itemId)!;
  return Object.fromEntries(Object.entries(gearBase(item)).map(([stat, value]) => [stat, refinedBase(value, stat, equipPoint, item.enhance, item.aptitude)]));
};

/** What the features on worn engravings do together, by feature id. */
export const wornFeatures = (state: Pick<EquipmentState, "equipped" | "engravingFeatures">) =>
  activeFeatures(Object.values(state.equipped).map(item => item?.engraving), state.engravingFeatures);

/** Phantoms work only through a worn martial soul that has life and is composed far enough. */
export function activePhantoms({ character, equipped, phantoms }: Pick<EquipmentState, "character" | "equipped" | "phantoms">) {
  const soul = equipped[SOUL_SLOT]?.soul;
  return character.level >= PHANTOM_LEVEL && soul && soul.life > 0 && soul.compose >= PHANTOM_COMPOSE ? phantoms : undefined;
}

export function getCharacterStats(state: EquipmentState, schoolId?: number | null): Stats {
  const totals = Object.fromEntries(Object.keys(STAT_LABELS).map(stat => [stat, 0]));
  Object.assign(totals, BASE_STATS);
  const primaryBonuses: Stats = { ...state.character.allocatedPoints };
  collectStats(totals, primaryBonuses);
  const mastery = schoolId == null ? undefined : SCHOOL_MASTERY[schoolId];
  const soul = state.equipped[SOUL_SLOT]?.soul;

  for (const [slot, equipment] of Object.entries(state.equipped)) {
    if (!equipment) continue;
    const template = EQUIPMENT_TEMPLATES.get(equipment.itemId);
    const itemStats: Stats = template ? gearRefined(equipment) : {};
    if (soul && template) {
      if (ARMOR_MASTERY_SLOTS.has(Number(slot))) for (const stat of ["externalDefense", "internalDefense"]) addMastery(itemStats, stat, soulPassivePercent(soul, "armor"));
      else if (slot === "0") for (const stat of ["externalAttack", "internalAttack"]) addMastery(itemStats, stat, soulPassivePercent(soul, { weaponType: template.equipmentType % 30 }));
    }
    for (const { stat, value } of equipment.affixes) {
      collectStats(itemStats, { [stat]: equipmentStatValue(value, equipment.stars) });
    }
    for (const gemId of equipment.sockets) {
      const gem = gemId === null ? undefined : GEM_ITEMS.get(gemId);
      if (gem) collectStats(itemStats, gem.stats);
    }
    if (mastery && template) {
      const [[external, internal], weaponTypes] = mastery;
      if (ARMOR_MASTERY_SLOTS.has(Number(slot))) {
        addMastery(itemStats, "externalDefense", external);
        addMastery(itemStats, "internalDefense", internal);
      } else if (slot === "0" && weaponTypes.includes(template.equipmentType % 30)) {
        addMastery(itemStats, "externalAttack", external);
        addMastery(itemStats, "internalAttack", internal);
      }
    }
    const grown = equipment.token ? tokenStats(equipment.token) : equipment.hiddenWeapon ? hiddenWeaponStats(equipment.hiddenWeapon)
      : equipment.tattoo ? tattooStats(equipment.tattoo) : equipment.soul ? soulStats(equipment.itemId, equipment.soul) : equipment.engraving && engravingStats(equipment.engraving);
    if (grown) {
      // What a hidden weapon or a tattoo has as its base is already in, strengthened.
      const rest = equipment.hiddenWeapon || equipment.tattoo ? { ...grown } : grown;
      if (rest !== grown) for (const [stat, value] of Object.entries(gearBase(equipment))) rest[stat] -= value;
      collectStats(itemStats, rest);
      collectStats(primaryBonuses, rest);
    }
    collectStats(totals, itemStats);
    collectStats(totals, enhancePierce(Number(slot), equipment.enhance));
    totals.maxHpPercent += EQUIPMENT_EFFECTS[equipment.itemId]?.maxHpPercent ?? 0;
    if (template?.fixedStats) collectStats(primaryBonuses, itemStats);
  }

  for (const { slots, tiers, pierced } of ENHANCE_SETS) {
    const tier = tiers[enhanceSetTier(slots, state.equipped) - 1];
    if (!tier) continue;
    collectStats(totals, tier.stats);
    totals[pierced] += Math.floor(totals[pierced] * (tier.pierce ?? 0) / 100);
  }

  const phantoms = activePhantoms(state);
  if (phantoms) collectStats(totals, phantomStats(phantoms));

  const [hp, mp, external, internal, externalDefense, internalDefense, accuracy, evasion, critical, criticalDefense] =
    schoolAttributeRates[schoolId ?? -1] ?? [5500, 2900, 507, 507, 507, 507, 750, 250, 5, 5];
  const { strength = 0, spirit = 0, vitality = 0, willpower = 0, agility = 0 } = primaryBonuses;
  collectStats(totals, {
    maxHp: Math.round(vitality * hp / 100), maxMp: Math.round(willpower * mp / 100),
    externalAttack: Math.round(strength * external / 100), internalAttack: Math.round(spirit * internal / 100),
    externalDefense: Math.round(vitality * externalDefense / 100),
    internalDefense: Math.round(willpower * internalDefense / 100),
    accuracy: Math.round(agility * accuracy / 100), evasion: Math.round(agility * evasion / 100),
    criticalAttack: Math.round(agility * critical / 100), criticalDefense: Math.round(agility * criticalDefense / 100),
  });

  totals.maxHp += Math.round(totals.maxHp * totals.maxHpPercent / 100);
  totals.externalAttack += Math.round(totals.externalAttack * totals.externalAttackPercent / 100);
  totals.internalAttack += Math.round(totals.internalAttack * totals.internalAttackPercent / 100);

  const features = wornFeatures(state);
  for (const [feature, side] of [[4, "external"], [5, "internal"]] as const) {
    const moved = Math.ceil(totals[`${side}Defense`] * (features[feature] ?? 0) / 100);
    totals[`${side}Defense`] -= moved;
    totals[`${side}Attack`] += moved;
  }

  totals.combatPower = Math.round(
    (totals.maxHp + totals.maxMp) / 20 + totals.externalAttack + totals.internalAttack +
    totals.externalDefense + totals.internalDefense + totals.accuracy + totals.evasion +
    (totals.criticalAttack + totals.criticalDefense) * 30 +
    (totals.iceAttack + totals.fireAttack + totals.mysticAttack + totals.poisonAttack) * 6 +
    (totals.iceResistance + totals.fireResistance + totals.mysticResistance + totals.poisonResistance) * 4 +
    (totals.iceResistanceReduction + totals.fireResistanceReduction +
      totals.mysticResistanceReduction + totals.poisonResistanceReduction +
      totals.iceResistanceFloor + totals.fireResistanceFloor + totals.mysticResistanceFloor + totals.poisonResistanceFloor) * 4 +
    totals.pierceDamage * 6 + totals.pierceDefense * 4 +
    PRIMARY_STATS.reduce((sum, stat) => sum + totals[stat], 0) * 5,
  );
  return totals;
}

function randomInt(min: number, max: number, random: () => number) {
  return min + Math.floor(random() * (max - min + 1));
}

function attributeLimits(template: EquipmentTemplate, stat: string, stars: Stars) {
  const base = valueSegments.get(template.initialValueSegment)![stat];
  const critical = stat === "criticalAttack" || stat === "criticalDefense";
  const attackDefense = /(?:Attack|Defense|Resistance)$/.test(stat);
  const rates = critical ? [43, 58, 78, 97, 116] : attackDefense ? [72, 98, 131, 170, 220] : [36, 49, 65, 82, 105];
  let lower = 0;
  let upper = 0;
  for (let index = 0; index <= stars - 6; index += 1) {
    const scaled = base * rates[index] / 100;
    lower = Math.max(upper + 1, Math.round(scaled * 0.98));
    upper = Math.max(lower, Math.round(scaled * 1.02));
  }
  return [lower, upper] as const;
}

function attributeCountLimits(template: EquipmentTemplate, stars: Stars): [number, number] {
  if (template.trungLau) return [template.maximumAttributeCount, template.maximumAttributeCount];
  if (stars >= 9) {
    const available = Object.values(template.rollOptions).filter(weight => weight > 0).length;
    const count = Math.min(template.maximumAttributeCount, stars === 10 ? available - 1 : available);
    return [count, count];
  }
  if (template.minimumAttributeCount === 5) return [stars - 1, stars - 1];
  if (stars === 8) return [7, 7];
  return stars === 7 ? [5, 6] : [3, 4];
}

function rollAffixes(template: EquipmentTemplate, stars: Stars, random: () => number): EquipmentItem["affixes"] {
  const [min, max] = attributeCountLimits(template, stars);
  const count = randomInt(min, max, random);
  const pool = Object.entries(template.rollOptions).filter(([, weight]) => weight > 0);
  let remainingWeight = pool.reduce((total, [, weight]) => total + weight, 0);
  const affixes: EquipmentItem["affixes"] = [];

  for (let index = 0; index < count; index += 1) {
    let pick = random() * remainingWeight;
    const picked = pool.findIndex(([, weight]) => (pick -= weight) < 0);
    const [[stat, weight]] = pool.splice(picked, 1);
    const [lower, upper] = attributeLimits(template, stat, stars);
    remainingWeight -= weight;
    affixes.push({ stat, value: randomInt(lower, upper, random) });
  }
  return affixes;
}

function rollEquipment(template: EquipmentTemplate, state: EquipmentState, random: () => number): EquipmentItem {
  if (template.fixedStats) return {
    kind: "equipment", id: issueId(state), itemId: template.itemId, bound: true, locked: false, stars: 9,
    affixes: Object.entries(template.fixedStats).map(([stat, value]) => ({ stat, value })),
    sockets: [],
  };
  const grade = hiddenWeaponGrade(template.itemId);
  if (grade) return hiddenWeaponItem(template.itemId, newHiddenWeapon(grade, random), issueId(state));
  if (template.tattoo) return { ...growingItem(template.itemId, issueId(state)), tattoo: newTattoo(random) };
  if (template.soul) return { ...growingItem(template.itemId, issueId(state)), soul: newSoul() };
  let stars = shopEquipmentStars(template.itemId);
  if (stars === undefined) {
    const chance = random();
    stars = chance < 0.75 ? 6 : chance < 0.95 ? 7 : 8;
  }
  return {
    kind: "equipment", id: issueId(state), itemId: template.itemId, bound: false, locked: false,
    stars, affixes: rollAffixes(template, stars, random), sockets: [null, null, null, null],
  };
}

const growingItem = (itemId: number, id: string): EquipmentItem => ({ kind: "equipment", id, itemId, bound: false, locked: false, stars: 9,
  affixes: [], sockets: [null, null, null, null] });
const hiddenWeaponItem = (itemId: number, weapon: HiddenWeaponData, id: string): EquipmentItem =>
  ({ ...growingItem(itemId, id), hiddenWeapon: structuredClone(weapon) });

const gemsAtLevel = (level: 8 | 9) => [...GEM_ITEMS.values()].filter(gem =>
  gem.catalogVariant === "standard" && gem.level === level && (gem.secondaryLevel ?? level) === level);
const HIGH_LEVEL_GEMS = { 8: gemsAtLevel(8), 9: gemsAtLevel(9) };

/** Chances, in percent, that the player who holds the claim on a boss also gets an 11x item, a level 102 artifact, a Trùng Lâu treasure or a Kim Sí Linh Vũ. */
export const BOSS_11X_DROP_PERCENT = 10;
export const BOSS_ARTIFACT_DROP_PERCENT = 3;
export const BOSS_TRUNG_LAU_DROP_PERCENT = 1;
export const BOSS_KIM_SI_DROP_PERCENT = 3;

export function rollKimSiLoot(random: () => number): HiddenWeaponDrop {
  return { itemId: HIDDEN_WEAPONS[4].itemId, quantity: 1, hiddenWeapon: newHiddenWeapon(4, random) };
}

/** Upgrade materials the shop does not sell. The sizes and the odds are ours. */
const BEST_PROVISIONS = PROVISIONS.filter(({ knb }) => knb === undefined).map(({ id, food }) => ({ itemId: id, food }));
export const UPGRADE_BUNDLES = [
  [TATTOO_MATERIALS.brush3, 20], [TATTOO_MATERIALS.brush4, 10], [TATTOO_MATERIALS.life, 40], [TATTOO_MATERIALS.pierce, 40], [TATTOO_MATERIALS.attack, 40],
  [TATTOO_MATERIALS.fineGrowth, 10], [HIDDEN_WEAPON_MATERIALS.fineQuality, 3], [HIDDEN_WEAPON_MATERIALS.combo, 3],
  [HIDDEN_WEAPON_MATERIALS.poison, 10], [HIDDEN_WEAPON_MATERIALS.star, 20], [TOKEN_MATERIALS.star, 20],
  [REFINE_MATERIALS.essence, 100], [REFINE_MATERIALS.essence, 100], [REFINE_MATERIALS.essence, 100],
  [REFINE_MATERIALS.supreme, 50], [REFINE_MATERIALS.supreme, 50], [REFINE_MATERIALS.supreme, 50], ...ENHANCE_SCROLLS.map(scroll => [scroll, 1] as const),
  [ENGRAVING_MATERIALS.spiritSilk, 500], [ENGRAVING_MATERIALS.spiritSilk, 500], [ENGRAVING_MATERIALS.featurePaint, 60],
  ...ADVANCE_TOOL_ITEMS.map(tool => [tool, 1] as const), ...FEATURE_BOOKS.map(book => [book, 10] as const),
  [SOUL_MATERIALS.fineArrow, 20], [SOUL_MATERIALS.fineGrowth, 20], [SOUL_BEADS[3], 2], [SOUL_BEADS[4], 1],
  [PHANTOM_DUST.sand, 100], [PHANTOM_DUST.stone, 100], ...PHANTOM_SHARDS.map(shard => [shard, 200] as const),
  ...SOUL_STONES.filter(({ level }) => level >= 7).map(stone => [stone, 1] as const),
  ...BEST_PROVISIONS.map(item => [item, item.food ? 5 : 10] as const),
] as const;
/** Bundles of one group are together as likely as one of the first eleven kinds. */
const BUNDLE_GROUPS: readonly (readonly (typeof UPGRADE_BUNDLES[number])[])[] = (() => {
  const single = new Set<number>([...ADVANCE_TOOL_ITEMS, ...FEATURE_BOOKS, ...SOUL_STONES, ...PHANTOM_SHARDS, ...ENHANCE_SCROLLS, ...BEST_PROVISIONS].map(({ itemId }) => itemId));
  const of = (items: readonly { itemId: number }[]) => UPGRADE_BUNDLES.filter(([bundle]) => items.some(({ itemId }) => itemId === bundle.itemId));
  return [...UPGRADE_BUNDLES.filter(([bundle]) => !single.has(bundle.itemId)).map(bundle => [bundle]), of(ADVANCE_TOOL_ITEMS), of(ADVANCE_TOOL_ITEMS), of(FEATURE_BOOKS), of(FEATURE_BOOKS),
    of(SOUL_STONES), of(SOUL_STONES), of(PHANTOM_SHARDS), of(PHANTOM_SHARDS), of(PHANTOM_SHARDS), of(BEST_PROVISIONS), of(BEST_PROVISIONS), of(ENHANCE_SCROLLS)];
})();
export function rollUpgradeLoot(random: () => number): Extract<SongshanLootItem, { kind: "material" | "medicine" }> {
  const group = BUNDLE_GROUPS[randomInt(0, BUNDLE_GROUPS.length - 1, random)];
  const [{ itemId }, quantity] = group[group.length === 1 ? 0 : randomInt(0, group.length - 1, random)];
  return { kind: npcMedicine(itemId) ? "medicine" : "material", itemId, quantity };
}
/** Bundles the player who holds the claim on a boss always gets. */
export const BOSS_UPGRADE_BUNDLES = 3;

export function rollTenStarLoot(random: () => number, pool = LEVEL_8X_EQUIPMENT): BossEquipmentDrop {
  const template = pool[randomInt(0, pool.length - 1, random)];
  return { itemId: template.itemId, quantity: 1, affixes: rollAffixes(template, 10, random) };
}

export function rollHighLevelGemLoot(level: 8 | 9, random: () => number): Extract<SongshanLootItem, { kind: "gem" }> {
  const gems = HIGH_LEVEL_GEMS[level];
  const gem = gems[randomInt(0, gems.length - 1, random)];
  return { kind: "gem", itemId: gem.itemId, quantity: 1 };
}

export function rollBachLamHyLoot(random: () => number, { owner, damageShare }: { owner: boolean; damageShare: number }): readonly SongshanLootItem[] {
  const items: SongshanLootItem[] = [];
  const roll = (base: number, cap: number) => random() < Math.min(cap, base + damageShare);
  if (owner || roll(0.20, 0.70)) items.push({ itemId: SONGSHAN_CHARM, quantity: 1 });
  if (owner || roll(0.30, 0.70)) items.push({ itemId: SONGSHAN_KNB, quantity: 1, knbValue: 10_000 });
  if (owner || roll(0.05, 0.30)) items.push(rollTenStarLoot(random));
  if (owner ? random() < 0.20 : roll(0.05, 0.30)) items.push(rollHighLevelGemLoot(owner ? 9 : 8, random));
  // On top of the 8x item, and always about a fifth as likely or less.
  const chance = owner ? BOSS_11X_DROP_PERCENT / 100 : Math.min(0.06, 0.01 + damageShare / 5);
  if (random() < chance) items.push(rollTenStarLoot(random, LEVEL_11X_EQUIPMENT));
  if (random() < chance * BOSS_ARTIFACT_DROP_PERCENT / BOSS_11X_DROP_PERCENT) items.push(rollTenStarLoot(random, HIGH_ARTIFACTS));
  if (random() < chance * BOSS_TRUNG_LAU_DROP_PERCENT / BOSS_11X_DROP_PERCENT) {
    const best = random() < 0.2;
    items.push(rollTenStarLoot(random, TRUNG_LAU_EQUIPMENT.filter(({ itemId }) => TRUE_TRUNG_LAU.has(itemId) === best)));
  }
  if (random() < chance * BOSS_KIM_SI_DROP_PERCENT / BOSS_11X_DROP_PERCENT) items.push(rollKimSiLoot(random));
  for (let left = owner ? BOSS_UPGRADE_BUNDLES : roll(0.2, 0.7) ? 1 : 0; left > 0; left--) items.push(rollUpgradeLoot(random));
  return items;
}

export function bossEquipmentItem(item: BossEquipmentDrop, id: string): EquipmentItem {
  return { kind: "equipment", id, itemId: item.itemId, bound: false, locked: false, stars: 10, unidentified: true,
    affixes: item.affixes.map(affix => ({ ...affix })), sockets: [null, null, null, null] };
}

export function describeLootDrop(item: HoaDangDrop, id: string) {
  const { itemId } = item;
  const denomination = "goldValue" in item ? item.goldValue : "knbValue" in item ? item.knbValue : undefined;
  const equipment = "affixes" in item ? bossEquipmentItem(item, id) : "hiddenWeapon" in item ? hiddenWeaponItem(itemId, item.hiddenWeapon, id) : undefined;
  const kind: BagItem["kind"] = equipment ? "equipment" : "kind" in item ? item.kind : "voucherSerial" in item ? "voucher" : "loot";
  const name = equipment ? getBagItemName(equipment) + (equipment.hiddenWeapon ? "" : " (10 sao)") : kind === "material" ? MATERIAL_ITEMS.get(itemId)?.name ?? "Nguyên liệu" : kind === "medicine" ? npcMedicine(itemId)?.name ?? "Dược phẩm" : kind === "gem" ? GEM_ITEMS.get(itemId)?.name ?? "Bảo thạch"
    : kind === "voucher" ? AUTO_RONG_VIET_VOUCHER_NAME : getLootItemName(itemId, denomination);
  return { denomination, equipment, kind, name };
}

function issueId(state: EquipmentState) {
  return "item-" + state.nextId++;
}

function itemBagTab(kind: BagItem["kind"], itemId: number): "items" | "materials" {
  if (kind === "equipment" || kind === "recovery" || kind === "medicine" || kind === "voucher" ||
    (kind === "loot" && (itemId === SONGSHAN_CHARM || itemId === SONGSHAN_GOLD || itemId === SONGSHAN_KNB ||
      isHoaDangItem(itemId) || PET_SHOP_ITEMS.has(itemId)))) return "items";
  return "materials";
}

function insufficientBagSpace(tab: "items" | "materials") {
  return tab === "items" ? "Ngăn Đạo cụ không đủ chỗ." : "Ngăn Nguyên liệu không đủ chỗ.";
}

function moveSavedLoot(bag: EquipmentState["bag"]) {
  for (const [index, item] of bag.materials.entries()) {
    if (item?.kind !== "loot" || itemBagTab(item.kind, item.itemId) !== "items") continue;
    const slot = bag.items.indexOf(null);
    if (slot === -1) break;
    bag.items[slot] = item;
    bag.materials[index] = null;
  }
}

function addStack(state: EquipmentState, kind: StackItem["kind"], itemId: number, amount: number, bound: boolean,
  denomination?: number) {
  const slots = state.bag[itemBagTab(kind, itemId)];
  const limit = stackLimit(kind, itemId);
  for (const item of slots) {
    if (!item || item.kind !== kind || item.itemId !== itemId || item.locked || item.bound !== bound ||
      item.denomination !== denomination) continue;
    const add = Math.min(amount, limit - item.quantity);
    item.quantity += add;
    amount -= add;
    if (!amount) return true;
  }

  while (amount > 0) {
    const index = slots.indexOf(null);
    if (index === -1) return false;
    const quantity = Math.min(amount, limit);
    slots[index] = { kind, id: issueId(state), itemId, quantity, bound, locked: false,
      ...(itemId === PET_FOOD.itemId && { remaining: PET_FOOD.charges }),
      ...(denomination !== undefined && { denomination }) };
    amount -= quantity;
  }
  return true;
}

function stackLimit(kind: StackItem["kind"], itemId: number) {
  if (kind === "material" && UPGRADE_MATERIAL_PRICES.has(itemId)) return TOKEN_MATERIAL_STACK;
  const petItem = kind === "loot" ? PET_SHOP_ITEMS.get(itemId) : undefined;
  if (petItem) return petItem.kind === "reset" ? petItem.maxStack : 1;
  return kind === "medicine" ? npcMedicine(itemId)?.maxStack ?? STACK_LIMIT : STACK_LIMIT;
}

export function npcShopSellPrice(item: BagItem) {
  if (item.locked || item.kind === "voucher" || item.itemId === AUTO_RONG_VIET_VOUCHER_ID) return 0;
  return npcResalePrice(item.itemId) * (item.kind === "equipment" ? 1 : item.quantity);
}

function findBagItem(state: EquipmentState, id: string) {
  for (const tab of BAG_TABS) {
    const slots = state.bag[tab];
    const index = slots.findIndex(item => item?.id === id);
    if (index !== -1) return { item: slots[index]!, slots, index, tab };
  }
}

function getMaterial(state: EquipmentState, id: string | undefined, service: Material["service"], level: number) {
  const item = id ? findBagItem(state, id)?.item : state.bag.materials
    .filter((stack): stack is StackItem => stack?.kind === "material" && !stack.locked)
    .filter(stack => MATERIAL_ITEMS.get(stack.itemId)?.service === service && MATERIAL_ITEMS.get(stack.itemId)!.level >= level)
    .sort((first, second) => first.itemId - second.itemId)[0];

  if (item?.kind !== "material" || item.locked) return;
  const material = MATERIAL_ITEMS.get(item.itemId);
  if (material?.service === service && material.level >= level) return item;
}

function consumeStack(state: EquipmentState, item: StackItem, quantity = 1) {
  item.quantity -= quantity;
  if (item.quantity === 0) {
    const found = findBagItem(state, item.id)!;
    found.slots[found.index] = null;
  }
}

/** Equipment that is worn or in the bag, and open for changes. */
function findOwnEquipment(state: EquipmentState, id: string) {
  const item = Object.values(state.equipped).find(worn => worn?.id === id) ?? findBagItem(state, id)?.item;
  if (item?.kind === "equipment" && !item.locked) return item;
}

function findToken(state: EquipmentState, id: string) {
  const item = findOwnEquipment(state, id);
  if (!item?.token) return;
  return { item, token: item.token, grade: tokenGrade(item.itemId)! };
}

function ownedWith<K extends "token" | "hiddenWeapon" | "tattoo" | "soul">({ bag, equipped }: EquipmentState, key: K) {
  return [...Object.values(equipped), ...bag.items].filter((item): item is EquipmentItem & Required<Pick<EquipmentItem, K>> =>
    item?.kind === "equipment" && !!item[key]);
}
export const ownedTokens = (state: EquipmentState) => ownedWith(state, "token");
export const ownedHiddenWeapons = (state: EquipmentState) => ownedWith(state, "hiddenWeapon");
export const ownedTattoos = (state: EquipmentState) => ownedWith(state, "tattoo");

export const ownedSouls = (state: EquipmentState) => ownedWith(state, "soul");
/** Ordinary gear that is worn or in the bag. */
export const ownedGear = ({ bag, equipped }: EquipmentState) => [...Object.values(equipped), ...bag.items].filter((item): item is EquipmentItem =>
  item?.kind === "equipment" && isPlainGear(EQUIPMENT_TEMPLATES.get(item.itemId)));
/** Ordinary gear first, then what grows on its own. */
export const refinableGear = (state: EquipmentState) => [...ownedGear(state), ...[...Object.values(state.equipped), ...state.bag.items].filter((item): item is EquipmentItem =>
  item?.kind === "equipment" && !!(item.token || item.hiddenWeapon || item.tattoo))];

export type TokenMaterial = keyof typeof TOKEN_MATERIALS;

type NamedMaterial = { itemId: number; name: string };

export function materialCount(state: EquipmentState, { itemId }: Pick<NamedMaterial, "itemId">) {
  return state.bag.materials.reduce((sum, item) => sum +
    (item?.kind === "material" && !item.locked && item.itemId === itemId ? item.quantity : 0), 0);
}
export const tokenMaterialCount = (state: EquipmentState, material: TokenMaterial) => materialCount(state, TOKEN_MATERIALS[material]);

function spendMaterial(state: EquipmentState, { itemId }: Pick<NamedMaterial, "itemId">, amount: number) {
  if (materialCount(state, { itemId }) < amount) return false;
  for (const item of [...state.bag.materials]) {
    if (!amount) break;
    if (item?.kind !== "material" || item.locked || item.itemId !== itemId) continue;
    const used = Math.min(amount, item.quantity);
    consumeStack(state, item, used);
    amount -= used;
  }
  return true;
}

const spendTokenMaterial = (state: EquipmentState, material: TokenMaterial, amount: number) => spendMaterial(state, TOKEN_MATERIALS[material], amount);

export function knowsTokenSkill(state: Pick<EquipmentState, "tokenSkills">, skill: number) {
  return TOKEN_SKILLS.has(skill) && (skill <= TOKEN_FREE_SKILLS || !!state.tokenSkills?.includes(skill));
}

const TOKEN_FAR = "Hãy đến gặp Khổng Tướng Như ở lôi đài.";
const TOKEN_MISSING = "Hãy chọn một Lệnh Bài đang mở khóa.";
const lackingItem = ({ name }: NamedMaterial, amount: number) => `Cần ${amount} ${name}.`;
const lacking = (material: TokenMaterial, amount: number) => lackingItem(TOKEN_MATERIALS[material], amount);
const HIDDEN_WEAPON_FAR = "Hãy đến gần Yến Thanh.";
const HIDDEN_WEAPON_MISSING = "Hãy chọn một Ám Khí đang mở khóa.";
const KIM_SI_ONLY = "Chỉ Kim Sí Linh Vũ mới có chức năng này.";
const TATTOO_FAR = "Hãy đến gặp Tiêu Ưng ở lôi đài.";
const TATTOO_MISSING = "Hãy chọn một Long Văn đang mở khóa.";
const REFINE_FAR = "Hãy đến gặp Phong Hồ Tử ở lôi đài.";
const GEAR_MISSING = "Hãy chọn một trang bị đang mở khóa.";
const UNKNOWN_GEAR = "Hãy giám định trang bị trước.";
const ENGRAVING_FAR = "Hãy đến gặp Trương Hàng Long ở lôi đài.";
const NO_ENGRAVING = "Trang bị này chưa có điêu văn.";
const SOUL_FAR = "Hãy đến gặp Vũ Đồng ở lôi đài.";
const SOUL_MISSING = "Hãy chọn một Võ Hồn đang mở khóa.";
const NO_GOLD = "Không đủ tiền.";
const validTries = (tries: number) => Number.isInteger(tries) && tries >= 1 && tries <= HIDDEN_WEAPON_MAX_TRIES;

/** Training from kills. Only the worn weapon learns. It breaks through bottlenecks on its own while the player can pay the fee. */
export function trainWornHiddenWeapon(state: EquipmentState, exp: number, random: () => number) {
  const worn = state.equipped[HIDDEN_WEAPON_SLOT]?.hiddenWeapon;
  if (!worn || worn.level >= HIDDEN_WEAPON_MAX_LEVEL) return;
  if (hiddenWeaponBlocked(worn.level) && state.wallet.gold < hiddenWeaponBreakFee(worn.level)) return;
  const next = structuredClone(state);
  const weapon = next.equipped[HIDDEN_WEAPON_SLOT]!.hiddenWeapon!;
  let left = Math.max(0, Math.trunc(exp));
  while (weapon.level < HIDDEN_WEAPON_MAX_LEVEL) {
    if (hiddenWeaponBlocked(weapon.level)) {
      const fee = hiddenWeaponBreakFee(weapon.level);
      if (next.wallet.gold < fee) break;
      next.wallet.gold -= fee;
      breakHiddenWeapon(weapon, random);
    } else {
      const part = Math.min(left, hiddenWeaponExpToStop(weapon));
      if (part <= 0) break;
      left -= part;
      trainHiddenWeapon(weapon, part, random);
    }
  }
  next.revision++;
  return { state: next, levels: weapon.level - worn.level };
}

/** The worn soul learns from kills and loses life with the blows it strikes. */
export function trainWornSoul(state: EquipmentState, exp: number, wear: number) {
  const worn = state.equipped[SOUL_SLOT]?.soul;
  if (!worn || worn.life <= 0) return;
  const next = structuredClone(state), soul = next.equipped[SOUL_SLOT]!.soul!;
  growSoul(soul, Math.max(0, Math.trunc(exp)), state.character.level);
  soul.life = Math.max(0, soul.life - wear);
  next.revision++;
  return { state: next, changed: soul.level !== worn.level || soul.life === 0 };
}

export function consumePetItem(state: EquipmentState, itemId: string | number) {
  const item = typeof itemId === "number"
    ? state.bag.items.find(item => item?.kind === "loot" && !item.locked && item.itemId === itemId)
    : findBagItem(state, itemId)?.item;
  if (item?.kind !== "loot" || item.locked || !PET_SHOP_ITEMS.has(item.itemId)) return;
  if (item.itemId === PET_FOOD.itemId && (item.remaining ?? 0) <= 0) return;
  const next = structuredClone(state);
  const slot = findBagItem(next, item.id);
  if (!slot || slot.item.kind !== "loot") return;
  if (slot.item.remaining !== undefined && slot.item.remaining > 1) slot.item.remaining--;
  else consumeStack(next, slot.item);
  next.revision++;
  return { state: next, templateId: item.itemId };
}

export function purchaseLimit(offer: Pick<ShopOffer, "kind" | "itemId">) {
  return offer.kind === "material" ? stackLimit("material", offer.itemId) : STACK_LIMIT;
}

type RecoveryEffect = { itemId: number; amount: number };
type ActionOutcome = { state: EquipmentState; ok: boolean; message: string; recovery?: RecoveryEffect; medicineId?: number;
  voucherContact?: { serial: AutoRongVietVoucherSerial; zaloPhone: string } };

export function applyEquipmentAction(
  state: EquipmentState,
  action: EquipmentAction,
  context: { nearGemNpc?: boolean; nearTokenNpc?: boolean; nearHiddenWeaponNpc?: boolean; nearTattooNpc?: boolean;
    nearRefineNpc?: boolean; nearEngravingNpc?: boolean; nearSoulNpc?: boolean; nearHealer?: boolean; nearPharmacy?: boolean; inTown?: boolean;
    /** The day in Việt Nam, for limits that start again each day. */
    day?: string; random?: () => number; combat?: CombatState; schoolId?: number | null } = {},
): ActionOutcome {
  const reject = (message: string) => ({ state, ok: false, message });
  if (action.expectedRevision !== undefined && state.revision !== action.expectedRevision) {
    return reject("Tay nải vừa thay đổi. Hãy kiểm tra lại lựa chọn.");
  }

  const draft = structuredClone(state);
  function accept(message: string, recovery?: RecoveryEffect): ActionOutcome {
    moveSavedLoot(draft.bag);
    draft.revision += 1;
    const { maxHp, maxMp } = getCharacterStats(draft, context.schoolId);
    draft.character.hp = Math.min(draft.character.hp, maxHp);
    draft.character.mp = Math.min(draft.character.mp, maxMp);
    return { state: draft, ok: true, message, ...(recovery && { recovery }) };
  }

  switch (action.type) {
    case "buyMedicine": {
      if (!context.nearPharmacy) return reject("Hãy đến gặp Trương Minh Cảnh.");
      const item = npcMedicine(action.templateId);
      if (!item || !NPC_PHARMACY_STOCK.some(({ id }) => id === item.id) || !Number.isInteger(action.quantity) || action.quantity < 1 || action.quantity > NPC_SHOP_MAX_PURCHASE) {
        return reject("Mặt hàng hoặc số lượng không hợp lệ.");
      }
      const price = item.price * action.quantity;
      if (draft.wallet.gold < price) return reject("Không đủ tiền.");
      if (!addStack(draft, "medicine", item.id, action.quantity, false)) return reject(insufficientBagSpace("items"));
      draft.wallet.gold -= price;
      return accept(`Đã mua ${item.name} ×${action.quantity}.`);
    }

    case "sellAtPharmacy": {
      if (!context.nearPharmacy) return reject("Hãy đến gặp Trương Minh Cảnh.");
      const found = findBagItem(draft, action.itemId);
      if (!found || found.tab === "quest") return reject("Vật phẩm này không thể bán.");
      const { item, slots, index } = found;
      if (item.kind === "voucher" || item.itemId === AUTO_RONG_VIET_VOUCHER_ID) {
        return reject("Không thể bán phiếu thưởng Auto Rồng Việt.");
      }
      if (item.locked) return reject("Hãy mở khóa thao tác của vật phẩm trước.");
      const price = npcShopSellPrice(item);
      if (price <= 0) return reject("Vật phẩm này không thể bán.");
      const balance = draft.wallet.gold + price;
      if (!Number.isSafeInteger(balance)) return reject("Ví đã đạt giới hạn.");
      slots[index] = null;
      draft.wallet.gold = balance;
      const sale: NpcShopBuybackEntry = { saleId: issueId(draft), item, price };
      draft.npcShopBuyback = [sale, ...(draft.npcShopBuyback ?? [])].slice(0, NPC_SHOP_BUYBACK_SLOTS);
      return accept("Đã bán " + getBagItemName(item) + ".");
    }

    case "buyBackAtPharmacy": {
      if (!context.nearPharmacy) return reject("Hãy đến gặp Trương Minh Cảnh.");
      const sales = draft.npcShopBuyback;
      const index = sales?.findIndex(entry => entry.saleId === action.saleId) ?? -1;
      if (!sales || index < 0) return reject("Vật phẩm này đã rời danh sách mua lại.");
      const { item, price } = sales[index];
      if (draft.wallet.gold < price) return reject("Không đủ tiền.");
      const tab = itemBagTab(item.kind, item.itemId);
      const slot = draft.bag[tab].indexOf(null);
      if (slot < 0) return reject(insufficientBagSpace(tab));
      draft.bag[tab][slot] = item;
      draft.wallet.gold -= price;
      sales.splice(index, 1);
      return accept("Đã mua lại " + getBagItemName(item) + ".");
    }

    case "useMedicine": {
      const item = findBagItem(draft, action.itemId)?.item;
      const definition = item?.kind === "medicine" && npcMedicine(item.itemId);
      if (!item || item.kind !== "medicine" || !definition) return reject("Không có dược phẩm này trong Tay nải.");
      if (item.locked) return reject("Hãy mở khóa thao tác của dược phẩm trước.");
      if (draft.character.level < definition.level) return reject("Chưa đủ cấp để dùng dược phẩm này.");
      if (!context.combat) return reject("Chưa thể dùng dược phẩm.");
      if (context.inTown && definition.effect.kind === "provision" && definition.effect.provision.feast) return reject("Tiệc bang chỉ bày được ngoài thành.");
      const blocker = medicineBlocker(context.combat, definition);
      if (blocker) return reject(blocker);
      consumeStack(draft, item);
      return { ...accept("Đã dùng " + definition.name + "."), medicineId: definition.id };
    }

    case "grantSet": {
      // Worn gear stays on. Pieces for a slot in use go to the bag.
      let packed = 0;
      for (const piece of action.items) {
        const item = { ...structuredClone(piece), id: issueId(draft) };
        const template = EQUIPMENT_TEMPLATES.get(item.itemId);
        if (!template || !validateSavedItem(item)) return reject("Trang bị không hợp lệ.");
        const slot = equipmentSlotIds(template.equipPoint).find(point => !draft.equipped[point]);
        if (slot !== undefined && draft.character.level >= template.requiredLevel) { draft.equipped[slot] = item; continue; }
        const index = draft.bag.items.indexOf(null);
        if (index < 0) return reject("Ngăn Đạo cụ không đủ chỗ. Hãy dọn bớt rồi quay lại nhận.");
        draft.bag.items[index] = item;
        packed++;
      }
      return accept(packed ? `Đã nhận bộ trang bị. ${packed} món nằm trong Tay nải.` : "Đã nhận và mặc trọn bộ trang bị.");
    }

    case "grantHoaDang": {
      if (!addStack(draft, "loot", HOA_DANG_ITEM, HOA_DANG_DAILY_COUNT, true)) return reject(insufficientBagSpace("items"));
      return accept("Hoanini đã trao 10 Hoa Đăng.");
    }
    case "consumeHoaDang": {
      const item = draft.bag.items.find((entry): entry is StackItem =>
        entry?.kind === "loot" && entry.itemId === action.itemId && !entry.locked);
      if (!item) return reject("Cần " + HOA_DANG_ITEMS[action.itemId].name + " có thể sử dụng trong Tay nải.");
      consumeStack(draft, item);
      return accept("");
    }
    case "allocatePoints": {
      const spent = allocationTotal(action.points);
      if (!spent || spent > draft.character.unspentPoints) return reject("Điểm tiềm năng không hợp lệ.");
      for (const stat of PRIMARY_STATS) {
        const amount = action.points[stat] ?? 0;
        if (amount) draft.character.allocatedPoints[stat] = (draft.character.allocatedPoints[stat] ?? 0) + amount;
      }
      draft.character.unspentPoints -= spent;
      return accept("Đã phân phối điểm tiềm năng.");
    }

    case "pickupLoot": {
      const { item } = action;
      if ("affixes" in item) {
        const gear = bossEquipmentItem(item, issueId(draft));
        if (item.quantity !== 1 || !validateSavedItem(gear)) return reject("Vật phẩm rơi không hợp lệ.");
        const slot = draft.bag.items.indexOf(null);
        if (slot < 0) return reject(insufficientBagSpace("items"));
        draft.bag.items[slot] = gear;
        return accept("Đã nhặt " + getBagItemName(gear) + " (10 sao).");
      }
      if ("hiddenWeapon" in item) {
        const weapon = hiddenWeaponItem(item.itemId, item.hiddenWeapon, issueId(draft));
        if (item.quantity !== 1 || !validateSavedItem(weapon)) return reject("Vật phẩm rơi không hợp lệ.");
        const slot = draft.bag.items.indexOf(null);
        if (slot < 0) return reject(insufficientBagSpace("items"));
        draft.bag.items[slot] = weapon;
        return accept("Đã nhặt " + getBagItemName(weapon) + ".");
      }
      if ("kind" in item && item.kind === "material") {
        const material = MATERIAL_ITEMS.get(item.itemId);
        if (!material || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > stackLimit("material", item.itemId)) {
          return reject("Vật phẩm rơi không hợp lệ.");
        }
        if (!addStack(draft, "material", item.itemId, item.quantity, false)) return reject(insufficientBagSpace("materials"));
        return accept(`Đã nhặt ${item.quantity} ${material.name}.`);
      }
      if ("kind" in item && item.kind === "medicine") {
        const medicine = npcMedicine(item.itemId);
        if (!medicine || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > medicine.maxStack) return reject("Vật phẩm rơi không hợp lệ.");
        if (!addStack(draft, "medicine", item.itemId, item.quantity, false)) return reject(insufficientBagSpace("items"));
        return accept(`Đã nhặt ${item.quantity} ${medicine.name}.`);
      }
      if ("kind" in item && item.kind === "gem") {
        const gem = GEM_ITEMS.get(item.itemId);
        if (!gem || item.quantity !== 1) return reject("Bảo thạch rơi không hợp lệ.");
        if (!addStack(draft, "gem", gem.itemId, 1, false)) return reject(insufficientBagSpace("materials"));
        return accept("Đã nhặt " + gem.name + ".");
      }
      if ("voucherSerial" in item) {
        if (item.itemId !== AUTO_RONG_VIET_VOUCHER_ID || item.quantity !== 1 ||
            !isAutoRongVietVoucherSerial(item.voucherSerial)) return reject("Phiếu thưởng không hợp lệ.");
        const slots = draft.bag.items;
        if (slots.some(entry => entry?.kind === "voucher" && entry.voucherSerial === item.voucherSerial)) {
          return reject("Phiếu thưởng đã có trong Tay nải.");
        }
        const slot = slots.indexOf(null);
        if (slot < 0) return reject(insufficientBagSpace("items"));
        slots[slot] = { ...item, kind: "voucher", id: issueId(draft), bound: true, locked: false };
        return accept("Đã nhặt " + AUTO_RONG_VIET_VOUCHER_NAME + ".");
      }
      const denomination = "goldValue" in item ? item.goldValue : "knbValue" in item ? item.knbValue : undefined;
      if (!validLootDenomination(item.itemId, denomination) || item.quantity !== 1) {
        return reject("Vật phẩm rơi không hợp lệ.");
      }
      const bound = item.itemId === SONGSHAN_GOLD || item.itemId === HOA_DANG_ITEM;
      if (!addStack(draft, "loot", item.itemId, item.quantity, bound, denomination)) {
        return reject(insufficientBagSpace(itemBagTab("loot", item.itemId)));
      }
      return accept("Đã nhặt " + getLootItemName(item.itemId, denomination) + ".");
    }

    case "useLoot": {
      const item = findBagItem(draft, action.itemId)?.item;
      if (item?.kind !== "loot" || item.locked || item.denomination === undefined ||
        !validLootDenomination(item.itemId, item.denomination)) return reject("Vật phẩm này không dùng trực tiếp được.");
      const currency = item.itemId === SONGSHAN_KNB ? "knb" : "gold";
      const amount = item.denomination * (currency === "gold" ? 10_000 : 1);
      if (!Number.isSafeInteger(draft.wallet[currency] + amount)) return reject("Ví đã đạt giới hạn.");
      draft.wallet[currency] += amount;
      consumeStack(draft, item);
      return accept("Đã dùng " + getBagItemName(item) + ".");
    }

    case "submitAutoVoucher": {
      const item = findBagItem(draft, action.itemId)?.item;
      if (item?.kind !== "voucher" || item.locked) return reject("Hãy chọn phiếu Auto Rồng Việt đang mở khóa.");
      if (item.zaloLast4 !== undefined) return reject("Phiếu này đã đăng ký nhận giải qua Zalo.");
      const zaloPhone = normalizeZaloPhoneNumber(action.zaloPhone);
      if (!zaloPhone) return reject("Nhập số điện thoại Việt Nam đã đăng ký Zalo.");
      item.zaloLast4 = zaloPhone.slice(-4);
      return { ...accept(AUTO_RONG_VIET_VOUCHER_PENDING + "."), voucherContact: { serial: item.voucherSerial, zaloPhone } };
    }

    case "treatAtHealer": {
      const combat = context.combat;
      if (!context.nearHealer || !combat || combat.player.hp <= 0) return reject("Hãy đến gặp " + LONG_BA_THIEN.name + ".");
      const fee = quoteTreatment(draft.character.level, combat);
      if (fee === null) return { state, ok: true, message: LONG_BA_THIEN.text.healthy };
      if (fee !== action.fee) return reject("Mức phí trị liệu vừa thay đổi. Hãy chọn Trị liệu lại.");
      if (draft.wallet.gold < fee) return reject(LONG_BA_THIEN.text.insufficient);
      draft.wallet.gold -= fee;
      return accept(LONG_BA_THIEN.text.restored);
    }

    case "useRecovery": {
      const item = typeof action.itemId === "number" ? getRecoveryItem(draft, action.itemId)
        : findBagItem(draft, action.itemId)?.item;
      if (item?.kind !== "recovery") return reject("Không có dược phẩm này trong Tay nải.");
      if (item.locked) return reject("Hãy mở khóa thao tác của dược phẩm trước.");
      const definition = RECOVERY_ITEMS.get(item.itemId)!;
      if (draft.character.level < definition.level) return reject("Chưa đủ cấp để dùng dược phẩm này.");
      const combat = context.combat;
      if (!combat) return reject("Chưa thể dùng dược phẩm.");
      const blocker = recoveryItemBlocker(combat, definition);
      if (blocker) return reject(blocker);

      const { resource, dose, name } = definition;
      const max = resource === "hp" ? combat.player.maxHp : combat.player.maxMp;
      const amount = Math.min(max - combat.player[resource], dose, item.remaining);
      // The bottle charges a dose even when the character needs less to fill the bar.
      item.remaining -= dose;
      if (item.remaining <= 0) {
        const found = findBagItem(draft, item.id)!;
        found.slots[found.index] = null;
      }
      return accept(`Đã dùng ${name}, hồi ${amount} ${resource === "hp" ? "Huyết" : "Khí"}.`, { itemId: item.itemId, amount });
    }

    case "purchase": {
      const offer = offersById.get(action.offerId);
      const quantity = action.quantity ?? 1;
      if (!offer || !Number.isInteger(quantity) || quantity < 1 || quantity > purchaseLimit(offer)) {
        return reject("Mặt hàng hoặc số lượng không hợp lệ.");
      }

      const cost = offer.price * quantity;
      if (draft.wallet.knb < cost) return reject("Không đủ KNB.");

      if (offer.kind === "equipment" || offer.kind === "recovery") {
        const slots = draft.bag.items;
        const freeSlots = slots.flatMap((item, index) => item === null ? [index] : []);
        if (freeSlots.length < quantity) return reject(insufficientBagSpace("items"));
        const recovery = RECOVERY_ITEMS.get(offer.itemId);
        for (const index of freeSlots.slice(0, quantity)) {
          slots[index] = recovery ? {
            kind: "recovery", id: issueId(draft), itemId: recovery.id, bound: false, locked: false,
            remaining: recovery.capacity, quantity: 1,
          } : rollEquipment(EQUIPMENT_TEMPLATES.get(offer.itemId)!, draft, context.random ?? Math.random);
        }
      } else if (!addStack(draft, offer.kind, offer.itemId, quantity, false)) {
        return reject(insufficientBagSpace(itemBagTab(offer.kind, offer.itemId)));
      }

      draft.wallet.knb -= cost;
      return accept("Đã mua " + (quantity > 1 ? quantity + " × " : "") + offer.name + ".");
    }

    case "equip": {
      const found = findBagItem(draft, action.itemId);
      if (!found || found.item.kind !== "equipment") return reject("Hãy chọn trang bị trong Tay nải.");
      if (found.item.locked) return reject("Hãy mở khóa thao tác của món đồ trước.");
      const template = EQUIPMENT_TEMPLATES.get(found.item.itemId)!;
      if (found.item.unidentified) return reject(UNKNOWN_GEAR);
      if (draft.character.level < template.requiredLevel) return reject("Chưa đủ cấp để mặc trang bị này.");
      const compatible = equipmentSlotIds(template.equipPoint);
      const slot = action.slot ?? (compatible.find(point => !draft.equipped[point]) ?? compatible[0]);
      if (!compatible.includes(slot)) return reject("Trang bị này không vừa khe đã chọn.");
      if (feastHolds(draft.equipped[slot], context.combat)) return reject(FEAST_HOLDS);
      found.slots[found.index] = draft.equipped[slot] ?? null;
      draft.equipped[slot] = found.item;
      return accept((template.equipPoint === MOUNT_SLOT ? "Đã trang bị " : "Đã mặc ") + template.name + ".");
    }

    case "unequip": {
      const equipment = draft.equipped[action.slot];
      if (!equipment) return reject("Khe trang bị đang trống.");
      if (feastHolds(equipment, context.combat)) return reject(FEAST_HOLDS);
      const index = draft.bag.items.indexOf(null);
      if (index === -1) return reject("Tay nải cần một ô ĐC trống.");
      draft.bag.items[index] = equipment;
      delete draft.equipped[action.slot];
      return accept("Đã tháo " + getBagItemName(equipment) + ".");
    }

    case "move": {
      const slots = draft.bag[action.tab];
      if (!slots || !Number.isInteger(action.from) || !Number.isInteger(action.to) ||
        action.from === action.to || action.from < 0 || action.to < 0 ||
        action.from >= slots.length || action.to >= slots.length) return reject("Ô Tay nải không hợp lệ.");

      const source = slots[action.from];
      const destination = slots[action.to];
      if (!source || source.locked || destination?.locked) return reject("Không thể di chuyển ô này.");
      if (source.kind !== "equipment" && source.kind !== "recovery" && source.kind !== "voucher" &&
        destination && destination.kind === source.kind &&
        source.itemId === destination.itemId && source.bound === destination.bound &&
        !(source.kind === "loot" && PET_SHOP_ITEMS.has(source.itemId) && stackLimit(source.kind, source.itemId) === 1) &&
        source.denomination === destination.denomination) {
        const transfer = Math.min(source.quantity, stackLimit(source.kind, source.itemId) - destination.quantity);
        if (transfer === 0) return reject("Chồng vật phẩm đã đầy.");
        source.quantity -= transfer;
        destination.quantity += transfer;
        if (source.quantity === 0) slots[action.from] = null;
      } else {
        slots[action.from] = destination;
        slots[action.to] = source;
      }
      return accept("Đã chuyển vật phẩm.");
    }

    case "sort": {
      const slots = draft.bag[action.tab];
      if (!slots) return reject("Ngăn Tay nải không hợp lệ.");
      const movable = slots.filter((item): item is BagItem => !!item && !item.locked)
        .sort((first, second) => first.itemId - second.itemId || Number(first.bound) - Number(second.bound));
      let index = 0;
      for (let position = 0; position < slots.length; position += 1) {
        if (!slots[position]?.locked) slots[position] = movable[index++] ?? null;
      }
      return accept("Đã xếp Tay nải.");
    }

    case "toggleLock": {
      const found = findBagItem(draft, action.itemId);
      if (!found) return reject("Hãy chọn một vật phẩm trong Tay nải.");
      found.item.locked = !found.item.locked;
      return accept(found.item.locked ? "Đã khóa thao tác vật phẩm." : "Đã mở khóa thao tác vật phẩm.");
    }

    case "split": {
      const found = findBagItem(draft, action.itemId);
      if (!found || found.item.kind === "equipment" || found.item.kind === "recovery" || found.item.kind === "voucher" || found.item.locked) {
        return reject("Hãy chọn một chồng vật phẩm đang mở khóa.");
      }
      if (!Number.isInteger(action.quantity) || action.quantity < 1 || action.quantity >= found.item.quantity) {
        return reject("Số lượng tách phải ít hơn số vật phẩm trong chồng.");
      }
      const index = found.slots.indexOf(null);
      if (index === -1) return reject("Tay nải cần một ô trống để chia vật phẩm.");
      found.item.quantity -= action.quantity;
      found.slots[index] = { ...found.item, id: issueId(draft), quantity: action.quantity };
      return accept("Đã chia chồng vật phẩm.");
    }

    case "destroy": {
      const found = findBagItem(draft, action.itemId);
      if (!found) return reject("Hãy chọn một vật phẩm trong Tay nải.");
      if (found.tab === "quest") return reject("Đây là vật phẩm nhiệm vụ, không được tiêu hủy.");
      if (found.item.kind === "voucher") return reject("Không thể tiêu hủy phiếu thưởng Auto Rồng Việt.");
      if (found.item.locked) return reject("Hãy mở khóa thao tác của vật phẩm trước.");
      found.slots[found.index] = null;
      return accept("Đã tiêu hủy " + getBagItemName(found.item) + ".");
    }

    case "socket": {
      if (!context.nearGemNpc) return reject("Hãy đến gần Bành Hoài Ngọc để khảm bảo thạch.");
      const equipment = findBagItem(draft, action.equipmentId)?.item;
      const stack = findBagItem(draft, action.gemId)?.item;
      if (equipment?.kind !== "equipment" || equipment.locked) return reject("Hãy chọn trang bị mở khóa trong Tay nải.");
      if (!equipment.sockets.length) return reject("Trang bị này không có lỗ bảo thạch.");
      if (equipment.unidentified) return reject(UNKNOWN_GEAR);
      if (stack?.kind !== "gem" || stack.locked) return reject("Hãy chọn bảo thạch trong Tay nải.");
      const gem = GEM_ITEMS.get(stack.itemId)!;
      const template = EQUIPMENT_TEMPLATES.get(equipment.itemId)!;
      if (!canEquipGem(template.equipPoint, gem.itemId)) return reject("Loại ngọc này không khảm được vào trang bị đã chọn.");

      const slot = equipment.sockets.indexOf(null);
      if (slot === -1) return reject("Bốn lỗ đã đầy.");
      const repeated = equipment.sockets.some(id => id !== null && GEM_ITEMS.get(id)?.family === gem.family);
      if (repeated) return reject("Mỗi trang bị chỉ nhận một viên trong mỗi họ ngọc.");

      const charm = getMaterial(draft, action.materialId, "socket", 0);
      if (!charm) return reject("Cần Bảo Thạch Tương Khảm Phù.");
      const occupied = equipment.sockets.filter(value => value !== null).length;
      const fee = getSocketFee(gem.level, occupied);
      if (draft.wallet.gold < fee) return reject("Không đủ vàng để khảm.");
      equipment.sockets[slot] = gem.itemId;
      equipment.bound ||= stack.bound || charm.bound;
      draft.wallet.gold -= fee;
      consumeStack(draft, stack);
      consumeStack(draft, charm);
      return accept("Đã khảm " + gem.name + " vào lỗ " + (slot + 1) + ".");
    }

    case "removeGem": {
      if (!context.nearGemNpc) return reject("Hãy đến gần Bành Hoài Ngọc để tháo bảo thạch.");
      const equipment = findBagItem(draft, action.equipmentId)?.item;
      if (equipment?.kind !== "equipment" || equipment.locked) return reject("Hãy chọn trang bị mở khóa trong Tay nải.");
      if (!equipment.sockets.length) return reject("Trang bị này không có lỗ bảo thạch.");
      if (!Number.isInteger(action.socket) || action.socket < 0 || action.socket > 3) return reject("Lỗ khảm không hợp lệ.");
      const gemId = equipment.sockets[action.socket];
      if (gemId === null) return reject("Lỗ này đang trống.");
      const gem = GEM_ITEMS.get(gemId)!;
      const charm = getMaterial(draft, action.materialId, "remove", gem.level);
      if (!charm) return reject("Cần Cao Cấp Bảo Thạch Trích Trừ Phù đủ cấp.");
      consumeStack(draft, charm);
      if (!addStack(draft, "gem", gem.itemId, 1, true)) return reject("Ngăn NL đã đầy. Hãy dành chỗ cho ngọc tháo ra.");
      equipment.sockets[action.socket] = null;
      return accept("Đã tháo " + gem.name + ". Ngọc đã chuyển vào Tay nải ở trạng thái khóa.");
    }

    case "composeGem": {
      const text = gemComposeClient.texts;
      if (!context.nearGemNpc) return reject(text.missingNpc);
      const count = action.gemIds.length;
      if (!count) return reject(text.noGem);
      const rate = gemComposeOdds(count, true);
      if (rate === undefined) return reject(text.insufficientGems);

      const quantities = new Map<string, number>();
      for (const id of action.gemIds) quantities.set(id, (quantities.get(id) ?? 0) + 1);
      const stones: { item: StackItem; quantity: number }[] = [];
      let first: Gem | undefined;
      for (const [id, quantity] of quantities) {
        const stone = findBagItem(draft, id)?.item;
        if (stone?.kind !== "gem" || stone.locked || stone.quantity < quantity) return reject(text.invalidItem);
        const gem = GEM_ITEMS.get(stone.itemId);
        if (!gem) return reject(text.invalidItem);
        if (gem.level >= gemComposeClient.maxLevel) return reject(text.levelLimit);
        if (first && (gem.typeCode !== first.typeCode || gem.gemIndex !== first.gemIndex)) {
          return reject(text.differentType);
        }
        if (first && gem.level !== first.level) return reject(text.differentLevel);
        first ??= gem;
        stones.push({ item: stone, quantity });
      }

      const recipe = gemComposeRecipe(stones[0].item.itemId);
      if (!recipe) return reject(text.invalidItem);
      const charm = action.charmId === undefined ? undefined : findBagItem(draft, action.charmId)?.item;
      if (!isGemComposeCharm(charm) || charm.locked) return reject(text.missingCharm);
      const availableJiaozi = draft.wallet.jiaozi ?? 0;
      const jiaozi = Math.min(availableJiaozi, recipe.fee);
      const gold = recipe.fee - jiaozi;
      if (draft.wallet.gold < gold) {
        const amount = (recipe.fee / 10_000).toLocaleString("vi-VN");
        return reject(text.insufficientFunds.replace("#{_EXCHG%d}", amount).trim());
      }

      const bound = charm.bound || stones.some(({ item }) => item.bound);
      const hasRoom = draft.bag.materials.some(item => item === null || (item.kind === "gem" &&
        (quantities.get(item.id) === item.quantity || (item.itemId === recipe.result.itemId && item.bound === bound &&
          !item.locked && item.denomination === undefined && item.quantity < STACK_LIMIT))));
      if (!hasRoom) return reject("Ngăn NL đã đầy.");

      if (!action.confirmed) {
        const template = bound ? text.confirmBound : text.confirm;
        const message = template.replace("%d", String(count)).replace("%s", recipe.gem.name).replace("%s", rate + "%");
        return { state, ok: true, message: plainGemComposeMessage(message) };
      }

      for (const { item, quantity } of stones) consumeStack(draft, item, quantity);
      consumeStack(draft, charm);
      if (jiaozi > 0) draft.wallet.jiaozi = availableJiaozi - jiaozi;
      draft.wallet.gold -= gold;
      if (rate < 100 && (context.random ?? Math.random)() >= rate / 100) return accept(text.failed);
      if (!addStack(draft, "gem", recipe.result.itemId, 1, bound)) return reject("Ngăn NL đã đầy.");
      return accept(text.success);
    }

    case "tokenClaim": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      if (draft.character.level < TOKEN_LEVEL) return reject(`Cần đạt cấp ${TOKEN_LEVEL} để nhận Lệnh Bài.`);
      if (ownedTokens(draft).length) return reject("Các hạ đã có Lệnh Bài.");
      if (draft.wallet.knb < TOKEN_CLAIM_KNB) return reject("Không đủ KNB.");
      const { itemId, name } = TOKEN_GRADES[1];
      const token: EquipmentItem = { kind: "equipment", id: issueId(draft), itemId, bound: true, locked: false, stars: 9,
        affixes: [], sockets: [null, null, null, null], token: newToken() };
      draft.wallet.knb -= TOKEN_CLAIM_KNB;
      if (!draft.equipped[TOKEN_SLOT]) {
        draft.equipped[TOKEN_SLOT] = token;
        return accept(`Đã nhận và đeo ${name}.`);
      }
      const slot = draft.bag.items.indexOf(null);
      if (slot < 0) return reject(insufficientBagSpace("items"));
      draft.bag.items[slot] = token;
      return accept(`Đã nhận ${name}.`);
    }

    case "tokenUpgrade": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const price = TOKEN_GRADES[found.grade].upgradeKnb;
      if (price === undefined) return reject("Lệnh Bài đã đạt cấp cao nhất.");
      if (draft.wallet.knb < price) return reject("Không đủ KNB.");
      const next = TOKEN_GRADES[found.grade + 1 as TokenGrade];
      draft.wallet.knb -= price;
      found.item.itemId = next.itemId;
      while (found.token.lines.length < next.lines) found.token.lines.push(null);
      while (found.token.jewels.length < next.jewels) found.token.jewels.push(null);
      return accept(`Lệnh Bài đã thăng lên ${next.name}.`);
    }

    case "tokenStar": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      if (!Number.isInteger(action.tries) || action.tries < 1 || action.tries > TOKEN_MAX_TRIES) return reject("Số lần không hợp lệ.");
      const { token } = found;
      if (token.stars === TOKEN_MAX_STARS) return reject("Lệnh Bài đã đạt 8 sao.");
      if (draft.wallet.gold < TOKEN_STAR_FEE) return reject("Không đủ tiền.");
      const affordable = Math.min(action.tries, Math.floor(draft.wallet.gold / TOKEN_STAR_FEE), tokenMaterialCount(draft, "star"));
      if (!affordable) return reject(lacking("star", 1));
      const { chance, sure } = TOKEN_STARS[token.stars];
      let used = 0, raised = false;
      while (used < affordable && !raised) {
        used++;
        raised = (context.random ?? Math.random)() < chance || token.fails + 1 >= sure;
        token.fails = raised ? 0 : token.fails + 1;
      }
      if (raised) token.stars = token.stars + 1 as TokenStars;
      spendTokenMaterial(draft, "star", used);
      draft.wallet.gold -= used * TOKEN_STAR_FEE;
      return accept(raised ? `Thành công sau ${used} lần, Lệnh Bài đạt ${token.stars} sao.`
        : `${used} lần chưa thành công. Còn tối đa ${sure - token.fails} lần nữa sẽ lên sao.`);
    }

    case "tokenReforge": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const { lines } = found.token;
      const picked = new Set(action.lines);
      if (!lines.length) return reject("Kim Lan Lệnh trở lên mới có thuộc tính mở rộng.");
      if (!picked.size || picked.size !== action.lines.length || [...picked].some(line => !Number.isInteger(line) || line < 0 || line >= lines.length)) {
        return reject("Hãy chọn dòng cần tẩy luyện.");
      }
      const fee = picked.size * TOKEN_REFORGE_FEE;
      if (draft.wallet.gold < fee) return reject("Không đủ tiền.");
      if (!spendTokenMaterial(draft, "reforge", picked.size)) return reject(lacking("reforge", picked.size));
      draft.wallet.gold -= fee;
      for (const line of picked) lines[line] = rollTokenLine(context.random ?? Math.random);
      return accept(`Đã tẩy luyện: ${[...picked].map(line => STAT_LABELS[lines[line]!]).join(", ")}.`);
    }

    case "tokenJewel": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const { jewels } = found.token;
      if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot >= jewels.length) return reject("Lỗ bảo châu chưa mở.");
      if (!Object.hasOwn(TOKEN_JEWELS, action.jewel)) return reject("Bảo châu không hợp lệ.");
      const current = jewels[action.slot];
      if (current?.id === action.jewel) return reject("Lỗ này đang khảm chính bảo châu đó.");
      if (current && current.level > 1) return reject("Hãy kích toái bảo châu trước để nhận lại Phỉ Thúy Tâm Tinh.");
      const { color } = TOKEN_JEWELS[action.jewel];
      const { name } = TOKEN_JEWEL_COLORS[color];
      if (jewels.some((jewel, index) => jewel && index !== action.slot && TOKEN_JEWELS[jewel.id].color === color)) {
        return reject(`Lệnh Bài chỉ nhận một ${name}.`);
      }
      // Taking the old jewel out costs the same as putting the new one in.
      const fee = TOKEN_JEWEL_FEE * (current ? 2 : 1);
      if (draft.wallet.gold < fee) return reject("Không đủ tiền.");
      if (draft.wallet.knb < TOKEN_JEWEL_KNB) return reject("Không đủ KNB.");
      draft.wallet.gold -= fee;
      draft.wallet.knb -= TOKEN_JEWEL_KNB;
      jewels[action.slot] = { id: action.jewel, level: 1 };
      return accept(`Đã khảm ${name} (${STAT_LABELS[action.jewel]}).`);
    }

    case "tokenJewelUp": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const jewel = found.token.jewels[action.slot];
      if (!jewel) return reject("Lỗ này chưa có bảo châu.");
      if (jewel.level === TOKEN_JEWEL_MAX_LEVEL) return reject("Bảo châu đã đạt cấp cao nhất.");
      if (!Number.isInteger(action.levels) || action.levels < 1 || jewel.level + action.levels > TOKEN_JEWEL_MAX_LEVEL) {
        return reject("Số cấp không hợp lệ.");
      }
      const stones = tokenJewelCost(jewel.level, action.levels);
      const fee = action.levels * TOKEN_JEWEL_UP_FEE;
      if (draft.wallet.gold < fee) return reject("Không đủ tiền.");
      if (!spendTokenMaterial(draft, "jewel", stones)) return reject(lacking("jewel", stones));
      draft.wallet.gold -= fee;
      jewel.level += action.levels;
      return accept(`Bảo châu đã thăng lên cấp ${jewel.level}.`);
    }

    case "tokenShatter": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const jewel = found.token.jewels[action.slot];
      if (!jewel) return reject("Lỗ này chưa có bảo châu.");
      if (jewel.level === 1) return reject("Bảo châu cấp 1 không có Phỉ Thúy Tâm Tinh để hoàn trả.");
      if (draft.wallet.gold < TOKEN_JEWEL_FEE) return reject("Không đủ tiền.");
      const stones = tokenJewelRefund(jewel.level);
      if (!addStack(draft, "material", TOKEN_MATERIALS.jewel.itemId, stones, true)) return reject(insufficientBagSpace("materials"));
      draft.wallet.gold -= TOKEN_JEWEL_FEE;
      jewel.level = 1;
      return accept(`Bảo châu trở về cấp 1, hoàn lại ${stones} ${TOKEN_MATERIALS.jewel.name}.`);
    }

    case "tokenLearn": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const skill = TOKEN_SKILLS.get(action.skill);
      if (!skill) return reject("Kỹ năng không hợp lệ.");
      if (knowsTokenSkill(draft, skill.id)) return reject("Các hạ đã học kỹ năng này.");
      if (draft.wallet.knb < TOKEN_LEARN_KNB) return reject("Không đủ KNB.");
      draft.wallet.knb -= TOKEN_LEARN_KNB;
      draft.tokenSkills = [...draft.tokenSkills ?? [], skill.id].sort((left, right) => left - right);
      return accept(`Đã học ${skill.name}.`);
    }

    case "tokenSkill": {
      if (!context.nearTokenNpc) return reject(TOKEN_FAR);
      const found = findToken(draft, action.itemId);
      if (!found) return reject(TOKEN_MISSING);
      const skill = TOKEN_SKILLS.get(action.skill);
      if (!skill) return reject("Kỹ năng không hợp lệ.");
      if (found.grade !== 5) return reject("Chỉ Bá Vương Lệnh mới có kỹ năng bị động.");
      if (!knowsTokenSkill(draft, skill.id)) return reject("Các hạ chưa học kỹ năng này.");
      if (found.token.skill === skill.id) return reject("Lệnh Bài đang dùng kỹ năng này.");
      if (draft.wallet.gold < TOKEN_SKILL_FEE) return reject("Không đủ tiền.");
      draft.wallet.gold -= TOKEN_SKILL_FEE;
      found.token.skill = skill.id;
      return accept(`Lệnh Bài đã đổi sang ${skill.name}.`);
    }

    case "hiddenWeaponTrain": case "hiddenWeaponBreak": case "hiddenWeaponWash": case "hiddenWeaponSkill": case "hiddenWeaponQuality":
    case "hiddenWeaponRebirth": case "hiddenWeaponUpgrade": case "hiddenWeaponStar": case "hiddenWeaponCombo": case "hiddenWeaponPoison":
    case "hiddenWeaponRefine": {
      if (!context.nearHiddenWeaponNpc) return reject(HIDDEN_WEAPON_FAR);
      const item = findOwnEquipment(draft, action.itemId);
      if (!item?.hiddenWeapon) return reject(HIDDEN_WEAPON_MISSING);
      const { ok, message } = improveHiddenWeapon(draft, item, item.hiddenWeapon, action, context.random ?? Math.random);
      return ok ? accept(message) : reject(message);
    }

    case "tattooBrush": {
      if (!context.nearTattooNpc) return reject(TATTOO_FAR);
      const cost = action.count * TATTOO_BRUSH_TRADE;
      if (!Number.isInteger(action.count) || action.count < 1) return reject("Số lượng không hợp lệ.");
      if (!spendMaterial(draft, TATTOO_MATERIALS.brush3, cost)) return reject(lackingItem(TATTOO_MATERIALS.brush3, cost));
      if (!addStack(draft, "material", TATTOO_MATERIALS.brush4.itemId, action.count, false)) return reject(insufficientBagSpace("materials"));
      return accept(`Đã đổi được ${action.count} ${TATTOO_MATERIALS.brush4.name}.`);
    }

    case "tattooGrow": case "tattooFeed": case "tattooStar": case "tattooReroll": case "tattooExtend": {
      if (!context.nearTattooNpc) return reject(TATTOO_FAR);
      const item = findOwnEquipment(draft, action.itemId);
      if (!item?.tattoo) return reject(TATTOO_MISSING);
      const { ok, message } = improveTattoo(draft, item.tattoo, action, context.random ?? Math.random);
      return ok ? accept(message) : reject(message);
    }

    case "refineIdentify": case "refineAptitude": case "refineEnhance": case "refineScroll": case "refineTransfer": {
      if (action.type !== "refineIdentify" && !context.nearRefineNpc) return reject(REFINE_FAR);
      const { ok, message } = refineGear(draft, action, context.random ?? Math.random);
      return ok ? accept(message) : reject(message);
    }

    case "engravingCompose": case "engravingApply": case "engravingRaise": case "engravingRemove": case "engravingTransfer": case "engravingAdvance": case "engravingTemper":
    case "engravingRevert": case "engravingLearn": case "engravingFeature": {
      if (!context.nearEngravingNpc) return reject(ENGRAVING_FAR);
      if ("itemId" in action && ["engravingRemove", "engravingTransfer", "engravingRevert", "engravingFeature"].includes(action.type) &&
          feastHolds(Object.values(draft.equipped).find(item => item?.id === action.itemId), context.combat)) return reject(FEAST_HOLDS);
      const { ok, message } = engraveGear(draft, action);
      return ok ? accept(message) : reject(message);
    }

    case "soulCompose": case "soulSlot": case "soulLearn": case "soulForget": case "soulRaise": case "soulStone": case "soulQuick": case "soulStudy": case "soulSkillUp": case "soulReroll":
    case "soulLife": case "soulGrowth": case "soulFeed": {
      if (!context.nearSoulNpc) return reject(SOUL_FAR);
      const { ok, message } = improveSoul(draft, action, context.random ?? Math.random);
      return ok ? accept(message) : reject(message);
    }

    case "showSoul":
      if (action.look === "can") delete draft.soulLook;
      else if (action.look === "khon" || action.look === "hidden") draft.soulLook = action.look;
      else return reject("Kiểu hiển thị không hợp lệ.");
      return accept(action.look === "hidden" ? "Đã ẩn Võ Hồn trên người." : `Võ Hồn hiện theo vị ${action.look === "can" ? "Càn" : "Khôn"}.`);

    case "phantomAdvance": case "phantomRaise": case "phantomPlace": case "phantomDust": {
      if (!context.nearSoulNpc) return reject(SOUL_FAR);
      const { ok, message } = improvePhantom(draft, action, context.random ?? Math.random, context.day);
      return ok ? accept(message) : reject(message);
    }
  }
}

type Improvement = { ok: boolean; message: string };
const refuse = (message: string): Improvement => ({ ok: false, message });
const done = (message: string): Improvement => ({ ok: true, message });

/** Works on a draft, so a refusal may leave it half changed. */
function improveHiddenWeapon(draft: EquipmentState, item: EquipmentItem, weapon: HiddenWeaponData,
  action: Extract<EquipmentAction, { type: `hiddenWeapon${string}` }>, random: () => number): Improvement {
  const { wallet } = draft, material = HIDDEN_WEAPON_MATERIALS;
  const grade = hiddenWeaponGrade(item.itemId)!;
  const pay = (fee: number) => { const enough = wallet.gold >= fee; if (enough) wallet.gold -= fee; return enough; };
  switch (action.type) {
    case "hiddenWeaponTrain": {
      if (weapon.level >= HIDDEN_WEAPON_MAX_LEVEL) return refuse("Ám Khí đã tu luyện đến cấp cao nhất.");
      if (hiddenWeaponBlocked(weapon.level)) return refuse("Ám Khí đang ở bình cảnh. Hãy đột phá trước.");
      const exp = action.full ? hiddenWeaponExpToStop(weapon) : hiddenWeaponExp(weapon.level) - weapon.exp;
      if (!pay(exp * HIDDEN_WEAPON_EXP_FEE)) return refuse(NO_GOLD);
      trainHiddenWeapon(weapon, exp, random);
      return done(`Ám Khí đã tu luyện đến cấp ${weapon.level}.`);
    }
    case "hiddenWeaponBreak": {
      if (!hiddenWeaponBlocked(weapon.level)) return refuse("Ám Khí chưa đến bình cảnh.");
      if (!pay(hiddenWeaponBreakFee(weapon.level))) return refuse(NO_GOLD);
      const known = weapon.skills.filter(kind => kind !== null).length;
      breakHiddenWeapon(weapon, random);
      return done(`Đột phá thành công, Ám Khí đạt cấp ${weapon.level}` +
        (weapon.skills.filter(kind => kind !== null).length > known ? " và lĩnh ngộ kỹ năng mới." : "."));
    }
    case "hiddenWeaponWash": {
      if (!validTries(action.tries) || !Number.isInteger(action.stat) || action.stat < 0 || action.stat > 4) return refuse("Lựa chọn không hợp lệ.");
      const left = hiddenWeaponWashLimit(weapon.level) - weapon.washes;
      if (left <= 0) return refuse("Ám Khí đã dùng hết số lần tẩy điểm ở cấp này.");
      if (weapon.points[action.stat] <= 1) return refuse("Thuộc tính này không còn điểm để chuyển.");
      const count = Math.min(action.tries, left, weapon.points[action.stat] - 1);
      if (!spendMaterial(draft, material.wash, count)) return refuse(lackingItem(material.wash, count));
      if (!pay(count * HIDDEN_WEAPON_WASH_FEE)) return refuse(NO_GOLD);
      for (let index = 0; index < count; index++) {
        const others = PRIMARY_STATS.map((_, stat) => stat).filter(stat => stat !== action.stat);
        weapon.points[action.stat]--;
        weapon.points[others[randomInt(0, 3, random)]]++;
      }
      weapon.washes += count;
      return done(`Đã chuyển ${count} điểm ${STAT_LABELS[PRIMARY_STATS[action.stat]]} sang thuộc tính khác.`);
    }
    case "hiddenWeaponSkill": {
      if (weapon.skills.every(kind => kind === null)) return refuse("Ám Khí chưa lĩnh ngộ kỹ năng nào.");
      if (!spendMaterial(draft, material.skill, 1)) return refuse(lackingItem(material.skill, 1));
      if (!pay(HIDDEN_WEAPON_SKILL_FEE)) return refuse(NO_GOLD);
      weapon.skills = weapon.skills.map((kind, slot) => kind === null ? null : rollHiddenWeaponSkill(slot, random));
      return done("Ám Khí đã lĩnh ngộ lại kỹ năng.");
    }
    case "hiddenWeaponQuality": {
      if (!validTries(action.tries)) return refuse("Số lần không hợp lệ.");
      const best = hiddenWeaponQualityMax(grade), jade = action.fine ? material.fineQuality : material.quality;
      if (weapon.quality >= best) return refuse("Phẩm chất đã đạt mức cao nhất.");
      const affordable = Math.min(action.tries, materialCount(draft, jade), Math.floor(wallet.gold / HIDDEN_WEAPON_QUALITY_FEE));
      if (affordable < 1) return refuse(materialCount(draft, jade) ? NO_GOLD : lackingItem(jade, 1));
      const before = weapon.quality;
      let used = 0;
      while (used < affordable && weapon.quality < best) {
        used++;
        for (let rolls = action.fine ? HIDDEN_WEAPON_FINE_ROLLS : 1; rolls > 0; rolls--) {
          weapon.quality = Math.max(weapon.quality, rollHiddenWeaponQuality(grade, random));
        }
      }
      spendMaterial(draft, jade, used);
      pay(used * HIDDEN_WEAPON_QUALITY_FEE);
      return done(weapon.quality > before ? `Phẩm chất tăng từ ${before} lên ${weapon.quality} sau ${used} lần tẩy.`
        : `${used} lần tẩy chưa ra phẩm chất cao hơn ${before}. Phẩm chất cũ được giữ nguyên.`);
    }
    case "hiddenWeaponRebirth": {
      if (weapon.level === 1) return refuse("Ám Khí đang ở cấp 1.");
      if (!spendMaterial(draft, material.rebirth, 1)) return refuse(lackingItem(material.rebirth, 1));
      if (!pay(HIDDEN_WEAPON_REBIRTH_FEE)) return refuse(NO_GOLD);
      Object.assign(weapon, { level: 1, exp: 0, points: [1, 1, 1, 1, 1], washes: 0, skills: [null, null, null] });
      return done("Ám Khí đã về tu luyện cấp 1.");
    }
    case "hiddenWeaponUpgrade": {
      const rule = HIDDEN_WEAPON_UPGRADES[grade];
      if (!rule) return refuse(grade === 1 ? "Phi Hoàng Thạch không thể thăng cấp." : "Ám Khí đã đạt loại cao nhất.");
      const next = HIDDEN_WEAPONS[grade + 1 as HiddenWeaponGrade];
      if (weapon.level < rule.level) return refuse(`Ám Khí cần tu luyện đến cấp ${rule.level}.`);
      if (draft.character.level < next.level) return refuse(`Cần đạt cấp ${next.level} để dùng ${next.name}.`);
      if (!spendMaterial(draft, material[rule.material], rule.count)) return refuse(lackingItem(material[rule.material], rule.count));
      if (!pay(rule.fee)) return refuse(NO_GOLD);
      // The part of the quality above the lowest roll carries over.
      weapon.quality += next.quality - HIDDEN_WEAPONS[grade].quality;
      item.itemId = next.itemId;
      if (grade === 3) weapon.combo = rollHiddenWeaponCombo(random);
      return done(`Ám Khí đã luyện thành ${next.name}.`);
    }
  }
  if (grade !== 4) return refuse(KIM_SI_ONLY);
  switch (action.type) {
    case "hiddenWeaponStar": {
      if (weapon.stars >= HIDDEN_WEAPON_MAX_STARS) return refuse("Kim Sí Linh Vũ đã đạt 8 sao.");
      const { cost } = HIDDEN_WEAPON_STARS[weapon.stars];
      if (!spendMaterial(draft, material.star, cost)) return refuse(lackingItem(material.star, cost));
      if (!pay(HIDDEN_WEAPON_STAR_FEE)) return refuse(NO_GOLD);
      weapon.stars++;
      return done(`Kim Sí Linh Vũ đã lên ${weapon.stars} sao.`);
    }
    case "hiddenWeaponCombo": {
      if (!spendMaterial(draft, material.combo, 1)) return refuse(lackingItem(material.combo, 1));
      if (!pay(HIDDEN_WEAPON_SKILL_FEE)) return refuse(NO_GOLD);
      weapon.combo = rollHiddenWeaponCombo(random);
      return done("Kỹ năng Liên Kích đã đổi thuộc tính.");
    }
    case "hiddenWeaponPoison": {
      if (weapon.poison?.element === action.element) return refuse("Ám Khí đang tôi độc thuộc tính này.");
      if (!pay(HIDDEN_WEAPON_POISON_FEE)) return refuse(NO_GOLD);
      // Another element keeps what was refined.
      weapon.poison = weapon.poison ? { ...weapon.poison, element: action.element } : newHiddenWeaponPoison(action.element);
      return done(`Đã tôi độc: ${STAT_LABELS[`${action.element}Attack`]}.`);
    }
    case "hiddenWeaponRefine": {
      const { poison } = weapon, { line } = action;
      if (!poison) return refuse("Hãy tôi độc cho Kim Sí Linh Vũ trước.");
      if (!validTries(action.tries) || !Object.hasOwn(HIDDEN_WEAPON_POISON_MAX, line)) return refuse("Lựa chọn không hợp lệ.");
      if (poison[line] >= HIDDEN_WEAPON_POISON_MAX[line]) return refuse("Thuộc tính này đã đạt mức cao nhất.");
      let used = 0, gained = 0;
      while (used < action.tries && poison[line] < HIDDEN_WEAPON_POISON_MAX[line]) {
        const cost = hiddenWeaponPoisonCost(poison, line);
        if (materialCount(draft, material.poison) < cost || wallet.gold < HIDDEN_WEAPON_REFINE_FEE) break;
        spendMaterial(draft, material.poison, cost);
        pay(HIDDEN_WEAPON_REFINE_FEE);
        gained += refineHiddenWeaponPoison(poison, line, random);
        used++;
      }
      if (!used) {
        const cost = hiddenWeaponPoisonCost(poison, line);
        return refuse(materialCount(draft, material.poison) < cost ? lackingItem(material.poison, cost) : NO_GOLD);
      }
      return done(`Luyện độc ${used} lần, tăng ${gained.toLocaleString("vi-VN")} điểm.`);
    }
  }
}

function improveTattoo(draft: EquipmentState, tattoo: TattooData,
  action: Extract<EquipmentAction, { type: "tattooGrow" | "tattooFeed" | "tattooStar" | "tattooReroll" | "tattooExtend" }>, random: () => number): Improvement {
  const { wallet } = draft;
  switch (action.type) {
    case "tattooGrow": {
      if (tattoo.level >= TATTOO_MAX_LEVEL) return refuse("Long Văn đã đạt cấp cao nhất.");
      if (!Object.hasOwn(TATTOO_GROWTH, action.material) || !Number.isInteger(action.count) || action.count < 1 || action.count > TATTOO_FEED_MAX) {
        return refuse("Số lượng không hợp lệ.");
      }
      const points = TATTOO_GROWTH[action.material], material = TATTOO_MATERIALS[action.material];
      const count = Math.min(action.count, Math.ceil(tattooGrowthLeft(tattoo) / points));
      if (!spendMaterial(draft, material, count)) return refuse(lackingItem(material, count));
      growTattoo(tattoo, count * points);
      return done(`Đã dùng ${count} ${material.name}. Long Văn đang ở cấp ${tattoo.level}.`);
    }
    case "tattooFeed": {
      if (tattoo.level >= TATTOO_MAX_LEVEL) return refuse("Long Văn đã đạt cấp cao nhất.");
      const food = findBagItem(draft, action.foodId);
      if (action.foodId === action.itemId || food?.item.kind !== "equipment" || !food.item.tattoo || food.item.locked) {
        return refuse("Hãy chọn một Long Văn khác đang mở khóa trong Tay nải.");
      }
      if (food.item.sockets.some(gem => gem !== null)) return refuse("Hãy tháo bảo thạch khỏi Long Văn đó trước.");
      const { level, growth } = food.item.tattoo;
      // A tattoo gives back everything it took in, and one point for itself.
      const points = 1 + tattooGrowthLeft({ level: 1, growth: 0 }) - tattooGrowthLeft({ level, growth });
      food.slots[food.index] = null;
      growTattoo(tattoo, points);
      return done(`Long Văn nhận ${points} điểm trưởng thành, đang ở cấp ${tattoo.level}.`);
    }
    case "tattooStar": {
      if (tattoo.stars >= TATTOO_MAX_STARS) return refuse("Long Văn đã đạt 9 sao.");
      const { jade, brush, brushes = 0 } = TATTOO_STARS[tattoo.stars];
      if (wallet.gold < TATTOO_FEE) return refuse(NO_GOLD);
      if (!spendMaterial(draft, TATTOO_MATERIALS.star, jade)) return refuse(lackingItem(TATTOO_MATERIALS.star, jade));
      if (brush) {
        // A finer brush also works. The plainest ones go first.
        let left = brushes;
        for (const kind of TATTOO_BRUSHES.slice(TATTOO_BRUSHES.findIndex(entry => entry === brush))) {
          const used = Math.min(left, materialCount(draft, TATTOO_MATERIALS[kind]));
          spendMaterial(draft, TATTOO_MATERIALS[kind], used);
          left -= used;
        }
        if (left) return refuse(lackingItem(TATTOO_MATERIALS[brush], brushes));
      }
      wallet.gold -= TATTOO_FEE;
      tattoo.stars++;
      return done(`Long Văn đã lên ${tattoo.stars} sao.`);
    }
    case "tattooReroll": {
      if (wallet.gold < TATTOO_FEE) return refuse(NO_GOLD);
      if (!spendMaterial(draft, TATTOO_MATERIALS.reroll, 1)) return refuse(lackingItem(TATTOO_MATERIALS.reroll, 1));
      wallet.gold -= TATTOO_FEE;
      tattoo.lines = rollTattooLines(tattoo.level, random);
      return done(`Long Văn có ${tattoo.lines.length} thuộc tính chính mới.`);
    }
    case "tattooExtend": {
      if (!Object.hasOwn(TATTOO_EXTENDED, action.kind)) return refuse("Thuộc tính không hợp lệ.");
      const { name, elements } = TATTOO_EXTENDED[action.kind];
      if (elements !== (action.element !== null)) return refuse("Hãy chọn thuộc tính băng, hỏa, huyền hoặc độc.");
      const current = tattoo.extended[action.kind];
      const level = current && current.element === action.element ? current.level : 0;
      if (level >= TATTOO_EXTENDED_MAX) return refuse("Thuộc tính mở rộng này đã đạt cấp cao nhất.");
      const cost = tattooExtendedCost(level), material = TATTOO_MATERIALS[action.kind];
      if (wallet.gold < TATTOO_FEE) return refuse(NO_GOLD);
      if (!spendMaterial(draft, material, cost)) return refuse(lackingItem(material, cost));
      wallet.gold -= TATTOO_FEE;
      tattoo.extended[action.kind] = { element: action.element, level: level + 1 };
      return done(`${name} của Long Văn đạt cấp ${level + 1}.`);
    }
  }
}

type ActionOf<Prefix extends string> = Extract<EquipmentAction, { type: `${Prefix}${string}` }>;
const spendGold = ({ wallet }: EquipmentState, fee: number) => { const enough = wallet.gold >= fee; if (enough) wallet.gold -= fee; return enough; };
const gearOf = (allowed: typeof isPlainGear) => (draft: EquipmentState, id: string) => {
  const item = findOwnEquipment(draft, id), template = item && EQUIPMENT_TEMPLATES.get(item.itemId);
  return item && allowed(template) ? { item, template } : undefined;
};
const plainGear = gearOf(isPlainGear), refinableItem = gearOf(isRefinable);
function setEnhance(item: EquipmentItem, level: number, fails = 0) {
  if (level) item.enhance = level;
  else delete item.enhance;
  if (fails) item.enhanceFails = fails;
  else delete item.enhanceFails;
}
const samePlace = (first: EquipmentTemplate, second: EquipmentTemplate) => equipmentSlotIds(first.equipPoint)[0] === equipmentSlotIds(second.equipPoint)[0];

function refineGear(draft: EquipmentState, action: ActionOf<"refine">, random: () => number): Improvement {
  const gear = refinableItem(draft, action.itemId);
  if (!gear) return refuse(GEAR_MISSING);
  const { item, template } = gear;
  if (action.type === "refineIdentify") {
    if (!item.unidentified) return refuse(isPlainGear(template) ? "Trang bị này đã được giám định." : "Vật phẩm này không cần giám định.");
    if (!spendMaterial(draft, REFINE_MATERIALS.scroll, 1)) return refuse(lackingItem(REFINE_MATERIALS.scroll, 1));
    delete item.unidentified;
    return done(`Đã giám định ${template.name}.`);
  }
  if (item.unidentified) return refuse(UNKNOWN_GEAR);
  switch (action.type) {
    case "refineAptitude": {
      if (template.trungLau) return refuse("Trùng Lâu không có tư chất.");
      const again = !!item.aptitude;
      if (again && !spendMaterial(draft, REFINE_MATERIALS.sand, 1)) return refuse(lackingItem(REFINE_MATERIALS.sand, 1));
      if (!spendGold(draft, aptitudeFee(template.requiredLevel, again))) return refuse(NO_GOLD);
      item.aptitude = rollAptitude(!!template.artifact, random);
      return done(again ? "Đã giám định lại tư chất." : "Đã giám định tư chất.");
    }
    case "refineEnhance": {
      const before = item.enhance ?? 0;
      if (!Number.isInteger(action.tries) || action.tries < 1 || action.tries > ENHANCE_MAX_TRIES || !Number.isInteger(action.target) || action.target > ENHANCE_MAX) {
        return refuse("Lựa chọn không hợp lệ.");
      }
      if (before >= action.target) return refuse(before >= ENHANCE_MAX ? "Trang bị đã cường hóa đến cấp cao nhất." : "Hãy chọn cấp cao hơn cấp đang có.");
      let level = before, fails = item.enhanceFails ?? 0, used = 0;
      while (used < action.tries && level < action.target) {
        const { fee } = ENHANCE_STEPS[level];
        if (draft.wallet.gold < fee || !spendMaterial(draft, enhanceEssence(template.requiredLevel, level), 1)) break;
        spendGold(draft, fee);
        used++;
        if (random() * 10_000 < enhanceChance(level, fails)) [level, fails] = [level + 1, 0];
        else fails++;
      }
      const essence = enhanceEssence(template.requiredLevel, before);
      if (!used) return refuse(materialCount(draft, essence) ? NO_GOLD : lackingItem(essence, 1));
      setEnhance(item, level, fails);
      return done(`Cường hóa ${used} lần, ${template.name} ${level > before ? `từ +${before} lên +${level}` : `vẫn +${level}, tỷ lệ lần sau ${(enhanceChance(level, fails) / 100).toLocaleString("vi-VN")}%`}.`);
    }
    case "refineScroll": {
      const scroll = ENHANCE_SCROLLS.find(({ level }) => level === action.level);
      if (!scroll) return refuse("Lựa chọn không hợp lệ.");
      if ((item.enhance ?? 0) >= scroll.level) return refuse(`Trang bị phải thấp hơn +${scroll.level}.`);
      if (!spendMaterial(draft, scroll, 1)) return refuse(lackingItem(scroll, 1));
      setEnhance(item, scroll.level);
      return done(`${template.name} đã lên +${scroll.level}.`);
    }
    case "refineTransfer": {
      const target = refinableItem(draft, action.targetId);
      if (!target || target.item === item) return refuse("Hãy chọn trang bị nhận cường hóa.");
      if (target.item.unidentified) return refuse(UNKNOWN_GEAR);
      if (!samePlace(template, target.template)) return refuse("Hai trang bị phải cùng loại.");
      if (template.requiredLevel < ENHANCE_LOW_GEAR !== target.template.requiredLevel < ENHANCE_LOW_GEAR) return refuse(`Hai trang bị phải cùng dưới cấp ${ENHANCE_LOW_GEAR} hoặc cùng từ cấp ${ENHANCE_LOW_GEAR}.`);
      const level = item.enhance ?? 0;
      if (level <= (target.item.enhance ?? 0)) return refuse("Trang bị nhận phải có cấp cường hóa thấp hơn.");
      if (!spendGold(draft, enhanceTransferFee(level))) return refuse(NO_GOLD);
      setEnhance(target.item, level);
      target.item.bound ||= item.bound;
      setEnhance(item, 0);
      return done(`Đã chuyển cường hóa +${level} sang ${target.template.name}.`);
    }
  }
}

const FEAST_HOLDS = "Món ăn bí chế đang có hiệu lực nên chưa tháo được Sinh Tân.";
/** The original keeps Sinh Tân in place while the food it strengthened still works. */
function feastHolds(item: EquipmentItem | undefined, combat: CombatState | undefined) {
  return item?.engraving?.feature === 7 && !!combat?.statuses.player.some(({ status, expiresAt }) => status.group === SECRET_FOOD_GROUP && (expiresAt === null || expiresAt > combat.now));
}

function engraveGear(draft: EquipmentState, action: ActionOf<"engraving">): Improvement {
  const material = ENGRAVING_MATERIALS;
  if (draft.character.level < ENGRAVING_LEVEL) return refuse(`Cần đạt cấp ${ENGRAVING_LEVEL}.`);
  if (action.type === "engravingCompose") {
    const kind = ENGRAVINGS[action.kind], { count } = action;
    if (!kind || !Number.isInteger(count) || count < 1 || count > STACK_LIMIT) return refuse("Lựa chọn không hợp lệ.");
    const blueprint = MATERIAL_ITEMS.get(kind.blueprintId)!;
    if (!spendMaterial(draft, blueprint, count)) return refuse(lackingItem(blueprint, count));
    if (!spendMaterial(draft, material.dye, kind.dye * count)) return refuse(lackingItem(material.dye, kind.dye * count));
    if (kind.paper && !spendMaterial(draft, material.paper, kind.paper * count)) return refuse(lackingItem(material.paper, kind.paper * count));
    if (!spendGold(draft, ENGRAVING_COMPOSE_FEE * count)) return refuse(NO_GOLD);
    if (!addStack(draft, "material", engravingProductId(kind.id, 1), count, false)) return refuse(insufficientBagSpace("materials"));
    return done(`Đã hợp thành ${count} điêu văn ${kind.name} cấp 1.`);
  }
  if (action.type === "engravingLearn") {
    const feature = ENGRAVING_FEATURES[action.feature];
    if (!feature) return refuse("Đặc tính không hợp lệ.");
    const level = draft.engravingFeatures?.[feature.id] ?? 0;
    if (level >= FEATURE_MAX_LEVEL) return refuse("Đặc tính đã đạt cấp cao nhất.");
    const { books, fee, paint } = FEATURE_STEPS[level], book = MATERIAL_ITEMS.get(feature.bookId)!;
    if (!spendMaterial(draft, book, books)) return refuse(lackingItem(book, books));
    if (!spendMaterial(draft, material.featurePaint, paint)) return refuse(lackingItem(material.featurePaint, paint));
    if (!spendGold(draft, fee)) return refuse(NO_GOLD);
    draft.engravingFeatures = { ...draft.engravingFeatures, [feature.id]: level + 1 };
    return done(`Đặc tính ${feature.name} đạt cấp ${level + 1}.`);
  }
  const gear = plainGear(draft, action.itemId);
  if (!gear) return refuse(GEAR_MISSING);
  const { item, template } = gear;
  if (item.unidentified) return refuse(UNKNOWN_GEAR);
  if (action.type === "engravingApply") {
    if (item.engraving) return refuse("Trang bị này đã có điêu văn. Hãy tháo điêu văn cũ trước.");
    const product = engravingProduct(action.product);
    if (!product || !fitsEngraving(product.kind, template.equipPoint)) return refuse("Điêu văn này không khắc được vào trang bị đã chọn.");
    if (!spendMaterial(draft, { itemId: action.product }, 1)) return refuse("Không có điêu văn này trong Tay nải.");
    if (!spendMaterial(draft, material.solvent, 1)) return refuse(lackingItem(material.solvent, 1));
    item.engraving = product;
    return done(`Đã khắc ${ENGRAVINGS[product.kind].name} cấp ${product.level} vào ${template.name}.`);
  }
  const { engraving } = item;
  if (!engraving) return refuse(NO_ENGRAVING);
  switch (action.type) {
    case "engravingRaise": {
      if (engraving.level >= ENGRAVING_MAX_LEVEL) return refuse("Điêu văn đã đạt cấp cao nhất.");
      const cost = engravingRaiseCost(engraving);
      if (!spendMaterial(draft, material.silk, cost)) return refuse(lackingItem(material.silk, cost));
      engraving.level++;
      return done(`Điêu văn đã lên cấp ${engraving.level}.`);
    }
    case "engravingRemove": {
      if (engraving.advance) return refuse("Hãy hồi thoái tinh hội trước khi tháo điêu văn.");
      if (!spendMaterial(draft, material.powder, 1)) return refuse(lackingItem(material.powder, 1));
      if (!spendGold(draft, ENGRAVING_REMOVE_FEE)) return refuse(NO_GOLD);
      if (!addStack(draft, "material", engravingProductId(engraving.kind, engraving.level), 1, false)) return refuse(insufficientBagSpace("materials"));
      delete item.engraving;
      return done("Đã tháo điêu văn. Điêu văn giữ nguyên cấp trong Tay nải.");
    }
    case "engravingTransfer": {
      const target = plainGear(draft, action.targetId);
      if (!target || target.item === item) return refuse("Hãy chọn trang bị nhận điêu văn.");
      if (target.item.unidentified) return refuse(UNKNOWN_GEAR);
      if (!samePlace(template, target.template) || !fitsEngraving(engraving.kind, target.template.equipPoint)) return refuse("Hai trang bị phải cùng loại.");
      if (target.item.engraving) return refuse("Trang bị nhận đã có điêu văn.");
      if (Math.min(template.requiredLevel, target.template.requiredLevel) < ENGRAVING_TRANSFER_LEVEL) return refuse(`Cả hai trang bị cần từ cấp ${ENGRAVING_TRANSFER_LEVEL}.`);
      if (!spendGold(draft, ENGRAVING_TRANSFER_FEE)) return refuse(NO_GOLD);
      target.item.engraving = engraving;
      target.item.bound ||= item.bound;
      delete item.engraving;
      return done(`Đã chuyển điêu văn sang ${target.template.name}.`);
    }
    case "engravingAdvance": {
      if (engraving.advance) return refuse("Điêu văn này đã mở tinh hội.");
      if (engraving.level < ADVANCE_LEVEL) return refuse(`Điêu văn cần đạt cấp ${ADVANCE_LEVEL}.`);
      const tool = advanceTool(template.equipPoint)!;
      if (!spendMaterial(draft, tool, 1)) return refuse(lackingItem(tool, 1));
      if (!spendGold(draft, ADVANCE_FEE)) return refuse(NO_GOLD);
      engraving.advance = 1;
      engraving.exp = 0;
      return done("Đã mở tinh hội cho điêu văn.");
    }
  }
  if (!engraving.advance) return refuse("Hãy mở tinh hội cho điêu văn trước.");
  switch (action.type) {
    case "engravingTemper": {
      if (!Number.isInteger(action.count) || action.count < 1 || action.count > ENGRAVING_MAX_COUNT) return refuse("Số lượng không hợp lệ.");
      const left = advanceLeft(engraving);
      if (!left) return refuse(engraving.level >= ENGRAVING_MAX_LEVEL ? "Tinh hội đã đạt cấp cao nhất." : `Tinh hội đã đạt cấp ${advanceCap(engraving.level)}. Hãy nâng cấp điêu văn.`);
      const points = action.fine ? 5 : 1, silk = action.fine ? material.spiritSilk : material.silk;
      const count = Math.min(action.count, Math.ceil(left / points), materialCount(draft, silk));
      if (!count) return refuse(lackingItem(silk, 1));
      spendMaterial(draft, silk, count);
      temperEngraving(engraving, count * points);
      return done(`Đã dùng ${count} ${silk.name}. Tinh hội đang ở cấp ${engraving.advance}.`);
    }
    case "engravingRevert": {
      const { silk, knb } = advanceRefund(engraving);
      if (draft.wallet.knb < knb) return refuse("Không đủ KNB.");
      if (!addStack(draft, "material", advanceTool(template.equipPoint)!.itemId, 1, false) || (silk && !addStack(draft, "material", material.spiritSilk.itemId, silk, false))) {
        return refuse(insufficientBagSpace("materials"));
      }
      draft.wallet.knb -= knb;
      item.engraving = { kind: engraving.kind, level: engraving.level };
      return done(`Đã hồi thoái tinh hội, nhận lại ${silk} ${material.spiritSilk.name}.`);
    }
    case "engravingFeature": {
      if (action.feature === null) {
        delete engraving.feature;
        return done("Đã gỡ đặc tính khỏi điêu văn.");
      }
      if (engraving.advance < FEATURE_ADVANCE) return refuse(`Tinh hội cần đạt cấp ${FEATURE_ADVANCE}.`);
      if (!USABLE_FEATURES.some(({ id }) => id === action.feature) || !draft.engravingFeatures?.[action.feature]) return refuse("Hãy học đặc tính này trước.");
      engraving.feature = action.feature;
      return done(`Đã gắn đặc tính ${ENGRAVING_FEATURES[action.feature].name}.`);
    }
  }
}

function improveSoul(draft: EquipmentState, action: ActionOf<"soul">, random: () => number): Improvement {
  const material = SOUL_MATERIALS;
  if (action.type === "soulStone") {
    const recipe = soulComposeRecipe(action.material), source = MATERIAL_ITEMS.get(action.material);
    if (!recipe || !source || !Number.isInteger(action.count) || action.count < 1 || action.count > STACK_LIMIT) return refuse("Nguyên liệu này không hợp thành được.");
    const cost = recipe.count * action.count;
    if (!spendMaterial(draft, source, cost)) return refuse(lackingItem(source, cost));
    if (!spendGold(draft, recipe.fee * action.count)) return refuse(NO_GOLD);
    if (!addStack(draft, "material", recipe.result.itemId, action.count, false)) return refuse(insufficientBagSpace("materials"));
    return done(`Đã hợp thành ${action.count} ${recipe.result.name}.`);
  }
  if (action.type === "soulQuick") {
    const recipe = soulQuickRecipe(action.product);
    if (!recipe || !Number.isInteger(action.count) || action.count < 1 || action.count > STACK_LIMIT) return refuse("Nguyên liệu này không hợp thành được.");
    const { result, source, count, fee } = recipe;
    if (!spendMaterial(draft, source, count * action.count)) return refuse(lackingItem(source, count * action.count));
    if (!spendGold(draft, fee * action.count)) return refuse(NO_GOLD);
    if (!addStack(draft, "material", result.itemId, action.count, false)) return refuse(insufficientBagSpace("materials"));
    return done(`Đã hợp thành ${action.count} ${result.name}.`);
  }
  const item = findOwnEquipment(draft, action.itemId), soul = item?.soul;
  if (!item || !soul) return refuse(SOUL_MISSING);
  switch (action.type) {
    case "soulCompose": {
      if (soul.compose >= SOUL_MAX_COMPOSE) return refuse("Võ Hồn đã hợp thành đến cấp cao nhất.");
      const food = findBagItem(draft, action.foodId);
      if (action.foodId === action.itemId || food?.item.kind !== "equipment" || !food.item.soul || food.item.locked) return refuse("Hãy chọn một Võ Hồn khác đang mở khóa trong Tay nải.");
      if (food.item.soul.compose !== soul.compose) return refuse("Hai Võ Hồn phải cùng cấp hợp thành.");
      if (food.item.sockets.some(gem => gem !== null)) return refuse("Hãy tháo bảo thạch khỏi Võ Hồn đó trước.");
      if (!spendGold(draft, soulComposeFee(soul.compose))) return refuse(NO_GOLD);
      food.slots[food.index] = null;
      item.bound ||= food.item.bound;
      soul.compose++;
      return done(`Võ Hồn đạt cấp hợp thành ${soul.compose}.`);
    }
    case "soulSlot": {
      if (!Number.isInteger(action.tries) || action.tries < 1 || action.tries > SOUL_SLOT_MAX_TRIES) return refuse("Số lần không hợp lệ.");
      if (soul.slots >= soul.compose) return refuse(soul.compose >= SOUL_MAX_COMPOSE ? "Võ Hồn đã mở đủ ô thuộc tính." : "Hãy hợp thành Võ Hồn lên cấp cao hơn để mở thêm ô.");
      const { chance, fineChance, fee } = soulSlotStep(soul.compose), arrow = action.fine ? material.fineArrow : material.arrow, before = soul.slots;
      let used = 0;
      while (used < action.tries && soul.slots === before) {
        if (draft.wallet.gold < fee || !spendMaterial(draft, arrow, 1)) break;
        spendGold(draft, fee);
        used++;
        if (random() * 1_000 < (action.fine ? fineChance : chance)) soul.slots++;
      }
      if (!used) return refuse(materialCount(draft, arrow) ? NO_GOLD : lackingItem(arrow, 1));
      return done(soul.slots > before ? `Mở được ô thuộc tính thứ ${soul.slots} sau ${used} lần.` : `${used} lần chưa mở được ô mới.`);
    }
    case "soulLearn": {
      const line = Object.hasOwn(SOUL_LINES, action.family) ? SOUL_LINES[action.family] : undefined;
      if (!line) return refuse("Thuộc tính không hợp lệ.");
      if (soul.lines.some(({ family }) => family === action.family)) return refuse("Võ Hồn đã có thuộc tính này.");
      if (soul.lines.length >= soul.slots) return refuse("Hãy mở thêm ô thuộc tính trước.");
      if (!spendMaterial(draft, line.book, 1)) return refuse(lackingItem(line.book, 1));
      if (!spendGold(draft, SOUL_LEARN_FEE)) return refuse(NO_GOLD);
      soul.lines.push({ family: action.family, level: 1 });
      return done(`Võ Hồn đã học ${line.name}.`);
    }
    case "soulForget": case "soulRaise": {
      const index = soul.lines.findIndex(({ family }) => family === action.family), line = soul.lines[index];
      if (!line) return refuse("Võ Hồn chưa có thuộc tính này.");
      if (action.type === "soulForget") {
        if (!spendGold(draft, SOUL_FORGET_FEE)) return refuse(NO_GOLD);
        soul.lines.splice(index, 1);
        return done("Đã xóa thuộc tính mở rộng.");
      }
      if (line.level >= SOUL_LINE_MAX) return refuse("Thuộc tính này đã đạt cấp cao nhất.");
      const stone = soulStone(line.family, line.level);
      if (!spendMaterial(draft, stone, 1)) return refuse(lackingItem(stone, 1));
      if (!spendGold(draft, soulLineFee(line.level))) return refuse(NO_GOLD);
      line.level++;
      return done(`${SOUL_LINES[line.family].name} đạt cấp ${line.level}.`);
    }
    case "soulStudy": {
      const slot = soul.skills.indexOf(null);
      if (slot < 0) return refuse("Võ Hồn đã học đủ ba kỹ năng.");
      if (soul.level < SOUL_SKILL_LEVELS[slot]) return refuse(`Võ Hồn cần đạt cấp ${SOUL_SKILL_LEVELS[slot]}.`);
      if (!spendGold(draft, SOUL_STUDY_FEES[slot])) return refuse(NO_GOLD);
      const id = rollSoulSkill(slot, random);
      soul.skills[slot] = { id, level: 1 };
      return done(`Võ Hồn đã lĩnh ngộ ${soulSkill(id)!.name}.`);
    }
    case "soulSkillUp": {
      const skill = soul.skills[action.slot];
      if (!skill) return refuse("Võ Hồn chưa có kỹ năng này.");
      if (skill.level >= SOUL_SKILL_MAX) return refuse("Kỹ năng đã đạt cấp cao nhất.");
      const bead = soulBead(skill.level);
      if (!spendMaterial(draft, bead, 1)) return refuse(lackingItem(bead, 1));
      if (!spendGold(draft, soulSkillFee(skill.level))) return refuse(NO_GOLD);
      skill.level++;
      return done(`${soulSkill(skill.id)!.name} đạt cấp ${skill.level}.`);
    }
    case "soulReroll": {
      if (!soul.skills[0]) return refuse("Võ Hồn chưa có kỹ năng nào.");
      if (!spendMaterial(draft, material.reroll, 1)) return refuse(lackingItem(material.reroll, 1));
      if (!spendGold(draft, SOUL_RENEW_FEE)) return refuse(NO_GOLD);
      soul.skills = soul.skills.map((skill, slot) => skill && { id: rollSoulSkill(slot, random), level: skill.level });
      return done("Võ Hồn đã lĩnh ngộ lại kỹ năng.");
    }
    case "soulLife": {
      if (soul.life >= SOUL_MAX_LIFE) return refuse("Tuổi thọ của Võ Hồn đang đầy.");
      if (!spendMaterial(draft, material.life, 1)) return refuse(lackingItem(material.life, 1));
      if (!spendGold(draft, SOUL_RENEW_FEE)) return refuse(NO_GOLD);
      soul.life = SOUL_MAX_LIFE;
      return done("Đã hồi đầy tuổi thọ cho Võ Hồn.");
    }
    case "soulGrowth": {
      if (!validTries(action.tries)) return refuse("Số lần không hợp lệ.");
      const before = soul.growth, stone = action.fine ? material.fineGrowth : material.growth;
      let used = 0;
      while (used < action.tries && soul.growth < 900) {
        if (draft.wallet.gold < SOUL_RENEW_FEE || !spendMaterial(draft, stone, 1)) break;
        spendGold(draft, SOUL_RENEW_FEE);
        used++;
        soul.growth = Math.max(soul.growth, rollSoulGrowth(action.fine, random));
      }
      if (!used) return refuse(before >= 900 ? "Độ trưởng thành đã đạt mức cao nhất." : materialCount(draft, stone) ? NO_GOLD : lackingItem(stone, 1));
      return done(soul.growth > before ? `Độ trưởng thành tăng từ ${before} lên ${soul.growth} sau ${used} lần tẩy.` : `${used} lần tẩy chưa ra mức cao hơn ${before}. Mức cũ được giữ nguyên.`);
    }
    case "soulFeed": {
      if (!Object.hasOwn(SOUL_SHARD_EXP, action.material) || !Number.isInteger(action.count) || action.count < 1 || action.count > SOUL_FEED_MAX) return refuse("Số lượng không hợp lệ.");
      const exp = SOUL_SHARD_EXP[action.material], shard = material[action.material], left = soulExpLeft(soul, draft.character.level);
      if (!left) return refuse("Võ Hồn đã đạt cấp cao nhất.");
      const count = Math.min(action.count, Math.ceil(left / exp), materialCount(draft, shard));
      if (!count) return refuse(lackingItem(shard, 1));
      spendMaterial(draft, shard, count);
      growSoul(soul, count * exp, draft.character.level);
      return done(`Đã dùng ${count} ${shard.name}. Võ Hồn đang ở cấp ${soul.level}.`);
    }
  }
}

function improvePhantom(draft: EquipmentState, action: ActionOf<"phantom">, random: () => number, day: string | undefined): Improvement {
  if (action.type === "phantomDust") {
    const recipe = Object.hasOwn(PHANTOM_DUST_RECIPES, action.product) ? PHANTOM_DUST_RECIPES[action.product] : undefined;
    if (!recipe || !Number.isInteger(action.count) || action.count < 1 || action.count > STACK_LIMIT) return refuse("Số lượng không hợp lệ.");
    const { dust, [action.product]: result } = PHANTOM_DUST;
    if (!spendMaterial(draft, dust, recipe.count * action.count)) return refuse(lackingItem(dust, recipe.count * action.count));
    if (!spendGold(draft, recipe.fee * action.count)) return refuse(NO_GOLD);
    if (!addStack(draft, "material", result.itemId, action.count, false)) return refuse(insufficientBagSpace("materials"));
    return done(`Đã hợp thành ${action.count} ${result.name}.`);
  }
  if (draft.character.level < PHANTOM_LEVEL) return refuse(`Nhân vật cần đạt cấp ${PHANTOM_LEVEL}.`);
  const phantom = Object.hasOwn(PHANTOMS, action.phantom) ? PHANTOMS[action.phantom] : undefined;
  if (!phantom) return refuse("Huyễn Hồn không hợp lệ.");
  const data: PhantomData = draft.phantoms ??= { ranks: {} }, { id, name, shard } = phantom, rank = data.ranks[id];
  if (action.type === "phantomAdvance") {
    if (rank === undefined) {
      if (!spendMaterial(draft, shard, PHANTOM_UNLOCK.shards)) return refuse(lackingItem(shard, PHANTOM_UNLOCK.shards));
      if (!spendGold(draft, PHANTOM_UNLOCK.fee)) return refuse(NO_GOLD);
      data.ranks[id] = 0;
      return done(`Đã kích hoạt Huyễn Hồn ${name}.`);
    }
    if (rank >= PHANTOM_MAX_RANK) return refuse("Huyễn Hồn này đã đạt bậc cao nhất.");
    if (!phantomFull(rank)) return refuse("Huyễn Hồn cần đạt cấp 10 mới thăng bậc được.");
    const { count, fee } = phantomCost(id, rank);
    if (!spendMaterial(draft, shard, count)) return refuse(lackingItem(shard, count));
    if (!spendGold(draft, fee)) return refuse(NO_GOLD);
    data.ranks[id] = rank + 1;
    return done(`${name} đã thăng lên bậc ${phantomGrade(rank + 1)}.`);
  }
  if (rank === undefined) return refuse("Hãy kích hoạt Huyễn Hồn này trước.");
  if (action.type === "phantomPlace") {
    if (data.can === id) delete data.can;
    if (data.khon === id) delete data.khon;
    if (action.side === null) return done(`Đã gỡ ${name}.`);
    if (action.side !== "can" && action.side !== "khon") return refuse("Vị trí không hợp lệ.");
    data[action.side] = id;
    return done(`Đã đặt ${name} vào vị ${action.side === "can" ? "Càn" : "Khôn"}.`);
  }
  if (!day || !Number.isInteger(action.tries) || action.tries < 1 || action.tries > PHANTOM_DAILY_TRIES) return refuse("Số lần không hợp lệ.");
  if (phantomFull(rank)) return refuse(rank >= PHANTOM_MAX_RANK ? "Huyễn Hồn này đã đạt cấp cao nhất." : "Huyễn Hồn đã đạt cấp 10. Hãy thăng bậc.");
  let { tries, wins } = phantomToday(data, day), now = rank, used = 0;
  if (tries >= PHANTOM_DAILY_TRIES) return refuse(`Hôm nay đã nâng cấp đủ ${PHANTOM_DAILY_TRIES} lần. Hãy quay lại vào ngày mai.`);
  const { material, count, fee } = phantomCost(id, rank);
  while (used < action.tries && tries < PHANTOM_DAILY_TRIES && !phantomFull(now)) {
    const cost = phantomCost(id, now);
    if (draft.wallet.gold < cost.fee || !spendMaterial(draft, cost.material, cost.count)) break;
    spendGold(draft, cost.fee);
    used++;
    tries++;
    if (random() * 100 < phantomChance(wins)) {
      wins++;
      now++;
    }
  }
  if (!used) return refuse(draft.wallet.gold < fee ? NO_GOLD : lackingItem(material, count));
  data.ranks[id] = now;
  Object.assign(data, { day, tries, wins });
  return done(now > rank ? `${name} đạt cấp ${phantomLevel(now)} sau ${used} lần nâng.` : `${used} lần nâng chưa thành công.`);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validateSavedItem(value: unknown): value is BagItem {
  if (!value || typeof value !== "object") return false;
  const item = value as BagItem;
  if (typeof item.id !== "string" || !/^item-[1-9]\d*$/.test(item.id) || typeof item.bound !== "boolean" ||
    typeof item.locked !== "boolean" || !isCount(item.itemId)) return false;
  if (item.kind === "gem" || item.kind === "material") {
    const catalog = item.kind === "gem" ? GEM_ITEMS : MATERIAL_ITEMS;
    return catalog.has(item.itemId) && isCount(item.quantity) && item.quantity > 0 && item.quantity <= stackLimit(item.kind, item.itemId);
  }
  if (item.kind === "loot") {
    if (item.itemId === PET_FOOD.itemId) {
      return item.denomination === undefined && item.quantity === 1 && isCount(item.remaining) &&
        item.remaining > 0 && item.remaining <= PET_FOOD.charges;
    }
    return validLootDenomination(item.itemId, item.denomination) &&
      item.remaining === undefined && isCount(item.quantity) && item.quantity > 0 &&
      item.quantity <= stackLimit("loot", item.itemId);
  }
  if (item.kind === "medicine") {
    const definition = npcMedicine(item.itemId);
    return !!definition && item.denomination === undefined && isCount(item.quantity) &&
      item.quantity > 0 && item.quantity <= definition.maxStack;
  }
  if (item.kind === "recovery") {
    const definition = RECOVERY_ITEMS.get(item.itemId);
    return !!definition && item.quantity === 1 && isCount(item.remaining) && item.remaining > 0 && item.remaining <= definition.capacity;
  }
  if (item.kind === "voucher") {
    return item.itemId === AUTO_RONG_VIET_VOUCHER_ID && item.bound && item.quantity === 1 &&
      isAutoRongVietVoucherSerial(item.voucherSerial) && (item.zaloLast4 === undefined ||
        (typeof item.zaloLast4 === "string" && /^\d{4}$/.test(item.zaloLast4)));
  }
  if (item.kind !== "equipment" ||
    !Array.isArray(item.affixes) || !Array.isArray(item.sockets)) return false;

  const template = EQUIPMENT_TEMPLATES.get(item.itemId);
  if (!template) return false;
  if (growsAlone(template) && (item.stars !== 9 || item.affixes.length > 0 || item.sockets.length !== 4)) return false;
  if (template.token ? !validToken(item.token, tokenGrade(item.itemId)!) : item.token !== undefined) return false;
  if (template.hiddenWeapon ? !validHiddenWeapon(item.hiddenWeapon, hiddenWeaponGrade(item.itemId)!) : item.hiddenWeapon !== undefined) return false;
  if (template.tattoo ? !validTattoo(item.tattoo) : item.tattoo !== undefined) return false;
  if (template.soul ? !validSoul(item.soul) : item.soul !== undefined) return false;
  if (isRefinable(template)) {
    if (item.aptitude !== undefined && (template.trungLau || !validAptitude(item.aptitude, !!template.artifact))) return false;
    if (item.enhance !== undefined && !validEnhance(item.enhance)) return false;
    if (item.enhanceFails !== undefined && !validEnhanceFails(item.enhanceFails, item.enhance)) return false;
  } else if (item.aptitude !== undefined || item.enhance !== undefined || item.enhanceFails !== undefined) return false;
  if (isPlainGear(template)) {
    if (item.unidentified !== undefined && item.unidentified !== true) return false;
    if (item.engraving !== undefined && !validEngraving(item.engraving, template.equipPoint)) return false;
    if (item.unidentified && (item.aptitude || item.enhance || item.enhanceFails || item.engraving)) return false;
  } else if (item.unidentified !== undefined || item.engraving !== undefined) return false;
  const affixes = new Set<string>();
  if (template.fixedStats) {
    const fixed = template.fixedStats;
    if (item.stars !== 9 || item.affixes.length !== Object.keys(fixed).length) return false;
    for (const affix of item.affixes) {
      if (!affix || !Object.hasOwn(fixed, affix.stat) || affixes.has(affix.stat)) return false;
      if (fixed[affix.stat] !== affix.value && !legacyWeaponSkinStat(item.itemId, affix)) return false;
      affixes.add(affix.stat);
    }
    return item.sockets.length === 0 || (item.sockets.length === 4 && item.sockets.every(gem => gem === null));
  } else if (!growsAlone(template)) {
    const stars = item.stars;
    if (item.sockets.length !== 4 || !STAR_VALUES.includes(stars) ||
      (stars >= 9 && !NINE_STAR_EQUIPMENT_IDS.has(item.itemId))) return false;
    const [min, max] = attributeCountLimits(template, stars);
    // Level 102 artifacts had one line fewer before they could roll the percentage of health.
    const fewest = template.rollOptions.maxHpPercent ? min - 1 : min;
    if (item.affixes.length < fewest || item.affixes.length > max) return false;
    for (const affix of item.affixes) {
      if (!affix || typeof affix.stat !== "string" || !Object.hasOwn(template.rollOptions, affix.stat) ||
        affixes.has(affix.stat)) return false;
      const [low, high] = attributeLimits(template, affix.stat, stars);
      if (!isCount(affix.value) || affix.value < low || affix.value > high) return false;
      affixes.add(affix.stat);
    }
  }

  const gemFamilies = new Set<string>();
  for (const [index, gemId] of item.sockets.entries()) {
    if (gemId === null) continue;
    if (!canEquipGem(template.equipPoint, gemId)) return false;
    const family = GEM_ITEMS.get(gemId)!.family;
    // Existing demo saves may have allowed a duplicate in socket 4.
    if (index < 3 && gemFamilies.has(family)) return false;
    gemFamilies.add(family);
  }
  return true;
}

function validateSavedState(data: unknown): data is EquipmentState {
  if (!data || typeof data !== "object") return false;
  const state = data as EquipmentState;
  if (state.version !== 1 || !isCount(state.revision) || !isCount(state.nextId) || state.nextId < 1 ||
    !state.character || !state.wallet || !state.bag || !state.equipped || Array.isArray(state.equipped) ||
    typeof state.equipped !== "object" || typeof state.character.name !== "string" ||
    typeof state.character.school !== "string") return false;

  const characterStats = ["level", "hp", "mp", "rage", "maxRage", "unspentPoints"] as const;
  for (const key of characterStats) if (!isCount(state.character[key])) return false;
  if (state.character.allocatedPoints !== undefined) {
    const allocated = allocationTotal(state.character.allocatedPoints);
    if (allocated === undefined || allocated + state.character.unspentPoints !== potentialAtLevel(state.character.level)) return false;
  }
  for (const key of ["knb", "gold"] as const) if (!isCount(state.wallet[key])) return false;
  if (state.wallet.jiaozi !== undefined && !isCount(state.wallet.jiaozi)) return false;

  if (state.tokenSkills !== undefined && (!Array.isArray(state.tokenSkills) || new Set(state.tokenSkills).size !== state.tokenSkills.length ||
    !state.tokenSkills.every(skill => skill > TOKEN_FREE_SKILLS && TOKEN_SKILLS.has(skill)))) return false;

  if (state.engravingFeatures !== undefined && !validFeatures(state.engravingFeatures)) return false;
  if (state.phantoms !== undefined && !validPhantoms(state.phantoms)) return false;
  if (state.soulLook !== undefined && state.soulLook !== "khon" && state.soulLook !== "hidden") return false;

  const instanceIds = new Set<string>();
  function addToIds(item: BagItem) {
    const sequence = Number(item.id.slice(5));
    if (!isCount(sequence) || sequence >= state.nextId || instanceIds.has(item.id)) return false;
    instanceIds.add(item.id);
    return true;
  }
  for (const tab of BAG_TABS) {
    const slots = state.bag[tab];
    if (!Array.isArray(slots) || (slots.length !== BAG_SIZES[tab] && !(tab === "materials" && slots.length === OLD_MATERIAL_SLOTS))) return false;
    for (const value of slots) {
      if (value === null) continue;
      if (!validateSavedItem(value) || !addToIds(value)) return false;
      const itemTab = itemBagTab(value.kind, value.itemId);
      if (tab !== itemTab && !(tab === "materials" && value.kind === "loot" && itemTab === "items")) return false;
    }
  }
  for (const [key, item] of Object.entries(state.equipped)) {
    const point = Number(key);
    if (String(point) !== key || !validateSavedItem(item) || item.kind !== "equipment" ||
      item.unidentified || item.locked || !addToIds(item)) return false;
    const template = EQUIPMENT_TEMPLATES.get(item.itemId)!;
    if (!equipmentSlotIds(template.equipPoint).includes(point) || state.character.level < template.requiredLevel) return false;
  }
  if (state.npcShopBuyback !== undefined) {
    if (!Array.isArray(state.npcShopBuyback) || state.npcShopBuyback.length > NPC_SHOP_BUYBACK_SLOTS) return false;
    for (const sale of state.npcShopBuyback) {
      if (!sale || typeof sale.saleId !== "string" || !/^item-[1-9]\d*$/.test(sale.saleId) ||
        !validateSavedItem(sale.item) || !addToIds(sale.item) ||
        !isCount(sale.price) || sale.price <= 0 || !npcShopSellPrice(sale.item)) return false;
      const sequence = Number(sale.saleId.slice(5));
      if (!isCount(sequence) || sequence >= state.nextId || instanceIds.has(sale.saleId)) return false;
      instanceIds.add(sale.saleId);
    }
  }
  return true;
}

function legacyWeaponSkinStat(itemId: number, { stat, value }: { stat: string; value: number }) {
  return ((stat === "maxHp" && value === -18_000) || (stat === "vitality" && value === -200)) &&
    shopAppearance(itemId)?.category === "weaponSkin";
}

export function upgradeWeaponSkinStats(state: EquipmentState) {
  const items = [...state.bag.items, ...Object.values(state.equipped), ...(state.npcShopBuyback ?? []).map(sale => sale.item)];
  let changed = false;
  for (const item of items) {
    if (item?.kind !== "equipment") continue;
    for (const affix of item.affixes) {
      if (!legacyWeaponSkinStat(item.itemId, affix)) continue;
      affix.value = -affix.value;
      changed = true;
    }
  }
  if (changed) state.revision++;
  return changed;
}

/** Brings a character saved below the level cap up to it. Points already spent stay where they are. */
export function raiseCharacterLevel(state: EquipmentState) {
  const { character } = state;
  if (character.level >= CHARACTER_LEVEL) return false;
  character.unspentPoints = potentialAtLevel(CHARACTER_LEVEL) - (allocationTotal(character.allocatedPoints ?? {}) ?? 0);
  character.level = CHARACTER_LEVEL;
  state.revision++;
  return true;
}

export function restoreEquipmentState(raw: string | null): EquipmentState {
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (validateSavedState(value)) {
        upgradeWeaponSkinStats(value);
        while (value.bag.materials.length < BAG_SIZES.materials) value.bag.materials.push(null);
        moveSavedLoot(value.bag);
        for (const item of [...value.bag.items, ...Object.values(value.equipped)]) {
          if (item?.kind === "equipment" && shopAppearance(item.itemId)) item.sockets = [];
        }
        const { name, level, school, hp, mp, rage, maxRage, allocatedPoints } = value.character;
        const { knb, gold, jiaozi } = value.wallet;
        const unspentPoints = allocatedPoints === undefined ? potentialAtLevel(level) : value.character.unspentPoints;
        return { ...value, character: { name, level, school, hp, mp, rage, maxRage, unspentPoints,
          allocatedPoints: allocatedPoints ?? {} }, wallet: { knb, gold, ...(jiaozi === undefined ? {} : { jiaozi }) } };
      }
    } catch {
      // Unreadable or outdated saves can start with the demo inventory again.
    }
  }
  return initialEquipmentState();
}

