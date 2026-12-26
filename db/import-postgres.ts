import { existsSync, renameSync, rmSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import pg from "pg";
import { characterNameKey } from "../lib/luoyang-accounts";
import { migrateDatabase } from "./schema";

// Parents come before the tables that reference them. Rate limits and 30-second tickets are not worth copying.
const tables = ["luoyang_accounts", "luoyang_characters", "luoyang_sessions", "luoyang_world_state", "luoyang_action_receipts",
  "luoyang_encounters", "luoyang_boss_damage", "luoyang_audit_events", "luoyang_auto_rong_viet_vouchers", "luoyang_hoa_dang_lamps"];
const BATCH = 1_000;

function encode(value: unknown): SQLInputValue {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  return value as SQLInputValue;
}

/** Copies every table into a new SQLite file. PostgreSQL is only read. */
async function importPostgres(connectionString: string, path: string) {
  if (existsSync(path)) throw new Error("LUOYANG_DATABASE_PATH already exists. Import into a new file.");
  const partial = path + ".importing";
  const discard = () => { for (const suffix of ["", "-wal", "-shm"]) rmSync(partial + suffix, { force: true }); };
  discard();
  migrateDatabase(partial);
  const target = new DatabaseSync(partial);
  const source = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  source.setTypeParser(pg.types.builtins.INT8, value => {
    if (!Number.isSafeInteger(Number(value))) throw new Error("An integer is too large to import");
    return Number(value);
  });
  source.setTypeParser(pg.types.builtins.JSONB, value => JSON.stringify(JSON.parse(value)));
  try {
    await source.connect();
    await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    target.exec("BEGIN");
    for (const table of tables) {
      await source.query(`DECLARE imported NO SCROLL CURSOR FOR SELECT * FROM ${table}`);
      let copied = 0;
      for (;;) {
        const { rows } = await source.query<Record<string, unknown>>(`FETCH ${BATCH} FROM imported`);
        if (!rows.length) break;
        if (table === "luoyang_characters") for (const row of rows) row.name_key = characterNameKey(String(row.name));
        const columns = Object.keys(rows[0]);
        const insert = target.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`);
        for (const row of rows) insert.run(...columns.map(column => encode(row[column])));
        copied += rows.length;
      }
      await source.query("CLOSE imported");
      const { rows: [{ total }] } = await source.query<{ total: number }>(`SELECT count(*) AS total FROM ${table}`);
      if (total !== copied) throw new Error(`Copied ${copied} of ${total} rows from ${table}`);
      console.log(`${table}: ${copied}`);
    }
    target.exec("COMMIT");
    target.close();
    renameSync(partial, path);
  } catch (error) {
    if (target.isOpen) target.close();
    discard();
    throw error;
  } finally { await source.end().catch(() => {}); }
}

if (!process.env.LUOYANG_DATABASE_URL || !process.env.LUOYANG_DATABASE_PATH) {
  try { process.loadEnvFile(".env.local"); } catch { /* Settings can also come from the environment. */ }
}
const { LUOYANG_DATABASE_URL: url, LUOYANG_DATABASE_PATH: path } = process.env;
if (!url || !path) throw new Error("Set LUOYANG_DATABASE_URL to the old database and LUOYANG_DATABASE_PATH to the new file.");
importPostgres(url, path).then(() => console.log("Import finished."), error => {
  // Connection errors can contain the host, and connection URLs/passwords must never appear in logs.
  console.error("Import failed.", error instanceof Error ? error.message.replaceAll(url, "[database]") : "Unknown error");
  process.exitCode = 1;
});
