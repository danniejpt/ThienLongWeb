import { getCombatCatalog, getDefaultAttackSkill } from "./catalog";
import { canMobCast, canMobLeap, cooldownEndsAt, MOB_COMBAT_PLAYER, runMobTurn, type MobCombatActions,
  type MobCombatDecision } from "./engine";
import { limitLightStepDestination } from "./light-step";
import { calculateCombatDamage } from "./math";
import { ARENA_BOUNDS, findCombatSkill, insideArenaBounds, RANK_16_MASTERY, type AppliedStatus,
  type ArenaPoint, type CombatEffect, type CombatEvent, type CombatSkill, type CombatState, type CombatStats, type CombatStatus,
  type MobFighter, type MobRecipient, type Recipient } from "./model";
import type { SongshanMob, SongshanSpawn } from "./songshan";

export const BACH_LAM_HY_ID = "bach-lam-hy";
export const BACH_LAM_HY_MODEL = 900001;
export const BACH_LAM_HY_TITLE = "Đại Sứ Auto Rồng Việt";
export const BACH_LAM_HY_RESPAWN_MS = 300_000;
export const BACH_LAM_HY_SCHOOL = 4;
export const BACH_LAM_HY_ARENA = { x: 193, z: 327 };
export const BACH_LAM_HY_LIBRARY = { x: 200, z: 69 };
export const BACH_LAM_HY_RANGE = 14.5;
export const BACH_LAM_HY_RECOVERY_RANGE = 4.6;
export const BACH_LAM_HY_EFFECT_WINDOW_MS = 3_000;
export type BachLamHyEffectEvent = Pick<CombatEvent, "id" | "at" | "target" | "ground" | "phase" | "hitAt"> & {
  kind: "cast" | "impact";
  skillId: number;
  castKey?: string;
  targetPosition?: ArenaPoint;
};
export type BachLamHyEffects = { sequence: number; activeCast?: string; events: readonly BachLamHyEffectEvent[] };

// NPC template 627 / rank 16 data 12654 / StandardImpact 18644.
export const BACH_LAM_HY_ICE = {
  skillId: 627, name: "Băng Thiên Tuyết Địa", hpThreshold: 0.6, radius: 9,
  chargeMs: 4_000, impactDelayMs: 600, recoveryMs: 1_200 - 600, cooldownMs: 40_000,
  iceAttackBonus: 6_676,
} as const;
export const BACH_LAM_HY_ADS = [
  "Các hạ ra chiêu khá lắm! Muốn rảnh tay luyện công, cứ dùng Auto Rồng Việt. Gia hạn gọi 0778553705.",
  "Kiếm pháp còn phải tự luyện, còn việc cày cuốc cứ giao cho Auto Rồng Việt. Gia hạn qua 0778553705.",
  "Qua được chiêu này rồi hẵng tính chuyện luyện công! Auto Rồng Việt nhận gia hạn qua 0778553705.",
];

// Thư viện Tùng Dương, from the rear terrace to the south entrance.
const LIBRARY_AREA = { minX: 165, maxX: 245, minZ: 38, maxZ: 111 };
const RECOVERY_HP_RATIO = 0.3;
const HEAL_ID = 424;
const HEAL_COOLDOWN_MS = 4_000;
const IMMUNITY_ID = 420;
const BLIND_ID = 405;
const LOCK_ID = 428;
const RANGED_BLIND_ID = 415;
const BASIC_ATTACK_ID = 401;
const CHARGED_ATTACK_ID = 403;
const BURST_ATTACK_ID = 426;
const MAX_MP = 90_000;
const MAX_RAGE = 1_000;
const MIN_CHASE_LEAP_DISTANCE = 5;
const MIN_PROJECTILE_TRAVEL_MS = 280;
const REACTION_DELAY_MS = 250;
const MELEE_PRESSURE_RANGE = 4.2;
const SAFE_CHARGE_RANGE = 8.5;
const ESCAPE_ANGLES = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];
const TUNING = {
  controlRecoveryMs: 4_000, damageScale: 0.75, healScale: 1,
  damageScaleBySkill: { [BASIC_ATTACK_ID]: 1.35 },
  minimumProjectileTravelMs: MIN_PROJECTILE_TRAVEL_MS,
};
const baseCatalog = getCombatCatalog();
const catalog = { ...baseCatalog, schools: baseCatalog.schools.map(school => school.id === BACH_LAM_HY_SCHOOL
  ? { ...school, skills: school.skills.map(skill => {
    if (skill.id === HEAL_ID) return { ...skill, cooldownMs: HEAL_COOLDOWN_MS,
      // This boss can sustain Thanh Tâm during its own Ngai Nhược.
      actionRestrictions: [true, false] as [boolean, boolean] };
    if (skill.id === BASIC_ATTACK_ID) return { ...skill, cooldownMs: 1_050 };
    return skill;
  }) } : school) };
