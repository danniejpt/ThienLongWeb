"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { BitmapText } from "./hud-font";
import "./character-stat-tooltip.css";

// SelfEquip layout points the primary stat names and values to these StrDictionary entries.
export const NATIVE_PRIMARY_STAT_TOOLTIPS: Readonly<Record<string, readonly string[]>> = {
  strength: ["Gia tăng lực ngoại công"],
  spirit: ["Gia tăng lực nội công"],
  vitality: ["Gia tăng máu và ngoại thủ"],
  willpower: ["Gia tăng nội lực và nội thủ"],
  agility: ["Gia tăng độ chính xác khi tấn công và khả năng né tránh"],
};

type Tip = {
  anchor: HTMLElement;
  text: string;
  pointer?: { x: number; y: number };
};

const TOOLTIP_ATTR = "data-ld-tooltip";

export function NativeTooltips({ root }: { root: RefObject<HTMLElement | null> }) {
  const id = useId();
  const node = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Tip>();
  const anchor = active?.anchor;
  const pointer = active?.pointer;

  useEffect(() => {
    const rootElement = root.current;
    if (!rootElement) return;
    const controller = new AbortController();
    const { signal } = controller;

    function find(target: EventTarget | null) {
      return target instanceof Element ? target.closest<HTMLElement>(`[${TOOLTIP_ATTR}]`) : null;
    }

    function show(anchor: HTMLElement, pointer?: Tip["pointer"]) {
      const text = anchor.getAttribute(TOOLTIP_ATTR);
      if (text) setActive({ anchor, text, pointer });
    }

    function clear() { setActive(undefined); }

    rootElement.addEventListener("pointerover", event => {
      if (event.pointerType === "touch" || event.buttons) return;
      const anchor = find(event.target);
      if (anchor && anchor !== find(event.relatedTarget)) show(anchor, { x: event.clientX, y: event.clientY });
    }, { signal });
    rootElement.addEventListener("pointerout", event => {
      const anchor = find(event.target);
      if (anchor && anchor !== find(event.relatedTarget)) {
        setActive(tip => tip?.anchor === anchor && tip.pointer ? undefined : tip);
      }
    }, { signal });
    rootElement.addEventListener("focusin", event => {
      const anchor = find(event.target);
      if (anchor && event.target instanceof Element && event.target.matches(":focus-visible")) show(anchor);
    }, { signal });
    rootElement.addEventListener("focusout", event => {
      const anchor = find(event.target);
      if (anchor && anchor !== find(event.relatedTarget)) {
        setActive(tip => tip?.anchor === anchor && !tip.pointer ? undefined : tip);
      }
    }, { signal });
    rootElement.addEventListener("pointerdown", clear, { capture: true, signal });
    rootElement.addEventListener("scroll", clear, { capture: true, signal });
    window.addEventListener("blur", clear, { signal });
    window.addEventListener("keydown", event => { if (event.key === "Escape") clear(); }, { signal });
    return () => controller.abort();
  }, [root]);

  useLayoutEffect(() => {
    const rootElement = root.current;
    if (!rootElement || !anchor) return;
    let lastText = anchor.getAttribute(TOOLTIP_ATTR);
    const observer = new MutationObserver(() => {
      const text = rootElement.contains(anchor) ? anchor.getAttribute(TOOLTIP_ATTR) : null;
      if (lastText === text) return;
      lastText = text;
      setActive(tip => tip?.anchor === anchor ? (text ? { ...tip, text } : undefined) : tip);
    });
    observer.observe(rootElement, { childList: true, subtree: true });
    observer.observe(anchor, { attributes: true, attributeFilter: [TOOLTIP_ATTR] });

    const describedBy = anchor.getAttribute("aria-describedby");
    anchor.setAttribute("aria-describedby", describedBy ? `${describedBy} ${id}` : id);
    return () => {
      observer.disconnect();
      const remaining = (anchor.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(value => value && value !== id);
      if (remaining.length) anchor.setAttribute("aria-describedby", remaining.join(" "));
      else anchor.removeAttribute("aria-describedby");
    };
  }, [anchor, id, root]);

  useLayoutEffect(() => {
    const element = node.current;
    if (!anchor || !element) return;
    const place = () => {
      if (!anchor.isConnected) return;
      const bounds = anchor.getBoundingClientRect();
      const left = pointer ? pointer.x + 28 : bounds.right + 6;
      const top = pointer ? pointer.y + 16 : bounds.bottom + 3;
      const maxX = window.innerWidth - element.offsetWidth - 4;
      const maxY = window.innerHeight - element.offsetHeight - 4;
      const flippedX = (pointer?.x ?? bounds.left) - element.offsetWidth - 6;
      const flippedY = (pointer?.y ?? bounds.top) - element.offsetHeight - 6;
      element.style.left = `${Math.max(4, Math.min(maxX, left <= maxX ? left : flippedX))}px`;
      element.style.top = `${Math.max(4, Math.min(maxY, top <= maxY ? top : flippedY))}px`;
      element.style.visibility = "visible";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor, pointer]);

  if (!active || !root.current) return null;
  return createPortal(
    <div ref={node} className="ld-character-stat-tooltip" id={id} role="tooltip">
      {active.text.split("\n").map((line, index) => <div className="ld-character-stat-tooltip-line" key={index}>
        {line.split(/( +)/).map((part, index) =>
          <BitmapText key={index} className="ld-character-stat-tooltip-word" value={part} />)}
      </div>)}
    </div>,
    active.anchor.closest("dialog:modal") ?? root.current,
  );
}
