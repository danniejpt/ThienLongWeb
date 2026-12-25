import { Pool, type PoolClient } from "pg";

const globalPool = globalThis as unknown as { ldEventPool?: Pool };
export function eventPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  if (!globalPool.ldEventPool) {
    globalPool.ldEventPool = new Pool({
      connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000, query_timeout: 12000,
    });
    globalPool.ldEventPool.on("error", () => { /* Request handlers return a bounded service error. */ });
  }
  return globalPool.ldEventPool;
}
export async function eventTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await eventPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '10s'");
    await client.query("SET LOCAL lock_timeout = '8s'");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}
