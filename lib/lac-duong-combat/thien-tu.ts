import { BASIC_STEALTH_ID } from "./basic-skills";
import { getDefaultAttackSkill } from "./catalog";
import {
  canMobCast, canMobLeap, combatAllowsMovement, combatIsStealthed, combatMobMaxHp, combatMovementMultiplier,
  isHostileTarget, MOB_COMBAT_PLAYER, runMobTurn, updateCombat, type MobCombatActions, type MobCombatDecision,
} from "./engine";
import { blindWalkDestination } from "./math";
import {
  findCombatSkill, NPC_THANH_TAM_COOLDOWN_MS, RANK_16_MASTERY, skillTargetsGround, type ArenaBounds, type ArenaPoint, type CombatCatalog,
  type CombatEffect, type CombatMobTarget, type CombatSkill, type CombatState, type CombatStats, type CombatStatus,
  type MobCombatTuning, type MobRecipient, type Recipient,
} from "./model";
import { RECOVERY_ITEMS, recoveryCooldownKey, recoveryItemBlocker } from "./recovery-items";
import { canDetonateTrap } from "./traps";

export const THIEN_TU_EVENT = "Kích Sát Thiên Tử";
export const THIEN_TU = "mob:thien-tu";
export const THIEN_Y = "mob:thien-y";
export const THIEN_DAO = "mob:thien-dao";
export const THIEN_TU_NPC_ID = "thien-tu";
export const THIEN_TU_TITLE = "Top 1 Độc Tôn Thiên Hạ";
export const THIEN_TU_INTERACTION_RANGE = 3;
const RECOVERY_COOLDOWNS = new Set([...RECOVERY_ITEMS.values()].map(recoveryCooldownKey));
const CONFINEMENT_SKILL_ID = 525;
const BASE_MP = 21_000;
const BASE_ACCURACY = 10_500;
const OPENING_RESISTANCE_BONUS = 35;

// Store base stats so fixed opening-buff bonuses bring each fighter to its intended starting values.
export const THIEN_TU_ROSTER = [
  { id: THIEN_TU, name: "Thiên Tử", schoolName: "Tiêu Dao", school: 8, home: { x: 255, z: 112 }, side: 0,
    hp: 300_000, mp: BASE_MP, accuracy: 15_500, portrait: "ui-player-portrait.png",
    attack: { internal: 60_500, fire: 4_000, poison: 1_500 },
    resistances: { ice: 400, fire: 400 - OPENING_RESISTANCE_BONUS, mystic: 400, poison: 400 },
    buffs: [526, 528, 536, 537, 542, 543], control: [CONFINEMENT_SKILL_ID, 533, 540, 547],
    skirmish: [523, 538, 522],
    attacks: [535, 546, 541, 523, 538, 531, 529, 544, 527, 545, 522] },
  { id: THIEN_Y, name: "Thiên Ý", schoolName: "Nga My", school: 4, home: { x: 250.5, z: 112.5 }, side: -1,
    hp: 200_000, mp: 80_200 - 3_200, accuracy: BASE_ACCURACY, portrait: "ui-player-party-1.png",
    attack: { internal: 40_800, ice: 2_250, mystic: 2_400 },
    resistances: { ice: 300, fire: 300, mystic: 300, poison: 300 },
    buffs: [409, 412, 422, 425], control: [415, 405, 428],
    skirmish: [402, 427, 404],
    attacks: [402, 404, 421, 427, 403, 418, 426] },
  { id: THIEN_DAO, name: "Thiên Đạo", schoolName: "Tinh Túc", school: 5, home: { x: 259.5, z: 112.5 }, side: 1,
    hp: 200_000 - 4_628, mp: BASE_MP, accuracy: BASE_ACCURACY, portrait: "ui-player-party-3.png",
    attack: { internal: 62_000, poison: 3_000 },
    resistances: { ice: 300, fire: 300, mystic: 300, poison: 300 - OPENING_RESISTANCE_BONUS },
    buffs: [436, 438, 439, 442, 446, 452, 453], control: [455, 457, 435],
    skirmish: [445, 441, 433],
    attacks: [445, 432, 437, 443, 451, 450, 441, 433, 434, 456, 448] },
] as const;

type Boss = (typeof THIEN_TU_ROSTER)[number];
export type BossId = Boss["id"];
export const THIEN_NHAT = "mob:thien-nhat";
export const THIEN_TAM = "mob:thien-tam";
export const THIEN_TU_GUARD_TITLE = { name: "Bá Đạo Thương Vương", animation: 155 };
export const THIEN_TU_REFUSAL = "Các hạ hãy đánh bại Thiên Nhật và Thiên Tâm ở ngoài cửa. Qua được hai người ấy, ta mới giao chiến.";
const GUARD_POWER = 0.5;
const [, ngaMy, tinhTuc] = THIEN_TU_ROSTER;
export const THIEN_TU_GUARDS = [
  { id: THIEN_NHAT, name: "Thiên Nhật", schoolName: ngaMy.schoolName, school: ngaMy.school, home: { x: 250, z: 164 },
    hp: 100_000, mp: BASE_MP, accuracy: BASE_ACCURACY, portrait: tinhTuc.portrait,
    attack: { internal: 10_800, ice: 2_250, mystic: 2_400 },
    resistances: { ice: 200, fire: 200, mystic: 200, poison: 200 },
    buffs: [412, 422, 425], control: [428, 405], attacks: ngaMy.skirmish },
  { id: THIEN_TAM, name: "Thiên Tâm", schoolName: "Thiên Long", school: 6, home: { x: 260, z: 164 },
    hp: 100_000, mp: BASE_MP, accuracy: BASE_ACCURACY, portrait: tinhTuc.portrait,
    attack: { internal: 12_000, mystic: 3_000 },
    resistances: { ice: 200, fire: 200, mystic: 200 - OPENING_RESISTANCE_BONUS, poison: 200 },
    buffs: [466, 482, 483], control: [490, 465], attacks: [471, 478, 463] },
] as const;
type Guard = (typeof THIEN_TU_GUARDS)[number];
export type GuardId = Guard["id"];
export type ThienTuGuardPhase = "posted" | "fighting" | "returning" | "cleared";

export function isThienTuGuard(id: MobRecipient): id is GuardId {
  return id === THIEN_NHAT || id === THIEN_TAM;
}

type Navigator = {
  route: (from: ArenaPoint, to: ArenaPoint) => ArenaPoint[];
  traceLanding: (from: ArenaPoint, to: ArenaPoint) => ArenaPoint | undefined;
};
export type ThienTuPhase = "waiting" | "fighting" | "won" | "lost";
export type ThienTuVictory = "pending" | "acknowledged";

const RETAINER_HP_RATIO = 0.8;
const RECOVERY_HP_PERCENT = 50;
const TUNING: MobCombatTuning = { controlRecoveryMs: 6_500, damageScale: 0.56, healScale: 0.67 };
const HEALER_TUNING: MobCombatTuning = { ...TUNING, healTarget: { recipient: THIEN_TU, hpPercent: RECOVERY_HP_PERCENT } };
const GUARD_TUNING: MobCombatTuning = { ...TUNING,
  damageScale: TUNING.damageScale * GUARD_POWER, healScale: TUNING.healScale * GUARD_POWER };
