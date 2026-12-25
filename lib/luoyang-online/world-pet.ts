import { getCharacterStats, type EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import { combatStatsFor, createCombatState, nextCombatDeadline, updateCombat } from "../lac-duong-combat/engine";
import type { ArenaPoint, CombatCatalog, CombatCommand, CombatEffect, CombatState, CombatStats, CombatStatus, CombatStatusDisplay, MobRecipient,
  PeerSupport, PetRecipient } from "../lac-duong-combat/model";
import { petSkillIconUrl, petSkillMagnitude, petStats, PET_PASSIVE_IMPACTS, PET_PASSIVE_INITIAL_DELAY_MS, PET_SKILL_ACTION_MS,
  PET_SKILLS, type PetRecord, type PetSkillDefinition } from "../lac-duong-pets";
import type { WorldPet, WorldPetMotion } from "./presence";

export type PetAttackTarget = MobRecipient | "dummy";
export type PetStrike = {
  at: number;
  targets: readonly PetAttackTarget[];
  area?: { position: ArenaPoint; radius: number; targetCap: number; visualId: number };
  hit?: Extract<CombatEffect, { kind: "damage" }>;
  hits: number;
  skill?: PetSkillDefinition;
};

const PET_OWNER_STATUS_BASE = 50_000;
// AI_Pet::ChangeMoveMode places an ordinary pet two meters to the rear.
export const PET_FOLLOW_GAP = 2;
const PLAYER_BODY_RADIUS = 0.3; // Player ground footprint in navigation.ts.
const ORDINARY_PET_RADIUS = 1.1;
// Maximum forward and side reach in the skinned GLBs, sampled at 30 Hz in idle and run.
// Use the body that approaches the owner when following or turning alongside them.
const LARGE_PET_BODY_REACH: Readonly<Partial<Record<string, number>>> = {
  "huyen-lang-nguyen-quan-7": 2.7, "huyen-lang-nguyen-quan-8": 2.7,
  "thien-phong-chien-hat-7": 2.2, "thien-phong-chien-hat-8": 2.2,
  "luyen-ai-thien-su-7": 3.4, "luyen-ai-thien-su-8": 3.4,
  "nam-minh-long-quy-7": 2.1, "nam-minh-long-quy-8": 2.1,
  "luc-nhi-my-hau-7": 2.3, "luc-nhi-my-hau-8": 2.3,
};

export function petFollowSpacing(speciesId: string) {
  const bodyReach = LARGE_PET_BODY_REACH[speciesId];
  return bodyReach ? { gap: bodyReach + (PET_FOLLOW_GAP - ORDINARY_PET_RADIUS), clearance: bodyReach + PLAYER_BODY_RADIUS }
    : { gap: PET_FOLLOW_GAP, clearance: 0 };
}

export function petOwnerAura(pet: ActiveWorldPet, skill: PetSkillDefinition, equipment: EquipmentState, schoolId: number | null): CombatStatus | undefined {
  const { effect } = skill;
  if (effect.kind !== "owner-attribute") return;
  const before = getCharacterStats(equipment, schoolId);
  const amount = petSkillMagnitude(effect.amount, pet.record.level);
  const character = { ...equipment.character, allocatedPoints: { ...equipment.character.allocatedPoints } };
  character.allocatedPoints[effect.attribute] = (character.allocatedPoints[effect.attribute] ?? 0) + amount;
  const after = getCharacterStats({ ...equipment, character }, schoolId);
  return { id: PET_OWNER_STATUS_BASE + skill.id, label: skill.name, clientDescription: skill.description,
    presentationId: PET_PASSIVE_IMPACTS[skill.id]?.presentationId, iconUrl: petSkillIconUrl(skill.id),
    kind: "buff", durationMs: null, petSource: pet.id, petAura: true, dispellable: false,
    resourceLimitChanges: { hp: after.maxHp - before.maxHp, mp: after.maxMp - before.maxMp },
    statChanges: {
      attack: { external: after.externalAttack - before.externalAttack, internal: after.internalAttack - before.internalAttack },
      defense: { external: after.externalDefense - before.externalDefense, internal: after.internalDefense - before.internalDefense },
      accuracy: after.accuracy - before.accuracy, evasion: after.evasion - before.evasion,
      critical: after.criticalAttack - before.criticalAttack, criticalDefense: after.criticalDefense - before.criticalDefense,
    } };
}

function petCombatStats(stats: ReturnType<typeof petStats>): CombatStats {
  return {
    attack: { external: stats.physicalAttack, internal: stats.magicAttack, ice: 0, fire: 0, mystic: 0, poison: 0 },
    defense: { external: stats.physicalDefense, internal: stats.magicDefense, ice: 0, fire: 0, mystic: 0, poison: 0 },
    penetration: { ice: 0, fire: 0, mystic: 0, poison: 0 },
    accuracy: stats.hit, evasion: stats.dodge, critical: stats.crit, criticalDefense: stats.critDefense,
  };
}

export function petMotion(pet: WorldPet): WorldPetMotion {
  return { id: pet.id, position: pet.position, heading: pet.heading, moving: pet.moving };
}

export function samePetMotion(before?: WorldPetMotion, after?: WorldPetMotion) {
  return before === after || (!!before && !!after && before.id === after.id && before.position.x === after.position.x &&
    before.position.z === after.position.z && before.heading === after.heading && before.moving === after.moving);
}

export function samePetDetails(before?: WorldPet, after?: WorldPet) {
  return before === after || (!!before && !!after && before.id === after.id && before.speciesId === after.speciesId &&
    before.name === after.name && before.level === after.level && before.hp === after.hp && before.maxHp === after.maxHp &&
    before.attack === after.attack && before.buffs === after.buffs);
}

export class ActiveWorldPet {
  readonly spacing: ReturnType<typeof petFollowSpacing>;
  moving?: true;
  followMode: 1 | 2 | 3 = 1;
  followGoal?: ArenaPoint;
  followPath?: ArenaPoint[];
  followDetour?: { offset: ArenaPoint; checkRearAt: number };
  followSearch?: AbortController;
  lastFollowSearch?: { from: ArenaPoint; goal: ArenaPoint; at: number };
  attack?: WorldPet["attack"];
  order?: { target: MobRecipient | "dummy"; until: number };
  strike?: PetStrike;
  strikeAt = 0;
  activeMs = 0;
  actionUntil = 0;
  private passiveDelayMs = PET_PASSIVE_INITIAL_DELAY_MS;
  private passiveCooldownUntil = 0;
  private activatedPassives: number[] = [];
  private pendingPassives: number[] = [];
  private combat?: CombatState;
  private combatDeadline = Infinity;
  private stats: ReturnType<typeof petStats>;
  private baseStats: CombatStats;
  private priorStatuses?: CombatState["statuses"]["player"];
  private priorPassives?: readonly number[];
  private visibleStatuses?: CombatStatusDisplay[];
  private previousView?: WorldPet;

  constructor(readonly id: PetRecipient, public record: PetRecord, public position: ArenaPoint, public heading: number,
    private readonly catalog: CombatCatalog, private readonly random: () => number, resume = false) {
    this.spacing = petFollowSpacing(record.speciesId);
    this.updatePassiveSkills(resume);
    if (resume) this.passiveDelayMs = 0;
    this.stats = petStats(record, this.activatedPassives);
    this.baseStats = petCombatStats(this.stats);
  }

  get passiveSkillIds(): readonly number[] { return this.activatedPassives; }

  private updatePassiveSkills(resume = false) {
    const passives = this.record.skillIds.filter(id => PET_SKILLS.get(id)?.kind === "passive");
    this.activatedPassives = resume ? passives : this.activatedPassives.filter(id => passives.includes(id));
    this.pendingPassives = passives.filter(id => !this.activatedPassives.includes(id));
  }

  activateIdlePassive(delta: number, now: number) {
    if (!this.pendingPassives.length) return;
    this.passiveDelayMs = Math.max(0, this.passiveDelayMs - delta);
    if (this.passiveDelayMs > 0 || this.passiveCooldownUntil > now || this.moving || this.blocked) return;
    const skill = PET_SKILLS.get(this.pendingPassives.shift()!)!;
    this.activatedPassives = [...this.activatedPassives, skill.id];
    this.passiveCooldownUntil = now + skill.cooldownMs;
    this.actionUntil = now + PET_SKILL_ACTION_MS;
    if (skill.effect.kind === "pet-stat") {
      this.refreshStats();
      if (this.combat) this.syncCombat(this.hp, now);
      this.syncRecordHp();
    }
    return skill;
  }

  clearFollowRoute() {
    this.followSearch?.abort();
    this.followSearch = undefined;
    this.followPath = undefined;
    this.followDetour = undefined;
  }

  private combatCommand(command: CombatCommand, now: number) {
    this.combat = updateCombat(this.combat ?? createCombatState(now), command, this.catalog, now, this.random);
    this.combatDeadline = nextCombatDeadline(this.combat);
  }

  private syncCombat(hp: number, now: number) {
    this.combatCommand({ type: "syncEquipment", armed: true, stats: this.baseStats,
      resources: { hp, maxHp: this.stats.maxHp, mp: 0, maxMp: 0, rage: 0, maxRage: 0 } }, now);
  }

  private refreshStats() {
    this.stats = petStats(this.record, this.activatedPassives);
    this.baseStats = petCombatStats(this.stats);
  }

  replace(record: PetRecord, now: number) {
    const previous = this.record;
    if (previous === record) return;
    this.record = record;
    // HP, experience, happiness and naming do not change the inputs to petStats.
    const statsChanged = previous.level !== record.level || previous.growth !== record.growth ||
      previous.baseAttributes !== record.baseAttributes || previous.allocated !== record.allocated ||
      previous.aptitudes !== record.aptitudes || previous.skillIds !== record.skillIds;
    if (previous.skillIds !== record.skillIds) this.updatePassiveSkills();
    if (statsChanged) this.refreshStats();
    if (this.combat && (statsChanged || previous.hp !== record.hp)) {
      const bonusHp = Math.max(0, this.combat.player.hp - previous.hp);
      this.syncCombat(record.hp > 0 ? record.hp + bonusHp : 0, now);
    }
  }

  get hp() { return this.combat?.player.hp ?? this.record.hp; }

  get maxHp() { return this.combat?.player.maxHp ?? this.stats.maxHp; }

  get deadline() { return this.combatDeadline; }

  get blocked() {
    return this.combat?.statuses.player.some(({ status }) => status.actionLocks?.length || status.blocksSkillUse) ?? false;
  }

  attackStats() { return this.combat ? combatStatsFor(this.combat, "player") : this.baseStats; }

  private syncRecordHp() {
    const hp = Math.min(this.stats.maxHp, this.hp);
    if (hp !== this.record.hp) this.record = { ...this.record, hp };
    return this.record;
  }

  advance(now: number) {
    if (this.deadline <= now) this.combatCommand({ type: "advance" }, now);
    return this.syncRecordHp();
  }

  receive(support: PeerSupport, now: number) {
    if (!this.combat) this.syncCombat(this.record.hp, now);
    this.combatCommand({ type: "receivePeerSupport", support }, now);
    return this.syncRecordHp();
  }

  damaged(amount: number, source: MobRecipient | undefined, now: number) {
    if (!this.combat) this.syncCombat(this.record.hp, now);
    this.combatCommand({ type: "takeDamage", amount, source }, now);
    return this.syncRecordHp();
  }

  buffs() {
    const statuses = this.combat?.statuses.player;
    if (this.priorStatuses === statuses && this.priorPassives === this.activatedPassives) return this.visibleStatuses;
    this.priorStatuses = statuses;
    this.priorPassives = this.activatedPassives;
    const displayed: CombatStatusDisplay[] = statuses?.filter(({ status }) => status.kind === "buff" && !status.hiddenFromHud)
      .map(({ instanceId, expiresAt, status: { id, label, kind, presentationId, iconUrl, clientDescription, hiddenFromHud } }) =>
        ({ instanceId, expiresAt, status: { id, label, kind, presentationId, iconUrl, clientDescription, hiddenFromHud } })) ?? [];
    for (const skillId of this.activatedPassives) {
      const skill = PET_SKILLS.get(skillId);
      const impact = PET_PASSIVE_IMPACTS[skillId];
      if (!skill || !impact || (skill.effect.kind !== "pet-stat" && skill.effect.kind !== "reflect")) continue;
      displayed.push({ instanceId: -impact.id, expiresAt: null, status: { ...impact, kind: "buff", label: skill.name,
        iconUrl: petSkillIconUrl(skillId), clientDescription: skill.description } });
    }
    this.visibleStatuses = displayed.length ? displayed : undefined;
    return this.visibleStatuses;
  }

  view(name: string, now: number): WorldPet {
    const previous = this.previousView;
    const { speciesId, level } = this.record;
    const { hp, maxHp, position, heading, moving } = this;
    const attack = this.attack && now - this.attack.at < 3_000 ? this.attack : undefined;
    const buffs = this.buffs();
    if (previous?.name === name && previous.speciesId === speciesId && previous.level === level && previous.hp === hp &&
        previous.maxHp === maxHp && previous.position === position && previous.heading === heading && previous.moving === moving &&
        previous.attack === attack && previous.buffs === buffs) return previous;
    return this.previousView = { id: this.id, speciesId, name, level, position, heading, moving, hp, maxHp, attack, buffs };
  }
}
