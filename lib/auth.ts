import { createHmac, timingSafeEqual, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
export const COOKIE = "ld_session";
export const SESSION_SECONDS = 7200;
export function signingKey(): Buffer {
  const value = process.env.SESSION_SECRET || "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error("SESSION_SECRET must be a base64url-encoded 32-byte secret");
  const key = Buffer.from(value, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== value) throw new Error("Invalid SESSION_SECRET");
  return key;
}
export type Session = { username: string; issuedAt: number; upstreamSession?: string };
export function createSession(username: string, now = Math.floor(Date.now() / 1000), upstreamSession?: string): string {
  const key = signingKey();
  if (upstreamSession) {
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(upstreamSession)) throw new Error("Invalid upstream session");
    const iv = randomBytes(12);
    const encryptionKey = createHmac("sha256", key).update("ld-upstream-session-v2").digest();
    const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify({ username, upstreamSession, iat: now, exp: now + SESSION_SECONDS }), "utf8"), cipher.final()]);
    return `v2.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
  }
  const payload = Buffer.from(JSON.stringify({ username, iat: now, exp: now + SESSION_SECONDS })).toString("base64url");
  const signature = createHmac("sha256", key).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}
export function getSessionDetails(token?: string, now = Math.floor(Date.now() / 1000)): Session | null {
  if (!token || token.length > 2048) return null;
  const parts = token.split(".");
  const key = signingKey();
  let data: unknown;
  try {
    if (parts.length === 4 && parts[0] === "v2") {
      if (!/^[A-Za-z0-9_-]{16}$/.test(parts[1]) || !/^[A-Za-z0-9_-]{22}$/.test(parts[2]) || !/^[A-Za-z0-9_-]+$/.test(parts[3])) return null;
      const iv = Buffer.from(parts[1], "base64url"); const tag = Buffer.from(parts[2], "base64url"); const body = Buffer.from(parts[3], "base64url");
      if (iv.toString("base64url") !== parts[1] || tag.toString("base64url") !== parts[2] || body.toString("base64url") !== parts[3]) return null;
      const encryptionKey = createHmac("sha256", key).update("ld-upstream-session-v2").digest();
      const cipher = createDecipheriv("aes-256-gcm", encryptionKey, iv); cipher.setAuthTag(tag);
      data = JSON.parse(Buffer.concat([cipher.update(body), cipher.final()]).toString("utf8"));
    } else {
      if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
      const expected = createHmac("sha256", key).update(parts[0]).digest(); const actual = Buffer.from(parts[1], "base64url");
      if (actual.length !== expected.length || actual.toString("base64url") !== parts[1] || !timingSafeEqual(actual, expected)) return null;
      data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    }
    if (!data || typeof data !== "object") return null;
    const value = data as Record<string, unknown>;
    if (typeof value.username !== "string" || !value.username.trim() || value.username.length > 256 ||
        !Number.isSafeInteger(value.iat) || !Number.isSafeInteger(value.exp) ||
        (value.iat as number) > now || (value.exp as number) <= now || (value.exp as number) - (value.iat as number) !== SESSION_SECONDS) return null;
    if (parts[0] === "v2" && (typeof value.upstreamSession !== "string" || !/^[A-Za-z0-9_-]{16,256}$/.test(value.upstreamSession))) return null;
    return {username: value.username, issuedAt: value.iat as number, ...(typeof value.upstreamSession === "string" ? {upstreamSession: value.upstreamSession} : {})};
  } catch { return null; }
}
export function getSession(token?: string, now = Math.floor(Date.now() / 1000)): string | null {
  return getSessionDetails(token, now)?.username || null;
}