const GUARD_AGGRO_RANGE = 18;
const THANH_TAM = 424;
const COVERED_HEAL_HP_RATIO = 0.9;
const CHASE_SLOWS = new Map<number, number>([[ngaMy.school, 404], [tinhTuc.school, 434]]);
const CHASE_SLOW_IDS = new Set(CHASE_SLOWS.values());
const GUARD_COVER_WAIT_MS = 850;
const GUARD_MEDICINE = RECOVERY_ITEMS.get(31000001)!;
const PALACE_GATE = { minX: 246, maxX: 263, z: 123 };
// Outside the palace gate, through the southern stairs of Quảng trường Tiền Phủ.
const GUARD_CHASE_AREA = { minX: 220, maxX: 294, minZ: PALACE_GATE.z, maxZ: 263 };
const OPENING_GRACE_MS = 3_000;
const OPENING_ATTACK_MS = 4_200;
const SQUAD_ATTACK_MS = 2_600;
const FULL_PRESSURE_ATTACK_MS = 1_100;
const PERSONAL_ATTACK_INTERVAL_FACTOR = 2.75;
const RETAINER_ATTACK_INTERVAL_MS = SQUAD_ATTACK_MS * PERSONAL_ATTACK_INTERVAL_FACTOR;
const PRESSURE_RAMP_MS = 20_000;
const FIRST_CONTROL_MS = 9_000;
const CONTROL_INTERVAL_MS = 12_000;
const PRESSURE_CONTROL_INTERVAL_MS = 9_000;
const CHANNEL_LIMIT_MS = 4_500;
const CLEANSE = { [THIEN_TU]: 539, [THIEN_Y]: 419, [THIEN_DAO]: 449 };
const THINK_MS = 180;
const WALK_SPEED = 4.9;
const MIN_RETREAT_SPEED = 1.2;
const FIGHTER_SPACING = 3.2;
const COVER_WAIT_MS = 850;
const LEAP_COOLDOWN_MS = 11_000;
const BLOCKED_MOVEMENT_MS = 3_000;
const AI_ORDER = [THIEN_TU_ROSTER[2], THIEN_TU_ROSTER[0], THIEN_TU_ROSTER[1]];
const THIEN_Y_TITLES = [
  { name: "Top 2 Phú Hào", animation: 148 },
  { name: "Top 3 Phú Hào", animation: 149 },
  { name: "Top 2 Võ Lâm Chí Tôn", animation: 153 },
];

export function thienTuTitles(random = Math.random) {
  return {
    [THIEN_TU]: { name: THIEN_TU_TITLE, animation: 152 },
    [THIEN_Y]: THIEN_Y_TITLES[Math.floor(random() * THIEN_Y_TITLES.length)],
    [THIEN_DAO]: { name: "Top 1 Phú Hào", animation: 147 },
  };
}

const distance = (a: ArenaPoint, b: ArenaPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function along(from: ArenaPoint, to: ArenaPoint, meters: number) {
  const length = distance(from, to);
  if (!length) return from;
  const fraction = Math.min(1, meters / length);
  return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction };
}

function formationGoal(target: ArenaPoint, center: ArenaPoint, side: number, depth: number) {
  const length = distance(target, center);
  const x = length >= 2 ? (center.x - target.x) / length : 0;
  const z = length >= 2 ? (center.z - target.z) / length : -1;
  return { x: target.x + x * depth - z * side * 4.2, z: target.z + z * depth + x * side * 4.2 };
}

function nearbyAlly(view: CombatState) {
  return Object.values(view.mobs ?? {}).find(ally => ally.hp > 0 && ally.fighter?.allied &&
    distance(ally.position, view.position) < FIGHTER_SPACING);
}

function hasFighterSpace(view: CombatState, point: ArenaPoint, walking = false) {
  return Object.values(view.mobs ?? {}).every(ally => {
    if (!ally.hp || !ally.fighter?.allied) return true;
    const gap = distance(ally.position, point);
    return gap >= FIGHTER_SPACING || (walking && gap > distance(ally.position, view.position) + 0.001);
  });
}

function hardControl(status: CombatStatus) {
  return status.moveLocked || status.blocksSkillUse || !!status.actionLocks?.length;
}

type CastDecision = Extract<MobCombatDecision, { type: "cast" }>;

function coveredHeal(view: CombatState, skill: CombatSkill | undefined): CastDecision | undefined {
  if (!skill) return;
  const priority = view.mobTurn?.tuning.healTarget;
  const leader = priority && view.mobs?.[priority.recipient];
  if (priority && leader?.hp && leader.hp < combatMobMaxHp(view, leader.id) * priority.hpPercent / 100 &&
      canMobCast(view, skill, leader.id)) return { type: "cast", skill, target: leader.id };
  const ownRatio = view.player.hp / view.player.maxHp;
  let target: Recipient | undefined;
  let lowest = COVERED_HEAL_HP_RATIO;
  if (ownRatio < lowest && canMobCast(view, skill, "player")) {
    target = "player";
    lowest = ownRatio;
  }
  for (const ally of Object.values(view.mobs ?? {})) {
    if (!ally.hp || !ally.fighter?.allied || ally.id === priority?.recipient) continue;
    const ratio = ally.hp / combatMobMaxHp(view, ally.id);
    if (ratio >= lowest || !canMobCast(view, skill, ally.id)) continue;
    target = ally.id;
    lowest = ratio;
  }
  if (target) return { type: "cast", skill, target };
}

function retreatingFrom(view: CombatState, world: CombatState, previous: ArenaPoint, elapsed: number) {
  return elapsed > 0 && combatAllowsMovement(world) &&
    distance(view.position, world.position) - distance(view.position, previous) >= MIN_RETREAT_SPEED * elapsed / 1000;
}

function retreatControl(view: CombatState, world: CombatState, locks: readonly number[],
  cast: (id: number) => CastDecision | undefined, allies: Iterable<{ actions?: MobCombatActions }>) {
  const range = distance(view.position, world.position);
  let fallback: CastDecision | undefined;
  for (const id of locks) {
    const action = cast(id);
    if (!action || (action.skill.area && range > action.skill.area.radius)) continue;
    const lock = action.skill.effects.find(effect => effect.kind === "status" && effect.recipient === "dummy" && effect.status.moveLocked);
    if (!lock) continue;
    if ((lock.chancePercent ?? 100) >= 100) return { action, lock: true };
    fallback ??= action;
  }
  const slowId = view.schoolId === null ? undefined : CHASE_SLOWS.get(view.schoolId);
  if (slowId !== undefined && !world.statuses.player.some(({ status }) => (status.movementSpeedPercent ?? 0) < 0) &&
      !Array.from(allies).some(({ actions }) => actions?.pendingHits.some(hit =>
        hit.recipient === MOB_COMBAT_PLAYER && CHASE_SLOW_IDS.has(hit.skillId)))) {
    const action = cast(slowId);
    if (action) return { action, lock: false };
  }
  if (fallback) return { action: fallback, lock: true };
}

function fighterRatio(state: CombatState, id: BossId | GuardId) {
  const mob = state.mobs?.[id];
  return mob?.hp ? mob.hp / combatMobMaxHp(state, id) : 0;
}

function fighterPenetration(id: BossId | GuardId): CombatStats["penetration"] {
  const points = id === THIEN_TU ? 500 : 200;
  return { ice: points, fire: points, mystic: points, poison: points };
}

export function refreshThienTuPenetration(state: CombatState): CombatState {
  const { mobs } = state;
  if (!mobs) return state;
  let updatedMobs: typeof mobs | undefined;
  for (const { id } of [...THIEN_TU_ROSTER, ...THIEN_TU_GUARDS]) {
    const mob = mobs[id];
    if (!mob?.stats) continue;
    updatedMobs ??= { ...mobs };
    updatedMobs[id] = { ...mob, stats: { ...mob.stats, penetration: fighterPenetration(id) } };
  }
  return updatedMobs ? { ...state, mobs: updatedMobs } : state;
}

function spawnedFighter(profile: Boss | Guard, title: string): CombatMobTarget {
  const { id, name, schoolName, school, home, portrait, hp, mp, accuracy } = profile;
  const stats: CombatStats = {
    attack: { external: 3_000, ice: 0, fire: 0, mystic: 0, poison: 0, ...profile.attack },
    defense: { external: 20_000, internal: 20_000, ...profile.resistances },
    penetration: fighterPenetration(id),
    accuracy, evasion: 3_000, critical: 15, criticalDefense: 180,
  };
  return {
    id, name, title: [title, schoolName].join(" · "), level: 89, hp, maxHp: hp,
    position: home, stats, portraitUrl: "/assets/lac-duong-local/" + portrait,
    fighter: { schoolId: school, mp, maxMp: mp, rage: school === ngaMy.school ? 850 : 450, maxRage: 1_000,
      proficiency: { masteryLevel: RANK_16_MASTERY, trainingScore: 440 },
      baseLimits: { hp, mp, rage: 1_000 } },
  };
}

