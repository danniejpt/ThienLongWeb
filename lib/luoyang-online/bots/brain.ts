import { PHOENIX_FLAG_POINT } from "../../../app/(game)/(lac-duong)/phoenix-map";
import { WAR_BOSS_POINT, WAR_NPC } from "../../../app/(game)/(lac-duong)/war-map";
import { getCombatCatalog, getDefaultAttackSkill } from "../../lac-duong-combat/catalog";
import { canStartSkill, cooldownEndsAt } from "../../lac-duong-combat/engine";
import {
  isDuelRecipient, skillTargetsGround, type ArenaPoint, type CombatEffect, type CombatSkill, type CombatState, type CombatStatus,
  type MobRecipient,
} from "../../lac-duong-combat/model";
import type { WorldGeometry } from "../geometry";
import type { Battlefield, FieldFighter, WarFighter } from "../battlefield";
import { PHOENIX_FLAG_RANGE } from "../phoenix";
import type { PhoenixField } from "../phoenix-war";
import type { GameWorld } from "../world";
import { BOT_SUPPLIES } from "./gear";
import type { BotMood } from "./lines";

export type BotTemper = {
  /** Which charge-up stance this bot prefers, from 0 to 1. */
  stance: number;
  /** How often it reaches for a skill instead of the plain attack. */
  skill: number;
  /** How much it would rather hit the boss than another player. */
  bossLove: number;
  reactionMs: number;
};

export type BotBody = {
  world: GameWorld;
  temper: BotTemper;
  target?: MobRecipient;
  retargetAt: number;
  restUntil: number;
  /** Fixed number of this bot, used to share places out. */
  order: number;
  haunt?: ArenaPoint;
  hauntUntil?: number;
  /** A long way is being planned. */
  planning?: boolean;
  replanAt?: number;
  /** Place of this bot among the bots of its side in a Tống Liêu match. */
  duty?: number;
  /** Waiting at the gate for the rest of the guild. */
  holding?: boolean;
  /** Sent to bring towers down in Tống Liêu, and only fights those in the way. */
  storming?: boolean;
  say(mood: BotMood, names?: { ten?: string }): void;
};

type Kit = {
  schoolId: number;
  lightStep?: CombatSkill;
  reach: number;
  attacks: CombatSkill[];
  stances: CombatSkill[];
  /** Effects worth having before a fight begins. */
  lasting: CombatSkill[];
  /** Short effects and cleanses kept for the fight itself. */
  bursts: CombatSkill[];
  selfHeals: CombatSkill[];
  allyHeals: CombatSkill[];
  revive?: CombatSkill;
};

const STANCE_GROUP = 62;
const LASTING_MS = 90_000;
const ALLY_RANGE = 14.5;
const HEAL_BELOW = 0.72;
const POTION_BELOW = 0.55;
const FIGHT_RANGE = 24;
const AMBUSH_RANGE = 7;
/** About half of each guild goes for the boss first. */
const BOSS_HUNTER = 0.5;
/** Bots do not wait at the gates for arrivals. Around one they only answer a rival who comes this close. */
const GATE_RADIUS = 18;
const GATE_GUARD = 3;
/** Where bots spend their time in Lạc Dương. Every spot can be reached on foot, since a search for a closed one is very slow. */
const ARENA_HAUNT: ArenaPoint = { x: 186, z: 326 };
export const CITY_HAUNTS: readonly ArenaPoint[] = [
  { x: 155, z: 181 }, { x: 256, z: 231 }, { x: 335, z: 237 }, { x: 209, z: 174 }, { x: 273, z: 200 }, { x: 349, z: 209 },
  { x: 222, z: 194 }, { x: 187, z: 257 }, { x: 236, z: 337 }, { x: 328, z: 277 }, { x: 279, z: 271 }, { x: 238, z: 211 },
  { x: 294, z: 147 }, { x: 271, z: 160 }, { x: 253, z: 123 }, { x: 159, z: 246 }, { x: 273, z: 340 }, { x: 330, z: 257 },
  { x: 218, z: 295 }, { x: 307, z: 301 }, { x: 359, z: 150 }, { x: 139, z: 140 }, { x: 174, z: 151 }, { x: 220, z: 152 },
  { x: 235, z: 280 },
];
/** One bot in ten stays by the arena. */
const ARENA_SHARE = 10;
const HAUNT_RADIUS = 12;
const HAUNT_MS = 180_000;
/** Pause before planning a long way again after it failed or was cut short. */
const REPLAN_MS = 3_000;

