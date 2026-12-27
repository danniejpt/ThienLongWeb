import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { BitmapText } from "./hud-font";
import { GAME_MAPS, type GameMapId } from "./game-maps";
import { MapPoints } from "./map-points";
import type { MapPoint } from "./navigation";
import type { MapMarker } from "./phoenix-panel";
import { RepeatButton } from "./repeat-button";
import "./scene-map.css";

type NativeSceneMapProps = {
  ready: boolean;
  onClose: () => void;
  onTravel: (event: MouseEvent<HTMLButtonElement>) => void;
  mapId: GameMapId;
  onGate: () => void;
  markers?: readonly MapMarker[];
};

// FalagardSceneMap::UpdateAllWindow uses four logical pixels per scene unit in mode 1.
const CLOSE_PIXELS_PER_UNIT = 4;
// FalagardSceneMap::ScrollUp/Down/Left/Right shift the view by 1% of the scene per update.
const SCROLL_CONTROLS = [
  { direction: "up", label: "Cuộn lên trên", x: 0, z: -0.01 },
  { direction: "down", label: "Cuộn xuống dưới", x: 0, z: 0.01 },
  { direction: "left", label: "Cuộn sang bên trái", x: -0.01, z: 0 },
  { direction: "right", label: "Cuộn sang bên phải", x: 0.01, z: 0 },
] as const;

function sheetPosition(viewSize: number, sheetSize: number, offset: number) {
  if (viewSize >= sheetSize) return (viewSize - sheetSize) / 2;
  return Math.max(viewSize - sheetSize, Math.min(0, -offset * sheetSize));
}

