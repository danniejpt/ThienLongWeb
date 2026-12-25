import { useId, useLayoutEffect, useRef } from "react";
import { useEscapeDismiss } from "./dialog-escape";
import { BitmapText, BitmapWords } from "./hud-font";
import "./pet-release-dialog.css";

const title = "Phóng sinh trân thú";

export function PetReleaseDialog({ name, speciesName, disabled, onConfirm, onClose }: {
  name: string;
  speciesName: string;
  disabled: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const modal = useEscapeDismiss<HTMLDialogElement>(onClose);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const promptId = useId();

  useLayoutEffect(() => {
    const dialog = modal.current;
    if (!dialog) return;
    dialog.showModal();
    cancel.current?.focus();
    return () => dialog.close();
  }, [modal]);

  return <dialog ref={modal} className="ld-equipment-layers ld-equip-panel ld-equip-discard ld-pet-release-dialog"
    data-combat-ui aria-labelledby={titleId} aria-describedby={promptId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="ld-equip-header">
      <span className="ld-equip-help" aria-hidden="true" />
      <h2 id={titleId}>{title}</h2>
      <button className="ld-equip-close" type="button" aria-label={`Đóng ${title}`} onClick={onClose}>×</button>
    </header>
    <form onSubmit={event => { event.preventDefault(); if (!disabled) onConfirm(); }}>
      <p id={promptId} className="ld-pet-release-prompt">
        <BitmapWords className="ld-pet-release-line" value={`Có muốn xác nhận phóng sinh [${name}](${speciesName})?`} />
      </p>
      <footer className="ld-equip-discard-actions">
        <button type="submit" disabled={disabled}><BitmapText className="ld-equip-discard-label" value="Duyệt" /></button>
        <button ref={cancel} type="button" onClick={onClose}>
          <BitmapText className="ld-equip-discard-label" value="Huỷ" />
        </button>
      </footer>
    </form>
  </dialog>;
}
