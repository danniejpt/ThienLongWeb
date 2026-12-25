import { useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useDialogWindow } from "./dialog-escape";

function positionPercent(offset: number, available: number) {
  return available > 0 ? Math.max(0, Math.min(100, offset / available * 100)) : 0;
}

type Drag = {
  id: number;
  pointerX: number;
  pointerY: number;
  left: number;
  top: number;
  maxX: number;
  maxY: number;
  scaleX: number;
  scaleY: number;
  position?: { x: number; y: number };
};

export function NpcMenuWindow({ title, className, onClose, children, draggable }: {
  title: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
  draggable?: boolean;
}) {
  const titleId = useId();
  const dialog = useDialogWindow<HTMLElement>(onClose);
  const drag = useRef<Drag>(null);
  const [position, setPosition] = useState<{ x: number; y: number }>();
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    dialog.current?.style.removeProperty("translate");
  }, [dialog, position]);

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (!draggable || drag.current || !event.isPrimary || event.button !== 0 ||
        (event.target instanceof Element && event.target.closest("button"))) return;
    const panel = dialog.current;
    const container = panel?.offsetParent;
    if (!panel || !(container instanceof HTMLElement)) return;
    const bounds = panel.getBoundingClientRect();
    const parent = container.getBoundingClientRect();
    drag.current = { id: event.pointerId, pointerX: event.clientX, pointerY: event.clientY,
      left: bounds.left - parent.left, top: bounds.top - parent.top,
      maxX: Math.max(0, parent.width - bounds.width), maxY: Math.max(0, parent.height - bounds.height),
      scaleX: parent.width / Math.max(1, container.offsetWidth) || 1,
      scaleY: parent.height / Math.max(1, container.offsetHeight) || 1 };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    const panel = dialog.current;
    if (start?.id !== event.pointerId || !panel) return;
    const x = Math.max(0, Math.min(start.maxX, start.left + event.clientX - start.pointerX));
    const y = Math.max(0, Math.min(start.maxY, start.top + event.clientY - start.pointerY));
    start.position = { x, y };
    panel.style.translate = `${(x - start.left) / start.scaleX}px ${(y - start.top) / start.scaleY}px 0px`;
  }

  function stopDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (!start.position) return;
    // Save the final position proportionally so it stays inside the game after resizing.
    setPosition({ x: positionPercent(start.position.x, start.maxX), y: positionPercent(start.position.y, start.maxY) });
  }

  return <section
    ref={dialog}
    className={"ld-equip-panel " + className}
    style={position && { left: `${position.x}%`, top: `${position.y}%`, transform: `translate(${-position.x}%, ${-position.y}%)` }}
    data-window="gem"
    data-mode="menu"
    role="dialog"
    aria-labelledby={titleId}
    data-combat-ui
  >
    <header className="ld-equip-header" data-dragging={dragging || undefined}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag}
      onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
      <h2 id={titleId}>{title}</h2>
      <button className="ld-equip-close" type="button" aria-label={"Đóng " + title} onClick={onClose}>×</button>
    </header>
    {children}
  </section>;
}
