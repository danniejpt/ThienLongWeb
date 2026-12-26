import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SESSION_SECONDS } from "../auth";
import { AutoError } from "../auto-license-types";
import { audit, lockAccount, luoyangDatabase, luoyangTransaction } from "./db";
import { NOW_MS, type Database } from "./sqlite";

export type GameSession = { id: string; accountId: string; generation: number; expiresAt: number };
export type GameTicket = GameSession & { tabId: string };

export const TICKET_SECONDS = 30;
const OPAQUE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest();
const opaqueToken = () => randomBytes(32).toString("base64url");

const sessionColumns = `session.id, session.account_id AS "accountId", session.generation, session.expires_at AS "expiresAt"`;

export async function resolveGameSession(token: string | undefined): Promise<GameSession | null> {
  if (!token || !OPAQUE_TOKEN.test(token)) return null;
  const { rows } = await luoyangDatabase().query<GameSession>(
    `SELECT ${sessionColumns}
     FROM luoyang_sessions AS session JOIN luoyang_accounts AS account ON account.id = session.account_id
     WHERE session.token_digest = $1 AND session.revoked_at IS NULL AND session.expires_at > ${NOW_MS}
       AND session.generation = account.session_generation`, [tokenDigest(token)],
  );
  return rows[0] ?? null;
}

export async function startGameSession(db: Database, accountId: string) {
  const account = await lockAccount(db, accountId);
  if (!account) throw new Error("Account unavailable");
  if (account.locked_at !== null) throw new AutoError(403, "Tài khoản đã bị khóa.", "account_locked");
  await db.query(
    `UPDATE luoyang_sessions SET revoked_at = ${NOW_MS}, revoke_reason = 'session_replaced'
     WHERE account_id = $1 AND revoked_at IS NULL`, [accountId],
  );
  const id = randomUUID();
  const token = opaqueToken();
  await db.query("UPDATE luoyang_accounts SET session_generation = session_generation + 1 WHERE id = $1", [accountId]);
  await db.query(
    `INSERT INTO luoyang_sessions (id, account_id, token_digest, generation, expires_at)
     SELECT $2, id, $3, session_generation, ${NOW_MS} + $4 * 1000 FROM luoyang_accounts WHERE id = $1`,
    [accountId, id, tokenDigest(token), SESSION_SECONDS],
  );
  await audit(db, { accountId, sessionId: id, type: "session_started", outcome: "ok" });
  return token;
}

/** The account row serializes session replacement with every protected state change. */
export async function checkLockedSession(db: Database, session: GameSession, generation: number | undefined) {
  if (generation !== session.generation) return "session_replaced";
  const { rows: [row] } = await db.query<{ ended: number; revoke_reason: string | null }>(
    `SELECT expires_at <= ${NOW_MS} AS ended, revoke_reason FROM luoyang_sessions
     WHERE id = $1 AND account_id = $2 AND generation = $3`, [session.id, session.accountId, session.generation],
  );
  return !row || row.ended ? "login_required" : row.revoke_reason ?? null;
}

export async function endGameSession(session: GameSession) {
  await luoyangTransaction(async db => {
    const account = await lockAccount(db, session.accountId);
    if (await checkLockedSession(db, session, account?.session_generation)) return;
    await db.query(
      `UPDATE luoyang_sessions SET revoked_at = ${NOW_MS}, revoke_reason = 'login_required' WHERE id = $1`,
      [session.id],
    );
    await audit(db, { accountId: session.accountId, sessionId: session.id, type: "session_ended", outcome: "ok" });
  });
}

export async function issueGameTicket(session: GameSession, tabId: string) {
  return luoyangTransaction(async db => {
    const account = await lockAccount(db, session.accountId);
    const rejected = await checkLockedSession(db, session, account?.session_generation);
    if (rejected) return { code: rejected };
    if (!(await db.query("SELECT 1 FROM luoyang_world_state WHERE account_id = $1", [session.accountId])).rowCount) {
      return { code: "character_required" };
    }
    const ticket = opaqueToken();
    await db.query("DELETE FROM luoyang_game_tickets WHERE session_id = $1", [session.id]);
    await db.query(
      `INSERT INTO luoyang_game_tickets (token_digest, session_id, tab_id, expires_at)
       VALUES ($1, $2, $3, ${NOW_MS} + $4 * 1000)`,
      [tokenDigest(ticket), session.id, tabId, TICKET_SECONDS],
    );
    return { ticket };
  });
}

export async function redeemGameTicket(token: string): Promise<GameTicket | null> {
  if (!OPAQUE_TOKEN.test(token)) return null;
  // Deleting the ticket makes it single use, even when two connections redeem it together.
  const { rows: [redeemed] } = await luoyangDatabase().query<{ session_id: string; tab_id: string }>(
    `DELETE FROM luoyang_game_tickets WHERE token_digest = $1 AND expires_at > ${NOW_MS}
     RETURNING session_id, tab_id`, [tokenDigest(token)],
  );
  if (!redeemed) return null;
  const { rows: [session] } = await luoyangDatabase().query<GameSession>(
    `SELECT ${sessionColumns} FROM luoyang_sessions AS session WHERE session.id = $1`, [redeemed.session_id],
  );
  return session ? { ...session, tabId: redeemed.tab_id } : null;
}
