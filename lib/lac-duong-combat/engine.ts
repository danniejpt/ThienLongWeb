import { TOKEN_COOLDOWN_KEY, TOKEN_SKILL_CHANCE, tokenSkillEffect } from "./command-token";
import { HIDDEN_WEAPON_COMBO_ID, hiddenWeaponSkillEffect, isHiddenWeaponSkill, knowsHiddenWeaponSkill } from "./hidden-weapon";
import { engravedSkillId } from "./engraving";
import { isSoulSkill, soulSkillEffect, soulSkillLevel } from "./martial-soul";
import { EQUIPMENT_EFFECTS } from "./equipment-effects";
import { blindWalkDestination, BLIND_TURN_MS, calculateCombatDamage, DAMAGE_CHANNELS, pierceDamage, snapshotCriticalChance,
  snapshotHitChance, snapshotRound } from "./math";
import { BASIC_STEALTH_ID, MOUNT_SKILL, PET_SUMMON_SKILL } from "./basic-skills";
import { getDefaultAttackSkill } from "./catalog";
import { lightStepTravelMs } from "./light-step";
import { canCancelPlayerStatus } from "./manual-status-cancel";
import { ELEMENTAL_MEDICINE_GROUP, medicineBlocker, medicineCooldownKey, NPC_PHARMACY_ASSETS, npcMedicine, type NpcMedicine } from "../npc-pharmacy";
import { ARENA_BOUNDS, DUMMY_POSITION, DUMMY_STATS, findCombatSkill, insideArenaBounds, isDuelRecipient, isMobRecipient, isPeerRecipient, RANK_16_MASTERY,
  skillTargetsGround } from "./model";
import { provisionStatus } from "../secret-provisions";
import { RECOVERY_ITEMS, RECOVERY_ITEM_COOLDOWN_MS, recoveryCooldownKey, recoveryItemBlocker } from "./recovery-items";
import { canDetonateTrap, placeTrap, stepTrap, type ActiveTrap, type TrapPlacement } from "./traps";
import type {
  AppliedStatus, ArenaPoint, CombatCatalog, CombatCommand, CombatEffect, CombatEvent,
  CombatMobTarget, CombatProficiency, CombatResource, CombatSkill, CombatState, CombatStats, CombatStatus, DuelRecipient, GroundTarget,
  MobCombatTuning, MobRecipient, PeerSupport, PetRecipient, Recipient, Revival,
  SkillEffectModifiers,
} from "./model";

const ACTION_GATES = ["action1", "action2"] as const;
const EQUIPMENT_AURA_IDS: ReadonlySet<number> = new Set(Object.values(EQUIPMENT_EFFECTS).flatMap(({ aura }) => aura ? [aura.id] : []));
const MAX_EVENTS = 80;
const DEFAULT_SEED = 0x32f62ab;
const DEFAULT_HP = 40_000;
const DEFAULT_MP = 12_000;
const DEFAULT_RAGE = 100;
const PRACTICE_LIMITS = { hp: DEFAULT_HP, mp: DEFAULT_MP, rage: 1_000 };
const DEFAULT_PROFICIENCY: CombatProficiency = { masteryLevel: RANK_16_MASTERY, trainingScore: 0 };

const RAGE_PER_DAMAGE = [[8, 4], [5, 7], [6, 6], [6, 6], [7, 5], [6, 6], [7, 5], [6, 6], [5, 7]] as const;
const POINTS_PER_COMBO_SEGMENT = 3;
const BASE_COMBO_POINTS = 6;
const APPROACH_STOP_DISTANCE = 1.5;
export const COMBAT_IDLE_HOLD_MS = 8_000;
const PEER_CHALLENGING = "Không thể hỗ trợ người đang khiêu chiến Thiên Tử.";
export const MOB_COMBAT_PLAYER = "mob:challenger" as const;
const ELEMENTS = ["ice", "fire", "mystic", "poison"] as const;
const RESOURCE_FIELDS = [
  ["hp", "maxHp", 1], ["mp", "maxMp", 0], ["rage", "maxRage", 0],
] as const;

const DEFAULT_STATS: CombatStats = {
  attack: { external: 12_000, internal: 12_000, ice: 1_200, fire: 1_200, mystic: 1_200, poison: 1_200 },
  defense: { external: 12_000, internal: 12_000, ice: 0, fire: 0, mystic: 0, poison: 0 },
  penetration: { ice: 0, fire: 0, mystic: 0, poison: 0 },
  accuracy: 9_000,
  evasion: 3_000,
  critical: 0,
  criticalDefense: 0,
};

export function createCombatState(now = 0): CombatState {
  return {
    now: Number.isFinite(now) ? Math.max(0, now) : 0,
    schoolId: null,
    selected: false,
    selectedTarget: null,
    mounted: false,
    distance: 2,
    position: { x: DUMMY_POSITION.x - 2, z: DUMMY_POSITION.z },
    comboPoints: 0,
    flight: null,
    player: {
      hp: DEFAULT_HP, maxHp: DEFAULT_HP, mp: DEFAULT_MP, maxMp: DEFAULT_MP,
      rage: DEFAULT_RAGE, maxRage: DEFAULT_RAGE, armed: true,
      stats: copyStats(DEFAULT_STATS),
      proficiency: DEFAULT_PROFICIENCY,
    },
    baseResourceLimits: { hp: DEFAULT_HP, mp: DEFAULT_MP, rage: DEFAULT_RAGE },
    statuses: { player: [], dummy: [] },
    cooldowns: {},
    recoveryUntil: 0,
    cast: null,
    pendingHits: [],
    traps: [],
    events: [],
    nextId: 1,
    randomSeed: DEFAULT_SEED,
  };
}

function distanceBetween(a: ArenaPoint, b: ArenaPoint) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function recipientPosition(state: CombatState, recipient: Recipient | null) {
  if (isPeerRecipient(recipient)) return state.peers?.[recipient]?.position;
  if (isMobRecipient(recipient)) {
    const mob = state.mobs?.[recipient];
    return mob && mob.hp > 0 && !mob.returning ? mob.position : undefined;
  }
  return recipient === "dummy" && !state.mobs ? state.practice?.position ?? DUMMY_POSITION : undefined;
}

export function isHostileTarget(state: CombatState, recipient: Recipient | null) {
  if (isPeerRecipient(recipient)) return false;
  if (isMobRecipient(recipient)) {
    return !!recipientPosition(state, recipient) && !state.mobs?.[recipient]?.fighter?.allied &&
      !statusList(state, recipient).some(({ status }) => status.stealthLevel);
  }
  return !!recipientPosition(state, recipient) &&
    (recipient !== "dummy" || !state.practice || (state.practice.role === "opponent" && state.practice.hp > 0));
}

// Another player, either as the challenger seen by an NPC or as an arena opponent.
function isRivalPlayer(recipient: Recipient | null) {
  return recipient === MOB_COMBAT_PLAYER || isDuelRecipient(recipient);
}

function practiceAlly(state: CombatState, target: Recipient | null) {
  return target === "dummy" && state.practice?.role === "ally";
}

function isAlly(state: CombatState, target: Recipient | null) {
  if (isPeerRecipient(target)) return !!state.peers?.[target];
  return isMobRecipient(target) ? state.mobs?.[target]?.fighter?.allied === true : practiceAlly(state, target);
}

function refreshDistance(state: CombatState) {
  const target = recipientPosition(state, state.mobs || isPeerRecipient(state.selectedTarget) ? state.selectedTarget : "dummy");
  state.distance = target ? distanceBetween(state.position, target) : Infinity;
}

function setPosition(state: CombatState, position: ArenaPoint) {
  state.position = position;
  refreshDistance(state);
}

function selectTarget(state: CombatState, recipient: Recipient | null) {
  state.selectedTarget = recipient === "player" || isAlly(state, recipient) ||
    (recipient === "dummy" && recipientPosition(state, recipient)) || isHostileTarget(state, recipient) ? recipient : null;
  state.selected = state.selectedTarget !== null;
  refreshDistance(state);
}

function statusRecipients(state: CombatState): Recipient[] {
  return Object.keys(state.statuses) as Recipient[];
}

function statusList(state: CombatState, recipient: Recipient): AppliedStatus[] {
  return state.statuses[recipient] ?? [];
}

function isArenaPoint(position: ArenaPoint) {
  return Number.isFinite(position.x) && Number.isFinite(position.z);
}

function positionAtDistance(position: ArenaPoint, distance: number, origin: ArenaPoint): ArenaPoint {
  const currentDistance = distanceBetween(position, origin);
  const dx = currentDistance ? (position.x - origin.x) / currentDistance : -1;
  const dz = currentDistance ? (position.z - origin.z) / currentDistance : 0;
  return {
    x: Math.max(ARENA_BOUNDS.minX, Math.min(ARENA_BOUNDS.maxX, origin.x + dx * distance)),
    z: Math.max(ARENA_BOUNDS.minZ, Math.min(ARENA_BOUNDS.maxZ, origin.z + dz * distance)),
  };
}

function copyStats(stats: CombatStats): CombatStats {
  return { ...stats, attack: { ...stats.attack }, defense: { ...stats.defense }, penetration: { ...stats.penetration } };
}

function cooldownKey(state: Pick<CombatState, "schoolId">, skill: CombatSkill) {
  const scope = skill.id === BASIC_STEALTH_ID || isHiddenWeaponSkill(skill.id) || isSoulSkill(skill.id) || skill.id === MOUNT_SKILL.id || skill.id === PET_SUMMON_SKILL.id
    ? "basic" : state.schoolId ?? "none";
  return skill.cooldownGroup === null
    ? scope + "/skill/" + skill.id
    : scope + "/group/" + skill.cooldownGroup;
}

export function cooldownEndsAt(state: Pick<CombatState, "schoolId" | "cooldowns">, skill: CombatSkill) {
  return state.cooldowns[cooldownKey(state, skill)] ?? 0;
}

export function activeCastSkill(state: CombatState, catalog: CombatCatalog) {
  const id = state.cast?.skillId;
  if (id === MOUNT_SKILL.id) return MOUNT_SKILL;
  if (id === PET_SUMMON_SKILL.id) return PET_SUMMON_SKILL;
  return findCombatSkill(catalog, state.schoolId, id);
}

function appendEvent(state: CombatState, event: Omit<CombatEvent, "id" | "at">) {
  const recorded = { ...event, id: state.nextId++, at: state.now };
  state.events.push(recorded);
  state.unreadEvents?.push(recorded);
  if (state.events.length > MAX_EVENTS) state.events.shift();
}

function addNumbers(first: Readonly<Record<string, number>> | undefined, second: Readonly<Record<string, number>>) {
  const sum: Record<string, number> = { ...first };
  for (const [key, value] of Object.entries(second)) sum[key] = (sum[key] ?? 0) + value;
  return sum;
}

export function combatStatsFor(state: CombatState, recipient: Recipient) {
  const base = isMobRecipient(recipient) ? state.mobs?.[recipient]?.stats : recipient === "player" ? state.player.stats : DUMMY_STATS;
  const result = copyStats(base ?? DUMMY_STATS);
  const statuses = statusList(state, recipient);
  for (const { status } of statuses) {
    const changes = status.statChanges;
    if (!changes) continue;
    for (const channel of DAMAGE_CHANNELS) {
      result.attack[channel] += changes.attack?.[channel] ?? 0;
      result.defense[channel] += changes.defense?.[channel] ?? 0;
    }
    for (const stat of ["accuracy", "evasion", "critical", "criticalDefense"] as const) {
      result[stat] += changes[stat] ?? 0;
    }
    for (const element of ELEMENTS) result.penetration[element] += changes.penetration?.[element] ?? 0;
    if (changes.resistanceFloor) {
      const floor = result.resistanceFloor ?? { ice: 0, fire: 0, mystic: 0, poison: 0 };
      result.resistanceFloor = { ice: floor.ice + (changes.resistanceFloor.ice ?? 0), fire: floor.fire + (changes.resistanceFloor.fire ?? 0),
        mystic: floor.mystic + (changes.resistanceFloor.mystic ?? 0), poison: floor.poison + (changes.resistanceFloor.poison ?? 0) };
    }
    if (changes.features) result.features = addNumbers(result.features, changes.features);
    if (changes.taken) result.channelRates = { ...result.channelRates, taken: addNumbers(result.channelRates?.taken, changes.taken) };
  }
  for (const stat of ["attack", "defense"] as const) {
    for (const channel of DAMAGE_CHANNELS) {
      const percent = statuses.reduce((sum, { status }) => sum + (status.statPercentChanges?.[stat][channel] ?? 0), 0);
      result[stat][channel] += snapshotRound(result[stat][channel] * percent / 100);
    }
  }
  for (const channel of ELEMENTS) {
    if (result.defense[channel] <= 0) continue;
    const reduction = statuses.reduce((sum, { status }) => sum + (status.resistanceReduction?.[channel] ?? 0), 0);
    result.defense[channel] = Math.max(0, result.defense[channel] - reduction);
  }
  for (const { status } of statuses) {
    result.accuracy += snapshotRound(result.accuracy * (status.accuracyPercent ?? 0) / 100);
    result.evasion += snapshotRound(result.evasion * (status.evasionPercent ?? 0) / 100);
  }
  const converted = statuses.findLast(({ status }) => status.convertElements)?.status.convertElements;
  if (converted) {
    const sum = ELEMENTS.reduce((total, channel) => total + result.attack[channel], 0);
    for (const channel of ELEMENTS) result.attack[channel] = channel === converted ? sum : 0;
  }
  const immune = statuses.flatMap(({ status }) => status.immuneChannels ?? []);
  if (immune.length) result.immune = immune;
  return result;
}

function resourceOwner(state: CombatState, recipient: Recipient) {
  if (recipient === "player") return state.player;
  if (recipient === "dummy") return state.practice;
  if (!isMobRecipient(recipient)) return;
  const mob = state.mobs?.[recipient];
  if (mob?.fighter) return { ...mob.fighter, hp: mob.hp, maxHp: combatMobMaxHp(state, recipient) };
}

function setResource(state: CombatState, recipient: Recipient, resource: CombatResource, value: number) {
  if (recipient === "player") state.player[resource] = value;
  else if (recipient === "dummy" && state.practice) state.practice[resource] = value;
  else if (isMobRecipient(recipient)) {
    const mob = state.mobs?.[recipient];
    if (!mob?.fighter) return;
    if (resource === "hp") mob.hp = value;
    else mob.fighter[resource] = value;
  }
}

function effectiveLimit(state: CombatState, recipient: Recipient, resource: CombatResource, base: number, minimum: number) {
  const statuses = statusList(state, recipient);
  const adjusted = base + statuses.reduce((sum, { status }) => sum + (status.resourceLimitChanges?.[resource] ?? 0), 0);
  const percent = statuses.reduce((sum, { status }) => sum + (status.resourceLimitPercentChanges?.[resource] ?? 0), 0);
  return Math.max(minimum, adjusted + snapshotRound(adjusted * percent / 100));
}

export function combatMobMaxHp(state: CombatState, id: MobRecipient) {
  const mob = state.mobs?.[id];
  return mob ? effectiveLimit(state, id, "hp", mob.maxHp, 1) : 0;
}

function updateResourceLimits(state: CombatState, recipient: Recipient = "player") {
  if (isMobRecipient(recipient) && state.mobs) {
    const mob = state.mobs[recipient];
    if (mob?.fighter) {
      const { baseLimits } = mob.fighter;
      mob.fighter.maxMp = effectiveLimit(state, recipient, "mp", baseLimits.mp, 0);
      mob.fighter.maxRage = effectiveLimit(state, recipient, "rage", baseLimits.rage, 0);
      mob.fighter.mp = Math.min(mob.fighter.mp, mob.fighter.maxMp);
      mob.fighter.rage = Math.min(mob.fighter.rage, mob.fighter.maxRage);
    }
    const maximum = combatMobMaxHp(state, recipient);
    if (mob && mob.hp > maximum) {
      state.mobs[recipient] = { ...mob, hp: maximum };
      appendEvent(state, { kind: "healthClamp", target: recipient, label: "Giảm Huyết tối đa", amount: maximum });
    }
    return;
  }
  const owner = resourceOwner(state, recipient);
  if (!owner) return;
  const base = recipient === "player" ? state.baseResourceLimits : PRACTICE_LIMITS;
  for (const [resource, maximum, minimum] of RESOURCE_FIELDS) {
    owner[maximum] = effectiveLimit(state, recipient, resource, base[resource], minimum);
    owner[resource] = Math.min(owner[resource], owner[maximum]);
  }
}

