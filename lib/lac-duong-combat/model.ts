import type { ChannelRates } from "./phantom-soul";
import type { ActiveTrap, TrapDetonation, TrapPlacement } from "./traps";

export type DamageChannel = "external" | "internal" | "ice" | "fire" | "mystic" | "poison";
export type Elements = "ice" | "fire" | "mystic" | "poison";
export type DamageChannels = Record<DamageChannel, number>;
export type MobRecipient = `mob:${string}`;
export type PeerRecipient = `peer:${string}`;
export type PetRecipient = `peer:pet:${string}:${string}`;
export type Recipient = "player" | "dummy" | MobRecipient | PeerRecipient;
export interface ArenaPoint { x: number; z: number }
export type ArenaBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type GroundTarget = ArenaPoint & { pathBlocked?: boolean };

export function insideArenaBounds(point: ArenaPoint, bounds?: ArenaBounds) {
  return !bounds || (point.x >= bounds.minX && point.x <= bounds.maxX && point.z >= bounds.minZ && point.z <= bounds.maxZ);
}

export function isMobRecipient(recipient: string | null | undefined): recipient is MobRecipient {
  return recipient?.startsWith("mob:") === true;
}

export function isPeerRecipient(recipient: string | null | undefined): recipient is PeerRecipient {
  return recipient?.startsWith("peer:") === true;
}

export function isPetRecipient(recipient: string | null | undefined): recipient is PetRecipient {
  return recipient?.startsWith("peer:pet:") === true;
}

// During an arena duel, each fighter sees the other as this hostile stand-in.
export type DuelRecipient = `mob:duel:${string}`;

export function isDuelRecipient(recipient: string | null | undefined): recipient is DuelRecipient {
  return recipient?.startsWith("mob:duel:") === true;
}

export function duelRecipient(peer: PeerRecipient): DuelRecipient {
  return `mob:duel:${peer.slice(5)}`;
}

// Peers know each other by their public ID, never by the duel stand-in.
export function publicRecipient<Target extends Recipient | null | undefined>(recipient: Target): Target | PeerRecipient {
  return isDuelRecipient(recipient) ? `peer:${recipient.slice(9)}` : recipient;
}

export type ActionGate = "action1" | "action2";
export type CombatResource = "hp" | "mp" | "rage";
export type CombatResourceLimits = Record<CombatResource, number>;
export const RANK_16_MASTERY = 160;
export const NPC_THANH_TAM_COOLDOWN_MS = 1_500;

export interface CombatProficiency {
  masteryLevel: number;
  trainingScore: number;
}

export interface CombatStats {
  attack: DamageChannels;
  defense: DamageChannels;
  penetration: Record<Elements, number>;
  accuracy: number;
  evasion: number;
  critical: number;
  criticalDefense: number;
  /** How far below zero this attacker can push the resistance of a target. */
  resistanceFloor?: Readonly<Record<Elements, number>>;
  /** Damage added to every skill that lands, past all defense, and what takes it off. */
  pierce?: Readonly<{ damage: number; defense: number }>;
  /** What special engravings do, by feature id, in the units of their text. */
  features?: Readonly<Record<number, number>>;
  /** The skill a necklace engraving strengthens: by points of damage or by percent. */
  engravedSkill?: Readonly<{ skillId: number; flat?: number; percent?: number }>;
  /** What phantom souls change in the damage this fighter deals and takes. */
  channelRates?: ChannelRates;
  /** Channels that do no damage to this fighter. */
  immune?: readonly DamageChannel[];
}

export interface CombatMobTarget {
  id: MobRecipient;
  name: string;
  title?: string;
  claimed?: boolean;
  claimedByOther?: true;
  returning?: true;
  authoritativeHealth?: true;
  level: number;
  hp: number;
  maxHp: number;
  position: ArenaPoint;
  activity?: ArenaBounds;
  stats: CombatStats;
  portraitUrl?: string;
  fighter?: MobFighter;
}

export interface CombatPeerTarget {
  id: PeerRecipient;
  name: string;
  position: ArenaPoint;
  challenging: boolean;
  level: number;
  portraitUrl?: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  rage: number;
  maxRage: number;
  buffs?: readonly CombatStatusDisplay[];
}

