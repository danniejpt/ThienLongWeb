import type { AutoRongVietSettings } from "../../app/(game)/(lac-duong)/auto-rong-viet";
import type { EquipmentAction, EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { PHOENIX_GATES } from "../../app/(game)/(lac-duong)/phoenix-map";
import type { WeaponShowcase } from "../../app/(game)/(lac-duong)/weapon-showcase";
import { isMobRecipient, isPeerRecipient, isPetRecipient, SHORTCUT_KEYS, type CombatMobTarget, type CombatState, type ArenaPoint, type MobRecipient, type PeerRecipient, type PetRecipient, type Recipient,
  type ShortcutSlots } from "../lac-duong-combat/model";
import { TATTOO_FEED_MAX } from "../lac-duong-combat/dragon-tattoo";
import { ENGRAVING_MAX_COUNT } from "../lac-duong-combat/engraving";
import { SOUL_FEED_MAX, SOUL_SLOT_MAX_TRIES } from "../lac-duong-combat/martial-soul";
import { PHANTOM_DAILY_TRIES } from "../lac-duong-combat/phantom-soul";
import { ENHANCE_MAX, ENHANCE_MAX_TRIES } from "../lac-duong-combat/refinement";
import { HIDDEN_WEAPON_MAX_TRIES } from "../lac-duong-combat/hidden-weapon";
import { TOKEN_JEWEL_MAX_LEVEL, TOKEN_MATERIAL_STACK, TOKEN_MAX_TRIES } from "../lac-duong-combat/command-token";
import type { DuelView } from "./duel";
import { isGuildId, type GuildId, type WarIntent, type WarView } from "./guilds";
import type { TongLieuIntent, TongLieuView } from "./tonglieu";
import type { PhoenixIntent, PhoenixView } from "./phoenix";
import type { MobCombatActions } from "../lac-duong-combat/engine";
import type { SongshanBag, SongshanMob } from "../lac-duong-combat/songshan";
import type { FighterCorpse, ThienTuGuardPhase, ThienTuPhase, ThienTuVictory } from "../lac-duong-combat/thien-tu";
import { isChatChannel, isChatText, type ChatRequest, type WorldChat } from "./chat";
import type { WorldPet, WorldPetMotion, WorldPresence, WorldPresenceMotion } from "./presence";
import type { PetInspection, PetRoster } from "../lac-duong-pets";
import type { HoaDangIntent, HoaDangPlayerStatus, HoaDangPlayerView } from "../hoa-dang";
import type { LuoyangAppearance } from "../luoyang-character";
import type { AppearanceServiceChoice } from "../luoyang-appearance-services";
import { NPC_SHOP_MAX_PURCHASE, NPC_PHARMACY_STOCK } from "../npc-pharmacy";

export const GAME_PROTOCOL_VERSION = 9;
// This revision is checked when the web page requests a game ticket.
export const GAME_PAGE_REVISION_HEADER = "X-LD-Game-Page";
export const GAME_PAGE_REVISION = "7";
export const SNAPSHOT_DELTA_VERSION = 1;
export const SNAPSHOT_RESYNC_VERSION = 1;
export const REALTIME_UPDATES_VERSION = 1;
export const MOB_MOTION_VERSION = 1;
export const PET_MOTION_VERSION = 1;
export const MOB_MOTION_SCALE = 100;
export const ROUTE_HINT_VERSION = 1;
export const MAX_ROUTE_HINT_POINTS = 12;
export const SESSION_REPLACED_MESSAGE = "Tài khoản của bạn đã được đăng nhập từ một phiên khác.";
export const MAX_GAME_MESSAGE_BYTES = 4096;
export const MOVE_INPUT_REFRESH_MS = 300;
export const PATH_REQUEST_INTERVAL_MS = 220;
export const PET_INSPECT_RANGE = 72;
export const isCommandId = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);

