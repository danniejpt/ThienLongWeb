import { Pool, type PoolClient } from "pg";

const pools = globalThis as typeof globalThis & { luoyangGamePool?: Pool };

export function luoyangPool(): Pool {
  const connectionString = process.env.LUOYANG_DATABASE_URL;
  if (!connectionString) throw new Error("LUOYANG_DATABASE_URL is missing");
  if (!pools.luoyangGamePool) {
    const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 8_000 });
    pool.on("error", () => console.error("Lạc Dương database connection interrupted"));
    pools.luoyangGamePool = pool;
  }
  return pools.luoyangGamePool;
}

export type DatabaseTiming = (phase: "dbPoolWait" | "dbTransaction", milliseconds: number) => void;

export async function luoyangTransaction<T>(work: (db: PoolClient) => Promise<T>, observe?: DatabaseTiming): Promise<T> {
  const queuedAt = observe ? performance.now() : 0;
  let client: PoolClient;
  try {
    client = await luoyangPool().connect();
  } finally {
    observe?.("dbPoolWait", performance.now() - queuedAt);
  }
  const startedAt = observe ? performance.now() : 0;
  try {
    await client.query("BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '8s'; SET LOCAL synchronous_commit = on");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    observe?.("dbTransaction", performance.now() - startedAt);
  }
}

export async function lockAccount(db: PoolClient, accountId: string) {
  return (await db.query<{ session_generation: string }>(
    "SELECT session_generation FROM luoyang_accounts WHERE id = $1 FOR UPDATE", [accountId],
  )).rows[0];
}

export type AuditEvent = {
  accountId?: string;
  sessionId?: string;
  type: string;
  commandId?: string;
  entityId?: string;
  outcome: "ok" | "rejected";
  reason?: string;
  details?: Record<string, unknown>;
  occurredAt?: number;
};

export async function auditBatch(db: Pick<PoolClient, "query">, events: AuditEvent[]) {
  if (!events.length) return;
  const rows = events.map(event => ({
    account_id: event.accountId, session_id: event.sessionId, event_type: event.type, command_id: event.commandId,
    entity_id: event.entityId, outcome: event.outcome, reason: event.reason, details: event.details ?? {},
    occurred_at: event.occurredAt === undefined ? undefined : new Date(event.occurredAt),
  }));
  await db.query(
    `INSERT INTO luoyang_audit_events (account_id, session_id, event_type, command_id, entity_id, outcome, reason, details, occurred_at)
     SELECT account_id, session_id, event_type, command_id, entity_id, outcome, reason, details,
       COALESCE(occurred_at, clock_timestamp())
     FROM jsonb_to_recordset($1::jsonb) AS entry(account_id uuid, session_id uuid, event_type text, command_id uuid,
       entity_id text, outcome text, reason text, details jsonb, occurred_at timestamptz)`,
    [JSON.stringify(rows)],
  );
}

export function audit(db: Pick<PoolClient, "query">, event: AuditEvent) {
  return auditBatch(db, [event]);
}
