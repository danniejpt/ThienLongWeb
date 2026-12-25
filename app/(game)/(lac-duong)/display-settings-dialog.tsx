import { useEffect, useId, useRef, useState } from "react";
import { defaultDisplaySettings, GRAPHICS_PROFILES, type DisplaySettings, type GraphicsQuality } from "./graphics-settings";
import "./display-settings.css";

const levels = ["low", "medium", "high"] as const;
const levelLabels = ["Thấp", "Trung", "Cao"];
const presetLabels = levels.map(level => GRAPHICS_PROFILES[level].label);
const shadowLabels = ["Tiếp xúc", "Thấp", "Cao"];
const brightnessLabels = ["Dịu", "Chuẩn", "Sáng"];

type QualityControlProps = {
  position: string;
  label: string;
  labels?: readonly string[];
  value: GraphicsQuality;
  onChange: (value: GraphicsQuality) => void;
};

function QualityControl({ position, label, labels = levelLabels, value, onChange }: QualityControlProps) {
  const id = useId();
  const index = levels.indexOf(value);
  return (
    <div className={`ld-display-choice ld-display-choice--${position}`}>
      <label htmlFor={id}>{label}</label>
      <div className="ld-display-range">
        <button type="button" className="ld-display-left" aria-label={`Giảm ${label.toLowerCase()}`}
          onClick={() => onChange(levels[Math.max(index - 1, 0)])} />
        <input id={id} type="range" min="0" max="2" step="1" value={index} aria-valuetext={labels[index]}
          onChange={event => onChange(levels[event.currentTarget.valueAsNumber])} />
        <button type="button" className="ld-display-right" aria-label={`Tăng ${label.toLowerCase()}`}
          onClick={() => onChange(levels[Math.min(index + 1, 2)])} />
        <div className="ld-display-scale">
          {labels.map((option, stop) => <button type="button" key={option} tabIndex={-1}
            aria-label={`${label} ${option}`} onClick={() => onChange(levels[stop])}>{option}</button>)}
        </div>
      </div>
    </div>
  );
}

type DisplaySettingsDialogProps = {
  value: DisplaySettings;
  deviceQuality: GraphicsQuality;
  fullscreen: boolean | undefined;
  onApply: (value: DisplaySettings, fullscreen: boolean | undefined) => void;
  onClose: () => void;
};

export function DisplaySettingsDialog({ value, deviceQuality, fullscreen, onApply, onClose }: DisplaySettingsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [draft, setDraft] = useState(value);
  const [draftFullscreen, setDraftFullscreen] = useState(fullscreen);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    function fit() {
      const scale = Math.min(1, (window.innerWidth - 12) / 510, (window.innerHeight - 12) / 365);
      element?.style.setProperty("--ld-display-zoom", String(scale));
    }
    fit();
    element.showModal();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      element.close();
    };
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog ref={dialog} className="ld-display" aria-labelledby={title} onCancel={event => {
      event.preventDefault();
      close();
    }}>
      <header>
        <h2 className="ld-display-title" id={title}>Thiết lập hiển thị</h2>
        <button className="ld-display-help" type="button" aria-label="Trợ giúp thiết lập hiển thị"
          aria-expanded={help} onClick={() => setHelp(open => !open)} />
        <button className="ld-display-close" type="button" aria-label="Đóng thiết lập hiển thị" onClick={close} />
        {help && <p className="ld-display-hint" role="status">
          Tắt tự điều chỉnh độ phân giải để giữ độ nét ổn định. Bấm Duyệt để lưu thiết lập.
        </p>}
      </header>
      <form onSubmit={event => {
        event.preventDefault();
        dialog.current?.close();
        onApply(draft, draftFullscreen);
      }}>
        <section aria-label="Mục lựa chọn hiển thị">
          <h3 className="ld-display-section ld-display-section--view">Mục lựa chọn hiển thị</h3>
          <QualityControl position="shadow" label="Độ bóng" labels={shadowLabels} value={draft.shadows}
            onChange={shadows => setDraft(current => ({ ...current, shadows }))} />
          <QualityControl position="preset" label="Chất lượng đồ họa" labels={presetLabels} value={draft.quality}
            onChange={quality => setDraft(current => ({ ...current, quality, shadows: quality, effects: quality }))} />
          <QualityControl position="effect" label="Hiệu ứng" value={draft.effects}
            onChange={effects => setDraft(current => ({ ...current, effects }))} />
          <QualityControl position="brightness" label="Độ sáng" labels={brightnessLabels} value={draft.brightness}
            onChange={brightness => setDraft(current => ({ ...current, brightness }))} />
          <label className="ld-display-check ld-display-fog">
            <input type="checkbox" checked={draft.fog}
              onChange={event => setDraft({ ...draft, fog: event.currentTarget.checked })} />
            Hiển thị sương mù
          </label>
        </section>
        <section aria-label="Mục lựa chọn văn lý">
          <h3 className="ld-display-section ld-display-section--texture">Mục lựa chọn văn lý</h3>
          <QualityControl position="texture" label="Lọc kết cấu" value={draft.textureFiltering}
            onChange={textureFiltering => setDraft(current => ({ ...current, textureFiltering }))} />
        </section>
        <section aria-label="Khác">
          <h3 className="ld-display-section ld-display-section--other">Khác</h3>
          {draftFullscreen !== undefined && <label className="ld-display-window">
            Chế độ màn hình
            <select value={draftFullscreen ? "fullscreen" : "windowed"}
              onChange={event => setDraftFullscreen(event.currentTarget.value === "fullscreen")}>
              <option value="windowed">Cửa sổ</option>
              <option value="fullscreen">Toàn màn hình</option>
            </select>
          </label>}
          <label className="ld-display-check ld-display-resolution">
            <input type="checkbox" checked={draft.adaptiveResolution}
              onChange={event => setDraft({ ...draft, adaptiveResolution: event.currentTarget.checked })} />
            Tự điều chỉnh độ phân giải
          </label>
        </section>
        <footer className="ld-display-actions">
          <button className="ld-display-default" type="button" onClick={() => {
            setDraft(defaultDisplaySettings(deviceQuality));
            setDraftFullscreen(fullscreen);
          }}>Mặc định</button>
          <button className="ld-display-accept" type="submit">Duyệt</button>
          <button className="ld-display-cancel" type="button" onClick={close}>Huỷ</button>
        </footer>
      </form>
    </dialog>
  );
}