const flat = (effects: readonly CombatEffect[]): CombatEffect[] =>
  effects.flatMap(effect => effect.kind === "sequence" ? flat(effect.effects) : [effect]);
const allEffects = (skill: CombatSkill) => flat([...skill.effects, ...skill.tickEffects, ...(skill.combo?.effects ?? [])]);
const ownStatuses = (skill: CombatSkill): CombatStatus[] => allEffects(skill)
  .flatMap(effect => effect.kind === "status" && effect.recipient === "player" ? [effect.status] : []);
const lasts = (status: CombatStatus) => status.durationMs === null || (status.durationMs ?? 0) >= LASTING_MS;

const kits = new Map(getCombatCatalog().schools.map((school): [number, Kit] => {
  const kit: Kit = { schoolId: school.id, reach: getDefaultAttackSkill(school)?.range.max ?? 2,
    attacks: [], stances: [], lasting: [], bursts: [], selfHeals: [], allyHeals: [] };
  const basic = getDefaultAttackSkill(school)?.id;
  for (const skill of school.skills) {
    if (skill.mobility === "lightStep") { kit.lightStep = skill; continue; }
    if (skill.passive || skill.support === "unavailable" || skill.teleport || skill.npcOnly || skill.id === basic) continue;
    const effects = allEffects(skill);
    if (skill.targetRule === "fallenAlly") { kit.revive = skill; continue; }
    const heals = effects.some(effect => effect.kind === "heal" && effect.recipient === "player");
    const strikes = !!skill.combo || !!skill.trap || effects.some(effect => effect.recipient === "dummy");
    if (heals && skill.targetRule && !strikes) kit.allyHeals.push(skill);
    if (heals && !strikes) kit.selfHeals.push(skill);
    else if (strikes) kit.attacks.push(skill);
    else if (skill.cooldownGroup === STANCE_GROUP) kit.stances.push(skill);
    else if (ownStatuses(skill).some(lasts)) kit.lasting.push(skill);
    else kit.bursts.push(skill);
  }
  // A long cooldown means a strong skill, so try those first.
  kit.attacks.sort((left, right) => right.cooldownMs - left.cooldownMs);
  return [school.id, kit];
}));

const gapBetween = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(to.x - from.x, to.z - from.z);
const nearGate = (field: Battlefield | undefined, point: ArenaPoint) => !!field?.gates.some(gate => gapBetween(gate, point) < GATE_RADIUS);
const hpRatio = (state: CombatState) => state.player.hp / state.player.maxHp;

function hasEffect(state: CombatState, skill: CombatSkill) {
  const wanted = ownStatuses(skill);
  return wanted.length > 0 && wanted.every(status => state.statuses.player.some(entry => entry.status.id === status.id));
}

function cast(world: GameWorld, skill: CombatSkill, ground?: ArenaPoint) {
  if (!canStartSkill(world.combatState(), skill, undefined, ground)) return false;
  return world.perform({ type: "cast", skillId: skill.id, ground }).ok;
}

function walk(world: GameWorld, point: ArenaPoint) {
  return world.perform({ type: "goTo", point }).ok;
}

/** Crossing the city is planned in small steps, as for players, so that it never holds up the server. */
function travel(body: BotBody, point: ArenaPoint, now: number) {
  if (body.planning || now < (body.replanAt ?? 0) || body.world.isWalking()) return;
  body.replanAt = now + REPLAN_MS;
  const plan = body.world.performScheduled({ type: "goTo", point });
  if (!(plan instanceof Promise)) return;
  body.planning = true;
  void plan.catch(error => console.error("Bot route failed.", error)).finally(() => { body.planning = false; });
}

