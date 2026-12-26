import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { ServiceNpcId } from "@/lib/luoyang-npc-services";
import { useDialogWindow } from "./dialog-escape";
import { GAME_MAPS, type GameMapId } from "./game-maps";
import { BitmapText } from "./hud-font";
import type { MapPoint } from "./navigation";
import { readGuidePoint, type GuideDestination } from "./travel-guide";
import nativeGuide from "./travel-guide-data.json";
import "./travel-guide.css";

const { frame, rects, tabs, list, labels } = nativeGuide;
type GuideFilter = number | "elite" | "transfer";

type GuideProps = {
  mapId: GameMapId;
  readDestinations: () => GuideDestination[];
  onNavigate: (point: MapPoint, serviceNpc?: ServiceNpcId) => boolean;
};

function absoluteRect([left, top, width, height]: readonly number[]) {
  return { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

function coordinateText(point: MapPoint) {
  return { x: String(Math.trunc(point.x)), z: String(Math.trunc(point.z)) };
}

function sameDestinations(current: readonly GuideDestination[], next: readonly GuideDestination[]) {
  return current.length === next.length && current.every((entry, index) => {
    const updated = next[index];
    return entry.id === updated.id && entry.category === updated.category && entry.serviceNpc === updated.serviceNpc &&
      entry.group === updated.group && entry.name === updated.name && entry.summary === updated.summary &&
      entry.tooltip === updated.tooltip && entry.point.x === updated.point.x && entry.point.z === updated.point.z;
  });
}

function TravelGuide({ panelId, mapId, readDestinations, onNavigate, onClose }: GuideProps & {
  panelId: string;
  onClose: () => void;
}) {
  const dialog = useDialogWindow<HTMLElement>(onClose);
  const closeButton = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLUListElement>(null);
  const [destinations, setDestinations] = useState(readDestinations);
  const lastDestinations = useRef(destinations);
  const [filter, setFilter] = useState<GuideFilter>(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState({ x: "", z: "" });
  const [status, setStatus] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const selected = destinations.find(entry => entry.id === selectedId);
  const coordinates = selected ? coordinateText(selected.point) : draft;

  const filters: { value: GuideFilter; label: string }[] = (mapId === "luoyang" ? [0, 5, 6, 7] : [0, 1])
    .map((value, index) => ({ value, label: labels[mapId === "luoyang" ? "luoyang" : "songshan"][index] }));
  if (mapId === "songshan") filters.push({ value: "elite", label: "Đầu mục" }, { value: "transfer", label: "Trạm" });

  const matches = useMemo(() => destinations.filter(entry => filter === 0
    || (typeof filter === "number" ? entry.group === filter : entry.category === filter)), [destinations, filter]);
  const maximumScroll = Math.max(0, matches.length * list.rowHeight - list.scrollHeight);

  useEffect(() => {
    closeButton.current?.focus();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = readDestinations();
      if (sameDestinations(lastDestinations.current, next)) return;
      lastDestinations.current = next;
      setDestinations(next);
    }, 500);
    return () => window.clearInterval(timer);
  }, [readDestinations]);

  function chooseFilter(value: GuideFilter) {
    setFilter(value);
    results.current?.scrollTo({ top: 0 });
    setScrollTop(0);
  }

  function select(entry: GuideDestination) {
    setSelectedId(entry.id);
    setDraft(coordinateText(entry.point));
    setStatus("");
  }

  function setCoordinate(axis: "x" | "z", value: string) {
    if (!/^\d{0,3}$/.test(value)) return;
    setSelectedId(undefined);
    setDraft({ ...coordinates, [axis]: value });
    setStatus("");
  }

  function navigate(destinationId = selectedId) {
    let point: MapPoint | undefined;
    let npc: ServiceNpcId | undefined;
    if (destinationId !== undefined) {
      const destination = readDestinations().find(entry => entry.id === destinationId);
      point = destination?.point;
      npc = destination?.serviceNpc;
      if (!point) {
        setStatus("Mục tiêu hiện chưa có trên bản đồ.");
        return;
      }
    } else {
      point = readGuidePoint(coordinates.x, coordinates.z, mapId);
      if (!point) {
        setStatus("Nhập X và Z từ 1 đến " + (GAME_MAPS[mapId].size - 1) + ".");
        return;
      }
    }
    if (onNavigate(point, npc)) onClose();
    else setStatus("Tự động tìm đường không thể đến địa điểm mục tiêu.");
  }

  const listStyle = {
    ...absoluteRect(rects.list),
    "--ld-guide-column": list.firstColumnWidth + "px",
    "--ld-guide-header": list.headerHeight + "px",
    "--ld-guide-scroll": list.scrollWidth + "px",
    "--ld-guide-arrow": list.arrowHeight + "px",
    "--ld-guide-row": list.rowHeight + "px",
  } as CSSProperties;

  return (
    <section ref={dialog} className="ld-travel-guide" id={panelId} role="dialog" aria-labelledby={panelId + "-title"}
      style={{ width: frame.width, height: frame.height, top: `calc(${frame.top}px * var(--ld-hud-scale, 1))` }}
      onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
      <h2 className="ld-travel-guide-title" id={panelId + "-title"} style={absoluteRect(rects.title)}>{labels.title}</h2>
      <button className="ld-travel-guide-help" style={absoluteRect(rects.help)} type="button" aria-label="Trợ giúp chỉ đường"
        onClick={() => setStatus("Bấm một lần để lấy tọa độ. Bấm đúp hoặc chọn Dịch để chạy đến điểm.")} />
      <button ref={closeButton} className="ld-travel-guide-close" style={absoluteRect(rects.close)} type="button"
        aria-label={"Đóng " + labels.title} onClick={onClose} />
      <div role="group" aria-label="Loại đích">
        {filters.map(({ value, label }, index) => (
          <button key={value} className="ld-travel-guide-tab" style={absoluteRect(tabs[index])} type="button"
            aria-pressed={filter === value} onClick={() => chooseFilter(value)}>
            <BitmapText className="ld-travel-guide-text" value={label} />
          </button>
        ))}
      </div>
      <div className="ld-travel-guide-list" style={listStyle}>
        <div className="ld-travel-guide-columns" aria-hidden="true">
          {labels.columns.map(label => <BitmapText key={label} className="ld-travel-guide-text" value={label} />)}
        </div>
        <ul ref={results} className="ld-travel-guide-destinations" aria-label="Các điểm đến"
          onScroll={event => setScrollTop(event.currentTarget.scrollTop)}>
          {matches.map(entry => (
            <li key={entry.id}>
              <button type="button" aria-pressed={selectedId === entry.id} data-ld-tooltip={entry.tooltip || entry.name}
                onClick={() => select(entry)} onDoubleClick={() => navigate(entry.id)}>
                <BitmapText className="ld-travel-guide-text" value={entry.name} />
                <BitmapText className="ld-travel-guide-text" value={entry.summary} />
              </button>
            </li>
          ))}
          {!matches.length && <li className="ld-travel-guide-empty">Không có đích phù hợp.</li>}
        </ul>
        <div className="ld-travel-guide-scroll">
          <button className="ld-travel-guide-scroll-up" type="button" aria-label="Cuộn lên" disabled={scrollTop <= 0}
            onClick={() => results.current?.scrollBy({ top: -list.rowHeight })} />
          <input type="range" min={0} max={maximumScroll} value={Math.min(scrollTop, maximumScroll)}
            aria-label="Cuộn danh sách" disabled={maximumScroll === 0}
            onChange={event => results.current?.scrollTo({ top: event.currentTarget.valueAsNumber })} />
          <button className="ld-travel-guide-scroll-down" type="button" aria-label="Cuộn xuống"
            disabled={scrollTop >= maximumScroll} onClick={() => results.current?.scrollBy({ top: list.rowHeight })} />
        </div>
      </div>
      <form onSubmit={event => { event.preventDefault(); navigate(); }}>
        <div className="ld-travel-guide-coordinate-label" style={absoluteRect(rects.coordinate)}>
          <BitmapText className="ld-travel-guide-text" value={labels.coordinate} />
        </div>
        {(["x", "z"] as const).map(axis => (
          <label className="ld-travel-guide-coordinate" style={absoluteRect(rects[axis])} key={axis}>
            <input aria-label={axis.toUpperCase()} autoComplete="off" inputMode="numeric" maxLength={3}
              value={coordinates[axis]} onChange={event => setCoordinate(axis, event.currentTarget.value)} />
            <span aria-hidden="true"><BitmapText className="ld-travel-guide-coordinate-value" value={coordinates[axis]} /></span>
          </label>
        ))}
        <button className="ld-travel-guide-move" style={absoluteRect(rects.move)} type="submit">
          <BitmapText className="ld-travel-guide-text" value={labels.move} />
        </button>
        <span className="ld-travel-guide-footer" style={absoluteRect(rects.footer)} aria-hidden="true" />
      </form>
      <p className="ld-travel-guide-status" role="status">{status}</p>
    </section>
  );
}

export function TravelGuideControl({ ready, style, ...guide }: GuideProps & { ready: boolean; style: CSSProperties }) {
  const [desktop, setDesktop] = useState<HTMLElement | null>(null);
  const panelId = useId();
  const launcher = useRef<HTMLButtonElement>(null);
  const visible = ready && !!desktop;

  function close() {
    setDesktop(null);
    launcher.current?.focus();
  }

  return (
    <>
      <button ref={launcher} className="ld-native-map-button" type="button" data-ld-tooltip={labels.title} aria-label={labels.title}
        disabled={!ready} style={style} aria-haspopup="dialog" aria-expanded={visible}
        aria-controls={visible ? panelId : undefined}
        onClick={event => setDesktop(desktop ? null : event.currentTarget.closest<HTMLElement>(".ld-gameplay-ui"))}
        onKeyDown={event => { if (event.key === " " || event.key === "Enter") event.stopPropagation(); }} />
      {ready && desktop && createPortal(<TravelGuide {...guide} panelId={panelId} onClose={close} />, desktop)}
    </>
  );
}