export type EquipmentIntent = Exclude<EquipmentAction, { type: "pickupLoot" | "treatAtHealer" | "grantHoaDang" | "consumeHoaDang" | "grantSet" }> |
  { type: "treatAtHealer"; expectedRevision?: number };
export type PetIntent =
  | { type: "hatch"; itemId: string }
  | { type: "summon"; petId: string }
  | { type: "recall"; petId: string }
  | { type: "release"; petId: string }
  | { type: "checkGrowth"; petId: string }
  | { type: "reset"; petId: string; itemId: string }
  | { type: "rename"; petId: string; name: string }
  | { type: "feed" | "play"; petId: string; itemId?: string }
  | { type: "learn"; petId: string; itemId: string }
  | { type: "allocate"; petId: string; points: Partial<Record<"strength" | "spirit" | "vitality" | "willpower" | "agility", number>> }
  | { type: "inspect"; target: PetRecipient }
  | { type: "cast"; petId: string; skillId: number; ground?: ArenaPoint };
export type DuelIntent =
  | { type: "challenge"; target: PeerRecipient }
  | { type: "answer"; from: PeerRecipient; accept: boolean }
  | { type: "leave" };
export type GameAction =
  | { type: "duel"; intent: DuelIntent }
  | { type: "war"; intent: WarIntent }
  | { type: "tonglieu"; intent: TongLieuIntent }
  | { type: "phoenix"; intent: PhoenixIntent }
  | { type: "starterSet" }
  | { type: "move"; direction: ArenaPoint; renew?: boolean }
  | { type: "goTo"; point: ArenaPoint; hint?: ArenaPoint[] }
  | { type: "select"; target: Recipient | null }
  | { type: "cast"; skillId: number; ground?: ArenaPoint }
  | { type: "leap"; point: ArenaPoint }
  | { type: "jump" }
  | { type: "attack"; target: Recipient }
  | { type: "cancel" }
  | { type: "cancelBuff"; instanceId: number }
  | { type: "mount" }
  | { type: "outfitVisibility"; visible: boolean }
  | { type: "portal"; destination: GameMapId }
  | { type: "joinSchool"; schoolId: number }
  | { type: "setShortcuts"; schoolId: number | null; slots: ShortcutSlots }
  | { type: "practiceTarget"; role: "opponent" | "ally" | null }
  | { type: "practiceAction"; command: "channel" | "trap" }
  | { type: "challenge" }
  | { type: "confirmThienTuVictory" }
  | { type: "rebirth" }
  | { type: "equipment"; intent: EquipmentIntent }
  | { type: "changeAppearance"; choice: AppearanceServiceChoice }
  | { type: "pickUp"; lootId: string; all?: boolean }
  | { type: "hoaDang"; intent: HoaDangIntent }
  | { type: "pet"; intent: PetIntent }
  | { type: "autoSettings"; settings: AutoRongVietSettings };

export type ActionEnvelope = { type: "action"; seq: number; id?: string; action: GameAction };
export type ClientGameMessage =
  | { type: "authenticate"; ticket: string; version: number; mapVersion: string; snapshotDelta?: typeof SNAPSHOT_DELTA_VERSION;
      snapshotResync?: typeof SNAPSHOT_RESYNC_VERSION; realtimeUpdates?: typeof REALTIME_UPDATES_VERSION;
      routeHints?: typeof ROUTE_HINT_VERSION; mobMotion?: typeof MOB_MOTION_VERSION; petMotion?: typeof PET_MOTION_VERSION }
  | { type: "heartbeat" }
  | { type: "resync" }
  | { type: "chat"; seq: number; chat: ChatRequest }
  | ActionEnvelope;

export type BossPresentation = {
  phase: ThienTuPhase;
  victory?: ThienTuVictory;
  guards: ThienTuGuardPhase;
  retainersActive: boolean;
  actions: Partial<Record<MobRecipient, Pick<MobCombatActions, "now" | "flight" | "cast" | "recoveryUntil" | "traps">>>;
  positions?: Partial<Record<MobRecipient, ArenaPoint>>;
  corpses?: Partial<Record<MobRecipient, FighterCorpse>>;
};

