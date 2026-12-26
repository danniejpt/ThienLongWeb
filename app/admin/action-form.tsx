"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionResult } from "./actions";
import styles from "./admin.module.css";

/** Keeps what was typed when an action fails, and clears the form when it succeeds. */
export function ActionForm({ action, username, disabled, children }: {
  action: (form: FormData) => Promise<ActionResult>; username?: string; disabled?: boolean; children: ReactNode;
}) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
    if (username) data.set("username", username);
    setResult(null);
    startTransition(async () => {
      let next: ActionResult;
      try { next = await action(data); } catch {
        next = { ok: false, message: "Không kết nối được tới web. Kiểm tra web còn chạy rồi thử lại." };
      }
      if (next.ok) form.reset();
      startTransition(() => setResult(next));
    });
  }

  return <form className={styles.form} onSubmit={submit}>
    <fieldset disabled={disabled || pending}>{children}</fieldset>
    <p role="status" className={result?.ok === false ? styles.error : styles.success}>{pending ? "Đang xử lý…" : result?.message}</p>
  </form>;
}
