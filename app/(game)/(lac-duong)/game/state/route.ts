import type { NextRequest } from "next/server";
import { resolveGameSession } from "@/lib/luoyang-online/auth";
import { luoyangDatabase } from "@/lib/luoyang-online/db";
import { NOW_MS } from "@/lib/luoyang-online/sqlite";
import type { WorldState } from "@/lib/luoyang-online/state";
import { LUOYANG_COOKIE } from "@/lib/luoyang-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
    if (!session) return Response.json({ code: "login_required" }, { status: 401, headers });
    const { rows: [row] } = await luoyangDatabase().query<{ revision: number; state: string; equipment: string }>(
      `SELECT world.revision, world.state, world.equipment
       FROM luoyang_world_state AS world
       JOIN luoyang_accounts AS account ON account.id = world.account_id
       JOIN luoyang_sessions AS session ON session.account_id = account.id
       WHERE world.account_id = $1 AND session.id = $2 AND session.generation = account.session_generation
         AND session.revoked_at IS NULL AND session.expires_at > ${NOW_MS}`,
      [session.accountId, session.id],
    );
    if (!row) return Response.json({ code: "game_unavailable" }, { status: 409, headers });
    const { map, heading, at, experience, quests, achievements, unlocked, combat } = JSON.parse(row.state) as WorldState;
    return Response.json({ revision: row.revision, map, heading, at, experience, quests, achievements, unlocked,
      position: combat.position, schoolId: combat.schoolId, player: combat.player, equipment: JSON.parse(row.equipment) }, { headers });
  } catch {
    return Response.json({ code: "game_unavailable" }, { status: 503, headers });
  }
}
