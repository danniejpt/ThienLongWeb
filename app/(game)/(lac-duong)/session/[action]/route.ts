import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_SECONDS } from "@/lib/auth";
import { autoRateLimit, createSqliteAutoLimitDriver } from "@/lib/auto-license-rate-limit";
import { autoJson } from "@/lib/auto-license-security";
import { AutoError } from "@/lib/auto-license-types";
import { verifyEventHuman } from "@/lib/event-human";
import { clientIp } from "@/lib/event-security";
import { EventError } from "@/lib/event-types";
import { hashLuoyangPassword, insertLuoyangCharacter, loginLuoyangAccount, registerLuoyangAccount } from "@/lib/luoyang-accounts";
import { LUOYANG_COOKIE, LUOYANG_COOKIE_OPTIONS } from "@/lib/luoyang-session";
import { checkLockedSession, endGameSession, resolveGameSession, startGameSession } from "@/lib/luoyang-online/auth";
import { audit, lockAccount, luoyangDatabase, luoyangTransaction } from "@/lib/luoyang-online/db";
import { SESSION_REPLACED_MESSAGE } from "@/lib/luoyang-online/protocol";
import { initialWorld } from "@/lib/luoyang-online/state";
import { validateLuoyangCharacter, validateLuoyangCredentials } from "@/lib/luoyang-validation";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";
const limit = createSqliteAutoLimitDriver((text, values) => luoyangDatabase().query(text, values));

function reply(status: number, message: string, code?: string, retryAfter?: number) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return NextResponse.json({ message, code }, { status, headers });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!isSameOriginRequest(request)) return reply(403, "Yêu cầu không hợp lệ.", "invalid_origin");
  try {
    if (action === "logout") {
      const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
      if (session) await endGameSession(session);
      const response = reply(200, "Đã đăng xuất.");
      response.cookies.set(LUOYANG_COOKIE, "", { ...LUOYANG_COOKIE_OPTIONS, maxAge: 0 });
      return response;
    }
    if (action === "character") {
      const session = await resolveGameSession(request.cookies.get(LUOYANG_COOKIE)?.value);
      if (!session) return reply(401, "Phiên đã hết hạn. Vui lòng đăng nhập lại.", "login_required");

      const character = validateLuoyangCharacter(await autoJson(request));
      if (typeof character === "string") return reply(400, character);
      const result = await luoyangTransaction(async db => {
        const { accountId, id: sessionId } = session;
        const account = await lockAccount(db, accountId);
        const rejected = await checkLockedSession(db, session, account?.session_generation);
        if (rejected) return rejected;
        if (!await insertLuoyangCharacter(accountId, character, db)) return "character_exists";
        const { state, equipment } = initialWorld(character, Date.now());
        await db.query("INSERT INTO luoyang_world_state (account_id, state, equipment) VALUES ($1, $2, $3)",
          [accountId, state, equipment]);
        await audit(db, { accountId, sessionId, type: "character_created", outcome: "ok", details: { wallet: equipment.wallet } });
        return null;
      });
      if (result === "character_exists") {
        return reply(409, "Mỗi tài khoản chỉ tạo được một nhân vật.", "character_exists");
      }
      if (result) return reply(401, result === "session_replaced" ? SESSION_REPLACED_MESSAGE : "Phiên đã hết hạn.", result);
      return reply(201, "Đã tạo nhân vật.");
    }
    if (action !== "login" && action !== "register") return reply(404, "Không tìm thấy yêu cầu.");

    const credentials = validateLuoyangCredentials(await autoJson(request));
    if (typeof credentials === "string") return reply(400, credentials);
    const { username, password } = credentials;
    // Vercel supplies a trusted address. A standalone instance uses a shared backstop.
    const onVercel = process.env.VERCEL === "1";
    const ip = clientIp(request.headers, onVercel, false);
    await autoRateLimit(action === "login" ? "luoyangLoginIp" : "luoyangRegisterIp", ip, 1, limit);
    // BotID verification needs Vercel's server-side request context.
    if (onVercel) await verifyEventHuman();
    if (action === "login") await autoRateLimit("luoyangLoginAccount", username, 1, limit);

    const id = action === "login" ? await loginLuoyangAccount(username, password, luoyangDatabase()) : randomUUID();
    if (!id) return reply(401, "Tên đăng nhập hoặc mật khẩu không đúng.");
    const secret = action === "register" ? await hashLuoyangPassword(password) : undefined;
    const token = await luoyangTransaction(async db => {
      if (secret && !await registerLuoyangAccount(id, username, secret, db)) return null;
      return startGameSession(db, id);
    });
    if (!token) return reply(409, "Tên đăng nhập đã được sử dụng.");
    const response = action === "register" ? reply(201, "Đã đăng ký.") : reply(200, "Đã đăng nhập.");
    response.cookies.set(LUOYANG_COOKIE, token, { ...LUOYANG_COOKIE_OPTIONS, maxAge: SESSION_SECONDS });
    return response;
  } catch (error) {
    if (error instanceof AutoError || error instanceof EventError) return reply(error.status, error.message, error.code, error.retryAfter);
    return reply(503, "Dịch vụ tài khoản Lạc Dương tạm thời không khả dụng. Vui lòng thử lại.");
  }
}
