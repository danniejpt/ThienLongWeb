"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AUTO_RONG_VIET_VOUCHER_PENDING } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import type { ActionResult } from "@/lib/luoyang-online/protocol";
import { normalizeZaloPhoneNumber } from "@/lib/zalo-phone";
import type { AutoRongVietVoucherItem } from "./equipment-state";
import { BitmapText } from "./hud-font";
import "./auto-rong-viet-voucher.css";

export function AutoRongVietVoucherDialog({ item, onSubmit, onClose }: {
  item: AutoRongVietVoucherItem;
  onSubmit: (zaloPhone: string) => Promise<ActionResult>;
  onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const title = useId();
  const field = useId();
  const feedback = useId();
  const pending = item.zaloLast4 !== undefined;

  useEffect(() => {
    const dialog = modal.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (!busy) (pending ? closeButton : input).current?.focus();
  }, [busy, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitting.current) return;
    const zaloPhone = normalizeZaloPhoneNumber(phone);
    if (!zaloPhone) {
      setError("Số Zalo Việt Nam chưa hợp lệ.");
      input.current?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    const result = await onSubmit(zaloPhone).catch(() => undefined);
    submitting.current = false;
    setBusy(false);
    if (!result?.ok) setError("Chưa lưu được số Zalo. Hãy thử lại.");
  }

  function close() {
    if (!submitting.current) onClose();
  }

  return <dialog ref={modal} className="ld-voucher-dialog" aria-labelledby={title} onCancel={event => {
    event.preventDefault();
    close();
  }}>
    <h2 id={title} className="ld-window-title"><BitmapText className="ld-equip-title-text" value="Nhận thưởng Auto Rồng Việt" /></h2>
    <span className="ld-voucher-help" aria-hidden="true" />
    <button className="ld-voucher-close" type="button" aria-label="Đóng hộp thoại nhận thưởng" disabled={busy} onClick={close} />
    <form onSubmit={submit} aria-busy={busy} data-pending={pending}>
      {pending ? <p className="ld-voucher-pending" role="status">
        <BitmapText className="ld-voucher-text" value={AUTO_RONG_VIET_VOUCHER_PENDING} />
        <span>•••• {item.zaloLast4}</span>
      </p> : <>
        <label htmlFor={field}><BitmapText className="ld-voucher-text" value="Số Zalo" /></label>
        <input id={field} ref={input} type="tel" inputMode="tel" autoComplete="tel" maxLength={18}
          aria-invalid={!!error} aria-describedby={feedback} readOnly={busy} value={phone}
          onChange={event => { setPhone(event.currentTarget.value); setError(""); }} />
        <p id={feedback} className="ld-voucher-error" role="status">{error}</p>
      </>}
      <footer className="ld-voucher-actions">
        {!pending && <button type="submit" disabled={busy}><BitmapText className="ld-voucher-text" value="Duyệt" /></button>}
        <button ref={closeButton} type="button" disabled={busy} onClick={close}>
          <BitmapText className="ld-voucher-text" value={pending ? "Đóng" : "Huỷ"} />
        </button>
      </footer>
    </form>
  </dialog>;
}