function changesResourceLimits(status: CombatStatus) {
  return status.resourceLimitChanges !== undefined || status.resourceLimitPercentChanges !== undefined;
}

function skillModifiers(state: CombatState, skillId: number | undefined, recipient: Recipient = "player") {
  return statusList(state, recipient).flatMap(({ status }) => {
    const modifier = status.skillModifier;
    return skillId !== undefined && modifier?.skillIds.includes(skillId) ? [modifier] : [];
  });
}

function cultivationMultiplier(state: CombatState, recipient: Recipient) {
  const attacker = state.player.proficiency;
  const target = resourceOwner(state, recipient)?.proficiency ?? (isMobRecipient(recipient)
    ? { masteryLevel: state.mobs?.[recipient]?.level ?? RANK_16_MASTERY, trainingScore: 0 }
    : DEFAULT_PROFICIENCY);
  // Offline interpolation anchored to the server's rank-16 result at equal proficiency.
  return Math.max(0.5, Math.min(1.5, 1 + (attacker.masteryLevel - target.masteryLevel) / RANK_16_MASTERY
    + (attacker.trainingScore - target.trainingScore) / 1_000));
}

function damageWithProficiency(state: CombatState, target: Recipient, effect: Extract<CombatEffect, { kind: "damage" }>) {
  if (!effect.cultivation && !effect.masteryBonus) return effect;
  const multiplier = effect.cultivation ? cultivationMultiplier(state, target) : 1;
  const mastery = effect.masteryBonus;
  const bonus = mastery ? mastery.perLevel * (state.player.proficiency.masteryLevel - RANK_16_MASTERY) : 0;
  const attackAdd = { ...effect.attackAdd };
  for (const channel of DAMAGE_CHANNELS) {
    const value = attackAdd[channel];
    if (value !== undefined) attackAdd[channel] = snapshotRound(value * multiplier + (mastery?.channel === channel ? bonus : 0));
  }
  return { ...effect, attackAdd, flat: snapshotRound((effect.flat ?? 0) * multiplier + (mastery?.channel === "flat" ? bonus : 0)) };
}

function captureSkillEffectModifiers(state: CombatState, skill: CombatSkill): SkillEffectModifiers | undefined {
  const modifiers = skillModifiers(state, skill.id);
  const powerPercents = modifiers.flatMap(modifier => modifier.powerPercent ? [modifier.powerPercent] : []);
  const hitChancePercent = modifiers.findLast(modifier => modifier.hitChancePercent !== 0)?.hitChancePercent ?? skill.hitChancePercent;
  const criticalChancePercent = modifiers.findLast(modifier => modifier.criticalChancePercent !== 0)?.criticalChancePercent ?? skill.criticalChancePercent;
  const comboSegments = skill.combo ? Math.floor(state.comboPoints / POINTS_PER_COMBO_SEGMENT) : undefined;
  if (powerPercents.length || hitChancePercent !== undefined || criticalChancePercent !== undefined || comboSegments !== undefined) {
    return { powerPercents, hitChancePercent, criticalChancePercent, ...(comboSegments !== undefined && { comboSegments }) };
  }
}

function containsGroup(status: CombatStatus, group: string) {
  return status.group === group || status.collections?.includes(group) === true;
}

function activeStatus(instance: AppliedStatus, now: number) {
  return instance.expiresAt === null || instance.expiresAt > now;
}

function recordCombatActivity(state: CombatState, at = state.now) {
  state.combatUntil = Math.max(state.combatUntil ?? 0, at + COMBAT_IDLE_HOLD_MS);
}

function preventsActionPose({ status }: AppliedStatus) {
  return status.kind === "debuff" && (status.disoriented || status.blocksSkillUse ||
    (status.actionLocks?.length ?? 0) >= ACTION_GATES.length);
}

export function combatPreventsActionPose(state: CombatState, now = state.now) {
  return state.statuses.player.some(instance => preventsActionPose(instance) && activeStatus(instance, now));
}

export function combatStanceActive(state: CombatState, now = state.now) {
  return state.player.hp > 0 && (state.combatUntil ?? 0) > now;
}

function skillLocked(state: CombatState, skill: CombatSkill, now = state.now) {
  return state.statuses.player.some(instance => {
    const { status } = instance;
    return activeStatus(instance, now) && (status.blocksSkillUse || status.disoriented ||
      ACTION_GATES.some((gate, index) => skill.actionRestrictions[index] && status.actionLocks?.includes(gate)));
  });
}

export function combatDisorientation(state: CombatState, now = state.now) {
  if (state.player.hp <= 0) return;
  return state.statuses.player.find(instance => instance.status.disoriented && activeStatus(instance, now));
}

export function combatAllowsBlindWalk(state: CombatState, now = state.now) {
  return !!combatDisorientation(state, now) && !state.flight && !state.statuses.player.some(instance =>
    instance.status.moveLocked && !instance.status.disoriented && activeStatus(instance, now));
}

export function combatMovementLocked(state: CombatState, now = state.now) {
  return state.statuses.player.some(instance =>
    (instance.status.moveLocked || instance.status.disoriented) && activeStatus(instance, now));
}

export function combatAllowsMovement(state: CombatState, now = state.now) {
  return state.player.hp > 0 && !state.flight && !combatMovementLocked(state, now);
}

export function combatMovementMultiplier(state: CombatState, now = state.now) {
  const speedPercent = state.statuses.player.reduce((total, instance) =>
    total + (activeStatus(instance, now) ? instance.status.movementSpeedPercent ?? 0 : 0), 100);
  return Math.max(0, (speedPercent + (state.mounted ? 0 : state.player.stats.features?.[11] ?? 0)) / 100);
}

export function combatIsStealthed(state: CombatState) {
  return statusList(state, "player").some(({ status }) => (status.stealthLevel ?? 0) > 0);
}

export function combatComboCapacity(state: CombatState) {
  return BASE_COMBO_POINTS + state.statuses.player.reduce((total, { status }) => total + (status.comboBonus?.capacity ?? 0), 0);
}

function removeStatuses(
  state: CombatState, recipient: Recipient, matches: (instance: AppliedStatus) => boolean, prefix: string,
) {
  let resourceLimitsChanged = false;
  if (!state.statuses[recipient]) return;
  state.statuses[recipient] = state.statuses[recipient].filter(instance => {
    if (!matches(instance)) return true;
    if (changesResourceLimits(instance.status)) resourceLimitsChanged = true;
    appendEvent(state, { kind: "status", target: recipient, label: prefix + " " + instance.status.label });
    return false;
  });
  if (resourceLimitsChanged) updateResourceLimits(state, recipient);
  if (recipient === "player" && state.schoolId === 2) state.comboPoints = Math.min(state.comboPoints, combatComboCapacity(state));
}

function stopCast(state: CombatState, reason?: string) {
  const cast = state.cast;
  if (!cast) return;
  state.cast = null;
  if (reason) appendEvent(state, { kind: "interrupt", skillId: cast.skillId, target: cast.target, label: reason });
  for (const recipient of statusRecipients(state)) {
    removeStatuses(state, recipient, instance => instance.castId === cast.id, "Kết thúc");
  }
}

/** Features that stretch a control the attacker sets and shorten one set on the target. */
const CONTROL_FEATURES = [["40", 27, 32], ["47", 28, 33], ["42", 29, 34], ["72", 30, 35], ["44", 31, 36]] as const;
function controlTimePercent(state: CombatState, target: Recipient, status: CombatStatus) {
  const own = state.player.stats.features, theirs = isMobRecipient(target) ? state.mobs?.[target]?.stats.features : undefined;
  if (!own && !theirs) return 100;
  const found = CONTROL_FEATURES.find(([group]) => containsGroup(status, group));
  return found ? 100 + (own?.[found[1]] ?? 0) - (theirs?.[found[2]] ?? 0) : 100;
}

/** Special engravings also deepen what poison and burning take each time. */
function deepenTicks(state: CombatState, status: CombatStatus): CombatStatus {
  const { features } = state.player.stats;
  const burning = containsGroup(status, "81"), extra = features?.[burning ? 10 : 9];
  if (!extra || !(burning || ["5", "80", "82"].some(group => containsGroup(status, group))) || !status.tickEffects?.length) return status;
  return { ...status, tickEffects: status.tickEffects.map(effect => effect.kind === "damage" ? { ...effect, flat: (effect.flat ?? 0) + extra } : effect) };
}

function grantStatus(
  state: CombatState, recipient: Recipient, status: CombatStatus, activeSkill: CombatSkill | undefined,
  target?: Recipient, skillId?: number,
) {
  const hostile = status.kind === "debuff" && recipient !== "player";
  if (hostile) status = deepenTicks(state, status);
  if ((status.durationMs !== null && status.durationMs <= 0) ||
      (recipient !== "player" && !recipientPosition(state, recipient)) ||
      (recipient === "dummy" && state.practice?.hp === 0)) return;
  const instances = statusList(state, recipient);
  const control = status.moveLocked || status.actionLocks?.length || status.blocksSkillUse;
  const turn = state.mobTurn;
  const immune = !status.bypassImmunity && status.kind === "debuff" && instances.some(instance =>
    (control && (instance.status.immuneToControl ||
      (instance.status.controlResistPercent && combatRandom(state)() * 100 < instance.status.controlResistPercent))) ||
    ((status.priority ?? 0) <= (instance.status.immunityPriority ?? Infinity) &&
      instance.status.immunityGroups?.some(group => containsGroup(status, group))));
  if (immune) {
    appendEvent(state, { kind: "immune", target: recipient, label: "Miễn dịch" });
    return;
  }

  const replaces = (instance: AppliedStatus) => instance.status.id === status.id ||
    (status.exclusiveGroup !== undefined && status.exclusiveGroup >= 0 &&
     instance.status.exclusiveGroup === status.exclusiveGroup);

  if (instances.some(instance => replaces(instance) && (instance.status.priority ?? 0) > (status.priority ?? 0))) return;
  const castId = status.requiresActiveChannel ? state.cast?.phase === "channel" && state.cast.id : undefined;
  if (status.requiresActiveChannel && !castId) return;
  let duration = status.cultivationDuration && status.durationMs !== null
    ? Math.round(status.durationMs * cultivationMultiplier(state, recipient)) : status.durationMs;
  if (hostile && duration !== null) duration = Math.round(duration * controlTimePercent(state, recipient, status) / 100);
  const interval = status.intervalMs ?? 0;
  const nextTickAt = interval > 0 && status.tickEffects?.length ? state.now + interval : null;
  const castTicks = status.tickArea || status.tickEffects?.some(effect => effect.kind === "drain" || effect.kind === "placeTrap");

  state.statuses[recipient] = [
    ...instances.filter(instance => !replaces(instance)),
    {
      ...(turn && { source: turn.id }),
      instanceId: state.nextId++, status, appliedAt: state.now,
      expiresAt: duration === null ? null : state.now + duration,
      nextTickAt,
      castId: castId || undefined,
      ...(status.tickEffects?.length && { target, ...(castTicks && { skillId }) }),
      ...(status.burst && { skillId }),
      absorbRemaining: status.absorb?.amount,
      remainingSkillUses: status.skillModifier?.uses ?? status.criticalHits,
    },
  ];
  if (turn && recipient === MOB_COMBAT_PLAYER && control && duration !== null) {
    turn.controlUntil = Math.max(turn.controlUntil, state.now + duration + turn.tuning.controlRecoveryMs);
  }
  if (changesResourceLimits(status) || instances.some(instance => replaces(instance) && changesResourceLimits(instance.status))) {
    updateResourceLimits(state, recipient);
  }
  appendEvent(state, { kind: "status", target: recipient, label: status.label });
  if (status.taunt) appendEvent(state, { kind: "taunt", target: recipient, skillId, label: "Khiêu khích" });
  if (recipient === "player" && state.cast && activeSkill && skillLocked(state, activeSkill)) {
    stopCast(state, "Bị khống chế khi đang thi triển");
  }
  if (recipient === "dummy" && state.practice?.channel && (status.blocksSkillUse || status.actionLocks?.length)) {
    state.practice.channel = undefined;
    appendEvent(state, { kind: "interrupt", target: "dummy", label: "Đối thủ bị ngắt dẫn chiêu" });
  }
}

function absorbDamage(state: CombatState, recipient: Recipient, amount: number, skillId?: number, source?: MobRecipient) {
  let remainder = amount;
  for (const instance of statusList(state, recipient)) {
    const shield = instance.status.absorb;
    if (shield && instance.absorbRemaining) {
      const rate = Math.max(0, Math.min(100, shield.percent)) / 100;
      const absorbed = Math.min(instance.absorbRemaining, Math.round(remainder * rate));
      remainder -= absorbed;
      instance.absorbRemaining -= absorbed;
      const pet = instance.status.redirectToPet && instance.status.petSource;
      if (pet && absorbed > 0) appendEvent(state, { kind: "absorb", target: pet, pet, source, label: instance.status.label, amount: absorbed, skillId });
    }
    remainder -= snapshotRound(remainder * Math.min(100, instance.status.damageReductionPercent ?? 0) / 100);
    if (instance.status.manaShieldPercent &&
        (recipient === "player" || (isMobRecipient(recipient) && state.mobs?.[recipient]?.fighter))) {
      const manaSpent = -changeResource(state, "mp", -Math.trunc(remainder * instance.status.manaShieldPercent / 100), recipient);
      remainder -= manaSpent;
    }
    if (remainder === 0) break;
  }
  if (remainder < amount) {
    appendEvent(state, { kind: "absorb", target: recipient, label: "Hấp thu", amount: amount - remainder, skillId });
    removeStatuses(state, recipient, instance => instance.absorbRemaining === 0, "Hết");
  }
  return remainder;
}

function damageTaken(state: CombatState, recipient: Recipient, amount: number, skillId?: number) {
  let total = amount;
  for (const { status } of statusList(state, recipient)) {
    if (status.incomingDamageSkillIds && (skillId === undefined || !status.incomingDamageSkillIds.includes(skillId))) continue;
    total += snapshotRound(total * (status.incomingDamagePercent ?? 0) / 100);
  }
  return Math.max(0, total);
}

function revive(state: CombatState, recipient: Recipient, revival: Revival, skillId?: number) {
  const target = resourceOwner(state, recipient);
  if (!target || target.hp !== 0 || revival.hpPercent <= 0) return;
  const hp = Math.min(target.maxHp, Math.max(1, snapshotRound(target.maxHp * revival.hpPercent / 100)));
  setResource(state, recipient, "hp", hp);
  setResource(state, recipient, "mp", Math.min(target.maxMp, Math.max(0, snapshotRound(target.maxMp * revival.mpPercent / 100))));
  if (recipient === "player") delete state.defeatedAt;
  appendEvent(state, { kind: "heal", target: recipient, label: "Hồi sinh", amount: hp, skillId });
}

function reviveFromStatus(state: CombatState, recipient: Recipient) {
  const instance = statusList(state, recipient).find(entry => entry.status.revival);
  if (!instance?.status.revival) return;
  removeStatuses(state, recipient, entry => entry === instance, "Đã dùng");
  revive(state, recipient, instance.status.revival);
}

function burstOnStatusEnd(state: CombatState, catalog: CombatCatalog, source: Enemy, origin: ArenaPoint,
  instances: AppliedStatus[], reason: "death" | "expiry", draw: () => number) {
  for (const instance of instances) {
    const burst = instance.status.burst;
    if (!burst) continue;
    const targets = enemiesInRange(state, origin, burst.radius, burst.targetCap, undefined, source);
    for (const target of targets) {
      applyEffects(state, catalog, reason === "death" ? burst.onDeath : burst.onExpire, instance.skillId, draw, false, undefined, target);
    }
  }
}