export function NativeSceneMap({ ready, onClose, onTravel, mapId, onGate, markers }: NativeSceneMapProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const map = GAME_MAPS[mapId];
  const destination = GAME_MAPS[map.destination].name;
  const closeSize = map.size * CLOSE_PIXELS_PER_UNIT;
  const board = useRef<HTMLSpanElement>(null);
  const sheet = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; width: number; offset: MapPoint } | null>(null);
  const [boardSize, setBoardSize] = useState({ width: 0, height: 0 });
  const [closeView, setCloseView] = useState(true);
  const [offset, setOffset] = useState<MapPoint>({ x: 0, z: 0 });
  const [dragging, setDragging] = useState(false);
  const [cursor, setCursor] = useState("");
  const size = closeView ? closeSize : Math.min(boardSize.width, boardSize.height);
  const left = sheetPosition(boardSize.width, size, offset.x);
  const top = sheetPosition(boardSize.height, size, offset.z);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    element.focus({ preventScroll: true });
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    const element = board.current;
    if (!element) return;
    const style = getComputedStyle(element);
    const width = element.clientWidth;
    const height = element.clientHeight;
    setOffset({
      x: parseFloat(style.getPropertyValue("--ld-map-x")) / 100 - width / (2 * closeSize),
      z: parseFloat(style.getPropertyValue("--ld-map-z")) / 100 - height / (2 * closeSize),
    });
    setBoardSize({ width, height });
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const { width, height } = contentRect;
      setBoardSize(current => width === current.width && height === current.height ? current : { width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [closeSize]);

  function zoom(close: boolean) {
    if (close === closeView || !size) return;
    // The client keeps the sheet's normalized origin when changing zoom mode.
    setOffset({ x: -left / size, z: -top / size });
    setCloseView(close);
    setCursor("");
  }

  function scroll(x: number, z: number) {
    if (!closeView || drag.current) return;
    setOffset(current => ({
      x: x - sheetPosition(boardSize.width, size, current.x) / size,
      z: z - sheetPosition(boardSize.height, size, current.z) / size,
    }));
    setCursor("");
  }

  function startDrag(event: PointerEvent<HTMLSpanElement>) {
    if (!closeView || !ready || event.button !== 2 || event.ctrlKey || drag.current || !sheet.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, width: sheet.current.getBoundingClientRect().width,
      offset: { x: -left / size, z: -top / size },
    };
    setDragging(true);
  }

  function movePointer(event: PointerEvent<HTMLSpanElement>) {
    const start = drag.current;
    if (start?.id === event.pointerId) {
      setOffset({
        x: start.offset.x - (event.clientX - start.x) / start.width,
        z: start.offset.z - (event.clientY - start.y) / start.width,
      });
      return;
    }
    if (!sheet.current) return;
    const rect = sheet.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const z = (event.clientY - rect.top) / rect.height;
    setCursor(x >= 0 && x <= 1 && z >= 0 && z <= 1 ? `${Math.floor(x * map.size)}    ${Math.floor(z * map.size)}` : "");
  }

  function stopDrag(event: PointerEvent<HTMLSpanElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  return (
    <dialog ref={dialog} className="ld-scene-map" id="ld-scene-map" aria-labelledby="ld-scene-map-title"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <span className="ld-scene-map-background" aria-hidden="true" />
      <span className="ld-scene-map-backing" aria-hidden="true" />
      <span className="ld-scene-map-frame" aria-hidden="true" />
      <span className="ld-scene-map-title" id="ld-scene-map-title">{map.name}</span>
      <button className="ld-scene-map-help" type="button" aria-label="Trợ giúp bản đồ" disabled />
      <button className="ld-scene-map-close" type="button" aria-label={"Đóng bản đồ " + map.name} onClick={onClose} />
      <span className="ld-scene-map-coordinate">
        <BitmapText className="ld-scene-map-coordinate-label" value="Toạ độ con trỏ" />
        <BitmapText className="ld-scene-map-coordinate-value" value={cursor} />
      </span>
      <BitmapText className="ld-scene-map-instruction" value="Giữ chuột phải và di chuyển để xem bản đồ" />
      <BitmapText className="ld-scene-map-zoom-label" value="Mở rộng bản đồ" />
      <button className="ld-scene-map-zoom-out" type="button" aria-label="Thu nhỏ bản đồ"
        data-ld-tooltip="Thu nhỏ bản đồ" disabled={!ready} onClick={() => zoom(false)} />
      <button className="ld-scene-map-zoom-in" type="button" aria-label="Phóng to bản đồ"
        data-ld-tooltip="Phóng to bản đồ" disabled={!ready} onClick={() => zoom(true)} />
      <span ref={board} className="ld-scene-map-board" data-dragging={dragging || undefined}
        onPointerDown={startDrag} onPointerMove={movePointer} onPointerEnter={movePointer}
        onPointerLeave={() => setCursor("")} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
        <span ref={sheet} className="ld-scene-map-sheet" style={{ width: size, height: size, left, top }}>
          <button className="ld-scene-map-travel" id="ld-native-travel-map" type="button"
            aria-label={"Chọn điểm đến trên bản đồ " + map.name} disabled={!ready} onClick={onTravel}>
            <span className="ld-native-map-marker" aria-hidden="true" />
          </button>
          <MapPoints markers={markers} size={map.size} labelled />
          <button type="button" className="ld-scene-map-gate" data-destination={map.destination} disabled={!ready} onClick={onGate}
            aria-label={"Tìm đường đến cổng " + destination} data-ld-tooltip={"Đi " + destination}
            style={{ left: map.gate.x / map.size * 100 + "%", top: map.gate.z / map.size * 100 + "%" }}>
            <BitmapText className="ld-scene-map-gate-name" value={destination} />
          </button>
        </span>
      </span>
      <span className="ld-scene-map-pan" aria-label="Dịch chuyển vùng xem bản đồ">
        {SCROLL_CONTROLS.map(({ direction, label, x, z }) => <RepeatButton key={direction}
          className={`ld-scene-map-pan-${direction}`} aria-label={label} data-ld-tooltip={label}
          onPress={() => scroll(x, z)} repeatInterval={16} disabled={!ready} />)}
      </span>
      <button className="ld-scene-map-world" type="button" disabled>
        <BitmapText className="ld-scene-map-world-label" value="Thay đổi đến bản đồ thế giới" />
      </button>
    </dialog>
  );
}
