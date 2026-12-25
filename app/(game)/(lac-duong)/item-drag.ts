import { useCallback, useEffect, useRef, type DragEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";

type DragPoint = Pick<PointerEvent, "clientX" | "clientY">;
type ItemDrag = {
  id: number;
  source: HTMLElement;
  start: DragPoint;
  point: DragPoint;
  data?: DataTransfer;
  target?: Element;
};

const DRAG_THRESHOLD = 5;

function sendDragEvent(target: Element, type: string, data: DataTransfer, point: DragPoint) {
  return target.dispatchEvent(new DragEvent(type, {
    bubbles: true, cancelable: true, dataTransfer: data, clientX: point.clientX, clientY: point.clientY,
  }));
}

// Route drops through the existing handlers without entering the browser's native drag loop.
export function useItemDrag(game: RefObject<HTMLElement | null>) {
  const drag = useRef<ItemDrag | null>(null);
  const preview = useRef<HTMLImageElement>(null);
  const suppressClick = useRef(false);

  const finish = useCallback(() => {
    const current = drag.current;
    drag.current = null;
    if (!current?.data) return;
    const root = game.current;
    if (root) {
      delete root.dataset.itemDrag;
      if (root.hasPointerCapture(current.id)) root.releasePointerCapture(current.id);
    }
    preview.current?.removeAttribute("src");
    if (current.target) sendDragEvent(current.target, "dragleave", current.data, current.point);
    sendDragEvent(current.source, "dragend", current.data, current.point);
  }, [game]);

  useEffect(() => {
    function cancelOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !drag.current?.data) return;
      event.preventDefault();
      finish();
    }
    window.addEventListener("blur", finish);
    window.addEventListener("keydown", cancelOnEscape, true);
    return () => {
      window.removeEventListener("blur", finish);
      window.removeEventListener("keydown", cancelOnEscape, true);
    };
  }, [finish]);

  function updateTarget(current: ItemDrag, data: DataTransfer, event: PointerEvent<HTMLElement>) {
    const root = event.currentTarget;
    const point = { clientX: event.clientX, clientY: event.clientY };
    const hit = root.ownerDocument.elementFromPoint(point.clientX, point.clientY);
    const target = hit && root.contains(hit) ? hit : undefined;
    if (current.target && current.target !== target) sendDragEvent(current.target, "dragleave", data, point);
    current.target = target;
    current.point = point;

    const allowed = !!target && !sendDragEvent(target, "dragover", data, point);
    const icon = preview.current;
    if (icon?.hasAttribute("src")) icon.style.translate = `${point.clientX}px ${point.clientY}px`;
    else root.dataset.itemDrag = allowed ? "allowed" : "blocked";
    return allowed ? target : undefined;
  }

  return {
    preview,
    handlers: {
      onPointerDownCapture(event: PointerEvent<HTMLElement>) {
        if (!event.isPrimary || event.button !== 0 || drag.current?.data) return;
        suppressClick.current = false;
        const source = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-item-draggable='true']") : null;
        const start = { clientX: event.clientX, clientY: event.clientY };
        drag.current = source && event.currentTarget.contains(source)
          ? { id: event.pointerId, source, start, point: start }
          : null;
      },
      onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        if (!(event.buttons & 1) || !event.currentTarget.contains(current.source)) {
          finish();
          return;
        }
        if (!current.data) {
          if (Math.hypot(event.clientX - current.start.clientX, event.clientY - current.start.clientY) < DRAG_THRESHOLD) return;
          const data = new DataTransfer();
          if (!sendDragEvent(current.source, "dragstart", data, event) || !data.types.length) {
            finish();
            return;
          }
          current.data = data;
          event.currentTarget.setPointerCapture(current.id);
          suppressClick.current = true;
          const image = current.source.querySelector("img");
          if (image?.currentSrc && preview.current) {
            preview.current.src = image.currentSrc;
            event.currentTarget.dataset.itemDrag = "preview";
          }
        }
        updateTarget(current, current.data, event);
      },
      onPointerUpCapture(event: PointerEvent<HTMLElement>) {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        if (current.data) {
          const target = updateTarget(current, current.data, event);
          if (target) sendDragEvent(target, "drop", current.data, event);
        }
        finish();
      },
      onPointerCancelCapture(event: PointerEvent<HTMLElement>) {
        if (drag.current?.id === event.pointerId) finish();
      },
      onLostPointerCapture(event: PointerEvent<HTMLElement>) {
        if (event.target === event.currentTarget && drag.current?.id === event.pointerId) finish();
      },
      onClickCapture(event: MouseEvent<HTMLElement>) {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      onDragStartCapture(event: DragEvent<HTMLElement>) {
        if (event.nativeEvent.isTrusted) event.preventDefault();
      },
    },
  };
}