const bossSchool = catalog.schools.find(school => school.id === BACH_LAM_HY_SCHOOL);
const lightStep = bossSchool?.skills.find(skill => skill.mobility === "lightStep");
const healSkill = bossSchool?.skills.find(skill => skill.id === HEAL_ID);

export function bachLamHyIceDamage(attacker: CombatStats, defender: CombatStats) {
  if (!bossSchool) return 0;
  return calculateCombatDamage(attacker, defender, bossSchool.traits,
    { kind: "damage", recipient: "dummy", attackAdd: { ice: BACH_LAM_HY_ICE.iceAttackBonus } }, false).total;
}

export function bachLamHySpawn(map: "luoyang" | "songshan"): SongshanSpawn {
  return {
    ...(map === "luoyang" ? BACH_LAM_HY_ARENA : BACH_LAM_HY_LIBRARY),
    activity: map === "luoyang" ? ARENA_BOUNDS : LIBRARY_AREA,
    id: BACH_LAM_HY_ID, typeId: BACH_LAM_HY_MODEL, modelId: BACH_LAM_HY_MODEL,
    name: "Bạch Lâm Hy", title: BACH_LAM_HY_TITLE, schoolId: BACH_LAM_HY_SCHOOL,
    heading: map === "songshan" ? 0 : Math.PI, level: 89, maxHp: 200_000, experience: 0, elite: true,
    baseAi: 0, speed: 4_000, chaseSpeed: 6_000, attackMs: 950, attackCooldownMs: 1_600,
    attack: { external: 0, internal: 50_000 }, defense: { external: 50_000, internal: 50_000 },
    elementalAttack: { ice: 2_000, mystic: 1_000 }, penetration: { ice: 250, mystic: 100 },
    accuracy: 50_000, evasion: 10_000, criticalRate: 60, criticalDefense: 100,
    resistances: { ice: 100, fire: 100, lightning: 100, poison: 100 },
    portraitUrl: "/assets/lac-duong-local/bach-lam-hy-portrait.png",
  };
}

export type BachLamHyTurn = {
  actions?: MobCombatActions;
  controlUntil?: number;
  mp?: number;
  rage?: number;
  range?: number;
  reactedCastId?: number;
  strike?: { startedAt: number; endsAt: number };
};

export function bachLamHyPrioritizesHeal(hp: number, maxHp: number, turn: BachLamHyTurn | undefined, now: number) {
  return !!healSkill && hp <= maxHp * RECOVERY_HP_RATIO && (turn?.mp ?? MAX_MP) >= (healSkill.cost.mp ?? 0) &&
    cooldownEndsAt({ schoolId: BACH_LAM_HY_SCHOOL, cooldowns: turn?.actions?.cooldowns ?? {} }, healSkill) <= now;
}

export function bachLamHyFighter(maxHp: number, turn?: BachLamHyTurn): MobFighter {
  return {
    schoolId: BACH_LAM_HY_SCHOOL,
    mp: turn?.mp ?? MAX_MP, maxMp: MAX_MP, rage: turn?.rage ?? MAX_RAGE, maxRage: MAX_RAGE,
    evadingUntil: turn?.actions?.flight ? turn.actions.evadingUntil : undefined,
    proficiency: { masteryLevel: RANK_16_MASTERY, trainingScore: 0 },
    baseLimits: { hp: maxHp, mp: MAX_MP, rage: MAX_RAGE },
  };
}

type Terrain = {
  direct(from: ArenaPoint, to: ArenaPoint): boolean;
  traceLanding(from: ArenaPoint, to: ArenaPoint): ArenaPoint | undefined;
};

type CastChoice = Extract<MobCombatDecision, { type: "cast" }>;

const distance = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(to.x - from.x, to.z - from.z);

function statusUntil(statuses: readonly AppliedStatus[], matches: (status: CombatStatus) => boolean) {
  return statuses.reduce((until, { status, expiresAt }) => matches(status) ? Math.max(until, expiresAt ?? Infinity) : until, 0);
}

function preventsCasting(status: CombatStatus) {
  return status.blocksSkillUse || status.disoriented || (status.actionLocks?.length ?? 0) >= 2;
}

function offensiveEffect(effect: CombatEffect): boolean {
  return effect.recipient === "dummy" && (effect.kind === "damage" || effect.kind === "drain" || effect.kind === "hiddenWeapon" || effect.kind === "martialSoul" ||
    effect.kind === "randomStatus" || (effect.kind === "status" && effect.status.kind === "debuff") ||
    (effect.kind === "sequence" && effect.effects.some(offensiveEffect)));
}

