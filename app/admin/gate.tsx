import { cookies } from "next/headers";
import { ADMIN_COOKIE, ADMIN_PASSWORD_MIN, adminEnabled, isAdminSession } from "@/lib/luoyang-online/admin-session";
import styles from "./admin.module.css";
import { SignIn } from "./sign-in";

/** What to show instead of an admin page, or nothing for a signed-in operator. */
export async function adminGate() {
  // Reading the cookie first keeps these pages out of the build-time render.
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!adminEnabled()) {
    return <main className={styles.gate}>
      <h1>Trang quản trị đang tắt</h1>
      <p>Đặt <code>LUOYANG_ADMIN_PASSWORD</code> từ {ADMIN_PASSWORD_MIN} ký tự trong tệp <code>.env.local</code>, khởi động lại web rồi mở lại trang này.</p>
    </main>;
  }
  if (!isAdminSession(token)) return <SignIn />;
}
