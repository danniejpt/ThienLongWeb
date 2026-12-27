import { otherSide, TONGLIEU_CAULDRONS, TONGLIEU_SIDES, TONGLIEU_STRUCTURES, type SideId, type StructurePlace } from "../../app/(game)/(lac-duong)/tonglieu-map";
import { tongLieuModel } from "../../app/(game)/(lac-duong)/tonglieu-models";
import { bachLamHySpawn } from "../lac-duong-combat/bach-lam-hy";
import type { ArenaPoint, CombatStatus } from "../lac-duong-combat/model";
import type { SongshanMob, SongshanSpawn } from "../lac-duong-combat/songshan";
import type { Hunt } from "./battlefield";
import type { WorldGeometry } from "./geometry";
import { STRUCTURE_RULES, TONGLIEU_CART } from "./tonglieu";

type Terrain = WorldGeometry["maps"]["tonglieu"];

/** An enemy a structure can hit. */
export type StructureTarget = { id: string; side: SideId; position: ArenaPoint; maxHp: number; damage(amount: number, mobId: string): void;
  afflict(status: CombatStatus): void };
export type Structure = SongshanMob & { side: SideId; place?: StructurePlace; readyAt: number; struckAt: number;
  /** Damage dealt by each fighter, for sharing out the points. */
  credit: Map<string, number> };

const CARDINALS = new Set(["thanh-long", "bach-ho", "chu-tuoc", "huyen-vu"]);
const CHAIN_RANGE = 6;
const CHAIN_TARGETS = 3;
const FIRE_RADIUS = 5;
const FIRE_MS = 4_000;
const COMMANDER_LEASH = 15;
const COMMANDER_SPEED = 4;
const COMMANDER_REACH = 4;
const CART_REACH = 7;
const BULWARK = 0.8;
const NEVER = -1_000_000;

const SLOW: CombatStatus = { id: 990_201, label: "Huyền Vũ Trấn Áp", kind: "debuff", durationMs: 3_000, movementSpeedPercent: -30,
  clientDescription: "Tốc độ di chuyển giảm 30%.", dispellable: true };

const gap = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(from.x - to.x, from.z - to.z);
const headingTo = (from: ArenaPoint, to: ArenaPoint) => Math.atan2(to.x - from.x, to.z - from.z);
const sideLabel = (side: SideId) => side === "lieu" ? "Phe Liêu" : "Phe Tống";

function spawnOf(id: string, name: string, side: SideId, maxHp: number, kind: Parameters<typeof tongLieuModel>[0], point: ArenaPoint, heading: number,
  attackMs: number): SongshanSpawn {
  // The same armour as the guild war boss, so that the measured damage of a crowd carries over.
  const { activity: _activity, lines: _lines, schoolId: _school, portraitUrl: _portrait, ...armour } = bachLamHySpawn("songshan");
  return { ...armour, id: "tonglieu:" + id, typeId: tongLieuModel(kind, side), modelId: tongLieuModel(kind, side), name, title: sideLabel(side),
    x: point.x, z: point.z, heading, maxHp, experience: 0, elite: false, noHealing: true, baseAi: 1, evasion: 0, attackMs, attackCooldownMs: 0 };
}