export interface MobFighter {
  schoolId: number | null;
  mp: number;
  maxMp: number;
  rage: number;
  maxRage: number;
  proficiency: CombatProficiency;
  baseLimits: CombatResourceLimits;
  allied?: true;
  evadingUntil?: number;
}

export interface MobCombatTuning {
  controlRecoveryMs: number;
  damageScale: number;
  damageScaleBySkill?: Readonly<Partial<Record<number, number>>>;
  minimumProjectileTravelMs?: number;
  healScale: number;
  healTarget?: { recipient: MobRecipient; hpPercent: number };
}

export type PracticeRole = "opponent" | "ally";

export interface PracticeTarget {
  role: PracticeRole;
  position: ArenaPoint;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  rage: number;
  maxRage: number;
  proficiency: CombatProficiency;
  channel?: { skillId: number; startedAt: number; endsAt: number; totalMs: number };
}

export interface Revival {
  hpPercent: number;
  mpPercent: number;
}

export interface CombatStatus {
  id: number;
  label: string;
  presentationId?: number;
  iconUrl?: string;
  clientDescription?: string;
  hiddenFromHud?: boolean;
  kind: "buff" | "debuff";
  durationMs: number | null;
  group?: string;
  collections?: string[];
  exclusiveGroup?: number;
  priority?: number;
  actionLocks?: ActionGate[];
  blocksSkillUse?: true;
  moveLocked?: boolean;
  disoriented?: true;
  movementSpeedPercent?: number;
  breakOnDamage?: boolean;
  breakOnAction?: boolean;
  breakOnMove?: boolean;
  stealthLevel?: number;
  trapDetection?: number;
  rageGainPercent?: number;
  cultivationDuration?: true;
  taunt?: true;
  revival?: Revival;
  comboBonus?: { capacity: number; criticalChancePercent: number; points: number };
  ignoreDisturbance?: boolean;
  immuneToDamage?: boolean;
  absorb?: { amount: number; percent: number };
  immuneChannels?: readonly DamageChannel[];
  accuracyPercent?: number;
  evasionPercent?: number;
  /** All four elemental attacks add up into this one. */
  convertElements?: Elements;
  /** Changes the health received from healing skills. */
  healingPercent?: number;
  /** This many attacks are sure to be critical. */
  criticalHits?: number;
  petSource?: PetRecipient;
  petAura?: true;
  redirectToPet?: true;
  damageReductionPercent?: number;
  reflectDamage?: { percent: number; chancePercent: number; maxAmount: number };
  manaShieldPercent?: number;
  incomingDamagePercent?: number;
  incomingDamageSkillIds?: readonly number[];
  ignorePhysicalDefense?: boolean;
  schoolImpactPower?: boolean;
  impactPowerModifier?: { skillIds: readonly number[]; percent: number };
  skillModifier?: {
    skillIds: readonly number[];
    chargePercent: number;
    channelPercent?: number;
    hitChancePercent: number;
    criticalChancePercent: number;
    powerPercent?: number;
    costPercent?: number;
    uses?: number;
  };
  onHit?: { chancePercent: number; effects: CombatEffect[] };
  attackChain?: readonly { percent: number; durationMs: number }[];
  burst?: { radius: number; targetCap: number; onDeath: CombatEffect[]; onExpire: CombatEffect[] };
  immunityGroups?: string[];
  immunityPriority?: number;
  immuneToControl?: boolean;
  controlResistPercent?: number;
  bypassImmunity?: boolean;
  dispellable?: boolean;
  resistanceReduction?: Partial<Record<Elements, number>>;
  statChanges?: {
    attack?: Partial<DamageChannels>;
    defense?: Partial<DamageChannels>;
    accuracy?: number;
    evasion?: number;
    critical?: number;
    criticalDefense?: number;
    penetration?: Partial<Record<Elements, number>>;
    resistanceFloor?: Partial<Record<Elements, number>>;
    features?: Readonly<Record<number, number>>;
    /** Less damage taken through a channel, in hundredths of a percent. */
    taken?: Partial<Record<DamageChannel, number>>;
  };
  criticalDamagePercent?: number;
  /** Raises the damage this fighter deals. */
  outgoingDamagePercent?: number;
  statPercentChanges?: {
    attack: DamageChannels;
    defense: DamageChannels;
  };
  resourceLimitPercentChanges?: Partial<CombatResourceLimits>;
  resourceLimitChanges?: Partial<CombatResourceLimits>;
  requiresActiveChannel?: boolean;
  intervalMs?: number;
  tickArea?: { radius: number; targetCap: number };
  tickEffects?: CombatEffect[];
}

