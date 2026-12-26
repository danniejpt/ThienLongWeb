import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

export type QueryResult<T> = { rows: T[]; rowCount: number };
export type Database = { query<T = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<QueryResult<T>> };

/** SQL for the current time in Unix milliseconds. It stays constant within one statement. */
export const NOW_MS = "CAST(round(unixepoch('subsec') * 1000) AS INTEGER)";

const LOCK_TIMEOUT_MS = 8_000;
const LOCK_RETRY_MS = 5;
const SQLITE_BUSY = 5;
const SQLITE_CONSTRAINT_UNIQUE = 2067;

const errorCode = (error: unknown) => (error as { errcode?: number } | null)?.errcode ?? 0;
// Extended result codes keep the primary code in the low byte.
const isBusy = (error: unknown) => (errorCode(error) & 0xff) === SQLITE_BUSY;

export function violatesUnique(error: unknown, column: string) {
  return error instanceof Error && errorCode(error) === SQLITE_CONSTRAINT_UNIQUE && error.message.endsWith(column);
}

function encode(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  // Simulated clocks can carry fractions of a millisecond, and Date drops them for INTEGER columns.
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object" && !ArrayBuffer.isView(value)) return JSON.stringify(value);
  return value as SQLInputValue;
}

/** Runs $1-style statements on one connection. Each call finishes synchronously. */
class Connection {
  private readonly db: DatabaseSync;
  private readonly statements = new Map<string, { statement: StatementSync; returnsRows: boolean }>();

  constructor(path: string) {
    // Never wait inside SQLite: that would stop the event loop and the transaction that holds the lock.
    this.db = new DatabaseSync(path, { timeout: 0, enableForeignKeyConstraints: true });
    this.db.exec("PRAGMA synchronous = FULL");
  }

  exec(sql: string) { this.db.exec(sql); }

  run<T>(text: string, values: readonly unknown[] = []): QueryResult<T> {
    let prepared = this.statements.get(text);
    if (!prepared) {
      const statement = this.db.prepare(text);
      prepared = { statement, returnsRows: statement.columns().length > 0 };
      this.statements.set(text, prepared);
    }
    const parameters = Object.fromEntries(values.map((value, index) => ["$" + (index + 1), encode(value)]));
    if (!prepared.returnsRows) return { rows: [], rowCount: Number(prepared.statement.run(parameters).changes) };
    const rows = prepared.statement.all(parameters).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
      [key, value instanceof Uint8Array ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : value])) as T);
    return { rows, rowCount: rows.length };
  }

  close() {
    this.statements.clear();
    this.db.close();
  }
}

async function retryBusy<T>(work: () => T): Promise<T> {
  const deadline = performance.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try { return work(); } catch (error) {
      if (!isBusy(error) || performance.now() >= deadline) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, LOCK_RETRY_MS));
  }
}

export type Transaction = Database & { commit(): void; rollback(): void };

/**
 * The web and game processes share one file. SQLite allows one writer at a time, so transactions queue here
 * within a process and retry without blocking the event loop while the other process is writing.
 */
export class SqliteDatabase implements Database {
  private readonly shared: Connection;
  private readonly writer: Connection;
  private tail: Promise<void> = Promise.resolve();

  constructor(path: string) {
    this.shared = new Connection(path);
    this.writer = new Connection(path);
  }

  /** Runs one autocommitted statement. It never sees changes from an open transaction. */
  async query<T = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<QueryResult<T>> {
    try { return this.shared.run<T>(text, values); } catch (error) {
      if (!isBusy(error)) throw error;
    }
    const release = await this.lock();
    try { return await retryBusy(() => this.shared.run<T>(text, values)); } finally { release(); }
  }

  /** Takes the write lock up front, so everything read in the transaction stays current until it ends. */
  async begin(): Promise<Transaction> {
    const release = await this.lock();
    try { await retryBusy(() => this.writer.exec("BEGIN IMMEDIATE")); } catch (error) {
      release();
      throw error;
    }
    let open = true;
    const finish = (sql: "COMMIT" | "ROLLBACK") => {
      if (!open) return;
      this.writer.exec(sql);
      open = false;
      release();
    };
    return {
      query: async <T>(text: string, values?: readonly unknown[]) => {
        if (!open) throw new Error("Transaction already ended");
        return this.writer.run<T>(text, values);
      },
      commit: () => finish("COMMIT"),
      rollback: () => {
        // SQLite may already have rolled back after a full disk or I/O error.
        try { finish("ROLLBACK"); } catch { open = false; release(); }
      },
    };
  }

  close() {
    this.shared.close();
    this.writer.close();
  }

  private async lock() {
    const previous = this.tail;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    this.tail = previous.then(() => held);
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([previous, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Timed out waiting for the database lock")), LOCK_TIMEOUT_MS);
      })]);
    } catch (error) {
      release();
      throw error;
    } finally { clearTimeout(timer); }
    return release;
  }
}
