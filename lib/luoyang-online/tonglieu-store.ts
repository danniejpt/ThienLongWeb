import { luoyangDatabase, luoyangTransaction } from "./db";
import type { TongLieuReward } from "./tonglieu";

const KEEP_MS = 30 * 86_400_000;

/** Players who were away when the match ended still get paid after a restart of the game server. */
export function saveTongLieuRewards(rewards: ReadonlyMap<string, TongLieuReward>) {
  return luoyangTransaction(async db => {
    for (const [id, reward] of rewards) {
      await db.query(`INSERT INTO luoyang_tonglieu_rewards (account_id, won_at, reward) VALUES ($1, $2, $3)
        ON CONFLICT (account_id) DO UPDATE SET won_at = excluded.won_at, reward = excluded.reward`, [id, reward.at, reward]);
    }
  });
}

/** Includes rewards that were already handed over. The player's own record tells which. */
export async function loadTongLieuRewards(now: number) {
  const db = luoyangDatabase();
  await db.query("DELETE FROM luoyang_tonglieu_rewards WHERE won_at < $1", [now - KEEP_MS]);
  const { rows } = await db.query<{ id: string; reward: string }>("SELECT account_id AS id, reward FROM luoyang_tonglieu_rewards");
  return new Map(rows.map(({ id, reward }) => [id, JSON.parse(reward) as TongLieuReward]));
}
