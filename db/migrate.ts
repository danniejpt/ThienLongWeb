import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const gameConnection = () => process.env.LUOYANG_DATABASE_URL_UNPOOLED || process.env.LUOYANG_DATABASE_URL;
if (!gameConnection()) {
  try { process.loadEnvFile(".env.local"); } catch { /* CI uses environment variables. */ }
}
const connectionString = gameConnection();
if (!connectionString) throw new Error("Set LUOYANG_DATABASE_URL_UNPOOLED or LUOYANG_DATABASE_URL.");
const gameMigrations = ["006_ech_auto_rate_limits.sql", "009_luoyang_accounts.sql", "010_luoyang_online.sql",
  "011_luoyang_character_names.sql", "012_luoyang_auto_rong_viet_vouchers.sql", "013_luoyang_hoa_dang.sql"];
async function main() {
 const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15000 });
 try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ld-skill-event-migrations'))");
  for (const migration of gameMigrations) {
    await client.query(await readFile(resolve("db", migration), "utf8"));
  }
  await client.query("COMMIT");
  console.log("Lạc Dương online tables are ready.");
 } catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  // Connection URLs/passwords must never appear in deployment logs.
  console.error("Luoyang migration failed.", error instanceof Error ? error.name : "Unknown error");
  process.exitCode = 1;
 } finally { await client.end(); }
}
void main();
