import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDialogWindow } from "./dialog-escape";
import "./time-controls.css";

const PRESETS = [
  { label: "Bình minh", hour: 6 },
  { label: "Ban ngày", hour: 12 },
  { label: "Hoàng hôn", hour: 20.5 },
  { label: "Ban đêm", hour: 1 },
] as const;

export function formatGameMinute(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function TimeControls({ minutes, branch, onSetGameHour, children }: {
  minutes: number;
  branch: string;
  onSetGameHour: (hour: number) => void;
  children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const initialFocus = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const panel = useDialogWindow<HTMLElement>(close, !!container);
  const [draggedMinute, setDraggedMinute] = useState<number>();
  const time = formatGameMinute(minutes);

  useEffect(() => {
    if (!container) return;
    initialFocus.current?.focus({ preventScroll: true });
    function dismissOutside(event: PointerEvent) {
      if (!(event.target instanceof Node) || panel.current?.contains(event.target) || trigger.current?.contains(event.target)) return;
      setContainer(null);
      setDraggedMinute(undefined);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [container, panel]);

  function close() {
    setContainer(null);
    setDraggedMinute(undefined);
    trigger.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== "Escape") event.stopPropagation();
  }

  const sliderMinute = draggedMinute ?? minutes;
  return (
    <>
      <button className="ld-native-map-clock ld-time-trigger" ref={trigger} type="button"
        aria-label={`Chỉnh giờ trong game, ${time} · Giờ ${branch}`} data-ld-tooltip={`${time} · Giờ ${branch} · Chỉnh giờ`}
        aria-expanded={!!container} aria-controls={container ? id : undefined} onKeyDown={handleKey}
        onClick={() => {
          if (container) close();
          else setContainer(trigger.current?.closest<HTMLElement>(".ld-game") ?? document.body);
        }}>
        {children}
      </button>
      {container && createPortal(
        <section className="ld-time-panel" id={id} ref={panel} aria-labelledby={`${id}-heading`} onKeyDown={handleKey}>
          <div className="ld-time-panel-heading">
            <h2 id={`${id}-heading`}>Giờ trong game</h2>
            <time dateTime={time}>{time}</time>
            <button className="ld-time-close" type="button" aria-label="Đóng chỉnh giờ" onClick={close}>×</button>
          </div>
          <div className="ld-time-presets">
            {PRESETS.map(({ label, hour }, index) => (
              <button key={hour} type="button" ref={index === 0 ? initialFocus : undefined}
                data-ld-tooltip={formatGameMinute(hour * 60)} onClick={() => onSetGameHour(hour)}>{label}</button>
            ))}
          </div>
          <input className="ld-time-slider" type="range" min={0} max={1439} step={1} value={sliderMinute}
            aria-label="Chọn giờ và phút" aria-valuetext={formatGameMinute(sliderMinute)}
            onPointerDown={() => setDraggedMinute(minutes)} onPointerUp={() => setDraggedMinute(undefined)}
            onPointerCancel={() => setDraggedMinute(undefined)} onBlur={() => setDraggedMinute(undefined)}
            onChange={event => {
              const minute = event.currentTarget.valueAsNumber;
              setDraggedMinute(previous => previous === undefined ? previous : minute);
              onSetGameHour(minute / 60);
            }} />
        </section>, container,
      )}
    </>
  );
}
