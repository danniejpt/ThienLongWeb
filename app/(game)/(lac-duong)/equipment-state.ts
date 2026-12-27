import equipmentCatalog from "../../../research/lac-duong-equipment/equipment-8x.json";
import highLevelCatalog from "../../../research/lac-duong-equipment/equipment-11x.json";
import gemCatalog from "../../../research/lac-duong-equipment/gem-catalog.json";
import gemComposeClient from "./gem-compose-client.json";
import { AUTO_RONG_VIET_VOUCHER_ID, AUTO_RONG_VIET_VOUCHER_NAME, AUTO_RONG_VIET_VOUCHER_PENDING,
  isAutoRongVietVoucherSerial, type AutoRongVietVoucherSerial } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import { HOA_DANG_DAILY_COUNT, HOA_DANG_ITEM, HOA_DANG_ITEMS, HOA_DANG_PROTECTION, HOA_DANG_PROTECTION_PRICE,
  isHoaDangItem, type HoaDangDrop, type HoaDangItemId } from "@/lib/hoa-dang";
import { schoolAttributeRates } from "@/lib/lac-duong-combat/catalog";
import { EQUIPMENT_EFFECTS } from "@/lib/lac-duong-combat/equipment-effects";
import type { CombatState } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS, recoveryItemBlocker } from "@/lib/lac-duong-combat/recovery-items";
import { SONGSHAN_CHARM, SONGSHAN_GOLD, SONGSHAN_KNB, type BossEquipmentDrop, type SongshanLootItem } from "@/lib/lac-duong-combat/songshan";
import { PET_FOOD, PET_SHOP_ITEMS } from "@/lib/lac-duong-pets/catalog";
import { medicineBlocker, npcMedicine, npcResalePrice, NPC_SHOP_BUYBACK_SLOTS, NPC_SHOP_MAX_PURCHASE } from "@/lib/npc-pharmacy";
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
  level: number;
  service: "socket" | "remove";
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
) & { expectedRevision?: number };

export type ShopOffer = {
  id: string;
  itemId: number;
  kind: Exclude<BagItem["kind"], "voucher" | "medicine">;
  category?: ShopAppearanceCategory | "petEgg" | "petSkill" | "petChest";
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
export const BAG_SIZES: Record<BagTab, number> = { items: 45, materials: 45, quest: 10 };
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
]);
const LEVEL_8X_EQUIPMENT = [...EQUIPMENT_TEMPLATES.values()].filter(template =>
  !template.fixedStats && template.requiredLevel >= 80 && template.requiredLevel <= 89);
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
export const MATERIAL_ITEMS: ReadonlyMap<number, Material> = new Map(
  Object.values(gemCatalog.socketMaterials).flatMap<[number, Material]>(item => {
    if (item.itemId === INSERT_CHARM) return [[item.itemId, { ...item, service: "socket", level: 0 }]];
    const level = item.itemId - FIRST_REMOVE_CHARM + 1;
    if (level < 1 || level > 9) return [];
    return [[item.itemId, { ...item, service: "remove", level }]];
  }),
);
export const STAT_LABELS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(equipmentCatalog.attributeDefinitions).map(([key, value]) => [key, value.label])),
  iceResistanceReduction: "Giảm kháng băng",
  fireResistanceReduction: "Giảm kháng hỏa",
  mysticResistanceReduction: "Giảm kháng huyền",
  poisonResistanceReduction: "Giảm kháng độc",
  maxHpPercent: "Giới hạn huyết",
};
const ALLOWED_GEM_TYPES: Readonly<Record<number, number[]>> = gemCatalog.uiGemTypesByEquipPoint;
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
    .filter(item => !item.fixedStats && (item.equipPoint !== 0 || item.artifact) && !BOSS_ONLY_EQUIPMENT.includes(item))
    .map(item => ({
      id: "knb-" + item.itemId, itemId: item.itemId, name: item.name, icon: item.icon,
      price: 350, kind: "equipment" as const, level: item.requiredLevel,
    })),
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
  ...Array.from(MATERIAL_ITEMS.values(), material => ({
    id: "knb-" + material.itemId, itemId: material.itemId, name: material.name, icon: material.icon,
    price: material.service === "socket" ? 16 : REMOVE_PRICES[material.level],
    kind: "material" as const, level: material.level,
  })),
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