function permanentBuffs(skill: CombatSkill | undefined) {
  return (skill?.effects ?? []).flatMap(effect =>
    effect.kind === "status" && effect.recipient === "player" && effect.status.kind === "buff"
      ? [{ ...effect.status, durationMs: null }] : []);
}

function squadCatalog(catalog: CombatCatalog): CombatCatalog {
  return {
    ...catalog,
    schools: catalog.schools.map(school => ({
      ...school,
      skills: school.skills.map(skill => {
        if (skill.id === CONFINEMENT_SKILL_ID) return { ...skill, approach: true };
        if (skill.id === 420) return { ...skill, cooldownMs: 45_000 };
        if (skill.id === 408) return { ...skill, cooldownMs: 75_000 };
        if (skill.id === 439) return { ...skill, cooldownMs: 360_000 };
        if (skill.id === THANH_TAM) return { ...skill, targetRule: "friendly" as const, cooldownMs: NPC_THANH_TAM_COOLDOWN_MS };
        if (THIEN_TU_ROSTER.some(boss => boss.school === school.id && boss.attacks.some(id => id === skill.id)) &&
            skill.channelMs > CHANNEL_LIMIT_MS) return { ...skill, channelMs: CHANNEL_LIMIT_MS };
        return skill;
      }),
    })),
  };
}

type Tactics = {
  actions?: MobCombatActions;
  thinkAt: number;
  engageAt: number;
  attackAt: number;
  leapAt: number;
  routeAt: number;
  route: ArenaPoint[];
  goal?: ArenaPoint;
  blockedMovementMs?: number;
  dodge?: { point: ArenaPoint; until: number };
  blind?: { point: ArenaPoint; until: number };
  avoidedCast?: number;
};

type FighterRoute = Pick<Tactics, "routeAt" | "route" | "goal" | "blockedMovementMs">;
type FighterPursuit = { target: ArenaPoint; inArea?: (point: ArenaPoint) => boolean };
type GuardTactics = FighterRoute & { actions?: MobCombatActions; leapAt: number; attackAt?: number };
type GuardSupport = { healer: GuardId; waitUntil: number; coverAt?: number };
type BossSupport = { target: BossId; waitUntil: number; coverAt?: number };
export type FighterCorpse = { position: ArenaPoint; heading: number; at: number };
type FighterCorpses = Partial<Record<MobRecipient, FighterCorpse>>;

export type ThienTuCheckpoint = {
  actors: [BossId, Tactics][];
  phase: ThienTuPhase;
  lastTick: number;
  lastSeen: ArenaPoint;
  retainersActive: boolean;
  pressureAt?: number;
  nextAttackAt: number;
  nextControlAt: number;
  controlUntil: number;
  nextHeal: number;
  support?: BossSupport;
  corpses?: FighterCorpses;
  challengerLevel: number;
};

export type ThienTuGuardCheckpoint = {
  actors: [GuardId, GuardTactics][];
  phase: ThienTuGuardPhase;
  defeated: boolean;
  lastTick: number;
  lastSeen: ArenaPoint;
  nextHealAt: number;
  nextControlAt: number;
  controlUntil: number;
  support?: GuardSupport;
  corpses?: FighterCorpses;
  unreachableTarget?: ArenaPoint;
};

function rememberDeaths(corpses: FighterCorpses, state: CombatState, roster: readonly { id: MobRecipient }[]) {
  for (const { id } of roster) {
    const mob = state.mobs?.[id];
    if (mob?.hp !== 0 || corpses[id]) continue;
    const { position } = mob;
    corpses = { ...corpses, [id]: { position, heading: Math.atan2(state.position.x - position.x, state.position.z - position.z), at: state.now } };
  }
  return corpses;
}

function stepFighterRoute(navigation: Navigator, bot: FighterRoute, from: ArenaPoint, goal: ArenaPoint,
  now: number, length: number, pursuit?: FighterPursuit): ArenaPoint | undefined {
  const { target, inArea } = pursuit ?? {};
  if (!length || (!target && distance(from, goal) < 0.15)) return;
  if (!bot.goal || (now >= bot.routeAt && (!bot.route.length || distance(bot.goal, goal) >= 0.6))) {
    const plan = (point: ArenaPoint) => {
      const path = navigation.route(from, point);
      return inArea && !path.every(inArea) ? [] : path;
    };
    bot.goal = goal;
    bot.route = target && goal !== target && distance(from, goal) < 0.15 ? [] : plan(goal);
    if (!bot.route.length && target && goal !== target) bot.route = plan(target);
    bot.routeAt = now + (bot.route.length > 1 ? 550 : bot.route.length ? 225 : 850);
  }
  while (bot.route[0] && distance(from, bot.route[0]) <= 0.001) bot.route.shift();
  if (!bot.route[0]) return;
  const wanted = along(from, bot.route[0], length);
  const destination = navigation.traceLanding(from, wanted);
  if (destination && inArea && !inArea(destination)) {
    bot.route.length = 0;
    return;
  }
  if (destination !== wanted) bot.route.length = 0;
  if (destination && distance(from, destination) > 0.001) return destination;
}

function recordBlockedMovement(bot: FighterRoute, elapsed: number, moved: boolean) {
  bot.blockedMovementMs = moved ? undefined : (bot.blockedMovementMs ?? 0) + elapsed;
}

function moveFighter(navigation: Navigator, view: CombatState, bot: FighterRoute, goal: ArenaPoint,
  elapsed: number, speed = WALK_SPEED, pursuit?: FighterPursuit): MobCombatDecision | undefined {
  if (!combatAllowsMovement(view) || view.cast) return;
  const length = elapsed * speed * combatMovementMultiplier(view) / 1000;
  if (length <= 0.001) return;
  const from = view.position;
  const destination = stepFighterRoute(navigation, bot, from, goal, view.now, length, pursuit);
  if (pursuit) recordBlockedMovement(bot, elapsed, !!destination);
  if (!destination || hasFighterSpace(view, destination, true)) return destination && { type: "walk", destination };
  const angle = Math.atan2(destination.z - from.z, destination.x - from.x);
  for (const turn of [Math.PI / 3, -Math.PI / 3]) {
    const point = { x: from.x + Math.cos(angle + turn) * length, z: from.z + Math.sin(angle + turn) * length };
    const slide = navigation.traceLanding(from, point);
    if (slide && (!pursuit?.inArea || pursuit.inArea(slide)) && distance(from, slide) > 0.01 && hasFighterSpace(view, slide, true)) {
      return { type: "walk", destination: slide };
    }
  }
  // Keep moving through narrow passages where the formation cannot spread out.
  if (pursuit) return { type: "walk", destination };
}

function attackPosition(navigation: Navigator, formation: ArenaPoint, target: ArenaPoint) {
  // The formation point must be walkable and have a clear line to the challenger.
  return navigation.traceLanding(target, formation) === formation ? formation : target;
}

function inGuardChaseArea({ x, z }: ArenaPoint) {
  const { minX, maxX, minZ, maxZ } = GUARD_CHASE_AREA;
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}

function freezeBattle(state: CombatState, roster: readonly { id: MobRecipient }[]): CombatState {
  const statuses = { ...state.statuses };
  for (const { id } of roster) {
    if (statuses[id]) statuses[id] = statuses[id].map(effect => ({ ...effect, nextTickAt: null, expiresAt: null }));
  }
  return { ...state, statuses, pendingHits: [], traps: [] };
}

function withBasicAttackDamage(tuning: MobCombatTuning, attack: CombatSkill | undefined, interval: number): MobCombatTuning {
  if (!attack) return tuning;
  const repeatMs = attack.chargeMs + Math.max(attack.actionMs, attack.cooldownMs, attack.channelMs);
  // Spread the previous basic attack damage over the faster F1 cadence.
  const damageScale = tuning.damageScale * Math.min(1, repeatMs / interval);
  return { ...tuning, damageScaleBySkill: { [attack.id]: damageScale } };
}

function recoveredBetween(actions: MobCombatActions | undefined, lastTick: number, now: number) {
  return !!actions && !actions.cast && actions.recoveryUntil > lastTick && actions.recoveryUntil <= now;
}

