import { getSessionDetails } from "./auth";
import { clientIp } from "./event-security";
import {
  AUTO_BATCH_SIZE, AUTO_BODY_BYTES, AUTO_SERVER_KEY, AutoError,
  type AutoIdentity, type AutoListQuery, type AutoMutation, type AutoSyncRequest,
} from "./auto-license-types";

const ADMIN_NAMES = new Set(["vuong1", "vuong2"]);
export function isAutoAdminName(value: string): boolean { return ADMIN_NAMES.has(value.trim().toLowerCase()); }
export function requireAutoAdmin(token?: string): string {
  let session;
  try { session = getSessionDetails(token); } catch { throw new AutoError(503, "Dịch vụ đăng nhập chưa sẵn sàng.", "auth_unavailable"); }
  if (!session?.upstreamSession) throw new AutoError(401, "Vui lòng đăng nhập tài khoản quản trị.", "login_required");
  const username = session.username.trim().toLowerCase();
  if (!ADMIN_NAMES.has(username)) throw new AutoError(403, "Tài khoản không có quyền quản trị Ếch Auto.", "forbidden");
  return username;
}
export function canManageAuto(token?: string): boolean {
  try { requireAutoAdmin(token); return true; } catch { return false; }
}
export function autoClientIp(headers: Headers): string {
  try { return clientIp(headers); } catch { throw new AutoError(503, "Chưa xác định được nguồn truy cập.", "ip_unavailable"); }
}
export function assertAutoSameOrigin(request: Request): void {
  const origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  if (!origin || origin !== new URL(request.url).origin || (site && site !== "same-origin" && site !== "none")) {
    throw new AutoError(403, "Yêu cầu không hợp lệ.", "invalid_origin");
  }
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AutoError(400, "Nội dung yêu cầu không hợp lệ.");
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, keys: string[]): void {
  if (Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) {
    throw new AutoError(400, "Yêu cầu chứa trường không được hỗ trợ.", "invalid_fields");
  }
}
export async function autoJson(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) throw new AutoError(400, "Vui lòng gửi dữ liệu JSON.");
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > AUTO_BODY_BYTES)) throw new AutoError(413, "Dữ liệu quá lớn.");
  const reader = request.body?.getReader();
  if (!reader) throw new AutoError(400, "Thiếu nội dung yêu cầu.");
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      total += value.byteLength;
      if (total > AUTO_BODY_BYTES) { await reader.cancel(); throw new AutoError(413, "Dữ liệu quá lớn."); }
      chunks.push(value);
    }
    return object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))));
  } catch (error) {
    if (error instanceof AutoError) throw error;
    throw new AutoError(400, "Nội dung JSON không hợp lệ.");
  } finally { reader.releaseLock(); }
}
export function validateAutoId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9A-F]{8}$/.test(value) || value === "00000000" || value === "FFFFFFFF") {
    throw new AutoError(400, "ID nhân vật cần đúng 8 ký tự hex viết hoa.", "invalid_character_id");
  }
  return value;
}
export function validateAutoSync(value: unknown): AutoSyncRequest {
  const data = object(value);
  exactKeys(data, ["version", "serverKey", "installationId", "appVersion", "requestNonce", "characters"]);
  if (data.version !== 1 || data.serverKey !== AUTO_SERVER_KEY) throw new AutoError(400, "Phiên bản hoặc máy chủ không được hỗ trợ.", "unsupported_version");
  if (typeof data.installationId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.installationId)) throw new AutoError(400, "Mã cài đặt không hợp lệ.");
  if (typeof data.appVersion !== "string" || !/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[A-Za-z0-9.-]{1,32})?$/.test(data.appVersion)) throw new AutoError(400, "Phiên bản ứng dụng không hợp lệ.");
  if (typeof data.requestNonce !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.requestNonce) || Buffer.from(data.requestNonce, "base64url").toString("base64url") !== data.requestNonce) throw new AutoError(400, "Nonce không hợp lệ.");
  if (!Array.isArray(data.characters) || data.characters.length > AUTO_BATCH_SIZE) throw new AutoError(400, "Mỗi lần chỉ đồng bộ tối đa 100 nhân vật.");
  const seen = new Set<string>();
  const characters: AutoIdentity[] = data.characters.map(candidate => {
    const row = object(candidate); exactKeys(row, ["characterId", "characterName"]);
    const characterId = validateAutoId(row.characterId);
    if (seen.has(characterId)) throw new AutoError(400, "Danh sách có ID nhân vật trùng nhau.");
    seen.add(characterId);
    if (typeof row.characterName !== "string") throw new AutoError(400, "Tên nhân vật không hợp lệ.");
    const characterName = row.characterName.normalize("NFC");
    if (!characterName || characterName !== characterName.trim() || [...characterName].length > 128 || /[\p{C}]/u.test(characterName) || Buffer.byteLength(characterName) > 512) throw new AutoError(400, "Tên nhân vật không hợp lệ.");
    return { characterId, characterName };
  });
  return { version: 1, serverKey: AUTO_SERVER_KEY, installationId: data.installationId.toLowerCase(),
    appVersion: data.appVersion, requestNonce: data.requestNonce, characters };
}
export function parseAutoListQuery(url: URL): AutoListQuery {
  const q = (url.searchParams.get("q") || "").trim().normalize("NFC");
  const status = url.searchParams.get("status") || "all", rawPage = url.searchParams.get("page") || "1";
  if ([...q].length > 128 || /[\p{C}]/u.test(q) || !["all", "pending", "active", "expired", "revoked"].includes(status) || !/^[1-9]\d{0,4}$/.test(rawPage)) throw new AutoError(400, "Bộ lọc không hợp lệ.");
  return { q, status: status as AutoListQuery["status"], page: Number(rawPage) };
}
export function vietnamDayExpiry(value: unknown, now = Date.now()): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AutoError(400, "Vui lòng chọn ngày hết hạn.", "invalid_expiry");
  const start = Date.parse(`${value}T00:00:00+07:00`);
  if (!Number.isFinite(start) || new Date(start + 7 * 3600_000).toISOString().slice(0, 10) !== value) throw new AutoError(400, "Ngày hết hạn không hợp lệ.", "invalid_expiry");
  const expiry = start + 24 * 3600_000;
  if (expiry <= now || new Date(expiry).getUTCFullYear() > 9999) throw new AutoError(400, "Ngày hết hạn cần là hôm nay hoặc một ngày trong tương lai hợp lệ.", "invalid_expiry");
  return new Date(expiry).toISOString();
}
export function validateAutoMutation(value: unknown, now = Date.now()): AutoMutation {
  const data = object(value);
  if (data.action === "revoke") { exactKeys(data, ["action"]); return { action: "revoke" }; }
  if (data.action === "activate") { exactKeys(data, ["action", "expiresOn"]); return { action: "activate", expiresAt: vietnamDayExpiry(data.expiresOn, now) }; }
  throw new AutoError(400, "Thao tác không được hỗ trợ.");
}