function damageEnemy(state: CombatState, catalog: CombatCatalog, target: Enemy, amount: number,
  label: string, draw: () => number, skillId?: number, critical?: boolean, pet?: PetRecipient) {
  const mob = isMobRecipient(target) ? state.mobs?.[target] : undefined;
  const practice = target === "dummy" ? state.practice : undefined;
  const position = recipientPosition(state, target);
  const actual = Math.min(mob?.hp ?? practice?.hp ?? Infinity, amount);
  if (actual <= 0) return 0;
  if (mob && state.mobs) state.mobs[mob.id] = { ...mob, hp: mob.hp - actual };
  if (practice) practice.hp -= actual;
  appendEvent(state, { kind: "damage", target, label, amount: actual, ...(mob && { hpBefore: mob.hp }), critical, skillId, pet });
  if (mob?.fighter) {
    if (mob.hp > actual) gainRage(state, target, "hurt");
    // Players use their own state's death and revival flow.
    if (isRivalPlayer(target)) return actual;
    if (mob.hp === actual) {
      reviveFromStatus(state, target);
      if (state.mobs?.[mob.id]?.hp) return actual;
    }
  }
  if (practice && practice.hp > 0) gainRage(state, target, "hurt");
  if (practice?.hp === 0) {
    reviveFromStatus(state, target);
    if (practice.hp === 0) {
      practice.channel = undefined;
      const statuses = statusList(state, target);
      if (state.cast?.target === target) stopCast(state);
      delete state.statuses[target];
      if (position) burstOnStatusEnd(state, catalog, target, position, statuses, "death", draw);
    }
  }
  if (mob && mob.hp === actual) {
    const statuses = statusList(state, target);
    if (state.cast?.target === target) stopCast(state);
    if (state.selectedTarget === target) selectTarget(state, null);
    delete state.statuses[target];
    burstOnStatusEnd(state, catalog, target, mob.position, statuses, "death", draw);
  }
  return actual;
}

function petAttack(state: CombatState, catalog: CombatCatalog, command: Extract<CombatCommand, { type: "petAttack" }>, draw: () => number) {
  const { pet, target, stats, channels, effect, skillId, hitChancePercent } = command;
  if (!isHostileTarget(state, target)) return;
  const defender = combatStatsFor(state, target);
  if (draw() * 100 >= (hitChancePercent ?? snapshotHitChance(stats.accuracy, defender.evasion))) {
    appendEvent(state, { kind: "miss", target, label: "Né tránh", skillId, pet });
    return;
  }
  if (statusList(state, target).some(({ status }) => status.immuneToDamage)) {
    appendEvent(state, { kind: "immune", target, label: "Miễn dịch", skillId, pet });
    return;
  }
  const critical = !effect.noCritical && draw() * 100 < snapshotCriticalChance(stats.critical, defender.criticalDefense);
  const variation = Math.floor(draw() * 17) - 8;
  const total = calculateCombatDamage(stats, defender, channels, effect, critical, variation).total;
  const amount = damageEnemy(state, catalog, target, absorbDamage(state, target, damageTaken(state, target, total, skillId), skillId),
    critical ? "Hội công" : "Sát thương", draw, skillId, critical, pet);
  if (amount > 0) removeStatuses(state, target, instance => instance.status.breakOnDamage === true, "Phá");
}

export function isPetCleanseStatus(status: CombatStatus, family: "sleep") {
  return family === "sleep" && status.kind === "debuff" && status.dispellable !== false && containsGroup(status, "41");
}

function reflectDamage(state: CombatState, catalog: CombatCatalog, target: Enemy, amount: number, draw: () => number) {
  if (!recipientPosition(state, target)) return;
  for (const { status } of state.statuses.player) {
    const reflect = status.reflectDamage;
    if (!reflect || (reflect.chancePercent < 100 && draw() * 100 >= reflect.chancePercent)) continue;
    const reflected = Math.min(reflect.maxAmount, snapshotRound(amount * reflect.percent / 100));
    if (reflected > 0 && recipientPosition(state, target)) damageEnemy(state, catalog, target, reflected, "Phản sát thương", draw);
  }
}

function damagePlayer(state: CombatState, catalog: CombatCatalog, amount: number, skillId?: number, critical = false,
  cause?: { source: Enemy; draw: () => number } | { playerReflection: true }) {
  if (state.player.hp <= 0) return 0;
  if (state.statuses.player.some(({ status }) => status.immuneToDamage)) {
    appendEvent(state, { kind: "immune", target: "player", label: "Miễn dịch", skillId });
    return 0;
  }
  const adjusted = damageTaken(state, "player", amount, skillId);
  const source = cause && "source" in cause && isMobRecipient(cause.source) ? cause.source : undefined;
  const remainder = absorbDamage(state, "player", adjusted, skillId, source);
  if (cause && "source" in cause) reflectDamage(state, catalog, cause.source, remainder, cause.draw);
  const hpBefore = state.player.hp;
  const actual = Math.min(hpBefore, remainder);
  if (actual <= 0) return 0;
  recordCombatActivity(state);
  state.player.hp -= actual;
  appendEvent(state, {
    kind: "damage", target: "player", label: critical ? "Hội công" : "Sát thương",
    amount: actual, critical, skillId,
    ...(cause && "playerReflection" in cause && { hpBefore, playerReflection: true }),
  });
  removeStatuses(state, "player", instance => instance.status.breakOnDamage === true, "Phá");
  if (state.player.hp === 0) stopForDeath(state);
  else gainRage(state, "player", "hurt");
  return actual;
}

function stopForDeath(state: CombatState, revive = true) {
  stopCast(state, "Hết Huyết");
  state.flight = null;
  if (revive) reviveFromStatus(state, "player");
  if (state.player.hp > 0 || state.defeatedAt !== undefined) return;
  state.defeatedAt = state.now;
  delete state.combatUntil;
  state.mounted = false;
  state.recoveryUntil = state.now;
  selectTarget(state, null);
}

function changeResource(state: CombatState, resource: CombatResource, amount: number, recipient: Recipient = "player") {
  const body = resourceOwner(state, recipient);
  if (!body) return 0;
  const maximum = RESOURCE_FIELDS.find(([name]) => name === resource)![1];
  const previous = body[resource];
  const value = Math.max(0, Math.min(body[maximum], previous + amount));
  setResource(state, recipient, resource, value);
  if (recipient === "player" && resource === "hp" && value === 0) stopForDeath(state);
  return value - previous;
}

function useRecoveryItem(state: CombatState, { itemId, amount }: Extract<CombatCommand, { type: "useRecovery" }>) {
  const item = RECOVERY_ITEMS.get(itemId);
  if (!item || !Number.isSafeInteger(amount) || amount <= 0 || recoveryItemBlocker(state, item)) return;
  const restored = changeResource(state, item.resource, Math.min(amount, item.dose));
  removeStatuses(state, "player", instance => instance.status.breakOnAction === true, "Phá");
  state.cooldowns[recoveryCooldownKey(item)] = state.now + RECOVERY_ITEM_COOLDOWN_MS;
  appendEvent(state, { kind: "heal", target: "player", resource: item.resource,
    label: item.resource === "hp" ? "Hồi Huyết" : "Hồi Khí", amount: restored });
}

function eatProvision(state: CombatState, { effect, icon }: NpcMedicine, catalog: CombatCatalog) {
  if (effect.kind !== "provision" || state.player.hp <= 0) return;
  grantStatus(state, "player", provisionStatus(effect.provision, state.schoolId, state.player.stats.features, NPC_PHARMACY_ASSETS + icon + ".png"), activeCastSkill(state, catalog));
}

function useNpcMedicine(state: CombatState, itemId: number, catalog: CombatCatalog) {
  const item = npcMedicine(itemId);
  if (!item || medicineBlocker(state, item)) return;
  const { effect } = item;
  removeStatuses(state, "player", ({ status }) => status.breakOnAction === true, "Phá");
  state.cooldowns[medicineCooldownKey(item)] = state.now + item.cooldownMs;
  if (effect.kind === "provision") {
    eatProvision(state, item, catalog);
    return;
  }
  const attribute = { ice: "Băng công", fire: "Hỏa công", mystic: "Huyền công", poison: "Độc công" }[effect.element];
  grantStatus(state, "player", {
    id: effect.impactId, presentationId: effect.presentationId, label: item.name, kind: "buff",
    durationMs: effect.durationMs, iconUrl: NPC_PHARMACY_ASSETS + effect.icon + ".png",
    group: ELEMENTAL_MEDICINE_GROUP, statChanges: { attack: { [effect.element]: effect.amount } },
    clientDescription: `${attribute} +${effect.amount}`,
  }, activeCastSkill(state, catalog));
}

export function recoverPlayerRage(state: CombatState, ticks: number): CombatState {
  const { player } = state;
  if (ticks <= 0 || player.hp <= 0 || player.rage >= player.maxRage || state.schoolId === null) return state;
  // AINFOTYPE39 starts each school at two points per tick. RefixRageRegeneration applies each impact in turn.
  const amount = state.statuses.player.reduce((value, { status }) =>
    value + snapshotRound(value * (status.rageGainPercent ?? 0) / 100), 2 * ticks);
  return amount <= 0 ? state : { ...state, player: { ...player, rage: Math.min(player.rage + amount, player.maxRage) } };
}

function gainRage(state: CombatState, recipient: Recipient, reason: "hit" | "hurt") {
  const owner = resourceOwner(state, recipient);
  const schoolId = isMobRecipient(recipient) ? state.mobs?.[recipient]?.fighter?.schoolId : state.schoolId;
  const base = RAGE_PER_DAMAGE[schoolId ?? -1]?.[reason === "hit" ? 1 : 0];
  if (!base || !owner || owner.hp <= 0 || owner.rage >= owner.maxRage) return;
  const percent = statusList(state, recipient).reduce((sum, { status }) => sum + (status.rageGainPercent ?? 0), 100);
  changeResource(state, "rage", Math.max(0, Math.trunc(base * percent / 100)), recipient);
}

function movePracticeTarget(state: CombatState, mode: "pull" | "swap", skillId?: number) {
  const target = state.practice;
  if (!target) return;
  const origin = state.position;
  if (mode === "swap") {
    setPosition(state, { ...target.position });
    appendEvent(state, { kind: "relocate", target: "player", ground: state.position, label: "Hoán đổi vị trí", skillId });
    target.position = { ...origin };
  } else {
    const distance = distanceBetween(origin, target.position);
    const fraction = distance > 1 ? 1 / distance : 1;
    target.position = {
      x: origin.x + (target.position.x - origin.x) * fraction,
      z: origin.z + (target.position.z - origin.z) * fraction,
    };
  }
  refreshDistance(state);
}

function moveDuelTarget(state: CombatState, id: DuelRecipient, mode: "pull" | "swap", skillId?: number) {
  const target = state.mobs?.[id];
  if (!target || !state.mobs) return;
  const origin = state.position;
  const distance = distanceBetween(origin, target.position);
  const fraction = distance > 1 ? 1 / distance : 1;
  const position = mode === "swap" ? { ...origin } : {
    x: origin.x + (target.position.x - origin.x) * fraction,
    z: origin.z + (target.position.z - origin.z) * fraction,
  };
  state.mobs[id] = { ...target, position };
  if (mode === "swap") {
    setPosition(state, { ...target.position });
    appendEvent(state, { kind: "relocate", target: "player", ground: state.position, label: "Hoán đổi vị trí", skillId });
  }
  refreshDistance(state);
}

function awardComboPoints(state: CombatState, skill: CombatSkill | undefined, critical: boolean, draw: () => number) {
  if (state.schoolId !== 2) return;
  let points = skill?.comboGain ?? 0;
  if (critical) {
    for (const { status } of state.statuses.player) {
      const bonus = status.comboBonus;
      if (bonus && draw() * 100 < bonus.criticalChancePercent) points += bonus.points;
    }
  }
  state.comboPoints = Math.min(state.comboPoints + points, combatComboCapacity(state));
}

function nextAttackChainStage(instance: AppliedStatus, now: number) {
  const stages = instance.status.attackChain;
  const previous = instance.chainStage ?? 0;
  if (previous && instance.chainAt !== undefined && stages && now - instance.chainAt >= stages[previous - 1].durationMs) return 0;
  return previous;
}