function hostileEffect(effect: CombatEffect): boolean {
  return effect.recipient === "dummy" && (effect.kind === "damage" || effect.kind === "randomStatus" ||
    effect.kind === "drain" || (effect.kind === "status" && (effect.status.kind === "debuff" || hardControl(effect.status))) ||
    (effect.kind === "sequence" && effect.effects.some(hostileEffect)));
}

export function createThienTuBattle(baseCatalog: CombatCatalog, navigation: Navigator, titles = thienTuTitles(), saved?: ThienTuCheckpoint) {
  const catalog = squadCatalog(baseCatalog);
  const defaultAttacks = new Map(catalog.schools.map(school => [school.id, getDefaultAttackSkill(school)]));
  const actors = new Map<BossId, Tactics>(saved?.actors);
  let phase: ThienTuPhase = saved?.phase ?? "waiting";
  let lastTick = saved?.lastTick ?? 0;
  let lastSeen: ArenaPoint = saved?.lastSeen ?? THIEN_TU_ROSTER[0].home;
  let retainersActive = saved?.retainersActive ?? false;
  let pressureAt = saved?.pressureAt;
  let nextAttackAt = saved?.nextAttackAt ?? 0;
  let nextControlAt = saved?.nextControlAt ?? 0;
  let controlUntil = saved?.controlUntil ?? 0;
  let nextHeal = saved?.nextHeal ?? 0;
  let support = saved?.support;
  let corpses = saved?.corpses ?? {};
  let awaitingRebirth = false;
  let challengerLevel = saved?.challengerLevel ?? 89;

  const skill = (boss: Boss, id: number) => findCombatSkill(catalog, boss.school, id);

  function attackPace(now: number) {
    const pressure = pressureAt === undefined ? 0 : Math.min(1, (now - pressureAt) / PRESSURE_RAMP_MS);
    const interval = retainersActive ? SQUAD_ATTACK_MS - (SQUAD_ATTACK_MS - FULL_PRESSURE_ATTACK_MS) * pressure : OPENING_ATTACK_MS;
    return { pressure, interval, personalInterval: retainersActive ? interval * PERSONAL_ATTACK_INTERVAL_FACTOR : interval };
  }

  function bossTuning(boss: Boss, personalInterval: number): MobCombatTuning {
    const tuning = boss.id === THIEN_Y ? HEALER_TUNING : TUNING;
    return withBasicAttackDamage(tuning, defaultAttacks.get(boss.school), personalInterval);
  }

  function openingBuffs(boss: Boss) {
    const groupBuffs = [
      ...boss.buffs,
      ...(boss.id !== THIEN_TU ? [526] : []),
      ...(boss.id !== THIEN_DAO ? [436] : []),
    ];
    return groupBuffs.flatMap(id => {
      const source = id === 526 ? THIEN_TU_ROSTER[0] : id === 436 ? THIEN_TU_ROSTER[2] : boss;
      return permanentBuffs(skill(source, id));
    });
  }

  function helpTarget(state: CombatState) {
    const leader = fighterRatio(state, THIEN_TU);
    if (pressureAt !== undefined && leader > 0 && leader < RECOVERY_HP_PERCENT / 100) return THIEN_TU;
    const dao = fighterRatio(state, THIEN_DAO);
    const y = fighterRatio(state, THIEN_Y);
    if (dao > 0 && dao < 0.29) return THIEN_DAO;
    if (y > 0 && y < 0.29) return THIEN_Y;
    if (dao > 0 && dao < 0.67) return THIEN_DAO;
    if (y > 0 && y < 0.59) return THIEN_Y;
  }

  function move(view: CombatState, bot: Tactics, goal: ArenaPoint, elapsed: number): MobCombatDecision | undefined {
    return moveFighter(navigation, view, bot, goal, elapsed);
  }

  function escapePoint(view: CombatState, danger: ArenaPoint, meters: number) {
    const angle = Math.atan2(view.position.z - danger.z, view.position.x - danger.x);
    const currentDistance = distance(view.position, danger);
    for (const offset of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
      const point = { x: view.position.x + Math.cos(angle + offset) * meters, z: view.position.z + Math.sin(angle + offset) * meters };
      const landing = navigation.traceLanding(view.position, point);
      if (landing && distance(view.position, landing) >= 2.5 && distance(landing, danger) - currentDistance >= 1.6 &&
          hasFighterSpace(view, landing)) return landing;
    }
  }

  function dodge(boss: Boss, bot: Tactics, view: CombatState, world: CombatState, elapsed: number): MobCombatDecision | undefined {
    const cast = world.cast;
    if (bot.dodge && view.now < bot.dodge.until) return move(view, bot, bot.dodge.point, elapsed);
    bot.dodge = undefined;
    if (!combatAllowsMovement(view) || view.cast || view.recoveryUntil > view.now) return;
    const coming = cast && findCombatSkill(baseCatalog, world.schoolId, cast.skillId);
    const center = coming?.area && (coming.area.center === "caster" ? world.position : cast?.ground);
    const trap = !center && view.statuses.player.some(({ status }) => status.trapDetection)
      ? world.traps.find(trap => distance(view.position, trap.position) < trap.placement.triggerRadius + 1.8) : undefined;
    const targeted = !center && cast?.target === boss.id;
    const vulnerable = view.player.hp < view.player.maxHp * 0.63 || boss.id !== THIEN_TU;
    const threat = cast && cast.id !== bot.avoidedCast && coming && view.now - cast.startedAt >= 280 &&
      [...coming.effects, ...coming.tickEffects].some(hostileEffect) &&
      ((center && distance(view.position, center) <= coming.area!.radius + 0.4) || (targeted && vulnerable));
    const danger = threat ? center || world.position : trap?.position;
    if (!danger) return;
    const leap = catalog.schools.find(school => school.id === boss.school)?.skills.find(skill => skill.mobility === "lightStep");
    const areaRadius = threat && center ? coming!.area!.radius : trap?.placement.triggerRadius;
    const quick = !areaRadius || (cast && cast.endsAt - view.now < 850);
    if (quick && leap && view.now >= bot.leapAt && canMobLeap(view, leap)) {
      const landing = escapePoint(view, danger, Math.min(10, leap.range.max - 0.1));
      if (landing) {
        bot.leapAt = view.now + LEAP_COOLDOWN_MS;
        bot.avoidedCast = cast?.id;
        return { type: "leap", destination: landing, evade: !!targeted };
      }
    }
    if (areaRadius) {
      const landing = escapePoint(view, danger, Math.max(3, areaRadius - distance(view.position, danger) + 1.5));
      if (landing) {
        bot.dodge = { point: landing, until: view.now + 850 };
        bot.avoidedCast = cast?.id;
        bot.routeAt = 0;
        return move(view, bot, landing, elapsed);
      }
    }
  }

  function decide(boss: Boss, bot: Tactics, view: CombatState, world: CombatState, elapsed: number,
    previousPosition: ArenaPoint): MobCombatDecision | undefined {
    if (view.flight || view.cast || (boss.id !== THIEN_TU && !retainersActive)) return;
    const playerControlled = world.statuses.player.some(({ status }) => hardControl(status));
    const heal = boss.id === THIEN_Y ? coveredHeal(view, skill(boss, THANH_TAM)) : undefined;
    if (playerControlled && heal) {
      nextHeal = view.now + NPC_THANH_TAM_COOLDOWN_MS;
      support = undefined;
      return heal;
    }
    const statuses = view.statuses.player.map(instance => instance.status);
    const stance = (id: number) => statuses.some(status => status.id === id);
    if (statuses.some(status => status.disoriented)) {
      if (!bot.blind || view.now >= bot.blind.until) {
        const direction = (view.now / 997 + boss.side + Math.PI * 2) % (Math.PI * 2);
        const point = blindWalkDestination(view.position, () => direction / (Math.PI * 2));
        bot.blind = { point, until: view.now + 700 };
      }
      const wanted = along(view.position, bot.blind.point, elapsed * 0.0017 * combatMovementMultiplier(view));
      const destination = navigation.traceLanding(view.position, wanted);
      if (destination && distance(view.position, destination) > 0.01 && hasFighterSpace(view, destination, true)) {
        return { type: "walk", destination, disoriented: true };
      }
      return;
    }

    const evasion = dodge(boss, bot, view, world, elapsed);
    if (evasion) return evasion;
    const seesPlayer = !combatIsStealthed(world);
    const target = seesPlayer ? world.position : lastSeen;
    const range = distance(view.position, target);
    const formation = formationGoal(target, THIEN_TU_ROSTER[0].home, boss.side, boss.id === THIEN_TU ? 3.2 : 6);
    const goal = seesPlayer ? attackPosition(navigation, formation, target) : formation;
    const visibleLine = seesPlayer && range <= 22 && (range < 0.05 || navigation.traceLanding(view.position, target) === target);
    const pursuing = seesPlayer && (!visibleLine || range > 15);
    if (!pursuing) bot.blockedMovementMs = undefined;
    const injured = helpTarget(world);
    const ownRatio = view.player.hp / view.player.maxHp;
    const threatened = seesPlayer && (world.selectedTarget === boss.id || range < 5);
    const canAttack = visibleLine && view.now >= bot.engageAt && isHostileTarget(view, MOB_COMBAT_PLAYER);
    const canDamage = canAttack && !(boss.id === THIEN_Y && injured === THIEN_TU) &&
      !world.statuses.player.some(({ status }) => status.immuneToDamage);
    const defaultAttack = canDamage ? defaultAttacks.get(boss.school) : undefined;

    function cast(id: number, recipient: Recipient = MOB_COMBAT_PLAYER, ground?: ArenaPoint): CastDecision | undefined {
      const candidate = skill(boss, id);
      if (!candidate || (ground && distance(view.position, ground) > candidate.range.max) ||
          !canMobCast(view, candidate, recipient, ground)) return;
      return { type: "cast", skill: candidate, target: recipient, ground };
    }

    const healer = world.mobs?.[THIEN_Y];
    const controlInterval = pressureAt === undefined ? CONTROL_INTERVAL_MS : PRESSURE_CONTROL_INTERVAL_MS;
    const canCover = canAttack && !playerControlled && view.now >= Math.max(controlUntil, nextControlAt) &&
      !world.statuses.player.some(({ status }) => status.immuneToControl || status.immuneToDamage);
    if (support && boss.id !== THIEN_Y && canCover && view.now < support.waitUntil && support.coverAt === undefined) {
      for (const id of boss.control) {
        const candidate = skill(boss, id);
        if (!candidate || (candidate.area && range > candidate.area.radius)) continue;
        const delay = candidate.chargeMs + Math.round(range * candidate.delayMs / Math.max(1, candidate.range.max));
        if (delay > 1_250) continue;
        const control = cast(id);
        if (!control) continue;
        support.coverAt = view.now + delay;
        nextControlAt = view.now + controlInterval;
        return control;
      }
    }

    if (canDamage && view.recoveryUntil <= view.now && (boss.id !== THIEN_Y || !injured) &&
        retreatingFrom(view, world, previousPosition, elapsed)) {
      const response = retreatControl(view, world, canCover ? boss.control : [], cast, actors.values());
      if (response && (response.lock || !heal)) {
        if (response.lock) nextControlAt = view.now + controlInterval;
        return response.action;
      }
    }

    const crowd = visibleLine && nearbyAlly(view);
    if (crowd) {
      const separated = move(view, bot, escapePoint(view, crowd.position, FIGHTER_SPACING + 1) ?? formation, elapsed);
      if (separated) return separated;
    }

    if (view.now >= bot.thinkAt && view.recoveryUntil <= view.now) {
      bot.thinkAt = view.now + THINK_MS;
      const cleanse = skill(boss, CLEANSE[boss.id])?.effects.find(effect => effect.kind === "cleanse");
      if (cleanse && statuses.some(status => status.dispellable !== false && status.kind === "debuff" &&
          cleanse.groups.some(group => status.group === group || status.collections?.includes(group)))) {
        const ready = cast(CLEANSE[boss.id], "player");
        if (ready) return ready;
      }
      if (threatened && ownRatio < (boss.id === THIEN_Y ? 0.31 : 0.22)) {
        const defense = (boss.id === THIEN_Y && cast(420, "player")) || cast(BASIC_STEALTH_ID, "player");
        if (defense) return defense;
      }
      if (boss.id === THIEN_Y && view.now >= nextHeal && injured) {
        const recipient = injured === boss.id ? "player" : injured;
        const ready = cast(THANH_TAM, recipient);
        if (ready) {
          if (!playerControlled && support && view.now < (support.coverAt ?? support.waitUntil)) return;
          nextHeal = view.now + NPC_THANH_TAM_COOLDOWN_MS;
          support = undefined;
          return ready;
        }
      }
      if (view.player.mp < view.player.maxMp * 0.34) {
        const recovery = boss.id === THIEN_DAO ? 447 : boss.id === THIEN_Y ? 413 : undefined;
        const ready = recovery && cast(recovery, "player");
        if (ready) return ready;
      }
      if (combatIsStealthed(view) && threatened) return move(view, bot, escapePoint(view, target, 7) ?? view.position, elapsed);
      if (visibleLine && !injured && range >= 7 && view.player.mp > view.player.maxMp * 0.65) {
        if (boss.id === THIEN_TU && !stance(17284) && stance(17324)) {
          const ready = cast(532, "player");
          if (ready) return ready;
        }
      }
      if (canAttack && view.now >= Math.max(nextAttackAt, bot.attackAt)) {
        const { pressure, interval, personalInterval } = attackPace(view.now);
        function attack(decision: MobCombatDecision) {
          nextAttackAt = view.now + interval;
          bot.attackAt = view.now + personalInterval;
          return decision;
        }
        const reserveControl = retainersActive && !!healer?.hp;
        const controlDeadline = world.cast?.endsAt ?? 0;
        if (!reserveControl && canCover && controlDeadline > view.now) {
          const preferences = boss.id === THIEN_TU ? [533, 540, 547, 525] : boss.control;
          for (const id of preferences) {
            const candidate = skill(boss, id);
            if (!candidate || (candidate.area && range > candidate.area.radius)) continue;
            const delay = candidate.delayMs * (candidate.range.max > 0 ? range / candidate.range.max : 1);
            if (view.now + candidate.chargeMs + delay >= controlDeadline) continue;
            const ready = cast(id);
            if (!ready) continue;
            nextControlAt = view.now + controlInterval;
            return attack(ready);
          }
        }
        if (canDamage) {
          const attacks: readonly number[] = pressure >= 0.5 ? boss.attacks : retainersActive ? boss.skirmish : [];
          for (const id of attacks) {
            if (id === 426 || (reserveControl && boss.control.some(control => control === id)) ||
                (id === 418 && threatened && ownRatio < 0.7)) continue;
            const candidate = skill(boss, id);
            if (!candidate || (candidate.area?.center === "caster" && range > candidate.area.radius - 0.4)) continue;
            if (candidate.trap?.kind === "place" && range > 4.8) continue;
            const tool = candidate.trap;
            if (tool?.kind === "detonate" && !view.traps.some(trap => canDetonateTrap(trap, tool, view.position) &&
              distance(trap.position, target) <= trap.placement.effectRadius)) continue;
            const ready = cast(id, MOB_COMBAT_PLAYER, skillTargetsGround(candidate) ? target : undefined);
            if (ready) return attack(ready);
          }
        }
      }
      const basicAttack = defaultAttack && cast(defaultAttack.id);
      if (basicAttack) return basicAttack;
      if (seesPlayer && range > 14 && combatAllowsMovement(view)) {
        const landing = navigation.traceLanding(view.position, along(view.position, goal, 12));
        if (landing && distance(view.position, landing) >= 8 && hasFighterSpace(view, landing)) {
          const teleport = boss.id === THIEN_TU && cast(524, "player", landing);
          if (teleport) {
            bot.blockedMovementMs = undefined;
            return teleport;
          }
          const leap = catalog.schools.find(school => school.id === boss.school)?.skills.find(candidate => candidate.mobility === "lightStep");
          if (leap && view.now >= bot.leapAt && canMobLeap(view, leap)) {
            bot.leapAt = view.now + LEAP_COOLDOWN_MS;
            bot.blockedMovementMs = undefined;
            return { type: "leap", destination: landing };
          }
        }
      }
      for (const id of boss.buffs) {
        if (boss.id === THIEN_Y) break;
        const candidate = skill(boss, id);
        if (!candidate?.effects.some(effect => effect.kind === "status" &&
          !statuses.some(status => status.id === effect.status.id))) continue;
        if (id === 439 || (id === 536 && stance(17284))) continue;
        const ready = cast(id, "player");
        if (ready) return ready;
      }
    }

    if (boss.id === THIEN_Y && injured && injured !== THIEN_Y) {
      const ally = world.mobs?.[injured];
      if (ally && distance(view.position, ally.position) > 11) {
        const approachAlly = move(view, bot, along(ally.position, view.position, 8), elapsed);
        if (approachAlly) return approachAlly;
      }
    }
    if (!seesPlayer) return move(view, bot, formation, elapsed);
    if (threatened && ownRatio < 0.34 && range < 4) {
      const retreat = escapePoint(view, target, 5);
      if (retreat) return move(view, bot, retreat, elapsed);
    }
    if (range > 8 || !visibleLine) {
      if (defaultAttack && range <= defaultAttack.range.max && view.recoveryUntil > view.now) return;
      return moveFighter(navigation, view, bot, goal, elapsed, WALK_SPEED, pursuing ? { target } : undefined);
    }
  }

  function win(state: CombatState, now: number) {
    const mobs = { ...state.mobs };
    for (const { id } of THIEN_TU_ROSTER) {
      const mob = mobs[id];
      if (mob?.hp) mobs[id] = { ...mob, hp: 0 };
    }
    const defeated = { ...state, mobs };
    corpses = rememberDeaths(corpses, defeated, THIEN_TU_ROSTER);
    phase = "won";
    actors.clear();
    return updateCombat(defeated, { type: "leaveScene" }, baseCatalog, now);
  }

  return {
    checkpoint(): ThienTuCheckpoint {
      return { actors: [...actors], phase, lastTick, lastSeen, retainersActive, pressureAt, nextAttackAt,
        nextControlAt, controlUntil, nextHeal, support, corpses, challengerLevel };
    },
    phase: () => phase,
    retainersActive: () => phase === "fighting" && retainersActive,
    actions: (id: BossId) => actors.get(id)?.actions,
    corpses: () => corpses,
    start(state: CombatState, now: number, bounds: ArenaBounds, level: number) {
      if (phase !== "waiting" || state.player.hp <= 0 || distance(state.position, THIEN_TU_ROSTER[0].home) > THIEN_TU_INTERACTION_RANGE) return state;
      phase = "fighting";
      actors.clear();
      lastSeen = state.position;
      lastTick = now;
      retainersActive = false;
      pressureAt = undefined;
      nextAttackAt = now;
      nextControlAt = now + FIRST_CONTROL_MS;
      controlUntil = nextHeal = 0;
      support = undefined;
      challengerLevel = level;
      const roster = THIEN_TU_ROSTER.map(boss => spawnedFighter(boss, titles[boss.id].name));
      let next = updateCombat(state, { type: "syncMobs", mobs: roster, bounds }, baseCatalog, now);
      for (const [index, boss] of THIEN_TU_ROSTER.entries()) {
        const initialized = runMobTurn(next, boss.id, undefined, catalog, { controlUntil,
          challengerLevel, tuning: TUNING, opening: openingBuffs(boss), decide: () => undefined, traceLanding: navigation.traceLanding });
        next = initialized.state;
        actors.set(boss.id, { actions: initialized.actions, thinkAt: now + 420 + index * 310,
          engageAt: now + OPENING_GRACE_MS, attackAt: now, leapAt: now + 900, routeAt: 0, route: [] });
      }
      next = updateCombat(next, { type: "selectTarget", selected: true, target: THIEN_TU }, baseCatalog, now);
      const cooldowns = Object.fromEntries(Object.entries(next.cooldowns).filter(([key]) => RECOVERY_COOLDOWNS.has(key)));
      return updateCombat({ ...next, cooldowns }, { type: "refill" }, baseCatalog, now);
    },
    tick(state: CombatState, now: number) {
      if (phase === "lost" || phase === "won") {
        if (state.defeatedAt !== undefined || state.player.hp <= 0) {
          awaitingRebirth = true;
          return state;
        }
        if (phase === "won" && !awaitingRebirth) return state;
        awaitingRebirth = false;
        phase = "waiting";
        corpses = {};
        actors.clear();
        return updateCombat(state, { type: "leaveScene" }, baseCatalog, now);
      }
      if (phase !== "fighting") return state;
      if (!state.mobs?.[THIEN_TU]) {
        phase = "waiting";
        actors.clear();
        return state;
      }
      if (state.mobs[THIEN_TU].hp === 0) return win(state, now);
      if (now - lastTick < 42 && state.player.hp > 0) {
        // Resume on the first frame after recovery so a repeating attack can keep its combo pose.
        const recovered = THIEN_TU_ROSTER.some(({ id }) => recoveredBetween(actors.get(id)?.actions, lastTick, now));
        if (!recovered) return state;
      }
      const elapsed = Math.max(0, Math.min(100, now - lastTick));
      const previousTick = lastTick;
      lastTick = now;
      let next = updateCombat(state, { type: "advance" }, baseCatalog, now);
      if (next.mobs?.[THIEN_TU]?.hp === 0) return win(next, now);
      const previousPosition = lastSeen;
      if (!combatIsStealthed(next)) lastSeen = next.position;
      const leader = fighterRatio(next, THIEN_TU);
      const dao = actors.get(THIEN_DAO)!;
      const y = actors.get(THIEN_Y)!;
      const attackedRetainer = (!retainersActive || dao.engageAt > now || y.engageAt > now) && next.events.some(event =>
        event.at >= previousTick && !event.source && (event.target === THIEN_Y || event.target === THIEN_DAO) &&
        ((event.kind === "cast" && event.phase === "release") || event.kind === "damage" || event.kind === "miss" ||
          event.kind === "immune" || event.kind === "absorb" || event.kind === "taunt"));
      if (attackedRetainer) {
        retainersActive = true;
        for (const bot of actors.values()) {
          bot.engageAt = Math.min(bot.engageAt, now);
          bot.thinkAt = Math.min(bot.thinkAt, now);
        }
      } else if (!retainersActive && leader <= RETAINER_HP_RATIO) {
        retainersActive = true;
        dao.engageAt = Math.max(dao.engageAt, now) + 700;
        y.engageAt = Math.max(y.engageAt, now) + 1_700;
      }
      if (pressureAt === undefined && leader <= RECOVERY_HP_PERCENT / 100) pressureAt = now;
      const injured = retainersActive && now >= nextHeal && helpTarget(next);
      const healer = next.mobs?.[THIEN_Y];
      const ally = injured && next.mobs?.[injured];
      const readyForCover = ally && healer?.hp && distance(healer.position, ally.position) <= 15 &&
        AI_ORDER.some(boss => boss.id !== THIEN_Y && next.mobs?.[boss.id]?.hp &&
          distance(next.mobs[boss.id].position, next.position) <= 15);
      if (!readyForCover) support = undefined;
      else if (injured && support?.target !== injured) support = { target: injured, waitUntil: now + COVER_WAIT_MS };
      const { personalInterval } = attackPace(now);
      for (const boss of AI_ORDER) {
        if (next.player.hp <= 0) break;
        const bot = actors.get(boss.id)!;
        const tuning = bossTuning(boss, personalInterval);
        const turn = runMobTurn(next, boss.id, bot.actions, catalog, { controlUntil, challengerLevel, tuning,
          decide: view => decide(boss, bot, view, next, elapsed, previousPosition), traceLanding: navigation.traceLanding });
        next = turn.state;
        bot.actions = turn.actions;
        controlUntil = turn.controlUntil;
        if (next.mobs?.[THIEN_TU]?.hp === 0) return win(next, now);
      }
      corpses = rememberDeaths(corpses, next, THIEN_TU_ROSTER);
      if (next.player.hp <= 0) {
        phase = "lost";
        return freezeBattle(next, THIEN_TU_ROSTER);
      }
      const living = THIEN_TU_ROSTER.filter(({ id }) => next.mobs?.[id]?.hp);
      if (living.every(({ id }) => (id !== THIEN_TU && !retainersActive) ||
          (actors.get(id)?.blockedMovementMs ?? 0) >= BLOCKED_MOVEMENT_MS)) {
        phase = "waiting";
        actors.clear();
        corpses = {};
        return updateCombat(next, { type: "leaveScene" }, baseCatalog, now);
      }
      return next;
    },
  };
}