export type CombatEffect = (
  | { kind: "damage"; attackAdd?: Partial<DamageChannels>; flat?: number; flatOnly?: boolean;
      schoolImpact?: true; noCritical?: true; healthTransferPercent?: number; cultivation?: true;
      masteryBonus?: { channel: DamageChannel | "flat"; perLevel: number } }
  | { kind: "heal"; amount: number; percentOfMax?: true; masteryBonus?: number }
  | { kind: "revive"; revival: Revival }
  | { kind: "resourceChange"; hp: number; mp: number; rage: number }
  | { kind: "drain"; resource: "mp" | "rage"; amount: number; percentOfMax?: true; transferPercent?: number }
  | { kind: "taunt" }
  | { kind: "moveTarget"; mode: "pull" | "swap" }
  | { kind: "placeTrap"; placement: TrapPlacement }
  | { kind: "randomStatus"; choices: readonly CombatStatus[] }
  | { kind: "resetCooldowns"; exceptGroups: number[] }
  | { kind: "status"; status: CombatStatus }
  /** Becomes whatever the worn hidden weapon has learned for this skill. */
  | { kind: "hiddenWeapon" }
  /** Becomes what the worn martial soul has learned for this skill. */
  | { kind: "martialSoul" }
  | { kind: "cleanse"; groups: string[]; limit: number; maximumPriority?: number }
  | { kind: "sequence"; effects: CombatEffect[]; times?: number }
) & { recipient: Recipient; chancePercent?: number };

export interface PeerSupport {
  target: PeerRecipient;
  skillId: number;
  masteryLevel: number;
  effects: CombatEffect[];
}

export interface CombatSkill {
  id: number;
  rankId: number;
  rank: 1 | 16;
  name: string;
  iconUrl?: string;
  clientDescription?: string;
  clientTooltip?: string;
  showCastName?: boolean;
  manualId?: number;
  manualRequirement?: number;
  passive: boolean;
  support: "supported" | "partial" | "unavailable";
  mobility?: "lightStep";
  teleport?: true;
  approach?: true;
  trap?: TrapPlacement | TrapDetonation;
  note?: string;
  target: "self" | "dummy" | "either";
  startsCombat?: true;
  targetRule?: "friendly" | "living" | "fallenAlly" | "opponent" | "otherPlayer";
  friendlyEffects?: CombatEffect[];
  area?: { center: "caster" | "ground" | "target"; radius: number; angle: 360; targetCap: number };
  npcOnly?: true;
  combo?: { minimumSegments: number; effects: CombatEffect[]; withoutSegment?: CombatEffect };
  comboGain?: number;
  cooldownMs: number;
  cooldownGroup: number | null;
  chargeMs: number;
  channelMs: number;
  intervalMs: number;
  actionMs: number;
  delayMs: number;
  hitChancePercent?: number;
  criticalChancePercent?: number;
  presentation?: {
    chargeActionGroup: string | null;
    releaseActionGroup: string | null;
    actionType?: number;
    projectileId: number;
    impactOnlyProjectile?: true;
    mountedRestricted: boolean;
  };
  range: { min: number; max: number };
  requiresWeapon: boolean;
  actionRestrictions: [boolean, boolean];
  requiredGroups?: string[];
  removeGroups?: string[];
  cost: { hp?: number; hpPercent?: number; mp?: number; mpPercent?: number; rage?: number; ragePercent?: number };
  minimumHpPercent?: number;
  maximumEnemyLevel?: number;
  disturbance: { fraction: number; chancePercent: number; variancePercent: number };
  effects: CombatEffect[];
  tickEffects: CombatEffect[];
}