function applyEffects(
  state: CombatState, catalog: CombatCatalog, effects: CombatEffect[], skillId: number | undefined,
  draw: () => number, checkHit = true, modifiers?: SkillEffectModifiers, enemy: Recipient = "dummy", supportMastery?: number,
) {
  const school = catalog.schools.find(entry => entry.id === state.schoolId);
  const skill = findCombatSkill(catalog, state.schoolId, skillId);
  if (!school && !skill && supportMastery === undefined) return 0;
  if (skillId !== undefined && effects.some(effect => effect.kind === "hiddenWeapon")) {
    const cast = state.cast;
    const learned = hiddenWeaponSkillEffect(state.player.equipmentEffects, skillId, draw, { schoolId: state.schoolId,
      strike: cast && skill?.intervalMs ? Math.round((state.now - cast.startedAt) / skill.intervalMs) : 0,
      attack: combatStatsFor(state, "player").attack });
    effects = effects.flatMap(effect => effect.kind !== "hiddenWeapon" ? [effect] : learned ? [learned] : []);
  }
  if (skillId !== undefined && effects.some(effect => effect.kind === "martialSoul")) {
    const learned = soulSkillEffect(state.player.equipmentEffects, skillId, state.schoolId);
    effects = effects.flatMap(effect => effect.kind !== "martialSoul" ? [effect] : learned ? [learned] : []);
  }
  const { features, engravedSkill } = combatStatsFor(state, "player");
  const firstSkill = !!features && state.schoolId !== null && skillId === engravedSkillId(state.schoolId, "skill1");
  const hit = new Map<Recipient, boolean>();
  const onHit = checkHit ? state.statuses.player.filter(({ status }) => status.onHit) : [];
  const sureCritical = checkHit ? state.statuses.player.filter(({ status }) => status.criticalHits) : [];
  const attackChain = checkHit ? onHit.find(({ status }) => status.attackChain) : undefined;
  const damagingHits = new Set<Recipient>();
  let damageDone = 0;
  const hitPresentation = checkHit && skill?.presentation?.impactOnlyProjectile;

  for (const effect of effects) {
    const target = effect.recipient === "dummy" ? enemy : effect.recipient;
    if (isPeerRecipient(target)) continue;
    if (effect.recipient !== "player" && (target === "player" ||
      (!recipientPosition(state, target) && !(effect.kind === "revive" && isAlly(state, target))))) continue;
    if (effect.kind !== "revive" && target === "dummy" && state.practice?.hp === 0) continue;
    const chance = effect.chancePercent ?? 100;
    if (chance <= 0 || (chance < 100 && draw() * 100 >= chance)) continue;

    const hostile = target !== "player" && (effect.kind === "damage" || effect.kind === "drain" || effect.kind === "sequence" ||
      (effect.kind === "resourceChange" && Math.min(effect.hp, effect.mp, effect.rage) < 0) ||
      effect.kind === "moveTarget" || effect.kind === "randomStatus" || (effect.kind === "status" && effect.status.kind === "debuff"));
    if (checkHit && hostile && !hit.has(target)) {
      const evading = isMobRecipient(target) && (state.mobs?.[target]?.fighter?.evadingUntil ?? 0) > state.now
        && skill && !skill.area && (skill.delayMs > 0 || skill.chargeMs > 0);
      const accuracy = combatStatsFor(state, "player").accuracy;
      const evasion = combatStatsFor(state, target).evasion;
      hit.set(target, !evading && draw() * 100 < (modifiers?.hitChancePercent ?? snapshotHitChance(accuracy, evasion)
        + (features?.[18] ?? 0) - (combatStatsFor(state, target).features?.[26] ?? 0)));
      if (!hit.get(target)) appendEvent(state, { kind: "miss", target, label: evading ? "Né tránh" : "Trượt", skillId });
    }
    if (hostile && hit.get(target) === false) continue;

    switch (effect.kind) {
      case "damage": {
        if (!school) break;
        if (target !== "player" && statusList(state, target).some(({ status }) => status.immuneToDamage)) {
          appendEvent(state, { kind: "immune", target, label: "Miễn dịch", skillId });
          break;
        }
        const attacker = combatStatsFor(state, "player");
        const defender = combatStatsFor(state, target);
        if (target !== "player" && state.statuses.player.some(({ status }) => status.ignorePhysicalDefense)) {
          defender.defense.external = 0;
          defender.defense.internal = 0;
        }
        if (target !== "player" && defender.features?.[13] && draw() * 100 < defender.features[13]) {
          appendEvent(state, { kind: "immune", target, label: "Ngự Kháng", skillId });
          break;
        }
        if (features) convertPenetration(attacker, defender, features);
        const critical = !effect.noCritical && draw() * 100 < (sureCritical.length && target !== "player" ? 100 :
          modifiers?.criticalChancePercent ?? snapshotCriticalChance(attacker.critical, defender.criticalDefense) + (features?.[17] ?? 0));
        if (checkHit && target !== "player") awardComboPoints(state, skill, critical, draw);
        // The snapshot's default variation is 8 percent. The discrete roll is part of the sandbox replay.
        const variation = Math.floor(draw() * 17) - 8;
        const impactPower = effect.schoolImpact && target !== "player" ? [
          ...(modifiers?.powerPercents ?? []),
          ...state.statuses.player.flatMap(({ status }) => {
            if (status.schoolImpactPower) return [10];
            if (skillId !== undefined && status.impactPowerModifier?.skillIds.includes(skillId)) {
              return [status.impactPowerModifier.percent];
            }
            return [];
          }),
        ] : [];
        const resolved = damageWithProficiency(state, target, effect);
        const damage = calculateCombatDamage(attacker, defender, school.traits, resolved, critical, variation, impactPower).total;
        const stage = attackChain && attackChain.status.attackChain?.[nextAttackChainStage(attackChain, state.now)];
        let total = stage && target !== "player" ? snapshotRound(damage * (100 + stage.percent) / 100) : damage;
        if (engravedSkill && checkHit && target !== "player" && skillId === engravedSkill.skillId) {
          total = snapshotRound(total * (100 + (engravedSkill.percent ?? 0)) / 100) + (engravedSkill.flat ?? 0);
        }
        const stronger = target === "player" ? 0 : state.statuses.player.reduce((sum, { status }) => sum + (status.outgoingDamagePercent ?? 0) +
          (critical && checkHit ? status.criticalDamagePercent ?? 0 : 0), 0);
        if (stronger) total = snapshotRound(total * (100 + stronger) / 100);
        if (features && checkHit && target !== "player" && total > 0) {
          if (firstSkill && features[3] && draw() * 100 < features[3]) total *= 2;
          if (critical && features[20] && draw() < 0.25) total = snapshotRound(total * (100 + features[20]) / 100);
          if (features[16] && draw() < 0.1) {
            const mana = changeResource(state, "mp", -Math.trunc(total * features[16] / 300), target);
            if (mana) appendEvent(state, { kind: "notice", target, label: "Giảm Khí", amount: -mana, skillId });
            total += snapshotRound(total * features[16] / 100);
          }
        }
        if (target === MOB_COMBAT_PLAYER && state.mobTurn) {
          const { damageScale, damageScaleBySkill } = state.mobTurn.tuning;
          const skillScale = skillId === undefined ? undefined : damageScaleBySkill?.[skillId];
          total = snapshotRound(total * (skillScale ?? damageScale));
        }
        const pierced = checkHit && skillId !== undefined && target !== "player" ? pierceDamage(attacker, defender, isRivalPlayer(target), critical) : 0;
        if (total + pierced <= 0) {
          appendEvent(state, { kind: "notice", target, label: "Trúng đòn · 0 sát thương", amount: 0, skillId });
        } else if (target === "player") {
          damagePlayer(state, catalog, total, skillId, critical);
        } else {
          const amount = damageEnemy(state, catalog, target, absorbDamage(state, target, damageTaken(state, target, total, skillId) + pierced, skillId),
            critical ? "Hội công" : "Sát thương", draw, skillId, critical);
          if (amount > 0) {
            damagingHits.add(target);
            damageDone += amount;
            removeStatuses(state, target, instance => instance.status.breakOnDamage === true, "Phá");
            if (isRivalPlayer(target)) {
              for (const { status, skillId: reflectSkillId } of statusList(state, target)) {
                const reflect = status.reflectDamage;
                if (!reflect || (reflect.chancePercent < 100 && draw() * 100 >= reflect.chancePercent)) continue;
                const reflected = Math.min(reflect.maxAmount, snapshotRound(amount * reflect.percent / 100));
                damagePlayer(state, catalog, reflected, reflectSkillId, false, { playerReflection: true });
              }
            }
            if (features?.[14] && checkHit && state.player.hp > 0 && draw() < 0.06) {
              // The rebuilt server code of the original divides the share by five for monsters.
              const drained = Math.min(amount * features[14] / 100 * (isRivalPlayer(target) ? 1 : 0.2), state.player.maxHp * 0.05);
              const restored = changeResource(state, "hp", Math.trunc(drained));
              if (restored > 0) appendEvent(state, { kind: "heal", target: "player", label: "Cấp Thủ", amount: restored, skillId });
            }
            if (effect.healthTransferPercent && state.player.hp > 0) {
              const transfer = Math.trunc(amount * effect.healthTransferPercent / 100);
              const restored = changeResource(state, "hp", transfer);
              if (restored > 0) appendEvent(state, { kind: "heal", target: "player", label: "Hút Huyết", amount: restored, skillId });
            }
          }
        }
        break;
      }
      case "heal": {
        const body = target === "player" || isAlly(state, target) ? resourceOwner(state, target) : undefined;
        if (!body || body.hp <= 0) break;
        const mastery = supportMastery ?? state.player.proficiency.masteryLevel;
        const masteryGrowth = (effect.masteryBonus ?? 0) * (mastery - RANK_16_MASTERY);
        let amount = effect.percentOfMax ? snapshotRound(body.maxHp * effect.amount / 100) : effect.amount + masteryGrowth;
        const tuning = state.mobTurn?.tuning;
        if (tuning?.healTarget?.recipient === target) {
          amount = Math.ceil(body.maxHp * tuning.healTarget.hpPercent / 100) - body.hp;
        } else if (tuning) amount = snapshotRound(amount * tuning.healScale);
        const healing = statusList(state, target).reduce((sum, { status }) => sum + (status.healingPercent ?? 0), 100);
        if (healing !== 100) amount = Math.max(0, Math.ceil(amount * healing / 100));
        const actual = Math.min(body.maxHp - body.hp, amount);
        const announceFull = actual === 0 && amount > 0 && checkHit && target === "player"
          && skill?.target === "self" && !skill.area && skill.effects.length === 1;
        if (actual <= 0 && !announceFull) break;
        if (actual > 0) changeResource(state, "hp", actual, target);
        appendEvent(state, { kind: "heal", target, resource: "hp",
          label: announceFull ? "Huyết đã đầy" : "Hồi Huyết", amount: actual, skillId });
        break;
      }
      case "revive":
        revive(state, target, effect.revival, skillId);
        break;
      case "drain": {
        const body = target !== "player" ? resourceOwner(state, target) : undefined;
        if (!body || body.hp <= 0) break;
        const resource = effect.resource;
        const maximum = resource === "mp" ? body.maxMp : body.maxRage;
        const requested = effect.percentOfMax ? Math.trunc(maximum * effect.amount / 100) : effect.amount;
        const actual = Math.min(body[resource], requested);
        if (actual <= 0) break;
        changeResource(state, resource, -actual, target);
        if (effect.transferPercent && state.player.hp > 0) {
          changeResource(state, resource, Math.trunc(actual * effect.transferPercent / 100));
        }
        appendEvent(state, { kind: "notice", target, label: resource === "mp" ? "Giảm Khí" : "Chuyển Nộ", amount: actual, skillId });
        break;
      }
      case "taunt":
        appendEvent(state, { kind: "taunt", target, skillId, label: "Khiêu khích" });
        break;
      case "moveTarget":
        if (target === "dummy") movePracticeTarget(state, effect.mode, skillId);
        else if (isDuelRecipient(target)) moveDuelTarget(state, target, effect.mode, skillId);
        break;
      case "placeTrap":
        if (target === "player" && state.player.hp > 0 && skillId !== undefined) addTrap(state, effect.placement, skillId);
        break;
      case "randomStatus": {
        const status = effect.choices[Math.floor(draw() * effect.choices.length)];
        if (status) grantStatus(state, target, status, undefined, enemy, skillId);
        break;
      }
      case "resourceChange": {
        const body = resourceOwner(state, target);
        if (!body || body.hp <= 0) break;
        for (const [resource] of RESOURCE_FIELDS) {
          if (!effect[resource]) continue;
          const actual = changeResource(state, resource, effect[resource], target);
          if (target === "player" && resource === "hp" && actual < 0 && state.player.hp > 0) recordCombatActivity(state);
          if (actual && (resource === "hp" || (resource === "mp" && actual > 0))) {
            appendEvent(state, {
              kind: actual > 0 ? "heal" : "damage", target, resource,
              label: resource === "mp" ? "Hồi Khí" : actual > 0 ? "Hồi Huyết" : "Giảm Huyết",
              amount: Math.abs(actual), skillId,
            });
          } else if (actual) {
            appendEvent(state, { kind: "notice", target,
              label: (actual < 0 ? "Giảm " : "Hồi ") + (resource === "mp" ? "Khí" : "Nộ"), amount: Math.abs(actual), skillId });
          }
        }
        break;
      }
      case "resetCooldowns": {
        if (target !== "player") break;
        for (const skill of school?.skills ?? []) {
          if (skill.cooldownGroup === null || effect.exceptGroups.includes(skill.cooldownGroup)) continue;
          delete state.cooldowns[cooldownKey(state, skill)];
        }
        break;
      }
      case "status":
        grantStatus(state, target, effect.status, supportMastery === undefined ? activeCastSkill(state, catalog) : undefined, enemy, skillId);
        break;
      case "cleanse": {
        let count = 0;
        removeStatuses(state, target, ({ status }) => {
          if (count >= effect.limit || status.dispellable === false || status.kind !== "debuff"
              || (effect.maximumPriority !== undefined && (status.priority ?? 0) > effect.maximumPriority)
              || !effect.groups.some(group => containsGroup(status, group))) return false;
          count++;
          return true;
        }, "Giải");
        break;
      }
      case "sequence": {
        for (let repeat = 0; repeat < (effect.times ?? 1); repeat++) {
          const amount = applyEffects(state, catalog, effect.effects, skillId, draw, false, modifiers, target);
          if (amount > 0) {
            damagingHits.add(target);
            damageDone += amount;
          }
        }
        break;
      }
    }
  }
  for (const [target, landed] of hit) {
    if (landed) {
      if (damagingHits.has(target)) {
        gainRage(state, "player", "hit");
        if (state.unreadStrikes !== undefined) state.unreadStrikes++;
      }
      if (hitPresentation) appendEvent(state, { kind: "impact", target, skillId, label: skill.name });
      for (const instance of onHit) {
        const { onHit: proc, attackChain: stages } = instance.status;
        if (!proc || (stages && (!damagingHits.has(target) || !state.statuses.player.includes(instance)))) continue;
        if (proc.chancePercent >= 100 || draw() * 100 < proc.chancePercent) {
          applyEffects(state, catalog, proc.effects, skillId, draw, false, undefined, target);
        }
        if (stages) {
          instance.chainStage = nextAttackChainStage(instance, state.now) + 1;
          instance.chainHits = (instance.chainHits ?? 0) + 1;
          instance.chainAt = state.now;
          if (instance.chainHits >= stages.length) removeStatuses(state, "player", entry => entry === instance, "Đã dùng hết");
        }
      }
      if (!damagingHits.has(target)) continue;
      if (firstSkill && features[2] && draw() < 0.02) {
        const center = recipientPosition(state, target), { attack } = combatStatsFor(state, "player");
        const splash = Math.round(Math.max(...ELEMENTS.map(element => attack[element])) * features[2] / 100);
        for (const near of center ? enemiesInRange(state, center, 5, 6, skill) : []) {
          applyEffects(state, catalog, [{ kind: "damage", recipient: "dummy", flat: splash, flatOnly: true, noCritical: true }], skillId, draw, false, undefined, near);
        }
      }
      for (const itemId of state.player.equipmentEffects ?? []) {
        const proc = EQUIPMENT_EFFECTS[itemId];
        if (proc?.effects && draw() * 100 < (proc.chancePercent ?? 0)) {
          applyEffects(state, catalog, [...proc.effects], skillId, draw, false, undefined, target);
        }
        const token = tokenSkillEffect(itemId);
        if (token && (state.cooldowns[TOKEN_COOLDOWN_KEY] ?? 0) <= state.now && draw() * 100 < TOKEN_SKILL_CHANCE) {
          state.cooldowns[TOKEN_COOLDOWN_KEY] = state.now + token.cooldownMs;
          applyEffects(state, catalog, [token.effect], skillId, draw, false, undefined, target);
        }
      }
    }
  }
  if (sureCritical.length && damagingHits.size) {
    for (const instance of sureCritical) if (instance.remainingSkillUses) instance.remainingSkillUses--;
    removeStatuses(state, "player", instance => sureCritical.includes(instance) && instance.remainingSkillUses === 0, "Đã dùng hết");
  }
  return damageDone;
}

/** Reduction beyond what the target resists turns into a lower floor. */
function convertPenetration(attacker: CombatStats, defender: CombatStats, features: Readonly<Record<number, number>>) {
  for (const [index, element] of ELEMENTS.entries()) {
    const rate = features[22 + index], excess = attacker.penetration[element] - defender.defense[element];
    if (!rate || excess <= 0) continue;
    const floor = attacker.resistanceFloor ?? { ice: 0, fire: 0, mystic: 0, poison: 0 };
    attacker.resistanceFloor = { ...floor, [element]: floor[element] + Math.min(16, Math.floor(excess * rate / 200)) };
  }
}

/** How far a skill reaches with the engravings this player wears. */
export function skillReach(state: Pick<CombatState, "schoolId"> & { player: { stats: Pick<CombatStats, "features"> } }, skill: CombatSkill) {
  const extra = state.player.stats.features?.[15], { max } = skill.range;
  if (!extra || state.schoolId === null || max < 0 || max >= 15 || skill.id !== engravedSkillId(state.schoolId, "skill1")) return max;
  return Math.min(15, max + extra);
}

function resourceCost(state: CombatState, skill: CombatSkill) {
  const costRates = skillModifiers(state, skill.id).flatMap(modifier => modifier.costPercent ? [modifier.costPercent] : []);
  const adjustedCost = (amount: number) => costRates.reduce((value, percent) =>
    Math.max(0, Math.trunc(value * (100 + percent) / 100)), amount);
  return {
    hp: adjustedCost((skill.cost.hp ?? 0) + snapshotRound(state.player.maxHp * (skill.cost.hpPercent ?? 0) / 100)),
    mp: adjustedCost((skill.cost.mp ?? 0) + snapshotRound(state.player.maxMp * (skill.cost.mpPercent ?? 0) / 100)),
    rage: adjustedCost((skill.cost.rage ?? 0) + Math.ceil(state.player.maxRage * (skill.cost.ragePercent ?? 0) / 100)),
  };
}

function directsPeerSupport(skill: CombatSkill) {
  return !skill.area && !skill.npcOnly && skill.delayMs <= 0 && (skill.targetRule === "friendly" || skill.targetRule === "living" ||
    skill.targetRule === "fallenAlly");
}

