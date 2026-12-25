"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type CSSProperties,
  type PointerEvent } from "react";
import { APPEARANCE_SERVICE_NPCS, changeHairDyeBrightness, formatHairDye, HAIR_BRIGHTNESS_MAX,
  HAIR_BRIGHTNESS_SCALE, HAIR_CHANNEL_MAX, hairDyeBrightness, hairDyeChannels,
  type AppearanceServiceChoice, type HairDyeChannels } from "@/lib/luoyang-appearance-services";
import type { LuoyangAppearance } from "@/lib/luoyang-character";
import { APPEARANCE_FEE, type AppearanceService } from "@/lib/luoyang-npc-services";
import { AppearanceHeadPreview } from "./appearance-head-preview";
import client from "./appearance-service-layouts.generated.json";
import { useDialogWindow } from "./dialog-escape";
import { BitmapText, BitmapWords } from "./hud-font";
import { RepeatButton } from "./repeat-button";
import "./appearance-service.css";

const ART = "/assets/lac-duong-local/appearance-services/";
const GOLD_ICON = "/assets/lac-duong-local/equipment-ui/gold.png";
const HAIR_CONTROLS = ["Red", "Green", "Blue", "Brightness"] as const;
const STYLES_PER_PAGE = 12;

type Point = { x: number; y: number };
type Layout = (typeof client.layouts)[AppearanceService];

function bounds(layout: Layout, name: string): CSSProperties {
  const [left, top, width, height] = (layout.rects as Record<string, number[]>)[name];
  return { left, top, width, height };
}

function clamp(value: number, maximum: number) {
  return Math.max(0, Math.min(value, maximum));
}

function HairDyeValue({ description, value, maximum, disabled, onChange, style }: {
  description: string;
  value: number;
  maximum: number;
  disabled: boolean;
  onChange: (value: number) => void;
  style: CSSProperties;
}) {
  const [typed, setTyped] = useState<string>();
  return <div className="ld-appearance-number-field" style={style}>
    <input className="ld-appearance-number" type="text" inputMode="numeric" autoComplete="off" maxLength={3}
      aria-label={description} disabled={disabled} value={typed ?? value}
      onBlur={() => setTyped(undefined)}
      onChange={event => {
        const next = event.currentTarget.value;
        if (!/^\d{0,3}$/.test(next)) return;
        setTyped(next);
        if (next) onChange(clamp(Number(next), maximum));
      }} />
    <div className="ld-appearance-number-bitmap" aria-hidden="true"><BitmapText className="" value={String(value)} /></div>
  </div>;
}

function HairDyeControls({ rgb, pending, onChange }: {
  rgb: HairDyeChannels;
  pending: boolean;
  onChange: (rgb: HairDyeChannels) => void;
}) {
  const layout = client.layouts.hair;
  return HAIR_CONTROLS.map((channel, index) => {
    const brightness = index === 3;
    const maximum = brightness ? HAIR_BRIGHTNESS_SCALE : HAIR_CHANNEL_MAX;
    const value = brightness ? hairDyeBrightness(rgb) : rgb[index];
    const text = layout.channels[index];
    const adjust = (next: number) => {
      if (brightness) onChange(changeHairDyeBrightness(rgb, next));
      else {
        const [red, green, blue] = rgb;
        const channels: HairDyeChannels = [clamp(red, maximum), clamp(green, maximum), clamp(blue, maximum)];
        channels[index] = next;
        onChange(channels);
      }
    };
    return <div key={channel}>
      <div className="ld-appearance-channel-label" style={bounds(layout, channel + "_Text")}>
        <BitmapText className="" value={text} />
      </div>
      <div className="ld-appearance-slider" style={bounds(layout, channel)}>
        <RepeatButton className="ld-appearance-slider-arrow" data-arrow="left" aria-label={"Giảm " + text}
          disabled={pending} onPress={() => adjust(clamp(value - maximum / 10, maximum))} />
        <input className="ld-appearance-slider-range" type="range" min={0} max={maximum} step={1}
          aria-label={"Thanh " + text} value={clamp(value, maximum)} disabled={pending}
          onChange={event => adjust(event.currentTarget.valueAsNumber)} />
        <RepeatButton className="ld-appearance-slider-arrow" data-arrow="right" aria-label={"Tăng " + text}
          disabled={pending} onPress={() => adjust(clamp(value + maximum / 10, maximum))} />
      </div>
      <HairDyeValue description={text} value={value} maximum={maximum} disabled={pending} onChange={adjust}
        style={bounds(layout, channel + "_NumericalValue")} />
    </div>;
  });
}

