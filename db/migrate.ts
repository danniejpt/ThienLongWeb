import { migrateDatabase } from "./schema";

if (!process.env.LUOYANG_DATABASE_PATH) {
  try { process.loadEnvFile(".env.local"); } catch { /* CI uses environment variables. */ }
}
const path = process.env.LUOYANG_DATABASE_PATH;
if (!path) throw new Error("Set LUOYANG_DATABASE_PATH.");
try {
  migrateDatabase(path);
  console.log("Lạc Dương online tables are ready.");
} catch (error) {
  console.error("Luoyang migration failed.", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
