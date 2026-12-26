export const GUILDS = [
  { id: "thanh-long", name: "Thanh Long Bang", short: "Thanh Long" },
  { id: "bach-ho", name: "Bạch Hổ Bang", short: "Bạch Hổ" },
  { id: "chu-tuoc", name: "Chu Tước Bang", short: "Chu Tước" },
] as const;

export type GuildId = (typeof GUILDS)[number]["id"];

export const isGuildId = (value: unknown): value is GuildId => GUILDS.some(guild => guild.id === value);
export const guildName = (id: GuildId) => GUILDS.find(guild => guild.id === id)!.name;

/** Each guild gathers at a gate of its own. The fourth gate stays free. */
export const guildGate = (id: GuildId) => GUILDS.findIndex(guild => guild.id === id);

export type WarScore = { guild: GuildId; members: number; kills: number; bossDamage: number };

/** What the guild war panel shows. A new object is made only when something in it changed. */
export type WarView = {
  scores: readonly WarScore[];
  boss: { name: string; hp: number; maxHp: number; nextAt?: number };
  /** Present while the player stands on the battlefield. */
  self?: { kills: number; deaths: number; reviveAt?: number; protectedUntil?: number };
  feed: readonly { id: number; text: string }[];
};

export type WarIntent =
  | { type: "join"; guild: GuildId }
  | { type: "enter"; gate: number | null }
  | { type: "call" }
  | { type: "leave" };
