import { HOA_DANG_ITEM, HOA_DANG_TUNG_SON_DROP_PERCENT } from "../hoa-dang";
import type { HiddenWeaponData } from "./hidden-weapon";
import { REFINE_MATERIALS } from "./refinement";
import { insideArenaBounds as insideActivity, type AppliedStatus, type ArenaBounds, type ArenaPoint,
  type CombatEvent, type CombatState, type CombatStats, type Elements, type PeerRecipient } from "./model";
import { blindWalkDestination, BLIND_TURN_MS } from "./math";
import { AUTO_RONG_VIET_VOUCHER_ID, type AutoRongVietVoucherDrop, type AutoRongVietVoucherSerial } from "./auto-rong-viet-voucher";
import {
  BACH_LAM_HY_ADS, BACH_LAM_HY_EFFECT_WINDOW_MS, BACH_LAM_HY_ICE, BACH_LAM_HY_ID, BACH_LAM_HY_RANGE, BACH_LAM_HY_RESPAWN_MS,
  bachLamHyIceDamage, bachLamHyPrioritizesHeal, type BachLamHyEffectEvent, type BachLamHyEffects, type BachLamHyTurn,
} from "./bach-lam-hy";

export const SONGSHAN_CHARM = 30900016;
export const SONGSHAN_KNB = 30501036;
export const SONGSHAN_GOLD = 30001000;
export const SONGSHAN_PICKUP_RANGE = 3;
export const SONGSHAN_BAG_LIFETIME_MS = 30_000;
export const SONGSHAN_CHASE_SPEED_MULTIPLIER = 1.8;
const SOLO_CLAIM_DAMAGE_FRACTION = 0.2;
const SHARED_CLAIM_DAMAGE_FRACTION = 0.1;
const SOLO_PLAYER = "";
const BOSS_THREAT_MEMORY_MS = 12_000;
const BOSS_THREAT_SWITCH_RATIO = 1.3;
const BOSS_MIN_TARGET_TIME_MS = 2_500;
const BOSS_KITE_SAMPLE_MS = 250;
const BOSS_KITE_TIME_MS = 2_000;
const BOSS_KITE_SPEED = 2.8;
const MOB_CELL_SIZE = 32;
const MAX_BOSS_EFFECT_EVENTS = 24;

export type SongshanLootItem =
  | { itemId: typeof SONGSHAN_CHARM | typeof HOA_DANG_ITEM; quantity: 1 }
  | { itemId: typeof SONGSHAN_KNB; quantity: 1; knbValue: 1000 | 5000 | 10000 }
  | { itemId: typeof SONGSHAN_GOLD; quantity: 1; goldValue: 10 | 20 }
  | BossEquipmentDrop
  | { kind: "gem"; itemId: number; quantity: 1 }
  | { kind: "material" | "medicine"; itemId: number; quantity: number }
  | HiddenWeaponDrop
  | AutoRongVietVoucherDrop;

export type HiddenWeaponDrop = { itemId: number; quantity: 1; hiddenWeapon: HiddenWeaponData };
export type BossEquipmentDrop = { itemId: number; quantity: 1; affixes: { stat: string; value: number }[] };
export type SongshanDrop = { itemId: typeof SONGSHAN_CHARM | typeof SONGSHAN_KNB | typeof SONGSHAN_GOLD | typeof HOA_DANG_ITEM | typeof REFINE_MATERIALS.essence.itemId;
  percent: number };

const hoaDangDrop = { itemId: HOA_DANG_ITEM, percent: HOA_DANG_TUNG_SON_DROP_PERCENT } as const;

/** The size of this chance is ours. */
const essenceDrop = (percent: number) => ({ itemId: REFINE_MATERIALS.essence.itemId, percent }) as const;

export const SONGSHAN_DROP_RULES = {
  normal: [
    { itemId: SONGSHAN_CHARM, percent: 5 },
    { itemId: SONGSHAN_KNB, percent: 10 },
    { itemId: SONGSHAN_GOLD, percent: 10 },
    hoaDangDrop, essenceDrop(5),
  ],
  elite: [
    { itemId: SONGSHAN_CHARM, percent: 60 },
    { itemId: SONGSHAN_KNB, percent: 15 },
    { itemId: SONGSHAN_GOLD, percent: 15 },
    hoaDangDrop, essenceDrop(5),
  ],
} as const satisfies { normal: readonly SongshanDrop[]; elite: readonly SongshanDrop[] };

export type SongshanSpawnPoint = ArenaPoint & { heading: number };
type PhysicalChannels = Pick<CombatStats["attack"], "external" | "internal">;

export type SongshanSpawn = SongshanSpawnPoint & {
  id: string;
  typeId: number;
  modelId: number;
  name: string;
  title?: string;
  level: number;
  maxHp: number;
  experience: number;
  schoolId?: number;
  activity?: ArenaBounds;
  elite: boolean;
  /** Lines this boss shouts instead of the usual ones. */
  lines?: readonly string[];
  /** A boss for a whole crowd keeps its wounds. It neither heals nor starts over when it walks home. */
  noHealing?: true;
  /** A building: it stands still, never strikes back, leaves nothing behind and returns after this long. */
  structure?: { respawnMs: number };
  baseAi: 0 | 1;
  attack: number | PhysicalChannels;
  defense: number | PhysicalChannels;
  elementalAttack?: Partial<Record<Elements, number>>;
  penetration?: Partial<Record<Elements, number>>;
  magicAttack?: number;
  magicDefense?: number;
  attackMs: number;
  attackCooldownMs: number;
  speed?: number;
  chaseSpeed?: number;
  walkSpeed?: number;
  accuracy?: number;
  evasion?: number;
  criticalRate?: number;
  criticalDefense?: number;
  resistances?: { ice: number; fire: number; lightning: number; poison: number };
  portraitUrl?: string;
};

type Phase = "idle" | "wander" | "chase" | "attack" | "return" | "dead";

export type SongshanMob = {
  spawn: SongshanSpawn;
  id: string;
  position: ArenaPoint;
  home: SongshanSpawnPoint;
  heading: number;
  hp: number;
  claimed: boolean;
  phase: Phase;
  phaseAt: number;
  hitAt?: number;
  respawnAt?: number;
  disoriented?: boolean;
  speech?: { text: string; at: number };
  cast?: NonNullable<CombatState["cast"]>;
  effects?: BachLamHyEffects & { generation: string };
  strike?: BachLamHyTurn["strike"];
  flight?: NonNullable<CombatState["flight"]>;
  danger?: { id: number; skillId: number; ground: ArenaPoint; heading: number; radius: number;
    startedAt: number; endsAt: number; released?: true; impacted?: true };
};

type MobState = SongshanMob & {
  life: number;
  playerDamage: number;
  nextScanAt: number;
  wanderPeriod?: number;
  nextWanderAt?: number;
  nextAttackAt: number;
  strikeAt?: number;
  route: ArenaPoint[];
  routeTarget?: ArenaPoint;
  routeAt: number;
  blindMotion?: { statusId: number; appliedAt?: number; origin: ArenaPoint; changesAt: number };
  bossTurn?: BachLamHyTurn;
  bossStatuses?: AppliedStatus[];
  bossActionLocked?: boolean;
  bossSpeakAt?: number;
  nextIceAt?: number;
};

