import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { signingKey } from "../auth";

export const ADMIN_COOKIE = "ld_luoyang_admin";
export const ADMIN_SESSION_SECONDS = 8 * 3600;
export const ADMIN_PASSWORD_MIN = 12;

/** The page stays closed until the operator sets a password that is long enough. */
function adminPassword() {
  const password = process.env.LUOYANG_ADMIN_PASSWORD ?? "";
  return password.length >= ADMIN_PASSWORD_MIN ? password : null;
}

export const adminEnabled = () => adminPassword() !== null;

const digest = (text: string) => createHash("sha256").update(text).digest();

export function checkAdminPassword(input: unknown) {
  const password = adminPassword();
  return password !== null && typeof input === "string" && timingSafeEqual(digest(input), digest(password));
}

// Signing with the password too ends every admin session when the password changes.
function sign(expiry: string, password: string) {
  return createHmac("sha256", signingKey()).update(`ld-luoyang-admin\0${expiry}\0${password}`).digest();
}

export function createAdminSession(now = Math.floor(Date.now() / 1000)) {
  const password = adminPassword();
  if (password === null) throw new Error("LUOYANG_ADMIN_PASSWORD is missing");
  const expiry = String(now + ADMIN_SESSION_SECONDS);
  return `${expiry}.${sign(expiry, password).toString("base64url")}`;
}

export function isAdminSession(token: string | undefined, now = Math.floor(Date.now() / 1000)) {
  const password = adminPassword();
  const match = password !== null && token && /^(\d{1,12})\.([\w-]{43})$/.exec(token);
  if (!match) return false;
  const [, expiry, signature] = match;
  if (Number(expiry) <= now || Number(expiry) > now + ADMIN_SESSION_SECONDS) return false;
  return timingSafeEqual(Buffer.from(signature, "base64url"), sign(expiry, password));
}
