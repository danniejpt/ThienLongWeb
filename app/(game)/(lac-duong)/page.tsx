import type { Metadata } from "next";
import { cookies } from "next/headers";
import { loadLuoyangPlayer } from "@/lib/luoyang-accounts";
import { LUOYANG_COOKIE } from "@/lib/luoyang-session";
import { resolveGameSession } from "@/lib/luoyang-online/auth";
import { luoyangDatabase } from "@/lib/luoyang-online/db";
import { LandscapeGate } from "./landscape-gate";
import LuoyangLobby from "./lobby";
import LuoyangGame from "./luoyang-game";
import "./luoyang.css";

export const metadata: Metadata = {
  title: "Dạo Thành Lạc Dương",
  description: "Dạo phố trong phân cảnh Lạc Dương 3D dưới ánh hoa đăng.",
  robots: { index: false, follow: false },
};

export default async function LuoyangPage({ searchParams }: {
  searchParams: Promise<{ play?: string | string[] }>;
}) {
  try {
    const session = await resolveGameSession((await cookies()).get(LUOYANG_COOKIE)?.value);
    const player = session ? await loadLuoyangPlayer(session.accountId, luoyangDatabase()) : null;
    if (player?.character && (await searchParams).play === "1") {
      return <LandscapeGate>
        <LuoyangGame key={player.id} profile={player.character} gameUrl={process.env.LUOYANG_GAME_WS_URL ?? ""} />
      </LandscapeGate>;
    }
    return <LandscapeGate><LuoyangLobby player={player ?? undefined} /></LandscapeGate>;
  } catch {
    return <LandscapeGate><LuoyangLobby unavailable /></LandscapeGate>;
  }
}