function drink(body: BotBody, resource: "hp" | "mp") {
  const { world } = body;
  const itemId = BOT_SUPPLIES[resource];
  if (!world.equipment.bag.items.some(item => item?.itemId === itemId)) {
    world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${itemId}` } });
  }
  world.perform({ type: "equipment", intent: { type: "useRecovery", itemId } });
}

/** Buffs and the stance, cast while nobody is close. */
function prepare(body: BotBody, kit: Kit) {
  const state = body.world.combatState();
  const stance = kit.stances[Math.floor(body.temper.stance * kit.stances.length)];
  if (stance && !hasEffect(state, stance) && cast(body.world, stance)) return true;
  return kit.lasting.some(skill => !hasEffect(state, skill) && cast(body.world, skill));
}

/** Whatever a bot has to know about the people around it. */
type Company = { fighters: ReadonlyMap<unknown, FieldFighter>;
  rivals(self: FieldFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>): readonly FieldFighter[] };

function tend(body: BotBody, kit: Kit, war: Company, self: FieldFighter, now: number) {
  const { world } = body;
  const from = world.combatState().position;
  let weakest: FieldFighter | undefined, lowest = HEAL_BELOW, fallen: FieldFighter | undefined, nearest = 12;
  for (const ally of war.fighters.values()) {
    if (ally.team !== self.team || ally === self) continue;
    const { position, alive } = ally.world.warPosition(now);
    const gap = gapBetween(from, position);
    if (!alive) { if (gap < nearest) { fallen = ally; nearest = gap; } continue; }
    if (gap > ALLY_RANGE) continue;
    const ratio = hpRatio(ally.world.combatState());
    if (ratio < lowest) { weakest = ally; lowest = ratio; }
  }
  if (weakest && lowest < hpRatio(world.combatState())) {
    if (world.perform({ type: "select", target: weakest.peerId }).ok && kit.allyHeals.some(skill => cast(world, skill))) {
      body.target = undefined;
      body.say("heal");
      return true;
    }
  }
  const revive = kit.revive;
  if (fallen && revive && war.rivals(self, from, now, new Set()).length < 5) {
    if (!world.perform({ type: "select", target: fallen.peerId }).ok) return false;
    const { position } = fallen.world.warPosition(now);
    if (nearest > revive.range.max - 0.3) return walk(world, position);
    return cast(world, revive);
  }
  return false;
}

function chooseFoe(body: BotBody, state: CombatState, now: number, random: () => number) {
  const current = body.target && state.mobs?.[body.target];
  const field = body.world.warState()?.field;
  const atWar = !!field;
  // A duel has one rival and no boss to save strength for, so distance never matters there.
  const dueling = !!body.world.duelState()?.match;
  if (current && current.hp > 0 && now < body.retargetAt && gapBetween(state.position, current.position) < FIGHT_RANGE &&
    (!atWar || !isDuelRecipient(current.id) || !nearGate(field, current.position))) return current;
  const keen = body.storming ?? body.temper.bossLove > BOSS_HUNTER;
  let best: NonNullable<typeof state.mobs>[MobRecipient] | undefined, score = Infinity;
  for (const mob of Object.values(state.mobs ?? {})) {
    if (mob.hp <= 0 || mob.fighter?.allied) continue;
    const gap = gapBetween(state.position, mob.position);
    const rival = isDuelRecipient(mob.id);
    if (atWar && rival && gap > GATE_GUARD && nearGate(field, mob.position)) continue;
    // Boss hunters march on, and only turn on a rival who stands in their way.
    if (!dueling && gap > (body.holding || (rival && keen) ? AMBUSH_RANGE : FIGHT_RANGE)) continue;
    const value = gap + mob.hp / mob.maxHp * 6 + random() * 6 + (rival ? 0 : keen ? -26 : 6);
    if (value < score) { best = mob; score = value; }
  }
  body.target = best?.id;
  body.retargetAt = now + 2_500 + random() * 3_500;
  return best;
}

function closeIn(body: BotBody, kit: Kit, state: CombatState, foe: ArenaPoint, gap: number, random: () => number) {
  const { world } = body;
  const stand = kit.reach <= 5 ? Math.max(0.8, kit.reach - 0.7) : kit.reach - 1.5 - random() * 4;
  const share = (gap - stand) / gap;
  const point = { x: state.position.x + (foe.x - state.position.x) * share, z: state.position.z + (foe.z - state.position.z) * share };
  if (gap > stand + 6 && kit.lightStep && canLeap(state, kit.lightStep) && random() < 0.6 && world.perform({ type: "leap", point }).ok) return;
  if (!walk(world, point)) walk(world, foe);
}

const canLeap = (state: CombatState, skill: CombatSkill) => !state.flight && !state.cast && state.recoveryUntil <= state.now &&
  cooldownEndsAt(state, skill) <= state.now;

function fight(body: BotBody, kit: Kit, now: number, random: () => number) {
  const { world, temper } = body;
  let state = world.combatState();
  const foe = chooseFoe(body, state, now, random);
  if (!foe) return false;
  if (state.selectedTarget !== foe.id) {
    if (!world.perform({ type: "select", target: foe.id }).ok) { body.target = undefined; return true; }
    state = world.combatState();
  }
  const gap = gapBetween(state.position, foe.position);
  const pressed = kit.reach > 5 && gap < 4;
  if (pressed && kit.lightStep && canLeap(state, kit.lightStep) && random() < 0.3) {
    const angle = Math.atan2(state.position.z - foe.position.z, state.position.x - foe.position.x) + (random() - 0.5) * 1.6;
    if (world.perform({ type: "leap", point: { x: state.position.x + Math.cos(angle) * 10, z: state.position.z + Math.sin(angle) * 10 } }).ok) return true;
  }
  if (random() < 0.35 && kit.bursts.some(skill => !hasEffect(state, skill) && random() < 0.5 && cast(world, skill))) return true;
  if (random() < temper.skill) {
    for (const skill of kit.attacks) {
      if (random() < 0.25) continue;
      if (skill.area?.center === "caster" && gap > skill.area.radius) continue;
      // Long charges are asking to be interrupted at close quarters.
      if (skill.chargeMs > 1_500 && pressed) continue;
      if (cast(world, skill, skillTargetsGround(skill) ? foe.position : undefined)) return true;
    }
  }
  if (gap > kit.reach - 0.2) {
    closeIn(body, kit, state, foe.position, gap, random);
    return true;
  }
  // Nobody stands perfectly still between blows.
  if (random() < 0.08) {
    const angle = random() * Math.PI * 2, stride = kit.reach > 5 ? 3 : 1.2;
    if (walk(world, { x: state.position.x + Math.cos(angle) * stride, z: state.position.z + Math.sin(angle) * stride })) return true;
  }
  world.perform({ type: "attack", target: foe.id });
  return true;
}

function roam(body: BotBody, war: Battlefield, self: WarFighter, now: number, random: () => number) {
  if (now < body.restUntil) return;
  body.restUntil = now + 800 + random() * 1_500;
  const from = body.world.combatState().position;
  let goal: ArenaPoint = WAR_BOSS_POINT;
  // Everyone drifts toward the boss, so that is where the guilds meet.
  if (body.temper.bossLove <= BOSS_HUNTER && random() < 0.5) {
    let nearest = Infinity;
    for (const rival of war.fighters.values()) {
      if (rival.guild === self.guild || rival.protectedUntil > now) continue;
      const { position, alive } = rival.world.warPosition(now);
      const gap = gapBetween(from, position);
      if (alive && gap < nearest && !nearGate(war, position)) { nearest = gap; goal = position; }
    }
  }
  walk(body.world, { x: goal.x + (random() - 0.5) * 14, z: goal.z + (random() - 0.5) * 14 });
}

type Terrain = Pick<WorldGeometry["maps"]["phuonghoang"], "canStand" | "direct">;
const CRYSTAL_GUARD = 9;
/** A bearer keeps running unless a rival stands this close. */
const BEARER_GUARD = 3;

/** Where this bot is wanted in Phượng Hoàng Cổ Thành. */
function phoenixGoal(body: BotBody, field: PhoenixField, self: WarFighter, from: ArenaPoint): ArenaPoint & { spread: number } {
  const crystals = field.crystals();
  const nearestOf = (list: typeof crystals) => list.sort((left, right) => gapBetween(from, left) - gapBetween(from, right))[0];
  const own = crystals.filter(crystal => (crystal.owner ?? crystal.next) === self.guild);
  const others = crystals.filter(crystal => (crystal.owner ?? crystal.next) !== self.guild);
  const flag = field.view()?.flag;
  if (field.carrying(self)) {
    const home = nearestOf(own.filter(crystal => crystal.standing)) ?? nearestOf(own);
    if (home) return { ...home, spread: 4 };
  }
  // Out of every five, two chase the banner, one guards and two storm crystals.
  const duty = body.order % 5;
  if (flag && flag.state !== "away" && duty < 2 && own.length && !(flag.state === "carried" && flag.peer === self.peerId)) {
    return { x: flag.x, z: flag.z, spread: flag.state === "carried" ? 5 : 1 };
  }
  if (duty === 2 && own.length) return { ...own[body.order % own.length], spread: CRYSTAL_GUARD };
  const goal = nearestOf(others) ?? nearestOf(own) ?? PHOENIX_FLAG_POINT;
  return { ...goal, spread: 5 };
}

/** Runs for crystals and the banner. Returns true when the bot did something about them. */
function pursuePhoenix(body: BotBody, field: PhoenixField, self: WarFighter, now: number, random: () => number, map: Terrain) {
  const { world } = body;
  const { position, player, mobs } = world.combatState();
  const flag = field.view()?.flag;
  if (flag && (flag.state === "standing" || flag.state === "dropped") && gapBetween(position, flag) < PHOENIX_FLAG_RANGE && player.hp > 0 &&
    world.perform({ type: "phoenix", intent: { type: "flag" } }).ok) {
    body.restUntil = 0;
    return true;
  }
  if (!field.carrying(self)) return false;
  const pressed = Object.values(mobs ?? {}).some(mob => isDuelRecipient(mob.id) && mob.hp > 0 && gapBetween(position, mob.position) < BEARER_GUARD);
  if (pressed && random() < 0.4) return false;
  march(body, phoenixGoal(body, field, self, position), now, random, map);
  return true;
}

export function march(body: BotBody, goal: ArenaPoint & { spread: number }, now: number, random: () => number, map: Terrain) {
  if (now < body.restUntil && body.world.isWalking()) return;
  body.restUntil = now + 1_500 + random() * 1_500;
  const { position } = body.world.combatState();
  if (gapBetween(position, goal) <= goal.spread) return;
  // A search for a closed point is very slow, so take the goal itself instead.
  const beside = { x: goal.x + (random() - 0.5) * goal.spread, z: goal.z + (random() - 0.5) * goal.spread };
  const point = map.canStand(beside) && map.direct(goal, beside) ? beside : { x: goal.x, z: goal.z };
  // Across the city the way is planned in small steps; close by it is planned at once.
  if (gapBetween(position, goal) > 30) travel(body, point, now);
  else walk(body.world, point);
}

/** One decision, about as often as a person makes one. */
export function thinkInWar(body: BotBody, war: Battlefield, now: number, random: () => number, phoenix?: { field: PhoenixField; map: Terrain }) {
  const self = body.world.warState();
  if (!self || battle(body, war, self, now, random, () => !!phoenix && !body.holding && pursuePhoenix(body, phoenix.field, self, now, random, phoenix.map)) || body.holding) return;
  if (phoenix) return march(body, phoenixGoal(body, phoenix.field, self, body.world.combatState().position), now, random, phoenix.map);
  roam(body, war, self, now, random);
}

/** Drinks, heals, buffs and fights. Returns false when nothing of that is called for and the bot is free to go somewhere. */
export function battle(body: BotBody, war: Company, self: FieldFighter, now: number, random: () => number, errand: () => boolean = () => false) {
  const { world } = body;
  const state = world.combatState();
  const kit = kits.get(state.schoolId ?? -1);
  if (!kit || state.player.hp <= 0 || state.flight) return true;
  if (hpRatio(state) < POTION_BELOW && random() < 0.5) drink(body, "hp");
  else if (state.player.mp < state.player.maxMp * 0.3) drink(body, "mp");
  if (state.cast || state.recoveryUntil > state.now) return true;
  if (hpRatio(state) < HEAL_BELOW - 0.1 && kit.selfHeals.some(skill => {
    if (state.selectedTarget?.startsWith("peer:")) world.perform({ type: "select", target: "player" });
    return !hasEffect(state, skill) && cast(world, skill);
  })) return true;
  if (errand()) return true;
  if (kit.allyHeals.length > 1 && tend(body, kit, war, self, now)) return true;
  const crowded = Object.values(state.mobs ?? {}).some(mob => mob.hp > 0 && gapBetween(mob.position, state.position) < 16);
  if ((!crowded || random() < 0.06) && prepare(body, kit)) return true;
  return fight(body, kit, now, random);
}

/** In the arena the only rival is the one who sent the invitation. */
export function thinkInDuel(body: BotBody, now: number, random: () => number) {
  const state = body.world.combatState();
  const kit = kits.get(state.schoolId ?? -1);
  if (!kit || state.player.hp <= 0 || state.flight) return;
  if (hpRatio(state) < POTION_BELOW && random() < 0.4) drink(body, "hp");
  if (state.cast || state.recoveryUntil > state.now) return;
  if (hpRatio(state) < HEAL_BELOW - 0.1 && kit.selfHeals.some(skill => cast(body.world, skill))) return;
  if (random() < 0.05 && prepare(body, kit)) return;
  fight(body, kit, now, random);
}

const STEWARD: ArenaPoint = { x: WAR_NPC.point.x, z: WAR_NPC.point.z - 2 };
const STEWARD_REACH = 7;

/** Runs back when war is called. Returns true once the bot can go in. */
export function returnToSteward(body: BotBody, now: number, steward = STEWARD) {
  if (gapBetween(body.world.combatState().position, steward) < STEWARD_REACH) return true;
  travel(body, steward, now);
  return false;
}

export function thinkInCity(body: BotBody, map: WorldGeometry["maps"]["luoyang"], now: number, random: () => number) {
  if (now < body.restUntil) return;
  if (!body.haunt || now >= body.hauntUntil!) {
    body.haunt = body.order % ARENA_SHARE === 0 ? ARENA_HAUNT
      : CITY_HAUNTS[body.haunt ? Math.floor(random() * CITY_HAUNTS.length) : body.order % CITY_HAUNTS.length];
    body.hauntUntil = now + HAUNT_MS * (0.7 + random());
  }
  const { haunt } = body;
  const { position } = body.world.combatState();
  const gap = gapBetween(position, haunt);
  if (gap > HAUNT_RADIUS * 1.5) {
    travel(body, haunt, now);
    body.restUntil = now + 1_000;
    return;
  }
  const kit = kits.get(body.world.combatState().schoolId ?? -1);
  body.restUntil = now + 4_000 + random() * 16_000;
  if (kit && random() < 0.25 && prepare(body, kit)) return;
  if (random() < 0.3) body.say("city");
  for (let attempt = 0; attempt < 4; attempt++) {
    const point = { x: haunt.x + (random() * 2 - 1) * HAUNT_RADIUS, z: haunt.z + (random() * 2 - 1) * HAUNT_RADIUS };
    if (map.canStand(point) && map.direct(position, point)) return walk(body.world, point);
  }
}

/** For tests: whether every active skill of a school has a place in the kit. */
export const botKit = (schoolId: number) => kits.get(schoolId);
