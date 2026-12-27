import type { CrystalId } from "../../app/(game)/(lac-duong)/phoenix-map";
import { GUILDS, type GuildId } from "./guilds";

export const PHOENIX_GOAL = 2_000;
export const PHOENIX_FLAG_POINTS = 120;
export const PHOENIX_FIRST_CAPTURE_POINTS = 100;
/** How close a player must be to the banner to lift it. */
export const PHOENIX_FLAG_RANGE = 5;

export const GUILD_COLORS: Record<GuildId, number> = { "thanh-long": 0x3aa7ff, "bach-ho": 0xf4f1e6, "chu-tuoc": 0xff4a26 };
export const PHOENIX_NEUTRAL_COLOR = 0xb08cff;
/** Numbers of the models built in phoenix-scene.ts: a crystal without an owner, then one for each guild. */
export const phoenixCrystalModel = (owner?: GuildId) => 9_100 + (owner ? 1 + GUILDS.findIndex(guild => guild.id === owner) : 0);

export type PhoenixScore = { guild: GuildId; members: number; points: number; crystals: number };
export type PhoenixCrystal = { id: CrystalId; owner?: GuildId;
  /** Health in percent. Zero while the crystal is down. */
  health: number; backAt?: number };
export type PhoenixFlag = { x: number; z: number } & (
  | { state: "away"; backAt: number }
  | { state: "standing" | "dropped" }
  | { state: "carried"; peer: string; name: string; guild: GuildId });

/** What the panel, the map and the scene show. A new object is made only when something in it changed. */
export type PhoenixView = {
  /** Nobody is inside, the crystals are still sealed, the fight is on, or the result is shown. */
  phase: "idle" | "sealed" | "running" | "over";
  /** When this phase ends. */
  until?: number;
  scores: readonly PhoenixScore[];
  crystals: readonly PhoenixCrystal[];
  flag: PhoenixFlag;
  ranking: readonly { name: string; guild: GuildId; kills: number }[];
  /** Missing after a draw. */
  winner?: GuildId;
  /** Only one guild fought, so the match pays nobody. */
  uncontested?: true;
  feed: readonly { id: number; text: string }[];
  /** Present while the player stands on the field. */
  self?: { kills: number; deaths: number; captures: number; flags: number; reviveAt?: number; protectedUntil?: number; carrying?: true;
    /** The match is over and this player did enough to be paid. */
    rewarded?: true;
    /** The bag with the prize still lies on the ground. */
    prize?: string };
};

export type PhoenixIntent =
  | { type: "join"; guild: GuildId }
  | { type: "enter"; gate: number | null }
  | { type: "flag" }
  | { type: "leave" };
