import { isIP } from "node:net";
import { EventError } from "./event-types";

export function normalizeIp(value: string): string | null {
  if (!isIP(value)) return null;
  if (isIP(value) === 4) return value;
  const normalized = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  // IPv4-mapped IPv6 must share a claim with the equivalent IPv4 address.
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(normalized);
  if (mapped) {
    const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return normalized;
}
export function clientIp(headers: Headers, vercel = process.env.VERCEL === "1", production = process.env.NODE_ENV === "production"): string {
  if (!vercel) {
    if (!production) return "127.0.0.1"; // Local development ignores user-controlled proxy headers.
    throw new EventError(503, "Chưa cấu hình nguồn IP đáng tin cậy cho sự kiện.", "ip_unavailable");
  }
  const ip = normalizeIp((headers.get("x-vercel-forwarded-for") || "").trim());
  if (!ip) throw new EventError(503, "Không xác định được IP để tham gia sự kiện.", "ip_unavailable");
  return ip;
}
