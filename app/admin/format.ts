import type { Currency } from "@/lib/luoyang-online/admin";

// Gold and jiaozi are stored in copper. The admin library cannot be imported here, because it opens the database.
const UNITS: Record<Currency, number> = { knb: 1, gold: 10_000, jiaozi: 10_000 };
const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

export const formatMoney = (value: number | null | undefined, currency: Currency) => number.format((value ?? 0) / UNITS[currency]);
export const formatTime = (value: number) => date.format(value);