export type WorldView = {
  type: "snapshot";
  hoaDang?: HoaDangPlayerStatus;
  snapshotId?: number;
  serverTime: number;
  revision: number;
  map: GameMapId;
  position: ArenaPoint;
  heading: number;
  challenging: boolean;
  duel?: DuelView;
  war?: WarView;
  tonglieu?: TongLieuView;
  phoenix?: PhoenixView;
  guild?: GuildId;
  /** The free set has been handed out. */
  starterSet?: true;
  fightingBachLamHy?: boolean;
  walkGoal?: ArenaPoint | null;
  combat: CombatState;
  shortcuts?: Record<number, ShortcutSlots>;
  equipment?: EquipmentState;
  pets?: PetRoster;
  activePet?: WorldPet;
  weaponShowcase?: WeaponShowcase;
  appearance?: LuoyangAppearance;
  boss: BossPresentation;
  mobs: SongshanMob[];
  bags: SongshanBag[];
  bachLamHyMap?: GameMapId;
};

export type SnapshotFieldsDelta<T> = { set?: Partial<T>; unset?: (keyof T)[] };
export type SnapshotEntitiesDelta<T extends { id: string }> = {
  order?: T["id"][];
  add?: T[];
  change?: [T["id"], SnapshotFieldsDelta<Omit<T, "id">>][];
};
export type SnapshotViewFields = Omit<WorldView, "type" | "snapshotId" | "serverTime" | "revision" | "map" | "combat" | "mobs">;
export type SnapshotCombatFields = Omit<CombatState, "mobs">;
export type WorldSnapshotDelta = {
  type: "snapshot-delta";
  snapshotId: number;
  baseSnapshotId: number;
  serverTime: number;
  revision: number;
  fields?: SnapshotFieldsDelta<SnapshotViewFields>;
  combat?: SnapshotFieldsDelta<SnapshotCombatFields>;
  combatMobs?: SnapshotEntitiesDelta<CombatMobTarget> | null;
  mobs?: SnapshotEntitiesDelta<SongshanMob>;
};

export type MobMotion<Id extends string | number = string> =
  [id: Id, x: number, z: number, heading: number, phase?: SongshanMob["phase"], phaseAt?: number];

export type WorldMotion = Pick<WorldView, "serverTime" | "map" | "position" | "heading" | "walkGoal"> & {
  type: "motion";
  mobs?: MobMotion[];
  mobMotion?: { snapshotId: number; moves: MobMotion<number>[] };
  fighters?: Partial<Record<MobRecipient, ArenaPoint>>;
  pet?: WorldPetMotion;
};

export type ActionResult = { ok: boolean; code?: string; message?: string; chatTarget?: string; walkStopped?: true; hoaDang?: HoaDangPlayerView; pet?: PetInspection };
export type BossKillAnnouncement = { type: "boss-kill-announcement"; text: string };
type SnapshotMessage = (WorldView | WorldSnapshotDelta) & { petExperience?: number[] };
export type ServerGameMessage = SnapshotMessage | WorldMotion | WorldPresence | WorldPresenceMotion | WorldChat | BossKillAnnouncement | { type: "result"; seq: number; id?: string; result: ActionResult } |
  { type: "move-ack"; seq: number } |
  { type: "closed"; code: string };

export type RankingEntry = {
  place: number; name: string; score: number; totalDamage: number; seasonDamage: number; result: string; endedAt: string;
};

type Validator = (value: unknown) => boolean;
type Fields = Record<string, { check: Validator; optional?: boolean }>;
const field = (check: Validator) => ({ check });
const optional = (check: Validator) => ({ check, optional: true });
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const integer = (min: number, max: number): Validator =>
  value => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const within = (min: number, max: number): Validator =>
  value => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const boolean: Validator = value => typeof value === "boolean";
