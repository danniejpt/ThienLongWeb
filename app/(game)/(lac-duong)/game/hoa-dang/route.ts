import type { NextRequest } from "next/server";
import { resolveGameSession } from "@/lib/luoyang-online/auth";
import { readHoaDangRanking, readHoaDangScene } from "@/lib/luoyang-online/hoa-dang-store";
import { LUOYANG_COOKIE } from "@/lib/luoyang-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
    if (!session) return Response.json({ code: "login_required" }, { status: 401, headers });
    const view = request.nextUrl.searchParams.get("ranking") === "1"
      ? { entries: await readHoaDangRanking() }
      : await readHoaDangScene(session.accountId);
    return Response.json(view, { headers });
  } catch {
    return Response.json({ code: "game_unavailable" }, { status: 503, headers });
  }
}