export type SongshanBag = { id: string; position: ArenaPoint; item: SongshanLootItem; expiresAt: number; groupId?: string };
type LootCreated = (bag: SongshanBag, owner?: string) => void;
export type BossLootTier = { owner: boolean; damageShare: number; playerId?: string };
export type SongshanCheckpoint = {
  mobs: (Omit<MobState, "spawn"> & { spawnId: string })[];
  bags: SongshanBag[];
};
export type SongshanStatusSource = (id: string) => readonly AppliedStatus[] | undefined;

export type SongshanPlayer = {
  id: string;
  position: ArenaPoint;
  alive: boolean;
  hidden?: boolean;
  stats?: CombatStats;
  statuses?: SongshanStatusSource;
  companion?: SongshanPlayer;
  damage(amount: number, mobId: string, skillId?: number): void;
};

export type SongshanRules = {
  scanRadius: number;
  scanMs: number;
  wander: { intervalMs: number; positionRange: number };
  retaliationRadius: number;
  attackRange: number;
  leash: number;
  bagLifetimeMs?: number;
  respawnMs: { normal: number; elite: number; boss?: number };
  dropRules: { normal: readonly SongshanDrop[]; elite: readonly SongshanDrop[] };
};

export const SONGSHAN_RULES: Readonly<SongshanRules> = {
  scanRadius: 6,
  scanMs: 2_000,
  wander: { intervalMs: 10_000, positionRange: 10 },
  retaliationRadius: 6,
  attackRange: 2,
  leash: 30,
  bagLifetimeMs: SONGSHAN_BAG_LIFETIME_MS,
  respawnMs: { normal: 30_000, elite: 180_000 },
  dropRules: SONGSHAN_DROP_RULES,
};

type Terrain = {
  route(from: ArenaPoint, to: ArenaPoint): ArenaPoint[];
  direct(from: ArenaPoint, to: ArenaPoint): boolean;
  canWalkDirect?(from: ArenaPoint, to: ArenaPoint): boolean;
};

const distance = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(from.x - to.x, from.z - to.z);
const cellAt = (axis: number) => Math.floor(axis / MOB_CELL_SIZE);
const mobCell = ({ x, z }: ArenaPoint) => `${cellAt(x)}:${cellAt(z)}`;
const keepsUpdating = (phase: Phase) => phase !== "idle" && phase !== "wander";
const NO_STATUSES: readonly AppliedStatus[] = [];

type BossThreat = { score: number; at: number };
type PlayerCellEntry = { player: SongshanPlayer; order: number };

function recentThreat(entry: BossThreat | undefined, now: number) {
  return entry ? entry.score * Math.max(0, 1 - Math.max(0, now - entry.at) / BOSS_THREAT_MEMORY_MS) : 0;
}

function faceChallenger(mob: SongshanMob, position: ArenaPoint) {
  const x = position.x - mob.position.x;
  const z = position.z - mob.position.z;
  if (Math.hypot(x, z) > 0.05) mob.heading = Math.atan2(x, z);
}

function activeStatuses(players: readonly SongshanPlayer[], id: string, now: number): readonly AppliedStatus[] {
  let active: AppliedStatus[] | undefined;
  for (const player of players) {
    for (const effect of player.statuses?.(id) ?? NO_STATUSES) {
      if (effect.expiresAt !== null && effect.expiresAt <= now) continue;
      const { id: statusId, exclusiveGroup, priority = 0 } = effect.status;
      active ??= [];
      const index = active.findIndex(other => other.status.id === statusId ||
        (exclusiveGroup !== undefined && exclusiveGroup >= 0 && other.status.exclusiveGroup === exclusiveGroup));
      if (index === -1) {
        active.push(effect);
        continue;
      }
      const other = active[index];
      const otherPriority = other.status.priority ?? 0;
      if (priority > otherPriority || (priority === otherPriority && effect.appliedAt > other.appliedAt)) active[index] = effect;
    }
  }
  return active ?? NO_STATUSES;
}

export function rollSongshanLoot(roll: number, drops: readonly SongshanDrop[], denominationRoll: () => number): SongshanLootItem | undefined {
  let threshold = 0;
  for (const drop of drops) {
    threshold += drop.percent;
    if (roll * 100 >= threshold) continue;
    if (drop.itemId === SONGSHAN_GOLD) {
      return { itemId: drop.itemId, quantity: 1, goldValue: denominationRoll() < 0.5 ? 10 : 20 };
    }
    if (drop.itemId === SONGSHAN_KNB) {
      return { itemId: drop.itemId, quantity: 1, knbValue: denominationRoll() < 0.5 ? 1000 : 5000 };
    }
    if (drop.itemId === REFINE_MATERIALS.essence.itemId) return { kind: "material", itemId: drop.itemId, quantity: 1 };
    return { itemId: drop.itemId, quantity: 1 };
  }
}

function physicalChannels(value: SongshanSpawn["attack"]): PhysicalChannels {
  return typeof value === "number" ? { external: value, internal: value } : value;
}

export function songshanTargetStats(spawn: SongshanSpawn): CombatStats {
  const emptyElements = { ice: 0, fire: 0, mystic: 0, poison: 0 };
  const resistance = spawn.resistances;
  const attack = physicalChannels(spawn.attack);
  const defense = physicalChannels(spawn.defense);
  return {
    attack: { external: attack.external, internal: spawn.magicAttack ?? attack.internal, ...emptyElements, ...spawn.elementalAttack },
    defense: { external: defense.external, internal: spawn.magicDefense ?? defense.internal,
      ice: resistance?.ice ?? 0, fire: resistance?.fire ?? 0, mystic: resistance?.lightning ?? 0, poison: resistance?.poison ?? 0 },
    penetration: { ...emptyElements, ...spawn.penetration },
    accuracy: spawn.accuracy ?? 100,
    evasion: spawn.evasion ?? 0,
    critical: spawn.criticalRate ?? 0,
    criticalDefense: spawn.criticalDefense ?? 0,
  };
}

function incomingAmount(mob: MobState, statuses: readonly AppliedStatus[], playerStats?: CombatStats) {
  const base = physicalChannels(mob.spawn.attack).external +
    statuses.reduce((value, { status }) => value + (status.statChanges?.attack?.external ?? 0), 0);
  const percent = statuses.reduce((value, { status }) => value + (status.statPercentChanges?.attack.external ?? 0), 100);
  const attack = Math.max(0, base * percent / 100);
  const defense = Math.max(1, playerStats?.defense.external ?? 1);
  const rate = 1 - Math.min(10_000, playerStats?.channelRates?.taken?.external ?? 0) / 10_000;
  return Math.max(1, Math.round(attack * attack / (attack + defense) * rate));
}

