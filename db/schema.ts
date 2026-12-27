import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Append new files only. The position of a file is the schema version stored in the database.
const migrations = ["001_luoyang.sql", "002_account_lock.sql", "003_bot_control.sql", "004_tonglieu_rewards.sql"];

/** Creates or upgrades the database file, and leaves existing player data in place. */
export function migrateDatabase(path: string) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 15_000 });
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("BEGIN IMMEDIATE");
    try {
      const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
      if (version > migrations.length) throw new Error("The database was created by a newer version");
      for (const file of migrations.slice(version)) db.exec(readFileSync(new URL(file, import.meta.url), "utf8"));
      db.exec(`PRAGMA user_version = ${migrations.length}`);
      db.exec("COMMIT");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
  } finally { db.close(); }
}
