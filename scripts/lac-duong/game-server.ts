import { closeLuoyangDatabase, luoyangDatabase } from "../../lib/luoyang-online/db";
import { loadWorldGeometry } from "../../lib/luoyang-online/geometry";
import { createGameService } from "../../lib/luoyang-online/service";

async function main() {
  if (!process.env.LUOYANG_DATABASE_PATH) {
    try { process.loadEnvFile(".env.local"); } catch { /* Runtime providers inject environment variables. */ }
  }
  const allowed = new Set((process.env.LUOYANG_WEB_ORIGINS ?? "").split(",").map(value => value.trim()).filter(Boolean));
  if (!allowed.size || [...allowed].some(value => {
    const parsed = new URL(value);
    return parsed.origin !== value || !["https:", "http:"].includes(parsed.protocol);
  })) throw new Error("Set LUOYANG_WEB_ORIGINS to the web origins");
  const port = Number(process.env.PORT ?? 3230);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  luoyangDatabase();
  const geometry = await loadWorldGeometry();
  const service = createGameService(geometry, allowed, undefined, { bots: true });
  service.server.listen(port, "0.0.0.0", () => console.log(`Lạc Dương online listens on port ${port}`));
  service.server.on("error", () => { console.error("Lạc Dương game listener unavailable"); process.exitCode = 1; });
  let closing = false;
  function stop() {
    if (closing) return;
    closing = true;
    void service.shutdown().finally(() => closeLuoyangDatabase());
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

void main().catch(() => { console.error("Cannot start Lạc Dương online. Check the game environment, database file and geometry pack."); process.exitCode = 1; });
