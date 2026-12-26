"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { autoRateLimit, createSqliteAutoLimitDriver } from "@/lib/auto-license-rate-limit";
import { AutoError } from "@/lib/auto-license-types";
import {
  AdminError, changeMoney, changePassword, CURRENCIES, lockAccountAccess, logoutAccount, unlockAccountAccess, type Currency,
} from "@/lib/luoyang-online/admin";
import {
  ADMIN_COOKIE, ADMIN_SESSION_SECONDS, checkAdminPassword, createAdminSession, isAdminSession,
} from "@/lib/luoyang-online/admin-session";
import { formatMoney } from "./format";

export type ActionResult = { ok: boolean; message: string };

const COOKIE_OPTIONS = {
  path: "/admin", httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production",
};
const limit = createSqliteAutoLimitDriver();

function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function failure(error: unknown): ActionResult {
  if (error instanceof AdminError || error instanceof AutoError) return { ok: false, message: error.message };
  console.error("Admin action failed.", error);
  return { ok: false, message: "Không thực hiện được. Xem lỗi ở cửa sổ chạy web rồi thử lại." };
}

/** Every change checks the admin session, because actions can be called without opening the page. */
async function asAdmin(work: () => Promise<string>): Promise<ActionResult> {
  try {
    if (!isAdminSession((await cookies()).get(ADMIN_COOKIE)?.value)) {
      return { ok: false, message: "Phiên quản trị đã hết hạn. Hãy đăng nhập lại." };
    }
    return { ok: true, message: await work() };
  } catch (error) {
    return failure(error);
  } finally {
    revalidatePath("/admin");
  }
}

export async function signIn(form: FormData): Promise<ActionResult> {
  try {
    // One shared counter, because a standalone server has no trusted client address.
    await autoRateLimit("adminLogin", "luoyang-admin", 1, limit);
    if (!checkAdminPassword(form.get("password"))) return { ok: false, message: "Mật khẩu quản trị không đúng." };
    (await cookies()).set(ADMIN_COOKIE, createAdminSession(), { ...COOKIE_OPTIONS, maxAge: ADMIN_SESSION_SECONDS });
    return { ok: true, message: "Đã đăng nhập." };
  } catch (error) {
    return failure(error);
  }
}

export async function signOut() {
  (await cookies()).set(ADMIN_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}

export async function updateMoney(form: FormData) {
  return asAdmin(async () => {
    const currency = text(form, "currency");
    if (!Object.hasOwn(CURRENCIES, currency)) throw new AdminError("Hãy chọn loại tiền.");
    const amount = text(form, "amount").trim();
    if (!/^[1-9]\d*$/.test(amount)) throw new AdminError("Số tiền phải là số nguyên lớn hơn 0.");
    const direction = text(form, "direction");
    if (direction !== "give" && direction !== "take") throw new AdminError("Hãy chọn cộng hoặc trừ.");
    const kind = currency as Currency;
    const { before, after } = await changeMoney(text(form, "username"), kind, Number(amount) * (direction === "give" ? 1 : -1));
    return `${formatMoney(before[kind], kind)} → ${formatMoney(after[kind], kind)} ${CURRENCIES[kind].label}.`;
  });
}

export async function updatePassword(form: FormData) {
  return asAdmin(async () => {
    await changePassword(text(form, "username"), text(form, "password"));
    return "Đã đổi mật khẩu và đăng xuất phiên đang mở.";
  });
}

export async function lock(form: FormData) {
  return asAdmin(async () => {
    await lockAccountAccess(text(form, "username"), text(form, "reason").trim().slice(0, 200));
    return "Đã khóa tài khoản.";
  });
}

export async function unlock(form: FormData) {
  return asAdmin(async () => {
    await unlockAccountAccess(text(form, "username"));
    return "Đã mở khóa.";
  });
}

export async function logout(form: FormData) {
  return asAdmin(async () => await logoutAccount(text(form, "username"))
    ? "Đã buộc đăng xuất." : "Tài khoản không có phiên nào đang mở.");
}