function readThreat(state: CombatState, boss: MobRecipient, position: ArenaPoint, now: number, reactedCastId?: number) {
  const cast = state.cast;
  if (!cast || cast.id === reactedCastId || now - cast.startedAt < REACTION_DELAY_MS || cast.endsAt <= now) return;
  const skill = findCombatSkill(baseCatalog, state.schoolId, cast.skillId);
  if (!skill || ![...skill.effects, ...skill.tickEffects].some(offensiveEffect)) return;
  if (skill.area) {
    const center = skill.area.center === "caster" ? state.position : cast.ground;
    if (center && distance(position, center) <= skill.area.radius + 0.35) {
      return { cast, skill, danger: center, radius: skill.area.radius };
    }
  } else if (cast.target === boss) return { cast, skill, danger: state.position, radius: undefined };
}

function impactTravelMs(skill: CombatSkill, gap: number, minimum = 0) {
  if (skill.delayMs <= 0) return 0;
  return Math.max(minimum, skill.range.max > 0 ? Math.round(gap * skill.delayMs / skill.range.max) : skill.delayMs);
}

export function runBachLamHyTurn(state: CombatState, mob: SongshanMob, saved: BachLamHyTurn | undefined,
  terrain: Terrain, challengerLevel: number, blocked: boolean) {
  const id: MobRecipient = `mob:${mob.id}`;
  const target = state.mobs?.[id];
  if (!target) return { state, turn: saved };
  const controlUntil = saved?.controlUntil ?? 0;
  let reactedCastId = saved?.reactedCastId;
  let range = saved?.range ?? BACH_LAM_HY_RANGE;
  const savedActions = saved?.actions;
  const lostSight = savedActions?.cast?.phase === "charge" && savedActions.cast.target === MOB_COMBAT_PLAYER &&
    !terrain.direct(mob.position, state.position);
  const previousActions = savedActions && lostSight ? { ...savedActions, cast: null } : savedActions;
  const result = runMobTurn(state, id, previousActions, catalog, {
    tuning: TUNING, controlUntil, challengerLevel, traceLanding: terrain.traceLanding,
    decide(view): MobCombatDecision | undefined {
      if (blocked || view.flight || view.cast || view.now < view.recoveryUntil) return;
      const enemy = view.mobs?.[MOB_COMBAT_PLAYER];
      if (!enemy?.hp) return;
      const gap = distance(enemy.position, view.position);
      const clear = terrain.direct(view.position, enemy.position);
      const landingAt = (intended: ArenaPoint, minimum: number) => {
        const landing = terrain.traceLanding(view.position, intended);
        if (landing && distance(view.position, landing) >= minimum && insideArenaBounds(landing, mob.spawn.activity)) return landing;
      };
      const chaseWithLightStep = (standoff: number): MobCombatDecision | undefined => {
        if (gap < standoff + MIN_CHASE_LEAP_DISTANCE || !lightStep || !canMobLeap(view, lightStep)) return;
        const progress = (gap - standoff) / gap;
        const intended = limitLightStepDestination(view.position, {
          x: view.position.x + (enemy.position.x - view.position.x) * progress,
          z: view.position.z + (enemy.position.z - view.position.z) * progress,
        }, lightStep.range.max);
        const landing = landingAt(intended, MIN_CHASE_LEAP_DISTANCE);
        if (landing) return { type: "leap", destination: landing };
      };
      const leapAway = (danger: ArenaPoint, radius?: number, remainingMs?: number): MobCombatDecision | undefined => {
        if (!lightStep || !canMobLeap(view, lightStep)) return;
        const direction = Math.atan2(view.position.z - danger.z, view.position.x - danger.x);
        const stride = Math.min(8, lightStep.range.max * 0.9);
        const progress = Math.min(1, (remainingMs ?? lightStep.actionMs) / lightStep.actionMs);
        for (const offset of ESCAPE_ANGLES) {
          const landing = landingAt({ x: view.position.x + Math.cos(direction + offset) * stride,
            z: view.position.z + Math.sin(direction + offset) * stride }, 2.5);
          if (!landing || distance(landing, danger) < distance(view.position, danger) + 1.5) continue;
          if (radius !== undefined) {
            const onImpact = { x: view.position.x + (landing.x - view.position.x) * progress,
              z: view.position.z + (landing.z - view.position.z) * progress };
            if (distance(onImpact, danger) < radius + 0.35) continue;
          }
          return { type: "leap", destination: landing, evade: radius === undefined && remainingMs !== undefined };
        }
      };
      const cast = (skillId: number, recipient: Recipient): CastChoice | undefined => {
        const skill = findCombatSkill(catalog, BACH_LAM_HY_SCHOOL, skillId);
        if (skill && canMobCast(view, skill, recipient)) return { type: "cast", skill, target: recipient };
      };
      range = BACH_LAM_HY_RANGE;
      const hpRatio = view.player.hp / view.player.maxHp;
      const enemyStatuses = view.statuses[MOB_COMBAT_PLAYER] ?? [];
      const controlledUntil = statusUntil(enemyStatuses, status => !!preventsCasting(status));
      const invulnerableUntil = statusUntil(enemyStatuses, status => !!status.immuneToDamage);
      const canControl = controlledUntil <= view.now && (view.mobTurn?.controlUntil ?? controlUntil) <= view.now &&
        statusUntil(enemyStatuses, status => !!status.immuneToControl) <= view.now;
      const closeBlind = canControl ? cast(BLIND_ID, "player") : undefined;
      const inBlindRange = closeBlind && gap <= (closeBlind.skill.area?.radius ?? BACH_LAM_HY_RECOVERY_RANGE);
      const heal = !mob.spawn.noHealing && hpRatio <= RECOVERY_HP_RATIO && cast(HEAL_ID, "player");
      const shieldedUntil = statusUntil(view.statuses.player, status => !!status.immuneToDamage);
      if (heal && Math.max(shieldedUntil, controlledUntil) > view.now + heal.skill.chargeMs) return heal;

      const threat = readThreat(state, id, view.position, view.now, reactedCastId);
      if (threat) {
        const remaining = threat.cast.endsAt - view.now;
        if (canControl && clear) {
          const interrupt = inBlindRange ? closeBlind : [cast(LOCK_ID, MOB_COMBAT_PLAYER), cast(RANGED_BLIND_ID, MOB_COMBAT_PLAYER)]
            .find(choice => choice && remaining > impactTravelMs(choice.skill, gap,
              (choice.skill.presentation?.projectileId ?? -1) > 0 ? MIN_PROJECTILE_TRAVEL_MS : 0) + 75);
          if (interrupt) { reactedCastId = threat.cast.id; return interrupt; }
        }
        const timeToHit = remaining + (threat.radius === undefined ? impactTravelMs(threat.skill, gap) : 0);
        const dodgeWindow = (lightStep?.actionMs ?? 1_200) + (threat.radius === undefined ? -75 : 250);
        if (timeToHit <= dodgeWindow) {
          const dodge = leapAway(threat.danger, threat.radius, timeToHit);
          if (dodge) { reactedCastId = threat.cast.id; return dodge; }
        }
      }

      if (heal) {
        // Let a released control projectile land before committing to the heal.
        if (view.pendingHits.some(hit => hit.skillId === LOCK_ID || hit.skillId === RANGED_BLIND_ID)) return;
        if (inBlindRange && clear) return closeBlind;
        if (closeBlind && gap <= SAFE_CHARGE_RANGE && clear) {
          range = BACH_LAM_HY_RECOVERY_RANGE;
          return chaseWithLightStep(3.5);
        }
        if (canControl && clear) {
          const cover = cast(LOCK_ID, MOB_COMBAT_PLAYER) ?? cast(RANGED_BLIND_ID, MOB_COMBAT_PLAYER);
          if (cover) return cover;
        }
        return cast(IMMUNITY_ID, "player") ?? heal;
      }

      if (gap > BACH_LAM_HY_RANGE || !clear) {
        const leap = chaseWithLightStep(6);
        if (leap) return leap;
      }
      if (!clear || invulnerableUntil > view.now) return;
      const enemySchool = baseCatalog.schools.find(school => school.id === state.schoolId);
      const melee = (getDefaultAttackSkill(enemySchool)?.range.max ?? Infinity) <= 5;
      if (melee && gap < MELEE_PRESSURE_RANGE && controlledUntil <= view.now) {
        const retreat = leapAway(enemy.position);
        if (retreat) return retreat;
      }
      const burst = cast(BURST_ATTACK_ID, MOB_COMBAT_PLAYER);
      if (burst) return burst;
      const charged = cast(CHARGED_ATTACK_ID, MOB_COMBAT_PLAYER);
      if (charged && (controlledUntil > view.now + charged.skill.chargeMs || (!threat && gap >= SAFE_CHARGE_RANGE))) return charged;
      return cast(BASIC_ATTACK_ID, MOB_COMBAT_PLAYER);
    },
  });
  const fighter = result.state.mobs?.[id]?.fighter;
  const release = result.state.events.findLast(event => event.id >= state.nextId && event.source === id &&
    event.kind === "cast" && event.phase === "release");
  const strike = release ? { startedAt: release.at, endsAt: Math.max(release.at + 300, result.actions?.recoveryUntil ?? 0) }
    : saved?.strike && saved.strike.endsAt > state.now ? saved.strike : undefined;
  return { state: result.state, turn: { actions: result.actions, controlUntil: result.controlUntil,
    mp: fighter?.mp, rage: fighter?.rage, range, reactedCastId, strike } };
}