function blockedReason(state: CombatState, skill: CombatSkill, target: Recipient, now = state.now, ground?: GroundTarget) {
  if (state.player.hp <= 0) return "Hết Huyết";
  if (skillLocked(state, skill, now)) return "Hành động bị khóa";
  if (skill.presentation?.mountedRestricted && state.mounted) return "Hãy xuống thú cưỡi trước khi dùng kỹ năng";
  if (skill.requiresWeapon && !state.player.armed) return "Cần trang bị vũ khí";
  if (isHiddenWeaponSkill(skill.id) && !knowsHiddenWeaponSkill(state.player.equipmentEffects, skill.id)) {
    return skill.id === HIDDEN_WEAPON_COMBO_ID ? "Cần đeo Kim Sí Linh Vũ" : "Cần đeo Ám Khí đã lĩnh ngộ kỹ năng này";
  }
  if (isSoulSkill(skill.id) && !soulSkillLevel(state.player.equipmentEffects, skill.id)) return "Cần đeo Võ Hồn có kỹ năng này";
  if (skill.requiredGroups?.some(group => !state.statuses.player.some(({ status }) => containsGroup(status, group)))) {
    return skill.requiredGroups.includes("61") && !combatIsStealthed(state) ? "Cần tàng hình" : "Cần trạng thái phù hợp";
  }
  if (skill.combo && state.comboPoints < skill.combo.minimumSegments * POINTS_PER_COMBO_SEGMENT) {
    return `Cần ${skill.combo.minimumSegments} đoạn Liên Kích`;
  }
  if (skill.trap?.kind === "place" && !canPlaceTrap(state, skill.trap, now)) return "Đã đạt giới hạn bẫy";
  if (target !== "player") {
    const peer = isPeerRecipient(target) ? state.peers?.[target] : undefined;
    if (peer) {
      if (!directsPeerSupport(skill)) return "Hãy chọn mục tiêu đối địch";
      if (peer.challenging) return PEER_CHALLENGING;
      if (peer.hp === 0 && skill.targetRule !== "fallenAlly") return "Mục tiêu đã gục";
    }
    const mob = isMobRecipient(target) ? state.mobs?.[target] : undefined;
    const position = recipientPosition(state, target) ?? (skill.targetRule === "fallenAlly" && mob?.fighter?.allied ? mob.position : undefined);
    if (!position) return "Mục tiêu không còn khả dụng";
    if (mob?.activity && !insideArenaBounds(state.position, mob.activity)) return "Hãy tiến vào khu vực giao chiến";
    const practice = target === "dummy" ? state.practice : undefined;
    if (skill.targetRule === "fallenAlly" && (!isAlly(state, target) || (peer?.hp ?? practice?.hp ?? mob?.hp) !== 0)) {
      return "Cần đồng đội đã gục";
    }
    if (skill.targetRule === "opponent" && practice?.role !== "opponent" && !isRivalPlayer(target)) return "Cần chọn đối thủ tập";
    if (skill.targetRule === "otherPlayer" && !practice && !isRivalPlayer(target)) return "Cần chọn mục tiêu tập là người chơi";
    if (skill.targetRule === "friendly" && !isAlly(state, target)) return "Cần chọn đồng đội";
    if (skill.targetRule !== "fallenAlly" && practice?.hp === 0) return "Mục tiêu đã gục";
    if (skill.npcOnly && (practice || isRivalPlayer(target))) return "Chọn quái để khiêu khích";
    if (mob && !mob.fighter?.allied && !isHostileTarget(state, target)) return "Mục tiêu không còn khả dụng";
    if (!skill.targetRule && !isHostileTarget(state, target)) return "Hãy chọn mục tiêu đối địch";
    if (skill.maximumEnemyLevel !== undefined) {
      const level = isMobRecipient(target) ? state.mobs?.[target]?.level : skill.npcOnly ? 1 : undefined;
      if (level === undefined) return "Mục tiêu chưa có cấp để đối chiếu";
      if (level > skill.maximumEnemyLevel) return `Mục tiêu vượt cấp ${skill.maximumEnemyLevel}`;
    }
    const distance = distanceBetween(state.position, position);
    const reach = skillReach(state, skill);
    if (distance < Math.max(0, skill.range.min) || (reach >= 0 && distance > reach)) return "Mục tiêu ngoài tầm";
  }
  if (skillTargetsGround(skill)) {
    if (!ground || !isArenaPoint(ground)) return "Hãy chọn một điểm trên mặt đất";
    const distance = distanceBetween(state.position, ground);
    if (distance < skill.range.min || distance > skill.range.max) return "Điểm chọn ngoài tầm kỹ năng";
    if (skill.teleport && ground.pathBlocked) return "Đường dịch chuyển bị cản";
  }
  if (cooldownEndsAt(state, skill) > now) return "Chưa đủ thời gian hồi phục để có thể sử dụng kỹ năng này";
  const cost = resourceCost(state, skill);
  const minimumHp = snapshotRound(state.player.maxHp * (skill.minimumHpPercent ?? 0) / 100);
  if (state.player.hp < Math.max(cost.hp, minimumHp)) return "Thiếu Huyết";
  if (state.player.mp < cost.mp) return "Thiếu Khí";
  if (state.player.rage < cost.rage) return "Thiếu Nộ";
  return null;
}

function skillRecipient(state: CombatState, skill: CombatSkill): Recipient {
  const selected = state.selectedTarget;
  if (isPeerRecipient(selected) && directsPeerSupport(skill)) return selected;
  if (skill.targetRule === "opponent" || skill.targetRule === "fallenAlly" || skill.targetRule === "otherPlayer") {
    return state.mobTurn || isDuelRecipient(selected) ? selected ?? "dummy" : "dummy";
  }
  if (selected && !isPeerRecipient(selected) && !skill.area && isAlly(state, selected) &&
      (skill.targetRule === "friendly" || skill.targetRule === "living")) return selected;
  if (skill.target === "self") return "player";
  if (isHostileTarget(state, selected) && selected) return selected;
  return skill.target === "either" ? "player" : "dummy";
}

function startSkillBlocker(state: CombatState, skill: CombatSkill, target: Recipient, now: number, allowBusy = false, ground?: GroundTarget) {
  if (skill.passive) return "Kỹ năng bị động";
  if (skill.mobility === "lightStep") return "Giữ Ctrl và nhấp điểm đích để khinh công";
  if (skill.support === "unavailable") return "Sân thử chưa hỗ trợ chiêu này";
  if (state.flight) return "Đang khinh công";
  if (!allowBusy && state.cast) return "Đang thi triển";
  if (!allowBusy && state.recoveryUntil > now) return "Đang hoàn tất động tác";
  if (target !== "player" && (state.selectedTarget !== target ||
    (!recipientPosition(state, target) && !(skill.targetRule === "fallenAlly" && isAlly(state, target))))) {
    return state.selectedTarget === "player" ? "Không thể tấn công bản thân" : "Hãy chọn mục tiêu";
  }
  return blockedReason(state, skill, target, now, ground);
}

export function canStartSkill(state: CombatState, skill: CombatSkill, now = state.now, ground?: GroundTarget): boolean {
  const time = Number.isFinite(now) ? Math.max(state.now, now) : state.now;
  return startSkillBlocker(state, skill, skillRecipient(state, skill), time, false, ground) === null;
}

export function canQueueSkill(state: CombatState, skill: CombatSkill, earliestStart: number, ground?: GroundTarget): boolean {
  return startSkillBlocker(state, skill, skillRecipient(state, skill), Math.max(state.now, earliestStart), true, ground) === null;
}

function commitSkill(state: CombatState, skill: CombatSkill) {
  const cost = resourceCost(state, skill);
  state.player.mp -= cost.mp;
  state.player.rage -= cost.rage;
  const saved = skill.id === BASIC_STEALTH_ID ? (state.player.stats.features?.[6] ?? 0) * 1_000 : 0;
  if (skill.cooldownMs > 0) state.cooldowns[cooldownKey(state, skill)] = state.now + Math.max(0, skill.cooldownMs - saved);
  if (skill.actionMs > 0) state.recoveryUntil = state.now + skill.actionMs;
  if (skill.combo) state.comboPoints %= POINTS_PER_COMBO_SEGMENT;
  const groups = skill.removeGroups;
  if (groups?.length) {
    removeStatuses(state, "player", ({ status }) => groups.some(group => containsGroup(status, group)), "Tiêu hao");
  }
  removeStatuses(state, "player", ({ status }) => status.breakOnAction === true, "Phá");
  consumeSkillModifiers(state, "player", skill.id);
  if (cost.hp > 0) changeResource(state, "hp", -cost.hp);
  return state.player.hp > 0;
}

function consumeSkillModifiers(state: CombatState, recipient: Recipient, skillId: number) {
  for (const instance of statusList(state, recipient)) {
    if (instance.remainingSkillUses && instance.status.skillModifier?.skillIds.includes(skillId)) instance.remainingSkillUses--;
  }
  removeStatuses(state, recipient, instance => instance.remainingSkillUses === 0, "Đã dùng");
}

function channelDuration(state: CombatState, skill: CombatSkill, recipient: Recipient) {
  return skillModifiers(state, skill.id, recipient).reduce((duration, modifier) =>
    Math.max(1, Math.round(duration * (100 + (modifier.channelPercent ?? 0)) / 100)), skill.channelMs);
}

function startLightStep(
  state: CombatState, catalog: CombatCatalog, command: Extract<CombatCommand, { type: "lightStep" }>,
) {
  const { destination, terrain } = command;
  const school = catalog.schools.find(entry => entry.id === state.schoolId);
  const skill = school?.skills.find(entry => entry.mobility === "lightStep");
  const fail = (label: string) => appendEvent(state, { kind: "blocked", label, skillId: skill?.id });

  if (!skill || skill.support === "unavailable") return fail("Chưa học Khinh công");
  if (state.flight) return fail("Đang khinh công");
  if (state.cast) return fail("Đang thi triển");
  if (state.recoveryUntil > state.now) return fail("Đang hoàn tất động tác");
  if (combatMovementLocked(state)) return fail("Di chuyển bị khóa");

  const blocked = blockedReason(state, skill, "player");
  if (blocked) return fail(blocked);
  if (!isArenaPoint(destination)) return fail("Điểm đến không hợp lệ");
  if (terrain === "blocked") return fail("Điểm đến bị cản");
  const bounds = state.mobBounds ?? ARENA_BOUNDS;
  if (terrain === undefined && (destination.x < bounds.minX || destination.x > bounds.maxX ||
      destination.z < bounds.minZ || destination.z > bounds.maxZ)) {
    return fail("Điểm đến ngoài võ trường");
  }
  const distance = distanceBetween(state.position, destination);
  if (distance === 0) return fail("Hãy chọn một điểm đến khác");
  if (distance < Math.max(0, skill.range.min) || (skill.range.max >= 0 && distance > skill.range.max)) {
    return fail("Điểm đến ngoài tầm Khinh công");
  }

  if (!commitSkill(state, skill)) return;
  state.flight = {
    from: { ...state.position },
    to: { ...destination },
    startedAt: state.now,
    endsAt: state.now + (command.baseMoveSpeed === undefined ? skill.actionMs : lightStepTravelMs(distance, command.baseMoveSpeed)),
  };
  appendEvent(state, { kind: "cast", target: "player", skillId: skill.id, label: "Khinh công" });
}

function landAtCurrentTime(state: CombatState) {
  if (!state.flight || state.flight.endsAt > state.now) return;
  setPosition(state, state.flight.to);
  state.flight = null;
  appendEvent(state, { kind: "notice", target: "player", label: "Đã đáp xuống" });
}

type Enemy = "dummy" | MobRecipient;

export function enemiesInRange(state: CombatState, center: ArenaPoint, radius: number, cap = Infinity,
  skill?: CombatSkill, excluded?: Enemy): Enemy[] {
  if (!state.mobs) {
    const position = recipientPosition(state, "dummy");
    return excluded !== "dummy" && position && isHostileTarget(state, "dummy") && (!skill?.npcOnly || !state.practice) &&
      distanceBetween(center, position) <= radius ? ["dummy"] : [];
  }
  const levelLimit = skill?.maximumEnemyLevel ?? Infinity;
  return Object.values(state.mobs).filter(mob => mob.id !== excluded && !mob.fighter?.allied && mob.hp > 0 &&
      mob.level <= levelLimit && insideArenaBounds(state.position, mob.activity))
    .map(mob => ({ id: mob.id, distance: distanceBetween(mob.position, center) }))
    .filter(({ distance }) => distance <= radius)
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, cap)
    .map(({ id }) => id);
}

function skillTargets(state: CombatState, skill: CombatSkill, target: Recipient, ground?: ArenaPoint): Enemy[] {
  if (!skill.area) {
    if (target !== "player" && !isPeerRecipient(target) &&
        (recipientPosition(state, target) || (skill.targetRule === "fallenAlly" && isAlly(state, target)))) return [target];
    return !state.mobs && !state.practice && !skill.targetRule ? ["dummy"] : [];
  }
  const center = skill.area.center === "caster" ? state.position : skill.area.center === "target" ? recipientPosition(state, target) : ground;
  if (!center) return [];
  if (skill.targetRule === "friendly") {
    if (state.mobTurn) return Object.values(state.mobs ?? {}).filter(mob =>
      mob.fighter?.allied && mob.hp > 0 && distanceBetween(center, mob.position) <= skill.area!.radius)
      .sort((a, b) => distanceBetween(center, a.position) - distanceBetween(center, b.position))
      .slice(0, skill.area.targetCap).map(mob => mob.id);
    return state.practice?.role === "ally" && state.practice.hp > 0 &&
      distanceBetween(center, state.practice.position) <= skill.area.radius ? ["dummy"] : [];
  }
  return enemiesInRange(state, center, skill.area.radius, skill.area.targetCap, skill);
}

function effectRecipient(target: Recipient) {
  return target === "player" ? "player" : "dummy";
}

function applyAreaEffects(state: CombatState, catalog: CombatCatalog, effects: CombatEffect[], skillId: number,
  enemies: Enemy[], draw: () => number, checkHit: boolean, modifiers?: SkillEffectModifiers) {
  applyEffects(state, catalog, effects.filter(effect => effect.recipient === "player"), skillId, draw, checkHit, modifiers);
  const enemyEffects = effects.filter(effect => effect.recipient === "dummy");
  for (const enemy of enemies) applyEffects(state, catalog, enemyEffects, skillId, draw, checkHit, modifiers, enemy);
}

function peerSupportEffects(effects: readonly CombatEffect[]): CombatEffect[] {
  return effects.filter(effect => {
    switch (effect.kind) {
      case "status": return effect.status.kind === "buff";
      case "heal": return effect.amount > 0;
      case "revive": return effect.revival.hpPercent > 0;
      case "cleanse": return true;
      default: return false;
    }
  }).map(effect => ({ ...effect, recipient: "player" }));
}

function applyPeerSupport(state: CombatState, catalog: CombatCatalog, support: PeerSupport, draw: () => number) {
  const effects = peerSupportEffects(support.effects).filter(effect => state.player.hp > 0 || effect.kind === "revive");
  if (effects.length) applyEffects(state, catalog, effects, support.skillId, draw, false, undefined, "dummy", support.masteryLevel);
}

function applySkillEffects(state: CombatState, catalog: CombatCatalog, skill: CombatSkill, target: Recipient,
  effects: CombatEffect[], draw: () => number, ground?: ArenaPoint, modifiers?: SkillEffectModifiers) {
  if (isPeerRecipient(target)) {
    const peer = state.peers?.[target];
    if (!state.unreadSupport || !peer || peer.challenging || !directsPeerSupport(skill)) return;
    const support = peerSupportEffects(skill.friendlyEffects ?? effects);
    if (support.length) state.unreadSupport.push({ target, skillId: skill.id, masteryLevel: state.player.proficiency.masteryLevel, effects: support });
    return;
  }
  const enemies = skillTargets(state, skill, target, ground);
  if (skill.targetRule === "friendly" || (skill.targetRule === "living" && (target === "player" || isAlly(state, target)))) {
    const supportEffects = skill.friendlyEffects ?? effects;
    if (target === "player") applyEffects(state, catalog, supportEffects, skill.id, draw, true, modifiers);
    if (enemies.length) {
      const directed = supportEffects.map(effect => ({
        ...effect, recipient: "dummy" as const,
        ...(state.mobTurn && effect.kind === "status" && effect.status.tickEffects && { status: {
          ...effect.status, tickEffects: effect.status.tickEffects.map(tick => ({ ...tick, recipient: "dummy" as const })),
        } }),
      }));
      for (const ally of enemies) applyEffects(state, catalog, directed, skill.id, draw, true, modifiers, ally);
    }
    return;
  }
  if (state.mobs && skill.area) {
    applyAreaEffects(state, catalog, effects, skill.id, enemies, draw, true, modifiers);
    return;
  }
  const eligible = enemies.length ? effects : effects.filter(effect => effect.recipient === "player");
  applyEffects(state, catalog, eligible, skill.id, draw, true, modifiers, enemies[0]);
}

function triggerTrap(state: CombatState, catalog: CombatCatalog, trap: ActiveTrap, draw: () => number) {
  if (trap.opponentMastery !== undefined) {
    if (state.player.hp > 0) {
      applyEffects(state, catalog, trap.effects.map(effect => ({ ...effect, recipient: "player" })), trap.skillId, draw, false);
    }
    return;
  }
  const enemies = enemiesInRange(state, trap.position, trap.placement.effectRadius, trap.placement.targetCap);
  if (enemies.length) applyAreaEffects(state, catalog, trap.effects, trap.skillId, enemies, draw, false);
}