export interface CombatSchool {
  id: number;
  name: string;
  manualCount: number;
  manuals?: CombatManual[];
  traits: DamageChannels;
  skills: CombatSkill[];
}

export interface CombatManual {
  id: number;
  name: string;
  iconUrl?: string;
  clientDescription: string;
  lastSegment: number;
}

export interface CombatCatalog {
  schools: CombatSchool[];
  basicSkills?: CombatSkill[];
}

export function findCombatSkill(catalog: CombatCatalog, schoolId: number | null, skillId: number | undefined) {
  if (schoolId === null || skillId === undefined) return undefined;
  return catalog.basicSkills?.find(skill => skill.id === skillId) ??
    catalog.schools.find(school => school.id === schoolId)?.skills.find(skill => skill.id === skillId);
}

export interface AppliedStatus {
  source?: MobRecipient;
  castId?: number;
  target?: Recipient;
  skillId?: number;
  absorbRemaining?: number;
  remainingSkillUses?: number;
  chainHits?: number;
  chainStage?: number;
  chainAt?: number;
  wander?: { origin: ArenaPoint; destination: ArenaPoint; changesAt: number };
  instanceId: number;
  status: CombatStatus;
  appliedAt: number;
  expiresAt: number | null;
  nextTickAt: number | null;
}

export type CombatStatusDisplay = Pick<AppliedStatus,
  "instanceId" | "expiresAt" | "absorbRemaining" | "remainingSkillUses" | "chainHits"> & {
  status: Pick<CombatStatus, "id" | "label" | "kind"> & Partial<CombatStatus>;
};

export interface SkillEffectModifiers {
  powerPercents: readonly number[];
  hitChancePercent?: number;
  criticalChancePercent?: number;
  comboSegments?: number;
}

export interface ActiveCast {
  id: number;
  skillId: number;
  phase: "charge" | "channel";
  startedAt: number;
  endsAt: number;
  totalMs: number;
  baseDurationMs?: number;
  nextTickAt: number | null;
  target: Recipient;
  ground?: ArenaPoint;
  modifiers?: SkillEffectModifiers;
}

export interface PendingHit {
  readonly skillId: number;
  readonly dueAt: number;
  readonly recipient: Recipient;
  readonly modifiers?: SkillEffectModifiers;
}

export interface CombatEvent {
  source?: MobRecipient;
  pet?: PetRecipient;
  id: number;
  at: number;
  kind: "damage" | "miss" | "heal" | "immune" | "absorb" | "cast" | "impact" | "interrupt" | "blocked" | "status" | "school" | "notice" | "taunt" | "relocate" | "healthClamp";
  target?: Recipient;
  ground?: ArenaPoint;
  respectTerrain?: true;
  label: string;
  amount?: number;
  hpBefore?: number;
  playerReflection?: true;
  resource?: "hp" | "mp";
  critical?: boolean;
  skillId?: number;
  castId?: number;
  hitAt?: number;
  phase?: ActiveCast["phase"] | "release";
}

export interface CombatState {
  now: number;
  schoolId: number | null;
  selected: boolean;
  selectedTarget: Recipient | null;
  mounted: boolean;
  defeatedAt?: number;
  distance: number;
  position: ArenaPoint;
  practice?: PracticeTarget;
  comboPoints: number;
  mobs?: Record<MobRecipient, CombatMobTarget>;
  peers?: Partial<Record<PeerRecipient, CombatPeerTarget>>;
  mobBounds?: ArenaBounds;
  flight: { from: ArenaPoint; to: ArenaPoint; startedAt: number; endsAt: number } | null;
  player: {
    hp: number; maxHp: number; mp: number; maxMp: number; rage: number; maxRage: number;
    armed: boolean;
    stats: CombatStats;
    proficiency: CombatProficiency;
    /** Worn items that have an entry in EQUIPMENT_EFFECTS, the passive skill of a worn command token and the skills of a worn hidden weapon or martial soul. */
    equipmentEffects?: readonly number[];
  };
  baseResourceLimits: CombatResourceLimits;
  statuses: Record<Recipient, AppliedStatus[]>;
  cooldowns: Record<string, number>;
  recoveryUntil: number;
  combatUntil?: number;
  cast: ActiveCast | null;
  pendingHits: PendingHit[];
  traps: ActiveTrap[];
  events: CombatEvent[];
  unreadEvents?: CombatEvent[];
  unreadSupport?: PeerSupport[];
  /** Blows of this player that landed and were not counted yet. */
  unreadStrikes?: number;
  nextId: number;
  randomSeed: number;
  mobTurn?: { id: MobRecipient; controlUntil: number; tuning: MobCombatTuning };
}

