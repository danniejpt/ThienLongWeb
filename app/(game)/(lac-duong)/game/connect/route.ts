import type { NextRequest } from "next/server";
import { autoRateLimit, createSqliteAutoLimitDriver } from "@/lib/auto-license-rate-limit";
import { autoJson } from "@/lib/auto-license-security";
import { AutoError } from "@/lib/auto-license-types";
import { issueGameTicket, resolveGameSession } from "@/lib/luoyang-online/auth";
import { luoyangDatabase } from "@/lib/luoyang-online/db";
import { GAME_PAGE_REVISION, GAME_PAGE_REVISION_HEADER, isCommandId } from "@/lib/luoyang-online/protocol";
import { LUOYANG_COOKIE } from "@/lib/luoyang-session";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";
const limit = createSqliteAutoLimitDriver((text, values) => luoyangDatabase().query(text, values));

function reply(body: object, status = 200, retryAfter?: number) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return Response.json(body, { status, headers });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return reply({ code: "invalid_origin" }, 403);
  if (request.headers.get(GAME_PAGE_REVISION_HEADER) !== GAME_PAGE_REVISION) {
    return reply({ code: "asset_version_mismatch" }, 409);
  }
  try {
    const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
    if (!session) return reply({ code: "login_required" }, 401);
    const input = await autoJson(request);
    if (!isCommandId(input.tabId) || Object.keys(input).length !== 1) return reply({ code: "invalid_action" }, 400);
    await autoRateLimit("luoyangConnectSession", session.id, 1, limit);
    const result = await issueGameTicket(session, input.tabId);
    return reply(result, result.ticket ? 200 : result.code === "character_required" ? 409 : 401);
  } catch (error) {
    if (error instanceof AutoError) return reply({ code: error.code }, error.status, error.retryAfter);
    return reply({ code: "game_unavailable" }, 503);
  }
}
