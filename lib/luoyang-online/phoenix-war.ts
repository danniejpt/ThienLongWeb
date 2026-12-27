import { randomUUID } from "node:crypto";
import { LEVEL_11X_EQUIPMENT, rollHighLevelGemLoot, rollKimSiLoot, rollTenStarLoot, rollUpgradeLoot } from "../../app/(game)/(lac-duong)/equipment-state";
import { PHOENIX_CRYSTALS, PHOENIX_FLAG_POINT, PHOENIX_GATES, PHOENIX_NPC } from "../../app/(game)/(lac-duong)/phoenix-map";
import type { ArenaPoint, PeerRecipient } from "../lac-duong-combat/model";
import { createSongshanState, SONGSHAN_KNB, SONGSHAN_RULES, type SongshanLootItem, type SongshanMob, type SongshanSpawn } from "../lac-duong-combat/songshan";
import { BOT_ID_PREFIX, createRoster, type Battlefield, type NewFighter, type WarFighter } from "./battlefield";
import { GUILDS, guildName, type GuildId } from "./guilds";
import {
  PHOENIX_FIRST_CAPTURE_POINTS, PHOENIX_FLAG_POINTS, PHOENIX_FLAG_RANGE, PHOENIX_GOAL, phoenixCrystalModel, type PhoenixFlag, type PhoenixView,
} from "./phoenix";

/** The crystals cannot be touched this long after the first fighter arrives. */
export const PHOENIX_SEAL_MS = 15_000;
export const PHOENIX_LIMIT_MS = 20 * 60_000;
/** Time to read the result and pick up the prize before everybody goes home. */
export const PHOENIX_AFTERMATH_MS = 45_000;
export const PHOENIX_CRYSTAL_BACK_MS = 15_000;
export const PHOENIX_FLAG_BACK_MS = 45_000;
export const PHOENIX_CRYSTAL_HP = 1_000_000;
/** Killing the same rival again this soon does not count toward the ranking. */
export const PHOENIX_SAME_VICTIM_MS = 100_000;
/** A crystal nobody has struck for this long is whole again. */
const REPAIR_AFTER_MS = 12_000;
const DELIVERY_RANGE = 8;
const POINT_MS = 1_000;
const VIEW_MS = 500;
const FEED_SIZE = 5;
const RANKING_SIZE = 10;
/** Prizes go to those who did something and stayed for a good part of the match. */
const PRIZE_PRESENCE = 1 / 3;
const PRIZE_CRYSTAL_DAMAGE = PHOENIX_CRYSTAL_HP * 0.05;

const CRYSTAL_TYPE = 9_100;

type Contribution = { id: string; name: string; guild: GuildId; kills: number; deaths: number; captures: number; flags: number; damage: number;
  presentMs: number; victims: Map<string, number> };
type Crystal = { spawn: SongshanSpawn; place: (typeof PHOENIX_CRYSTALS)[number]; owner?: GuildId; next?: GuildId; claimed?: true; life: string };
type Match = { id: string; startedAt: number; opensAt: number; endsAt: number; over?: { at: number; winner?: GuildId; contested: boolean } };

const gap = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(from.x - to.x, from.z - to.z);

function crystalSpawn({ id, name, x, z }: (typeof PHOENIX_CRYSTALS)[number], index: number): SongshanSpawn {
  return { id: "tru-" + id, typeId: CRYSTAL_TYPE + index, modelId: phoenixCrystalModel(), name, title: "Chưa có chủ", level: 100, maxHp: PHOENIX_CRYSTAL_HP,
    experience: 0, elite: false, noHealing: true, structure: { respawnMs: PHOENIX_CRYSTAL_BACK_MS }, baseAi: 1, attack: 0, defense: 600, magicDefense: 600,
    attackMs: 1_000, attackCooldownMs: 1_000, x, z, heading: 0 };
}