const id: Validator = value => typeof value === "string" && /^[\da-zA-Z:_-]{1,96}$/.test(value);
const numericId = integer(0, 2_147_483_647);
const target: Validator = value => typeof value === "string" && id(value) &&
  (value === "player" || value === "dummy" || (isMobRecipient(value) && value.length > 4));
const petTarget: Validator = value => {
  if (typeof value !== "string" || !isPetRecipient(value)) return false;
  const [owner, pet, extra] = value.slice(9).split(":");
  return extra === undefined && isCommandId(owner) && isCommandId(pet);
};
const peerTarget: Validator = value => typeof value === "string" && isPeerRecipient(value) && isCommandId(value.slice(5));
const selectableTarget: Validator = value => target(value) || petTarget(value) || peerTarget(value);
const oneOf = (...values: readonly unknown[]): Validator => value => values.includes(value);
const tab: Validator = value => value === "items" || value === "materials" || value === "quest";

function exact(value: unknown, fields: Fields) {
  return object(value) && Object.keys(value).every(key => Object.hasOwn(fields, key)) &&
    Object.entries(fields).every(([key, spec]) => Object.hasOwn(value, key) ? spec.check(value[key]) : spec.optional);
}

const position = within(0, 512);
const axis = within(-1, 1);
const point: Validator = value => exact(value, { x: field(position), z: field(position) });
const direction: Validator = value => exact(value, { x: field(axis), z: field(axis) });
const points = Object.fromEntries(["strength", "spirit", "vitality", "willpower", "agility"].map(key =>
  [key, optional(integer(0, 9999))]));