function canPlaceTrap(state: CombatState, rule: TrapPlacement, now: number) {
  const active = state.traps.filter(trap => trap.opponentMastery === undefined && trap.expiresAt > now);
  return active.length < 8 && active.filter(trap => trap.placement.subtype === rule.subtype).length < rule.limit;
}

export function isTrapVisible(state: CombatState, trap: ActiveTrap) {
  const mastery = trap.opponentMastery;
  return mastery === undefined || state.statuses.player.some(({ status }) =>
    Math.min(status.trapDetection ?? 0, state.player.proficiency.masteryLevel) > mastery);
}

function addTrap(state: CombatState, rule: TrapPlacement, skillId: number) {
  if (!canPlaceTrap(state, rule, state.now)) return;
  const trap = placeTrap(rule, state.nextId++, skillId, state.position, state.now, state.statuses.player);
  state.traps.push(trap);
  appendEvent(state, { kind: "notice", skillId, ground: trap.position, label: "Đã đặt bẫy" });
}

function releaseTrapSkill(state: CombatState, catalog: CombatCatalog, skill: CombatSkill, draw: () => number) {
  const rule = skill.trap;
  if (!rule) return;
  if (rule.kind === "place") {
    addTrap(state, rule, skill.id);
  } else {
    state.traps = state.traps.filter(trap => {
      if (!canDetonateTrap(trap, rule, state.position)) return true;
      triggerTrap(state, catalog, trap, draw);
      return false;
    });
  }
}

function releaseEffects(skill: CombatSkill, modifiers?: SkillEffectModifiers) {
  const combo = skill.combo;
  if (!combo) return skill.effects;
  const segment = Math.min(combo.effects.length, modifiers?.comboSegments ?? 0);
  const effect = segment > 0 ? combo.effects[segment - 1] : combo.withoutSegment;
  return effect ? [effect, ...skill.effects] : skill.effects;
}

function impactDelay(state: CombatState, skill: CombatSkill, recipient: Recipient) {
  const position = recipientPosition(state, recipient);
  const distance = position ? distanceBetween(state.position, position) : 0;
  return skill.range.max > 0 ? Math.round(distance * skill.delayMs / skill.range.max) : skill.delayMs;
}

function releaseSkill(
  state: CombatState, catalog: CombatCatalog, skill: CombatSkill, target: Recipient,
  draw: () => number, ground?: ArenaPoint, castId = state.nextId++,
) {
  const modifiers = captureSkillEffectModifiers(state, skill);
  if (!commitSkill(state, skill)) return;
  if (skill.startsCombat) recordCombatActivity(state);
  if (skill.teleport && ground) setPosition(state, { x: ground.x, z: ground.z });
  const minimumTravel = state.mobTurn?.tuning.minimumProjectileTravelMs;
  const homing = target !== "player" && skill.delayMs > 0 && (skill.presentation?.projectileId ?? -1) > 0 &&
    (minimumTravel !== undefined || getDefaultAttackSkill(catalog.schools.find(school => school.id === state.schoolId))?.id === skill.id);
  const hitAt = homing ? state.now + Math.max(minimumTravel ?? 0, impactDelay(state, skill, target)) : undefined;
  appendEvent(state, { kind: "cast", phase: "release", castId, target, ...(ground && { ground }),
    ...(hitAt !== undefined && { hitAt }), skillId: skill.id, label: "Phát " + skill.name });
  state.cast = null;
  if (skill.id === MOUNT_SKILL.id) {
    state.mounted = true;
    return;
  }
  if (skill.trap) {
    releaseTrapSkill(state, catalog, skill, draw);
    return;
  }
  const effects = releaseEffects(skill, modifiers);
  if (skill.delayMs <= 0) {
    applySkillEffects(state, catalog, skill, target, effects, draw, ground, modifiers);
    return;
  }

  for (const recipient of ["player", ...skillTargets(state, skill, target, ground)] as const) {
    const recipientEffects = effects.filter(effect => effect.recipient === effectRecipient(recipient));
    if (!recipientEffects.length) continue;
    // RegisterImpactEvent applies ModifyDelayTimeForEachTarget before queuing the committed impact.
    const dueAt = recipient === target && hitAt !== undefined ? hitAt : state.now + impactDelay(state, skill, recipient);
    if (dueAt > state.now) state.pendingHits.push({ skillId: skill.id, dueAt, recipient, ...(modifiers && { modifiers }) });
    else applyEffects(state, catalog, recipientEffects, skill.id, draw, true, modifiers, recipient);
  }
  // Logic 81 registers the impact at the original distance, then charges the caster to the target.
  if (!skill.approach || !combatAllowsMovement(state)) return;
  const destination = recipientPosition(state, target);
  if (!destination) return;
  const origin = state.position;
  const distance = distanceBetween(origin, destination);
  if (distance <= APPROACH_STOP_DISTANCE) return;
  const progress = 1 - APPROACH_STOP_DISTANCE / distance;
  setPosition(state, { x: origin.x + (destination.x - origin.x) * progress, z: origin.z + (destination.z - origin.z) * progress });
  appendEvent(state, { kind: "relocate", target: "player", ground: state.position, respectTerrain: true,
    label: "Lao tới mục tiêu", skillId: skill.id });
}

function startSkill(state: CombatState, catalog: CombatCatalog,
  { skillId, ground }: Omit<Extract<CombatCommand, { type: "cast" }>, "type">, draw: () => number,
  skill = findCombatSkill(catalog, state.schoolId, skillId)) {
  const fail = (label: string) => appendEvent(state, { kind: "blocked", label, skillId });

  if (!skill) return fail("Chưa học kỹ năng");
  const target = skillRecipient(state, skill);
  const point = skillTargetsGround(skill) && ground ? { ...ground } : undefined;
  const blocked = startSkillBlocker(state, skill, target, state.now, false, point);
  if (blocked) return fail(blocked);

  const chargeMs = skillModifiers(state, skill.id).reduce((duration, modifier) =>
    Math.max(0, Math.trunc(duration * (100 + modifier.chargePercent) / 100)), skill.chargeMs);
  if (chargeMs > 0) {
    if (skill.startsCombat) recordCombatActivity(state);
    state.cast = {
      id: state.nextId++, skillId, phase: "charge", target, ...(point && { ground: point }), startedAt: state.now,
      endsAt: state.now + chargeMs, totalMs: chargeMs, baseDurationMs: chargeMs, nextTickAt: null,
    };
    appendEvent(state, { kind: "cast", phase: "charge", castId: state.cast.id, target, skillId, label: "Tụ khí · " + skill.name });
  } else if (skill.channelMs > 0) {
    const modifiers = captureSkillEffectModifiers(state, skill);
    const duration = channelDuration(state, skill, "player");
    if (!commitSkill(state, skill)) return;
    if (skill.startsCombat) recordCombatActivity(state);
    state.cast = {
      id: state.nextId++, skillId, phase: "channel", target, ...(point && { ground: point }), startedAt: state.now,
      ...(modifiers && { modifiers }),
      endsAt: state.now + duration, totalMs: duration, baseDurationMs: duration,
      nextTickAt: skill.intervalMs > 0 ? state.now + skill.intervalMs : null,
    };
    appendEvent(state, { kind: "cast", phase: "channel", castId: state.cast.id, target, skillId, label: "Dẫn chiêu · " + skill.name });
    applySkillEffects(state, catalog, skill, target, skill.effects, draw, point, modifiers);
  } else {
    releaseSkill(state, catalog, skill, target, draw, point);
  }
}

function disturb(state: CombatState, skill: CombatSkill, draw: () => number) {
  const cast = state.cast;
  if (!cast ||
      state.statuses.player.some(({ status }) => status.ignoreDisturbance)) return;
  const rules = skill.disturbance;
  if (rules.chancePercent <= 0 || rules.fraction <= 0 ||
      (rules.chancePercent < 100 && draw() * 100 >= rules.chancePercent)) return;

  const base = cast.baseDurationMs ?? (cast.phase === "charge" ? skill.chargeMs : skill.channelMs);
  const variance = rules.variancePercent > 0 ? (2 * draw() - 1) * rules.variancePercent / 100 : 0;
  const adjusted = Math.round(base * rules.fraction * (1 + variance));
  const remaining = cast.endsAt - state.now;
  const next = cast.phase === "charge"
    ? Math.min(base, remaining + adjusted)
    : Math.max(0, remaining - Math.min(skill.intervalMs || adjusted, adjusted));

  if (next <= 0) {
    stopCast(state, "Nhiễu kết thúc dẫn chiêu");
  } else if (next !== remaining) {
    cast.endsAt = state.now + next;
    cast.totalMs = cast.endsAt - cast.startedAt;
    appendEvent(state, { kind: "notice", skillId: skill.id, label: "Bị nhiễu khi thi triển" });
  }
}

function tracksStatusExpiry(state: CombatState, recipient: Recipient, status: AppliedStatus) {
  // The player clock can expire mob debuffs after the caster disengages. Burst effects expire in the caster's view.
  return status.source === state.mobTurn?.id || (!state.mobTurn && recipient === "player" && !status.status.burst);
}

function expireAtCurrentTime(state: CombatState, catalog: CombatCatalog, draw: () => number) {
  if (state.practice?.channel && state.practice.channel.endsAt <= state.now) state.practice.channel = undefined;
  for (const recipient of statusRecipients(state)) {
    const expired = statusList(state, recipient).filter(instance =>
      tracksStatusExpiry(state, recipient, instance) && !activeStatus(instance, state.now));
    if (!expired.length) continue;
    removeStatuses(state, recipient, instance => expired.includes(instance), "Hết");
    const position = recipientPosition(state, recipient);
    if (recipient !== "player" && !isPeerRecipient(recipient) && position) {
      burstOnStatusEnd(state, catalog, recipient, position, expired, "expiry", draw);
    }
  }
}

export function nextCombatDeadline(state: CombatState) {
  const cast = state.cast;
  let deadline = state.flight?.endsAt ?? Infinity;
  deadline = Math.min(deadline, state.practice?.channel?.endsAt ?? Infinity);
  if (cast) deadline = Math.min(deadline, cast.endsAt, cast.nextTickAt ?? Infinity);
  for (const hit of state.pendingHits) deadline = Math.min(deadline, hit.dueAt);
  for (const trap of state.traps) deadline = Math.min(deadline, trap.expiresAt, trap.nextCheckAt);
  for (const recipient of statusRecipients(state)) {
    for (const status of state.statuses[recipient]) {
      if (tracksStatusExpiry(state, recipient, status)) deadline = Math.min(deadline, status.expiresAt ?? Infinity);
      if (status.source === state.mobTurn?.id) deadline = Math.min(deadline, status.nextTickAt ?? Infinity);
    }
  }
  return deadline;
}

function moveDisorientedPractice(state: CombatState, now: number, draw: () => number) {
  const practice = state.practice;
  const statuses = statusList(state, "dummy");
  const active = statuses.find(({ status }) => status.disoriented);
  if (!practice || practice.hp <= 0 || !active || statuses.some(({ status }) => status.moveLocked && !status.disoriented)) return;
  const speedPercent = statuses.reduce((total, { status }) => total + (status.movementSpeedPercent ?? 0), 100);
  if (speedPercent <= 0) return;
  let time = state.now;
  const origin = active.wander?.origin ?? practice.position;
  let route = active.wander;
  while (time < now) {
    if (!route || route.changesAt <= time) {
      route = { origin, destination: blindWalkDestination(origin, draw), changesAt: time + BLIND_TURN_MS };
    }
    const until = Math.min(now, route.changesAt);
    const distance = distanceBetween(practice.position, route.destination);
    const fraction = distance > 0 ? Math.min(1, (until - time) * 0.0015 * speedPercent / 100 / distance) : 1;
    practice.position = {
      x: practice.position.x + (route.destination.x - practice.position.x) * fraction,
      z: practice.position.z + (route.destination.z - practice.position.z) * fraction,
    };
    time = until;
  }
  active.wander = route;
  refreshDistance(state);
}

function resolvePendingHits(state: CombatState, catalog: CombatCatalog, draw: () => number) {
  if (!state.pendingHits.some(hit => hit.dueAt <= state.now)) return;
  const school = catalog.schools.find(entry => entry.id === state.schoolId);
  state.pendingHits = state.pendingHits.filter(hit => {
    if (hit.dueAt > state.now) return true;
    const skill = school?.skills.find(entry => entry.id === hit.skillId);
    if (skill) applyEffects(state, catalog, releaseEffects(skill, hit.modifiers).filter(effect => effect.recipient === effectRecipient(hit.recipient)),
      skill.id, draw, true, hit.modifiers, hit.recipient);
    return false;
  });
}

function advance(
  state: CombatState, catalog: CombatCatalog, now: number, inclusive: boolean, draw: () => number,
) {
  let deadline = nextCombatDeadline(state);
  while (deadline < now || (inclusive && deadline === now)) {
    const time = Math.max(state.now, deadline);
    moveDisorientedPractice(state, time, draw);
    state.now = time;
    expireAtCurrentTime(state, catalog, draw);
    landAtCurrentTime(state);
    if (state.cast?.phase === "channel" && state.cast.endsAt <= state.now) stopCast(state);
    for (const recipient of statusRecipients(state)) {
      for (const instance of [...statusList(state, recipient)]) {
        if (instance.source !== state.mobTurn?.id || instance.nextTickAt === null || instance.nextTickAt > state.now ||
            !state.statuses[recipient]?.includes(instance)) continue;
        const interval = instance.status.intervalMs ?? 0;
        instance.nextTickAt = interval > 0 ? state.now + interval : null;
        const { tickEffects, tickArea } = instance.status;
        if (!tickEffects) continue;
        if (tickArea && instance.skillId !== undefined) {
          const targets = enemiesInRange(state, state.position, tickArea.radius, tickArea.targetCap);
          applyAreaEffects(state, catalog, tickEffects, instance.skillId, targets, draw, true);
        } else {
          applyEffects(state, catalog, tickEffects, instance.skillId, draw, false, undefined,
            instance.target ?? (recipient === "player" ? "dummy" : recipient));
        }
      }
    }

    resolvePendingHits(state, catalog, draw);
    state.traps = state.traps.flatMap(trap => {
      const { triggers, next } = stepTrap(trap, state.now,
        (currentTrap, radius) => currentTrap.opponentMastery === undefined
          ? enemiesInRange(state, currentTrap.position, radius, 1).length > 0
          : state.player.hp > 0 && distanceBetween(state.position, currentTrap.position) <= radius);
      if (triggers) triggerTrap(state, catalog, trap, draw);
      return next ? [next] : [];
    });
    const cast = state.cast;
    if (cast) {
      const skill = activeCastSkill(state, catalog);
      if (!skill) {
        stopCast(state);
      } else if (cast.endsAt <= state.now) {
        if (cast.phase === "charge") {
          const blocker = blockedReason(state, skill, cast.target, state.now, cast.ground);
          if (blocker) stopCast(state, blocker);
          else releaseSkill(state, catalog, skill, cast.target, draw, cast.ground, cast.id);
        } else {
          stopCast(state);
        }
      } else if (cast.nextTickAt !== null && cast.nextTickAt <= state.now) {
        cast.nextTickAt = state.now + skill.intervalMs;
        applySkillEffects(state, catalog, skill, cast.target, skill.tickEffects, draw, cast.ground, cast.modifiers);
      }
    }
    deadline = nextCombatDeadline(state);
  }
  moveDisorientedPractice(state, now, draw);
  state.now = now;
}

/** Keeps the lasting effects of worn items on the player without touching those already there. */
function wearAuras(state: CombatState) {
  const auras = new Map((state.player.equipmentEffects ?? []).flatMap(itemId => {
    const aura = EQUIPMENT_EFFECTS[itemId]?.aura;
    return aura ? [[aura.id, aura] as const] : [];
  }));
  const kept = state.statuses.player.filter(({ status }) => !EQUIPMENT_AURA_IDS.has(status.id) || auras.delete(status.id));
  state.statuses.player = [...kept, ...Array.from(auras.values(), (status): AppliedStatus => ({
    instanceId: state.nextId++, status, appliedAt: state.now, expiresAt: null, nextTickAt: null,
  }))];
}