export function createPhoenixField(random: () => number, announce: (text: string) => void = () => {}) {
  const roster = createRoster();
  const { fighters } = roster;
  const hunt = createSongshanState({ ...SONGSHAN_RULES, bagLifetimeMs: PHOENIX_AFTERMATH_MS }, random);
  hunt.initialize(PHOENIX_CRYSTALS.map(crystalSpawn), {});
  const crystals: Crystal[] = [...hunt.mobs()].map((mob, index) => ({ spawn: mob.spawn, place: PHOENIX_CRYSTALS[index], life: mob.id }));
  const points = new Map<GuildId, number>(GUILDS.map(guild => [guild.id, 0]));
  /** Kept by player, so that leaving and coming back loses nothing. */
  const contributions = new Map<string, Contribution>();
  const paid = new Set<string>();
  let match: Match | undefined;
  let flag: { state: "away"; backAt: number } | { state: "standing" | "dropped"; point: ArenaPoint } | { state: "carried"; by: WarFighter } =
    { state: "standing", point: PHOENIX_FLAG_POINT };
  let feed: PhoenixView["feed"] = [];
  let feedId = 0;
  let pointsAt = 0;
  let publicView: PhoenixView | undefined;
  let viewAt = -Infinity;
  let clock = 0;

  const running = () => !!match && !match.over;
  const sealed = () => !running() || clock < match!.opensAt;

  function report(text: string) {
    feed = [...feed, { id: ++feedId, text }].slice(-FEED_SIZE);
    viewAt = -Infinity;
  }

  function contribution(fighter: WarFighter) {
    let entry = contributions.get(fighter.id);
    // Changing sides starts from nothing.
    if (!entry || entry.guild !== fighter.guild) {
      entry = { id: fighter.id, name: fighter.name, guild: fighter.guild, kills: 0, deaths: 0, captures: 0, flags: 0, damage: 0, presentMs: 0, victims: new Map() };
      contributions.set(fighter.id, entry);
    }
    return entry;
  }

  function show(crystal: Crystal) {
    crystal.spawn.modelId = phoenixCrystalModel(crystal.owner);
    crystal.spawn.title = crystal.owner ? guildName(crystal.owner) : "Chưa có chủ";
  }

  function reset() {
    match = undefined;
    contributions.clear();
    paid.clear();
    feed = [];
    flag = { state: "standing", point: PHOENIX_FLAG_POINT };
    for (const guild of GUILDS) points.set(guild.id, 0);
    for (const crystal of crystals) {
      crystal.owner = crystal.next = crystal.claimed = undefined;
      show(crystal);
    }
    hunt.rebuild(clock);
    [...hunt.mobs()].forEach(mob => { crystals.find(({ spawn }) => spawn === mob.spawn)!.life = mob.id; });
    viewAt = -Infinity;
  }

  function start(now: number) {
    reset();
    match = { id: randomUUID(), startedAt: now, opensAt: now + PHOENIX_SEAL_MS, endsAt: now + PHOENIX_LIMIT_MS };
    flag = { state: "away", backAt: now + PHOENIX_FLAG_BACK_MS };
    pointsAt = match.opensAt;
    announce("Phượng Hoàng Cổ Thành đã mở! Tìm Sứ Giả Phượng Hoàng ở Lạc Dương để vào đoạt trụ, cướp cờ.");
  }

  const members = (guild: GuildId) => [...fighters.values()].filter(fighter => fighter.guild === guild).length;
  const active = (entry: Contribution) => !!match && entry.presentMs >= (match.over!.at - match.startedAt) * PRIZE_PRESENCE &&
    (entry.kills > 0 || entry.captures > 0 || entry.flags > 0 || entry.damage >= PRIZE_CRYSTAL_DAMAGE);
  /** The deeds that pay this fighter for the match that just ended. */
  function earned(fighter: WarFighter) {
    const entry = contributions.get(fighter.id);
    return match?.over?.contested && entry?.guild === fighter.guild && active(entry) ? entry : undefined;
  }
  const ranking = () => [...contributions.values()].filter(entry => entry.kills > 0)
    .sort((left, right) => right.kills - left.kills || left.deaths - right.deaths).slice(0, RANKING_SIZE);

  function finish(now: number) {
    const order = [...points].sort((left, right) => right[1] - left[1]);
    const winner = order[0][1] > order[1][1] ? order[0][0] : undefined;
    match!.over = { at: now, winner, contested: false };
    match!.over.contested = new Set([...contributions.values()].filter(active).map(entry => entry.guild)).size > 1;
    flag = { state: "standing", point: PHOENIX_FLAG_POINT };
    const text = winner ? `${guildName(winner)} chiếm trọn Phượng Hoàng Cổ Thành với ${Math.round(points.get(winner)!)} điểm!`
      : "Trận Phượng Hoàng Cổ Thành khép lại với kết quả hòa.";
    report(text);
    announce(text);
  }

  function score(guild: GuildId, amount: number) {
    points.set(guild, Math.min(PHOENIX_GOAL, points.get(guild)! + amount));
  }

  /** The banner stays where its bearer fell, and goes home when the bearer left the field. */
  function dropFlag(fighter: WarFighter, now: number, point?: ArenaPoint) {
    if (flag.state !== "carried" || flag.by !== fighter) return;
    flag = point ? { state: "dropped", point } : { state: "away", backAt: now + PHOENIX_FLAG_BACK_MS };
    report(point ? `${fighter.name} đánh rơi Phượng Hoàng Kỳ!` : "Phượng Hoàng Kỳ quay về giữa thành.");
  }

  function fall(victim: WarFighter, now: number) {
    victim.deaths++;
    victim.fallen = true;
    contribution(victim).deaths++;
    dropFlag(victim, now, { ...victim.world.warPosition(now).position });
  }

  function flagView(now: number): PhoenixFlag {
    if (flag.state === "away") return { ...PHOENIX_FLAG_POINT, state: "away", backAt: flag.backAt };
    if (flag.state !== "carried") return { ...flag.point, state: flag.state };
    const { x, z } = flag.by.world.warPosition(now).position;
    return { x: Math.round(x), z: Math.round(z), state: "carried", peer: flag.by.peerId, name: flag.by.name, guild: flag.by.guild };
  }

  const field = {
    map: "phuonghoang",
    name: "Phượng Hoàng Cổ Thành",
    gates: PHOENIX_GATES,
    entrance: { x: PHOENIX_NPC.point.x, z: PHOENIX_NPC.point.z - 2 },
    hunt, fighters, fighter: roster.fighter,
    rivals: (self: WarFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>) => running() ? roster.rivals(self, from, now, wanted) : [],
    join(fighter: NewFighter): WarFighter {
      const joined = roster.add(field, fighter);
      const past = contributions.get(fighter.id);
      if (past?.guild === fighter.guild) Object.assign(joined, { kills: past.kills, deaths: past.deaths });
      viewAt = -Infinity;
      return joined;
    },
    leave(peer: PeerRecipient) {
      const fighter = fighters.get(peer);
      if (!fighter) return;
      dropFlag(fighter, clock);
      fighters.delete(peer);
      viewAt = -Infinity;
    },
    recordKill(killer: WarFighter, victim: WarFighter, now: number) {
      const entry = contribution(killer);
      const last = entry.victims.get(victim.id);
      killer.lastVictim = victim.name;
      if (last === undefined || now >= last + PHOENIX_SAME_VICTIM_MS) {
        entry.victims.set(victim.id, now);
        entry.kills++;
        killer.kills++;
      }
      report(`${killer.name} (${guildName(killer.guild)}) đã hạ ${victim.name}`);
      fall(victim, now);
    },
    recordDeath: fall,
    recordDamage(fighter: WarFighter, _mob: SongshanMob, amount: number) { contribution(fighter).damage += amount; },
    canStrike(fighter: WarFighter, mob: SongshanMob) {
      return !sealed() && crystals.find(({ spawn }) => spawn === mob.spawn)?.owner !== fighter.guild;
    },
    defeated(fighter: WarFighter, mob: SongshanMob) {
      const crystal = crystals.find(({ spawn }) => spawn === mob.spawn);
      if (!crystal || !running()) return;
      crystal.owner = undefined;
      crystal.next = fighter.guild;
      contribution(fighter).captures++;
      if (!crystal.claimed) {
        crystal.claimed = true;
        score(fighter.guild, PHOENIX_FIRST_CAPTURE_POINTS);
      }
      report(`${guildName(fighter.guild)} chiếm ${crystal.place.name} (${crystal.place.place})`);
    },
    /** Lifts the banner. Returns why it cannot be done, if so. */
    takeFlag(fighter: WarFighter, now: number): string | undefined {
      if (!running()) return "Trận đấu chưa diễn ra.";
      if (flag.state === "carried") return flag.by === fighter ? "Các hạ đang giữ cờ rồi." : `${flag.by.name} đang giữ cờ.`;
      if (flag.state === "away") return "Phượng Hoàng Kỳ chưa xuất hiện.";
      const { position, alive } = fighter.world.warPosition(now);
      if (!alive || gap(position, flag.point) > PHOENIX_FLAG_RANGE) return "Hãy tới gần Phượng Hoàng Kỳ.";
      flag = { state: "carried", by: fighter };
      fighter.protectedUntil = 0;
      report(`${fighter.name} (${guildName(fighter.guild)}) đoạt được Phượng Hoàng Kỳ!`);
    },
    carrying: (fighter: WarFighter) => flag.state === "carried" && flag.by === fighter,
    rewarded: (fighter: WarFighter) => !!earned(fighter),
    /** What this player earned in the match that just ended. Asking again gives nothing. */
    takePrize(fighter: WarFighter): { id: string; items: SongshanLootItem[] } | undefined {
      if (!match?.over || fighter.id.startsWith(BOT_ID_PREFIX) || paid.has(fighter.id)) return;
      paid.add(fighter.id);
      const entry = earned(fighter);
      if (!entry) return;
      return { id: `phoenix:${match.id}:${feedId}:${paid.size}`, items: rollPhoenixPrize(random, entry.guild === match.over.winner, ranking().indexOf(entry)) };
    },
    /** The match is over and everybody should be on the way home. */
    closing: () => !!match?.over && clock >= match.over.at + PHOENIX_AFTERMATH_MS,
    running,
    /** Whether bots should come: a match is on and somebody other than a bot takes part. */
    wantsBots: () => running() && [...fighters.values()].some(fighter => !fighter.id.startsWith(BOT_ID_PREFIX)),
    crystals: () => crystals.map(({ spawn: { x, z }, owner, next, life }) => ({ x, z, owner, next, standing: (hunt.target(life)?.hp ?? 0) > 0 })),
    contributionOf: (id: string) => contributions.get(id),
    update(now: number) {
      const elapsed = Math.max(0, now - clock);
      clock = now;
      for (const mob of hunt.mobs()) {
        const crystal = crystals.find(({ spawn }) => spawn === mob.spawn)!;
        if (mob.id !== crystal.life) {
          // The crystal is back, now under its new owner.
          crystal.life = mob.id;
          crystal.owner = crystal.next;
          crystal.next = undefined;
          show(crystal);
          viewAt = -Infinity;
        } else if (mob.hp > 0 && mob.hp < mob.spawn.maxHp && now >= (mob.hitAt ?? 0) + REPAIR_AFTER_MS) hunt.repair(mob.id);
      }
      if (!match) { if (fighters.size) start(now); }
      else if (!fighters.size) { if (!match.over || field.closing()) reset(); }
      else if (!match.over) {
        for (const fighter of fighters.values()) contribution(fighter).presentMs += Math.min(elapsed, 1_000);
        if (flag.state === "away" && now >= flag.backAt) {
          flag = { state: "standing", point: PHOENIX_FLAG_POINT };
          report("Phượng Hoàng Kỳ đã xuất hiện giữa thành!");
        }
        if (flag.state === "carried") {
          const { by } = flag;
          const { position, alive } = by.world.warPosition(now);
          const home = alive && field.crystals().find(crystal => crystal.standing && crystal.owner === by.guild && gap(crystal, position) <= DELIVERY_RANGE);
          if (home) {
            score(by.guild, PHOENIX_FLAG_POINTS);
            contribution(by).flags++;
            flag = { state: "away", backAt: now + PHOENIX_FLAG_BACK_MS };
            report(`${by.name} mang cờ về trụ, ${guildName(by.guild)} thêm ${PHOENIX_FLAG_POINTS} điểm!`);
          }
        }
        for (; pointsAt + POINT_MS <= now; pointsAt += POINT_MS) {
          for (const { owner, standing } of field.crystals()) if (owner && standing) score(owner, 1);
        }
        if (now >= match.endsAt || Math.max(...points.values()) >= PHOENIX_GOAL) finish(now);
      }
      if (now < viewAt + VIEW_MS && publicView) return;
      viewAt = now;
      const next: PhoenixView = {
        phase: !match ? "idle" : match.over ? "over" : now < match.opensAt ? "sealed" : "running",
        ...(match && { until: match.over ? match.over.at + PHOENIX_AFTERMATH_MS : now < match.opensAt ? match.opensAt : match.endsAt }),
        scores: GUILDS.map(({ id }) => ({ guild: id, members: members(id), points: points.get(id)!, crystals: crystals.filter(({ owner }) => owner === id).length })),
        crystals: crystals.map(({ place, owner, next: taker, life }) => {
          const mob = hunt.target(life)!;
          return { id: place.id, owner: owner ?? taker, health: Math.ceil(mob.hp / mob.spawn.maxHp * 100), ...(mob.hp <= 0 && { backAt: mob.respawnAt }) };
        }),
        flag: flagView(now),
        ranking: ranking().map(({ name, guild, kills }) => ({ name, guild, kills })),
        ...(match?.over?.winner && { winner: match.over.winner }),
        ...(match?.over && !match.over.contested && { uncontested: true as const }),
        feed,
      };
      if (JSON.stringify(next) !== JSON.stringify(publicView)) publicView = next;
    },
    view: () => publicView,
  } satisfies Battlefield & Record<string, unknown>;
  return field;
}

