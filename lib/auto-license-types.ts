export const AUTO_SERVER_KEY = "lac-duong" as const;
export const AUTO_REFRESH_SECONDS = 1800;
export const AUTO_LEASE_SECONDS = 2100;
export const AUTO_BODY_BYTES = 64 * 1024;
export const AUTO_BATCH_SIZE = 100;
export const AUTO_PAGE_SIZE = 50;
export type AutoStatus = "pending" | "active" | "expired" | "revoked";
export type AutoIdentity = { characterId: string; characterName: string };
export type AutoSyncRequest = {
  version: 1; serverKey: typeof AUTO_SERVER_KEY; installationId: string;
  appVersion: string; requestNonce: string; characters: AutoIdentity[];
};
export type AutoCharacter = AutoIdentity & { status: AutoStatus; expiresAt: string | null };
export type AutoAdminCharacter = AutoCharacter & { firstSeenAt: string; updatedAt: string };
export type AutoStoredCharacter = AutoIdentity & {
  expiresAt: string | null; revokedAt: string | null; firstSeenAt: string; updatedAt: string;
};
export type AutoLeasePayload = {
  version: 1; serverKey: typeof AUTO_SERVER_KEY; installationId: string; requestNonce: string;
  serverNow: string; refreshAfterSeconds: number; leaseSeconds: number; characters: AutoCharacter[];
};
export type AutoEnvelope = { keyId: string; payload: string; signature: string };
export type AutoMutation = { action: "activate"; expiresAt: string } | { action: "revoke" };
export type AutoListQuery = { q: string; status: AutoStatus | "all"; page: number };
export class AutoError extends Error {
  constructor(public status: number, message: string, public code = "invalid_request", public retryAfter?: number) {
    super(message); this.name = "AutoError";
  }
}
export function autoStatus(row: Pick<AutoStoredCharacter, "expiresAt" | "revokedAt">, now: number): AutoStatus {
  if (row.revokedAt) return "revoked";
  if (!row.expiresAt) return "pending";
  return Date.parse(row.expiresAt) > now ? "active" : "expired";
}
export function publicAutoCharacter(row: AutoStoredCharacter, now: number): AutoAdminCharacter {
  return { characterId: row.characterId, characterName: row.characterName, status: autoStatus(row, now),
    expiresAt: row.expiresAt, firstSeenAt: row.firstSeenAt, updatedAt: row.updatedAt };
}