/** The towers, commanders and siege carts. They stay put, never heal, and only the match decides when they can be hurt. */
export function createTongLieuHunt(terrain: Terrain, events: {
  destroyed(structure: Structure, by: string | undefined): void;
}) {
  let lifecycle = 0;
  let nextDangerId = 1;
  let generation = 0;
  const mobs = new Map<string, Structure>();
  const carts: Partial<Record<SideId, Structure & { path: ArenaPoint[]; goal?: string }>> = {};

  const structures = () => [...mobs.values()].filter(mob => mob.place);
  const structure = (id: string) => mobs.get(`${id}:${generation}`);
  const standing = (side: SideId, kinds: (kind: StructurePlace["kind"]) => boolean) =>
    structures().filter(mob => mob.side === side && mob.hp > 0 && kinds(mob.place!.kind)).length;

  function reset() {
    generation++;
    lifecycle++;
    mobs.clear();
    delete carts.lieu;
    delete carts.tong;
    for (const place of TONGLIEU_STRUCTURES) {
      const rule = STRUCTURE_RULES[place.kind];
      const heading = place.side === "lieu" ? 0 : Math.PI;
      const spawn = spawnOf(place.id, place.name, place.side, rule.maxHp, place.kind, place, heading, place.kind === "chu-soai" ? 1_000 : 1_200);
      const id = `${place.id}:${generation}`;
      mobs.set(id, { spawn, id, position: { x: place.x, z: place.z }, home: { x: place.x, z: place.z, heading }, heading, hp: rule.maxHp,
        claimed: false, phase: "idle", phaseAt: 0, side: place.side, place, readyAt: 0, struckAt: NEVER, credit: new Map() });
    }
  }
  reset();

  function setPhase(mob: Structure, phase: SongshanMob["phase"], now: number) {
    if (mob.phase === phase && phase !== "attack") return;
    mob.phase = phase;
    mob.phaseAt = now;
  }

  function fell(mob: Structure, now: number, by?: string) {
    mob.hp = 0;
    mob.danger = undefined;
    setPhase(mob, "dead", now);
    lifecycle++;
    if (!mob.place) delete carts[mob.side];
    events.destroyed(mob, by);
  }

  /** Takes health off and reports how much of the blow counted. */
  function wound(mob: Structure, amount: number, now: number, by?: string) {
    const bulwark = mob.place && CARDINALS.has(mob.place.kind) && standing(mob.side, kind => kind === "huyen-vu") > 0;
    const actual = Math.min(mob.hp, Math.max(1, Math.round(amount * (bulwark ? BULWARK : 1))));
    mob.hp -= actual;
    mob.hitAt = now;
    mob.struckAt = now;
    if (by) mob.credit.set(by, (mob.credit.get(by) ?? 0) + actual);
    if (mob.hp <= 0) fell(mob, now, by);
    return actual;
  }

  const share = (target: StructureTarget, percent: number) => Math.max(1, Math.round(target.maxHp * percent / 100));

  function strike(mob: Structure, targets: readonly StructureTarget[], now: number) {
    const { kind } = mob.place!;
    const rule = STRUCTURE_RULES[kind];
    if (kind === "chu-tuoc" && mob.danger) {
      const { ground, endsAt } = mob.danger;
      if (now >= mob.readyAt) {
        mob.readyAt = now + rule.everyMs;
        for (const target of targets) if (gap(target.position, ground) <= FIRE_RADIUS) target.damage(share(target, rule.percent), mob.id);
      }
      if (now < endsAt) return;
      mob.danger = undefined;
    }
    if (mob.phase === "attack" && now >= mob.phaseAt + mob.spawn.attackMs) setPhase(mob, "idle", now);
    if (now < mob.readyAt) return;
    const near = targets.map(target => ({ target, gap: gap(target.position, mob.position) })).filter(entry => entry.gap <= rule.range)
      .sort((left, right) => left.gap - right.gap).map(entry => entry.target);
    const first = near[0];
    if (!first) return;
    mob.readyAt = now + rule.everyMs;
    setPhase(mob, "attack", now);
    if (kind === "chu-soai") {
      for (const target of near) target.damage(share(target, rule.percent), mob.id);
      return;
    }
    if (kind === "chu-tuoc") {
      mob.danger = { id: nextDangerId++, skillId: 0, ground: { x: first.position.x, z: first.position.z }, heading: 0, radius: FIRE_RADIUS, startedAt: now, endsAt: now + FIRE_MS };
      return;
    }
    const struck = kind === "thanh-long" ? targets.filter(target => target === first || gap(target.position, first.position) <= CHAIN_RANGE)
      .sort((left, right) => gap(left.position, first.position) - gap(right.position, first.position)).slice(0, CHAIN_TARGETS) : [first];
    for (const target of struck) {
      target.damage(share(target, rule.percent), mob.id);
      if (kind === "huyen-vu") target.afflict(SLOW);
    }
  }

  function moveTo(mob: Structure, goal: ArenaPoint, stride: number) {
    const away = gap(mob.position, goal);
    if (away < 0.01) return true;
    const step = Math.min(1, stride / away);
    const point = { x: mob.position.x + (goal.x - mob.position.x) * step, z: mob.position.z + (goal.z - mob.position.z) * step };
    if (!terrain.canStand(point)) return false;
    mob.heading = headingTo(mob.position, goal);
    mob.position = point;
    return true;
  }

  function commander(mob: Structure, targets: readonly StructureTarget[], now: number, seconds: number) {
    const near = targets.filter(target => gap(target.position, mob.home) <= COMMANDER_LEASH)
      .sort((left, right) => gap(left.position, mob.position) - gap(right.position, mob.position))[0];
    if (near && gap(near.position, mob.position) <= STRUCTURE_RULES["chu-soai"].range + 0.5) mob.heading = headingTo(mob.position, near.position);
    strike(mob, targets, now);
    if (mob.phase === "attack") return;
    const goal = near && gap(near.position, mob.position) > COMMANDER_REACH ? near.position : near ? undefined : mob.home;
    if (goal && gap(goal, mob.position) > 0.3 && moveTo(mob, goal, COMMANDER_SPEED * seconds)) setPhase(mob, near ? "chase" : "return", now);
    else {
      setPhase(mob, "idle", now);
      if (!near) mob.heading = mob.home.heading;
    }
  }

  function driveCart(cart: NonNullable<(typeof carts)[SideId]>, open: (mob: Structure) => boolean, now: number, seconds: number) {
    const goals = structures().filter(mob => mob.side !== cart.side && mob.hp > 0 && open(mob));
    const goal = goals.find(mob => mob.id === cart.goal) ??
      goals.sort((left, right) => Number(right.place!.lane === "trung") - Number(left.place!.lane === "trung") ||
        gap(left.position, cart.position) - gap(right.position, cart.position))[0];
    if (!goal) { setPhase(cart, "idle", now); cart.goal = undefined; return; }
    if (cart.goal !== goal.id) {
      cart.goal = goal.id;
      cart.path = terrain.route(cart.position, goal.position);
    }
    if (gap(cart.position, goal.position) <= CART_REACH || !cart.path.length) {
      if (gap(cart.position, goal.position) > CART_REACH * 2) { cart.goal = undefined; return; }
      cart.heading = headingTo(cart.position, goal.position);
      if (now < cart.readyAt) return;
      cart.readyAt = now + 1_000;
      setPhase(cart, "attack", now);
      wound(goal, goal.spawn.maxHp * TONGLIEU_CART.percentPerSecond / 100, now);
      return;
    }
    setPhase(cart, "chase", now);
    let stride = TONGLIEU_CART.speed * seconds;
    while (stride > 0 && cart.path.length) {
      const [next] = cart.path, away = gap(cart.position, next);
      if (away <= stride) { cart.position = { x: next.x, z: next.z }; cart.path.shift(); stride -= away; continue; }
      cart.heading = headingTo(cart.position, next);
      cart.position = { x: cart.position.x + (next.x - cart.position.x) * stride / away, z: cart.position.z + (next.z - cart.position.z) * stride / away };
      stride = 0;
    }
  }

  const hunt: Hunt = {
    inBossCombat: () => false,
    lifecycle: () => lifecycle,
    update() {},
    mobsNear: (position, range) => [...mobs.values()].filter(mob => gap(mob.position, position) <= range),
    target: id => mobs.get(id),
    claimOwner: () => undefined,
    isClaimed: () => false,
    bossResources: () => undefined,
    bossStatuses: () => [],
    fightBoss() {},
    bossEffectSequence: () => 0,
    bossEffects: () => ({ sequence: 0, activeCast: undefined, events: [] }),
    // Blows arrive through `wound`, once the match has checked who may land them.
    hit: () => false,
    healBoss() {},
    clampHealth() {},
    taunt() {},
    provoke() {},
    reservePickups: () => undefined,
    finishPickup() {},
    *bags() {},
    *bagsFor() {},
    leave() {},
    hasMovingMobNear: (position, range) => [...mobs.values()].some(mob => mob.phase !== "idle" && mob.phase !== "dead" && gap(mob.position, position) <= range),
  };

  return {
    hunt, reset, wound, structure, structures, standing,
    cart: (side: SideId) => carts[side],
    sendCart(side: SideId, now: number) {
      const start = TONGLIEU_CAULDRONS.find(({ id }) => id === "trung")!;
      const heading = TONGLIEU_SIDES[0].id === side ? 0 : Math.PI;
      const point = { x: start.x, z: start.z + (side === "lieu" ? 4 : -4) };
      const id = `xe-${side}:${generation}-${++lifecycle}`;
      const cart: NonNullable<(typeof carts)[SideId]> = { spawn: spawnOf("xe-" + side, "Xe " + (side === "lieu" ? "Liêu" : "Tống"), side, TONGLIEU_CART.hp, "xe", point, heading, 1_000),
        id, position: point, home: { ...point, heading }, heading, hp: TONGLIEU_CART.hp, claimed: false, phase: "idle", phaseAt: now, side, readyAt: 0,
        struckAt: NEVER, credit: new Map(), path: [] };
      carts[side] = cart;
      mobs.set(id, cart);
    },
    update(now: number, seconds: number, targets: readonly StructureTarget[], open: (mob: Structure) => boolean) {
      for (const mob of mobs.values()) {
        if (mob.hp <= 0) {
          if (!mob.place && now > mob.phaseAt + 3_000) mobs.delete(mob.id);
          continue;
        }
        if (!mob.place) { driveCart(mob as NonNullable<(typeof carts)[SideId]>, open, now, seconds); continue; }
        const enemies = targets.filter(target => target.side === otherSide(mob.side));
        if (mob.place.kind === "chu-soai") commander(mob, enemies, now, seconds);
        else strike(mob, enemies, now);
      }
    },
  };
}

export type TongLieuHunt = ReturnType<typeof createTongLieuHunt>;
