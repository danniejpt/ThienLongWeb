import type { Metadata } from "next";
import { botOverview } from "@/lib/luoyang-online/bots/config";
import { adminGate } from "../gate";
import { AdminHeader } from "../header";
import styles from "../admin.module.css";
import { Bots } from "./bots";

export const metadata: Metadata = { title: "Bot và bang chiến", robots: { index: false, follow: false } };

export default async function BotPage() {
  const gate = await adminGate();
  if (gate) return gate;
  return <div className={styles.page}>
    <AdminHeader current="/admin/bot" />
    <Bots overview={await botOverview()} />
  </div>;
}
