import {
  CAMP_RADIUS, otherSide, sideName, TONGLIEU_CAULDRONS, TONGLIEU_SIDES, TONGLIEU_STRUCTURES, type LaneId, type SideId,
} from "../../app/(game)/(lac-duong)/tonglieu-map";
import type { ArenaPoint, PeerRecipient } from "../lac-duong-combat/model";
import { nearestRivals, type FieldFighter } from "./battlefield";
import type { WorldGeometry } from "./geometry";
import { BOT_ID_PREFIX } from "./guild-war";
import {
  STRUCTURE_RULES, TONGLIEU_ABSENCE_MS, TONGLIEU_CAPTURE_MS, TONGLIEU_CAPTURE_POINTS, TONGLIEU_CAPTURE_RADIUS, TONGLIEU_CART, TONGLIEU_ENDINGS,
  TONGLIEU_FIGHT_MS, TONGLIEU_GATE_POINTS, TONGLIEU_HOLD, TONGLIEU_MIN_POINTS, TONGLIEU_PREP_MS, TONGLIEU_PROTECT_MS, TONGLIEU_RESULT_MS,
  TONGLIEU_SIGNUP_MS, TONGLIEU_TEAM_SIZE, tongLieuWindow,
  type TongLieuEnding, type TongLieuPhase, type TongLieuResult, type TongLieuReward, type TongLieuRow, type TongLieuShared,
} from "./tonglieu";
import { createTongLieuHunt, type Structure, type StructureTarget } from "./tonglieu-hunt";
import { rollTongLieuReward } from "./tonglieu-rewards";

const VIEW_MS = 500;
const FEED_SIZE = 6;
const ASSIST_MS = 10_000;
const ASSIST_POINTS = 4;
const KILL = { base: 10, streak: 2, max: 30 } as const;
const FARM = { windowMs: 3 * 60_000, scored: 2 } as const;
const DAMAGE_PER_POINT = 10_000;
const TAKEN_PER_POINT = 20_000;
const HEALED_PER_POINT = 10_000;

/** One seat of a match. It outlives the connection of the player who sits in it. */
export type TongLieuSeat = {
  id: string;
  name: string;
  side: SideId;
  bot: boolean;
  earned: number;
  dealt: number;
  taken: number;
  healed: number;
  kills: number;
  deaths: number;
  assists: number;
  streak: number;
  hurtBy: Map<string, number>;
  /** When this seat felled each opponent. */
  felled: Map<string, number[]>;
  absentSince?: number;
};
export type TongLieuFighter = FieldFighter & { side: SideId; seat: TongLieuSeat };
type Cauldron = ArenaPoint & { id: LaneId; name: string; owner?: SideId; taking?: SideId; progress: number; paidAt: number };
export type TongLieuCauldron = Readonly<Cauldron>;

const isBot = (id: string) => id.startsWith(BOT_ID_PREFIX);
const camps = { lieu: TONGLIEU_SIDES[0].camp, tong: TONGLIEU_SIDES[1].camp };
const gap = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(from.x - to.x, from.z - to.z);
export const seatPoints = (seat: TongLieuSeat) => seat.earned + Math.floor(seat.dealt / DAMAGE_PER_POINT) +
  Math.floor(seat.taken / TAKEN_PER_POINT) + Math.floor(seat.healed / HEALED_PER_POINT);

