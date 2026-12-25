import { useEffect, useId, useRef, useState } from "react";
import { AUDIO_CHANNELS, defaultAudioSettings, type AudioSettings } from "./audio-settings";
import "./sound-settings.css";

const labels = {
  music: "Nhạc nền",
  ambience: "Âm hiệu hoàn cảnh",
  skills: "Âm hiệu kỹ năng",
  ui: "Âm hiệu sự kiện",
};

export function SoundSettingsDialog({ value, onApply, onClose }: {
  value: AudioSettings;
  onApply: (value: AudioSettings) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [draft, setDraft] = useState(value);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    function fit() {
      const scale = Math.min(1, (window.innerWidth - 12) / 384, (window.innerHeight - 12) / 256);
      element?.style.setProperty("--ld-sound-zoom", String(scale));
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

  return <dialog ref={dialog} className="ld-sound" aria-labelledby={title} onCancel={event => {
    event.preventDefault();
    close();
  }}>
    <header>
      <h2 id={title}>Cài đặt âm thanh</h2>
      <button className="ld-sound-help" type="button" aria-label="Trợ giúp cài đặt âm thanh"
        aria-expanded={help} onClick={() => setHelp(open => !open)} />
      <button className="ld-sound-close" type="button" aria-label="Đóng cài đặt âm thanh" data-ui-sound="18" onClick={close} />
      {help && <p className="ld-sound-hint" role="status">Bỏ dấu chọn để tắt từng mục. Bấm Duyệt để lưu.</p>}
    </header>
    <form onSubmit={event => {
      event.preventDefault();
      onApply(draft);
      dialog.current?.close();
    }}>
      <label className="ld-sound-mute">
        <input type="checkbox" checked={draft.muted}
          onChange={event => setDraft({ ...draft, muted: event.currentTarget.checked })} />Tắt âm thanh
      </label>
      <div className="ld-sound-channels">
        {AUDIO_CHANNELS.map(channel => <div className="ld-sound-channel" key={channel}>
          <label>
            <input type="checkbox" checked={draft[channel].enabled} disabled={draft.muted}
              aria-label={`Bật ${labels[channel].toLowerCase()}`}
              onChange={event => setDraft({ ...draft, [channel]: { ...draft[channel], enabled: event.currentTarget.checked } })} />
            {labels[channel]}
          </label>
          <span className="ld-sound-limit" aria-hidden="true">Thấp</span>
          <input type="range" min="0" max="100" step="1" value={draft[channel].volume}
            aria-label={labels[channel]} aria-valuetext={`${draft[channel].volume}%`}
            disabled={draft.muted || !draft[channel].enabled}
            onChange={event => setDraft({ ...draft, [channel]: { ...draft[channel], volume: event.currentTarget.valueAsNumber } })} />
          <span className="ld-sound-limit" aria-hidden="true">Cao</span>
          <span className="ld-sound-percent" aria-hidden="true">{draft[channel].volume}%</span>
        </div>)}
      </div>
      <footer>
        <button className="ld-sound-default" type="button" onClick={() => setDraft(defaultAudioSettings())}>Mặc định</button>
        <button className="ld-sound-accept" type="submit">Duyệt</button>
        <button className="ld-sound-cancel" type="button" onClick={close}>Huỷ</button>
      </footer>
    </form>
  </dialog>;
}