export function getCharacterStats(state: EquipmentState, schoolId?: number | null): Stats {
  const totals = Object.fromEntries(Object.keys(STAT_LABELS).map(stat => [stat, 0]));
  Object.assign(totals, BASE_STATS);
  const primaryBonuses: Stats = { ...state.character.allocatedPoints };
  collectStats(totals, primaryBonuses);
  const mastery = schoolId == null ? undefined : SCHOOL_MASTERY[schoolId];

  for (const [slot, equipment] of Object.entries(state.equipped)) {
    if (!equipment) continue;
    const template = EQUIPMENT_TEMPLATES.get(equipment.itemId);
    const itemStats: Stats = {};
    for (const [stat, value] of Object.entries(template?.baseStats ?? {})) {
      itemStats[stat] = equipmentStatValue(value, equipment.stars);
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
    collectStats(totals, itemStats);
    totals.maxHpPercent += EQUIPMENT_EFFECTS[equipment.itemId]?.maxHpPercent ?? 0;
    if (template?.fixedStats) collectStats(primaryBonuses, itemStats);
  }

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

  totals.combatPower = Math.round(
    (totals.maxHp + totals.maxMp) / 20 + totals.externalAttack + totals.internalAttack +
    totals.externalDefense + totals.internalDefense + totals.accuracy + totals.evasion +
    (totals.criticalAttack + totals.criticalDefense) * 30 +
    (totals.iceAttack + totals.fireAttack + totals.mysticAttack + totals.poisonAttack) * 6 +
    (totals.iceResistance + totals.fireResistance + totals.mysticResistance + totals.poisonResistance) * 4 +
    (totals.iceResistanceReduction + totals.fireResistanceReduction +
      totals.mysticResistanceReduction + totals.poisonResistanceReduction) * 4 +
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

const gemsAtLevel = (level: 8 | 9) => [...GEM_ITEMS.values()].filter(gem =>
  gem.catalogVariant === "standard" && gem.level === level && (gem.secondaryLevel ?? level) === level);
const HIGH_LEVEL_GEMS = { 8: gemsAtLevel(8), 9: gemsAtLevel(9) };

/** Chances, in percent, that the player who holds the claim on a boss also gets an 11x item, a level 102 artifact or a Trùng Lâu treasure. */
export const BOSS_11X_DROP_PERCENT = 10;
export const BOSS_ARTIFACT_DROP_PERCENT = 3;
export const BOSS_TRUNG_LAU_DROP_PERCENT = 1;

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
  return items;
}

export function bossEquipmentItem(item: BossEquipmentDrop, id: string): EquipmentItem {
  return { kind: "equipment", id, itemId: item.itemId, bound: false, locked: false, stars: 10,
    affixes: item.affixes.map(affix => ({ ...affix })), sockets: [null, null, null, null] };
}

export function describeLootDrop(item: HoaDangDrop, id: string) {
  const { itemId } = item;
  const denomination = "goldValue" in item ? item.goldValue : "knbValue" in item ? item.knbValue : undefined;
  const equipment = "affixes" in item ? bossEquipmentItem(item, id) : undefined;
  const kind: BagItem["kind"] = equipment ? "equipment" : "kind" in item ? item.kind : "voucherSerial" in item ? "voucher" : "loot";
  const name = equipment ? getBagItemName(equipment) + " (10 sao)" : kind === "gem" ? GEM_ITEMS.get(itemId)?.name ?? "Bảo thạch"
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

type RecoveryEffect = { itemId: number; amount: number };
type ActionOutcome = { state: EquipmentState; ok: boolean; message: string; recovery?: RecoveryEffect; medicineId?: number;
  voucherContact?: { serial: AutoRongVietVoucherSerial; zaloPhone: string } };

export function applyEquipmentAction(
  state: EquipmentState,
  action: EquipmentAction,
  context: { nearGemNpc?: boolean; nearHealer?: boolean; nearPharmacy?: boolean;
    random?: () => number; combat?: CombatState; schoolId?: number | null } = {},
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
      if (!item || !Number.isInteger(action.quantity) || action.quantity < 1 || action.quantity > NPC_SHOP_MAX_PURCHASE) {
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
      if (!offer || !Number.isInteger(quantity) || quantity < 1 || quantity > STACK_LIMIT) {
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
      if (draft.character.level < template.requiredLevel) return reject("Chưa đủ cấp để mặc trang bị này.");
      const compatible = equipmentSlotIds(template.equipPoint);
      const slot = action.slot ?? (compatible.find(point => !draft.equipped[point]) ?? compatible[0]);
      if (!compatible.includes(slot)) return reject("Trang bị này không vừa khe đã chọn.");
      found.slots[found.index] = draft.equipped[slot] ?? null;
      draft.equipped[slot] = found.item;
      return accept((template.equipPoint === MOUNT_SLOT ? "Đã trang bị " : "Đã mặc ") + template.name + ".");
    }

    case "unequip": {
      const equipment = draft.equipped[action.slot];
      if (!equipment) return reject("Khe trang bị đang trống.");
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
  }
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
    return catalog.has(item.itemId) && isCount(item.quantity) && item.quantity > 0 && item.quantity <= STACK_LIMIT;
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
  } else {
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

  const instanceIds = new Set<string>();
  function addToIds(item: BagItem) {
    const sequence = Number(item.id.slice(5));
    if (!isCount(sequence) || sequence >= state.nextId || instanceIds.has(item.id)) return false;
    instanceIds.add(item.id);
    return true;
  }
  for (const tab of BAG_TABS) {
    const slots = state.bag[tab];
    if (!Array.isArray(slots) || slots.length !== BAG_SIZES[tab]) return false;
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
      item.locked || !addToIds(item)) return false;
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