const equipmentFields = {
  purchase: { offerId: field(id), quantity: optional(integer(1, TOKEN_MATERIAL_STACK)) },
  buyMedicine: { templateId: field(numericId), quantity: field(integer(1, NPC_SHOP_MAX_PURCHASE)) },
  sellAtPharmacy: { itemId: field(id) },
  buyBackAtPharmacy: { saleId: field(id) },
  useMedicine: { itemId: field(id) },
  allocatePoints: { points: field(value => exact(value, points)) },
  useLoot: { itemId: field(id) },
  submitAutoVoucher: { itemId: field(id), zaloPhone: field(value => typeof value === "string" && value.length <= 40) },
  useRecovery: { itemId: field(value => numericId(value) || id(value)) },
  treatAtHealer: {},
  equip: { itemId: field(id), slot: optional(integer(0, 64)) },
  unequip: { slot: field(integer(0, 64)) },
  move: { tab: field(tab), from: field(integer(0, 89)), to: field(integer(0, 89)) },
  sort: { tab: field(tab) },
  toggleLock: { itemId: field(id) },
  split: { itemId: field(id), quantity: field(integer(1, Math.max(TOKEN_MATERIAL_STACK, ...NPC_PHARMACY_STOCK.map(item => item.maxStack)))) },
  destroy: { itemId: field(id) },
  socket: { equipmentId: field(id), gemId: field(id), materialId: optional(id) },
  removeGem: { equipmentId: field(id), socket: field(integer(0, 3)), materialId: optional(id) },
  composeGem: {
    gemIds: field(value => Array.isArray(value) && value.length <= 5 && value.every(id)),
    charmId: optional(id), confirmed: field(boolean),
  },
  tokenClaim: {},
  tokenUpgrade: { itemId: field(id) },
  tokenStar: { itemId: field(id), tries: field(integer(1, TOKEN_MAX_TRIES)) },
  tokenReforge: { itemId: field(id), lines: field(value => Array.isArray(value) && value.length >= 1 && value.length <= 3 && value.every(integer(0, 2))) },
  tokenJewel: { itemId: field(id), slot: field(integer(0, 3)), jewel: field(id) },
  tokenJewelUp: { itemId: field(id), slot: field(integer(0, 3)), levels: field(integer(1, TOKEN_JEWEL_MAX_LEVEL - 1)) },
  tokenShatter: { itemId: field(id), slot: field(integer(0, 3)) },
  tokenLearn: { skill: field(integer(1, 99)) },
  tokenSkill: { itemId: field(id), skill: field(integer(1, 99)) },
  hiddenWeaponTrain: { itemId: field(id), full: field(boolean) },
  hiddenWeaponBreak: { itemId: field(id) },
  hiddenWeaponWash: { itemId: field(id), stat: field(integer(0, 4)), tries: field(integer(1, HIDDEN_WEAPON_MAX_TRIES)) },
  hiddenWeaponSkill: { itemId: field(id) },
  hiddenWeaponQuality: { itemId: field(id), fine: field(boolean), tries: field(integer(1, HIDDEN_WEAPON_MAX_TRIES)) },
  hiddenWeaponRebirth: { itemId: field(id) },
  hiddenWeaponUpgrade: { itemId: field(id) },
  hiddenWeaponStar: { itemId: field(id) },
  hiddenWeaponCombo: { itemId: field(id) },
  hiddenWeaponPoison: { itemId: field(id), element: field(oneOf("ice", "fire", "mystic", "poison")) },
  hiddenWeaponRefine: { itemId: field(id), line: field(oneOf("maxHp", "attack", "accuracy")), tries: field(integer(1, HIDDEN_WEAPON_MAX_TRIES)) },
  tattooGrow: { itemId: field(id), material: field(oneOf("growth", "fineGrowth")), count: field(integer(1, TATTOO_FEED_MAX)) },
  tattooFeed: { itemId: field(id), foodId: field(id) },
  tattooStar: { itemId: field(id) },
  tattooReroll: { itemId: field(id) },
  tattooExtend: { itemId: field(id), kind: field(oneOf("life", "pierce", "attack")), element: field(oneOf("ice", "fire", "mystic", "poison", null)) },
  tattooBrush: { count: field(integer(1, TOKEN_MATERIAL_STACK)) },
  refineIdentify: { itemId: field(id) },
  refineAptitude: { itemId: field(id) },
  refineEnhance: { itemId: field(id), target: field(integer(1, ENHANCE_MAX)), tries: field(integer(1, ENHANCE_MAX_TRIES)) },
  refineScroll: { itemId: field(id), level: field(integer(1, ENHANCE_MAX)) },
  refineTransfer: { itemId: field(id), targetId: field(id) },
  engravingCompose: { kind: field(integer(0, 41)), count: field(integer(1, 99)) },
  engravingApply: { itemId: field(id), product: field(numericId) },
  engravingRaise: { itemId: field(id) },
  engravingRemove: { itemId: field(id) },
  engravingTransfer: { itemId: field(id), targetId: field(id) },
  engravingAdvance: { itemId: field(id) },
  engravingTemper: { itemId: field(id), fine: field(boolean), count: field(integer(1, ENGRAVING_MAX_COUNT)) },
  engravingRevert: { itemId: field(id) },
  engravingLearn: { feature: field(integer(1, 36)) },
  engravingFeature: { itemId: field(id), feature: field(value => value === null || integer(1, 36)(value)) },
  soulCompose: { itemId: field(id), foodId: field(id) },
  soulSlot: { itemId: field(id), fine: field(boolean), tries: field(integer(1, SOUL_SLOT_MAX_TRIES)) },
  soulLearn: { itemId: field(id), family: field(id) },
  soulForget: { itemId: field(id), family: field(id) },
  soulRaise: { itemId: field(id), family: field(id) },
  soulStone: { material: field(numericId), count: field(integer(1, 99)) },
  soulQuick: { product: field(numericId), count: field(integer(1, 99)) },
  soulStudy: { itemId: field(id) },
  soulSkillUp: { itemId: field(id), slot: field(integer(0, 2)) },
  soulReroll: { itemId: field(id) },
  soulLife: { itemId: field(id) },
  soulGrowth: { itemId: field(id), fine: field(boolean), tries: field(integer(1, HIDDEN_WEAPON_MAX_TRIES)) },
  soulFeed: { itemId: field(id), material: field(oneOf("shard1", "shard2", "shard3")), count: field(integer(1, SOUL_FEED_MAX)) },
  phantomAdvance: { phantom: field(integer(1, 6)) },
  phantomRaise: { phantom: field(integer(1, 6)), tries: field(integer(1, PHANTOM_DAILY_TRIES)) },
  phantomPlace: { phantom: field(integer(1, 6)), side: field(oneOf("can", "khon", null)) },
  showSoul: { look: field(oneOf("can", "khon", "hidden")) },
  phantomDust: { product: field(oneOf("sand", "stone")), count: field(integer(1, 99)) },
} satisfies Record<EquipmentIntent["type"], Fields>;

