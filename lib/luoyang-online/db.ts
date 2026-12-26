import { existsSync } from "node:fs";
import { NOW_MS, SqliteDatabase, type Database, type Transaction } from "./sqlite";

const runtime = globalThis as typeof globalThis & { luoyangGameDatabase?: SqliteDatabase };

export function luoyangDatabase(): SqliteDatabase {
  if (!runtime.luoyangGameDatabase) {
    const path = process.env.LUOYANG_DATABASE_PATH;
    if (!path) throw new Error("LUOYANG_DATABASE_PATH is missing");
    // Opening a missing file would silently start an empty database.
    if (!existsSync(/* turbopackIgnore: true */ path)) throw new Error("Lạc Dương database not found. Run npm run db:migrate.");
    runtime.luoyangGameDatabase = new SqliteDatabase(path);
  }
  return runtime.luoyangGameDatabase;
}

export function closeLuoyangDatabase() {
  runtime.luoyangGameDatabase?.close();
  delete runtime.luoyangGameDatabase;
}

export type DatabaseTiming = (phase: "dbPoolWait" | "dbTransaction", milliseconds: number) => void;

export async function luoyangTransaction<T>(work: (db: Database) => Promise<T>, observe?: DatabaseTiming): Promise<T> {
  const queuedAt = observe ? performance.now() : 0;
  let transaction: Transaction;
  try {
    transaction = await luoyangDatabase().begin();
  } finally {
    observe?.("dbPoolWait", performance.now() - queuedAt);
  }
  const startedAt = observe ? performance.now() : 0;
  try {
    const result = await work(transaction);
    transaction.commit();
    return result;
  } catch (error) {
    transaction.rollback();
    throw error;
  } finally {
    observe?.("dbTransaction", performance.now() - startedAt);
  }
}

/** The transaction already holds SQLite's write lock, so the account cannot change until it ends. */
export async function lockAccount(db: Database, accountId: string) {
  return (await db.query<{ session_generation: number; locked_at: number | null }>(
    "SELECT session_generation, locked_at FROM luoyang_accounts WHERE id = $1", [accountId],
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

export async function auditBatch(db: Database, events: AuditEvent[]) {
  if (!events.length) return;
  const rows = events.map(event => ({
    account_id: event.accountId, session_id: event.sessionId, event_type: event.type, command_id: event.commandId,
    entity_id: event.entityId, outcome: event.outcome, reason: event.reason, details: event.details ?? {},
    occurred_at: event.occurredAt === undefined ? undefined : Math.trunc(event.occurredAt),
  }));
  await db.query(
    `INSERT INTO luoyang_audit_events (account_id, session_id, event_type, command_id, entity_id, outcome, reason, details, occurred_at)
     SELECT value->>'account_id', value->>'session_id', value->>'event_type', value->>'command_id', value->>'entity_id',
       value->>'outcome', value->>'reason', value->'details', COALESCE(value->>'occurred_at', ${NOW_MS})
     FROM json_each($1) ORDER BY key`,
    [rows],
  );
}

export function audit(db: Database, event: AuditEvent) {
  return auditBatch(db, [event]);
}
