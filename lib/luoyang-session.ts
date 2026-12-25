import { createHmac, timingSafeEqual } from "node:crypto";
import { SESSION_SECONDS, signingKey } from "./auth";
import { LUOYANG_PATH } from "./luoyang-character";

export const LUOYANG_COOKIE = "ld_luoyang_session";
export const LUOYANG_COOKIE_OPTIONS = {
  path: LUOYANG_PATH,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

const COOKIE_FORMAT = /^(v1\.([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(\d{1,12}))\.([\w-]{43})$/;

function sign(body: string) {
  return createHmac("sha256", signingKey()).update(`ld-luoyang-session\0${body}`).digest();
}

export function createLuoyangSession(accountId: string, now = Math.floor(Date.now() / 1000)) {
  const body = `v1.${accountId}.${now + SESSION_SECONDS}`;
  return `${body}.${sign(body).toString("base64url")}`;
}

export function getLuoyangAccountId(token?: string, now = Math.floor(Date.now() / 1000)) {
  const match = token && COOKIE_FORMAT.exec(token);
  if (!match) return null;
  const [, body, accountId, expiry, signature] = match;
  const exp = Number(expiry);
  if (exp <= now || exp > now + SESSION_SECONDS) return null;
  const actual = Buffer.from(signature, "base64url");
  return actual.toString("base64url") === signature && timingSafeEqual(actual, sign(body)) ? accountId : null;
}