export function createTongLieuField({ terrain, now: startedAt, random = Math.random, announce = () => {}, keepRewards = () => {} }: {
  terrain: WorldGeometry["maps"]["tonglieu"]; now: number; random?: () => number; announce?: (text: string) => void;
  /** Called once a match has paid out, to put the rewards somewhere safe. */
  keepRewards?: (rewards: ReadonlyMap<string, TongLieuReward>) => void;
}) {
  const fighters = new Map<PeerRecipient, TongLieuFighter>();
  const signups = new Map<string, { name: string; at: number }>();
  /** Those turned away from a full match go first next time. */
  const priority = new Set<string>();
  const seats = new Map<string, TongLieuSeat>();
  const rewards = new Map<string, TongLieuReward>();
  const points: Record<SideId, number> = { lieu: 0, tong: 0 };
  let cauldrons: Cauldron[] = [];
  let trio: { side: SideId; since: number } | undefined;
  let phase: TongLieuPhase = "idle";
  let until = 0;
  let clock = startedAt;
  /** A window that has already been used, or skipped by an early start. */
  let usedWindow = -Infinity;
  let result: TongLieuResult | undefined;
  let feed: TongLieuShared["feed"] = [];
  let feedId = 0;
  let publicView: TongLieuShared | undefined;
  let viewAt = -Infinity;
  let ranks = new Map<string, number>();
  const structuresHunt = createTongLieuHunt(terrain, { destroyed });
  const { hunt } = structuresHunt;

  const members = (side: SideId) => [...seats.values()].filter(seat => seat.side === side && seat.absentSince === undefined).length;

  function report(text: string) {
    feed = [...feed, { id: ++feedId, text }].slice(-FEED_SIZE);
    viewAt = -Infinity;
  }

  function open(mob: Structure) {
    if (phase !== "fight" || mob.hp <= 0) return false;
    if (!mob.place) return true;
    if (mob.place.kind === "outer") return true;
    if (mob.place.kind === "chu-soai") return structuresHunt.standing(mob.side, kind => kind !== "outer" && kind !== "chu-soai") === 0;
    return structuresHunt.standing(mob.side, kind => kind === "outer") === 0 && points[otherSide(mob.side)] >= TONGLIEU_GATE_POINTS;
  }

  function award(side: SideId, amount: number) {
    const before = points[side];
    points[side] += amount;
    if (before < TONGLIEU_GATE_POINTS && points[side] >= TONGLIEU_GATE_POINTS) {
      report(structuresHunt.standing(otherSide(side), kind => kind === "outer") ? `Phe ${sideName(side)} đạt ${TONGLIEU_GATE_POINTS} điểm, còn phải phá hết tháp ngoài.`
        : `Tháp Tứ Tượng của phe ${sideName(otherSide(side))} đã mở!`);
    }
  }

  function destroyed(structure: Structure, by?: string) {
    const attackers = otherSide(structure.side);
    if (!structure.place) {
      report(`${structure.spawn.name} đã bị phá hủy.`);
      return;
    }
    const { kind, name } = structure.place;
    const rule = STRUCTURE_RULES[kind];
    let total = 0;
    for (const amount of structure.credit.values()) total += amount;
    for (const [id, amount] of structure.credit) {
      const seat = seats.get(id);
      if (seat) seat.earned += Math.round(rule.own * amount / total) * (id === by ? 2 : 1);
    }
    const enough = points[attackers] >= TONGLIEU_GATE_POINTS;
    const hero = by && seats.get(by)?.name;
    report(hero ? `${hero} phá ${name}!` : `${name} đã đổ!`);
    // Reaching the mark with this very tower opens the next line too, and `award` says so itself.
    award(attackers, rule.team);
    if (kind === "chu-soai") { finish("commander", attackers); return; }
    if (kind === "outer") {
      if (!structuresHunt.standing(structure.side, other => other === "outer") && enough) report(`Tháp Tứ Tượng của phe ${sideName(structure.side)} đã mở!`);
    } else if (!structuresHunt.standing(structure.side, other => other !== "outer" && other !== "chu-soai")) report(`Chủ soái phe ${sideName(structure.side)} đã lộ diện!`);
  }

  function rankings(): TongLieuRow[] {
    return TONGLIEU_SIDES.flatMap(({ id: side }) => [...seats.values()].filter(seat => seat.side === side)
      .map(seat => ({ seat, points: seatPoints(seat) })).sort((left, right) => right.points - left.points || right.seat.kills - left.seat.kills)
      .map(({ seat, points: total }, index): TongLieuRow => ({ id: seat.id, name: seat.name, side, rank: index + 1, points: total,
        kills: seat.kills, deaths: seat.deaths, assists: seat.assists })));
  }

  function decide() {
    const cardinals = (side: SideId) => structuresHunt.structures().filter(mob => mob.side === side && mob.place!.kind !== "outer" && mob.place!.kind !== "chu-soai");
    const measures: [TongLieuEnding, (side: SideId) => number][] = [
      ["commander-health", side => structuresHunt.structure(side + "-chu-soai")!.hp],
      ["towers", side => cardinals(side).filter(mob => mob.hp > 0).length],
      ["tower-health", side => cardinals(side).reduce((sum, mob) => sum + mob.hp, 0)],
      ["points", side => points[side]],
    ];
    for (const [ending, measure] of measures) {
      const lead = measure("lieu") - measure("tong");
      if (lead) { finish(ending, lead > 0 ? "lieu" : "tong"); return; }
    }
    finish("draw");
  }

  function finish(ending: TongLieuEnding, winner?: SideId) {
    if (phase !== "fight") return;
    phase = "result";
    until = clock + TONGLIEU_RESULT_MS;
    const rows = rankings();
    const paid = new Map<string, TongLieuReward>();
    result = { winner, ending, rows };
    for (const row of rows) {
      const seat = seats.get(row.id)!;
      if (seat.bot || row.points < TONGLIEU_MIN_POINTS) continue;
      if (seat.absentSince !== undefined && clock > seat.absentSince + TONGLIEU_ABSENCE_MS) continue;
      const won = row.side === winner;
      paid.set(seat.id, { at: clock, won, rank: row.rank, points: row.points, items: rollTongLieuReward(row.rank, won, random) });
    }
    for (const [id, reward] of paid) rewards.set(id, reward);
    if (paid.size) keepRewards(paid);
    const text = winner ? `Phe ${sideName(winner)} thắng trận Tống Liêu: ${TONGLIEU_ENDINGS[ending]}.` : "Trận Tống Liêu kết thúc với kết quả hòa.";
    report(text);
    announce(text);
  }

  function openSignup(closesAt: number) {
    phase = "signup";
    until = closesAt;
    signups.clear();
    result = undefined;
    announce("Tống Liêu Đại Chiến mở đăng ký! Tìm Sứ Giả Tống Liêu ở Lạc Dương để ghi danh.");
    viewAt = -Infinity;
  }

  function rest() {
    phase = "idle";
    seats.clear();
    ranks.clear();
    until = nextWindow().opensAt;
    viewAt = -Infinity;
  }

  function nextWindow() {
    const next = tongLieuWindow(clock);
    // The window that produced the last match does not open twice.
    return next.opensAt > usedWindow ? next : tongLieuWindow(next.closesAt);
  }

  function shuffle<Item>(items: Item[]) {
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  }

  function seatOf(id: string, name: string, side: SideId): TongLieuSeat {
    const seat: TongLieuSeat = { id, name, side, bot: isBot(id), earned: 0, dealt: 0, taken: 0, healed: 0, kills: 0, deaths: 0, assists: 0, streak: 0,
      hurtBy: new Map(), felled: new Map() };
    seats.set(id, seat);
    return seat;
  }

  function begin() {
    const waiting = [...signups].sort(([left, first], [right, second]) => Number(priority.has(right)) - Number(priority.has(left)) || first.at - second.at);
    signups.clear();
    if (!waiting.length) {
      announce("Trận Tống Liêu không mở vì chưa có ai ghi danh.");
      rest();
      return;
    }
    const chosen = waiting.slice(0, TONGLIEU_TEAM_SIZE * 2);
    priority.clear();
    for (const [id] of waiting.slice(chosen.length)) priority.add(id);
    fighters.clear();
    seats.clear();
    structuresHunt.reset();
    points.lieu = points.tong = 0;
    cauldrons = TONGLIEU_CAULDRONS.map(place => ({ ...place, progress: 0, paidAt: 0 }));
    trio = undefined;
    feed = [];
    const first: SideId = random() < 0.5 ? "lieu" : "tong";
    shuffle(chosen).forEach(([id, { name }], index) => {
      // A seat counts as empty until its player has walked in.
      seatOf(id, name, index % 2 ? otherSide(first) : first).absentSince = clock;
    });
    phase = "prep";
    until = clock + TONGLIEU_PREP_MS;
    announce("Trận Tống Liêu bắt đầu! Hai phe đang tập hợp ở trại.");
  }

  function updateCauldrons(seconds: number) {
    const standing = [...fighters.values()].flatMap(fighter => {
      const { position, alive } = fighter.world.warPosition(clock);
      return alive ? [{ fighter, position }] : [];
    });
    for (const cauldron of cauldrons) {
      const near = standing.filter(({ position }) => gap(position, cauldron) <= TONGLIEU_CAPTURE_RADIUS);
      const sides = new Set(near.map(({ fighter }) => fighter.side));
      if (sides.size === 1) {
        const [side] = sides;
        if (side === cauldron.owner) { cauldron.taking = undefined; cauldron.progress = 0; }
        else {
          if (cauldron.taking !== side) { cauldron.taking = side; cauldron.progress = 0; }
          cauldron.progress += seconds * 1_000;
          if (cauldron.progress >= TONGLIEU_CAPTURE_MS) {
            cauldron.owner = side;
            cauldron.taking = undefined;
            cauldron.progress = 0;
            cauldron.paidAt = clock;
            award(side, TONGLIEU_CAPTURE_POINTS.team);
            for (const { fighter } of near) fighter.seat.earned += TONGLIEU_CAPTURE_POINTS.own;
            report(`Phe ${sideName(side)} chiếm ${cauldron.name}.`);
          }
        }
      } else if (!sides.size) { cauldron.taking = undefined; cauldron.progress = 0; }
      while (cauldron.owner && clock >= cauldron.paidAt + TONGLIEU_HOLD.everyMs) {
        cauldron.paidAt += TONGLIEU_HOLD.everyMs;
        award(cauldron.owner, TONGLIEU_HOLD.points);
      }
    }
    const owner = cauldrons.every(cauldron => cauldron.owner && cauldron.owner === cauldrons[0].owner) ? cauldrons[0].owner : undefined;
    if (!owner) trio = undefined;
    else if (trio?.side !== owner || structuresHunt.cart(owner)) trio = { side: owner, since: clock };
    else if (clock >= trio.since + TONGLIEU_CART.holdMs) {
      structuresHunt.sendCart(owner, clock);
      trio.since = clock;
      report(`Xe của phe ${sideName(owner)} xuất trận ở đường giữa!`);
    }
  }

  function targets(): StructureTarget[] {
    return [...fighters.values()].flatMap(({ side, world, protectedUntil }) => {
      const player = protectedUntil > clock ? undefined : world.huntPlayer();
      return player?.alive && !player.hidden ? [{ id: player.id, side, position: player.position, maxHp: world.combatState().player.maxHp,
        damage: (amount: number, mobId: string) => player.damage(amount, mobId), afflict: world.afflict.bind(world) }] : [];
    });
  }

  function publish() {
    if (clock < viewAt + VIEW_MS && publicView) return;
    viewAt = clock;
    const live = phase === "prep" || phase === "fight" || phase === "result";
    if (live && phase !== "result") ranks = new Map(rankings().map(row => [row.id, row.rank]));
    const percent = (mob: Structure) => mob.hp <= 0 ? 0 : Math.max(0.1, Math.round(1_000 * mob.hp / mob.spawn.maxHp) / 10);
    const next: TongLieuShared = {
      phase, until, signups: signups.size,
      teams: live ? TONGLIEU_SIDES.map(({ id }) => ({ side: id, points: points[id], members: members(id) })) : [],
      structures: live ? TONGLIEU_STRUCTURES.map(({ id }) => { const mob = structuresHunt.structure(id)!; return { hp: percent(mob), open: open(mob) }; }) : [],
      cauldrons: live ? cauldrons.map(({ id, owner, taking, progress }) => ({ id, owner, taking, progress: Math.round(progress / 500) * 500 / TONGLIEU_CAPTURE_MS })) : [],
      carts: live ? TONGLIEU_SIDES.flatMap(({ id }) => { const cart = structuresHunt.cart(id); return cart ? [{ side: id, hp: percent(cart) }] : []; }) : [],
      feed: live ? feed : [],
      result,
    };
    if (JSON.stringify(next) !== JSON.stringify(publicView)) publicView = next;
  }

  rest();

  const field = {
    hunt,
    fighters,
    phase: () => phase,
    terrain,
    until: () => until,
    cauldrons: (): readonly TongLieuCauldron[] => cauldrons,
    structures: structuresHunt.structures,
    cart: structuresHunt.cart,
    points: (side: SideId) => points[side],
    isOpen: open,
    view: () => publicView,
    rank: (id: string) => ranks.get(id) ?? 0,
    pointsOf: (fighter: TongLieuFighter) => seatPoints(fighter.seat),
    fighter: (peer: PeerRecipient) => fighters.get(peer),
    /** Whether this fighter may hurt the structure now. */
    attackable(self: FieldFighter, mobId: string) {
      const mob = hunt.target(mobId) as Structure | undefined;
      return !!mob && mob.side !== self.team && open(mob);
    },
    rivals(self: FieldFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>): TongLieuFighter[] {
      if (phase !== "fight") return [];
      // Nobody can shoot out of a camp or into one.
      const inCamp = (side: SideId, point: ArenaPoint) => gap(point, camps[side]) < CAMP_RADIUS;
      if (inCamp(self.team as SideId, from)) return [];
      return nearestRivals(fighters.values(), self, from, now, wanted).filter(({ side, world }) => !inCamp(side, world.warPosition(now).position));
    },

    isSigned: (id: string) => signups.has(id),
    signup(id: string, name: string, now: number) {
      if (phase !== "signup") return false;
      if (!signups.has(id)) signups.set(id, { name, at: now });
      viewAt = -Infinity;
      return true;
    },
    cancel(id: string) {
      viewAt = -Infinity;
      return signups.delete(id);
    },
    /** The administrator's way to open registration outside the timetable. */
    openNow(now: number, signupMs = TONGLIEU_SIGNUP_MS) {
      if (phase !== "idle") return false;
      clock = now;
      openSignup(now + signupMs);
      return true;
    },

    /** The seat waiting for someone who is not on the field yet. */
    seatFor(id: string) {
      const seat = phase === "prep" || phase === "fight" ? seats.get(id) : undefined;
      return seat?.absentSince !== undefined && (seat.bot || phase === "prep" || clock <= Math.max(seat.absentSince, until - TONGLIEU_FIGHT_MS) + TONGLIEU_ABSENCE_MS) ? seat : undefined;
    },
    /** Places that bots should take. */
    vacancies: (): Record<SideId, number> => phase === "prep" || phase === "fight"
      ? { lieu: Math.max(0, TONGLIEU_TEAM_SIZE - members("lieu") - expected("lieu")), tong: Math.max(0, TONGLIEU_TEAM_SIZE - members("tong") - expected("tong")) }
      : { lieu: 0, tong: 0 },
    enlist(id: string, name: string, side: SideId) {
      seatOf(id, name, side).absentSince = clock;
    },
    /** A bot that was called but is gone. */
    unseat(id: string) { if (seats.get(id)?.absentSince !== undefined) seats.delete(id); },
    /** How many more fighters a side has than it should, after a player came back to a seat a bot was keeping warm. */
    surplus: (side: SideId) => Math.max(0, members(side) - TONGLIEU_TEAM_SIZE),
    join(fighter: Omit<TongLieuFighter, "kills" | "deaths" | "team" | "side" | "seat" | "protectedUntil">, seat: TongLieuSeat, now: number) {
      seat.absentSince = undefined;
      const joined: TongLieuFighter = { ...fighter, team: seat.side, side: seat.side, seat, kills: seat.kills, deaths: seat.deaths, protectedUntil: now + TONGLIEU_PROTECT_MS };
      fighters.set(fighter.peerId, joined);
      return joined;
    },
    /** Someone who only lost the connection may come back. Anyone else gives up the seat and its reward. */
    leave(fighter: TongLieuFighter, now: number, coming: boolean) {
      fighters.delete(fighter.peerId);
      if (phase !== "prep" && phase !== "fight") return;
      if (coming && !fighter.seat.bot) fighter.seat.absentSince = now;
      else seats.delete(fighter.id);
    },
    /** Brings back what was kept before a restart. A match that ended since then counts more. */
    restoreRewards(kept: ReadonlyMap<string, TongLieuReward>) {
      for (const [id, reward] of kept) if (!rewards.has(id)) rewards.set(id, reward);
    },
    takeReward(id: string) {
      const reward = rewards.get(id);
      rewards.delete(id);
      return reward;
    },

    recordHit(self: TongLieuFighter, victim: TongLieuFighter, amount: number) {
      self.seat.dealt += amount;
      victim.seat.taken += amount;
      victim.seat.hurtBy.set(self.id, clock);
    },
    recordHeal(self: TongLieuFighter, amount: number) { self.seat.healed += amount; },
    recordKill(killer: TongLieuFighter, victim: TongLieuFighter) {
      const { seat } = killer;
      killer.lastVictim = victim.name;
      killer.kills = ++seat.kills;
      const recent = (seat.felled.get(victim.id) ?? []).filter(at => at > clock - FARM.windowMs);
      if (recent.length < FARM.scored) {
        const reward = Math.min(KILL.max, KILL.base + KILL.streak * seat.streak);
        seat.earned += reward;
        award(killer.side, reward);
        for (const [id, at] of victim.seat.hurtBy) {
          const helper = id !== killer.id && at > clock - ASSIST_MS ? seats.get(id) : undefined;
          if (helper) { helper.earned += ASSIST_POINTS; helper.assists++; }
        }
      }
      seat.felled.set(victim.id, [...recent, clock]);
      seat.streak++;
      report(`${killer.name} (${sideName(killer.side)}) đã hạ ${victim.name}${seat.streak >= 3 ? `, ${seat.streak} mạng liên tiếp` : ""}`);
      this.recordDeath(victim, true);
    },
    recordDeath(victim: TongLieuFighter, known = false) {
      victim.deaths = ++victim.seat.deaths;
      victim.fallen = true;
      victim.seat.streak = 0;
      victim.seat.hurtBy.clear();
      if (!known) report(`${victim.name} (${sideName(victim.side)}) gục dưới chân tháp`);
    },
    /** Returns the health the structure lost. */
    strike(self: TongLieuFighter, mobId: string, amount: number) {
      const mob = hunt.target(mobId) as Structure | undefined;
      if (!mob || mob.side === self.side || !open(mob) || amount <= 0) return 0;
      return structuresHunt.wound(mob, amount, clock, self.id);
    },

    camp: (side: SideId) => TONGLIEU_SIDES.find(({ id }) => id === side)!,
    /** Nobody walks into the camp of the other side, nor out of their own before the signal. */
    outOfBounds(self: TongLieuFighter, point: ArenaPoint) {
      if (phase === "prep") return gap(point, this.camp(self.side).camp) > CAMP_RADIUS;
      return gap(point, this.camp(otherSide(self.side)).camp) < CAMP_RADIUS;
    },

    update(now: number, seconds: number) {
      clock = now;
      if (phase === "idle") {
        const next = nextWindow();
        until = next.opensAt;
        if (now >= next.opensAt) { usedWindow = next.opensAt; openSignup(next.closesAt); }
      } else if (phase === "signup") {
        if (now >= until) begin();
      } else if (phase === "prep") {
        if (now >= until) {
          phase = "fight";
          until = now + TONGLIEU_FIGHT_MS;
          report("Khai chiến! Phá ba tháp ngoài của địch.");
        }
      } else if (phase === "fight") {
        structuresHunt.update(now, seconds, targets(), open);
        if (phase === "fight") updateCauldrons(seconds);
        if (phase === "fight" && now >= until) decide();
      } else if (now >= until) rest();
      publish();
    },
  };

  /** Those who have been called but are still on their way. A player is waited for only during the preparation. */
  function expected(side: SideId) {
    return [...seats.values()].filter(seat => seat.side === side && seat.absentSince !== undefined && (seat.bot || phase === "prep")).length;
  }

  return field;
}

export type TongLieuField = ReturnType<typeof createTongLieuField>;
