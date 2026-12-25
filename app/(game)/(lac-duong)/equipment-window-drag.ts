import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import { clampEquipmentWindowPosition, type DraggableWindowKind, type EquipmentWindowMode, type WindowPoint, type WindowViewport } from "./equipment-window-layout";

type Drag = {
  id: number;
  pointer: WindowPoint;
  origin: WindowPoint;
  latest: WindowPoint;
};

function translateWindow(element: HTMLElement, from: WindowPoint, to: WindowPoint) {
  element.style.translate = `${to.x - from.x}px ${to.y - from.y}px 0px`;
}

export function useEquipmentWindowDrag(ref: RefObject<HTMLElement | null>, kind: DraggableWindowKind,
  { point, viewport, remember }: { point: WindowPoint; viewport: WindowViewport; remember: (point: WindowPoint) => void },
  mode?: EquipmentWindowMode, open = true) {
  const drag = useRef<Drag>(null);
  const { x, y } = point;

  useLayoutEffect(() => {
    if (!open) drag.current = null;
    const element = ref.current;
    if (!element) return;
    const held = drag.current;
    if (held) translateWindow(element, { x, y }, clampEquipmentWindowPosition(kind, held.latest, viewport, mode));
    else element.style.removeProperty("translate");
  }, [ref, kind, mode, open, viewport, x, y]);

  function start(event: PointerEvent<HTMLElement>) {
    if (!open || drag.current || event.button !== 0 || (event.target instanceof Element && event.target.closest("button"))) return;
    drag.current = { id: event.pointerId, pointer: { x: event.clientX, y: event.clientY }, origin: point, latest: point };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    const element = ref.current;
    if (held?.id !== event.pointerId || !element) return;
    held.latest = { x: held.origin.x + event.clientX - held.pointer.x, y: held.origin.y + event.clientY - held.pointer.y };
    translateWindow(element, point, clampEquipmentWindowPosition(kind, held.latest, viewport, mode));
  }

  function finish(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    if (held?.id !== event.pointerId) return;
    drag.current = null;
    const landed = clampEquipmentWindowPosition(kind, held.latest, viewport, mode);
    const moved = held.origin.x !== landed.x || held.origin.y !== landed.y;
    if (moved) remember(landed);
    if (!moved || (x === landed.x && y === landed.y)) ref.current?.style.removeProperty("translate");
  }

  return { onPointerDown: start, onPointerMove: move, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish };
}