export function AppearanceServiceDialog({ kind, appearance, pending = false, onPreview, onConfirm, onClose }: {
  kind: AppearanceService;
  appearance: LuoyangAppearance;
  pending?: boolean;
  onPreview: (appearance: LuoyangAppearance) => void;
  onConfirm: (choice: AppearanceServiceChoice) => void;
  onClose: () => void;
}) {
  const layout = client.layouts[kind];
  const options = kind === "hair" ? undefined : client.layouts[kind].styles[appearance.gender];
  const firstPage = options?.slice(0, STYLES_PER_PAGE);
  const initialHairStyle = firstPage?.find(option => option.id === appearance.hairId)?.id ?? firstPage?.[0]?.id;
  const [selected, setSelected] = useState(kind === "hairstyle" ? initialHairStyle : undefined);
  const [look, setLook] = useState(() => kind === "hairstyle" && initialHairStyle !== undefined
    ? { ...appearance, hairId: initialHairStyle }
    : appearance);
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState("");
  const [help, setHelp] = useState(false);
  const [viewport, setViewport] = useState<{ width: number; height: number }>();
  const [position, setPosition] = useState<Point>();
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; position?: Point }>(null);
  const announceInitialLook = useEffectEvent(() => { if (look !== appearance && look.hairId !== appearance.hairId) onPreview(look); });
  const titleId = useId();
  const dialog = useDialogWindow<HTMLElement>(() => { if (!pending) onClose(); });

  useEffect(() => { announceInitialLook(); }, []);

  useLayoutEffect(() => {
    dialog.current?.style.removeProperty("translate");
  }, [dialog, position]);

  useLayoutEffect(() => {
    const container = dialog.current?.offsetParent;
    if (!container) return;
    const fit = () => setViewport({ width: container.clientWidth, height: container.clientHeight });
    const resize = new ResizeObserver(fit);
    resize.observe(container);
    fit();
    return () => resize.disconnect();
  }, [dialog]);

  const [width, height] = layout.size;
  const scale = viewport ? Math.min(1, viewport.width / width, viewport.height / height) : 1;
  const [xScale, xOffset, yScale, yOffset] = layout.position;
  const origin = position ?? {
    x: (viewport?.width ?? 0) * xScale + xOffset,
    y: (viewport?.height ?? 0) * yScale + yOffset,
  };
  const left = viewport ? clamp(origin.x, viewport.width - width * scale) : origin.x;
  const top = viewport ? clamp(origin.y, viewport.height - height * scale) : origin.y;
  const style = {
    width, height, left, top, transform: `scale(${scale})`,
    "--ld-appearance-glow": "#" + layout.titleGlow,
    "--ld-appearance-art": `url("${ART}${kind}-frame.png")`,
  } as CSSProperties;
  const pageOptions = options?.slice(page * STYLES_PER_PAGE, (page + 1) * STYLES_PER_PAGE);
  const rgb = hairDyeChannels(look.hairColor);
  const originalColor = formatHairDye(hairDyeChannels(appearance.hairColor));
  const [, titleTop, , titleHeight] = layout.rects.DragTitle;

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current ||
        (event.target instanceof Element && event.target.closest("button"))) return;
    drag.current = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    const panel = dialog.current;
    if (held?.id !== event.pointerId || !viewport || !panel) return;
    const next = {
      x: clamp(event.clientX - held.x, viewport.width - width * scale),
      y: clamp(event.clientY - held.y, viewport.height - height * scale),
    };
    held.position = next;
    panel.style.translate = `${next.x - left}px ${next.y - top}px 0px`;
  }

  function stopDrag(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    if (held?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (held.position) setPosition(held.position);
  }

  function preview(next: LuoyangAppearance) {
    setLook(next);
    onPreview(next);
    setMessage("");
  }

  function chooseStyle(id?: number) {
    setSelected(id);
    if (kind === "face") preview({ ...appearance, faceId: id ?? appearance.faceId });
    else if (kind === "hairstyle" && id !== undefined) preview({ ...appearance, hairId: id });
  }

  function turnPage(direction: number) {
    const next = page + direction;
    setPage(next);
    setMessage("");
    // SelectHairstyle selects the original style on a page containing it and otherwise opens its first slot.
    if (kind === "hairstyle") {
      const entries = options?.slice(next * STYLES_PER_PAGE, (next + 1) * STYLES_PER_PAGE);
      chooseStyle(entries?.find(option => option.id === appearance.hairId)?.id ?? entries?.[0]?.id);
    } else setSelected(undefined);
  }

  function confirm() {
    if (pending) return;
    if (kind === "hair") {
      const brightness = hairDyeBrightness(rgb);
      if (brightness > HAIR_BRIGHTNESS_MAX) {
        setMessage("Độ sáng màu tóc không được lớn quá 126");
        return;
      }
      const color = formatHairDye(rgb);
      if (color === originalColor) {
        setMessage("Xin chọn một màu tóc mới.");
        return;
      }
      onConfirm({ kind, color });
      return;
    }
    if (selected === undefined) {
      setMessage("Xin lựa 1 mô hình diện mạo.");
      return;
    }
    if (kind === "face") {
      if (selected === appearance.faceId) setMessage("Xin hãy chọn 1 loại khuôn mặt khác với lúc trước đó.");
      else onConfirm({ kind, faceId: selected });
    } else if (selected === appearance.hairId) {
      setMessage("Xin chọn một kiểu tóc khác kiểu hiện tại của các hạ.");
    } else onConfirm({ kind, hairId: selected });
  }

  const instructions = help ? APPEARANCE_SERVICE_NPCS[kind].guide : layout.prompt;

  return <section className="ld-appearance-dialog" data-kind={kind} ref={dialog} role="dialog"
    aria-labelledby={titleId} aria-busy={pending || undefined} style={style} data-combat-ui>
    <header className="ld-appearance-header" style={{ height: titleTop + titleHeight }} data-dragging={dragging || undefined}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag}
      onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
      <h2 className="ld-appearance-title ld-window-title" id={titleId} style={bounds(layout, "DragTitle")}>{layout.title}</h2>
      <button className="ld-appearance-help" type="button" aria-label="Trợ giúp" aria-pressed={help}
        style={bounds(layout, "Help")} onClick={() => setHelp(value => !value)} />
      <button className="ld-appearance-close" type="button" aria-label={"Đóng " + layout.title} disabled={pending}
        style={bounds(layout, "Close")} onClick={onClose} />
    </header>

    <div className="ld-appearance-model-frame" style={bounds(layout, "Model_Frame")} aria-hidden="true" />
    <AppearanceHeadPreview appearance={look} model={bounds(layout, "Model")}
      left={bounds(layout, "Model_TurnLeft")} right={bounds(layout, "Model_TurnRight")} />
    {kind === "hair" ? <HairDyeControls rgb={rgb} pending={pending}
      onChange={channels => {
        const color = formatHairDye(channels);
        preview({ ...appearance, hairColor: color === originalColor ? appearance.hairColor : color });
      }} /> : <>
      {Array.from({ length: STYLES_PER_PAGE }, (_, index) => {
        const option = pageOptions?.[index];
        return <button className="ld-appearance-style" type="button" key={index}
          style={bounds(layout, "Skill" + (index + 1) + "_BKG")} aria-label={option?.label ?? "Bỏ chọn dung mạo"}
          aria-pressed={option ? selected === option.id : undefined} disabled={pending || (!option && kind !== "face")}
          tabIndex={option ? undefined : -1}
          data-ld-tooltip={option?.label} data-style-id={option?.id} onClick={() => chooseStyle(option?.id)}>
          {option && <img src={ART + option.icon + ".png"} alt="" draggable={false} />}
        </button>;
      })}
      <button className="ld-appearance-page" type="button" data-page="up" aria-label="Trang trước"
        disabled={pending || page === 0} style={bounds(layout, "PageUp")} onClick={() => turnPage(-1)} />
      <button className="ld-appearance-page" type="button" data-page="down" aria-label="Trang sau"
        disabled={pending || (page + 1) * STYLES_PER_PAGE >= (options?.length ?? 0)}
        style={bounds(layout, "PageDown")} onClick={() => turnPage(1)} />
    </>}

    <div className="ld-appearance-warning" style={bounds(layout, "WarningText")}>
      <div className="ld-appearance-price">
        <BitmapText className="" value={"Cần tiêu hao " + (APPEARANCE_FEE / 10_000)} />
        <img src={GOLD_ICON} alt="vàng" />
      </div>
      {message ? <div className="ld-appearance-feedback" role="status"><BitmapWords className="" value={message} /></div> :
        <div className="ld-appearance-instructions"><BitmapWords className="" value={instructions} /></div>}
    </div>
    <div className="ld-appearance-blank" style={bounds(layout, "Blank")} aria-hidden="true" />
    <button className="ld-appearance-action" type="button" style={bounds(layout, "Accept")}
      disabled={pending} onClick={confirm}><BitmapText className="" value={client.labels.confirm} /></button>
    <button className="ld-appearance-action" type="button" style={bounds(layout, "Cancel")}
      disabled={pending} onClick={onClose}><BitmapText className="" value={client.labels.cancel} /></button>
  </section>;
}
