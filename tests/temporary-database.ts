import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { migrateDatabase } from "../db/schema";
import { SqliteDatabase } from "../lib/luoyang-online/sqlite";

/** A migrated database file that is closed and deleted after the test. */
export function temporaryDatabase(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "luoyang-db-"));
  const path = join(directory, "game.sqlite");
  const opened: SqliteDatabase[] = [];
  t.after(() => {
    for (const database of opened) database.close();
    rmSync(directory, { recursive: true });
  });
  migrateDatabase(path);
  return {
    path,
    open() {
      const database = new SqliteDatabase(path);
      opened.push(database);
      return database;
    },
  };
}
