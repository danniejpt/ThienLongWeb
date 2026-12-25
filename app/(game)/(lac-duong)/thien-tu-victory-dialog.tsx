import { useEffect, useId, useRef, useState } from "react";
import { LUOYANG_PATH } from "@/lib/luoyang-character";
import type { RankingEntry } from "@/lib/luoyang-online/protocol";
import "./thien-tu-victory-dialog.css";

export function ThienTuVictoryDialog({ disabled, onConfirm }: {
  disabled: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  const titleId = useId();
  const speechId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [place, setPlace] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void fetch(LUOYANG_PATH + "game/ranking?scope=self", { signal: request.signal }).then(async response => {
      if (!response.ok) return;
      const { entries } = await response.json() as { entries: RankingEntry[] };
      const entry = entries[0];
      if (!request.signal.aborted && entry?.result === "won") setPlace(entry.place);
    }).catch(() => {});
    return () => request.abort();
  }, []);

  async function confirm() {
    setBusy(true);
    setFailed(false);
    try {
      if (await onConfirm()) return;
    } catch {
      // The server snapshot closes the dialog only after confirmation has been saved.
    }
    setBusy(false);
    setFailed(true);
  }

  const rank = place === 1 ? "Hạng nhất" : place && `Hạng ${place}`;

  return <dialog ref={dialog} className="ld-thien-tu-victory" aria-labelledby={titleId} aria-describedby={speechId}
    aria-busy={busy} onCancel={event => event.preventDefault()} onKeyDown={event => event.stopPropagation()}>
    <div className="ld-thien-tu-victory-sparks" aria-hidden="true">
      <i /><i /><i /><i /><i /><i />
    </div>
    <div className="ld-thien-tu-victory-body">
      <p className="ld-thien-tu-victory-result">Đã hạ Thiên Tử</p>
      <h2 id={titleId}>Đại cao thủ</h2>
      <div className="ld-thien-tu-victory-speech">
        <strong>Thiên Tử</strong>
        <p id={speechId}>“Hay lắm! Tài năng của các hạ thật xuất chúng. Trận này, ta tâm phục khẩu phục.”</p>
      </div>
      <div className="ld-thien-tu-victory-footer">
        <p className="ld-thien-tu-victory-rank">
          <span>{rank ? "Bảng xếp hạng" : "Kết quả"}</span>
          <strong>{rank || "Đã ghi nhận"}</strong>
        </p>
        <button type="button" autoFocus disabled={disabled || busy} onClick={() => { void confirm(); }}>Đồng ý</button>
      </div>
    </div>
    {failed && <p className="ld-thien-tu-victory-error" role="alert">Chưa thể xác nhận. Hãy thử lại.</p>}
  </dialog>;
}
