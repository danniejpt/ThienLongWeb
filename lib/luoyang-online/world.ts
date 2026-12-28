import { HIDDEN_WEAPON_NPC_ID } from "../lac-duong-combat/hidden-weapon";
import { SOUL_LIFE_HITS } from "../lac-duong-combat/martial-soul";
import { EQUIPMENT_EFFECTS } from "../lac-duong-combat/equipment-effects";
import { randomInt, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { AUTO_SCAN_RANGE, autoAttackOptions, autoRecoveryItem, INITIAL_AUTO_SETTINGS, nearbyAutoTargets, shouldCheckAuto } from "../../app/(game)/(lac-duong)/auto-rong-viet";
import { BLIND_WALK_SPEED_MULTIPLIER, createBlindWalk } from "../../app/(game)/(lac-duong)/blind-walk";
import { canTraverseChallenge, CHALLENGE_STAIRS_OUTSIDE, isChallengePosition, stairCrossing } from "../../app/(game)/(lac-duong)/challenge-area";
import { createCityCombatSession } from "../../app/(game)/(lac-duong)/combat-session";
import { DUEL_CORNERS } from "../../app/(game)/(lac-duong)/duel-arena";
import { equipmentAppearance, type EquippedAppearance } from "../../app/(game)/(lac-duong)/equipped-appearance";
import { applyEquipmentAction, consumePetItem, raiseCharacterLevel, rollBachLamHyLoot, trainWornHiddenWeapon, trainWornSoul, upgradeWeaponSkinStats,
  type EquipmentAction, type EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import { FORGE_NPC_RANGE, FORGE_NPCS, type ForgeService } from "../../app/(game)/(lac-duong)/forge-npcs";
import { GAME_MAPS, GEM_NPC_ID, isBattleMap, PORTAL_RADIUS, RELIVE_POINT, RELIVE_WAIT_MS, type GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { LONG_BA_THIEN, quoteTreatment } from "../../app/(game)/(lac-duong)/long-ba-thien";
import { advanceWalkPath, clearsWalkCircle, walkGoalsMatch, type WalkClearance } from "../../app/(game)/(lac-duong)/navigation";
import petNpcUi from "../../app/(game)/(lac-duong)/pet-npc-ui.generated.json";
import { MOUNT_SLOT, WEAPON_SKIN_SLOT, shopAppearance } from "../../app/(game)/(lac-duong)/shop-appearance";
import { STARTER_NPC, STARTER_NPC_RANGE } from "../../app/(game)/(lac-duong)/starter-npc";
import { TATTOO_NPC, TATTOO_NPC_RANGE } from "../../app/(game)/(lac-duong)/tattoo-npc";
import { TOKEN_NPC, TOKEN_NPC_RANGE } from "../../app/(game)/(lac-duong)/token-npc";
import { PHOENIX_CORNER_OF_GUILD, PHOENIX_NPC, PHOENIX_NPC_RANGE } from "../../app/(game)/(lac-duong)/phoenix-map";
import { TONGLIEU_NPC, TONGLIEU_NPC_RANGE } from "../../app/(game)/(lac-duong)/tonglieu-map";
import { WAR_NPC, WAR_NPC_RANGE } from "../../app/(game)/(lac-duong)/war-map";
import { hasWeaponShowcase, WEAPON_SHOWCASE_IDLE_MS, type WeaponShowcase } from "../../app/(game)/(lac-duong)/weapon-showcase";
import { BACH_LAM_HY_VOUCHER_DROP_PERCENT, type AutoRongVietVoucherSerial } from "../lac-duong-combat/auto-rong-viet-voucher";
import { BACH_LAM_HY_ID, bachLamHyFighter, bachLamHySpawn, runBachLamHyTurn } from "../lac-duong-combat/bach-lam-hy";
import { PET_SUMMON_SKILL } from "../lac-duong-combat/basic-skills";
import { getCombatCatalog } from "../lac-duong-combat/catalog";
import {
  canStartSkill, COMBAT_IDLE_HOLD_MS, skillReach, combatAllowsBlindWalk, combatAllowsMovement, combatDisorientation, combatIsStealthed, combatMovementLocked,
  combatMovementMultiplier, combatPreventsActionPose, combatStanceActive, combatStatsFor,
  combatPosition, enemiesInRange, isHostileTarget, isPetCleanseStatus, nextCombatDeadline, pullDuelOpponent, pullRivals, pushDuelOpponent,
  restoreRivals, rivalChanged, withoutRivals,
} from "../lac-duong-combat/engine";
import { DEFAULT_CLIENT_MOVE_SPEED, limitLightStepDestination } from "../lac-duong-combat/light-step";
import {
  ARENA_BOUNDS, duelRecipient, DUMMY_POSITION, findCombatSkill, insideArenaBounds, isDuelRecipient, isMobRecipient, isPeerRecipient, isPetRecipient, publicRecipient, SHORTCUT_KEYS, skillTargetsGround,
  type ArenaPoint, type CombatEffect, type CombatEvent, type CombatMobTarget, type CombatPeerTarget, type CombatState, type CombatStatus, type MobRecipient,
  type DuelRecipient, type PeerRecipient, type PeerSupport, type PetRecipient, type Recipient,
} from "../lac-duong-combat/model";
import { BASIC_SHORTCUT_PROFILE, canBindShortcut } from "../lac-duong-combat/shortcuts";
import { createSongshanState, SONGSHAN_BAG_LIFETIME_MS, SONGSHAN_PICKUP_RANGE, songshanTargetStats,
  type SongshanMob, type SongshanPlayer, type SongshanState } from "../lac-duong-combat/songshan";
import {
  createThienTuBattle, createThienTuGuardBattle, refreshThienTuPenetration, THIEN_TU, THIEN_TU_GUARDS, THIEN_TU_INTERACTION_RANGE,
  THIEN_TU_ROSTER, thienTuTitles,
} from "../lac-duong-combat/thien-tu";
import { luoyangPortrait, type LuoyangAppearance, type LuoyangCharacter } from "../luoyang-character";
import { formatHairDye, hairDyeChannels, isAppearanceServiceHairColor, isAppearanceServiceStyle,
  type AppearanceServiceChoice } from "../luoyang-appearance-services";
import { APPEARANCE_FEE, APPEARANCE_NPC_IDS, PHARMACY_NPC_ID, VAN_DIEU_DIEU_NPC_ID } from "../luoyang-npc-services";
import { canCancelPlayerStatus } from "../lac-duong-combat/manual-status-cancel";
import { HOANINI_ID, HOA_DANG_REACH, hoaDangDay, inHoaDangPlaza, type HoaDangBreakView, type HoaDangPlaceView,
  type HoaDangPlayerState, type HoaDangPlayerStatus } from "../hoa-dang";
import { allocatePetPoints, awardPetExperience, downPet, feedPet, hatchPet, isMutatedPet, learnPetSkill, petAttackTraits, petDetails, petDisplayName,
  petExperienceForKill, petNameInput,
  petResetFee, petRosterLimit, petSkillCooldownKey, petSkillIconUrl, petSkillLessonFee, petSkillMagnitude, petSkillProcChance, petSummonBlocker,
  PET_ATTACK_INTERVAL_MS,
  PET_BASIC_ATTACK_DELAY_MS, PET_BOOKS_BY_ITEM, PET_EGGS_BY_ITEM,
  PET_FOOD, PET_GROWTH_CHECK_FEE, PET_HAPPINESS_INTERVAL_MS, PET_RUN_SPEED, PET_REBIRTH_SCROLL, PET_SKILL_ACTION_MS, PET_SKILLS, PET_SPECIES, PET_SPRINT_MULTIPLIER,
  playWithPet, publicPetDetails, resetPet, revealPetGrowth, type PetRecord, type PetRoster,
  type PetSkillDefinition } from "../lac-duong-pets";
import { CHAT_HISTORY_SIZE } from "./chat";
import { DUEL_ABSENCE_MS, DUEL_COUNTDOWN_MS, DUEL_INVITE_MS, DUEL_LIMIT_MS, DUEL_RESULT_MS, duelLeader, type DuelEnding,
  type DuelInvite, type DuelOutcome, type DuelView } from "./duel";
import type { WorldGeometry } from "./geometry";
import { WAR_PROTECT_MS, WAR_RELIVE_MS, type FieldFighter, type Hunt, type Battlefield, type WarFighter } from "./battlefield";
import { npcMedicine } from "../npc-pharmacy";
import { FEAST_GUESTS, FEAST_RANGE } from "../secret-provisions";
import type { WarField } from "./guild-war";
import type { PhoenixIntent, PhoenixView } from "./phoenix";
import type { PhoenixField } from "./phoenix-war";
import { GUILDS, type GuildId, type WarIntent, type WarView } from "./guilds";
import { starterSet } from "./starter-set";
import { TONGLIEU_PROTECT_MS, TONGLIEU_RELIVE_MS, type TongLieuIntent, type TongLieuView } from "./tonglieu";
import type { TongLieuField, TongLieuFighter, TongLieuSeat } from "./tonglieu-field";
import { PEER_EVENT_WINDOW_MS, type OnlinePlayer, type PeerCombatEvent, type PeerJump, type WorldPet } from "./presence";
import { MAX_ROUTE_HINT_POINTS, PATH_REQUEST_INTERVAL_MS, PET_INSPECT_RANGE, type ActionResult, type BossPresentation, type DuelIntent, type EquipmentIntent, type GameAction,
  type PetIntent, type WorldMotion, type WorldView } from "./protocol";
import { currentSeason } from "./season";
import type { ActiveEncounter, DuelReturn, EncounterResult, WorldState } from "./state";
import type { IssuedVoucherDrop, VoucherGround } from "./voucher-store";
import { ActiveWorldPet, petFollowSpacing, petMotion, petOwnerAura, PET_FOLLOW_GAP, samePetDetails, type PetAttackTarget } from "./world-pet";

export const DISCONNECT_GRACE_MS = 15_000;
export const CONTROL_TIMEOUT_MS = 650;
const STEP_MS = 50;
/** A full training needs 17.5 million points, about 120 kills in Tung Sơn. Players train many weapons, so this is generous on purpose. */
const HIDDEN_WEAPON_KILL_EXP = 1_000;
const HIDDEN_WEAPON_TRAIN_MS = 5_000;
/** The worn martial soul learns at our own rate too, nội suy. */
const SOUL_KILL_EXP = 100;
const PEER_JUMP_WINDOW_MS = 2_000;
const PEER_JUMP_INTERVAL_MS = 350;
const MAX_PEER_EVENTS = 80;
// AI_Pet::ChangeMoveMode measures squared distances.
const PET_FOLLOW_START_SQUARED = 4.1;
const PET_FOLLOW_CATCH_UP_SQUARED = 9;
const PET_FOLLOW_SPRINT_SQUARED = 64;
const PET_LEASH = 15;
const PET_REAR_ANGLES = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, 3 * Math.PI / 4, -3 * Math.PI / 4, Math.PI];
const PET_REAR_TOLERANCE = Math.sqrt(PET_FOLLOW_START_SQUARED) - PET_FOLLOW_GAP;
const PET_MELEE_RANGE = 2;
const TRAINER = { x: 187, z: 316 };
const CATALOG = getCombatCatalog();
const BACH_LAM_HY_TARGET_PREFIX = `mob:${BACH_LAM_HY_ID}:`;
export const WORLD_VIEW_RANGE = 72;
type Duel = { id: string; startsAt: number; endsAt: number; fighters: readonly [GameWorld, GameWorld]; outcome?: DuelOutcome };
type RouteAction = Extract<GameAction, { type: "goTo" }>;
export type PreparedRoute = { map: GameMapId; from: ArenaPoint; path: ArenaPoint[]; hint?: true };
export const WORLD_VIEW_EXIT_RANGE = 80;
const MOB_VIEW_RANGE = 64;
export const MOB_VIEW_EXIT_RANGE = 72;
const MOB_MOTION_RECENT_MS = 400;
const ok: ActionResult = { ok: true };
const reject = (code: string, message?: string): ActionResult => ({ ok: false, code, message });
const distance = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(from.x - to.x, from.z - to.z);

function petServiceWallet(wallet: EquipmentState["wallet"], fee: number): EquipmentState["wallet"] | undefined {
  // Pet services that use LuaFnCostMoneyWithPriority spend Jiaozi first.
  const availableJiaozi = wallet.jiaozi ?? 0;
  const jiaozi = Math.min(availableJiaozi, fee);
  const gold = fee - jiaozi;
  if (wallet.gold < gold) return;
  return { ...wallet, gold: wallet.gold - gold, ...(jiaozi > 0 && { jiaozi: availableJiaozi - jiaozi }) };
}

function distanceSquared(from: ArenaPoint, to: ArenaPoint) {
  const dx = from.x - to.x, dz = from.z - to.z;
  return dx * dx + dz * dz;
}

function petRearPoint(owner: ArenaPoint, heading: number, gap: number): ArenaPoint {
  return { x: owner.x - Math.sin(heading) * gap, z: owner.z - Math.cos(heading) * gap };
}
const withinRange = (from: ArenaPoint, to: ArenaPoint, range: number) => distanceSquared(from, to) <= range * range;
const serverRandom = () => randomInt(0x1_0000_0000) / 0x1_0000_0000;

export type WorldChange =
  | { type: "appearance"; appearance: LuoyangAppearance }
  | { type: "encounter_started"; encounter: ActiveEncounter; name: string }
  | { type: "encounter_ended"; encounter: ActiveEncounter; result: EncounterResult; at: number; defeatedPlayer?: string }
  | { type: "boss_damage"; encounterId: string; event: CombatEvent & { amount: number; hpBefore: number }; killedBy?: string }
  | { type: "loot_created"; lootId: string; itemId: number }
  | { type: "auto_voucher_drop"; dropKey: string; name: string; ground: VoucherGround }
  | { type: "auto_voucher_picked_up"; serial: AutoRongVietVoucherSerial; dropKey: string; at: number }
  | { type: "auto_voucher_contact"; serial: AutoRongVietVoucherSerial; zaloPhone: string }
  | { type: "auto_equipment"; action: string; before: EquipmentState["wallet"]; after: EquipmentState["wallet"]; itemId?: string | number };

type ConnectedPeer = { world: GameWorld; character: LuoyangCharacter; wake: () => void };
export type Multiplayer = { playerId: string; peerId?: PeerRecipient; songshan: SongshanState; arena?: SongshanState; songshanGeneration: string;
  war?: WarField;
  phoenix?: PhoenixField;
  tonglieu?: TongLieuField;
  connectedPeers?: () => Iterable<ConnectedPeer>;
  lookupPeer?: (id: PeerRecipient) => ConnectedPeer | undefined; onBachLamHyKill?: (killer: string) => void };

export function createGameHunts(geography: WorldGeometry, random = serverRandom,
  location: GameMapId = process.env.LUOYANG_BACH_LAM_HY_LOCATION === "luoyang" ? "luoyang" : "songshan") {
  const rollBossLoot: Parameters<typeof createSongshanState>[2] = tier => rollBachLamHyLoot(random, tier);
  const songshan = createSongshanState(undefined, random, rollBossLoot);
  const { placements, eliteCandidates } = geography.songshan;
  songshan.initialize(location === "songshan" ? [...placements, bachLamHySpawn("songshan")] : placements, eliteCandidates);
  const arena = location === "luoyang" ? createSongshanState(undefined, random, rollBossLoot) : undefined;
  arena?.initialize([bachLamHySpawn("luoyang")], {});
  return { songshan, arena };
}

export class GameWorld {
  private readonly data: WorldState;
  private readonly combat;
  private readonly songshan: SongshanState;
  private readonly arena?: SongshanState;
  private battle;
  private guards;
  private now: number;
  private path: ArenaPoint[] = [];
  private walkTarget?: ArenaPoint;
  private direction?: { point: ArenaPoint; until: number };
  private heldDirection?: ArenaPoint;
  private readonly blindWalk: ReturnType<typeof createBlindWalk>;
  private portalArmed = true;
  private auto = INITIAL_AUTO_SETTINGS;
  private lastAutoAt = 0;
  private lastTargetSync = 0;
  private lastPosition: ArenaPoint;
  private changes: WorldChange[] = [];
  private petExperience?: number[];
  private weaponExp = { amount: 0, flushAt: 0 };
  private soulHits = 0;
  private pickups = new Set<string>();
  private huntHits: { amount: number; id: string; skillId?: number; pet?: ActiveWorldPet }[] = [];
  private incomingSupport: { from: GameWorld; support: PeerSupport }[] = [];
  private incomingFeasts: number[] = [];
  private worldPet?: ActiveWorldPet;
  private pendingPetSummon?: { petId: string; castId: number };
  private petMap?: GameMapId;
  private petSequence = 0;
  private offlinePeerId?: PeerRecipient;
  private peerEvents: PeerCombatEvent[] = [];
  private peerEventFloor = 0;
  private peerJump?: PeerJump;
  private weaponShowcase?: WeaponShowcase;
  private peerRelocationId?: number;
  private walkedAt = -Infinity;
  private peerEquipment?: { source: EquipmentState; appearance: EquippedAppearance };
  private dirty = false;
  private positionDirty = false;
  private movementCheckpointAllowed = false;
  equipment: EquipmentState;
  private appearance?: LuoyangAppearance;
  private duel?: Duel;
  private duelTurn?: { state: CombatState; firstEventId: number };
  private warFighter?: WarFighter;
  private warInfo?: WarView;
  private phoenixInfo?: PhoenixView;
  private tongLieuFighter?: TongLieuFighter;
  private tongLieuInfo?: TongLieuView;
  /** The last point outside the ground a fighter may not enter. */
  private allowedPoint?: ArenaPoint;
  private duelInvite?: DuelInvite;
  private duelSent?: DuelInvite;
  private duelNotice?: { id: number; text: string };
  private duelInfo?: DuelView;

  constructor(state: WorldState, equipment: EquipmentState, private readonly geography: WorldGeometry,
    private readonly random = serverRandom, private readonly multiplayer?: Multiplayer, profile?: LuoyangCharacter) {
    if (state.schema !== 1 || !geography.maps[state.map] || equipment.version !== 1 ||
      !Number.isFinite(state.at) || !Number.isSafeInteger(equipment.wallet.gold) || !Number.isSafeInteger(equipment.wallet.knb)) {
      throw new Error("Saved world is invalid");
    }
    this.data = state;
    if (state.boss?.phase === "won") this.data.thienTuVictory ??= "pending";
    if (state.outfitVisible === false) {
      delete state.outfitVisible;
      this.dirty = true;
    }
    this.now = state.at;
    this.equipment = equipment;
    if (profile) {
      const { gender, faceId, hairId, hairColor, avatarId } = profile;
      this.appearance = { gender, faceId, hairId, hairColor, avatarId };
    }
    this.blindWalk = createBlindWalk((from, to) =>
      this.multiplayer ? this.map.playerRoute(from, to) : this.map.route(from, to), random);
    this.combat = createCityCombatSession({
      initialState: { ...refreshThienTuPenetration(state.combat), unreadEvents: [], unreadSupport: [], unreadStrikes: 0,
        cast: state.combat.cast?.skillId === PET_SUMMON_SKILL.id ? null : state.combat.cast },
      recoveryAt: state.nextRecoveryAt, now: () => this.now, random,
    });
    for (const pet of new Set(state.combat.statuses.player.flatMap(({ status }) => status.petSource ? [status.petSource] : []))) {
      this.combat.command({ type: "clearPetStatuses", pet }, this.now);
    }
    this.cancelHoaDangCasts();
    if (raiseCharacterLevel(equipment)) this.dirty = true;
    if (upgradeWeaponSkinStats(equipment)) {
      this.combat.syncEquipment(equipment);
      this.dirty = true;
    } else if (Object.values(equipment.equipped).some(item => item && (item.stars === 10 || item.token || item.hiddenWeapon || item.tattoo || item.itemId in EQUIPMENT_EFFECTS))) this.combat.syncEquipment(equipment);
    this.lastPosition = state.combat.position;
    const hunts = multiplayer ?? createGameHunts(geography, random);
    this.songshan = hunts.songshan;
    this.arena = hunts.arena;
    if (!multiplayer) {
      if (state.songshan) this.songshan.restore(state.songshan);
      if (state.arena) this.arena?.restore(state.arena);
    }
    this.battle = createThienTuBattle(CATALOG, geography.maps.luoyang, thienTuTitles(random), state.boss);
    this.guards = createThienTuGuardBattle(CATALOG, geography.maps.luoyang, state.guards);
    // The match lived only in memory, so a saved duelist goes back to where the match began.
    if (state.map === "loidai") this.returnFromDuel();
    // The battlefield keeps no one's place between connections.
    if (isBattleMap(state.map)) {
      const { x, z } = (state.map === "phuonghoang" ? PHOENIX_NPC : state.map === "tonglieu" ? TONGLIEU_NPC : WAR_NPC).point;
      this.returnFromWar({ x, z: z - 2 });
    }
    const sceneRestarted = !!multiplayer && state.songshanGeneration !== multiplayer.songshanGeneration;
    const staleArenaBoss = this.town && (!this.arena || sceneRestarted) &&
      Object.keys(state.combat.mobs ?? {}).some(id => id.startsWith(BACH_LAM_HY_TARGET_PREFIX));
    if (staleArenaBoss || (!this.town && sceneRestarted)) this.combat.leaveScene();
    if (multiplayer) {
      state.songshanGeneration = multiplayer.songshanGeneration;
      const inside = this.town && isChallengePosition(this.state.position);
      if ((!inside && (state.challengeEntry || state.encounter || this.fighting)) || (inside && !state.challengeEntry)) {
        this.data.challengeEntry = undefined;
        this.closeEncounter("server_interrupted", this.now);
        this.resetEncounter();
        // Earlier saves did not record an entrance. Bring them to the foot of the stairs.
        if (inside) this.combat.command({ type: "syncPosition", position: CHALLENGE_STAIRS_OUTSIDE }, this.now);
        this.lastPosition = this.state.position;
      }
    }
    this.syncHuntTargets(true);
    this.syncActivePet(true);
    this.syncOwnerPetAuras();
  }

  private get map() { return this.geography.maps[this.data.map]; }
  private get state() { return this.combat.current(); }
  private get town() { return this.data.map === "luoyang"; }
  private get fighting() { return this.battle.phase() === "fighting" || this.guards.phase() === "fighting"; }
  private get fightingBachLamHy() {
    const { player, position } = this.state;
    return player.hp > 0 && !!this.hunt?.inBossCombat(this.multiplayer?.playerId, position, this.now);
  }

  private get challengeAccess() { return this.town && (!this.multiplayer || !!this.data.challengeEntry); }
  private get thienTuVictory() { return this.battle.phase() === "fighting" ? undefined : this.data.thienTuVictory; }
  /** The fighter this player is on a battlefield, whichever one that is. */
  private get fieldFighter(): FieldFighter | undefined { return this.tongLieuFighter ?? this.warFighter; }
  private rivalFighter(peer: PeerRecipient): FieldFighter | undefined {
    return this.tongLieuFighter ? this.multiplayer?.tonglieu?.fighter(peer) : this.warFighter?.field.fighter(peer);
  }

  private get hunt(): Hunt | undefined {
    if (this.data.map === "loidai") return;
    if (this.data.map === "tonglieu") return this.multiplayer?.tonglieu?.hunt;
    if (isBattleMap(this.data.map)) return this.warFighter?.field.hunt;
    if (!this.town) return this.songshan;
    if (!this.data.challengeEntry && !this.fighting && this.guards.phase() !== "returning") return this.arena;
  }

  peerPosition(now = this.now) {
    const entry = this.data.challengeEntry;
    return { map: this.data.map, instance: this.duel?.id, position: entry?.position ?? this.state.position, heading: entry?.heading ?? this.data.heading,
      challenging: !!entry, schoolId: this.state.schoolId, inCombat: !entry && combatStanceActive(this.state, now) };
  }

  peerPresentation(now = this.now): Omit<OnlinePlayer, "id" | "name" | "appearance" | "events"> & { map: GameMapId } {
    const { inCombat, schoolId, instance: _instance, ...position } = this.peerPosition(now);
    const equipment = this.publicEquipment();
    const guild = this.data.guild;
    const side = this.tongLieuFighter?.side;
    if (position.challenging) return { ...position, guild, equipment };

    const { mounted, flight, defeatedAt, cast, recoveryUntil, statuses } = this.state;
    const moving = this.peerIsMoving(now);
    const release = recoveryUntil > now ? this.peerEvents.findLast(event => event.kind === "cast" && event.phase === "release") : undefined;
    const ground = cast?.ground ?? release?.ground;
    const recipient = cast?.target ?? release?.target;
    const targetPosition = ground ?? this.peerTargetPosition(recipient);
    const dx = targetPosition ? targetPosition.x - position.position.x : 0;
    const dz = targetPosition ? targetPosition.z - position.position.z : 0;
    const heading = !moving && !flight && Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : position.heading;
    const activeCast = cast && { id: cast.id, skillId: cast.skillId, phase: cast.phase, startedAt: cast.startedAt,
      endsAt: cast.endsAt, target: publicRecipient(cast.target), ground: cast.ground && { x: cast.ground.x, z: cast.ground.z } };
    const visualStatuses = statuses.player.flatMap(({ status, instanceId, appliedAt, expiresAt, source }) =>
      status.presentationId === undefined || (expiresAt !== null && expiresAt <= now)
        ? [] : [{ instanceId, presentationId: status.presentationId, appliedAt, expiresAt, source: publicRecipient(source) }]);
    const jump = this.peerJump && !flight && defeatedAt === undefined && now - this.peerJump.startedAt < PEER_JUMP_WINDOW_MS
      ? this.peerJump : undefined;

    return {
      ...position, guild, ...(side && { side }), heading, equipment, schoolId, defeatedAt, jump, relocatedId: this.peerRelocationId,
      weaponShowcase: this.currentWeaponShowcase(now),
      hoaDangBreaking: this.data.hoaDang?.breaking,
      hoaDangPlacing: this.data.hoaDang?.placing,
      ...(inCombat && { inCombat: true }), ...(mounted && { mounted: true }), ...(moving && { moving: true }),
      ...(flight && { flight: { ...flight, skillId: CATALOG.schools.find(school => school.id === schoolId)
        ?.skills.find(skill => skill.mobility === "lightStep")?.id } }),
      ...(combatIsStealthed(this.state) && defeatedAt === undefined && { stealthed: true }),
      ...(combatPreventsActionPose(this.state, now) && { actionBlocked: true }),
      ...(release && { recoveryUntil }), ...(activeCast && { cast: activeCast }),
      ...(visualStatuses.length && { statuses: visualStatuses }), pet: this.activePetView(now),
    };
  }

  recentPeerEvents(now = this.now): readonly PeerCombatEvent[] {
    const first = this.peerEvents.findIndex(event => event.at >= now - PEER_EVENT_WINDOW_MS);
    if (first > 0) this.peerEvents = this.peerEvents.slice(first);
    else if (first < 0 && this.peerEvents.length) this.peerEvents = [];
    return this.peerEvents;
  }

  private publicEquipment() {
    const { equipment: source, peerEquipment: last } = this;
    if (last?.source === source) return last.appearance;
    let appearance = equipmentAppearance(source);
    if (last && isDeepStrictEqual(last.appearance, appearance)) appearance = last.appearance;
    this.peerEquipment = { source, appearance };
    return appearance;
  }

  private peerIsMoving(now = this.now) {
    return now - this.walkedAt < STEP_MS * 2 && combatAllowsMovement(this.state, now) && !this.state.cast;
  }

  private currentWeaponShowcase(now = this.now) {
    const itemId = this.equipment.equipped[WEAPON_SKIN_SLOT]?.itemId;
    if (!hasWeaponShowcase(itemId)) return this.weaponShowcase = undefined;
    const state = this.state;
    const jumping = this.peerJump && now - this.peerJump.startedAt < PEER_JUMP_WINDOW_MS;
    if (state.player.hp <= 0 || state.mounted || state.cast || state.flight || state.recoveryUntil > now ||
        this.data.absentAt !== undefined || this.data.challengeEntry || this.castingHoaDang() ||
        this.path.length || this.direction && this.direction.until > now || this.peerIsMoving(now) || jumping ||
        combatStanceActive(state, now) || combatPreventsActionPose(state, now) || combatIsStealthed(state)) {
      return this.weaponShowcase = undefined;
    }
    if (this.weaponShowcase?.itemId !== itemId) {
      this.weaponShowcase = { itemId, startsAt: now + WEAPON_SHOWCASE_IDLE_MS };
    }
    return this.weaponShowcase;
  }

  private peerTargetPosition(target: Recipient | undefined): ArenaPoint | undefined {
    if (isPeerRecipient(target)) return this.state.peers?.[target]?.position;
    if (isMobRecipient(target)) return this.state.mobs?.[target]?.position ?? this.hunt?.target(target.slice(4))?.position;
    if (target === "dummy") return this.state.practice?.position ?? DUMMY_POSITION;
  }

  private resetPeerPresentation() {
    this.peerEventFloor = this.state.nextId - 1;
    this.peerEvents = [];
    this.peerJump = undefined;
  }

  private markPeerRelocation() {
    this.peerRelocationId = (this.peerRelocationId ?? 0) + 1;
    this.peerJump = undefined;
    this.walkedAt = -Infinity;
  }

  private recordPeerEvent(event: CombatEvent) {
    const { id, at, kind, skillId, source, castId, phase, hitAt, target } = event;
    if (!this.multiplayer || this.data.challengeEntry || id <= this.peerEventFloor || source || skillId === undefined ||
        (kind !== "cast" && kind !== "impact" && kind !== "interrupt")) return;
    const cast = this.state.cast;
    const ground = event.ground ?? (cast && cast.id === castId ? cast.ground : undefined);
    const targetPosition = this.peerTargetPosition(target);
    const skill = kind === "cast" ? findCombatSkill(CATALOG, this.state.schoolId, skillId) : undefined;
    const origin = skill?.teleport || skill?.approach ? this.lastPosition : undefined;
    if (skill?.teleport && phase === "release" && distance(this.lastPosition, this.state.position) > 0.001) this.markPeerRelocation();
    const aim = ground ?? targetPosition;
    if (kind === "cast" && aim) {
      const from = origin ?? this.state.position;
      const dx = aim.x - from.x, dz = aim.z - from.z;
      if (Math.hypot(dx, dz) > 0.05) this.data.heading = Math.atan2(dx, dz);
    }
    this.peerEvents.push({ id, at, kind, skillId, castId, phase, hitAt, target: publicRecipient(target), ground: ground && { x: ground.x, z: ground.z },
      ...(targetPosition && { targetPosition: { x: targetPosition.x, z: targetPosition.z } }),
      ...(origin && { origin: { x: origin.x, z: origin.z } }) });
    if (this.peerEvents.length > MAX_PEER_EVENTS) this.peerEvents.shift();
  }

  private resolvePet(id: PetRecipient) {
    if (this.data.challengeEntry || this.data.absentAt !== undefined) return;
    const ownerId = `peer:${id.slice(9).split(":", 1)[0]}` as const;
    const self = ownerId === this.ownerPeerId();
    const peer = self ? undefined : this.multiplayer?.lookupPeer?.(ownerId);
    const world = self ? this : peer?.world;
    if (!world || world.data.map !== this.data.map || world.data.challengeEntry || world.data.absentAt !== undefined) return;
    const pet = world.worldPet;
    if (!pet || pet.id !== id || pet.hp <= 0 || !withinRange(this.state.position, pet.position, PET_INSPECT_RANGE) ||
        world.state.player.hp <= 0) return;
    return { world, pet, wake: peer?.wake ?? (() => {}) };
  }

  private resolvePeer(id: PeerRecipient) {
    if (isPetRecipient(id)) {
      const resolved = this.resolvePet(id);
      if (!resolved) return;
      const { pet } = resolved;
      const target: CombatPeerTarget = { id, name: petDisplayName(pet.record), level: pet.record.level,
        position: pet.position, challenging: false, hp: pet.hp, maxHp: pet.maxHp, mp: 0, maxMp: 0, rage: 0, maxRage: 0 };
      return { ...resolved, target };
    }
    const peer = this.multiplayer?.lookupPeer?.(id);
    if (!peer || peer.world === this || this.data.challengeEntry) return;
    const { map, position, challenging } = peer.world.peerPosition();
    // An arena opponent is a hostile target instead.
    if (this.duel || this.isRival(id) || map !== this.data.map || distance(position, this.state.position) > WORLD_VIEW_RANGE) return;
    const { hp, maxHp, mp, maxMp, rage, maxRage } = peer.world.state.player;
    const target: CombatPeerTarget = { id, name: peer.character.name, portraitUrl: luoyangPortrait(peer.character.avatarId),
      level: peer.world.equipment.character.level, position, challenging, hp, maxHp, mp, maxMp, rage, maxRage };
    return { ...peer, target };
  }

  private visibleBuffs(now: number, previous?: CombatPeerTarget["buffs"]) {
    const buffs = this.state.statuses.player.filter(({ status, expiresAt }) =>
      status.kind === "buff" && !status.hiddenFromHud && (expiresAt === null || expiresAt > now));
    if (!buffs.length) return;
    if (previous?.length === buffs.length && buffs.every((buff, index) =>
      buff.instanceId === previous[index].instanceId && buff.expiresAt === previous[index].expiresAt)) return previous;
    return buffs.map(({ instanceId, expiresAt, status: { id, label, kind, presentationId, iconUrl, clientDescription, hiddenFromHud } }) =>
      ({ instanceId, expiresAt, status: { id, label, kind, presentationId, iconUrl, clientDescription, hiddenFromHud } }));
  }

  private syncPeers(selected?: PeerRecipient) {
    const state = this.state;
    const selectedTarget = selected ?? state.selectedTarget;
    const ids = new Set([selectedTarget, state.cast?.target, ...state.pendingHits.map(hit => hit.recipient)]
      .filter(isPeerRecipient));
    if (!ids.size && !state.peers) return;
    const peers = [...ids].flatMap(id => {
      const resolved = this.resolvePeer(id);
      if (!resolved) return [];
      if (id === selectedTarget && !resolved.target.challenging) {
        resolved.target.buffs = "pet" in resolved ? resolved.pet.buffs() : resolved.world.visibleBuffs(this.now, state.peers?.[id]?.buffs);
      }
      return [resolved.target];
    });
    if (peers.length === Object.keys(state.peers ?? {}).length && peers.every(peer => {
      const old = state.peers?.[peer.id];
      return old && old.challenging === peer.challenging && old.position.x === peer.position.x && old.position.z === peer.position.z &&
        old.hp === peer.hp && old.maxHp === peer.maxHp && old.mp === peer.mp && old.maxMp === peer.maxMp &&
        old.rage === peer.rage && old.maxRage === peer.maxRage && old.buffs === peer.buffs;
    }) && (!isPeerRecipient(state.selectedTarget) || state.peers?.[state.selectedTarget]) &&
      (!isPeerRecipient(state.cast?.target) || state.peers?.[state.cast.target])) return;
    this.combat.command({ type: "syncPeers", peers }, state.now);
  }

  private supportTarget({ target, skillId }: PeerSupport) {
    const peer = this.resolvePeer(target);
    const skill = findCombatSkill(CATALOG, this.state.schoolId, skillId);
    if (!peer || peer.target.challenging || !skill) return;
    const range = distance(this.state.position, peer.target.position);
    return range >= skill.range.min && (skill.range.max < 0 || range <= skillReach(this.state, skill)) ? peer : undefined;
  }

  private receiveSupport() {
    if (!this.incomingSupport.length) return;
    for (const { from, support } of this.incomingSupport.splice(0)) {
      const receiver = from.supportTarget(support);
      if (receiver?.world !== this) continue;
      if ("pet" in receiver) {
        this.replacePet(receiver.pet.receive(support, this.now));
        continue;
      }
      const previous = this.state.nextId;
      const hp = this.state.player.hp;
      this.combat.command({ type: "receivePeerSupport", support }, this.now);
      const healer = from.tongLieuFighter;
      if (healer && from !== this && healer.side === this.tongLieuFighter?.side && this.state.player.hp > hp) {
        this.multiplayer?.tonglieu?.recordHeal(healer, this.state.player.hp - hp);
      }
      if (this.state.nextId !== previous) this.dirty = true;
    }
    this.consumeEvents();
    this.syncPeers();
  }

  huntPlayer(): SongshanPlayer | undefined {
    if (!this.multiplayer || !this.hunt || this.data.absentAt !== undefined) return;
    const state = this.state;
    const pet = this.worldPet;
    const hasMobStatuses = Object.keys(state.statuses).some(id => isMobRecipient(id) && state.statuses[id].length > 0);
    return { id: this.multiplayer.playerId, position: state.position, alive: state.player.hp > 0, hidden: combatIsStealthed(state),
      get stats() { return combatStatsFor(state, "player"); },
      statuses: hasMobStatuses ? id => state.statuses[`mob:${id}`] : undefined,
      ...(pet && pet.hp > 0 && { companion: { id: pet.id, position: pet.position, alive: true,
        get stats() { return pet.attackStats(); },
        damage: (amount: number, id: string, skillId?: number) => this.huntHits.push({ amount, id, skillId, pet }) } }),
      damage: (amount, id, skillId) => this.huntHits.push({ amount, id, skillId }) };
  }

  private crossChallenge(position: ArenaPoint) {
    this.resetPeerPresentation();
    if (this.data.challengeEntry) {
      this.data.challengeEntry = undefined;
      this.closeEncounter("abandoned", this.now);
      this.resetEncounter();
    } else {
      this.data.challengeEntry = { position, heading: this.data.heading };
      this.combat.leaveScene();
    }
    this.dirty = true;
  }

  private canTravel(from: ArenaPoint, to: ArenaPoint, allowStairs: boolean) {
    return !this.town || (!this.guards.blocksEntry(from, to) &&
      (!this.multiplayer || canTraverseChallenge(from, to, allowStairs)));
  }

  private stop() {
    this.stopMovement();
    this.combat.stopDefaultAttack();
  }

  disconnect(at: number) {
    if (this.data.absentAt !== undefined) return;
    this.data.absentAt = at;
    this.weaponShowcase = undefined;
    this.auto = INITIAL_AUTO_SETTINGS;
    this.stop();
    this.worldPet?.clearFollowRoute();
    if (this.pendingPetSummon) {
      this.pendingPetSummon = undefined;
      this.combat.command({ type: "interrupt", reason: "cancel" }, this.now);
    }
    this.cancelHoaDangCasts(at);
    this.dirty = true;
  }

  reconnect(now: number) {
    if (this.data.absentAt === undefined && now - this.now > DISCONNECT_GRACE_MS) {
      if (this.data.encounter) this.closeEncounter("server_interrupted", now);
      if (this.fighting) this.resetEncounter();
      this.skipIdleTime(now);
    } else if (now > this.now) {
      this.advance(now);
    }
    if (this.data.absentAt !== undefined) {
      this.data.absentAt = undefined;
      this.dirty = true;
    }
  }

  canIdle() {
    return this.data.absentAt !== undefined && (this.now >= this.data.absentAt + DISCONNECT_GRACE_MS ||
      (this.town && !this.fighting && !this.state.cast && nextCombatDeadline(this.state) === Infinity));
  }

  advance(until: number) {
    const end = this.data.absentAt === undefined ? until : Math.min(until, this.data.absentAt + DISCONNECT_GRACE_MS);
    if (end - this.now > DISCONNECT_GRACE_MS) {
      if (this.data.encounter) this.closeEncounter("server_interrupted", end);
      if (this.fighting) this.resetEncounter();
      this.skipIdleTime(end);
    }
    while (this.now < end) this.step(Math.min(STEP_MS, end - this.now));
    if (this.data.absentAt !== undefined && until >= this.data.absentAt + DISCONNECT_GRACE_MS && this.now <= until) {
      if (this.data.encounter) this.closeEncounter("abandoned", this.now);
      if (this.fighting && this.state.player.hp > 0) {
        this.combat.command({ type: "forfeit" }, this.now);
        this.dirty = true;
      }
      if (!this.multiplayer) this.hunt?.leave(this.now);
      if (this.now < until) this.skipIdleTime(until);
    }
    this.receiveSupport();
    this.joinFeasts();
  }

  private skipIdleTime(now: number) {
    if (now <= this.now) return;
    this.now = now;
    this.syncPeers();
    this.combat.tick(now, this.state.position, false);
    this.consumeEvents();
  }

  private trace(from: ArenaPoint, to: ArenaPoint) {
    if (!this.canTravel(from, to, false)) return undefined;
    return this.map.traceLanding(from, to);
  }

  private walk(delta: number) {
    if (this.direction && this.now >= this.direction.until) this.direction = undefined;
    const state = this.state;
    const blind = combatDisorientation(state, this.now);
    const forcedPath = this.blindWalk(blind && this.data.absentAt === undefined && combatAllowsBlindWalk(state, this.now)
      ? blind : undefined, state.position, this.now);
    if (blind) this.stop();
    if (!forcedPath && !combatAllowsMovement(state, this.now)) return false;
    const direction = this.direction?.point;
    const path = forcedPath ?? this.path;
    if (!direction && !path.length) return false;
    const from = state.position;
    const mount = state.mounted && shopAppearance(this.equipment.equipped[MOUNT_SLOT]?.itemId);
    const baseSpeed = forcedPath ? BLIND_WALK_SPEED_MULTIPLIER : 1 + (mount ? (mount.speedBonus ?? 0) / 100 : 0);
    const speed = DEFAULT_CLIENT_MOVE_SPEED * baseSpeed * combatMovementMultiplier(state, this.now);
    const budget = speed * delta / 1000;
    const position = { ...from };
    let crossing: ArenaPoint | undefined;
    const canStep = (start: ArenaPoint, end: ArenaPoint) => {
      if (!this.canTravel(start, end, !forcedPath) || !this.map.canStand(end)) return false;
      if (!forcedPath && this.town && this.multiplayer) crossing ??= stairCrossing(start, end);
      return true;
    };
    if (direction) {
      const parts = Math.max(1, Math.ceil(budget / 0.2));
      const dx = direction.x * budget / parts, dz = direction.z * budget / parts;
      for (let part = 0; part < parts; part++) {
        const sideways = { x: position.x + dx, z: position.z };
        if (canStep(position, sideways)) position.x = sideways.x;
        const forward = { x: position.x, z: position.z + dz };
        if (canStep(position, forward)) position.z = forward.z;
      }
    } else if (!advanceWalkPath(position, path, budget, canStep)) {
      if (forcedPath) forcedPath.length = 0;
      else this.stopMovement();
    }
    if (distance(from, position) < 0.000001) return false;
    this.walkedAt = this.now;
    this.data.heading = Math.atan2(position.x - from.x, position.z - from.z);
    if (crossing) this.crossChallenge(crossing);
    this.combat.tick(this.now, position, true);
    this.positionDirty = true;
    return true;
  }

  private step(delta: number) {
    this.now += delta;
    this.beginDuelTurn();
    const before = this.state;
    this.syncPeers();
    if (this.hunt && this.multiplayer) {
      this.syncHuntTargets();
      for (const { amount, id, skillId, pet } of this.huntHits.splice(0)) {
        if (!pet) this.combat.command({ type: "takeDamage", amount, source: `mob:${id}`, skillId }, this.now);
        else if (pet === this.worldPet && pet.hp > 0) this.damagePet(pet, amount, `mob:${id}`);
      }
    }
    const walked = this.walk(delta);
    if (!walked) this.combat.tick(this.now, this.state.position, false);
    const moving = walked || !!this.direction || this.path.length > 0;
    this.consumeEvents();
    if (!this.multiplayer) this.updateHunt(delta);
    this.runHuntBoss();
    if (this.challengeAccess) {
      const phase = this.battle.phase();
      const guards = this.guards.phase();
      const wasDefeated = this.state.defeatedAt !== undefined;
      this.combat.applyEncounter(state => this.guards.tick(this.battle.tick(state, this.now), this.now, this.map.bounds, this.equipment.character.level));
      const result = this.battle.phase();
      if (phase === "fighting" && result !== "fighting") {
        // A projectile can land before the frame records the defeat.
        const finalHit = result === "lost" && !wasDefeated && this.state.defeatedAt !== undefined
          ? this.state.unreadEvents?.findLast(event => event.kind === "damage" && event.target === "player")
          : undefined;
        const defeatedByThienTu = finalHit?.source === THIEN_TU && !!finalHit.amount && finalHit.amount === finalHit.hpBefore;
        this.consumeEvents();
        if (result === "won") this.data.thienTuVictory ??= "pending";
        this.closeEncounter(result === "waiting" ? "abandoned" : result, this.now, defeatedByThienTu);
      }
      if (phase === "fighting" || guards === "fighting" || guards === "returning" || result !== phase || this.guards.phase() !== guards) this.dirty = true;
    }
    if (this.data.absentAt === undefined && !this.castingHoaDang()) {
      this.combat.tickDefaultAttack(this.now, moving);
      this.runAuto(moving);
    }
    this.consumeEvents();
    this.runPet(delta);
    const state = this.state;
    if (this.combat.takeWalkStop() || state.player.hp <= 0) this.stopMovement();
    this.consumeEvents();
    this.endDuelTurn();
    this.updateDuel();
    this.updateWar();
    this.updateTongLieu();
    if (state.nextId !== before.nextId || state.player.hp !== before.player.hp || state.player.mp !== before.player.mp ||
      state.player.rage !== before.player.rage || state.flight !== before.flight || state.cast !== before.cast ||
      state.mounted !== before.mounted || state.defeatedAt !== before.defeatedAt) this.dirty = true;
    const moved = state.position.x !== before.position.x || state.position.z !== before.position.z;
    if (moved) this.positionDirty = true;
    if (this.castingHoaDang() && (moved || !this.hoaDangCastPosition())) this.cancelHoaDangCasts();
    if (!this.duel && !this.fieldFighter && state.defeatedAt !== undefined && this.now >= state.defeatedAt + RELIVE_WAIT_MS && this.data.absentAt === undefined) {
      this.rebirth();
    }
    this.checkPortal();
    if (this.worldPet && this.petMap !== this.data.map) this.syncActivePet();
  }

  private stopMovement() {
    this.path = [];
    this.walkTarget = undefined;
    this.direction = undefined;
    this.heldDirection = undefined;
    this.walkedAt = -Infinity;
  }

  private updateHunt(delta: number) {
    const hunt = this.hunt;
    if (!hunt) return;
    const state = this.state;
    const lifecycle = hunt.lifecycle();
    hunt.update(this.now, delta / 1000, state.position, state.player.hp > 0, this.map,
      (damage, id, skillId) => this.combat.command({ type: "takeDamage", amount: damage, source: `mob:${id}`, skillId }, this.now),
      combatStatsFor(state, "player"), id => this.state.statuses[`mob:${id}`], WORLD_VIEW_RANGE, combatIsStealthed(state));
    this.consumeEvents();
    if (lifecycle !== hunt.lifecycle() || hunt.mobsNear(state.position, WORLD_VIEW_RANGE).some(mob => mob.phase === "chase" || mob.phase === "attack")) {
      this.dirty = true;
    }
    this.syncHuntTargets();
  }

  private syncHuntTargets(force = false) {
    const hunt = this.hunt;
    if (!hunt) return;
    if (!force && this.now < this.lastTargetSync) return;
    this.lastTargetSync = this.now + (this.multiplayer ? STEP_MS : 100);
    const state = this.state;
    const previous = state.mobs;
    const playerId = this.multiplayer?.playerId;
    let changed = force || !previous || state.mobBounds !== this.map.bounds;
    const targets: CombatMobTarget[] = [];
    const self = this.warFighter;
    const side = this.tongLieuFighter;
    const nearby = new Set(hunt.mobsNear(state.position, MOB_VIEW_EXIT_RANGE));
    // Status ticks can outlive a target's time in view.
    for (const id of Object.keys(state.statuses)) {
      if (!isMobRecipient(id) || !state.statuses[id]?.length) continue;
      const mob = hunt.target(id.slice(4));
      if (mob) nearby.add(mob);
    }
    for (const mob of nearby) {
      const id = `mob:${mob.id}` as const;
      if (mob.hp <= 0 || (self?.field.canStrike && !self.field.canStrike(self, mob)) ||
        (side && !this.multiplayer?.tonglieu?.attackable(side, mob.id))) continue;
      if (!previous?.[id] && !state.statuses[id]?.length && !withinRange(mob.position, state.position, MOB_VIEW_RANGE)) continue;
      const boss = mob.spawn.id === BACH_LAM_HY_ID;
      const shared = boss || !!mob.spawn.structure || !!side;
      const owner = playerId ? hunt.claimOwner(mob.id) : undefined;
      const old = previous?.[id];
      const claimed = playerId ? owner === playerId : mob.claimed;
      const claimedByOther = owner !== undefined && owner !== playerId ? true : undefined;
      const returning = boss && mob.phase === "return" ? true : undefined;
      const fighter = boss ? bachLamHyFighter(mob.spawn.maxHp, hunt.bossResources()) : undefined;
      const sameFighter = !fighter || old?.fighter?.mp === fighter.mp && old.fighter.maxMp === fighter.maxMp &&
        old.fighter.rage === fighter.rage && old.fighter.maxRage === fighter.maxRage && old.fighter.evadingUntil === fighter.evadingUntil;
      const unchanged = !force && old && old.hp === (shared ? mob.hp : Math.min(mob.hp, old.hp)) && old.maxHp === mob.spawn.maxHp &&
        old.position.x === mob.position.x && old.position.z === mob.position.z && old.claimed === claimed &&
        old.claimedByOther === claimedByOther && !returning && !old.returning && sameFighter;
      changed ||= !unchanged;
      targets.push(unchanged ? old : { id, name: mob.spawn.name, title: mob.spawn.title, hp: mob.hp, maxHp: mob.spawn.maxHp,
        level: mob.spawn.level, position: mob.position, activity: mob.spawn.activity,
        stats: !force && old ? old.stats : songshanTargetStats(mob.spawn), portraitUrl: mob.spawn.portraitUrl, claimed, claimedByOther,
        ...(shared && { authoritativeHealth: true }), ...(boss && { returning, fighter }) });
      if (boss) {
        const ownEffects = this.state.statuses[id] ?? [];
        const sharedEffects = hunt.bossStatuses().filter(effect => effect.expiresAt === null || effect.expiresAt > this.now);
        if (sharedEffects.length || ownEffects.some(effect => effect.source === id)) {
          this.combat.applyEncounter(current => {
            const statuses = { ...current.statuses };
            const combined = [...ownEffects.filter(effect => effect.source !== id), ...sharedEffects];
            if (combined.length) statuses[id] = combined;
            else delete statuses[id];
            return { ...current, statuses };
          });
        }
      }
    }
    for (const mob of Object.values(previous ?? {})) if (isDuelRecipient(mob.id)) targets.push(mob);
    if (this.town && !targets.length) {
      if (Object.keys(previous ?? {}).some(id => id.startsWith(BACH_LAM_HY_TARGET_PREFIX))) {
        this.combat.syncMobs([], this.map.bounds, state.now);
        this.combat.applyEncounter(current => ({ ...current, mobs: undefined }));
      }
      return;
    }
    if (this.multiplayer && !changed && targets.length === Object.keys(previous ?? {}).length) return;
    this.combat.syncMobs(targets, this.map.bounds, this.multiplayer ? state.now : this.now);
  }

  private runHuntBoss() {
    if (this.state.player.hp <= 0 || this.data.absentAt !== undefined || combatIsStealthed(this.state)) return;
    this.hunt?.fightBoss(this.multiplayer?.playerId, this.state.position, this.now, (mob, saved, blocked) => {
      const id = `mob:${mob.id}` as const;
      if (!this.state.mobs?.[id]) return;
      const before = this.state;
      // Boss casts and projectiles keep advancing even when the challenger stands still.
      const scene = this.fieldFighter ? withoutRivals(before) : before;
      const result = runBachLamHyTurn({ ...scene, now: this.now }, mob, saved, this.map,
        this.equipment.character.level, blocked);
      this.combat.applyEncounter(() => this.fieldFighter ? restoreRivals(result.state, before) : result.state);
      this.consumeEvents();
      if (before.nextId !== result.state.nextId || before.player.hp !== result.state.player.hp) this.dirty = true;
      const statuses = (this.state.statuses[id] ?? []).filter(effect => effect.source === id)
        .map(effect => ({ ...effect, instanceId: -effect.status.id }));
      const visualEvents = this.multiplayer && result.state.events.filter(event => event.id >= before.nextId && event.source === id);
      return { turn: result.turn, statuses, position: result.state.mobs?.[id]?.position, visualEvents,
        peerId: this.multiplayer?.peerId };
    });
  }

  private consumeEvents() {
    const events = this.state.unreadEvents ?? [];
    const support = this.state.unreadSupport ?? [];
    const thienTu = this.state.mobs?.[THIEN_TU];
    // A reflected finishing blow can end the battle and leave only the corpse.
    const thienTuDeath = events.length && this.data.encounter && (thienTu ? thienTu.hp === 0 : this.battle.corpses()[THIEN_TU])
      ? events.findLast(event => event.kind === "damage" && event.target === THIEN_TU && event.hpBefore === event.amount)
      : undefined;
    this.soulHits += this.state.unreadStrikes ?? 0;
    if (events.length || support.length) this.combat.applyEncounter(state => ({ ...state, unreadEvents: [], unreadStrikes: 0,
      ...(state.unreadSupport && { unreadSupport: [] }) }));
    if (this.soulHits >= SOUL_LIFE_HITS) this.wearSoul();
    for (const effect of support) {
      const peer = this.supportTarget(effect);
      if (!peer) continue;
      peer.world.incomingSupport.push({ from: this, support: effect });
      peer.wake();
    }
    for (const event of events) {
      this.recordPeerEvent(event);
      if (!event.source && event.skillId === PET_SUMMON_SKILL.id && event.kind === "cast" && event.phase === "release") {
        this.finishPetSummon(event.castId);
      }
      const pet = this.worldPet;
      if (pet && event.kind === "absorb" && event.pet === pet.id && event.target === pet.id && event.amount) {
        this.damagePet(pet, event.amount, event.source);
      }
      if (pet && !event.pet && !event.source && (event.kind === "damage" || event.kind === "miss" || event.kind === "immune") &&
          (event.target === "dummy" || isMobRecipient(event.target))) {
        pet.order = { target: event.target, until: this.now + COMBAT_IDLE_HOLD_MS };
      }
      if (event.kind === "relocate" && !event.source && event.ground) {
        const intended = event.ground;
        const blocked = !this.canTravel(this.lastPosition, intended, false);
        const landing = blocked ? this.lastPosition : event.respectTerrain
          ? this.trace(this.lastPosition, intended) ?? this.lastPosition
          : this.map.canStand(intended) ? intended : this.lastPosition;
        if (distance(this.state.position, landing) > 0) {
          this.combat.command({ type: "syncPosition", position: landing }, this.now);
        }
      }
      if (event.kind === "relocate" && event.target === "player" && !this.data.challengeEntry &&
          distance(this.lastPosition, this.state.position) > 0.001) this.markPeerRelocation();
      if (event.kind === "damage" && event.target === THIEN_TU && (!event.source || event.playerReflection) && this.data.encounter &&
        event.amount && event.hpBefore !== undefined) {
        this.changes.push({ type: "boss_damage", encounterId: this.data.encounter.id,
          event: { ...event, amount: event.amount, hpBefore: event.hpBefore },
          ...(event === thienTuDeath && { killedBy: this.equipment.character.name }) });
      }
      const hunt = this.hunt;
      if (!hunt || !isMobRecipient(event.target)) continue;
      const id = event.target.slice(4);
      const mob = hunt.target(id);
      if (!mob) continue;
      const playerId = this.multiplayer?.playerId;
      const attacker = this.multiplayer && pet?.id === event.pet ? pet : undefined;
      if (event.kind === "damage" && event.amount && (!event.source || event.playerReflection)) {
        let groupId: string | undefined;
        const priorOwner = playerId ? hunt.claimOwner(id) : undefined;
        if (this.tongLieuFighter) { this.multiplayer?.tonglieu?.strike(this.tongLieuFighter, id, event.amount); continue; }
        const fighter = this.warFighter;
        if (fighter?.field.canStrike && !fighter.field.canStrike(fighter, mob)) continue;
        fighter?.field.recordDamage(fighter, mob, Math.min(mob.hp, event.amount));
        const killed = hunt.hit(id, event.amount, this.now, this.state.position, playerId, (bag, owner) => {
          this.changes.push({ type: "loot_created", lootId: bag.id, itemId: bag.item.itemId });
          if (owner === playerId) groupId = bag.groupId ?? bag.id;
        }, attacker);
        if (killed && (!priorOwner || priorOwner === playerId)) this.trainHiddenWeapon(mob.spawn.experience);
        if (killed && pet && pet.hp > 0 && (!priorOwner || priorOwner === playerId)) {
          const xp = petExperienceForKill(mob.spawn.experience, mob.spawn.level, pet.record.level);
          const { record, gained } = awardPetExperience(pet.record, xp, this.equipment.character.level, this.random);
          if (record !== pet.record) this.replacePet(record);
          if (gained > 0) {
            const awards = this.petExperience ??= [];
            if (awards.length === CHAT_HISTORY_SIZE) awards.shift();
            awards.push(gained);
          }
        }
        if (killed && fighter) fighter.field.defeated(fighter, mob, this.now);
        else if (killed && mob.spawn.id === BACH_LAM_HY_ID && this.multiplayer) {
          const name = this.equipment.character.name;
          this.multiplayer.onBachLamHyKill?.(name);
          if (this.random() < BACH_LAM_HY_VOUCHER_DROP_PERCENT / 100) {
            this.changes.push({ type: "auto_voucher_drop", name, dropKey: `${this.multiplayer.songshanGeneration}:${id}`,
              ground: { map: this.mapId(), position: { ...mob.position }, expiresAt: this.now + SONGSHAN_BAG_LIFETIME_MS, groupId } });
          }
        }
      } else if (event.kind === "heal" && event.amount && event.source === event.target) hunt.healBoss(id, event.amount);
      else if (event.kind === "healthClamp" && event.amount) {
        const before = mob.hp;
        hunt.clampHealth(id, event.amount, this.state.position);
        const fighter = this.warFighter;
        if (fighter && mob.hp < before) fighter.field.recordDamage(fighter, mob, before - mob.hp);
      }
      else if (event.kind === "taunt") hunt.taunt(id, this.now, playerId);
      else if (event.kind === "miss" || event.kind === "immune" || event.kind === "absorb") {
        const companion = mob.spawn.id === BACH_LAM_HY_ID ? undefined : attacker;
        hunt.provoke(id, companion?.position ?? this.state.position, this.now, undefined, companion?.id ?? playerId);
      }
    }
    if (this.pendingPetSummon && this.state.cast?.id !== this.pendingPetSummon.castId) this.pendingPetSummon = undefined;
    this.lastPosition = this.state.position;
  }

  private chooseTarget(target: Recipient | null) {
    if (target === "dummy" && (!this.town || this.fighting || this.data.challengeEntry)) return false;
    if (isMobRecipient(target) && !isHostileTarget(this.state, target)) return false;
    if (isPeerRecipient(target) && (this.duel || this.isRival(target))) {
      target = duelRecipient(target);
      if (!isHostileTarget(this.state, target)) return false;
    }
    if (isPeerRecipient(target)) {
      this.syncPeers(target);
      if (!this.state.peers?.[target]) return false;
    }
    if (target !== this.state.selectedTarget) {
      if (this.worldPet) this.worldPet.order = undefined;
      this.combat.command(target ? { type: "selectTarget", selected: true, target } : { type: "selectTarget", selected: false }, this.now);
    }
    return true;
  }

  private cast(id: number, ground?: ArenaPoint): ActionResult {
    this.syncPeers();
    const skill = findCombatSkill(CATALOG, this.state.schoolId, id);
    if (!skill || this.state.player.hp <= 0 || skillTargetsGround(skill) !== !!ground) return reject("invalid_skill");
    if (ground && (ground.x > this.map.bounds.maxX || ground.z > this.map.bounds.maxZ)) return reject("invalid_position");
    const first = this.state.nextId;
    const from = this.state.position;
    const pathBlocked = !!ground && !!skill.teleport && this.trace(from, ground) !== ground;
    if (ground) this.combat.castGround(id, { ...ground, pathBlocked }, this.now);
    else this.combat.cast(id, this.now);
    const blocked = this.state.events.find(event => event.id >= first && event.kind === "blocked");
    if (blocked) return reject("combat_blocked", blocked.label);
    return ok;
  }

  private nearNpc(id: number) {
    const point = this.geography.npcs.get(id);
    return this.town && !this.data.challengeEntry && !!point && distance(this.state.position, point) <= 3;
  }

  private ownerPeerId(): PeerRecipient {
    return this.multiplayer?.peerId ?? (this.offlinePeerId ??= `peer:${randomUUID()}`);
  }

  private petHome(gap = PET_FOLLOW_GAP, owner = this.state.position) {
    const { heading } = this.data;
    const rear = petRearPoint(owner, heading, gap);
    if (gap === PET_FOLLOW_GAP) return this.canTravel(owner, rear, false) && this.map.direct(owner, rear) ? rear : owner;
    const bounds = this.map.bounds;
    let furthest = owner;
    let furthestSquared = 0;
    for (const angle of PET_REAR_ANGLES) {
      const point = angle === 0 ? rear : petRearPoint(owner, heading + angle, gap);
      const candidate = { x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
        z: Math.min(bounds.maxZ, Math.max(bounds.minZ, point.z)) };
      if (!this.canTravel(owner, candidate, false)) continue;
      const landed = this.map.traceLanding(owner, candidate);
      if (!landed) continue;
      const gapSquared = distanceSquared(owner, landed);
      if (gapSquared >= (gap - PET_REAR_TOLERANCE) ** 2) return landed;
      if (gapSquared > furthestSquared) {
        furthestSquared = gapSquared;
        furthest = landed;
      }
    }
    return furthest;
  }

  private syncActivePet(resume = false) {
    const roster = this.data.pets;
    const record = roster?.activePetId ? roster.pets.find(pet => pet.id === roster.activePetId) : undefined;
    if (!record) {
      this.worldPet?.clearFollowRoute();
      this.worldPet = undefined;
      return;
    }
    const pet = this.worldPet;
    if (pet?.record.id !== record.id) {
      pet?.clearFollowRoute();
      const owner = this.ownerPeerId().slice(5);
      const home = this.petHome(petFollowSpacing(record.speciesId).gap);
      this.worldPet = new ActiveWorldPet(`peer:pet:${owner}:${record.id}`, record, home, this.data.heading, CATALOG, this.random, resume);
    } else {
      pet.replace(record, this.now);
      if (this.petMap !== this.data.map) {
        pet.clearFollowRoute();
        pet.lastFollowSearch = undefined;
        pet.position = this.petHome(pet.spacing.gap);
        pet.heading = this.data.heading;
        pet.order = undefined;
        pet.strike = undefined;
        pet.attack = undefined;
        pet.moving = undefined;
        pet.followMode = 1;
        pet.followGoal = undefined;
      }
    }
    this.petMap = this.data.map;
  }

  private activePetView(now = this.now) {
    const pet = this.worldPet;
    if (!pet || this.data.absentAt !== undefined || this.state.player.hp <= 0 || pet.hp <= 0) return;
    return pet.view(petDisplayName(pet.record), now);
  }

  peerPetPosition() {
    const pet = this.worldPet;
    if (pet && pet.hp > 0 && this.state.player.hp > 0 && this.data.absentAt === undefined && !this.data.challengeEntry) return pet.position;
  }

  private setPetRoster(roster: PetRoster) {
    const previous = this.worldPet;
    const oldRecord = previous?.record;
    this.data.pets = roster;
    this.syncActivePet();
    if (previous && previous !== this.worldPet && this.state.statuses.player.some(({ status }) => status.petSource === previous.id)) {
      this.combat.command({ type: "clearPetStatuses", pet: previous.id }, this.now);
    }
    const record = this.worldPet?.record;
    if (record && (previous !== this.worldPet || oldRecord?.level !== record.level || oldRecord?.skillIds !== record.skillIds)) {
      this.syncOwnerPetAuras();
    }
    this.dirty = true;
  }

  private syncOwnerPetAuras() {
    const pet = this.worldPet;
    if (!pet) return;
    if (this.state.statuses.player.some(({ status }) => status.petSource === pet.id && status.petAura)) {
      this.combat.command({ type: "clearPetStatuses", pet: pet.id, aurasOnly: true }, this.now);
    }
    for (const id of pet.passiveSkillIds) {
      const skill = PET_SKILLS.get(id);
      if (skill) this.applyPetOwnerAura(pet, skill);
    }
  }

  private applyPetOwnerAura(pet: ActiveWorldPet, skill: PetSkillDefinition) {
    const status = petOwnerAura(pet, skill, this.equipment, this.state.schoolId);
    if (status) this.combat.command({ type: "applyStatus", recipient: "player", status }, this.now);
    return !!status;
  }

  private replacePet(record: PetRecord) {
    const roster = this.data.pets;
    if (!roster) return;
    const previous = roster.pets.find(pet => pet.id === record.id);
    if (!previous || previous === record) return;
    this.setPetRoster({ ...roster, pets: roster.pets.map(pet => pet.id === record.id ? record : pet) });
  }

  private startPetSummon(pet: PetRecord): ActionResult {
    if (this.state.mounted) return reject("pet_summon_mounted", "Hãy xuống thú cưỡi trước khi triệu hồi trân thú.");
    const issue = petSummonBlocker(pet, this.equipment.character.level);
    if (issue) return reject("pet_summon_blocked", issue);
    if (this.data.pets?.activePetId === pet.id) return ok;

    const first = this.state.nextId;
    this.combat.command({ type: "summonPet" }, this.now);
    const cast = this.state.cast;
    if (!cast || cast.id < first || cast.skillId !== PET_SUMMON_SKILL.id) {
      const blocked = this.state.events.find(event => event.id >= first && event.kind === "blocked" && event.skillId === PET_SUMMON_SKILL.id);
      return reject("pet_summon_blocked", blocked?.label ?? "Chưa thể triệu hồi trân thú.");
    }
    this.pendingPetSummon = { petId: pet.id, castId: cast.id };
    this.stop();
    return { ok: true, walkStopped: true };
  }

  private finishPetSummon(castId?: number) {
    const pending = this.pendingPetSummon;
    if (!pending || pending.castId !== castId) return;
    this.pendingPetSummon = undefined;
    if (this.state.mounted || this.state.player.hp <= 0 || this.data.absentAt !== undefined) return;
    const roster = this.data.pets;
    const pet = roster?.pets.find(pet => pet.id === pending.petId);
    if (!roster || !pet || petSummonBlocker(pet, this.equipment.character.level)) return;
    this.setPetRoster({ ...roster, activePetId: pet.id });
  }

  private petTargetPosition(target: PetAttackTarget) {
    if (!isHostileTarget(this.state, target)) return;
    if (target === "dummy") return this.state.practice?.position ?? DUMMY_POSITION;
    const mob = this.state.mobs?.[target];
    if (!mob || mob.hp <= 0 || mob.returning || (mob.activity && !insideArenaBounds(this.state.position, mob.activity))) return;
    return this.hunt?.target(target.slice(4))?.position ?? mob.position;
  }

  private petEnemy() {
    const target = this.state.selectedTarget;
    return target === "dummy" || isMobRecipient(target) ? target : undefined;
  }

  private petCanStrike(pet: ActiveWorldPet, at: ArenaPoint, range: number) {
    return withinRange(pet.position, at, range) && this.canTravel(pet.position, at, false) && this.map.direct(pet.position, at);
  }

  private movePet(pet: ActiveWorldPet, desired: ArenaPoint, gap: number, delta: number, speed = PET_RUN_SPEED, avoid?: WalkClearance) {
    pet.moving = undefined;
    const distanceToTarget = distance(pet.position, desired);
    if (distanceToTarget <= gap) return true;
    const step = Math.min(distanceToTarget - gap, delta * speed / 1000) / distanceToTarget;
    const dx = desired.x - pet.position.x, dz = desired.z - pet.position.z;
    const requested = { x: pet.position.x + dx * step, z: pet.position.z + dz * step };
    if (!this.canTravel(pet.position, requested, false) || (avoid && !clearsWalkCircle(pet.position, requested, avoid))) return false;
    const next = this.map.traceLanding(pet.position, requested);
    if (!next || distance(pet.position, next) < 0.001) return false;
    pet.position = next;
    pet.heading = Math.atan2(dx, dz);
    pet.moving = true;
    return true;
  }

  private planPetFollowRoute(pet: ActiveWorldPet, goal: ArenaPoint, avoid?: WalkClearance) {
    const previous = pet.lastFollowSearch;
    const from = pet.position;
    if (pet.followSearch || (previous && (this.now < previous.at + PATH_REQUEST_INTERVAL_MS ||
        (withinRange(previous.from, from, PET_FOLLOW_GAP) && withinRange(previous.goal, goal, PET_FOLLOW_GAP))))) return;
    const controller = new AbortController();
    pet.followSearch = controller;
    pet.lastFollowSearch = { from, goal, at: this.now };
    const accept = (path: ArenaPoint[]) => {
      if (pet.followSearch !== controller) return;
      pet.followSearch = undefined;
      const first = path[0];
      if (first && this.canTravel(pet.position, first, false) && this.map.canWalkDirect(pet.position, first)) pet.followPath = path;
    };
    const planned = this.map.schedulePlayerRoute(from, goal, controller.signal, PET_LEASH, avoid);
    if (planned instanceof Promise) void planned.then(accept, () => accept([]));
    else accept(planned);
  }

  private walkPetFollowRoute(pet: ActiveWorldPet, path: ArenaPoint[], budget: number, avoid?: WalkClearance) {
    const from = pet.position;
    const to = { ...from };
    const clear = advanceWalkPath(to, path, budget, (start, end) =>
      this.canTravel(start, end, false) && this.map.canWalkDirect(start, end) && (!avoid || clearsWalkCircle(start, end, avoid)));
    if (!clear || !path.length) pet.followPath = undefined;
    pet.moving = undefined;
    if (distanceSquared(from, to) > 0.000001) {
      pet.position = to;
      pet.heading = Math.atan2(to.x - from.x, to.z - from.z);
      pet.moving = true;
      return true;
    }
    return false;
  }

  private followLargePet(pet: ActiveWorldPet, owner: ArenaPoint, delta: number, speed: number) {
    const { gap, clearance } = pet.spacing;
    const rear = petRearPoint(owner, this.data.heading, gap);
    const avoid = { center: owner, radiusSquared: clearance ** 2 };
    const x = pet.position.x - owner.x, z = pet.position.z - owner.z;
    const rx = rear.x - owner.x, rz = rear.z - owner.z;
    const ownerGapSquared = x * x + z * z;
    const close = ownerGapSquared < gap * gap;
    if (close && x * rx + z * rz < 0 && (this.walkedAt === this.now || this.state.flight)) {
      speed = PET_RUN_SPEED * PET_SPRINT_MULTIPLIER;
    }
    const detour = pet.followDetour;
    if (detour) {
      if (this.now >= detour.checkRearAt) {
        detour.checkRearAt = this.now + PATH_REQUEST_INTERVAL_MS;
        if (this.canTravel(pet.position, rear, false) && this.map.canWalkDirect(pet.position, rear)) pet.clearFollowRoute();
      }
      if (pet.followDetour) {
        const path = pet.followPath;
        if (path && this.walkPetFollowRoute(pet, path, speed * delta / 1000, avoid)) return;
        const side = { x: owner.x + detour.offset.x, z: owner.z + detour.offset.z };
        if (!this.movePet(pet, side, PET_REAR_TOLERANCE, delta, speed, avoid)) this.planPetFollowRoute(pet, side, avoid);
        return;
      }
    }
    let next = rear;
    if (!clearsWalkCircle(pet.position, rear, avoid)) {
      const angle = Math.atan2(x * rz - z * rx, x * rx + z * rz);
      const side = angle < 0 ? -1 : 1;
      if (close) {
        next = { x: pet.position.x + x - side * z, z: pet.position.z + z + side * x };
      } else {
        const turn = side * Math.min(Math.abs(angle), Math.PI / 4, 2 * Math.acos(clearance / Math.sqrt(ownerGapSquared)));
        const sine = Math.sin(turn), cosine = Math.cos(turn);
        next = { x: owner.x + x * cosine - z * sine, z: owner.z + x * sine + z * cosine };
      }
    }
    if (this.movePet(pet, next, PET_REAR_TOLERANCE, delta, speed, avoid)) return;
    // Keep the same side of a wall while following a moving owner. Recomputing a rear
    // detour each tick can send the pet back along the route it just abandoned.
    const offset = ownerGapSquared > 0.000001 ? gap / Math.sqrt(ownerGapSquared) : 0;
    pet.followDetour = { offset: offset ? { x: x * offset, z: z * offset } : { x: rx, z: rz },
      checkRearAt: this.now + PATH_REQUEST_INTERVAL_MS };
  }

  private followOwner(pet: ActiveWorldPet, owner: ArenaPoint, ownerGapSquared: number, delta: number) {
    const goal = pet.followGoal;
    const ownerAhead = goal && distanceSquared(owner, goal) < distanceSquared(pet.position, goal);
    const extra = pet.spacing.gap - PET_FOLLOW_GAP;
    const catchUp = extra ? (Math.sqrt(PET_FOLLOW_CATCH_UP_SQUARED) + extra) ** 2 : PET_FOLLOW_CATCH_UP_SQUARED;
    const sprint = extra ? (Math.sqrt(PET_FOLLOW_SPRINT_SQUARED) + extra) ** 2 : PET_FOLLOW_SPRINT_SQUARED;
    if (!ownerAhead || ownerGapSquared <= catchUp) pet.followMode = 1;
    else if (ownerGapSquared > sprint) pet.followMode = 3;
    else if (pet.followMode !== 3) pet.followMode = 2;

    if (!extra && !pet.moving && ownerGapSquared <= PET_FOLLOW_START_SQUARED) {
      pet.followGoal = undefined;
      pet.clearFollowRoute();
      return;
    }
    pet.followGoal = owner;
    // The historical AI maintains fast mode until the pet is within 3 m or the owner is no longer ahead of the path goal.
    const multiplier = pet.followMode === 3 ? PET_SPRINT_MULTIPLIER : pet.followMode === 2 ? 1.5 : 1;
    const speed = PET_RUN_SPEED * multiplier;
    if (extra) return this.followLargePet(pet, owner, delta, speed);
    const route = pet.followPath;
    if (route && (!this.canTravel(pet.position, owner, false) || !this.map.canWalkDirect(pet.position, owner))) {
      this.walkPetFollowRoute(pet, route, speed * delta / 1000);
      return;
    }
    if (route) pet.clearFollowRoute();
    if (!this.movePet(pet, owner, PET_FOLLOW_GAP, delta, speed)) this.planPetFollowRoute(pet, this.petHome(PET_FOLLOW_GAP, owner));
  }

  private basicPetStrike(pet: ActiveWorldPet, target: PetAttackTarget, effect?: Extract<CombatEffect, { kind: "damage" }>, skill?: PetSkillDefinition) {
    this.combat.command({ type: "petAttack", pet: pet.id, target, stats: pet.attackStats(), channels: petAttackTraits(pet.record),
      effect: effect ?? { kind: "damage", recipient: "dummy" }, skillId: skill?.id, hitChancePercent: skill?.hitChance }, this.now);
    this.consumeEvents();
  }

  private damagePet(pet: ActiveWorldPet, amount: number, source?: MobRecipient) {
    const hpBefore = pet.hp;
    const before = pet.record;
    const damaged = pet.damaged(amount, source, this.now);
    this.replacePet(pet.hp <= 0 ? downPet(before) : damaged);
    const loss = hpBefore - pet.hp;
    if (!source || loss <= 0 || !this.petTargetPosition(source)) return;
    for (const id of pet.passiveSkillIds) {
      const skill = PET_SKILLS.get(id);
      const effect = skill?.effect;
      if (effect?.kind !== "reflect" || this.random() * 100 >= effect.chance) continue;
      const flat = Math.floor(loss * effect.percent / 100);
      if (flat > 0) {
        this.combat.command({ type: "petAttack", pet: pet.id, target: source, stats: pet.attackStats(), channels: petAttackTraits(pet.record),
          effect: { kind: "damage", recipient: "dummy", flat, flatOnly: true, noCritical: true }, skillId: id, hitChancePercent: 100 }, this.now);
        const position = this.petTargetPosition(source) ?? pet.position;
        this.recordPetSkillVisual(pet, { target: source, position, effect: "damage", skillId: id });
      }
      break;
    }
  }

  private recordPetSkillVisual(pet: ActiveWorldPet, event: Omit<NonNullable<WorldPet["attack"]>, "id" | "at">) {
    pet.attack = { ...event, id: ++this.petSequence, at: this.now };
    return pet.attack.id;
  }

  private performPetSkill(pet: ActiveWorldPet, skill: PetSkillDefinition, preferredTarget?: PetAttackTarget, ground?: ArenaPoint) {
    const key = petSkillCooldownKey(pet.record.id, skill);
    if ((this.state.cooldowns[key] ?? 0) > this.now || pet.actionUntil > this.now || pet.blocked || pet.hp <= 0 || pet.strike) return false;
    const effect = skill.effect;
    switch (effect.kind) {
      case "attack": {
        const range = skill.range > 0 ? skill.range : PET_MELEE_RANGE;
        const target = preferredTarget ?? this.petEnemy();
        const aim = target && this.petTargetPosition(target);
        if (effect.radius ? !ground : (!target || !aim || !this.petCanStrike(pet, aim, range))) return false;
        const position = ground ?? aim!;
        const attackAdd = Object.fromEntries(Object.entries(effect.channels).map(([channel, scaling]) =>
          [channel, petSkillMagnitude(scaling, pet.record.level)]));
        const hit: Extract<CombatEffect, { kind: "damage" }> = { kind: "damage", recipient: "dummy", attackAdd };
        const hitAt = this.now + (skill.delayMs ?? 0);
        const visualId = this.recordPetSkillVisual(pet, { target: ground ? undefined : target, position, hitAt, effect: "damage", skillId: skill.id });
        pet.strike = { at: hitAt, targets: ground ? [] : [target!], hit, hits: effect.hits, skill,
          ...(ground && effect.radius && { area: { position: ground, radius: effect.radius, targetCap: effect.maxTargets ?? 1, visualId } }) };
        pet.heading = Math.atan2(position.x - pet.position.x, position.z - pet.position.z);
        break;
      }
      case "heal-self": {
        // SkillData_V1 rows 5165/5177 use the generic impact logic without a full-HP condition.
        const amount = petSkillMagnitude(effect.amount, pet.record.level);
        const support: PeerSupport = { target: pet.id, skillId: skill.id, masteryLevel: 160,
          effects: [{ kind: "heal", amount, recipient: "player" }] };
        this.replacePet(pet.receive(support, this.now));
        this.recordPetSkillVisual(pet, { target: pet.id, position: pet.position, effect: "heal", skillId: skill.id });
        break;
      }
      case "guard-owner": {
        if (!this.petCanStrike(pet, this.state.position, skill.range > 0 ? skill.range : PET_LEASH)) return false;
        const status: CombatStatus = { id: 50_000 + skill.id, label: skill.name, kind: "buff", durationMs: effect.durationMs,
          presentationId: skill.id === 690 ? 372 : 373, iconUrl: petSkillIconUrl(skill.id), clientDescription: skill.description,
          petSource: pet.id, redirectToPet: true, absorb: { percent: effect.percent, amount: pet.hp } };
        this.combat.command({ type: "applyStatus", recipient: "player", status }, this.now);
        this.recordPetSkillVisual(pet, { target: this.ownerPeerId(), position: this.state.position, effect: "buff", skillId: skill.id });
        break;
      }
      case "cleanse-owner": {
        if (!this.petCanStrike(pet, this.state.position, skill.range)) return false;
        if (!this.state.statuses.player.some(({ status }) => isPetCleanseStatus(status, effect.family))) return false;
        this.combat.command({ type: "petCleanse", family: effect.family }, this.now);
        this.recordPetSkillVisual(pet, { target: this.ownerPeerId(), position: this.state.position, effect: "buff", skillId: skill.id });
        break;
      }
      default: return false;
    }
    if (skill.cooldownMs > 0) this.combat.applyEncounter(current =>
      ({ ...current, cooldowns: { ...current.cooldowns, [key]: this.now + skill.cooldownMs } }));
    pet.actionUntil = this.now + PET_SKILL_ACTION_MS;
    this.dirty = true;
    return true;
  }

  private castPetSkill(record: PetRecord, id: number, ground?: ArenaPoint): ActionResult {
    const pet = this.worldPet;
    const skill = PET_SKILLS.get(id);
    if (!pet || pet.record.id !== record.id || pet.hp <= 0) return reject("pet_not_active", "Cần xuất chiến trân thú.");
    if (!skill || skill.kind !== "manual" || !record.skillIds.includes(id)) return reject("pet_skill_missing", "Kỹ năng trân thú chưa khả dụng.");
    const targetsGround = skill.effect.kind === "attack" && !!skill.effect.radius;
    if (targetsGround !== !!ground) return reject("pet_skill_target", targetsGround ? "Hãy chọn điểm trên mặt đất." : "Kỹ năng này không cần chọn điểm.");
    if (ground && (!this.map.canStand(ground) || !this.petCanStrike(pet, ground, skill.range))) {
      return reject("pet_ground_out_of_range", "Trân thú không thể thi triển tại điểm này.");
    }
    if ((this.state.cooldowns[petSkillCooldownKey(pet.record.id, skill)] ?? 0) > this.now) return reject("pet_skill_cooldown", "Kỹ năng đang hồi.");
    if (!this.performPetSkill(pet, skill, undefined, ground)) return reject("pet_cast_blocked", "Trân thú chưa thể dùng kỹ năng ở vị trí này.");
    return ok;
  }

  private resolvePetStrike(pet: ActiveWorldPet) {
    const strike = pet.strike;
    if (!strike || strike.at > this.now) return;
    pet.strike = undefined;
    if (pet.blocked) return;
    const area = strike.area;
    const targets = area ? enemiesInRange(this.state, area.position, area.radius, area.targetCap)
      .filter(target => !!this.petTargetPosition(target)) : strike.targets;
    if (area && pet.attack?.id === area.visualId) pet.attack = { ...pet.attack, targets };
    for (const victim of targets) {
      for (let count = 0; count < strike.hits && this.petTargetPosition(victim); count++) {
        this.basicPetStrike(pet, victim, strike.hit, strike.skill);
      }
    }
  }

  private activatePetPassive(pet: ActiveWorldPet, delta: number) {
    const before = pet.record;
    const skill = pet.activateIdlePassive(delta, this.now);
    if (!skill) return false;
    if (before !== pet.record) this.replacePet(pet.record);
    const owner = this.applyPetOwnerAura(pet, skill);
    this.recordPetSkillVisual(pet, { target: owner ? this.ownerPeerId() : pet.id,
      position: owner ? this.state.position : pet.position, effect: "buff", skillId: skill.id });
    this.dirty = true;
    return true;
  }

  private runPet(delta: number) {
    const pet = this.worldPet;
    if (!pet) return;
    const previous = pet.record;
    const advanced = pet.advance(this.now);
    if (advanced !== previous) this.replacePet(advanced);
    if (this.state.player.hp <= 0 || this.data.absentAt !== undefined) {
      pet.order = undefined;
      pet.strike = undefined;
      pet.moving = undefined;
      pet.clearFollowRoute();
      return;
    }
    if (pet.hp <= 0) {
      this.setPetRoster({ ...this.data.pets!, activePetId: null });
      return;
    }
    pet.activeMs += delta;
    if (pet.activeMs >= PET_HAPPINESS_INTERVAL_MS) {
      const decay = Math.floor(pet.activeMs / PET_HAPPINESS_INTERVAL_MS);
      pet.activeMs %= PET_HAPPINESS_INTERVAL_MS;
      if (pet.record.happiness > 0) this.replacePet({ ...pet.record, happiness: Math.max(0, pet.record.happiness - decay) });
    }
    const { flight, position } = this.state;
    // The owner stays at the takeoff point for combat until the flight completes.
    let owner = position;
    if (flight) {
      const progress = Math.max(0, Math.min(1, (this.now - flight.startedAt) / (flight.endsAt - flight.startedAt)));
      owner = { x: flight.from.x + progress * (flight.to.x - flight.from.x),
        z: flight.from.z + progress * (flight.to.z - flight.from.z) };
    }
    const ownerGapSquared = distanceSquared(owner, pet.position);
    const leash = PET_LEASH + pet.spacing.gap - PET_FOLLOW_GAP;
    if (ownerGapSquared > leash * leash) {
      pet.position = this.petHome(pet.spacing.gap, owner);
      pet.heading = this.data.heading;
      pet.moving = undefined;
      pet.followMode = 1;
      pet.followGoal = undefined;
      pet.clearFollowRoute();
      pet.lastFollowSearch = undefined;
      pet.order = undefined;
      pet.strike = undefined;
      return;
    }
    this.resolvePetStrike(pet);
    if (pet.strike || pet.actionUntil > this.now) {
      pet.moving = undefined;
      return;
    }
    const target = pet.order && pet.order.until > this.now && pet.order.target;
    const aim = target ? this.petTargetPosition(target) : undefined;
    if (flight || !target || !aim || !withinRange(owner, aim, PET_LEASH) || this.state.mounted) {
      pet.order = undefined;
      if (this.activatePetPassive(pet, delta)) return;
      this.followOwner(pet, owner, ownerGapSquared, delta);
      return;
    }
    pet.followGoal = undefined;
    pet.followMode = 1;
    pet.clearFollowRoute();
    if (!this.petCanStrike(pet, aim, PET_MELEE_RANGE)) {
      this.movePet(pet, aim, 0, delta);
      if (!this.petCanStrike(pet, aim, PET_MELEE_RANGE)) return;
    }
    pet.moving = undefined;
    if (pet.blocked || pet.strikeAt > this.now) return;
    pet.strikeAt = this.now + PET_ATTACK_INTERVAL_MS;
    pet.heading = Math.atan2(aim.x - pet.position.x, aim.z - pet.position.z);
    for (const id of pet.record.skillIds) {
      const skill = PET_SKILLS.get(id);
      if (!skill || skill.kind !== "automatic" || this.random() * 100 >= petSkillProcChance(skill, pet.record.temperament)) continue;
      if (this.performPetSkill(pet, skill, target) && skill.effect.kind === "attack") return;
    }
    pet.strike = { at: this.now + PET_BASIC_ATTACK_DELAY_MS, targets: [target], hits: 1 };
    pet.actionUntil = this.now + PET_SKILL_ACTION_MS;
    this.recordPetSkillVisual(pet, { target, position: aim, effect: "damage", hitAt: pet.strike.at });
  }

  private petIntent(intent: PetIntent): ActionResult {
    if (intent.type === "inspect") {
      const seen = this.resolvePet(intent.target);
      if (!seen) return reject("pet_out_of_range", "Trân thú đã ra xa.");
      const { record } = seen.pet;
      return { ok: true, pet: seen.world === this ? petDetails(record) : publicPetDetails(record) };
    }
    if (this.state.player.hp <= 0) return reject("player_defeated");
    if (this.duel) return reject("pet_unavailable", "Trân thú không được vào lôi đài.");
    if (this.fieldFighter) return reject("pet_unavailable", "Trân thú không được vào chiến trường.");
    const roster = this.data.pets ?? { pets: [], activePetId: null };
    const ownerLevel = this.equipment.character.level;
    if (intent.type === "hatch") {
      if (roster.pets.length >= petRosterLimit(ownerLevel)) return reject("pet_roster_full", "Bảng trân thú đã đầy.");
      const used = consumePetItem(this.equipment, intent.itemId);
      const egg = used && PET_EGGS_BY_ITEM.get(used.templateId);
      if (!used || !egg) return reject("pet_egg_missing", "Hãy chọn trứng trân thú trong túi.");
      if (ownerLevel < egg.level) return reject("pet_level", `Cần đạt cấp ${egg.level} để dùng trứng này.`);
      const outcomes = egg.speciesIds;
      const selection = outcomes.length === 1 ? 0 : Math.min(outcomes.length - 1, Math.floor(this.random() * outcomes.length));
      const pet = hatchPet(outcomes[selection], randomUUID(), this.random);
      if (!pet) return reject("pet_unavailable");
      this.equipment = used.state;
      this.setPetRoster({ ...roster, pets: [...roster.pets, pet] });
      return { ok: true, pet: petDetails(pet) };
    }
    const pet = roster.pets.find(pet => pet.id === intent.petId);
    if (!pet) return reject("pet_missing", "Trân thú này không có trong bảng của bạn.");
    switch (intent.type) {
      case "summon": return this.startPetSummon(pet);
      case "recall":
        if (this.pendingPetSummon?.petId === pet.id) this.combat.command({ type: "interrupt", reason: "cancel" }, this.now);
        if (roster.activePetId === pet.id) this.setPetRoster({ ...roster, activePetId: null });
        return ok;
      case "release":
        if (roster.activePetId === pet.id) {
          return reject("pet_release_active", "Thú quý đang tham chiến, không thể phóng sinh.");
        }
        if (this.pendingPetSummon?.petId === pet.id) {
          return reject("pet_release_busy", "Thú quý đang tiến hành thao tác khác, không thể phóng sinh.");
        }
        this.setPetRoster({ ...roster, pets: roster.pets.filter(entry => entry.id !== pet.id) });
        return { ok: true, message: "Các hạ đã phóng thích Trân Thú." };
      case "rename": {
        const name = petNameInput(intent.name);
        if (!name) return reject("pet_name", "Tên trân thú cần 2–12 ký tự hợp lệ.");
        const next = name === petDisplayName(pet) ? pet : { ...pet, name };
        this.replacePet(next);
        return { ok: true, pet: petDetails(next) };
      }
      case "allocate": {
        const next = allocatePetPoints(pet, intent.points);
        if (!next) return reject("pet_points", "Không đủ điểm thuộc tính để phân phối.");
        this.replacePet(next);
        return ok;
      }
      case "feed":
      case "play": {
        const next = intent.type === "feed" ? feedPet(pet) : playWithPet(pet);
        if (!next || next === pet) return reject("pet_food_unneeded", "Trân thú chưa cần dùng đan.");
        const used = consumePetItem(this.equipment, intent.itemId ?? PET_FOOD.itemId);
        if (!used || used.templateId !== PET_FOOD.itemId) return reject("pet_food_missing", "Cần Trân Thú Hồi Xuân Đan.");
        this.equipment = used.state;
        this.replacePet(next);
        return ok;
      }
      case "checkGrowth":
      case "reset":
      case "learn": {
        if (!this.nearNpc(VAN_DIEU_DIEU_NPC_ID)) return reject("npc_out_of_range", "Hãy đến gần Vân Diêu Diêu.");
        if (intent.type === "checkGrowth") {
          if (roster.activePetId === pet.id) return reject("pet_growth_active", petNpcUi.labels.growthActive);
          const next = revealPetGrowth(pet);
          if (next !== pet) {
            const wallet = petServiceWallet(this.equipment.wallet, PET_GROWTH_CHECK_FEE);
            if (!wallet) return reject("pet_gold", "Không đủ tiền để kiểm tra độ trưởng thành.");
            this.equipment = { ...this.equipment, revision: this.equipment.revision + 1, wallet };
            this.replacePet(next);
          }
          return { ok: true, pet: petDetails(next) };
        }
        if (intent.type === "reset") {
          if (isMutatedPet(pet)) return reject("pet_reset_mutation", "Trân thú biến dị không thể hoàn đồng.");
          if (roster.activePetId === pet.id) return reject("pet_reset_active", "Hãy thu hồi trân thú trước khi hoàn đồng.");
          const carryLevel = PET_SPECIES.get(pet.speciesId)?.carryLevel;
          if (carryLevel === undefined || carryLevel > PET_REBIRTH_SCROLL.maxCarryLevel) {
            return reject("pet_reset_level", "Thiên thư này không phù hợp với cấp mang theo của trân thú.");
          }
          const used = consumePetItem(this.equipment, intent.itemId);
          if (!used || used.templateId !== PET_REBIRTH_SCROLL.itemId) {
            return reject("pet_reset_scroll", `Cần ${PET_REBIRTH_SCROLL.name}.`);
          }
          const wallet = petServiceWallet(used.state.wallet, petResetFee(pet));
          if (!wallet) return reject("pet_gold", "Không đủ tiền để hoàn đồng.");
          const next = resetPet(pet, this.random);
          if (next === pet) return reject("pet_reset_blocked", "Trân thú này chưa thể hoàn đồng.");
          this.equipment = { ...used.state, wallet };
          this.replacePet(next);
          return { ok: true, pet: petDetails(next) };
        }
        if (roster.activePetId === pet.id) return reject("pet_learn_active", "Hãy thu hồi trân thú trước khi luyện kỹ năng.");
        const used = consumePetItem(this.equipment, intent.itemId);
        const book = used && PET_BOOKS_BY_ITEM.get(used.templateId);
        if (!used || !book) return reject("pet_book_missing", "Hãy chọn bí kíp trân thú trong túi.");
        const wallet = petServiceWallet(used.state.wallet, petSkillLessonFee(pet, book.id));
        if (!wallet) return reject("pet_gold", "Không đủ tiền để luyện kỹ năng.");
        const next = learnPetSkill(pet, book.id, this.random);
        if (!next || next === pet) return reject("pet_skill_rejected", "Trân thú chưa thể học kỹ năng này.");
        this.equipment = { ...used.state, wallet };
        this.replacePet(next);
        const [beforePet, beforeSkill, afterSkill] = petNpcUi.labels.learnSuccess.split("%s");
        return { ok: true, message: `${beforePet}${petDisplayName(next)}${beforeSkill}${book.name}${afterSkill}` };
      }
      case "cast": return this.castPetSkill(pet, intent.skillId, intent.ground);
    }
  }

  playerAppearance() { return this.appearance; }

  private changeAppearance(choice: AppearanceServiceChoice) {
    if (this.state.player.hp <= 0) return reject("player_defeated");
    if (!this.nearNpc(APPEARANCE_NPC_IDS[choice.kind])) return reject("npc_out_of_range");
    const appearance = this.appearance;
    if (!appearance) return reject("appearance_unavailable");

    let changed: Partial<LuoyangAppearance>;
    if (choice.kind === "hair") {
      if (!isAppearanceServiceHairColor(choice.color)) return reject("appearance_color", "Màu tóc này không hợp lệ.");
      if (choice.color === formatHairDye(hairDyeChannels(appearance.hairColor))) {
        return reject("appearance_unchanged", "Màu tóc chưa thay đổi.");
      }
      changed = { hairColor: choice.color };
    } else {
      const face = choice.kind === "face";
      const id = face ? choice.faceId : choice.hairId;
      if (!isAppearanceServiceStyle(appearance.gender, choice.kind, id)) return reject("appearance_style", "Kiểu diện mạo này không hợp lệ.");
      if ((face ? appearance.faceId : appearance.hairId) === id) return reject("appearance_unchanged", "Diện mạo chưa thay đổi.");
      changed = face ? { faceId: id } : { hairId: id };
    }

    if (this.equipment.wallet.gold < APPEARANCE_FEE) return reject("appearance_gold", "Không đủ 5 vàng.");
    this.equipment = { ...this.equipment, revision: this.equipment.revision + 1,
      wallet: { ...this.equipment.wallet, gold: this.equipment.wallet.gold - APPEARANCE_FEE } };
    this.appearance = { ...appearance, ...changed };
    this.changes.push({ type: "appearance", appearance: this.appearance });
    this.dirty = true;
    return { ok: true, message: "Đã thay đổi diện mạo." };
  }

  /** Kills add up for a few seconds, so that hunting does not send the whole bag on every kill. */
  private trainHiddenWeapon(experience: number) {
    this.weaponExp.amount += experience;
    if (this.now < this.weaponExp.flushAt) return;
    const soul = trainWornSoul(this.equipment, this.weaponExp.amount * SOUL_KILL_EXP, 0);
    if (soul) this.equipment = soul.state;
    const trained = trainWornHiddenWeapon(this.equipment, this.weaponExp.amount * HIDDEN_WEAPON_KILL_EXP, this.random);
    this.weaponExp = { amount: 0, flushAt: this.now + HIDDEN_WEAPON_TRAIN_MS };
    if (!trained && !soul) return;
    if (trained) this.equipment = trained.state;
    if (trained?.levels || soul?.changed) {
      this.combat.syncEquipment(this.equipment);
      this.syncOwnerPetAuras();
    }
    this.dirty = true;
  }

  private wearSoul() {
    const worn = trainWornSoul(this.equipment, 0, Math.floor(this.soulHits / SOUL_LIFE_HITS));
    this.soulHits %= SOUL_LIFE_HITS;
    if (!worn) return;
    this.equipment = worn.state;
    if (worn.changed) this.combat.syncEquipment(this.equipment);
    this.dirty = true;
  }

  private nearForge(service: ForgeService) {
    return this.town && !this.data.challengeEntry && withinRange(this.state.position, FORGE_NPCS[service].point, FORGE_NPC_RANGE);
  }

  /** Guild members nearby eat with the one who sets the feast. */
  private shareFeast(itemId: number) {
    const { guild } = this.data;
    if (!guild) return;
    const guests = [...this.multiplayer?.connectedPeers?.() ?? []].flatMap(peer => {
      const { map, instance, position, challenging } = peer.world.peerPosition();
      const far = distance(position, this.state.position);
      return peer.world === this || peer.world.guild() !== guild || peer.world.state.player.hp <= 0 || challenging || map !== this.data.map || instance !== this.duel?.id || far > FEAST_RANGE
        ? [] : [{ peer, far }];
    }).sort((a, b) => a.far - b.far).slice(0, FEAST_GUESTS - 1);
    for (const { peer } of guests) {
      peer.world.incomingFeasts.push(itemId);
      peer.wake();
    }
  }

  private joinFeasts() {
    if (!this.incomingFeasts.length) return;
    for (const itemId of this.incomingFeasts.splice(0)) this.combat.command({ type: "joinFeast", itemId }, this.now);
    this.dirty = true;
  }

  private equipmentAction(action: EquipmentAction) {
    if (this.state.player.hp <= 0) return reject("player_defeated");
    // An idle combat session can lag behind the world clock between status deadlines.
    const combat = this.state.now === this.now ? this.state : { ...this.state, now: this.now };
    const result = applyEquipmentAction(this.equipment, action, {
      nearTokenNpc: this.town && !this.data.challengeEntry && withinRange(this.state.position, TOKEN_NPC.point, TOKEN_NPC_RANGE),
      nearTattooNpc: this.town && !this.data.challengeEntry && withinRange(this.state.position, TATTOO_NPC.point, TATTOO_NPC_RANGE),
      nearRefineNpc: this.nearForge("refine"), nearEngravingNpc: this.nearForge("engraving"), nearSoulNpc: this.nearForge("soul"),
      nearHiddenWeaponNpc: this.nearNpc(HIDDEN_WEAPON_NPC_ID),
      nearGemNpc: this.nearNpc(GEM_NPC_ID), nearHealer: this.nearNpc(LONG_BA_THIEN.id), nearPharmacy: this.nearNpc(PHARMACY_NPC_ID), inTown: this.town,
      random: this.random, combat, schoolId: combat.schoolId, day: hoaDangDay(this.now) });
    if (!result.ok) return reject("equipment_rejected", result.message);
    if (result.state !== this.equipment) {
      this.equipment = result.state;
      this.combat.syncEquipment(this.equipment);
      if (action.type === "equip" || action.type === "unequip" || action.type === "allocatePoints" ||
          action.type === "socket" || action.type === "removeGem" || action.type === "grantSet" || /^(?:token|hiddenWeapon|tattoo|refine|engraving|soul|phantom)/.test(action.type)) this.syncOwnerPetAuras();
      if (!this.equipment.equipped[MOUNT_SLOT]) this.combat.dismount(this.now);
      if (result.recovery) this.combat.command({ type: "useRecovery", ...result.recovery }, this.now);
      if (result.medicineId !== undefined) {
        this.combat.command({ type: "useMedicine", itemId: result.medicineId }, this.now);
        const medicine = npcMedicine(result.medicineId);
        if (medicine?.effect.kind === "provision" && medicine.effect.provision.feast) this.shareFeast(medicine.id);
      }
      if (result.voucherContact) this.changes.push({ type: "auto_voucher_contact", ...result.voucherContact });
      if (action.type === "treatAtHealer") this.combat.command({ type: "treatment" }, this.now);
      this.dirty = true;
    }
    return { ok: true, message: result.message };
  }

  private equipmentIntent(intent: EquipmentIntent) {
    if (intent.type === "treatAtHealer") {
      return this.equipmentAction({ ...intent, fee: quoteTreatment(this.equipment.character.level, this.state) ?? 0 });
    }
    return this.equipmentAction(intent);
  }

  hoaDangState() { return this.data.hoaDang ?? {}; }

  hoaDangStatus(now = this.now): HoaDangPlayerStatus {
    const { claimedDay, protectedUntil = 0, placing, lastPlace, breaking, lastBreak } = this.hoaDangState();
    return { canClaim: claimedDay !== hoaDangDay(now), protectedUntil, placing, lastPlace, breaking, lastBreak };
  }

  saveHoaDang(state: HoaDangPlayerState) {
    this.data.hoaDang = state;
    this.dirty = true;
  }

  hoaDangPosition() {
    const point = this.state.position;
    if (this.town && !this.data.challengeEntry && this.state.player.hp > 0 && !this.state.flight &&
      inHoaDangPlaza(point) && this.map.canStand(point)) return point;
  }

  hoaDangCastPosition() {
    if (this.data.absentAt === undefined && !this.state.mounted && !this.state.cast &&
        combatAllowsMovement(this.state, this.now) && !combatPreventsActionPose(this.state, this.now)) return this.hoaDangPosition();
  }

  private castingHoaDang() { return !!(this.data.hoaDang?.placing || this.data.hoaDang?.breaking); }

  startHoaDangPlace(placing: HoaDangPlaceView) {
    this.stop();
    this.peerJump = undefined;
    this.saveHoaDang({ ...this.hoaDangState(), placing, lastPlace: undefined });
  }

  startHoaDangBreak(breaking: HoaDangBreakView) {
    this.stop();
    this.peerJump = undefined;
    const { position } = this.state;
    if (!walkGoalsMatch(position, breaking.position, 0.01)) {
      this.data.heading = Math.atan2(breaking.position.x - position.x, breaking.position.z - position.z);
    }
    this.saveHoaDang({ ...this.hoaDangState(), breaking, lastBreak: undefined });
  }

  hoaDangCastDueAt() {
    return Math.min(this.data.hoaDang?.placing?.completesAt ?? Infinity, this.data.hoaDang?.breaking?.completesAt ?? Infinity);
  }

  finishHoaDangPlace(at: number, message: string, ok: boolean) {
    this.saveHoaDang({ ...this.hoaDangState(), placing: undefined, lastPlace: { at, message, ok } });
  }

  finishHoaDangBreak(at: number, message: string, ok: boolean) {
    this.saveHoaDang({ ...this.hoaDangState(), breaking: undefined, lastBreak: { at, message, ok } });
  }

  private cancelHoaDangCasts(at = this.now) {
    if (this.data.hoaDang?.placing) this.finishHoaDangPlace(at, "Đã hủy thắp Hoa Đăng.", false);
    if (this.data.hoaDang?.breaking) this.finishHoaDangBreak(at, "Đã hủy vận khí phá Long Đăng.", false);
  }

  nearHoanini(point: ArenaPoint) {
    const npc = this.geography.npcs.get(HOANINI_ID);
    return !!npc && distance(point, npc) <= HOA_DANG_REACH;
  }

  applyInventoryActions(actions: readonly Extract<EquipmentAction, { type: "grantHoaDang" | "consumeHoaDang" | "pickupLoot" }>[]): ActionResult {
    let equipment = this.equipment;
    for (const action of actions) {
      const result = applyEquipmentAction(equipment, action, { schoolId: this.state.schoolId });
      if (!result.ok) return reject("equipment_rejected", result.message);
      equipment = result.state;
    }
    this.equipment = equipment;
    this.combat.syncEquipment(equipment);
    this.dirty = true;
    return ok;
  }

  private pickup(id: string, all = false) {
    const hunt = this.hunt;
    if (!hunt || this.state.flight || this.state.player.hp <= 0) return reject("loot_unavailable");
    let result = reject("loot_unavailable");
    const drops = hunt.reservePickups(id, this.state.position, drops => {
      if (drops.some(bag => this.data.collectedLoot?.[bag.id] === bag.expiresAt)) return false;
      result = drops.length === 1
        ? this.equipmentAction({ type: "pickupLoot", item: drops[0].item })
        : this.applyInventoryActions(drops.map(bag => ({ type: "pickupLoot", item: bag.item })));
      return result.ok;
    }, this.now, this.multiplayer?.playerId, all);
    if (!drops) return result;
    for (const bag of drops) {
      if (this.multiplayer) {
        this.pickups.add(bag.id);
        (this.data.collectedLoot ??= {})[bag.id] = bag.expiresAt;
        if ("voucherSerial" in bag.item) this.recordVoucherPickup(bag.item.voucherSerial, bag.id, this.now);
      } else hunt.finishPickup(bag.id, true);
    }
    return drops.length === 1 ? result : { ok: true, message: "Đã nhặt hết vật phẩm trong bọc." };
  }

  private availableBags() {
    const hunt = this.hunt;
    if (!hunt) return [];
    const bags = this.multiplayer ? hunt.bagsFor(this.multiplayer.playerId) : hunt.bags();
    return [...bags].filter(bag => bag.expiresAt > this.now && this.data.collectedLoot?.[bag.id] !== bag.expiresAt);
  }

  private runAuto(moving: boolean) {
    const state = this.state;
    if (!this.auto.enabled || state.player.hp <= 0 || state.flight || combatDisorientation(state, this.now) ||
      !shouldCheckAuto(this.now, this.lastAutoAt, state.recoveryUntil)) return;
    this.lastAutoAt = this.now;
    const wallet = this.equipment.wallet;
    const chosen = autoRecoveryItem(state, this.equipment, this.auto);
    if (chosen !== undefined && this.equipmentAction({ type: "useRecovery", itemId: chosen }).ok) {
      this.changes.push({ type: "auto_equipment", action: "useRecovery", before: wallet, after: this.equipment.wallet, itemId: chosen });
      return;
    }
    if (this.data.map !== "songshan" || this.direction || (moving && this.path.length) || state.cast || state.recoveryUntil > this.now) return;
    if (this.auto.loot) {
      const bag = nearbyAutoTargets(this.availableBags(), state.position)[0]?.target;
      if (bag) {
        if (distance(state.position, bag.position) <= SONGSHAN_PICKUP_RANGE) {
          if (this.pickup(bag.id).ok) this.changes.push({ type: "auto_equipment", action: "pickUp", before: wallet,
            after: this.equipment.wallet, itemId: bag.id });
        } else this.setGoal(bag.position);
        return;
      }
    }
    if (!this.auto.attack || state.mounted) return;
    const mob = nearbyAutoTargets(this.songshan.mobsNear(state.position, AUTO_SCAN_RANGE), state.position).find(entry => entry.target.hp > 0);
    if (!mob) return;
    const defaultAttack = this.combat.defaultAttackSkill();
    const available = autoAttackOptions(CATALOG, state.schoolId);
    const choices = this.auto.skills.map(id => available.find(skill => skill.id === id)).filter(skill => skill !== undefined);
    if (defaultAttack && !choices.some(skill => skill.id === defaultAttack.id)) choices.push(defaultAttack);
    if (!choices.length || !this.chooseTarget(`mob:${mob.target.id}`)) return;
    for (const skill of choices) {
      if (canStartSkill(this.state, skill, this.now)) { this.cast(skill.id); return; }
    }
    const approach = choices.find(skill => skillReach(state, skill) < mob.distance && (!skill.requiresWeapon || this.state.player.armed));
    if (approach && mob.distance > 0) {
      const fraction = (mob.distance - Math.max(0.45, skillReach(state, approach) - 0.35)) / mob.distance;
      this.setGoal({ x: state.position.x + (mob.target.position.x - state.position.x) * fraction,
        z: state.position.z + (mob.target.position.z - state.position.z) * fraction });
    }
  }

  isWalking() { return this.path.length > 0; }

  private hasGoal(point: ArenaPoint) {
    const current = this.path.at(-1);
    return !!current && (walkGoalsMatch(current, point) || walkGoalsMatch(this.walkTarget, point));
  }

  private setGoal(point: ArenaPoint, planned?: ArenaPoint[]) {
    if (!combatAllowsMovement(this.state, this.now)) return false;
    if (this.hasGoal(point)) return true;
    if (this.town && this.guards.blocksEntry(this.state.position, point)) return false;
    const path = planned ?? (this.multiplayer ? this.map.playerRoute(this.state.position, point) : this.map.route(this.state.position, point));
    if (!path.length) return false;
    this.direction = undefined;
    this.heldDirection = undefined;
    this.path = path;
    this.walkTarget = point;
    this.combat.stopDefaultAttack();
    return true;
  }

  private checkPortal() {
    const map = GAME_MAPS[this.data.map];
    const gap = distance(this.state.position, map.gate);
    if (gap > PORTAL_RADIUS + 1) this.portalArmed = true;
    if (this.data.absentAt === undefined && this.portalArmed && gap <= PORTAL_RADIUS && !combatDisorientation(this.state, this.now)) {
      this.portal(map.destination);
    }
  }

  private portal(destination: GameMapId) {
    const map = GAME_MAPS[this.data.map];
    if (destination !== map.destination || distance(this.state.position, map.gate) > PORTAL_RADIUS ||
      this.state.flight || this.state.player.hp <= 0 || this.fighting) return reject("portal_unavailable");
    this.changeMap(destination, GAME_MAPS[destination].arrival);
    return ok;
  }

  private changeMap(map: GameMapId, point: ArenaPoint) {
    this.resetPeerPresentation();
    if (map === this.data.map && distance(this.state.position, point) > 0.001) this.markPeerRelocation();
    if (!this.multiplayer) this.hunt?.leave(this.now);
    this.combat.leaveScene();
    this.data.challengeEntry = undefined;
    this.data.map = map;
    this.combat.command({ type: "syncPosition", position: point }, this.now);
    this.portalArmed = false;
    this.lastTargetSync = 0;
    this.huntHits = [];
    this.stop();
    this.dirty = true;
  }

  private rebirth() {
    if (this.state.defeatedAt === undefined || this.duel || this.fieldFighter) return reject("invalid_state");
    this.combat.command({ type: "releaseSpirit" }, this.now);
    this.changeMap("luoyang", RELIVE_POINT);
    this.resetEncounter();
    return ok;
  }

  /** Tell the other world that its player must see a change now. */
  private wakeDuelPeer(id: PeerRecipient) { this.multiplayer?.lookupPeer?.(id)?.wake(); }

  private showDuel(notice?: string) {
    if (notice) this.duelNotice = { id: (this.duelNotice?.id ?? 0) + 1, text: notice };
    const duel = this.duel;
    const foe = duel?.fighters.find(world => world !== this);
    const { outcome } = duel ?? {};
    this.duelInfo = {
      invite: this.duelInvite, sent: this.duelSent, notice: this.duelNotice,
      ...(duel && foe && { match: { id: duel.id, opponent: foe.ownerPeerId(), name: foe.equipment.character.name,
        startsAt: duel.startsAt, endsAt: duel.endsAt,
        ...(outcome && { outcome: { ending: outcome.ending, leaveAt: outcome.leaveAt,
          result: !outcome.winner ? "draw" as const : outcome.winner === this.ownerPeerId() ? "won" as const : "lost" as const } }) } }),
    };
  }

  private duelBlocker() {
    if (this.duel) return "đang tỷ võ trên lôi đài";
    if (this.warFighter) return `đang ở ${this.warFighter.field.name}`;
    if (this.tongLieuFighter) return "đang đánh trận Tống Liêu";
    if (this.data.absentAt !== undefined) return "đang mất kết nối";
    if (this.state.player.hp <= 0) return "đang bị thương nặng";
    if (this.data.challengeEntry || this.fighting) return "đang khiêu chiến Thiên Tử";
    if (this.fightingBachLamHy) return "đang giao chiến với Bạch Lâm Hy";
    if (this.state.flight) return "đang khinh công";
    if (this.castingHoaDang()) return "đang dự Hội Hoa Đăng";
    if (this.state.schoolId === null) return "chưa gia nhập môn phái";
  }

  private duelIntent(intent: DuelIntent): ActionResult {
    if (!this.multiplayer) return reject("duel_unavailable", "Chưa thể tỷ võ lúc này.");
    if (intent.type === "leave") {
      if (!this.duel) return reject("invalid_state");
      this.leaveDuel();
      return ok;
    }
    const id = intent.type === "challenge" ? intent.target : intent.from;
    const invited = this.duelInvite?.peer === id && this.duelInvite.expiresAt > this.now ? this.duelInvite : undefined;
    if (intent.type === "answer" && !invited) return reject("duel_unavailable", "Lời mời tỷ võ đã hết hạn.");
    const peer = this.multiplayer.lookupPeer?.(id)?.world;
    if (intent.type === "answer" && !intent.accept) {
      this.duelInvite = undefined;
      this.showDuel();
      peer?.closeDuelRequest(this.ownerPeerId(), `${this.equipment.character.name} đã từ chối tỷ võ.`);
      return ok;
    }
    const reason = this.duelBlocker();
    if (reason) return reject("duel_unavailable", `Các hạ ${reason}, chưa thể tỷ võ.`);
    if (!peer || peer === this) return reject("duel_unavailable", "Đối thủ không còn ở đây.");
    const name = peer.equipment.character.name;
    const peerReason = peer.duelBlocker();
    if (peerReason) return reject("duel_unavailable", `${name} ${peerReason}, chưa thể tỷ võ.`);
    // Challenging someone who has just challenged you is the same as accepting.
    if (invited) {
      this.startDuel(peer);
      return ok;
    }
    if (!this.resolvePeer(id)) return reject("duel_unavailable", "Đối thủ ở quá xa.");
    if (this.duelSent) return reject("duel_unavailable", `Đang chờ ${this.duelSent.name} trả lời.`);
    if (peer.duelInvite) return reject("duel_unavailable", `${name} đang có một lời mời khác.`);
    const expiresAt = this.now + DUEL_INVITE_MS;
    this.duelSent = peer.duelInviteCard(expiresAt);
    peer.duelInvite = this.duelInviteCard(expiresAt);
    this.showDuel();
    peer.showDuel();
    this.wakeDuelPeer(id);
    return { ok: true, message: `Đã mời ${name} tỷ võ.` };
  }

  private duelInviteCard(expiresAt: number): DuelInvite {
    const { name, level } = this.equipment.character;
    return { peer: this.ownerPeerId(), name, level, schoolId: this.state.schoolId, expiresAt };
  }

  private closeDuelRequest(peer: PeerRecipient, notice?: string) {
    if (this.duelSent?.peer !== peer && this.duelInvite?.peer !== peer) return;
    if (this.duelSent?.peer === peer) this.duelSent = undefined;
    if (this.duelInvite?.peer === peer) this.duelInvite = undefined;
    this.showDuel(notice);
    this.multiplayer?.lookupPeer?.(this.ownerPeerId())?.wake();
  }

  private startDuel(challenger: GameWorld) {
    const startsAt = this.now + DUEL_COUNTDOWN_MS;
    const duel: Duel = { id: randomUUID(), startsAt, endsAt: startsAt + DUEL_LIMIT_MS, fighters: [challenger, this] };
    for (const [index, world] of duel.fighters.entries()) {
      // Anyone else waiting on either fighter gets an answer.
      for (const request of [world.duelInvite, world.duelSent]) {
        if (request) this.multiplayer?.lookupPeer?.(request.peer)?.world.closeDuelRequest(world.ownerPeerId(),
          duel.fighters.some(fighter => fighter.ownerPeerId() === request.peer) ? undefined : `${world.equipment.character.name} đã vào lôi đài.`);
      }
      world.duelInvite = undefined;
      world.duelSent = undefined;
      world.enterDuel(duel, index);
    }
    this.wakeDuelPeer(challenger.ownerPeerId());
  }

  private enterDuel(duel: Duel, corner: number) {
    const { hp, mp, rage } = this.state.player;
    const petId = this.data.pets?.activePetId ?? undefined;
    this.data.duelReturn = { map: this.data.map, position: { ...this.state.position }, heading: this.data.heading, hp, mp, rage, petId };
    if (petId && this.data.pets) this.setPetRoster({ ...this.data.pets, activePetId: null });
    this.combat.dismount(this.now);
    this.changeMap("loidai", DUEL_CORNERS[corner]);
    this.lastPosition = this.state.position;
    this.data.heading = corner ? -Math.PI / 2 : Math.PI / 2;
    this.combat.command({ type: "treatment" }, this.now);
    this.combat.syncMobs([], this.map.bounds, this.now);
    this.duel = duel;
    this.showDuel();
  }

  private get duelFoe() {
    return this.duel?.fighters.find(world => world !== this);
  }

  // Both worlds run in one thread and never interleave inside a turn. The turn starts from the
  // opponent's current state and hands every change back before the opponent can run.
  private beginDuelTurn(wanted?: Recipient | null) {
    if (this.fieldFighter) {
      this.beginWarTurn(this.fieldFighter, wanted);
      return;
    }
    const duel = this.duel;
    const foe = this.duelFoe;
    if (!duel || !foe || duel.outcome || this.now < duel.startsAt) return;
    const { name, level } = foe.equipment.character;
    this.combat.applyEncounter(state => pullDuelOpponent(state, duelRecipient(this.ownerPeerId()), {
      id: duelRecipient(foe.ownerPeerId()), name, level, portraitUrl: luoyangPortrait(foe.appearance?.avatarId), state: foe.state }));
    this.duelTurn = { state: this.state, firstEventId: this.state.nextId };
  }

  private endDuelTurn() {
    const turn = this.duelTurn;
    this.duelTurn = undefined;
    if (!turn) return;
    if (this.fieldFighter) {
      this.endWarTurn(this.fieldFighter, turn);
      return;
    }
    const foe = this.duelFoe;
    if (foe && !this.duel?.outcome) this.handBack(foe, turn);
  }

  private handBack(foe: GameWorld, turn: NonNullable<GameWorld["duelTurn"]>) {
    const self = duelRecipient(this.ownerPeerId());
    const id = duelRecipient(foe.ownerPeerId());
    const before = turn.state.mobs?.[id];
    const after = this.state.mobs?.[id];
    if (!before || !after) return;
    const first = foe.state.nextId;
    foe.combat.applyEncounter(state => pushDuelOpponent(this.state, state, self, id, turn.firstEventId, CATALOG));
    const moved = distance(before.position, after.position) > 0.001;
    if (moved) {
      const from = foe.state.position;
      const landing = foe.map.traceLanding(from, after.position) ?? from;
      foe.stop();
      foe.combat.applyEncounter(state => ({ ...state, flight: null }));
      foe.combat.command({ type: "syncPosition", position: landing }, foe.now);
      foe.lastPosition = foe.state.position;
      foe.markPeerRelocation();
    }
    if (foe.state.player.hp <= 0) foe.stopMovement();
    if (moved || foe.state.nextId !== first) {
      foe.dirty = true;
      this.wakeDuelPeer(foe.ownerPeerId());
    }
  }

  private updateDuel() {
    const expired = (request: DuelInvite | undefined) => !!request && request.expiresAt <= this.now;
    if (expired(this.duelInvite) || expired(this.duelSent)) {
      const notice = this.duelSent && expired(this.duelSent) ? `${this.duelSent.name} không trả lời lời mời tỷ võ.` : undefined;
      if (expired(this.duelInvite)) this.duelInvite = undefined;
      if (expired(this.duelSent)) this.duelSent = undefined;
      this.showDuel(notice);
    }
    const duel = this.duel;
    const foe = this.duelFoe;
    if (!duel || !foe) return;
    if (duel.outcome) {
      if (this.now >= duel.outcome.leaveAt) this.returnFromDuel();
      return;
    }
    const own = this.state.player;
    const other = foe.state.player;
    if (own.hp <= 0 || other.hp <= 0) {
      this.finishDuel("knockout", own.hp > 0 ? this : other.hp > 0 ? foe : undefined);
    } else if (foe.data.absentAt !== undefined && this.now >= foe.data.absentAt + DUEL_ABSENCE_MS) {
      this.finishDuel("forfeit", this);
    } else if (this.now >= duel.endsAt) {
      const leader = duelLeader(own, other);
      this.finishDuel("timeout", leader > 0 ? this : leader < 0 ? foe : undefined);
    }
  }

  private finishDuel(ending: DuelEnding, winner?: GameWorld) {
    const duel = this.duel;
    if (!duel || duel.outcome) return;
    duel.outcome = { ending, winner: winner?.ownerPeerId(), leaveAt: this.now + DUEL_RESULT_MS };
    for (const world of duel.fighters) {
      if (world.duel !== duel) continue;
      // Remaining projectiles, traps and poisons stop with the match.
      world.combat.leaveScene();
      world.combat.syncMobs([], world.map.bounds, world.now);
      world.stop();
      world.dirty = true;
      world.showDuel();
    }
    const foe = this.duelFoe;
    if (foe) this.wakeDuelPeer(foe.ownerPeerId());
  }

  /** Walking away from a live match loses it. */
  leaveDuel() {
    if (!this.duel) return;
    const live = !this.duel.outcome;
    const name = this.duelFoe?.equipment.character.name;
    this.finishDuel("forfeit", this.duelFoe);
    this.returnFromDuel();
    if (live) this.showDuel(`Các hạ đã nhận thua ${name}.`);
  }

  private returnFromDuel() {
    const back: DuelReturn | undefined = this.data.duelReturn;
    this.duel = undefined;
    this.duelTurn = undefined;
    this.data.duelReturn = undefined;
    if (this.state.defeatedAt !== undefined) this.combat.command({ type: "releaseSpirit" }, this.now);
    this.changeMap(back?.map ?? "luoyang", back?.position ?? RELIVE_POINT);
    this.lastPosition = this.state.position;
    if (back) {
      this.data.heading = back.heading;
      // The match starts everyone at full strength, so it must not double as free healing.
      this.combat.applyEncounter(state => ({ ...state, player: { ...state.player, hp: Math.max(1, Math.min(back.hp, state.player.maxHp)),
        mp: Math.min(back.mp, state.player.maxMp), rage: Math.min(back.rage, state.player.maxRage) } }));
      const roster = this.data.pets;
      if (back.petId && roster?.pets.some(pet => pet.id === back.petId)) this.setPetRoster({ ...roster, activePetId: back.petId });
    }
    this.showDuel();
    this.dirty = true;
  }

  private isRival(peer: PeerRecipient) {
    const self = this.fieldFighter;
    const other = this.rivalFighter(peer);
    return !!self && !!other && other.team !== self.team;
  }

  guild() { return this.data.guild; }
  /** Bots get theirs from the administrator instead of the steward. */
  setGuild(guild: GuildId) { this.data.guild = guild; }
  warState() { return this.warFighter; }
  tongLieuState() { return this.tongLieuFighter; }
  /** A condition laid on this player by something that has no turn of its own. */
  afflict(status: CombatStatus) { this.combat.command({ type: "applyStatus", recipient: "player", status }, this.now); }
  duelState() { return this.duelInfo; }
  /** Bots are never saved. */
  forgetChanges() {
    this.changes.length = 0;
    this.dirty = this.positionDirty = false;
  }
  combatState() { return this.state; }

  warPosition(now: number) {
    return { position: combatPosition(this.state, now), alive: this.state.player.hp > 0 };
  }

  private beginWarTurn(self: FieldFighter, wanted?: Recipient | null) {
    const state = this.state;
    let rivals: readonly FieldFighter[] = [];
    if (state.player.hp > 0 && self.protectedUntil <= this.now) {
      const keep = new Set<string>();
      for (const target of [wanted, state.selectedTarget, state.cast?.target, ...state.pendingHits.map(hit => hit.recipient)]) {
        if (target) keep.add(publicRecipient(target));
      }
      // Poisons tick on their caster's turn, however far the victim has run.
      for (const id of Object.keys(state.statuses)) {
        if (isDuelRecipient(id) && state.statuses[id]?.some(effect => effect.source === undefined)) keep.add(publicRecipient(id));
      }
      rivals = (this.tongLieuFighter ? this.multiplayer?.tonglieu?.rivals(self, state.position, this.now, keep)
        : this.warFighter?.field.rivals(this.warFighter, state.position, this.now, keep)) ?? [];
    }
    const own = duelRecipient(self.peerId);
    this.combat.applyEncounter(current => pullRivals(current, own, rivals.map(({ peerId, name, world }) => ({
      id: duelRecipient(peerId), name, level: world.equipment.character.level,
      portraitUrl: luoyangPortrait(world.appearance?.avatarId), state: world.state }))));
    this.duelTurn = { state: this.state, firstEventId: this.state.nextId };
  }

  private endWarTurn(self: FieldFighter, turn: NonNullable<GameWorld["duelTurn"]>) {
    if (this.state === turn.state) return;
    const struck = new Set<DuelRecipient>();
    const hurt = new Map<DuelRecipient, number>();
    for (const event of this.state.events) {
      if (event.id < turn.firstEventId || event.source || !isDuelRecipient(event.target)) continue;
      struck.add(event.target);
      if (event.kind === "damage" && event.amount) hurt.set(event.target, (hurt.get(event.target) ?? 0) + event.amount);
    }
    for (const id of Object.keys(turn.state.mobs ?? {})) {
      if (!isDuelRecipient(id) || (!struck.has(id) && !rivalChanged(turn.state, this.state, id))) continue;
      const rival = this.rivalFighter(publicRecipient(id) as PeerRecipient);
      if (!rival || rival.world.state.player.hp <= 0) continue;
      const amount = Math.min(rival.world.state.player.hp, hurt.get(id) ?? 0);
      this.handBack(rival.world, turn);
      const killed = rival.world.state.player.hp <= 0;
      const tonglieu = this.multiplayer?.tonglieu;
      if (this.tongLieuFighter && rival.world.tongLieuFighter && tonglieu) {
        if (amount) tonglieu.recordHit(this.tongLieuFighter, rival.world.tongLieuFighter, amount);
        if (killed) tonglieu.recordKill(this.tongLieuFighter, rival.world.tongLieuFighter);
      } else if (killed && this.warFighter) this.warFighter.field.recordKill(this.warFighter, rival as WarFighter, this.now);
    }
  }

  private updateWar() {
    const self = this.warFighter;
    if (self && this.state.defeatedAt !== undefined) {
      // A rival's blow is scored when it lands, so an unscored fall belongs to the boss or to lingering poison.
      if (!self.fallen) self.field.recordDeath(self, this.now);
      if (this.now >= this.state.defeatedAt + WAR_RELIVE_MS) this.warRespawn(self);
    }
    if (self?.fallen && this.state.player.hp > 0) self.fallen = undefined;
    this.updatePhoenix();
    this.showWar();
    this.showPhoenix();
  }

  private warTimes(self?: WarFighter) {
    return { reviveAt: this.state.defeatedAt === undefined ? undefined : this.state.defeatedAt + WAR_RELIVE_MS,
      protectedUntil: self && self.protectedUntil > this.now ? self.protectedUntil : undefined };
  }

  private updatePhoenix() {
    const field = this.multiplayer?.phoenix;
    const self = this.warFighter;
    if (!field || self?.field !== field) return;
    if (field.closing()) {
      this.leaveWar();
      return;
    }
    if (this.state.player.hp <= 0) return;
    const prize = field.takePrize(self);
    if (prize) field.hunt.dropPrize(prize.id, prize.items, this.state.position, this.now, self.id,
      bag => this.changes.push({ type: "loot_created", lootId: bag.id, itemId: bag.item.itemId }));
  }

  private showPhoenix() {
    const field = this.multiplayer?.phoenix;
    const self = this.warFighter && this.warFighter.field === field ? this.warFighter : undefined;
    if (!field || (!self && !this.phoenixInfo && !this.nearPhoenixNpc())) return;
    const shared = field.view();
    if (!shared) return;
    if (!self && !this.nearPhoenixNpc()) {
      this.phoenixInfo = undefined;
      return;
    }
    const { captures = 0, flags = 0 } = (self && field.contributionOf(self.id)) ?? {};
    const rewarded = !!self && field.rewarded(self);
    const prize = rewarded ? this.availableBags().find(bag => bag.id.startsWith("phoenix:")) : undefined;
    const next: PhoenixView = { ...shared, ...(self && { self: { kills: self.kills, deaths: self.deaths, captures, flags, ...this.warTimes(self),
      ...(field.carrying(self) && { carrying: true }), ...(rewarded && { rewarded }), ...(prize && { prize: prize.groupId ?? prize.id }) } }) };
    const old = this.phoenixInfo;
    if (old && old.scores === next.scores && old.flag === next.flag && old.crystals === next.crystals && old.feed === next.feed &&
        old.phase === next.phase && JSON.stringify(old.self) === JSON.stringify(next.self)) return;
    this.phoenixInfo = next;
  }

  private nearPhoenixNpc() {
    return this.town && !this.data.challengeEntry && withinRange(this.state.position, PHOENIX_NPC.point, PHOENIX_NPC_RANGE);
  }

  private phoenixIntent(intent: PhoenixIntent): ActionResult {
    const field = this.multiplayer?.phoenix;
    if (!field) return reject("war_unavailable", "Chưa thể vào Phượng Hoàng Cổ Thành lúc này.");
    const self = this.warFighter?.field === field ? this.warFighter : undefined;
    if (intent.type === "leave") {
      if (!self) return reject("invalid_state");
      this.leaveWar();
      return ok;
    }
    if (intent.type === "flag") {
      if (!self) return reject("invalid_state");
      const reason = field.takeFlag(self, this.now);
      if (reason) return reject("phoenix_flag", reason);
      this.combat.dismount(this.now);
      return { ok: true, message: "Đã đoạt Phượng Hoàng Kỳ. Mang về trụ của bang mình!" };
    }
    if (!this.nearPhoenixNpc()) return reject("npc_out_of_range", `Hãy tới gần ${PHOENIX_NPC.name}.`);
    if (intent.type === "join") {
      this.data.guild = intent.guild;
      this.dirty = true;
      return ok;
    }
    const reason = this.duelBlocker();
    if (reason) return reject("war_unavailable", `Các hạ ${reason}, chưa thể vào Phượng Hoàng Cổ Thành.`);
    if (!this.data.guild) return reject("war_guild", "Hãy chọn bang hội trước.");
    if (field.view()?.phase === "over") return reject("war_unavailable", "Trận vừa kết thúc. Xin đợi một lát rồi vào trận mới.");
    const home = PHOENIX_CORNER_OF_GUILD[GUILDS.findIndex(({ id }) => id === this.data.guild)] * 2;
    this.enterField(field, intent.gate ?? home + Math.floor(this.random() * 2));
    return ok;
  }

  private showWar() {
    const war = this.multiplayer?.war;
    const self = this.warFighter && this.warFighter.field === war ? this.warFighter : undefined;
    if (!war || (!self && !this.warInfo && !this.nearWarNpc())) return;
    const shared = war.view();
    if (!shared) return;
    if (!self && !this.nearWarNpc()) {
      this.warInfo = undefined;
      return;
    }
    const { reviveAt, protectedUntil } = this.warTimes(self);
    const old = this.warInfo;
    if (old && old.scores === shared.scores && old.boss === shared.boss && old.feed === shared.feed && !old.self === !self &&
        old.self?.kills === self?.kills && old.self?.deaths === self?.deaths &&
        (!self || (old.self?.reviveAt === reviveAt && old.self?.protectedUntil === protectedUntil))) return;
    this.warInfo = { ...shared, ...(self && { self: { kills: self.kills, deaths: self.deaths, reviveAt, protectedUntil } }) };
  }

  private nearTongLieuNpc() {
    return this.town && !this.data.challengeEntry && withinRange(this.state.position, TONGLIEU_NPC.point, TONGLIEU_NPC_RANGE);
  }

  private updateTongLieu() {
    const field = this.multiplayer?.tonglieu;
    if (!field) return;
    const playerId = this.multiplayer!.playerId;
    const seat = this.tongLieuFighter ? undefined : field.seatFor(playerId);
    if (seat) this.enterTongLieu(seat);
    const self = this.tongLieuFighter;
    if (self) {
      if (field.phase() === "idle" || field.phase() === "signup") this.leaveTongLieu(false);
      else this.holdTongLieuGround(field, self);
    }
    // Rolled when the match ended, perhaps while this player was away.
    const won = field.takeReward(playerId);
    if (won && won.at > (this.data.tongLieuPaidAt ?? 0)) {
      this.data.tongLieuReward = won;
      this.data.tongLieuPaidAt = won.at;
      this.dirty = true;
    }
    this.showTongLieu(field);
  }

  private holdTongLieuGround(field: TongLieuField, self: TongLieuFighter) {
    if (this.state.defeatedAt !== undefined) {
      if (!self.fallen) field.recordDeath(self);
      if (this.now >= this.state.defeatedAt + TONGLIEU_RELIVE_MS) this.respawnTongLieu(field, self);
    } else if (this.state.player.hp > 0) self.fallen = undefined;
    const { position } = this.state;
    if (!field.outOfBounds(self, position)) this.allowedPoint = position;
    else if (this.allowedPoint && !this.state.flight && this.state.player.hp > 0) {
      this.stop();
      this.combat.command({ type: "syncPosition", position: this.allowedPoint }, this.now);
      this.lastPosition = this.state.position;
      this.markPeerRelocation();
      this.positionDirty = true;
    }
  }

  private showTongLieu(field: TongLieuField) {
    const self = this.tongLieuFighter;
    const signed = field.isSigned(this.multiplayer!.playerId);
    const reward = this.data.tongLieuReward;
    const shared = self || signed || this.nearTongLieuNpc() ? field.view() : undefined;
    if (!shared) { this.tongLieuInfo = undefined; return; }
    const old = this.tongLieuInfo;
    let own: TongLieuView["self"];
    if (self) {
      own = { side: self.side, points: field.pointsOf(self), kills: self.seat.kills, deaths: self.seat.deaths, assists: self.seat.assists, rank: field.rank(self.id),
        reviveAt: this.state.defeatedAt === undefined ? undefined : this.state.defeatedAt + TONGLIEU_RELIVE_MS,
        protectedUntil: self.protectedUntil > this.now ? self.protectedUntil : undefined };
      const last = old?.self;
      if (last && (Object.keys(own) as (keyof typeof own)[]).every(key => own![key] === last[key])) own = last;
    }
    if (old && old.phase === shared.phase && old.feed === shared.feed && old.structures === shared.structures && old.signups === shared.signups &&
        old.until === shared.until && old.self === own && !!old.signed === signed && old.reward === reward) return;
    this.tongLieuInfo = { ...shared, ...(signed && { signed: true }), ...(own && { self: own }), ...(reward && { reward }) };
  }

  private tongLieuIntent(intent: TongLieuIntent): ActionResult {
    const field = this.multiplayer?.tonglieu;
    if (!field) return reject("tonglieu_unavailable", "Chưa thể đánh trận Tống Liêu lúc này.");
    const playerId = this.multiplayer!.playerId;
    if (intent.type === "leave") {
      if (!this.tongLieuFighter) return reject("invalid_state");
      this.leaveTongLieu(false);
      return { ok: true, message: "Đã rời trận Tống Liêu." };
    }
    if (intent.type === "cancel") {
      return field.cancel(playerId) ? { ok: true, message: "Đã hủy ghi danh Tống Liêu." } : reject("invalid_state", "Các hạ chưa ghi danh.");
    }
    if (!this.nearTongLieuNpc()) return reject("npc_out_of_range", `Hãy tới gần ${TONGLIEU_NPC.name}.`);
    const reward = this.data.tongLieuReward;
    if (intent.type === "claim") {
      if (!reward) return reject("tonglieu_reward", "Các hạ không có phần thưởng nào đang chờ.");
      const result = this.applyInventoryActions(reward.items.map(item => ({ type: "pickupLoot", item })));
      if (!result.ok) return result;
      this.data.tongLieuReward = undefined;
      return { ok: true, message: "Đã nhận thưởng Tống Liêu. Đồ nằm trong Tay nải." };
    }
    if (reward) return reject("tonglieu_reward", "Hãy nhận phần thưởng trận trước rồi mới ghi danh.");
    if (this.state.schoolId === null) return reject("tonglieu_school", "Hãy gia nhập môn phái trước.");
    if (field.phase() !== "signup") return reject("tonglieu_closed", "Chưa tới giờ ghi danh Tống Liêu.");
    field.signup(playerId, this.equipment.character.name, this.now);
    return { ok: true, message: "Đã ghi danh. Tới giờ, các hạ sẽ được đưa thẳng vào trận." };
  }

  private tongLieuCamp(field: TongLieuField, side: TongLieuFighter["side"]) {
    const { camp, heading } = field.camp(side);
    const map = this.geography.maps.tonglieu;
    for (let attempt = 0; attempt < 12; attempt++) {
      const point = { x: camp.x + (this.random() - 0.5) * 16, z: camp.z + (this.random() - 0.5) * 16 };
      if (map.canStand(point) && map.direct(camp, point)) return { point, heading };
    }
    return { point: { x: camp.x, z: camp.z }, heading };
  }

  private arriveInCamp(field: TongLieuField, side: TongLieuFighter["side"]) {
    const { point, heading } = this.tongLieuCamp(field, side);
    this.changeMap("tonglieu", point);
    this.data.heading = heading;
    this.lastPosition = this.allowedPoint = this.state.position;
    this.combat.command({ type: "treatment" }, this.now);
    this.combat.syncMobs([], this.map.bounds, this.now);
  }

  private enterTongLieu(seat: TongLieuSeat) {
    const field = this.multiplayer?.tonglieu;
    if (!field || this.tongLieuFighter || this.data.absentAt !== undefined) return;
    if (this.warFighter) this.leaveWar();
    if (this.duel) this.leaveDuel();
    if (this.state.defeatedAt !== undefined) this.combat.command({ type: "releaseSpirit" }, this.now);
    // Whatever cannot be dropped at once, such as the trial of the Emperor, holds the seat open for a while.
    if (this.duelBlocker()) return;
    this.sheathePet();
    this.closeRequests("Chiến Trường Tống Liêu");
    this.combat.dismount(this.now);
    this.arriveInCamp(field, seat.side);
    this.tongLieuFighter = field.join({ world: this, id: this.multiplayer!.playerId, peerId: this.ownerPeerId(), name: this.equipment.character.name }, seat, this.now);
  }

  private respawnTongLieu(field: TongLieuField, self: TongLieuFighter) {
    this.combat.command({ type: "releaseSpirit" }, this.now);
    this.arriveInCamp(field, self.side);
    self.fallen = undefined;
    self.protectedUntil = this.now + TONGLIEU_PROTECT_MS;
  }

  /** `coming` keeps the seat for a player whose connection dropped. */
  leaveTongLieu(coming: boolean) {
    const self = this.tongLieuFighter;
    if (!self) return;
    this.multiplayer?.tonglieu?.leave(self, this.now, coming);
    this.tongLieuFighter = undefined;
    this.duelTurn = undefined;
    this.allowedPoint = undefined;
    this.returnFromTongLieu();
  }

  private returnFromTongLieu() { this.returnFromWar({ x: TONGLIEU_NPC.point.x, z: TONGLIEU_NPC.point.z - 2 }); }

  private takeStarterSet(): ActionResult {
    if (this.data.starterSet) return reject("starter_set_taken", "Các hạ đã nhận bộ trang bị này rồi.");
    if (!this.town || this.data.challengeEntry || !withinRange(this.state.position, STARTER_NPC.point, STARTER_NPC_RANGE)) {
      return reject("npc_out_of_range", `Hãy tới gần ${STARTER_NPC.name}.`);
    }
    if (this.state.schoolId === null) return reject("starter_set_school", "Hãy gia nhập môn phái trước.");
    const result = this.equipmentAction({ type: "grantSet", items: starterSet(this.state.schoolId, this.random) });
    if (result.ok) this.data.starterSet = true;
    return result;
  }

  private nearWarNpc() {
    return this.town && !this.data.challengeEntry && withinRange(this.state.position, WAR_NPC.point, WAR_NPC_RANGE);
  }

  private warIntent(intent: WarIntent): ActionResult {
    if (!this.multiplayer?.war) return reject("war_unavailable", "Chưa thể vào Cổ Chiến Trường lúc này.");
    if (intent.type === "leave") {
      if (this.warFighter?.field !== this.multiplayer.war) return reject("invalid_state");
      this.leaveWar();
      return ok;
    }
    if (!this.nearWarNpc()) return reject("npc_out_of_range", "Hãy tới gần Sứ Giả Bang Chiến.");
    if (intent.type === "call") {
      return this.multiplayer.war.call(this.equipment.character.name, this.now)
        ? { ok: true, message: "Đã gọi bang chiến. Các bang đang chạy về Sứ Giả Bang Chiến." }
        : reject("war_called", "Bang chiến đã được gọi rồi, các bang đang vào trận.");
    }
    if (intent.type === "join") {
      this.data.guild = intent.guild;
      this.dirty = true;
      return ok;
    }
    const reason = this.duelBlocker();
    if (reason) return reject("war_unavailable", `Các hạ ${reason}, chưa thể vào Cổ Chiến Trường.`);
    if (!this.data.guild) return reject("war_guild", "Hãy chọn bang hội trước.");
    this.enterWar(intent.gate ?? undefined);
    return ok;
  }

  private warGate({ gates, map }: Battlefield, gate?: number) {
    const index = gate !== undefined && gates[gate] ? gate : Math.floor(this.random() * gates.length);
    const { x, z } = gates[index];
    const terrain = this.geography.maps[map];
    // Spread arrivals out so a crowd does not stand on one spot.
    for (let attempt = 0; attempt < 8; attempt++) {
      const point = { x: x + (this.random() - 0.5) * 8, z: z + (this.random() - 0.5) * 8 };
      if (terrain.canStand(point) && terrain.direct({ x, z }, point)) return { index, point };
    }
    return { index, point: { x, z } };
  }

  /** The caller has checked that the player may enter. */
  enterWar(gate?: number) {
    const war = this.multiplayer?.war;
    if (war) this.enterField(war, gate);
  }

  enterField(field: Battlefield, gate?: number) {
    const guild = this.data.guild;
    if (!guild || this.warFighter) return;
    this.sheathePet();
    this.closeRequests(field.name);
    this.combat.dismount(this.now);
    const { index, point } = this.warGate(field, gate);
    this.changeMap(field.map, point);
    this.lastPosition = this.state.position;
    this.combat.command({ type: "treatment" }, this.now);
    this.combat.syncMobs([], this.map.bounds, this.now);
    this.warFighter = field.join({ world: this, id: this.multiplayer!.playerId, peerId: this.ownerPeerId(), name: this.equipment.character.name,
      guild, protectedUntil: this.now + WAR_PROTECT_MS, gate: index });
  }

  /** The companion waits outside while its owner is on a battlefield. */
  private sheathePet() {
    const petId = this.data.pets?.activePetId;
    if (!petId || !this.data.pets) return;
    this.data.warPetId = petId;
    this.setPetRoster({ ...this.data.pets, activePetId: null });
  }

  private closeRequests(place: string) {
    for (const request of [this.duelInvite, this.duelSent]) {
      if (request) this.multiplayer?.lookupPeer?.(request.peer)?.world.closeDuelRequest(this.ownerPeerId(), `${this.equipment.character.name} đã vào ${place}.`);
    }
    if (!this.duelInvite && !this.duelSent) return;
    this.duelInvite = undefined;
    this.duelSent = undefined;
    this.showDuel();
  }

  private warRespawn(self: WarFighter) {
    this.combat.command({ type: "releaseSpirit" }, this.now);
    const { point } = this.warGate(self.field, self.gate);
    this.changeMap(self.field.map, point);
    this.lastPosition = this.state.position;
    this.combat.command({ type: "treatment" }, this.now);
    this.combat.syncMobs([], this.map.bounds, this.now);
    self.fallen = undefined;
    self.protectedUntil = this.now + WAR_PROTECT_MS;
  }

  leaveWar() {
    if (!this.warFighter) return;
    const { field, peerId } = this.warFighter;
    field.leave(peerId);
    this.warFighter = undefined;
    this.duelTurn = undefined;
    this.returnFromWar(field.entrance);
  }

  private returnFromWar(entrance: ArenaPoint) {
    if (this.state.defeatedAt !== undefined) this.combat.command({ type: "releaseSpirit" }, this.now);
    this.changeMap("luoyang", { x: entrance.x, z: entrance.z });
    this.lastPosition = this.state.position;
    const petId = this.data.warPetId;
    this.data.warPetId = undefined;
    const roster = this.data.pets;
    if (petId && roster?.pets.some(pet => pet.id === petId)) this.setPetRoster({ ...roster, activePetId: petId });
    this.dirty = true;
  }

  private resetEncounter() {
    this.combat.leaveScene();
    this.battle = createThienTuBattle(CATALOG, this.geography.maps.luoyang, thienTuTitles(this.random));
    this.guards = createThienTuGuardBattle(CATALOG, this.geography.maps.luoyang);
    this.dirty = true;
  }

  private challenge() {
    if (this.data.thienTuVictory) return reject("thien_tu_already_defeated");
    if (!this.challengeAccess || this.battle.phase() !== "waiting" || this.fighting || this.state.flight || this.state.player.hp <= 0 ||
      this.guards.phase() !== "cleared" ||
      distance(this.state.position, THIEN_TU_ROSTER[0].home) > THIEN_TU_INTERACTION_RANGE) return reject("encounter_unavailable");
    this.combat.dismount(this.now);
    this.combat.applyEncounter(state => this.battle.start(state, this.now, this.map.bounds, this.equipment.character.level));
    const boss = this.state.mobs?.[THIEN_TU];
    if (this.battle.phase() !== "fighting" || !boss) return reject("encounter_unavailable");
    const { id: season, cutoff } = currentSeason();
    const encounter = { id: randomUUID(), openingHp: boss.hp, startedAt: this.now, season, cutoff };
    this.data.encounter = encounter;
    this.changes.push({ type: "encounter_started", encounter, name: this.equipment.character.name });
    this.stop();
    return ok;
  }

  private closeEncounter(result: EncounterResult, at: number, defeatedByThienTu = false) {
    const encounter = this.data.encounter;
    if (!encounter) return;
    this.changes.push({ type: "encounter_ended", encounter, result, at,
      ...(defeatedByThienTu && { defeatedPlayer: this.equipment.character.name }) });
    this.data.encounter = undefined;
    this.dirty = true;
  }

  private validatedRouteHint(action: RouteAction, from: ArenaPoint) {
    const { hint, point } = action;
    if (!hint || hint.length > MAX_ROUTE_HINT_POINTS || !walkGoalsMatch(hint.at(-1), point, 0.05)) return;
    let total = 0;
    let start = from;
    for (const end of hint) {
      total += distance(start, end);
      if (total > 512 || !this.map.canStand(end) || !this.canTravel(start, end, true) || !this.map.canWalkDirect(start, end)) return;
      start = end;
    }
    return hint.map(point => ({ ...point }));
  }

  prepareRoute(action: RouteAction, signal?: AbortSignal): PreparedRoute | undefined | Promise<PreparedRoute> {
    if (signal?.aborted || !this.multiplayer || this.hasGoal(action.point) ||
        combatDisorientation(this.state, this.now) || combatMovementLocked(this.state, this.now) ||
        !combatAllowsMovement(this.state, this.now) || (this.town && this.guards.blocksEntry(this.state.position, action.point))) {
      return;
    }
    const map = this.data.map;
    const from = this.state.position;
    const hint = this.validatedRouteHint(action, from);
    if (hint) return { map, from, path: hint, hint: true };
    const search = this.map.schedulePlayerRoute(from, action.point, signal);
    return Array.isArray(search) ? { map, from, path: search } : search.then(path => ({ map, from, path }));
  }

  routeNeedsReplan(route: PreparedRoute) {
    const first = route.path[0];
    const position = this.state.position;
    return route.map === this.data.map && !!first && !walkGoalsMatch(position, route.from) &&
      (!this.canTravel(position, first, true) || !this.map.direct(position, first));
  }

  performPreparedRoute(action: RouteAction, route?: PreparedRoute, signal?: AbortSignal) {
    if (signal?.aborted) return reject("path_replaced");
    if (route && (route.map !== this.data.map || this.routeNeedsReplan(route))) return reject("invalid_path");
    return this.performPrepared(action, route?.path);
  }

  performScheduled(action: GameAction, signal?: AbortSignal): ActionResult | Promise<ActionResult> {
    if (action.type !== "goTo") return this.perform(action);
    const plan = (retry: boolean): ActionResult | Promise<ActionResult> => {
      const started = performance.now();
      const route = this.prepareRoute(action, signal);
      if (!(route instanceof Promise)) return this.performPreparedRoute(action, route, signal);
      return route.then(prepared => {
        if (signal?.aborted) return reject("path_replaced");
        // Time spent planning belongs to the previous movement, never the new route.
        this.advance(this.now + Math.floor(performance.now() - started));
        if (retry && this.routeNeedsReplan(prepared)) return plan(false);
        return this.performPreparedRoute(action, prepared, signal);
      });
    };
    return plan(true);
  }

  perform(action: GameAction): ActionResult {
    return this.performPrepared(action);
  }

  private performPrepared(action: GameAction, planned?: ArenaPoint[]): ActionResult {
    const map = this.data.map;
    // Attacking gives up the shelter of a fresh arrival.
    if (this.fieldFighter && (action.type === "cast" || action.type === "attack")) this.fieldFighter.protectedUntil = 0;
    this.beginDuelTurn(action.type === "select" || action.type === "attack" ? action.target : undefined);
    const result = this.applyAction(action, planned);
    this.endDuelTurn();
    if (result.ok && this.castingHoaDang() && (action.type === "goTo" || action.type === "cancel" || action.type === "jump" ||
        action.type === "cast" || action.type === "attack" || (action.type === "move" && !action.renew && !!(action.direction.x || action.direction.z)) ||
        !this.hoaDangCastPosition())) {
      this.cancelHoaDangCasts();
    }
    const walkStopped = this.combat.takeWalkStop();
    if (walkStopped) this.stopMovement();
    if (this.data.map !== map) {
      this.weaponShowcase = undefined;
      this.syncActivePet();
    }
    this.currentWeaponShowcase();
    return walkStopped && result.ok ? { ...result, walkStopped: true } : result;
  }

  private applyAction(action: GameAction, planned?: ArenaPoint[]): ActionResult {
    try {
      if (combatDisorientation(this.state, this.now)) {
        if (action.type === "goTo" || action.type === "leap" || action.type === "jump") return reject("movement_locked");
        if (action.type === "move" && (action.direction.x || action.direction.z)) return reject("movement_locked");
        if (action.type !== "move" && action.type !== "select" && action.type !== "cancel" &&
            action.type !== "autoSettings" && action.type !== "setShortcuts" && action.type !== "confirmThienTuVictory") {
          return reject("action_locked", "Đang bị Thất minh, không thể hành động.");
        }
      }
      if (this.hunt && (action.type === "select" || action.type === "attack" || action.type === "cast")) {
        this.syncHuntTargets(true);
      }
      switch (action.type) {
        case "move": {
          const { x, z } = action.direction;
          const length = Math.hypot(x, z);
          if (action.renew) {
            if (length && this.heldDirection && combatAllowsMovement(this.state, this.now) &&
                walkGoalsMatch(this.heldDirection, { x: x / length, z: z / length })) {
              this.direction = { point: this.heldDirection, until: this.now + CONTROL_TIMEOUT_MS };
            }
            return ok;
          }
          if (!length) {
            this.direction = undefined;
            this.heldDirection = undefined;
            this.walkedAt = -Infinity;
            return ok;
          }
          if (!combatAllowsMovement(this.state, this.now)) return reject("movement_blocked");
          this.combat.stopDefaultAttack();
          const lastStep = this.walkedAt;
          this.stopMovement();
          this.walkedAt = lastStep;
          this.data.heading = Math.atan2(x, z);
          this.heldDirection = { x: x / length, z: z / length };
          this.direction = { point: this.heldDirection, until: this.now + CONTROL_TIMEOUT_MS };
          return ok;
        }
        case "goTo":
          if (combatMovementLocked(this.state, this.now)) return reject("movement_locked");
          return this.setGoal(action.point, planned) ? ok : reject("invalid_path");
        case "select": return this.chooseTarget(action.target) ? ok : reject("invalid_target");
        case "cast": return this.cast(action.skillId, action.ground);
        case "leap": {
          const skill = CATALOG.schools.find(school => school.id === this.state.schoolId)?.skills.find(skill => skill.mobility === "lightStep");
          if (!skill) return reject("invalid_skill");
          const target = limitLightStepDestination(this.state.position, action.point, skill.range.max);
          const landing = this.trace(this.state.position, target);
          if (!landing) return reject("invalid_path");
          const before = this.state.flight;
          this.combat.command({ type: "lightStep", destination: landing, terrain: "walkable", baseMoveSpeed: DEFAULT_CLIENT_MOVE_SPEED }, this.now);
          if (this.state.flight === before || !this.state.flight) return reject("combat_blocked");
          const { from, to } = this.state.flight;
          this.data.heading = Math.atan2(to.x - from.x, to.z - from.z);
          this.peerJump = undefined;
          this.stop();
          return { ok: true, walkStopped: true };
        }
        case "jump": {
          if (!combatAllowsMovement(this.state, this.now) || this.state.cast) return reject("movement_locked");
          if (this.peerJump && this.now - this.peerJump.startedAt < PEER_JUMP_INTERVAL_MS) return reject("movement_locked");
          this.peerJump = { startedAt: this.now, moving: this.peerIsMoving() };
          return ok;
        }
        case "attack": {
          if (!this.chooseTarget(action.target) || !isHostileTarget(this.state, action.target)) return reject("invalid_target");
          const defaultAttack = this.combat.defaultAttackSkill();
          if (!defaultAttack) return reject("invalid_skill");
          this.combat.lockDefaultAttack();
          return this.cast(defaultAttack.id);
        }
        case "cancel":
          this.stop();
          if (this.worldPet) this.worldPet.order = undefined;
          this.combat.command({ type: "interrupt", reason: "cancel" }, this.now);
          return ok;
        case "cancelBuff": {
          const visible = this.state.statuses.player.find(entry => entry.instanceId === action.instanceId);
          if (!visible || !canCancelPlayerStatus(visible, this.now)) return reject("status_not_removable", "Hiệu ứng này không thể hủy.");
          this.combat.command(action, this.now);
          this.dirty = true;
          return ok;
        }
        case "mount": {
          if (!this.equipment.equipped[MOUNT_SLOT]) return reject("mount_required");
          const mounted = this.state.mounted;
          if (!mounted && this.warFighter && this.multiplayer?.phoenix?.carrying(this.warFighter)) return reject("combat_blocked", "Đang giữ cờ, không thể cưỡi ngựa.");
          const started = this.combat.toggleMount(this.now);
          return started || (mounted && !this.state.mounted) ? ok : reject("combat_blocked");
        }
        case "outfitVisibility": return ok; // Keep old clients connected when they send the retired shortcut.
        case "portal": return this.portal(action.destination);
        case "joinSchool": {
          if (!this.town || this.fighting || this.data.challengeEntry || this.state.player.hp <= 0 ||
            distance(this.state.position, TRAINER) > 3) return reject("npc_out_of_range");
          const school = CATALOG.schools.find(entry => entry.id === action.schoolId);
          if (!school) return reject("invalid_school");
          this.combat.join(school.id);
          this.equipment = { ...this.equipment, revision: this.equipment.revision + 1,
            character: { ...this.equipment.character, school: school.name } };
          this.combat.syncEquipment(this.equipment);
          this.syncOwnerPetAuras();
          return ok;
        }
        case "setShortcuts": {
          const { schoolId, slots } = action;
          if (schoolId !== this.state.schoolId) return reject("shortcut_school_changed");
          if (slots.length !== SHORTCUT_KEYS.length || SHORTCUT_KEYS.some((_, index) => {
            const id = slots[index];
            return id !== null && !canBindShortcut(CATALOG, schoolId, id);
          })) return reject("invalid_shortcuts");
          const key = schoolId ?? BASIC_SHORTCUT_PROFILE;
          const previous = this.data.shortcuts?.[key];
          if (previous && slots.every((id, index) => id === previous[index])) return ok;
          this.data.shortcuts = { ...this.data.shortcuts, [key]: [...slots] };
          this.dirty = true;
          return ok;
        }
        case "practiceTarget":
        case "practiceAction": {
          const { x, z } = this.state.position;
          if (!this.town || this.fighting || this.state.player.hp <= 0 || x < ARENA_BOUNDS.minX || x > ARENA_BOUNDS.maxX ||
            z < ARENA_BOUNDS.minZ || z > ARENA_BOUNDS.maxZ) return reject("npc_out_of_range");
          if (action.type === "practiceTarget") this.combat.command({ type: "setPracticeTarget", role: action.role ?? undefined }, this.now);
          else this.combat.command({ type: "practiceAction", action: action.command }, this.now);
          return ok;
        }
        case "duel": return this.duelIntent(action.intent);
        case "war": return this.warIntent(action.intent);
        case "tonglieu": return this.tongLieuIntent(action.intent);
        case "phoenix": return this.phoenixIntent(action.intent);
        case "starterSet": return this.takeStarterSet();
        case "challenge": return this.challenge();
        case "confirmThienTuVictory":
          if (!this.thienTuVictory) return reject("invalid_state");
          this.data.thienTuVictory = "acknowledged";
          return ok;
        case "rebirth": return this.rebirth();
        case "equipment": return this.equipmentIntent(action.intent);
        case "changeAppearance": return this.changeAppearance(action.choice);
        case "pet": return this.petIntent(action.intent);
        case "pickUp": return this.pickup(action.lootId, action.all);
        case "hoaDang": return reject("game_unavailable");
        case "autoSettings":
          this.auto = action.settings;
          if (!this.auto.enabled) this.stop();
          return ok;
      }
      return reject("invalid_action");
    } finally {
      if (action.type !== "move" && action.type !== "goTo" && action.type !== "autoSettings" &&
          action.type !== "jump" && action.type !== "outfitVisibility" && action.type !== "setShortcuts" && action.type !== "pet") this.dirty = true;
      this.consumeEvents();
    }
  }

  hasNonMovementCheckpoint() { return this.dirty || this.changes.length > 0; }
  drainPetExperience() {
    const awards = this.petExperience;
    this.petExperience = undefined;
    return awards;
  }
  commitRequired() { return this.positionDirty || this.hasNonMovementCheckpoint(); }
  mapId() { return this.data.map; }
  hasPriorityCheckpoint() {
    return this.changes.some(change => change.type === "boss_damage" ? !!change.killedBy : change.type !== "loot_created" || !this.multiplayer);
  }
  showVoucherDrop({ serial, dropKey, ground }: IssuedVoucherDrop, now = this.now) {
    if (!this.multiplayer || ground.expiresAt <= now) return;
    const hunt = ground.map === "luoyang" ? this.arena : this.songshan;
    hunt?.dropBossVoucher(dropKey, ground, this.multiplayer.playerId, serial);
  }
  recordVoucherPickup(serial: AutoRongVietVoucherSerial, dropKey: string, at: number) {
    this.changes.push({ type: "auto_voucher_picked_up", serial, dropKey, at });
  }
  finishPickups(ids: readonly string[], committed: boolean) {
    for (const id of ids) {
      this.songshan.finishPickup(id, committed);
      this.arena?.finishPickup(id, committed);
      this.multiplayer?.war?.hunt.finishPickup(id, committed);
      this.multiplayer?.phoenix?.hunt.finishPickup(id, committed);
    }
  }
  releaseUncommittedPickups() {
    this.finishPickups([...this.pickups], false);
    this.pickups.clear();
  }
  needsFastFrame() {
    return !!this.duel || !!this.fieldFighter || (!this.town && (!this.multiplayer || this.auto.enabled)) || this.fighting || this.guards.phase() === "returning" ||
      !!this.direction || this.path.length > 0 || isPeerRecipient(this.state.selectedTarget) || nextCombatDeadline(this.state) < Infinity ||
      this.huntHits.length > 0 || !!this.hunt?.hasMovingMobNear(this.state.position, MOB_VIEW_EXIT_RANGE) ||
      !!(this.worldPet?.moving || this.worldPet?.followPath || this.worldPet?.followSearch || this.worldPet?.order || this.worldPet?.strike ||
        (this.worldPet?.deadline ?? Infinity) <= this.now + 500);
  }

  visibleHuntMobs(previousIds?: ReadonlySet<string>) {
    const hunt = this.hunt;
    if (!hunt) return [];
    const { position } = this.state;
    if (!previousIds?.size) return hunt.mobsNear(position, MOB_VIEW_RANGE);
    return hunt.mobsNear(position, MOB_VIEW_EXIT_RANGE).filter(mob =>
      previousIds.has(mob.id) || withinRange(mob.position, position, MOB_VIEW_RANGE));
  }

  needsMobView(previous: WorldView, visibleMobs: readonly SongshanMob[]) {
    const hunt = this.hunt;
    return visibleMobs.length !== previous.mobs.length || visibleMobs.some((mob, index) => {
      const old = previous.mobs[index];
      return mob.id !== old.id || mob.hp !== old.hp || mob.hitAt !== old.hitAt || mob.disoriented !== old.disoriented ||
        (this.multiplayer ? hunt?.isClaimed(mob.id, this.multiplayer.playerId) : mob.claimed) !== old.claimed;
    });
  }

  needsFullView(previous: WorldView, visibleMobs = this.visibleHuntMobs()) {
    const state = this.state;
    const before = previous.combat;
    const visibleBoss = visibleMobs.find(mob => mob.spawn.id === BACH_LAM_HY_ID);
    const oldBoss = previous.mobs.find(mob => mob.spawn.id === BACH_LAM_HY_ID);
    const bossEffectSequence = visibleBoss && this.multiplayer ? this.hunt?.bossEffectSequence() : undefined;
    const targetId = isMobRecipient(state.selectedTarget) ? state.selectedTarget : undefined;
    const target = targetId ? state.mobs?.[targetId] : undefined;
    const oldTarget = targetId ? before.mobs?.[targetId] : undefined;
    const peerId = isPeerRecipient(state.selectedTarget) ? state.selectedTarget : undefined;
    const peer = peerId ? state.peers?.[peerId] : undefined;
    const oldPeer = peerId ? before.peers?.[peerId] : undefined;
    return this.data.map !== previous.map || this.duelInfo !== previous.duel ||
      this.warInfo !== previous.war || this.tongLieuInfo !== previous.tonglieu || this.phoenixInfo !== previous.phoenix || this.data.guild !== previous.guild || this.data.starterSet !== previous.starterSet || state.nextId !== before.nextId ||
      this.data.pets !== previous.pets || !samePetDetails(previous.activePet, this.activePetView()) ||
      this.currentWeaponShowcase() !== previous.weaponShowcase ||
      !!this.data.challengeEntry !== previous.challenging || this.fightingBachLamHy !== !!previous.fightingBachLamHy ||
      this.data.hoaDang?.placing !== previous.hoaDang?.placing || this.data.hoaDang?.lastPlace !== previous.hoaDang?.lastPlace ||
      this.data.hoaDang?.breaking !== previous.hoaDang?.breaking || this.data.hoaDang?.lastBreak !== previous.hoaDang?.lastBreak ||
      state.flight?.startedAt !== before.flight?.startedAt || state.defeatedAt !== before.defeatedAt ||
      visibleBoss?.id !== oldBoss?.id || visibleBoss?.flight?.startedAt !== oldBoss?.flight?.startedAt ||
      visibleBoss?.strike?.startedAt !== oldBoss?.strike?.startedAt || visibleBoss?.cast?.id !== oldBoss?.cast?.id ||
      visibleBoss?.cast?.endsAt !== oldBoss?.cast?.endsAt ||
      visibleBoss?.hp !== oldBoss?.hp || visibleBoss?.speech?.at !== oldBoss?.speech?.at ||
      bossEffectSequence !== oldBoss?.effects?.sequence ||
      visibleBoss?.danger?.id !== oldBoss?.danger?.id || visibleBoss?.danger?.released !== oldBoss?.danger?.released ||
      visibleBoss?.danger?.impacted !== oldBoss?.danger?.impacted ||
      state.cast?.id !== before.cast?.id || state.cast?.phase !== before.cast?.phase || state.cast?.endsAt !== before.cast?.endsAt ||
      state.mounted !== before.mounted || state.player.hp !== before.player.hp || state.player.mp !== before.player.mp ||
      state.player.rage !== before.player.rage || state.selectedTarget !== before.selectedTarget ||
      target?.hp !== oldTarget?.hp || target?.claimed !== oldTarget?.claimed || target?.claimedByOther !== oldTarget?.claimedByOther ||
      peer?.hp !== oldPeer?.hp || peer?.maxHp !== oldPeer?.maxHp || peer?.mp !== oldPeer?.mp || peer?.maxMp !== oldPeer?.maxMp ||
      peer?.rage !== oldPeer?.rage || peer?.maxRage !== oldPeer?.maxRage || peer?.challenging !== oldPeer?.challenging ||
      peer?.buffs !== oldPeer?.buffs ||
      this.battle.phase() !== previous.boss.phase || this.thienTuVictory !== previous.boss.victory ||
      this.battle.retainersActive() !== previous.boss.retainersActive ||
      this.guards.phase() !== previous.boss.guards;
  }

  motion(recentMs = MOB_MOTION_RECENT_MS, visibleMobs = this.visibleHuntMobs()): WorldMotion {
    const state = this.state;
    const frame: WorldMotion = { type: "motion", serverTime: this.now, map: this.data.map,
      position: state.position, heading: this.data.heading, walkGoal: this.path.at(-1) ?? null };
    const pet = this.activePetView();
    if (pet) frame.pet = petMotion(pet);
    const hunt = this.hunt;
    if (hunt) {
      frame.mobs = [];
      for (const mob of visibleMobs) {
        if (mob.phase !== "dead" && (mob.phase !== "idle" || this.now - mob.phaseAt < recentMs)) {
          frame.mobs.push([mob.id, mob.position.x, mob.position.z, mob.heading, mob.phase, mob.phaseAt]);
        }
      }
    } else if (state.mobs) {
      frame.fighters = Object.fromEntries(Object.values(state.mobs).map(mob => [mob.id, mob.position]));
    }
    return frame;
  }

  private checkpointMobs() {
    if (isBattleMap(this.data.map)) return;
    const { mobs, statuses, selectedTarget, cast, pendingHits, traps, mobTurn, position } = this.state;
    // Area effects can read targets outside their explicit recipient list during restore.
    if (!this.multiplayer || this.town || !mobs || cast || traps.length || mobTurn) return mobs;
    const referenced = new Set<string>(pendingHits.map(hit => hit.recipient));
    if (selectedTarget) referenced.add(selectedTarget);
    for (const [recipient, instances] of Object.entries(statuses)) {
      for (const { source, target, status } of instances) {
        if (status.burst || status.tickArea || status.tickEffects?.length || status.onHit?.effects.length) return mobs;
        referenced.add(recipient);
        if (source) referenced.add(source);
        if (target) referenced.add(target);
      }
    }
    // Preserve the mob table even if empty. Its presence distinguishes the hunt from the practice scene.
    return Object.fromEntries(Object.entries(mobs).filter(([id, mob]) => {
      if (referenced.has(id) || mob.fighter || id.startsWith(BACH_LAM_HY_TARGET_PREFIX)) return true;
      const shared = this.songshan.target(id.slice(4));
      return !shared || shared.phase !== "idle" || shared.hp !== mob.hp || shared.spawn.maxHp !== mob.maxHp ||
        shared.position.x !== mob.position.x || shared.position.z !== mob.position.z ||
        !withinRange(mob.position, position, MOB_VIEW_RANGE);
    }));
  }

  private canCaptureMovement() {
    const state = this.state;
    return !!this.multiplayer && this.data.absentAt === undefined && !this.fighting && !this.fightingBachLamHy &&
      !this.data.encounter && !this.data.challengeEntry && !state.mobTurn && state.selectedTarget === null &&
      !state.cast && !state.flight && !state.practice?.channel && !state.pendingHits.length && !state.traps.length &&
      !Object.values(state.statuses).some(effects => effects.length > 0);
  }

  movementCheckpoint() {
    if (!this.movementCheckpointAllowed || !this.positionDirty || this.hasNonMovementCheckpoint() || this.pickups.size ||
        !this.canCaptureMovement()) return;
    const { now, position, distance } = this.state;
    this.positionDirty = false;
    return { state: { at: this.now, heading: this.data.heading, nextRecoveryAt: this.combat.recoveryAt() ?? this.now + 3000 },
      combat: { now, position, distance } };
  }

  checkpoint() {
    const { unreadEvents: _events, unreadSupport: _support, unreadStrikes: _strikes, peers: _peers, ...combat } = this.state;
    const collectedLoot = this.data.collectedLoot && Object.fromEntries(Object.entries(this.data.collectedLoot)
      .filter(([, expiresAt]) => expiresAt > this.now));
    this.data.collectedLoot = collectedLoot;
    const state: WorldState = { ...this.data, at: this.now, combat: { ...combat,
      cast: combat.cast?.skillId === PET_SUMMON_SKILL.id ? null : combat.cast, mobs: this.checkpointMobs(),
      ...(isBattleMap(this.data.map) && { statuses: { player: combat.statuses.player, dummy: [] } }),
      events: combat.events.filter(event => event.at >= this.now - 10_000) },
      songshan: this.multiplayer ? undefined : this.songshan.checkpoint(),
      arena: this.multiplayer ? undefined : this.arena?.checkpoint(), boss: this.battle.checkpoint(), guards: this.guards.checkpoint(),
      nextRecoveryAt: this.combat.recoveryAt() ?? this.now + 3000 };
    const changes = this.changes;
    const pickups = [...this.pickups];
    this.pickups.clear();
    this.changes = [];
    this.dirty = false;
    this.positionDirty = false;
    this.movementCheckpointAllowed = this.canCaptureMovement();
    return { state, equipment: this.equipment, changes, pickups };
  }

  /** Of the rivals, only the selected one has a status bar on screen. */
  private warStatuses() {
    const { statuses, selectedTarget } = this.state;
    return Object.fromEntries(Object.entries(statuses).filter(([id]) => !isDuelRecipient(id) || id === selectedTarget)) as CombatState["statuses"];
  }

  view(revision: number, includeEquipment: boolean, visibleMobs = this.visibleHuntMobs()): WorldView {
    const { unreadEvents: _events, unreadSupport: _support, unreadStrikes: _strikes, ...state } = this.state;
    const hunt = this.hunt;
    const actions: BossPresentation["actions"] = {};
    for (const [id, action] of [
      ...THIEN_TU_ROSTER.map(({ id }) => [id, this.battle.actions(id)] as const),
      ...THIEN_TU_GUARDS.map(({ id }) => [id, this.guards.actions(id)] as const),
    ]) {
      if (!action) continue;
      const { now, flight, cast, recoveryUntil, traps } = action;
      actions[id] = { now, flight, cast, recoveryUntil, traps };
    }
    const victory = this.thienTuVictory;
    const corpses = { ...this.guards.corpses(), ...(victory !== "acknowledged" && this.battle.corpses()) };
    return {
      type: "snapshot", revision, serverTime: this.now, map: this.data.map, position: state.position, heading: this.data.heading,
      hoaDang: this.data.hoaDang && this.hoaDangStatus(),
      duel: this.duelInfo, war: this.warInfo, phoenix: this.phoenixInfo, tonglieu: this.tongLieuInfo, guild: this.data.guild, starterSet: this.data.starterSet,
      challenging: !!this.data.challengeEntry, fightingBachLamHy: this.fightingBachLamHy,
      walkGoal: this.path.at(-1) ?? null,
      combat: { ...state, ...(this.fieldFighter && { statuses: this.warStatuses() }), now: this.now, events: state.events.filter(event => event.at >= this.now - 3_000), randomSeed: 0, pendingHits: [] },
      shortcuts: this.data.shortcuts ?? {},
      equipment: includeEquipment ? this.equipment : undefined,
      pets: this.data.pets, activePet: this.activePetView(),
      weaponShowcase: this.currentWeaponShowcase(),
      ...(this.appearance && { appearance: this.appearance }),
      boss: { phase: this.battle.phase(), victory, guards: this.guards.phase(),
        retainersActive: this.battle.retainersActive(), actions, corpses },
      mobs: hunt ? visibleMobs.map(({ spawn, id, position, home, heading, hp, phase, phaseAt, hitAt, respawnAt, claimed, disoriented, speech, cast, strike, flight, danger }) => {
          const effects = this.multiplayer && spawn.id === BACH_LAM_HY_ID ? {
            ...hunt.bossEffects(this.now, this.multiplayer.playerId), generation: this.multiplayer.songshanGeneration,
          } : undefined;
          return { spawn, id, position, home: { x: home.x, z: home.z, heading: home.heading }, heading, hp, phase, phaseAt, hitAt, respawnAt,
            disoriented, speech, cast, strike, flight, danger, effects,
            claimed: this.multiplayer ? hunt.isClaimed(id, this.multiplayer.playerId) : claimed };
        }) : [],
      bags: this.availableBags().filter(bag => withinRange(bag.position, state.position, MOB_VIEW_RANGE)),
      bachLamHyMap: this.arena ? "luoyang" : "songshan",
    };
  }
}