function syncEquipment(state: CombatState, command: Extract<CombatCommand, { type: "syncEquipment" }>) {
  const { player } = state;
  const { resources } = command;
  player.armed = command.armed;
  player.stats = copyStats(command.stats);
  if (command.equipmentEffects?.length) player.equipmentEffects = command.equipmentEffects;
  else delete player.equipmentEffects;
  wearAuras(state);
  if (command.proficiency && Number.isFinite(command.proficiency.masteryLevel) && Number.isFinite(command.proficiency.trainingScore)) {
    player.proficiency = {
      masteryLevel: Math.max(0, Math.trunc(command.proficiency.masteryLevel)),
      trainingScore: Math.max(0, Math.trunc(command.proficiency.trainingScore)),
    };
  }
  if (!resources) return;

  for (const [current, cap, minimum] of RESOURCE_FIELDS) {
    const nextCap = resources[cap];
    const nextCurrent = resources[current];
    if (nextCap !== undefined && Number.isFinite(nextCap)) state.baseResourceLimits[current] = Math.max(minimum, nextCap);
    if (nextCurrent !== undefined && Number.isFinite(nextCurrent)) player[current] = Math.max(0, nextCurrent);
  }
  updateResourceLimits(state);
  if (player.hp === 0) stopForDeath(state);
}

function leaveScene(state: CombatState) {
  stopCast(state);
  delete state.combatUntil;
  removeStatuses(state, "player", instance => instance.source !== undefined, "Hết");
  state.pendingHits = [];
  state.traps = [];
  state.flight = null;
  state.statuses = { player: state.statuses.player, dummy: [] };
  state.practice = undefined;
  state.mobs = undefined;
  state.peers = undefined;
  state.mobBounds = undefined;
  selectTarget(state, null);
}

function setPracticeTarget(state: CombatState, role: Extract<CombatCommand, { type: "setPracticeTarget" }>["role"]) {
  if (state.mobs) return;
  if (state.cast?.target === "dummy") stopCast(state, "Đổi mục tiêu tập");
  state.statuses.dummy = [];
  state.pendingHits = state.pendingHits.filter(hit => hit.recipient !== "dummy");
  state.traps = state.traps.filter(trap => trap.opponentMastery === undefined);
  state.practice = role === undefined ? undefined : {
    role, position: { ...DUMMY_POSITION }, hp: role === "ally" ? 0 : DEFAULT_HP, maxHp: DEFAULT_HP,
    mp: role === "ally" ? 0 : DEFAULT_MP, maxMp: DEFAULT_MP, rage: role === "ally" ? 0 : 1_000, maxRage: 1_000,
    proficiency: DEFAULT_PROFICIENCY,
  };
  selectTarget(state, "dummy");
}

function startPracticeAction(state: CombatState, catalog: CombatCatalog,
  action: Extract<CombatCommand, { type: "practiceAction" }>["action"]) {
  const target = state.practice;
  if (target?.role !== "opponent" || target.hp <= 0 || state.selectedTarget !== "dummy" ||
      statusList(state, "dummy").some(({ status }) => status.blocksSkillUse || status.actionLocks?.length)) return;
  if (action === "channel" && !target.channel) {
    const skill = catalog.schools.find(school => school.id === 6)?.skills.find(entry => entry.id === 462);
    if (!skill?.channelMs) return;
    const totalMs = channelDuration(state, skill, "dummy");
    target.channel = { skillId: skill.id, startedAt: state.now, totalMs, endsAt: state.now + totalMs };
    consumeSkillModifiers(state, "dummy", skill.id);
    appendEvent(state, { kind: "notice", target: "dummy", label: "Đối thủ dẫn chiêu" });
  } else if (action === "trap" && !state.traps.some(trap => trap.opponentMastery !== undefined)) {
    const skill = catalog.schools.find(school => school.id === 8)?.skills.find(entry => entry.id === 522);
    if (skill?.trap?.kind !== "place") return;
    const trap = placeTrap(skill.trap, state.nextId++, skill.id, target.position, state.now, []);
    state.traps.push({ ...trap, opponentMastery: 150 });
    appendEvent(state, { kind: "notice", target: "dummy", label: "Đối thủ đặt bẫy" });
  }
}

function syncMobs(state: CombatState, { mobs, bounds }: Extract<CombatCommand, { type: "syncMobs" }>) {
  if (!mobs) return;
  const previous = state.mobs;
  state.mobs = {};
  state.mobBounds = bounds ?? state.mobBounds;
  for (const mob of mobs) {
    if (!isMobRecipient(mob.id) || !isArenaPoint(mob.position) || !Number.isFinite(mob.hp) ||
      !Number.isFinite(mob.maxHp) || mob.maxHp <= 0) continue;
    const previousHp = mob.authoritativeHealth ? Infinity : previous?.[mob.id]?.hp ?? Infinity;
    const hp = Math.max(0, Math.min(mob.hp, mob.maxHp, previousHp));
    state.mobs[mob.id] = { ...mob, hp, position: { ...mob.position } };
  }
  for (const recipient of statusRecipients(state)) {
    if (isMobRecipient(recipient) && !recipientPosition(state, recipient)) delete state.statuses[recipient];
  }
  if (mobs.some(mob => mob.returning)) {
    removeStatuses(state, "player", ({ source }) => !!source && state.mobs?.[source]?.returning === true, "Hết");
  }
  if (state.cast && isMobRecipient(state.cast.target) && !recipientPosition(state, state.cast.target)) stopCast(state);
  selectTarget(state, state.selectedTarget);
}

function syncPeers(state: CombatState, peers: Extract<CombatCommand, { type: "syncPeers" }>["peers"]) {
  const visible: NonNullable<CombatState["peers"]> = {};
  for (const peer of peers) {
    if (isPeerRecipient(peer.id) && isArenaPoint(peer.position)) visible[peer.id] = { ...peer, position: { ...peer.position } };
  }
  state.peers = visible;
  const target = state.cast?.target;
  if (isPeerRecipient(target)) {
    const peer = visible[target];
    if (!peer) stopCast(state, "Mục tiêu không còn khả dụng");
    else if (peer.challenging) stopCast(state, PEER_CHALLENGING);
  }
  if (isPeerRecipient(state.selectedTarget)) selectTarget(state, state.selectedTarget);
}

function cloneState(state: CombatState): CombatState {
  return {
    ...state,
    player: { ...state.player },
    practice: state.practice && { ...state.practice },
    baseResourceLimits: { ...state.baseResourceLimits },
    mobs: state.mobs && Object.fromEntries(Object.entries(state.mobs).map(([id, mob]) =>
      [id, mob.fighter ? { ...mob, fighter: { ...mob.fighter } } : mob])) as CombatState["mobs"],
    statuses: Object.fromEntries(Object.entries(state.statuses).map(([recipient, instances]) =>
      [recipient, instances.map(instance => ({ ...instance }))])) as CombatState["statuses"],
    cooldowns: { ...state.cooldowns },
    cast: state.cast ? { ...state.cast } : null,
    pendingHits: [...state.pendingHits],
    traps: [...state.traps],
    events: [...state.events],
    ...(state.unreadEvents && { unreadEvents: [...state.unreadEvents] }),
    ...(state.unreadSupport && { unreadSupport: [...state.unreadSupport] }),
  };
}

export type MobCombatActions = Pick<CombatState, "now" | "flight" | "cooldowns" | "recoveryUntil" | "cast" |
  "pendingHits" | "traps" | "comboPoints"> & { observedEventId: number; evadingUntil?: number };

export type MobCombatDecision =
  | { type: "cast"; skill: CombatSkill; target?: Recipient; ground?: GroundTarget }
  | { type: "walk"; destination: ArenaPoint; disoriented?: boolean }
  | { type: "leap"; destination: ArenaPoint; evade?: boolean }
  | Extract<CombatCommand, { type: "useRecovery" }>;

export function canMobCast(state: CombatState, skill: CombatSkill, target: Recipient | null = null, ground?: GroundTarget) {
  return canStartSkill({ ...state, selectedTarget: target }, skill, state.now, ground);
}

export function canMobLeap(state: CombatState, skill: CombatSkill) {
  return combatAllowsMovement(state) && !state.cast && state.recoveryUntil <= state.now &&
    !blockedReason(state, skill, "player");
}

type MobTurnOptions = {
  tuning: MobCombatTuning;
  controlUntil: number;
  challengerLevel: number;
  opening?: readonly CombatStatus[];
  decide: (view: CombatState) => MobCombatDecision | undefined;
  traceLanding: (from: ArenaPoint, to: ArenaPoint) => ArenaPoint | undefined;
};

// Give the NPC the same cast, projectile, trap and status processing as a player. The view
// is temporary. Health, effects and positions are merged back into the shared encounter.
export function runMobTurn(previous: CombatState, id: MobRecipient, actions: MobCombatActions | undefined,
  catalog: CombatCatalog, options: MobTurnOptions) {
  const state = cloneState(previous);
  const mob = state.mobs?.[id];
  const fighter = mob?.fighter;
  if (!mob || !fighter || !state.mobs) return { state: previous, actions, controlUntil: options.controlUntil };

  function fromWorld(target: Recipient): Recipient {
    if (target === id) return "player";
    return target === "player" ? MOB_COMBAT_PLAYER : target;
  }
  function toWorld(target: Recipient): Recipient {
    if (target === "player") return id;
    return target === MOB_COMBAT_PLAYER ? "player" : target;
  }
  function mapStatuses(list: AppliedStatus[], map: (target: Recipient) => Recipient) {
    return list.map(status => status.target ? { ...status, target: map(status.target) } : status);
  }

  const { player } = state;
  const challenger: CombatMobTarget = {
    id: MOB_COMBAT_PLAYER, name: "", level: options.challengerLevel, hp: player.hp, maxHp: state.baseResourceLimits.hp,
    position: state.position, stats: player.stats, fighter: { schoolId: state.schoolId, mp: player.mp, maxMp: player.maxMp,
      rage: player.rage, maxRage: player.maxRage, proficiency: player.proficiency, baseLimits: state.baseResourceLimits },
  };
  const allies = Object.values(state.mobs).filter(other => other.id !== id && other.fighter);
  const view: CombatState = {
    ...createCombatState(actions?.now ?? state.now),
    ...actions, cast: actions?.cast ? { ...actions.cast } : null,
    cooldowns: { ...actions?.cooldowns }, position: mob.position, schoolId: fighter.schoolId,
    mobs: { [MOB_COMBAT_PLAYER]: challenger }, mobBounds: state.mobBounds,
    player: { hp: mob.hp, maxHp: combatMobMaxHp(state, id), mp: fighter.mp, maxMp: fighter.maxMp, rage: fighter.rage,
      maxRage: fighter.maxRage, proficiency: fighter.proficiency, stats: mob.stats, armed: true },
    baseResourceLimits: fighter.baseLimits,
    nextId: state.nextId, randomSeed: state.randomSeed,
    ...(state.unreadEvents && { unreadEvents: [] }),
    mobTurn: { id, tuning: options.tuning, controlUntil: options.controlUntil },
  };
  for (const other of allies) view.mobs![other.id] = { ...other, fighter: { ...other.fighter!, allied: true } };
  for (const recipient of statusRecipients(state)) {
    view.statuses[fromWorld(recipient)] = mapStatuses(statusList(state, recipient), fromWorld);
  }

  const draw = combatRandom(view);
  if (view.player.hp <= 0) {
    stopCast(view);
    view.flight = null;
    view.pendingHits = [];
    view.traps = [];
  }
  const casting = findCombatSkill(catalog, view.schoolId, view.cast?.skillId);
  if (casting && skillLocked(view, casting)) stopCast(view, "Bị khống chế khi đang thi triển");
  if (casting && view.cast && state.events.some(event => event.id > (actions?.observedEventId ?? 0) &&
      event.target === id && event.source !== id && event.kind === "damage")) {
    disturb(view, casting, draw);
  }
  advance(view, catalog, state.now, true, draw);

  if (options.opening) {
    for (const status of options.opening) grantStatus(view, "player", status, undefined);
    view.player.hp = view.player.maxHp;
    view.player.mp = view.player.maxMp;
  }
  let evadingUntil = actions?.evadingUntil;
  const decision = view.player.hp > 0 && view.mobs![MOB_COMBAT_PLAYER].hp > 0 ? options.decide(view) : undefined;
  if (decision?.type === "cast") {
    selectTarget(view, decision.target ?? null);
    startSkill(view, catalog, { skillId: decision.skill.id, ground: decision.ground }, draw);
  } else if (decision?.type === "useRecovery") {
    useRecoveryItem(view, decision);
  } else if (decision?.type === "leap") {
    startLightStep(view, catalog, { type: "lightStep", destination: decision.destination, terrain: "walkable" });
    if (decision.evade && view.flight) evadingUntil = view.flight.endsAt;
  } else if (decision?.type === "walk" && !view.flight && !view.cast &&
      (combatAllowsMovement(view) || (decision.disoriented && view.statuses.player.every(
        ({ status }) => !status.moveLocked || status.disoriented)))) {
    setPosition(view, decision.destination);
    removeStatuses(view, "player", ({ status }) => status.breakOnMove === true, "Phá");
  }
  const relocation = view.events.findLast(event => event.kind === "relocate" && event.target === "player");
  if (relocation?.respectTerrain && relocation.ground) {
    setPosition(view, options.traceLanding(mob.position, relocation.ground) ?? mob.position);
  }

  let position = view.position;
  if (view.flight) {
    const { from, to, startedAt, endsAt } = view.flight;
    const progress = Math.max(0, Math.min(1, (view.now - startedAt) / (endsAt - startedAt)));
    position = { x: from.x + (to.x - from.x) * progress, z: from.z + (to.z - from.z) * progress };
  }
  state.mobs[id] = { ...mob, hp: view.player.hp, position, fighter: {
    ...fighter, mp: view.player.mp, maxMp: view.player.maxMp, rage: view.player.rage,
    maxRage: view.player.maxRage, evadingUntil: view.flight ? evadingUntil : undefined,
  } };
  for (const other of allies) {
    const updated = view.mobs![other.id];
    state.mobs[other.id] = { ...updated, fighter: { ...updated.fighter!, allied: undefined } };
  }
  state.statuses = Object.fromEntries(statusRecipients(view).map(recipient =>
    [toWorld(recipient), mapStatuses(statusList(view, recipient), toWorld)])) as CombatState["statuses"];
  const challengerAfter = view.mobs![MOB_COMBAT_PLAYER];
  player.hp = challengerAfter.hp;
  player.mp = challengerAfter.fighter!.mp;
  player.rage = challengerAfter.fighter!.rage;
  updateResourceLimits(state);
  state.nextId = view.nextId;
  state.randomSeed = view.randomSeed;
  const events = (view.unreadEvents ?? view.events).map(event => ({
    ...event, source: id, target: event.target && toWorld(event.target),
  }));
  state.events = [...state.events, ...events].slice(-MAX_EVENTS);
  state.unreadEvents?.push(...events);
  const damage = events.findLast(event => event.target === "player" && event.kind === "damage" && (event.amount ?? 0) > 0);
  if (damage) recordCombatActivity(state, damage.at);
  const ownCast = activeCastSkill(state, catalog);
  const respond = combatRandom(state);
  if (player.hp <= 0) stopForDeath(state);
  else if (ownCast && skillLocked(state, ownCast)) stopCast(state, "Bị khống chế khi đang thi triển");
  else if (ownCast && events.some(event => event.kind === "damage" && event.target === "player")) disturb(state, ownCast, respond);
  selectTarget(state, state.selectedTarget);

  return {
    state, controlUntil: view.mobTurn!.controlUntil,
    actions: { now: view.now, flight: view.flight, cooldowns: view.cooldowns, recoveryUntil: view.recoveryUntil,
      cast: view.cast, pendingHits: view.pendingHits, traps: view.traps, comboPoints: view.comboPoints,
      observedEventId: view.nextId - 1, evadingUntil },
  };
}

export type DuelOpponent = { id: DuelRecipient; name: string; level: number; portraitUrl?: string; state: CombatState };

