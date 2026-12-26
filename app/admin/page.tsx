import type { Metadata } from "next";
import { cookies } from "next/headers";
import { accountHistory, listAccounts } from "@/lib/luoyang-online/admin";
import { ADMIN_COOKIE, ADMIN_PASSWORD_MIN, adminEnabled, isAdminSession } from "@/lib/luoyang-online/admin-session";
import { GAME_MAPS, type GameMapId } from "../(game)/(lac-duong)/game-maps";
import { Accounts } from "./accounts";
import styles from "./admin.module.css";
import { SignIn } from "./sign-in";

export const metadata: Metadata = { title: "Quản trị Lạc Dương", robots: { index: false, follow: false } };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tk?: string | string[] }> }) {
  // Reading the cookie first keeps this page out of the build-time render.
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!adminEnabled()) {
    return <main className={styles.gate}>
      <h1>Trang quản trị đang tắt</h1>
      <p>Đặt <code>LUOYANG_ADMIN_PASSWORD</code> từ {ADMIN_PASSWORD_MIN} ký tự trong tệp <code>.env.local</code>, khởi động lại web rồi mở lại trang này.</p>
    </main>;
  }
  if (!isAdminSession(token)) return <SignIn />;

  const { tk } = await searchParams;
  const accounts = (await listAccounts()).map(account => ({
    ...account, map: account.map && (GAME_MAPS[account.map as GameMapId]?.name ?? account.map),
  }));
  const selected = accounts.find(account => account.username === tk) ?? null;
  return <Accounts accounts={accounts} selected={selected} history={selected ? await accountHistory(selected.id) : []} />;
}
