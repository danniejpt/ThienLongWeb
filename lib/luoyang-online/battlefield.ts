import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import type { ArenaPoint, PeerRecipient } from "../lac-duong-combat/model";
import type { SongshanMob, SongshanState } from "../lac-duong-combat/songshan";
import type { GuildId } from "./guilds";
import type { GameWorld } from "./world";

/** Bots fight like everyone else but leave no bags behind. */
export const BOT_ID_PREFIX = "bot:";
export const WAR_RELIVE_MS = 15_000;
export const WAR_PROTECT_MS = 10_000;
/** Rivals further away than this cannot be reached by any skill. */
export const WAR_REACH = 26;
/** The nearest rivals take part in a turn. Area skills hit at most fifteen. */
export const WAR_CROWD = 14;

/** What a player's world needs from the monsters and buildings of a map. */
export type Hunt = Pick<SongshanState, "inBossCombat" | "lifecycle" | "update" | "mobsNear" | "target" | "claimOwner" | "bossResources" |
  "bossStatuses" | "fightBoss" | "hit" | "healBoss" | "clampHealth" | "taunt" | "provoke" | "reservePickups" | "finishPickup" | "bagsFor" |
  "bags" | "leave" | "hasMovingMobNear" | "isClaimed" | "bossEffectSequence" | "bossEffects">;

/** Someone standing on a battlefield, as the player worlds see them. */
export type FieldFighter = {
  world: GameWorld;
  id: string;
  peerId: PeerRecipient;
  name: string;
  /** Fighters of another team are rivals. */
  team: string;
  kills: number;
  deaths: number;
  lastVictim?: string;
  /** Set once a fall has been scored, until the fighter stands again. */
  fallen?: true;
  protectedUntil: number;
};

/** Living rivals this fighter can act on, nearest first. Rivals named in `wanted` are kept whatever the crowd. */
export function nearestRivals<Fighter extends FieldFighter>(fighters: Iterable<Fighter>, self: FieldFighter, from: ArenaPoint, now: number,
  wanted: ReadonlySet<string>): Fighter[] {
  const near: { fighter: Fighter; gap: number }[] = [];
  for (const fighter of fighters) {
    if (fighter.team === self.team || fighter.protectedUntil > now) continue;
    const { position, alive } = fighter.world.warPosition(now);
    if (!alive) continue;
    const gap = Math.hypot(position.x - from.x, position.z - from.z);
    if (wanted.has(fighter.peerId)) near.push({ fighter, gap: gap - 1_000 });
    else if (gap <= WAR_REACH) near.push({ fighter, gap });
  }
  if (near.length > WAR_CROWD) near.sort((left, right) => left.gap - right.gap).length = WAR_CROWD;
  return near.map(({ fighter }) => fighter);
}

export type WarFighter = FieldFighter & {
  /** The field this fighter stands on. */
  field: Battlefield;
  guild: GuildId;
  gate: number;
};

export type NewFighter = Omit<WarFighter, "kills" | "deaths" | "field" | "team">;

/** What every field where guilds fight each other offers to the worlds of its fighters. */
export type Battlefield = {
  map: GameMapId;
  name: string;
  gates: readonly ArenaPoint[];
  /** Where in Lạc Dương fighters go in and come out. */
  entrance: ArenaPoint;
  hunt: Hunt;
  fighters: ReadonlyMap<PeerRecipient, WarFighter>;
  fighter(peer: PeerRecipient): WarFighter | undefined;
  join(fighter: NewFighter): WarFighter;
  leave(peer: PeerRecipient): void;
  rivals(self: WarFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>): WarFighter[];
  recordKill(killer: WarFighter, victim: WarFighter, now: number): void;
  /** A fall that no rival is credited for. */
  recordDeath(victim: WarFighter, now: number): void;
  recordDamage(fighter: WarFighter, mob: SongshanMob, amount: number): void;
  /** The fighter landed the last blow on this monster or building. */
  defeated(fighter: WarFighter, mob: SongshanMob, now: number): void;
  /** False for what belongs to the fighter's own side. */
  canStrike?(fighter: WarFighter, mob: SongshanMob): boolean;
};

/** Everybody on one field, and who can reach whom. */
export function createRoster() {
  const fighters = new Map<PeerRecipient, WarFighter>();
  return {
    fighters,
    fighter: (peer: PeerRecipient) => fighters.get(peer),
    add(field: Battlefield, fighter: NewFighter) {
      const joined: WarFighter = { ...fighter, team: fighter.guild, field, kills: 0, deaths: 0 };
      fighters.set(fighter.peerId, joined);
      return joined;
    },
    rivals: (self: WarFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>) => nearestRivals(fighters.values(), self, from, now, wanted),
  };
}
