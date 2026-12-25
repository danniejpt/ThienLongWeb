import { THIEN_TU_EVENT } from "@/lib/lac-duong-combat/thien-tu";
import "./entry-loading.css";

export const ENTRY_LOADING_ART = "/assets/lac-duong-event-loading.webp";

export function EntryLoading({ mapName = "Lạc Dương", step = 0, onSettings }: {
  mapName?: string;
  step?: number;
  onSettings?: () => void;
}) {
  return (
    <div className="ld-entry-loading" role="status" aria-label={"Đang tải " + mapName}>
      <img className="ld-entry-loading-art" src={ENTRY_LOADING_ART} alt="" width={1536} height={1024} fetchPriority="high" />
      <div className="ld-entry-loading-content">
        <h1>{THIEN_TU_EVENT}</h1>
        <p>Đang tải {mapName}…</p>
        <div className="ld-entry-loading-track" role="progressbar" aria-label={"Tiến trình vào " + mapName}
          aria-valuemin={0} aria-valuemax={3} aria-valuenow={step}>
          <span style={{ clipPath: `inset(0 ${100 - step * 100 / 3}% 0 0)` }} />
        </div>
        {onSettings && <button type="button" onClick={onSettings}>Thiết lập hiển thị</button>}
      </div>
    </div>
  );
}
