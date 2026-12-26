import type { Metadata } from "next";
import { accountHistory, listAccounts } from "@/lib/luoyang-online/admin";
import { GAME_MAPS, type GameMapId } from "../(game)/(lac-duong)/game-maps";
import { Accounts } from "./accounts";
import { adminGate } from "./gate";

export const metadata: Metadata = { title: "Quản trị Lạc Dương", robots: { index: false, follow: false } };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tk?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate) return gate;

  const { tk } = await searchParams;
  const accounts = (await listAccounts()).map(account => ({
    ...account, map: account.map && (GAME_MAPS[account.map as GameMapId]?.name ?? account.map),
  }));
  const selected = accounts.find(account => account.username === tk) ?? null;
  return <Accounts accounts={accounts} selected={selected} history={selected ? await accountHistory(selected.id) : []} />;
}