export function createSongshanState(rules: Readonly<SongshanRules> = SONGSHAN_RULES, random = Math.random,
  rollBossLoot?: (tier: BossLootTier) => readonly SongshanLootItem[]) {
  const mobs = new Map<string, MobState>();
  const mobCells = new Map<string, Set<MobState>>();
  const mobOrder = new Map<MobState, number>();
  const activeMobs = new Set<MobState>();
  let nextMobOrder = 0;
  const bags = new Map<string, SongshanBag>();
  const bagOwners = new Map<string, string>();
  const reservedBags = new Set<string>();
  const claims = new Map<string, { damage: Map<string, number>; owner?: string }>();
  const focusByMob = new Map<string, string>();
  const spawnIds = new Map<string, SongshanSpawn>();
  let candidates: Readonly<Record<string, readonly SongshanSpawnPoint[]>> = {};
  let initialized = false;
  let lifecycle = 0;
  let boss: MobState | undefined;
  let bossEffectSequence = 0;
  let bossEffectEvents: { event: BachLamHyEffectEvent; playerId?: string }[] = [];
  const bossThreats = new Map<string, BossThreat>();
  const bossDamage = new Map<string, number>();
  let bossTargetSince = 0;
  let bossTargetMotion: { position: ArenaPoint; at: number; movingMs: number } | undefined;

  function addToCell(mob: MobState, key: string) {
    const cell = mobCells.get(key);
    if (cell) cell.add(mob);
    else mobCells.set(key, new Set([mob]));
  }

  function removeFromCell(mob: MobState, key: string) {
    const cell = mobCells.get(key);
    if (cell?.delete(mob) && !cell.size) mobCells.delete(key);
  }

  function addMob(mob: MobState) {
    mobs.set(mob.id, mob);
    mobOrder.set(mob, nextMobOrder++);
    addToCell(mob, mobCell(mob.position));
    if (keepsUpdating(mob.phase)) activeMobs.add(mob);
  }

  function removeMob(mob: MobState) {
    mobs.delete(mob.id);
    mobOrder.delete(mob);
    activeMobs.delete(mob);
    removeFromCell(mob, mobCell(mob.position));
  }

  function setPosition(mob: MobState, position: ArenaPoint) {
    const from = mobCell(mob.position), to = mobCell(position);
    mob.position = position;
    if (from === to) return;
    removeFromCell(mob, from);
    addToCell(mob, to);
  }

  function* mobsInRange({ x, z }: ArenaPoint, range: number) {
    const rangeSquared = range * range;
    const lastColumn = cellAt(x + range), lastRow = cellAt(z + range);
    for (let row = cellAt(z - range); row <= lastRow; row++) {
      for (let col = cellAt(x - range); col <= lastColumn; col++) {
        const cell = mobCells.get(`${col}:${row}`);
        if (!cell) continue;
        for (const mob of cell) {
          const dx = mob.position.x - x, dz = mob.position.z - z;
          if (dx * dx + dz * dz <= rangeSquared) yield mob;
        }
      }
    }
  }

  function inSpawnOrder(source: Iterable<MobState>) {
    return [...source].sort((a, b) => mobOrder.get(a)! - mobOrder.get(b)!);
  }

  function bossCastKey(mob: SongshanMob, castId: number, startedAt: number) {
    return `${mob.id}/${startedAt}/${castId}`;
  }

  function activeBossCast() {
    const cast = boss?.cast;
    return boss && cast ? bossCastKey(boss, cast.id, cast.startedAt) : undefined;
  }

  function recentBossEffects(now: number, activeCast: string | undefined) {
    return bossEffectEvents.filter(({ event }) => event.at >= now - BACH_LAM_HY_EFFECT_WINDOW_MS ||
      (activeCast !== undefined && event.castKey === activeCast));
  }

  function bossEffects(now: number, viewerId?: string): BachLamHyEffects {
    const activeCast = activeBossCast();
    return { sequence: bossEffectSequence, activeCast, events: recentBossEffects(now, activeCast).map(({ event, playerId }) =>
      playerId !== undefined && playerId === viewerId ? { ...event, target: "player" } : event) };
  }

  function initialize(spawns: readonly SongshanSpawn[], eliteCandidates: typeof candidates) {
    if (initialized) return;
    initialized = true;
    candidates = eliteCandidates;
    for (const spawn of spawns) {
      spawnIds.set(spawn.id, spawn);
      const id = spawn.id + ":0";
      const mob: MobState = {
        spawn, id, life: 0, position: { x: spawn.x, z: spawn.z }, home: spawn, heading: spawn.heading,
        hp: spawn.maxHp, claimed: false, playerDamage: 0, phase: "idle", phaseAt: 0,
        route: [], routeAt: 0, nextAttackAt: 0, nextScanAt: 0,
      };
      addMob(mob);
      if (spawn.id === BACH_LAM_HY_ID) boss = mob;
    }
  }

  function phase(mob: MobState, next: Phase, now: number) {
    mob.phase = next;
    if (keepsUpdating(next)) activeMobs.add(mob);
    else activeMobs.delete(mob);
    mob.phaseAt = now;
    mob.route = [];
    mob.routeAt = 0;
    mob.routeTarget = undefined;
    mob.strikeAt = undefined;
    if (next === "idle" || next === "return" || next === "dead") {
      focusByMob.delete(mob.id);
      mob.speech = undefined;
      mob.cast = undefined;
      mob.strike = undefined;
      mob.flight = undefined;
      mob.danger = undefined;
      mob.bossSpeakAt = undefined;
      if (mob === boss) {
        if (next === "idle") bossEffectEvents = [];
        if (next === "return" && !mob.spawn.noHealing) {
          claims.delete(mob.id);
          mob.claimed = false;
          mob.playerDamage = 0;
          bossDamage.clear();
        }
        bossThreats.clear();
        bossTargetMotion = undefined;
      }
    }
  }

  function focus(mob: MobState, playerId: string, now: number) {
    phase(mob, "chase", now);
    const actions = mob.bossTurn?.actions;
    if (mob.bossTurn && actions) {
      // Casts and pending hits reference the previous challenger.
      mob.bossTurn = { ...mob.bossTurn, range: undefined, reactedCastId: undefined, strike: undefined,
        actions: { ...actions, cast: null, flight: null, pendingHits: [], traps: [], observedEventId: 0 } };
      mob.cast = undefined;
      mob.strike = undefined;
      mob.flight = undefined;
    }
    focusByMob.set(mob.id, playerId);
    if (mob === boss) {
      bossTargetSince = now;
      bossTargetMotion = undefined;
    }
  }

  function respawn(mob: MobState, now: number) {
    const points = candidates[mob.spawn.typeId];
    const home = points?.length ? points[Math.min(points.length - 1, Math.floor(random() * points.length))] : mob.spawn;
    const previousId = mob.id;
    removeMob(mob);
    mob.life++;
    mob.id = mob.spawn.id + ":" + mob.life;
    mob.home = home;
    mob.position = { x: home.x, z: home.z };
    mob.heading = home.heading;
    mob.hp = mob.spawn.maxHp;
    mob.claimed = false;
    mob.playerDamage = 0;
    mob.hitAt = undefined;
    mob.respawnAt = undefined;
    mob.nextAttackAt = now;
    mob.nextScanAt = now + rules.scanMs;
    mob.wanderPeriod = undefined;
    mob.nextWanderAt = undefined;
    mob.blindMotion = undefined;
    mob.disoriented = undefined;
    mob.bossTurn = undefined;
    mob.bossStatuses = undefined;
    mob.bossActionLocked = undefined;
    mob.nextIceAt = undefined;
    phase(mob, "idle", now);
    claims.delete(previousId);
    addMob(mob);
    lifecycle++;
  }

  function followRoute(mob: MobState, seconds: number, speed: number, speedPercent: number) {
    let remaining = speed / 1000 * Math.min(seconds, 0.1) * speedPercent / 100;
    while (remaining > 0 && mob.route.length) {
      const point = mob.route[0];
      const length = distance(mob.position, point);
      if (length > 0.001) {
        mob.heading = Math.atan2(point.x - mob.position.x, point.z - mob.position.z);
        const fraction = Math.min(1, remaining / length);
        setPosition(mob, {
          x: mob.position.x + (point.x - mob.position.x) * fraction,
          z: mob.position.z + (point.z - mob.position.z) * fraction,
        });
      }
      remaining -= length;
      if (remaining >= 0) mob.route.shift();
    }
  }

  function activityRoute(mob: MobState, destination: ArenaPoint, terrain: Terrain) {
    const route = terrain.route(mob.position, destination);
    const area = mob.spawn.activity;
    if (area) {
      const outside = route.findIndex(point => !insideActivity(point, area));
      if (outside !== -1) route.length = outside;
    }
    return route;
  }

  function move(mob: MobState, destination: ArenaPoint, now: number, seconds: number, terrain: Terrain, speedPercent: number) {
    if (speedPercent <= 0) return;
    if (!mob.routeTarget || now >= mob.routeAt && (!mob.route.length || distance(mob.routeTarget, destination) >= 0.75)) {
      mob.route = activityRoute(mob, destination, terrain);
      mob.routeTarget = { ...destination };
      mob.routeAt = now + 400;
    }
    const speed = mob.spawn.speed ?? 3_500;
    const chaseSpeed = mob.spawn.chaseSpeed ?? speed * SONGSHAN_CHASE_SPEED_MULTIPLIER;
    followRoute(mob, seconds, mob.phase === "chase" ? chaseSpeed : speed, speedPercent);
  }

  function scheduleWander(mob: MobState, now: number) {
    const interval = rules.wander.intervalMs;
    if (interval <= 0) return Infinity;
    mob.wanderPeriod ??= interval + Math.floor(random() * interval);
    return now + mob.wanderPeriod;
  }

  function wander(mob: MobState, now: number, seconds: number, terrain: Terrain, speedPercent: number) {
    if (mob.phase === "wander" && !mob.route.length) phase(mob, "idle", now);
    if (speedPercent <= 0) return;
    if (mob.phase === "idle") {
      if (now < (mob.nextWanderAt ?? Infinity)) return;
      mob.nextWanderAt = scheduleWander(mob, now);
      const range = rules.wander.positionRange;
      if (range <= 1) return;
      // The snapshot draws each axis as the difference of two random offsets from the spawn.
      const offset = () => Math.floor(random() * range) - Math.floor(random() * range);
      for (let attempt = 0; attempt < 10; attempt++) {
        const destination = { x: mob.home.x + offset(), z: mob.home.z + offset() };
        if (distance(mob.position, destination) < 0.5) continue;
        // Ambient wandering can choose another destination instead of searching around a wall.
        if (terrain.canWalkDirect && !terrain.canWalkDirect(mob.position, destination)) continue;
        const route = terrain.canWalkDirect ? [destination] : terrain.route(mob.position, destination);
        const end = route.at(-1);
        if (!end || distance(end, destination) > 0.05) continue;
        phase(mob, "wander", now);
        mob.route = route;
        break;
      }
    }
    if (mob.phase === "wander") followRoute(mob, seconds, mob.spawn.walkSpeed ?? 800, speedPercent);
  }

  function wanderWhileBlind(mob: MobState, instance: AppliedStatus, now: number, seconds: number, terrain: Terrain,
    speedPercent: number) {
    mob.disoriented = true;
    if (mob.blindMotion?.statusId !== instance.instanceId || mob.blindMotion.appliedAt !== instance.appliedAt) {
      if (mob.phase === "attack") phase(mob, "chase", now);
      mob.blindMotion = { statusId: instance.instanceId, appliedAt: instance.appliedAt, origin: mob.position, changesAt: now };
      mob.route = [];
      mob.routeTarget = undefined;
    }
    if (speedPercent <= 0) return;
    const motion = mob.blindMotion;
    if (now >= motion.changesAt) {
      const destination = blindWalkDestination(motion.origin, random);
      mob.route = insideActivity(destination, mob.spawn.activity) ? activityRoute(mob, destination, terrain) : [];
      motion.changesAt = now + BLIND_TURN_MS;
    }
    followRoute(mob, seconds, Math.max(1_500, mob.spawn.walkSpeed ?? 0), speedPercent);
  }

  function withinLeash(mob: MobState, position: ArenaPoint) {
    const area = mob.spawn.activity;
    const inside = insideActivity(position, area);
    return inside && ((mob === boss && area !== undefined) || distance(mob.home, position) <= rules.leash);
  }

  function closestPlayer(mob: MobState, players: ReadonlyMap<string, SongshanPlayer>, cells: ReadonlyMap<string, PlayerCellEntry[]>) {
    let closest: SongshanPlayer | undefined;
    let nearest = rules.scanRadius;
    let closestOrder = Infinity;
    const consider = (player: SongshanPlayer, order: number) => {
      const gap = distance(mob.position, player.position);
      if ((gap < nearest || (closest && gap === nearest && order < closestOrder)) && withinLeash(mob, player.position)) {
        nearest = gap;
        closest = player;
        closestOrder = order;
      }
    };
    if (players.size <= 1 || !Number.isFinite(rules.scanRadius)) {
      let order = 0;
      for (const player of players.values()) consider(player, order++);
    } else {
      const { x, z } = mob.position;
      const range = rules.scanRadius;
      const firstCol = cellAt(x - range), lastCol = cellAt(x + range), lastRow = cellAt(z + range);
      for (let row = cellAt(z - range); row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          const cell = cells.get(`${col}:${row}`);
          if (cell) for (const { player, order } of cell) consider(player, order);
        }
      }
    }
    return closest;
  }

  function addBossThreat(playerId: string, now: number, amount: number) {
    if (playerId === SOLO_PLAYER) return;
    const score = Math.max(1, amount + recentThreat(bossThreats.get(playerId), now));
    bossThreats.set(playerId, { score, at: now });
  }

  function chooseBossTarget(mob: MobState, current: SongshanPlayer | undefined,
    targets: ReadonlyMap<string, SongshanPlayer>, now: number, terrain: Terrain) {
    let kiting = false;
    if (current) {
      if (targets.size < 2) {
        bossTargetMotion = undefined;
        return current;
      }
      const last = bossTargetMotion;
      const elapsed = last ? now - last.at : 0;
      if (last && elapsed < BOSS_KITE_SAMPLE_MS) return current;
      const moving = last && elapsed <= 4 * BOSS_KITE_SAMPLE_MS &&
        distance(last.position, current.position) * 1_000 >= BOSS_KITE_SPEED * elapsed;
      const movingMs = moving ? Math.min(BOSS_KITE_TIME_MS, last.movingMs + elapsed)
        : Math.max(0, (last?.movingMs ?? 0) - elapsed);
      bossTargetMotion = { position: { ...current.position }, at: now, movingMs };
      kiting = movingMs >= BOSS_KITE_TIME_MS;

      const action = mob.bossTurn?.actions;
      if (now - bossTargetSince < BOSS_MIN_TARGET_TIME_MS || mob.flight || mob.bossActionLocked || action?.cast ||
          action?.pendingHits.length || Math.max(action?.recoveryUntil ?? 0, mob.strike?.endsAt ?? 0) > now) return current;
    }

    const threshold = current && !kiting ? recentThreat(bossThreats.get(current.id), now) * BOSS_THREAT_SWITCH_RATIO : 0;
    let best: { player: SongshanPlayer; score: number; gap: number; inRange: boolean } | undefined;
    for (const [id, entry] of bossThreats) {
      const score = recentThreat(entry, now);
      if (!score) {
        bossThreats.delete(id);
        continue;
      }
      if (id === current?.id || score <= threshold) continue;
      const player = targets.get(id);
      if (!player || !withinLeash(mob, player.position)) continue;
      const gap = distance(mob.position, player.position);
      const inRange = gap <= BACH_LAM_HY_RANGE && terrain.direct(mob.position, player.position);
      if (current && !inRange) continue;
      if (!best || (inRange && !best.inRange) ||
          (inRange === best.inRange && (score > best.score || (score === best.score && gap < best.gap)))) {
        best = { player, score, gap, inRange };
      }
    }
    if (best && current && kiting) {
      bossThreats.delete(current.id);
      claims.delete(mob.id);
    }
    return best?.player ?? current;
  }

  function updateBossIce(mob: MobState, players: readonly SongshanPlayer[], now: number, terrain: Terrain,
    challenger?: SongshanPlayer) {
    const ice = BACH_LAM_HY_ICE;
    if (mob.danger) {
      const { ground, radius, endsAt, impacted } = mob.danger;
      const releaseAt = endsAt - ice.impactDelayMs;
      if (!mob.danger.released && now >= releaseAt) {
        mob.danger = { ...mob.danger, released: true };
        mob.strike = { startedAt: releaseAt, endsAt: endsAt + ice.recoveryMs };
      }
      if (!impacted && now >= endsAt) {
        mob.danger = { ...mob.danger, impacted: true };
        mob.strike = { startedAt: releaseAt, endsAt: now + ice.recoveryMs };
        const attack = songshanTargetStats(mob.spawn);
        for (const player of players) {
          if (!player.alive || !insideActivity(player.position, mob.spawn.activity) ||
              distance(ground, player.position) > radius) continue;
          const stats = player.stats;
          if (!stats) continue;
          const damage = bachLamHyIceDamage(attack, stats);
          if (damage > 0) player.damage(damage, mob.id, ice.skillId);
        }
      }
      if (!mob.danger.impacted || now < (mob.strike?.endsAt ?? endsAt)) return true;
      mob.danger = undefined;
      mob.strike = undefined;
      phase(mob, "chase", now);
      return false;
    }

    const turn = mob.bossTurn;
    const actions = turn?.actions;
    if (!challenger || mob.hp >= mob.spawn.maxHp * ice.hpThreshold || mob.phase !== "chase" || mob.flight ||
        mob.bossActionLocked || actions?.cast || actions?.pendingHits.length || (actions?.recoveryUntil ?? 0) > now ||
        (!mob.spawn.noHealing && bachLamHyPrioritizesHeal(mob.hp, mob.spawn.maxHp, turn, now)) ||
        now < (mob.nextIceAt ?? 0) || distance(mob.position, challenger.position) > ice.radius ||
        !terrain.direct(mob.position, challenger.position)) return false;
    const endsAt = now + ice.chargeMs + ice.impactDelayMs;
    faceChallenger(mob, challenger.position);
    phase(mob, "attack", now);
    mob.danger = { id: now, skillId: ice.skillId, ground: { ...mob.position }, heading: mob.heading,
      radius: ice.radius, startedAt: now, endsAt };
    mob.nextIceAt = endsAt + ice.cooldownMs;
    return true;
  }

  function updateMob(mob: MobState, now: number, seconds: number, players: readonly SongshanPlayer[],
    statusPlayers: readonly SongshanPlayer[], targets: ReadonlyMap<string, SongshanPlayer>,
    playerCells: ReadonlyMap<string, PlayerCellEntry[]>, terrain: Terrain, companions?: ReadonlyMap<string, SongshanPlayer>) {
    if (mob.phase === "dead") {
      if (mob.respawnAt !== undefined && now >= mob.respawnAt) respawn(mob, now);
      return;
    }
    if (mob.spawn.structure) return;
    const isBoss = mob === boss;
    const statusSources = isBoss ? statusPlayers.filter(player => insideActivity(player.position, mob.spawn.activity)) : statusPlayers;
    const statuses = mob.phase === "return" && isBoss ? NO_STATUSES : activeStatuses(statusSources, mob.id, now);
    const speedPercent = statuses.some(({ status }) => status.moveLocked && !status.disoriented) ? 0 :
      statuses.reduce((total, { status }) => total + (status.movementSpeedPercent ?? 0), 100);
    const blind = statuses.find(({ status }) => status.disoriented);
    if (isBoss) mob.bossActionLocked = statuses.some(({ status, source }) =>
      source !== `mob:${mob.id}` && (status.blocksSkillUse || !!status.actionLocks?.length));
    if (mob.danger && !mob.danger.impacted && mob.bossActionLocked) {
      mob.danger = undefined;
      mob.strike = undefined;
      phase(mob, "chase", now);
    }
    if (blind && !mob.flight) {
      wanderWhileBlind(mob, blind, now, seconds, terrain, speedPercent);
      return;
    }
    if (mob.blindMotion) {
      mob.blindMotion = undefined;
      mob.disoriented = undefined;
      mob.route = [];
      mob.routeTarget = undefined;
    }
    if (mob.danger && players.some(player => player.alive && insideActivity(player.position, mob.spawn.activity)) &&
        updateBossIce(mob, players, now, terrain)) return;
    if ((mob.phase === "idle" || mob.phase === "wander") && targets.size && mob.spawn.baseAi === 0 && now >= mob.nextScanAt) {
      mob.nextScanAt = now + rules.scanMs;
      const closest = closestPlayer(mob, targets, playerCells);
      if (closest) focus(mob, closest.id, now);
    }
    if (mob.phase === "idle") {
      if (isBoss) return;
      mob.nextWanderAt ??= scheduleWander(mob, now);
      if (now < mob.nextWanderAt) return;
    }
    const actionLocked = statuses.some(({ status }) => status.actionLocks?.length);
    if (mob.phase === "idle" || mob.phase === "wander") {
      wander(mob, now, seconds, terrain, speedPercent);
      return;
    }
    const focused = focusByMob.get(mob.id);
    let player: SongshanPlayer | undefined;
    if (mob.phase !== "return" && withinLeash(mob, mob.position)) {
      const current = targets.get(focused ?? SOLO_PLAYER) ?? (!isBoss && focused ? companions?.get(focused) : undefined);
      const available = current && withinLeash(mob, current.position) ? current : undefined;
      player = isBoss && focused !== SOLO_PLAYER ? chooseBossTarget(mob, available, targets, now, terrain)
        : available ?? closestPlayer(mob, targets, playerCells);
    }
    if (!player) {
      if (mob.phase !== "return") phase(mob, "return", now);
      if (distance(mob.position, mob.home) > 0.25) move(mob, mob.home, now, seconds, terrain, speedPercent);
      if (distance(mob.position, mob.home) <= 0.25) {
        if (isBoss && !mob.spawn.noHealing) respawn(mob, now);
        else {
          if (isBoss) mob.bossTurn = mob.bossStatuses = mob.bossActionLocked = undefined;
          mob.heading = mob.home.heading;
          phase(mob, "idle", now);
        }
      }
      return;
    }
    if (player.id !== focused) {
      // A strike already aimed at another player must not land on the replacement.
      focus(mob, player.id, now);
    }
    if (isBoss) {
      mob.bossSpeakAt ??= now + 3_000;
      if (now >= mob.bossSpeakAt) {
        const choices = (mob.spawn.lines ?? BACH_LAM_HY_ADS).filter(text => text !== mob.speech?.text);
        mob.speech = { text: choices[Math.floor(random() * choices.length)], at: now };
        mob.bossSpeakAt = now + 22_000;
      }
      if (updateBossIce(mob, players, now, terrain, player) || mob.flight) return;
      if (mob.phase === "attack") {
        faceChallenger(mob, player.position);
        return;
      }
      if (distance(mob.position, player.position) > (mob.bossTurn?.range ?? BACH_LAM_HY_RANGE) ||
          !terrain.direct(mob.position, player.position)) {
        move(mob, player.position, now, seconds, terrain, speedPercent);
      } else {
        mob.route.length = 0;
        faceChallenger(mob, player.position);
      }
      return;
    }
    const inRange = distance(mob.position, player.position) <= rules.attackRange && terrain.direct(mob.position, player.position);
    if (mob.phase === "attack" && actionLocked) phase(mob, "chase", now);
    if (mob.phase === "attack") {
      if (mob.strikeAt !== undefined && now >= mob.strikeAt) {
        mob.strikeAt = undefined;
        if (inRange) player.damage(incomingAmount(mob, statuses, player.stats), mob.id);
      }
      if (now < mob.phaseAt + mob.spawn.attackMs) return;
      phase(mob, "chase", now);
    }
    if (!inRange) {
      move(mob, player.position, now, seconds, terrain, speedPercent);
      return;
    }
    mob.heading = Math.atan2(player.position.x - mob.position.x, player.position.z - mob.position.z);
    mob.route.length = 0;
    if (actionLocked || now < mob.nextAttackAt) return;
    phase(mob, "attack", now);
    mob.strikeAt = now + mob.spawn.attackMs / 2;
    mob.nextAttackAt = now + Math.max(mob.spawn.attackMs, mob.spawn.attackCooldownMs);
  }

  function provoke(id: string, attacker: ArenaPoint, now: number, radius = rules.retaliationRadius, playerId = SOLO_PLAYER) {
    const mob = mobs.get(id);
    if (!mob || mob.hp <= 0 || mob.spawn.structure || (mob === boss && mob.phase === "return")) return;
    const engaged = mob.phase === "attack" || mob.phase === "chase";
    if (engaged && mob !== boss) return;
    const responseRange = mob === boss ? Math.max(radius, BACH_LAM_HY_RANGE + 0.5) : radius;
    if (!withinLeash(mob, attacker) || distance(mob.position, attacker) > responseRange) return;
    if (mob === boss) addBossThreat(playerId, now, 0);
    if (!engaged) focus(mob, playerId, now);
  }

  function removeBag(id: string) {
    bags.delete(id);
    bagOwners.delete(id);
    reservedBags.delete(id);
    lifecycle++;
  }

  function updateShared(now: number, seconds: number, players: readonly SongshanPlayer[], terrain: Terrain, activeRadius = Infinity) {
    for (const [id, bag] of bags) {
      if (now >= bag.expiresAt) removeBag(id);
    }
    const targets = new Map<string, SongshanPlayer>();
    const statusPlayers: SongshanPlayer[] = [];
    let companions: Map<string, SongshanPlayer> | undefined;
    for (const player of players) {
      if (player.alive && !player.hidden) targets.set(player.id, player);
      if (player.statuses) statusPlayers.push(player);
      const pet = player.companion;
      if (player.alive && pet?.alive && !pet.hidden) (companions ??= new Map()).set(pet.id, pet);
    }
    const playerCells = new Map<string, PlayerCellEntry[]>();
    if (targets.size > 1 && Number.isFinite(rules.scanRadius)) {
      let order = 0;
      for (const player of targets.values()) {
        const key = mobCell(player.position);
        const entry = { player, order: order++ };
        const cell = playerCells.get(key);
        if (cell) cell.push(entry);
        else playerCells.set(key, [entry]);
      }
    }
    const candidates = new Set(activeMobs);
    if (Number.isFinite(activeRadius)) {
      for (const player of players) {
        for (const mob of mobsInRange(player.position, activeRadius)) candidates.add(mob);
      }
    } else if (players.length) {
      for (const mob of mobs.values()) candidates.add(mob);
    }
    for (const mob of inSpawnOrder(candidates)) {
      updateMob(mob, now, seconds, players, statusPlayers, targets, playerCells, terrain, companions);
    }
  }

  function creditDamage(mob: MobState, actual: number, playerId: string | undefined) {
    if (mob.spawn.structure) return;
    if (playerId === undefined) {
      mob.playerDamage += actual;
      mob.claimed ||= mob.playerDamage >= mob.spawn.maxHp * SOLO_CLAIM_DAMAGE_FRACTION;
      return;
    }
    if (mob === boss) bossDamage.set(playerId, (bossDamage.get(playerId) ?? 0) + actual);
    const claim = claims.get(mob.id) ?? { damage: new Map<string, number>() };
    if (claim.owner !== undefined) return;
    const total = (claim.damage.get(playerId) ?? 0) + actual;
    if (total >= mob.spawn.maxHp * SHARED_CLAIM_DAMAGE_FRACTION) {
      claim.owner = playerId;
      claim.damage.clear();
    } else claim.damage.set(playerId, total);
    claims.set(mob.id, claim);
  }

  function addBag(bag: SongshanBag, owner?: string) {
    bags.set(bag.id, bag);
    if (owner !== undefined) bagOwners.set(bag.id, owner);
    lifecycle++;
  }

  function dropLoot(items: readonly SongshanLootItem[], group: string, position: ArenaPoint, now: number,
    owner?: string, onLootCreated?: LootCreated) {
    for (const [index, item] of items.entries()) {
      const id = index === 0 ? group : `${group}:${index}`;
      const bag: SongshanBag = { id, position: { ...position }, item, expiresAt: now + (rules.bagLifetimeMs ?? Infinity),
        ...(items.length > 1 && { groupId: group }) };
      addBag(bag, owner);
      onLootCreated?.(bag, owner);
    }
  }

  function dropBossLoot(mob: MobState, now: number, playerId?: string, onLootCreated?: LootCreated) {
    if (!rollBossLoot) return;
    if (playerId === undefined) {
      dropLoot(rollBossLoot({ owner: mob.claimed, damageShare: 1 }), mob.id, mob.position, now, undefined, onLootCreated);
      return;
    }
    const owner = claims.get(mob.id)?.owner;
    const total = [...bossDamage.values()].reduce((sum, damage) => sum + damage, 0);
    let group = 0;
    for (const [recipient, damage] of bossDamage) {
      const owned = recipient === owner;
      const id = owned ? mob.id : `${mob.id}:p${++group}`;
      dropLoot(rollBossLoot({ owner: owned, damageShare: damage / total, playerId: recipient }), id, mob.position, now, recipient, onLootCreated);
    }
    bossDamage.clear();
  }

  function* bagsFor(playerId?: string) {
    for (const [id, bag] of bags) {
      if (bagOwners.get(id) === playerId && !reservedBags.has(id)) yield bag;
    }
  }

  function reservePickups(id: string, player: ArenaPoint, accept: (drops: readonly SongshanBag[]) => boolean,
    now: number, playerId?: string, all = false) {
    const selected = bags.get(id);
    if (!selected) return;
    const group = selected.groupId ?? selected.id;
    const drops = all ? [...bags.values()].filter(bag => (bag.groupId ?? bag.id) === group) : [selected];
    if (drops.some(bag => bagOwners.get(bag.id) !== playerId || reservedBags.has(bag.id) || now >= bag.expiresAt ||
        distance(bag.position, player) > SONGSHAN_PICKUP_RANGE)) return;
    for (const bag of drops) reservedBags.add(bag.id);
    let accepted = false;
    try {
      accepted = accept(drops);
      return accepted ? drops : undefined;
    } finally {
      if (!accepted) for (const bag of drops) reservedBags.delete(bag.id);
    }
  }

  function reservePickup(id: string, player: ArenaPoint, accept: (item: SongshanLootItem) => boolean, now: number, playerId?: string) {
    return !!reservePickups(id, player, ([bag]) => accept(bag.item), now, playerId);
  }

  function finishPickup(id: string, committed: boolean) {
    if (reservedBags.delete(id) && committed) removeBag(id);
  }

  const claimOwner = (id: string) => claims.get(id)?.owner;

  return {
    initialize,
    checkpoint(): SongshanCheckpoint {
      return {
        mobs: [...mobs.values()].filter(mob => mob.life > 0 || mob.hp !== mob.spawn.maxHp ||
          mob.phase === "attack" || mob.phase === "chase" || mob.phase === "return").map(({ spawn, home, ...mob }) =>
          ({ ...mob, home: { x: home.x, z: home.z, heading: home.heading }, spawnId: spawn.id })),
        bags: [...bags.values()],
      };
    },
    restore(checkpoint: SongshanCheckpoint) {
      for (const { spawnId, ...state } of checkpoint.mobs) {
        const spawn = spawnIds.get(spawnId);
        if (!spawn && spawnId === BACH_LAM_HY_ID) continue;
        if (!spawn) throw new Error("Unknown persisted Tung Sơn spawn");
        const previous = mobs.get(spawnId + ":0");
        if (previous) removeMob(previous);
        const danger = state.danger;
        const mob = { ...state, spawn,
          danger: danger && { ...danger, id: danger.id ?? danger.startedAt, heading: danger.heading ?? state.heading,
            released: danger.released ?? danger.impacted } };
        addMob(mob);
        if (spawnId === BACH_LAM_HY_ID) {
          boss = mob;
          bossEffectEvents = [];
          bossThreats.clear();
          bossDamage.clear();
          claims.delete(mob.id);
          bossTargetMotion = undefined;
        }
        if (state.phase === "attack" || state.phase === "chase") focusByMob.set(state.id, SOLO_PLAYER);
      }
      for (const bag of checkpoint.bags) {
        if (boss || !bag.id.startsWith(BACH_LAM_HY_ID + ":")) bags.set(bag.id, bag);
      }
    },
    mobs: (): Iterable<SongshanMob> => mobs.values(),
    mobsNear: (position: ArenaPoint, range: number): readonly SongshanMob[] => inSpawnOrder(mobsInRange(position, range)),
    hasMovingMobNear(position: ArenaPoint, range: number) {
      for (const { phase } of mobsInRange(position, range)) {
        if (phase !== "idle" && phase !== "dead") return true;
      }
      return false;
    },
    lifecycle: () => lifecycle,
    bags: (): Iterable<SongshanBag> => bagsFor(),
    bagsFor,
    target: (id: string): SongshanMob | undefined => mobs.get(id),
    bag: (id: string) => bags.get(id),
    claimOwner,
    isClaimed: (id: string, playerId: string) => claimOwner(id) === playerId,
    bossMob: (): SongshanMob | undefined => boss,
    bossEffectSequence: () => bossEffectSequence,
    bossEffects,
    inBossCombat(playerId: string | undefined, position: ArenaPoint, now: number) {
      return !!boss && (boss.phase === "chase" || boss.phase === "attack") && withinLeash(boss, position) &&
        (focusByMob.get(boss.id) === (playerId ?? SOLO_PLAYER) ||
          (playerId !== undefined && recentThreat(bossThreats.get(playerId), now) > 0));
    },
    bossResources: () => boss?.bossTurn,
    bossStatuses: () => boss?.bossStatuses ?? NO_STATUSES,
    fightBoss(playerId: string | undefined, position: ArenaPoint, now: number,
      run: (mob: SongshanMob, turn: BachLamHyTurn | undefined, blocked: boolean) =>
        { turn: BachLamHyTurn | undefined; statuses: AppliedStatus[]; position?: ArenaPoint;
          visualEvents?: readonly CombatEvent[]; peerId?: PeerRecipient } | undefined) {
      if (!boss || boss.danger || (boss.phase !== "chase" && boss.phase !== "attack") ||
          focusByMob.get(boss.id) !== (playerId ?? SOLO_PLAYER) || !insideActivity(position, boss.spawn.activity)) return;
      const saved = boss.bossTurn;
      if ((saved?.actions?.now ?? -1) >= now) return;
      const actionsBefore = saved?.actions;
      const previous = actionsBefore?.cast && boss.bossActionLocked
        ? { ...saved, actions: { ...actionsBefore, cast: null } } : saved;
      const result = run(boss, previous, boss.bossActionLocked ?? false);
      if (!result || boss.hp <= 0) return;
      boss.bossTurn = result.turn;
      boss.bossStatuses = result.statuses;
      const actions = result.turn?.actions;
      boss.cast = actions?.cast ?? undefined;
      if (result.visualEvents?.length) {
        const fresh: typeof bossEffectEvents = [];
        for (const event of result.visualEvents) {
          const { kind, at, skillId, phase, hitAt, ground, castId } = event;
          if (skillId === undefined || (kind !== "impact" && (kind !== "cast" || !phase))) continue;
          const active = boss.cast?.id === castId ? boss.cast : actionsBefore?.cast?.id === castId ? actionsBefore?.cast : undefined;
          const player = event.target === "player";
          const effect: BachLamHyEffectEvent = { id: ++bossEffectSequence, kind, at, skillId, phase, hitAt, ground,
            castKey: castId === undefined ? undefined : bossCastKey(boss, castId, active?.startedAt ?? at),
            target: player ? result.peerId : event.target, targetPosition: player ? { ...position } : undefined };
          fresh.push({ event: effect, playerId: player ? playerId : undefined });
        }
        bossEffectEvents = [...recentBossEffects(now, activeBossCast()), ...fresh].slice(-MAX_BOSS_EFFECT_EVENTS);
      }
      boss.strike = result.turn?.strike;
      const flight = actions?.flight ?? boss.flight;
      if (flight) {
        if (result.position) setPosition(boss, result.position);
        boss.heading = Math.atan2(flight.to.x - flight.from.x, flight.to.z - flight.from.z);
        boss.route.length = 0;
        boss.routeTarget = undefined;
      }
      boss.flight = actions?.flight ?? undefined;
      if (!boss.flight && (boss.cast || boss.strike)) faceChallenger(boss, position);
      const next = boss.cast || boss.strike || (actions?.recoveryUntil ?? 0) > now ? "attack" : "chase";
      if (boss.phase !== next) phase(boss, next, now);
    },
    /** Bring a fallen boss back without waiting for its timer. */
    summonBoss(now: number) {
      if (!boss || boss.phase !== "dead") return false;
      respawn(boss, now);
      return true;
    },
    updateShared,
    update(now: number, seconds: number, player: ArenaPoint, playerAlive: boolean, terrain: Terrain,
      damagePlayer: (amount: number, targetId: string, skillId?: number) => void, playerStats?: CombatStats, statusFor?: SongshanStatusSource,
      activeRadius = Infinity, playerHidden = false) {
      updateShared(now, seconds, [{ id: SOLO_PLAYER, position: player, alive: playerAlive, hidden: playerHidden,
        stats: playerStats, statuses: statusFor, damage: damagePlayer }], terrain, activeRadius);
    },
    provoke,
    taunt(id: string, now: number, playerId = SOLO_PLAYER) {
      const mob = mobs.get(id);
      if (!mob || mob.hp <= 0 || mob.spawn.structure || (mob === boss && mob.phase === "return")) return;
      if (mob === boss) addBossThreat(playerId, now, 0);
      if (focusByMob.get(id) !== playerId) focus(mob, playerId, now);
    },
    clampHealth(id: string, maximum: number, attacker?: ArenaPoint) {
      const mob = mobs.get(id);
      if (mob && !mob.spawn.structure && Number.isFinite(maximum) && maximum > 0 &&
          (!attacker || insideActivity(attacker, mob.spawn.activity))) mob.hp = Math.min(mob.hp, maximum);
    },
    healBoss(id: string, amount: number) {
      if (boss?.id === id && boss.hp > 0) boss.hp = Math.min(boss.spawn.maxHp, boss.hp + amount);
    },
    hit(id: string, damage: number, now: number, attacker: ArenaPoint, playerId?: string, onLootCreated?: LootCreated,
      companion?: Pick<SongshanPlayer, "id" | "position">) {
      const mob = mobs.get(id);
      if (!mob || !mob.hp || !Number.isFinite(damage) || damage <= 0 ||
          (mob === boss && (mob.phase === "return" || !insideActivity(attacker, mob.spawn.activity)))) return false;
      mob.hitAt = now;
      const actual = Math.min(mob.hp, damage);
      mob.hp -= actual;
      creditDamage(mob, actual, playerId);
      if (mob.hp > 0) {
        if (mob === boss) addBossThreat(playerId ?? SOLO_PLAYER, now, actual);
        const pet = mob === boss ? undefined : companion;
        provoke(id, pet?.position ?? attacker, now, rules.leash, pet?.id ?? playerId);
        return false;
      }
      const rank = mob.spawn.elite ? "elite" : "normal";
      phase(mob, "dead", now);
      if (mob.spawn.structure) {
        mob.respawnAt = now + mob.spawn.structure.respawnMs;
        return true;
      }
      mob.respawnAt = now + (mob === boss ? rules.respawnMs.boss ?? BACH_LAM_HY_RESPAWN_MS : rules.respawnMs[rank]);
      if (mob === boss) dropBossLoot(mob, now, playerId, onLootCreated);
      else {
        const owner = claims.get(id)?.owner;
        if (playerId !== undefined && owner === undefined) return true;
        const item = rollSongshanLoot(random(), rules.dropRules[rank], random);
        if (item) dropLoot([item], id, mob.position, now, owner, onLootCreated);
      }
      return true;
    },
    /** Stands every structure up again with full health, under a new life. */
    rebuild(now: number) {
      for (const mob of [...mobs.values()]) if (mob.spawn.structure) respawn(mob, now);
    },
    repair(id: string) {
      const mob = mobs.get(id);
      if (mob?.spawn.structure && mob.hp > 0) mob.hp = mob.spawn.maxHp;
    },
    /** Lays a player's own prize on the ground. */
    dropPrize(id: string, items: readonly SongshanLootItem[], position: ArenaPoint, now: number, owner: string, onLootCreated?: LootCreated) {
      dropLoot(items, id, position, now, owner, onLootCreated);
    },
    dropBossVoucher(id: string, { position, expiresAt, groupId }: Pick<SongshanBag, "position" | "expiresAt" | "groupId">,
      owner: string, voucherSerial: AutoRongVietVoucherSerial) {
      if (bags.has(id)) return;
      addBag({ id, position, expiresAt, groupId,
        item: { itemId: AUTO_RONG_VIET_VOUCHER_ID, quantity: 1, voucherSerial } }, owner);
    },
    reservePickup,
    reservePickups,
    finishPickup,
    pickup(id: string, player: ArenaPoint, accept: (item: SongshanLootItem) => boolean, now = 0) {
      if (!reservePickup(id, player, accept, now)) return false;
      finishPickup(id, true);
      return true;
    },
    leave(now: number) {
      for (const mob of mobs.values()) {
        if (mob.phase === "attack" || mob.phase === "chase") phase(mob, "return", now);
        else if (mob.phase === "wander") phase(mob, "idle", now);
        mob.nextWanderAt = undefined;
      }
    },
  };
}

export type SongshanState = ReturnType<typeof createSongshanState>;