export type CombatCommand =
  | { type: "joinSchool"; schoolId: number }
  | { type: "selectTarget"; selected: boolean; target?: Recipient }
  | { type: "setPracticeTarget"; role?: PracticeRole }
  | { type: "practiceAction"; action: "channel" | "trap" }
  | { type: "setDistance"; distance: number }
  | { type: "syncPosition"; position: ArenaPoint; ordinaryMovement?: boolean }
  | { type: "syncMobs"; mobs?: readonly CombatMobTarget[]; bounds?: ArenaBounds }
  | { type: "syncPeers"; peers: readonly CombatPeerTarget[] }
  | { type: "receivePeerSupport"; support: PeerSupport }
  | { type: "joinFeast"; itemId: number }
  | { type: "petAttack"; pet: PetRecipient; target: MobRecipient | "dummy"; stats: CombatStats;
      channels: DamageChannels; effect: Extract<CombatEffect, { kind: "damage" }>; skillId?: number; hitChancePercent?: number }
  | { type: "clearPetStatuses"; pet: PetRecipient; aurasOnly?: true }
  | { type: "petCleanse"; family: "sleep" }
  | { type: "leaveScene" }
  | { type: "syncEquipment"; stats: CombatStats; armed: boolean; equipmentEffects?: readonly number[];
      proficiency?: CombatProficiency;
      resources?: Partial<Pick<CombatState["player"], "hp" | "maxHp" | "mp" | "maxMp" | "rage" | "maxRage">> }
  | { type: "lightStep"; destination: ArenaPoint; terrain?: "walkable" | "blocked"; baseMoveSpeed?: number }
  | { type: "cast"; skillId: number; ground?: GroundTarget }
  | { type: "useRecovery"; itemId: number; amount: number }
  | { type: "useMedicine"; itemId: number }
  | { type: "cancelBuff"; instanceId: number }
  | { type: "advance" }
  | { type: "interrupt"; reason: "move" | "cancel" | "control" }
  | { type: "takeDamage"; amount: number; source?: "dummy" | MobRecipient; skillId?: number }
  | { type: "forfeit" }
  | { type: "applyStatus"; recipient: Recipient; status: CombatStatus }
  | { type: "releaseSpirit" }
  | { type: "treatment" }
  | { type: "refill" }
  | { type: "setArmed"; armed: boolean }
  | { type: "toggleMount" }
  | { type: "summonPet" }
  | { type: "setMounted"; mounted: boolean }
  | { type: "reset" };

export function skillTargetsGround(skill: CombatSkill) {
  return skill.teleport === true || skill.area?.center === "ground";
}

export type ShortcutSlots = (number | null)[];
export const SHORTCUT_KEYS = [
  "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10",
  "Alt+1", "Alt+2", "Alt+3", "Alt+4", "Alt+5", "Alt+6", "Alt+7", "Alt+8", "Alt+9", "Alt+0",
] as const;

export const DUMMY_NAME = "Cọc Gỗ Luyện Võ";
export const PRACTICE_TARGET_NAMES: Record<PracticeRole, string> = {
  opponent: "Đối thủ tập",
  ally: "Đồng đội tập",
};
export const DUMMY_POSITION = { x: 186, z: 328 } as const;
export const ARENA_BOUNDS = { minX: 171, maxX: 201, minZ: 316, maxZ: 340 } as const;
export const DUMMY_STATS: CombatStats = {
  attack: { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 },
  defense: { external: 50_000, internal: 50_000, ice: 300, fire: 300, mystic: 300, poison: 300 },
  penetration: { ice: 0, fire: 0, mystic: 0, poison: 0 },
  accuracy: 0,
  evasion: 5_000,
  critical: 0,
  criticalDefense: 0,
};
