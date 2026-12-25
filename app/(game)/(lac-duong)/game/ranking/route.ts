import type { NextRequest } from "next/server";
import { resolveGameSession } from "@/lib/luoyang-online/auth";
import { luoyangPool } from "@/lib/luoyang-online/db";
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
    const { rows } = await luoyangPool().query<Omit<RankingEntry, "place" | "totalDamage" | "seasonDamage"> & {
      place: string; totalDamage: string; seasonDamage: string;
    }>(
      `WITH best AS (
         SELECT DISTINCT ON (account_id) id, account_id, character_name, score, score_at, started_at, ended_at, result, total_damage,
           sum(total_damage) OVER (PARTITION BY account_id) AS season_damage
         FROM luoyang_encounters WHERE ranked AND season = $1
         ORDER BY account_id, (result = 'won') DESC, score DESC, (score_at - started_at), ended_at, id
       ), ranked_players AS (
         SELECT row_number() OVER (ORDER BY score DESC, (score_at - started_at), ended_at, id) AS place,
           account_id, character_name AS name, score, total_damage AS "totalDamage", season_damage AS "seasonDamage", result, ended_at AS "endedAt"
         FROM best
       )
       SELECT place, name, score, "totalDamage", "seasonDamage", result, "endedAt" FROM ranked_players
       WHERE ($4::uuid IS NULL OR account_id = $4)
       ORDER BY place LIMIT $2 OFFSET $3`,
      [season, pageSize + 1, offset, accountId],
    );
    const entries = rows.slice(0, pageSize).map(row =>
      ({ ...row, place: Number(row.place), totalDamage: Number(row.totalDamage), seasonDamage: Number(row.seasonDamage) }));
    return Response.json({ season, entries, nextCursor: rows.length > pageSize ? String(offset + pageSize) : null }, { headers });
  } catch {
    return Response.json({ code: "game_unavailable" }, { status: 503, headers });
  }
}