export function createThienTuGuardBattle(baseCatalog: CombatCatalog, navigation: Navigator, saved?: ThienTuGuardCheckpoint) {
  const catalog = squadCatalog(baseCatalog);
  const roster = THIEN_TU_GUARDS.map(guard => {
    const school = catalog.schools.find(entry => entry.id === guard.school);
    const basic = getDefaultAttackSkill(school);
    const leap = school?.skills.find(entry => entry.mobility === "lightStep");
    return { ...guard, basic, leap, tuning: withBasicAttackDamage(GUARD_TUNING, basic, RETAINER_ATTACK_INTERVAL_MS) };
  });
  const [nhat, tam] = roster;
  type GuardProfile = (typeof roster)[number];
  const actors = new Map<GuardId, GuardTactics>(saved?.actors);
  const skill = (guard: Guard, id: number) => findCombatSkill(catalog, guard.school, id);
  let phase: ThienTuGuardPhase = saved?.phase ?? "posted";
  let defeated = saved?.defeated ?? false;
  let lastTick = saved?.lastTick ?? 0;
  let lastSeen: ArenaPoint = saved?.lastSeen ?? nhat.home;
  let nextHealAt = saved?.nextHealAt ?? 0;
  let nextControlAt = saved?.nextControlAt ?? 0;
  let controlUntil = saved?.controlUntil ?? 0;
  let support = saved?.support;
  let corpses = phase === "posted" ? {} : saved?.corpses ?? {};
  let unreachableTarget = saved?.unreachableTarget;

  function start(state: CombatState, now: number, bounds: ArenaBounds, challengerLevel: number, closest: Guard) {
    phase = "fighting";
    lastSeen = state.position;
    lastTick = now;
    nextHealAt = nextControlAt = controlUntil = 0;
    support = undefined;
    const mobs = roster.map(guard => spawnedFighter(guard, THIEN_TU_GUARD_TITLE.name));
    let next = updateCombat(state, { type: "syncMobs", mobs, bounds }, baseCatalog, now);
    for (const guard of roster) {
      const opening = guard.buffs.flatMap(id => permanentBuffs(skill(guard, id)));
      const initialized = runMobTurn(next, guard.id, undefined, catalog, { opening, controlUntil, challengerLevel,
        tuning: guard.tuning, decide: () => undefined, traceLanding: navigation.traceLanding });
      next = initialized.state;
      actors.set(guard.id, { actions: initialized.actions, leapAt: now, routeAt: 0, route: [] });
    }
    return updateCombat(next, { type: "selectTarget", selected: true, target: closest.id }, baseCatalog, now);
  }

  function recoveryTarget(state: CombatState) {
    const healer = state.mobs?.[THIEN_NHAT];
    const partner = state.mobs?.[THIEN_TAM];
    const nhatHp = fighterRatio(state, THIEN_NHAT);
    const tamHp = fighterRatio(state, THIEN_TAM);
    const medicineReady = actors.get(THIEN_TAM)?.actions?.cooldowns[recoveryCooldownKey(GUARD_MEDICINE)] ?? 0;
    if (tamHp > 0 && tamHp < 0.42 && state.now >= medicineReady) {
      return { healer: THIEN_TAM, target: THIEN_TAM } as const;
    }
    if (!healer?.hp || state.now < nextHealAt) return;
    const allyInRange = partner?.hp && distance(healer.position, partner.position) <= (skill(nhat, THANH_TAM)?.range.max ?? 0);
    if (allyInRange && tamHp < 0.65 && tamHp < nhatHp) return { healer: THIEN_NHAT, target: THIEN_TAM } as const;
    if (nhatHp < 0.65) return { healer: THIEN_NHAT, target: THIEN_NHAT } as const;
  }

  function beginReturn(state: CombatState, now: number, bounds: ArenaBounds) {
    phase = "returning";
    lastTick = now;
    actors.clear();
    nextHealAt = nextControlAt = controlUntil = 0;
    support = undefined;
    corpses = {};
    const mobs = roster.map(guard => {
      const previous = state.mobs?.[guard.id];
      const mob = previous?.hp ? previous : spawnedFighter(guard, THIEN_TU_GUARD_TITLE.name);
      return { ...mob, returning: true as const };
    });
    const reset = updateCombat(state, { type: "leaveScene" }, baseCatalog, now);
    return updateCombat(reset, { type: "syncMobs", mobs, bounds }, baseCatalog, now);
  }

  function returnToPosts(state: CombatState, now: number) {
    const elapsed = Math.min(100, now - lastTick);
    if (elapsed < 42) return state;
    lastTick = now;
    const mobs = { ...state.mobs };
    let arrived = true;
    for (const { id, home } of roster) {
      const mob = mobs[id];
      if (!mob?.hp) continue;
      let position = mob.position;
      if (distance(position, home) >= 0.15) {
        const route: GuardTactics = actors.get(id) ?? { leapAt: 0, routeAt: 0, route: [] };
        actors.set(id, route);
        const step = stepFighterRoute(navigation, route, position, home, now, elapsed * WALK_SPEED / 1000);
        recordBlockedMovement(route, elapsed, !!step);
        // Recover a guard displaced onto disconnected terrain.
        position = step ?? ((route.blockedMovementMs ?? 0) >= BLOCKED_MOVEMENT_MS ? home : position);
      }
      if (distance(position, home) < 0.15) mobs[id] = { ...mob, position: home, hp: mob.maxHp };
      else {
        mobs[id] = { ...mob, position };
        arrived = false;
      }
    }
    if (!arrived) return { ...state, mobs };

    phase = "posted";
    actors.clear();
    corpses = {};
    return updateCombat({ ...state, mobs: undefined, mobBounds: undefined },
      { type: "selectTarget", selected: state.selected, target: state.selectedTarget ?? undefined }, baseCatalog, now);
  }

  function decide(guard: GuardProfile, view: CombatState, world: CombatState, elapsed: number, previousPosition: ArenaPoint,
    recovery: ReturnType<typeof recoveryTarget>): MobCombatDecision | undefined {
    if (view.flight || view.cast) return;
    const playerControlled = world.statuses.player.some(({ status }) => hardControl(status));
    const heal = guard.id === THIEN_NHAT ? coveredHeal(view, skill(guard, THANH_TAM)) : undefined;
    if (playerControlled && heal) {
      nextHealAt = view.now + NPC_THANH_TAM_COOLDOWN_MS;
      support = undefined;
      return heal;
    }
    const bot = actors.get(guard.id)!;
    const target = lastSeen;
    const formation = formationGoal(target, { x: 255, z: nhat.home.z }, guard.id === THIEN_NHAT ? -1 : 1, 3.8);
    const range = distance(view.position, target);
    const seesPlayer = isHostileTarget(view, MOB_COMBAT_PLAYER);
    const goal = inGuardChaseArea(formation) ? (seesPlayer ? attackPosition(navigation, formation, target) : formation) : target;
    const canAttack = seesPlayer && range <= 15 && (range < 0.05 || navigation.traceLanding(view.position, target) === target);
    if (!seesPlayer || canAttack) bot.blockedMovementMs = undefined;
    const canCover = seesPlayer && !playerControlled && view.now >= Math.max(controlUntil, nextControlAt) &&
      !world.statuses.player.some(({ status }) => status.immuneToControl || status.immuneToDamage);

    function cast(id: number, recipient: Recipient = MOB_COMBAT_PLAYER) {
      const candidate = skill(guard, id);
      if (candidate && canMobCast(view, candidate, recipient)) return { type: "cast", skill: candidate, target: recipient } as const;
    }

    if (view.recoveryUntil <= view.now) {
      if (recovery?.healer === guard.id && support) {
        const partner = world.mobs?.[guard.id === THIEN_NHAT ? THIEN_TAM : THIEN_NHAT];
        if (support.coverAt !== undefined ? view.now < support.coverAt :
          canCover && partner?.hp && distance(partner.position, target) <= 15 && view.now < support.waitUntil) return;
        if (guard.id === THIEN_TAM && !recoveryItemBlocker(view, GUARD_MEDICINE)) {
          return { type: "useRecovery", itemId: GUARD_MEDICINE.id, amount: GUARD_MEDICINE.dose * GUARD_POWER };
        }
        if (guard.id === THIEN_NHAT) {
          const heal = cast(THANH_TAM, recovery.target === guard.id ? "player" : recovery.target);
          if (heal) {
            nextHealAt = view.now + NPC_THANH_TAM_COOLDOWN_MS;
            return heal;
          }
        }
      } else if (support && canAttack && canCover) {
        for (const id of guard.control) {
          const candidate = skill(guard, id);
          if (!candidate || (candidate.area && range > candidate.area.radius)) continue;
          const control = cast(id);
          if (!control) continue;
          const delay = Math.round(range * candidate.delayMs / Math.max(1, candidate.range.max));
          support.coverAt = view.now + candidate.chargeMs + delay;
          nextControlAt = view.now + CONTROL_INTERVAL_MS;
          return control;
        }
      }

      const canDamage = canAttack && !world.statuses.player.some(({ status }) => status.immuneToDamage);
      if (canDamage && recovery?.healer !== guard.id && retreatingFrom(view, world, previousPosition, elapsed)) {
        const response = retreatControl(view, world, canCover ? guard.control : [], cast, actors.values());
        if (response && (response.lock || !heal)) {
          if (response.lock) nextControlAt = view.now + CONTROL_INTERVAL_MS;
          return response.action;
        }
      }

      const crowd = canAttack && nearbyAlly(view);
      if (crowd) {
        const angle = Math.atan2(view.position.z - crowd.position.z, view.position.x - crowd.position.x);
        const away = { x: view.position.x + Math.cos(angle) * 4, z: view.position.z + Math.sin(angle) * 4 };
        const step = moveFighter(navigation, view, bot, !inGuardChaseArea(away) ? goal : away,
          elapsed, WALK_SPEED * GUARD_POWER);
        if (step?.type === "walk" && inGuardChaseArea(step.destination)) return step;
      }

      if (canDamage) {
        if (view.now >= (bot.attackAt ?? Infinity)) {
          for (const id of guard.attacks) {
            const attack = cast(id);
            if (attack) {
              bot.attackAt = view.now + RETAINER_ATTACK_INTERVAL_MS;
              return attack;
            }
          }
        }
        const basic = guard.basic && cast(guard.basic.id);
        if (basic) {
          bot.attackAt ??= view.now + RETAINER_ATTACK_INTERVAL_MS;
          return basic;
        }
      }
      if (seesPlayer && range > 15 && view.now >= bot.leapAt) {
        const { leap } = guard;
        if (leap && canMobLeap(view, leap)) {
          const landing = navigation.traceLanding(view.position, along(view.position, goal, Math.min(12, leap.range.max) * GUARD_POWER));
          if (landing && inGuardChaseArea(landing) && distance(view.position, landing) >= 8 * GUARD_POWER &&
              hasFighterSpace(view, landing)) {
            bot.leapAt = view.now + LEAP_COOLDOWN_MS;
            bot.route.length = 0;
            bot.blockedMovementMs = undefined;
            return { type: "leap", destination: landing };
          }
        }
      }
    }
    if (!canAttack) {
      const pursuit = seesPlayer ? { target, inArea: inGuardChaseArea } : undefined;
      const step = moveFighter(navigation, view, bot, goal, elapsed, WALK_SPEED * GUARD_POWER, pursuit);
      if (step?.type === "walk" && inGuardChaseArea(step.destination)) return step;
    }
  }

  return {
    checkpoint(): ThienTuGuardCheckpoint {
      return { actors: [...actors], phase, defeated, lastTick, lastSeen, nextHealAt, nextControlAt, controlUntil, support, corpses, unreachableTarget };
    },
    phase: () => phase,
    actions: (id: GuardId) => actors.get(id)?.actions,
    corpses: () => corpses,
    blocksEntry(from: ArenaPoint, to: ArenaPoint) {
      if (phase === "cleared" || from.z < PALACE_GATE.z || to.z >= PALACE_GATE.z) return false;
      const x = from.x + (to.x - from.x) * (from.z - PALACE_GATE.z) / (from.z - to.z);
      return x >= PALACE_GATE.minX && x <= PALACE_GATE.maxX;
    },
    tick(state: CombatState, now: number, bounds: ArenaBounds, challengerLevel: number) {
      if (phase === "fighting") corpses = rememberDeaths(corpses, state, roster);
      if (state.player.hp <= 0) {
        if (defeated) return state;
        defeated = true;
        return phase === "fighting" ? freezeBattle(state, roster) : state;
      }
      if (defeated) {
        defeated = false;
        phase = "posted";
        actors.clear();
        corpses = {};
        unreachableTarget = undefined;
      }
      if (phase === "returning") return returnToPosts(state, now);
      if (phase === "cleared") return state;
      let next = state;
      if (phase === "posted") {
        if (unreachableTarget && distance(state.position, unreachableTarget) < 0.6) return state;
        unreachableTarget = undefined;
        if (state.mobs || state.flight || !inGuardChaseArea(state.position)) return state;
        const closest = distance(state.position, nhat.home) <= distance(state.position, tam.home) ? nhat : tam;
        if (distance(state.position, closest.home) > GUARD_AGGRO_RANGE) return state;
        next = start(state, now, bounds, challengerLevel, closest);
      } else {
        const living = roster.flatMap(({ id }) => {
          const mob = state.mobs?.[id];
          return mob?.hp ? [mob] : [];
        });
        if (living.length && (!inGuardChaseArea(state.position) || living.some(({ position }) => !inGuardChaseArea(position)))) {
          return beginReturn(state, now, bounds);
        }
        if (now - lastTick < 42 && living.length &&
            !roster.some(({ id }) => recoveredBetween(actors.get(id)?.actions, lastTick, now))) return state;
        next = updateCombat(state, { type: "advance" }, baseCatalog, now);
      }
      const elapsed = Math.max(0, Math.min(100, now - lastTick));
      lastTick = now;
      const previousPosition = lastSeen;
      if (!combatIsStealthed(next)) lastSeen = next.position;
      const recovery = recoveryTarget(next);
      if (support?.healer !== recovery?.healer) {
        support = recovery && { healer: recovery.healer, waitUntil: now + GUARD_COVER_WAIT_MS };
      }
      const order = recovery?.healer === THIEN_TAM ? [nhat, tam] : [tam, nhat];
      for (const guard of order) {
        if (!next.player.hp) break;
        const bot = actors.get(guard.id);
        if (!bot) continue;
        const turn = runMobTurn(next, guard.id, bot.actions, catalog, { controlUntil, challengerLevel, tuning: guard.tuning,
          decide: view => decide(guard, view, next, elapsed, previousPosition, recovery), traceLanding: navigation.traceLanding });
        next = turn.state;
        bot.actions = turn.actions;
        controlUntil = turn.controlUntil;
      }
      corpses = rememberDeaths(corpses, next, roster);
      if (next.player.hp <= 0) {
        defeated = true;
        return freezeBattle(next, roster);
      }
      const living = roster.filter(({ id }) => next.mobs?.[id]?.hp);
      if (!living.length) {
        phase = "cleared";
        actors.clear();
        return updateCombat(next, { type: "leaveScene" }, baseCatalog, now);
      }
      if (living.every(({ id }) => (actors.get(id)?.blockedMovementMs ?? 0) >= BLOCKED_MOVEMENT_MS)) {
        unreachableTarget = next.position;
        return beginReturn(next, now, bounds);
      }
      return next;
    },
  };
}