const recovery: Validator = value => exact(value, {
  below: field(integer(0, 100)), itemId: field(value => value === null || numericId(value)),
});
const schoolId = integer(0, 64);
const appearanceChoice: Validator = choice => {
  if (!object(choice)) return false;
  const kind = field(() => true);
  switch (choice.kind) {
    case "hair": return exact(choice, { kind, color: field(value => typeof value === "string" && /^#[\da-f]{6}$/.test(value)) });
    case "hairstyle": return exact(choice, { kind, hairId: field(numericId) });
    case "face": return exact(choice, { kind, faceId: field(numericId) });
    default: return false;
  }
};

const actionFields = {
  duel: { intent: field(value => exactAction(value, {
    challenge: { target: field(peerTarget) }, answer: { from: field(peerTarget), accept: field(boolean) }, leave: {},
  })) },
  war: { intent: field(value => exactAction(value, {
    join: { guild: field(isGuildId) }, enter: { gate: field(value => value === null || integer(0, 3)(value)) }, call: {}, leave: {},
  })) },
  tonglieu: { intent: field(value => exactAction(value, { signup: {}, cancel: {}, claim: {}, leave: {} })) },
  phoenix: { intent: field(value => exactAction(value, {
    join: { guild: field(isGuildId) }, enter: { gate: field(value => value === null || integer(0, PHOENIX_GATES.length - 1)(value)) }, flag: {}, leave: {},
  })) },
  starterSet: {},
  move: { direction: field(direction), renew: optional(boolean) },
  goTo: { point: field(point), hint: optional(value =>
    Array.isArray(value) && value.length > 0 && value.length <= MAX_ROUTE_HINT_POINTS && value.every(point)) },
  select: { target: field(value => value === null || selectableTarget(value)) },
  cast: { skillId: field(numericId), ground: optional(point) },
  leap: { point: field(point) },
  jump: {},
  attack: { target: field(target) },
  cancel: {},
  cancelBuff: { instanceId: field(integer(1, Number.MAX_SAFE_INTEGER)) },
  mount: {},
  outfitVisibility: { visible: field(boolean) },
  portal: { destination: field(value => value === "luoyang" || value === "songshan") },
  joinSchool: { schoolId: field(schoolId) },
  setShortcuts: {
    schoolId: field(value => value === null || schoolId(value)),
    slots: field(value => Array.isArray(value) && value.length === SHORTCUT_KEYS.length &&
      SHORTCUT_KEYS.every((_, index) => value[index] === null || numericId(value[index]))),
  },
  practiceTarget: { role: field(value => value === "opponent" || value === "ally" || value === null) },
  practiceAction: { command: field(value => value === "channel" || value === "trap") },
  challenge: {},
  confirmThienTuVictory: {},
  rebirth: {},
  equipment: { intent: field(value => exactAction(value, equipmentFields, { expectedRevision: optional(integer(0, Number.MAX_SAFE_INTEGER)) })) },
  changeAppearance: { choice: field(appearanceChoice) },
  pickUp: { lootId: field(id), all: optional(boolean) },
  hoaDang: { intent: field(value => exactAction(value, {
    claim: {}, place: {}, protect: {},
    break: { lampId: field(isCommandId) },
    collect: { lampId: field(isCommandId), itemId: optional(numericId) },
  })) },
  pet: { intent: field(value => exactAction(value, {
    hatch: { itemId: field(id) },
    summon: { petId: field(isCommandId) },
    recall: { petId: field(isCommandId) },
    release: { petId: field(isCommandId) },
    checkGrowth: { petId: field(isCommandId) },
    reset: { petId: field(isCommandId), itemId: field(id) },
    rename: { petId: field(isCommandId), name: field(value => typeof value === "string") },
    feed: { petId: field(isCommandId), itemId: optional(id) },
    play: { petId: field(isCommandId), itemId: optional(id) },
    learn: { petId: field(isCommandId), itemId: field(id) },
    allocate: { petId: field(isCommandId), points: field(value => exact(value, points)) },
    inspect: { target: field(petTarget) },
    cast: { petId: field(isCommandId), skillId: field(numericId), ground: optional(point) },
  })) },
  autoSettings: { settings: field(value => exact(value, {
    enabled: field(boolean), hp: field(recovery), mp: field(recovery), attack: field(boolean), loot: field(boolean),
    skills: field(value => Array.isArray(value) && value.length === 3 && value.every(item => item === null || numericId(item))),
  })) },
} satisfies Record<GameAction["type"], Fields>;

function exactAction(value: unknown, shapes: Record<string, Fields>, shared: Fields = {}) {
  return object(value) && typeof value.type === "string" && Object.hasOwn(shapes, value.type) &&
    exact(value, { type: field(() => true), ...shapes[value.type], ...shared });
}

export function needsReceipt(action: GameAction) {
  return action.type === "equipment" || action.type === "pickUp" || action.type === "challenge" ||
    action.type === "confirmThienTuVictory" || action.type === "portal" || action.type === "rebirth" ||
    action.type === "joinSchool" || action.type === "setShortcuts" || action.type === "hoaDang" ||
    action.type === "changeAppearance" || action.type === "cancelBuff" || (action.type === "tonglieu" && action.intent.type === "claim") ||
    (action.type === "pet" && action.intent.type !== "inspect" && action.intent.type !== "cast");
}

export function parseGameMessage(value: unknown): ClientGameMessage | null {
  if (!object(value)) return null;
  if (value.type === "heartbeat" && Object.keys(value).length === 1) return { type: "heartbeat" };
  if (value.type === "resync" && Object.keys(value).length === 1) return { type: "resync" };
  if (value.type === "authenticate" && exact(value, {
    type: field(() => true), ticket: field(value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value)),
    version: field(integer(1, 999)), mapVersion: field(value => typeof value === "string" && /^[\da-f]{64}$/.test(value)),
    snapshotDelta: optional(value => value === SNAPSHOT_DELTA_VERSION),
    snapshotResync: optional(value => value === SNAPSHOT_RESYNC_VERSION),
    realtimeUpdates: optional(value => value === REALTIME_UPDATES_VERSION),
    routeHints: optional(value => value === ROUTE_HINT_VERSION),
    mobMotion: optional(value => value === MOB_MOTION_VERSION),
    petMotion: optional(value => value === PET_MOTION_VERSION),
  })) return value as unknown as ClientGameMessage;
  if (value.type === "chat" && exact(value, {
    type: field(() => true), seq: field(integer(1, Number.MAX_SAFE_INTEGER)),
    chat: field(chat => exact(chat, { channel: field(isChatChannel), text: field(isChatText) })),
  })) return value as unknown as ClientGameMessage;
  if (value.type !== "action" || !exact(value, {
    type: field(() => true), seq: field(integer(1, Number.MAX_SAFE_INTEGER)), id: optional(isCommandId),
    action: field(value => exactAction(value, actionFields)),
  })) return null;
  const envelope = value as unknown as ActionEnvelope;
  return needsReceipt(envelope.action) === (envelope.id !== undefined) ? envelope : null;
}
