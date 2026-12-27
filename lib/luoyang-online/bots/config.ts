import { audit, luoyangDatabase, luoyangTransaction } from "../db";
import { GUILDS, type GuildId, type WarView } from "../guilds";
import { NOW_MS } from "../sqlite";
import type { TongLieuShared } from "../tonglieu";

export const MAX_BOTS = 80;
export type BotPlace = "war" | "city";
export type BotConfig = { guilds: Partial<Record<GuildId, number>>; place: BotPlace;
  /** Counts how often the administrator has opened Tống Liêu by hand. */
  tongLieuCalls?: number };
export type BotStatus = { bots: Record<GuildId, number>; players: number; war: Omit<WarView, "self"> | null;
  tonglieu?: Pick<TongLieuShared, "phase" | "until" | "signups" | "teams"> };

export const DEFAULT_BOTS: BotConfig = { guilds: { "thanh-long": 30, "bach-ho": 30 }, place: "city" };
/** A status older than this means the game server is not running. */
const STATUS_FRESH_MS = 8_000;

export const botTotal = (config: BotConfig) => GUILDS.reduce((sum, { id }) => sum + (config.guilds[id] ?? 0), 0);

export function validBotConfig(value: BotConfig) {
  return (value.place === "war" || value.place === "city") &&
    Object.entries(value.guilds).every(([id, count]) => GUILDS.some(guild => guild.id === id) && Number.isInteger(count) && count >= 0) &&
    botTotal(value) <= MAX_BOTS;
}

type Row = { config: string; bossCalls: number; status: string | null; statusAt: number | null; now: number };

async function readRow() {
  const { rows: [row] } = await luoyangDatabase().query<Row>(
    `SELECT config, boss_calls AS "bossCalls", status, status_at AS "statusAt", ${NOW_MS} AS now FROM luoyang_bot_control WHERE id = 1`);
  return row;
}

export async function readBotControl(): Promise<{ config: BotConfig; bossCalls: number }> {
  const row = await readRow();
  return row ? { config: JSON.parse(row.config), bossCalls: row.bossCalls } : { config: DEFAULT_BOTS, bossCalls: 0 };
}

export async function botOverview() {
  const row = await readRow();
  const fresh = !!row?.status && row.statusAt !== null && row.now - row.statusAt < STATUS_FRESH_MS;
  return { config: row ? JSON.parse(row.config) as BotConfig : DEFAULT_BOTS, status: fresh ? JSON.parse(row.status!) as BotStatus : null, max: MAX_BOTS };
}
export type BotOverview = Awaited<ReturnType<typeof botOverview>>;

export async function saveBotStatus(status: BotStatus) {
  await luoyangDatabase().query(
    `INSERT INTO luoyang_bot_control (id, config, status, status_at) VALUES (1, $1, $2, ${NOW_MS})
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, status_at = excluded.status_at`, [DEFAULT_BOTS, status]);
}

export function changeBots(change: (config: BotConfig) => BotConfig) {
  return luoyangTransaction(async db => {
    const { rows: [row] } = await db.query<{ config: string }>("SELECT config FROM luoyang_bot_control WHERE id = 1");
    const config = change(row ? JSON.parse(row.config) : DEFAULT_BOTS);
    if (!validBotConfig(config)) return;
    await db.query(`INSERT INTO luoyang_bot_control (id, config) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET config = excluded.config`, [config]);
    await audit(db, { type: "admin_bots", outcome: "ok", details: config });
    return config;
  });
}

export async function callWarBoss() {
  await luoyangTransaction(async db => {
    await db.query(`INSERT INTO luoyang_bot_control (id, config, boss_calls) VALUES (1, $1, 1)
      ON CONFLICT (id) DO UPDATE SET boss_calls = boss_calls + 1`, [DEFAULT_BOTS]);
    await audit(db, { type: "admin_war_boss", outcome: "ok" });
  });
}
