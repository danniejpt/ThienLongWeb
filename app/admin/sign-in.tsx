"use client";

import { ActionForm } from "./action-form";
import { signIn } from "./actions";
import styles from "./admin.module.css";

export function SignIn() {
  return <main className={styles.gate}>
    <h1>Quản trị Lạc Dương</h1>
    <ActionForm action={signIn}>
      <label>Mật khẩu quản trị<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      <button className={styles.primary}>Đăng nhập</button>
    </ActionForm>
  </main>;
}
