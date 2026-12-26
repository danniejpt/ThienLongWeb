import type { NextRequest } from "next/server";
import { resolveGameSession } from "@/lib/luoyang-online/auth";
import { luoyangDatabase } from "@/lib/luoyang-online/db";
import type { RankingEntry } from "@/lib/luoyang-online/protocol";
import { currentSeason } from "@/lib/luoyang-online/season";
import { LUOYANG_COOKIE } from "@/lib/luoyang-session";

export const runtime = "nodejs";
const pageSize = 20;

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
    if (!session) return Response.json({ code: "login_required" }, { status: 401, headers });
    const season = request.nextUrl.searchParams.get("season") ?? currentSeason().id;
    const cursor = request.nextUrl.searchParams.get("cursor") ?? "0";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(season) || !/^\d{1,6}$/.test(cursor)) {
      return Response.json({ code: "invalid_action" }, { status: 400, headers });
    }
    const offset = Number(cursor);
    const accountId = request.nextUrl.searchParams.get("scope") === "self" ? session.accountId : null;
    const { rows } = await luoyangDatabase().query<Omit<RankingEntry, "endedAt"> & { endedAt: number }>(
      `WITH attempts AS (
         SELECT id, account_id, character_name, score, score_at, started_at, ended_at, result, total_damage,
           sum(total_damage) OVER (PARTITION BY account_id) AS season_damage,
           row_number() OVER (PARTITION BY account_id
             ORDER BY (result = 'won') DESC, score DESC, (score_at - started_at), ended_at, id) AS attempt
         FROM luoyang_encounters WHERE ranked AND season = $1
       ), ranked_players AS (
         SELECT row_number() OVER (ORDER BY score DESC, (score_at - started_at), ended_at, id) AS place,
           account_id, character_name AS name, score, total_damage AS "totalDamage", season_damage AS "seasonDamage", result, ended_at AS "endedAt"
         FROM attempts WHERE attempt = 1
       )
       SELECT place, name, score, "totalDamage", "seasonDamage", result, "endedAt" FROM ranked_players
       WHERE ($4 IS NULL OR account_id = $4)
       ORDER BY place LIMIT $2 OFFSET $3`,
      [season, pageSize + 1, offset, accountId],
    );
    const entries: RankingEntry[] = rows.slice(0, pageSize).map(row => ({ ...row, endedAt: new Date(row.endedAt).toISOString() }));
    return Response.json({ season, entries, nextCursor: rows.length > pageSize ? String(offset + pageSize) : null }, { headers });
  } catch {
    return Response.json({ code: "game_unavailable" }, { status: 503, headers });
  }
}
