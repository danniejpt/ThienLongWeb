import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { SESSION_SECONDS } from "../auth";
import { audit, lockAccount, luoyangPool, luoyangTransaction } from "./db";

export type GameSession = { id: string; accountId: string; generation: string; expiresAt: Date };
export type GameTicket = GameSession & { tabId: string };

export const TICKET_SECONDS = 30;
const OPAQUE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest();
const opaqueToken = () => randomBytes(32).toString("base64url");

const sessionColumns = `session.id, session.account_id AS "accountId", session.generation, session.expires_at AS "expiresAt"`;

export async function resolveGameSession(token: string | undefined): Promise<GameSession | null> {
  if (!token || !OPAQUE_TOKEN.test(token)) return null;
  const { rows } = await luoyangPool().query<GameSession>(
    `SELECT ${sessionColumns}
     FROM luoyang_sessions AS session JOIN luoyang_accounts AS account ON account.id = session.account_id
     WHERE session.token_digest = $1 AND session.revoked_at IS NULL AND session.expires_at > clock_timestamp()
       AND session.generation = account.session_generation`, [tokenDigest(token)],
  );
  return rows[0] ?? null;
}

export async function startGameSession(db: PoolClient, accountId: string) {
  if (!await lockAccount(db, accountId)) throw new Error("Account unavailable");
  await db.query(
    `UPDATE luoyang_sessions SET revoked_at = clock_timestamp(), revoke_reason = 'session_replaced'
     WHERE account_id = $1 AND revoked_at IS NULL`, [accountId],
  );
  const id = randomUUID();
  const token = opaqueToken();
  await db.query(
    `WITH updated AS (
       UPDATE luoyang_accounts SET session_generation = session_generation + 1 WHERE id = $1
       RETURNING id, session_generation
     )
     INSERT INTO luoyang_sessions (id, account_id, token_digest, generation, expires_at)
     SELECT $2, id, $3, session_generation, clock_timestamp() + $4::integer * interval '1 second' FROM updated`,
    [accountId, id, tokenDigest(token), SESSION_SECONDS],
  );
  await audit(db, { accountId, sessionId: id, type: "session_started", outcome: "ok" });
  return token;
}

/** The account row serializes session replacement with every protected state change. */
export async function checkLockedSession(db: PoolClient, session: GameSession, generation: string | undefined) {
  if (generation !== session.generation) return "session_replaced";
  const { rows: [row] } = await db.query<{ ended: boolean; revoke_reason: string | null }>(
    `SELECT expires_at <= clock_timestamp() AS ended, revoke_reason FROM luoyang_sessions
     WHERE id = $1 AND account_id = $2 AND generation = $3`, [session.id, session.accountId, session.generation],
  );
  return !row || row.ended ? "login_required" : row.revoke_reason ?? null;
}

export async function endGameSession(session: GameSession) {
  await luoyangTransaction(async db => {
    const account = await lockAccount(db, session.accountId);
    if (await checkLockedSession(db, session, account?.session_generation)) return;
    await db.query(
      "UPDATE luoyang_sessions SET revoked_at = clock_timestamp(), revoke_reason = 'login_required' WHERE id = $1",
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
       VALUES ($1, $2, $3, clock_timestamp() + $4::integer * interval '1 second')`,
      [tokenDigest(ticket), session.id, tabId, TICKET_SECONDS],
    );
    return { ticket };
  });
}

export async function redeemGameTicket(token: string): Promise<GameTicket | null> {
  if (!OPAQUE_TOKEN.test(token)) return null;
  const { rows } = await luoyangPool().query<GameTicket>(
    `WITH redeemed AS (
       DELETE FROM luoyang_game_tickets WHERE token_digest = $1 AND expires_at > clock_timestamp()
       RETURNING session_id, tab_id
     )
     SELECT ${sessionColumns}, redeemed.tab_id AS "tabId" FROM redeemed
     JOIN luoyang_sessions AS session ON session.id = redeemed.session_id`, [tokenDigest(token)],
  );
  return rows[0] ?? null;
}