/** The winning guild gets more, and so do the ten best killers. 11x gear is rarer here than from the boss. */
export function rollPhoenixPrize(random: () => number, won: boolean, rank: number): SongshanLootItem[] {
  const items: SongshanLootItem[] = [{ itemId: SONGSHAN_KNB, quantity: 1, knbValue: won ? 10_000 : 1_000 }];
  const ranked = rank >= 0;
  if (ranked) items.push({ itemId: SONGSHAN_KNB, quantity: 1, knbValue: rank < 3 ? 5_000 : 1_000 });
  if (random() < (won ? 0.3 : 0.1)) items.push(rollHighLevelGemLoot(8, random));
  if (random() < (won ? 0.2 : 0.05)) items.push(rollTenStarLoot(random));
  if (random() < (won ? 0.03 : 0) + (rank === 0 ? 0.03 : 0)) items.push(rollTenStarLoot(random, LEVEL_11X_EQUIPMENT));
  if (random() < (won ? 0.01 : 0) + (rank === 0 ? 0.01 : 0)) items.push(rollKimSiLoot(random));
  for (let left = (won ? 1 : 0) + (ranked ? 1 : 0) + (rank === 0 ? 1 : 0); left > 0; left--) items.push(rollUpgradeLoot(random));
  return items;
}

export type PhoenixField = ReturnType<typeof createPhoenixField>;