// Translate the owner's effects into the opponent's view. IDs change sign, so the two sequences never collide.
function crossStatuses(list: readonly AppliedStatus[], owner: DuelRecipient, viewer: DuelRecipient): AppliedStatus[] {
  return list.map(instance => ({
    ...instance, instanceId: -instance.instanceId,
    castId: instance.castId === undefined ? undefined : -instance.castId,
    source: instance.source === undefined ? owner : instance.source === viewer ? undefined : instance.source,
    ...(instance.target && { target: instance.target === "player" ? owner : instance.target === viewer ? "player" as const : instance.target }),
  }));
}

export function combatPosition({ flight, position }: CombatState, now: number): ArenaPoint {
  if (!flight) return position;
  const progress = Math.max(0, Math.min(1, (now - flight.startedAt) / (flight.endsAt - flight.startedAt)));
  return { x: flight.from.x + (flight.to.x - flight.from.x) * progress, z: flight.from.z + (flight.to.z - flight.from.z) * progress };
}

// Each duelist keeps a separate combat state. Refresh the opponent's stand-in before a turn, then
// hand the result back with pushDuelOpponent before the other world can run.
export function pullDuelOpponent(previous: CombatState, self: DuelRecipient, opponent: DuelOpponent): CombatState {
  const state = cloneState(previous);
  const { id, name, level, portraitUrl, state: other } = opponent;
  const { player } = other;
  state.mobs = { [id]: {
    id, name, level, portraitUrl, authoritativeHealth: true, hp: player.hp, maxHp: other.baseResourceLimits.hp,
    position: { ...combatPosition(other, state.now) }, stats: player.stats,
    fighter: { schoolId: other.schoolId, mp: player.mp, maxMp: player.maxMp, rage: player.rage, maxRage: player.maxRage,
      proficiency: player.proficiency, baseLimits: other.baseResourceLimits },
  } };
  state.statuses = { player: state.statuses.player, dummy: [], [id]: crossStatuses(other.statuses.player, id, self) };
  if (player.hp <= 0 && state.cast?.target === id) stopCast(state);
  selectTarget(state, state.selectedTarget);
  return state;
}

// Every rival's list is translated once per change. Only entries that name the viewer need a private copy.
const crossedLists = new WeakMap<readonly AppliedStatus[], AppliedStatus[]>();

function rivalStatuses(list: AppliedStatus[], owner: DuelRecipient, viewer: DuelRecipient) {
  let shared = crossedLists.get(list);
  if (!shared) crossedLists.set(list, shared = crossStatuses(list, owner, "mob:duel:"));
  if (!list.some(entry => entry.source === viewer || entry.target === viewer)) return shared;
  return shared.map((entry, index) => list[index].source === viewer || list[index].target === viewer
    ? crossStatuses([list[index]], owner, viewer)[0] : entry);
}

/** Refresh the stand-ins of every rival in reach. Other mobs of the scene keep their place. */
export function pullRivals(previous: CombatState, self: DuelRecipient, rivals: readonly DuelOpponent[]): CombatState {
  const mobs: NonNullable<CombatState["mobs"]> = {};
  const statuses: CombatState["statuses"] = { player: previous.statuses.player, dummy: previous.statuses.dummy ?? [] };
  for (const [id, mob] of Object.entries(previous.mobs ?? {})) {
    if (isDuelRecipient(id)) continue;
    mobs[mob.id] = mob;
    if (previous.statuses[mob.id]) statuses[mob.id] = previous.statuses[mob.id];
  }
  for (const { id, name, level, portraitUrl, state: other } of rivals) {
    const { player } = other;
    mobs[id] = {
      id, name, level, portraitUrl, authoritativeHealth: true, hp: player.hp, maxHp: other.baseResourceLimits.hp,
      position: combatPosition(other, previous.now), stats: player.stats,
      fighter: { schoolId: other.schoolId, mp: player.mp, maxMp: player.maxMp, rage: player.rage, maxRage: player.maxRage,
        proficiency: player.proficiency, baseLimits: other.baseResourceLimits },
    };
    if (player.hp > 0) statuses[id] = rivalStatuses(other.statuses.player, id, self);
  }
  const state = { ...previous, mobs, statuses };
  const target = state.cast?.target;
  if (isDuelRecipient(target) && !recipientPosition(state, target)) {
    const stopped = cloneState(state);
    stopCast(stopped);
    selectTarget(stopped, stopped.selectedTarget);
    return stopped;
  }
  selectTarget(state, state.selectedTarget);
  return state;
}

function sameInstance(left: AppliedStatus, right: AppliedStatus) {
  return left === right || (left.instanceId === right.instanceId && left.status === right.status && left.source === right.source &&
    left.appliedAt === right.appliedAt && left.expiresAt === right.expiresAt && left.nextTickAt === right.nextTickAt &&
    left.absorbRemaining === right.absorbRemaining && left.remainingSkillUses === right.remainingSkillUses &&
    left.chainHits === right.chainHits && left.chainStage === right.chainStage && left.chainAt === right.chainAt);
}

/** Whether a turn touched this rival, so that most of a crowd costs nothing to hand back. */
export function rivalChanged(before: CombatState, after: CombatState, id: DuelRecipient) {
  const old = before.mobs?.[id], next = after.mobs?.[id];
  if (!old?.fighter || !next?.fighter) return false;
  if (old !== next && (old.hp !== next.hp || old.fighter.mp !== next.fighter.mp || old.fighter.rage !== next.fighter.rage ||
      old.position.x !== next.position.x || old.position.z !== next.position.z)) return true;
  const left = before.statuses[id] ?? [], right = after.statuses[id] ?? [];
  return left !== right && (left.length !== right.length || left.some((entry, index) => !sameInstance(entry, right[index])));
}

/** A boss turn treats other fighters as the boss's allies, so rival players step out of the scene until it ends. */
export function withoutRivals(state: CombatState): CombatState {
  const keep = ([id]: [string, unknown]) => !isDuelRecipient(id);
  return { ...state, mobs: state.mobs && Object.fromEntries(Object.entries(state.mobs).filter(keep)) as CombatState["mobs"],
    statuses: Object.fromEntries(Object.entries(state.statuses).filter(keep)) as CombatState["statuses"] };
}

export function restoreRivals(state: CombatState, before: CombatState): CombatState {
  const mobs = { ...state.mobs }, statuses = { ...state.statuses };
  for (const [id, mob] of Object.entries(before.mobs ?? {})) {
    if (!isDuelRecipient(id)) continue;
    mobs[id] = mob;
    if (before.statuses[id]) statuses[id] = before.statuses[id];
  }
  const next = { ...state, mobs, statuses };
  // The boss turn could not see a selected rival. A living player keeps the selection.
  selectTarget(next, next.player.hp > 0 && next.selectedTarget === null ? before.selectedTarget : next.selectedTarget);
  return next;
}

const DUEL_EVENTS: ReadonlySet<CombatEvent["kind"]> = new Set(["damage", "miss", "immune", "absorb", "status", "heal", "notice"]);

export function pushDuelOpponent(source: CombatState, target: CombatState, self: DuelRecipient, opponent: DuelRecipient,
  firstEventId: number, catalog: CombatCatalog): CombatState {
  const body = source.mobs?.[opponent];
  if (!body?.fighter || target.player.hp <= 0) return target;
  const state = cloneState(target);
  // An idle fighter's clock can lag behind the attacker's.
  state.now = Math.max(state.now, source.now);
  state.player.hp = body.hp;
  state.player.mp = body.fighter.mp;
  state.player.rage = body.fighter.rage;
  state.statuses.player = crossStatuses(statusList(source, opponent), self, opponent);
  updateResourceLimits(state);
  const events = source.events.filter(event => event.id >= firstEventId && event.target === opponent && !event.source && DUEL_EVENTS.has(event.kind))
    .map(({ castId: _castId, ...event }): CombatEvent => ({ ...event, id: state.nextId++, at: state.now, source: self, target: "player" }));
  state.events = [...state.events, ...events].slice(-MAX_EVENTS);
  state.unreadEvents?.push(...events);
  const damaged = events.some(event => event.kind === "damage" && (event.amount ?? 0) > 0);
  if (damaged) recordCombatActivity(state);
  const skill = activeCastSkill(state, catalog);
  if (state.player.hp <= 0) stopForDeath(state);
  else if (skill && skillLocked(state, skill)) stopCast(state, "Bị khống chế khi đang thi triển");
  else if (skill && damaged) disturb(state, skill, combatRandom(state));
  selectTarget(state, state.selectedTarget);
  return state;
}

function combatRandom(state: CombatState, random?: () => number) {
  return () => {
    if (random) {
      const value = random();
      return Number.isFinite(value) ? Math.max(0, Math.min(1 - Number.EPSILON, value)) : 0.5;
    }
    let seed = state.randomSeed || DEFAULT_SEED;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    state.randomSeed = seed >>> 0;
    return state.randomSeed / 0x1_0000_0000;
  };
}

export function updateCombat(
  previous: CombatState, command: CombatCommand, catalog: CombatCatalog, now: number, random?: () => number,
): CombatState {
  const time = Number.isFinite(now) ? Math.max(previous.now, now) : previous.now;
  if (command.type === "reset") return createCombatState(time);
  if (command.type === "advance" && time === previous.now) return previous;
  const state = cloneState(previous);

  const draw = combatRandom(state, random);

  if (command.type === "leaveScene" ||
    (command.type === "syncMobs" && !!command.mobs !== !!state.mobs)) leaveScene(state);
  // External stops at a boundary run before that boundary's pending hit or tick.
  const before = command.type !== "advance" && command.type !== "cast" && command.type !== "toggleMount" && command.type !== "summonPet";
  advance(state, catalog, time, !before, draw);
  if (before) {
    expireAtCurrentTime(state, catalog, draw);
    landAtCurrentTime(state);
  }

  switch (command.type) {
    case "advance":
      return state;
    case "joinSchool": {
      const school = catalog.schools.find(entry => entry.id === command.schoolId);
      if (!school || school.id === state.schoolId) break;
      stopCast(state, "Đổi môn phái");
      state.flight = null;
      state.schoolId = school.id;
      state.comboPoints = 0;
      state.recoveryUntil = state.now;
      state.pendingHits = [];
      state.traps = [];
      state.statuses = { player: [], dummy: [] };
      wearAuras(state);
      updateResourceLimits(state);
      appendEvent(state, { kind: "school", label: "Gia nhập " + school.name });
      break;
    }
    case "selectTarget":
      selectTarget(state, command.selected ? command.target ?? "dummy" : null);
      break;
    case "setPracticeTarget":
      setPracticeTarget(state, command.role);
      break;
    case "practiceAction":
      startPracticeAction(state, catalog, command.action);
      break;
    case "setDistance": {
      if (state.mobs) break;
      if (state.flight || combatMovementLocked(state)) {
        appendEvent(state, { kind: "blocked", label: state.flight ? "Đang khinh công" : "Di chuyển bị khóa" });
      } else if (Number.isFinite(command.distance) && state.distance !== Math.max(0, command.distance)) {
        const position = positionAtDistance(state.position, Math.max(0, command.distance), state.practice?.position ?? DUMMY_POSITION);
        if (distanceBetween(state.position, position) > 0) {
          setPosition(state, position);
          removeStatuses(state, "player", ({ status }) => status.breakOnMove === true, "Phá");
          stopCast(state, "Di chuyển ngắt thi triển");
        }
      }
      break;
    }
    case "syncMobs":
      syncMobs(state, command);
      break;
    case "syncPeers":
      syncPeers(state, command.peers);
      break;
    case "receivePeerSupport":
      applyPeerSupport(state, catalog, command.support, draw);
      break;
    case "petAttack":
      petAttack(state, catalog, command, draw);
      break;
    case "clearPetStatuses":
      removeStatuses(state, "player", ({ status }) => status.petSource === command.pet && (!command.aurasOnly || status.petAura === true), "Hết");
      break;
    case "petCleanse": {
      const target = statusList(state, "player").find(({ status }) => isPetCleanseStatus(status, command.family));
      if (target) removeStatuses(state, "player", instance => instance === target, "Giải trừ");
      break;
    }
    case "leaveScene":
      break;
    case "syncPosition":
      // Ignore the transform sampled before landing, even when this update resolves the deadline.
      if (!previous.flight && isArenaPoint(command.position) && distanceBetween(state.position, command.position) > 0) {
        setPosition(state, { ...command.position });
        if (command.ordinaryMovement) {
          removeStatuses(state, "player", ({ status }) => status.breakOnMove === true, "Phá");
          stopCast(state, "Di chuyển ngắt thi triển");
        }
      }
      break;
    case "syncEquipment":
      syncEquipment(state, command);
      break;
    case "lightStep":
      startLightStep(state, catalog, command);
      break;
    case "cast":
      startSkill(state, catalog, command, draw);
      break;
    case "useRecovery":
      useRecoveryItem(state, command);
      break;
    case "useMedicine":
      useNpcMedicine(state, command.itemId, catalog);
      break;
    case "joinFeast": {
      const feast = npcMedicine(command.itemId);
      if (feast) eatProvision(state, feast, catalog);
      break;
    }
    case "cancelBuff":
      removeStatuses(state, "player", instance => instance.instanceId === command.instanceId &&
        canCancelPlayerStatus(instance, state.now), "Đã hủy");
      break;
    case "interrupt":
      if (command.reason === "move" && combatMovementLocked(state)) {
        appendEvent(state, { kind: "blocked", label: "Di chuyển bị khóa" });
      } else {
        stopCast(state, command.reason === "move" ? "Di chuyển ngắt thi triển" :
          command.reason === "control" ? "Khống chế ngắt thi triển" : "Đã dừng thi triển");
      }
      break;
    case "takeDamage": {
      const immune = command.source ? combatStatsFor(state, "player").features?.[13] : undefined;
      if (immune && state.player.hp > 0 && draw() * 100 < immune) {
        appendEvent(state, { kind: "immune", target: "player", label: "Ngự Kháng", skillId: command.skillId });
        break;
      }
      if (Number.isFinite(command.amount) && command.amount > 0 &&
          damagePlayer(state, catalog, Math.round(command.amount), command.skillId, false,
            command.source && { source: command.source, draw }) > 0) {
        const skill = activeCastSkill(state, catalog);
        if (skill) disturb(state, skill, draw);
      }
      break;
    }
    case "forfeit":
      state.player.hp = 0;
      stopForDeath(state, false);
      break;
    case "applyStatus": {
      const skill = activeCastSkill(state, catalog);
      grantStatus(state, command.recipient, command.status, skill);
      break;
    }
    case "releaseSpirit":
      if (state.defeatedAt === undefined) break;
      leaveScene(state);
      removeStatuses(state, "player", ({ status }) => status.kind === "debuff", "Giải trừ");
      state.player.hp = state.schoolId === null ? state.player.maxHp : Math.max(1, Math.floor(state.player.maxHp / 10));
      state.player.rage = 0;
      state.comboPoints = 0;
      delete state.defeatedAt;
      break;
    case "treatment":
      if (state.player.hp <= 0) break;
      removeStatuses(state, "player", ({ status }) => status.kind === "debuff", "Giải trừ");
      state.player.hp = state.player.maxHp;
      state.player.mp = state.player.maxMp;
      state.player.rage = state.player.maxRage;
      if (state.schoolId === 2) state.comboPoints = combatComboCapacity(state);
      break;
    case "refill":
      delete state.defeatedAt;
      state.player.hp = state.player.maxHp;
      state.player.mp = state.player.maxMp;
      state.player.rage = state.player.maxRage;
      appendEvent(state, { kind: "notice", label: "Đã hồi Huyết, Khí và Nộ" });
      break;
    case "setArmed":
      state.player.armed = command.armed;
      break;
    case "toggleMount":
      if (state.cast || !combatAllowsMovement(state)) break;
      if (state.mounted) state.mounted = false;
      else startSkill(state, catalog, { skillId: MOUNT_SKILL.id }, draw, MOUNT_SKILL);
      break;
    case "summonPet":
      startSkill(state, catalog, { skillId: PET_SUMMON_SKILL.id }, draw, PET_SUMMON_SKILL);
      break;
    case "setMounted":
      state.mounted = command.mounted;
      if (!command.mounted && state.cast?.skillId === MOUNT_SKILL.id) stopCast(state);
      break;
  }

  if (before) advance(state, catalog, time, true, draw);
  return state;
}
