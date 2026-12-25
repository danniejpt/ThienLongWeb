import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes,
  type CSSProperties, type FormEvent, type PointerEvent } from "react";
import { CHAT_CHANNELS, CHAT_HISTORY_SIZE, CHAT_MAX_LENGTH, CHAT_WARNINGS, isChatText,
  type ChatChannel, type ChatRequest } from "@/lib/luoyang-online/chat";
import type { ActionResult } from "@/lib/luoyang-online/protocol";
import { ChatFace, ChatText, FACE_PAGES, chatParts } from "./chat-text";
import type { ChatLine } from "./chat-speech";
import { useEscapeDismiss } from "./dialog-escape";
import { BitmapText } from "./hud-font";
import ui from "./chat-ui.generated.json";
import "./chat.css";

type Popup = "color" | "face" | "channel";
type Size = { width: number; height: number };
type Sprite = keyof typeof ui.sprites;

const TOOLBAR = ["input", "color", "face", "action", "save", "ignore", "new", "settings", "larger", "smaller", "wider", "narrower"] as const;
// The client preset masks keep private messages in SYS and PM.
const TAB_CHANNELS: (readonly ChatChannel[] | undefined)[] = [undefined, ["private"], ["private"]];
const FRAME_SIZE = { width: 320, height: 283 };
const CHANNEL_INK: Record<ChatChannel, string> = { near: "#ffffff", scene: "#00ffcc", private: "#ff7c80", menpai: "#ffff00" };
const NEAR_PLAYER_LINK_INK = "#00ccfe";
const OUTLINE = "#010101";
const WARNINGS: Readonly<Record<string, string>> = CHAT_WARNINGS;

function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(value, max)); }
function facePageX(index: number) { return index * 32 + (index === 6 ? 9 : 7); }
function spritePosition([x, y]: number[]) { return `${-x}px ${-y}px`; }

function SkinButton({ sprite, label, className = "", style, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  sprite: Sprite; label: string;
}) {
  const sprites = ui.sprites[sprite];
  return <button type="button" {...props} aria-label={label} data-ld-tooltip={label}
    className={`ld-chat-control ${className}`} style={{ ...style,
      "--ld-chat-normal": spritePosition(sprites[0]), "--ld-chat-hover": spritePosition(sprites[1]),
      "--ld-chat-pushed": spritePosition(sprites[2]),
    } as CSSProperties} />;
}

function FacePicker({ page, onPage, onClose, onInsert }: {
  page: number; onPage: (page: number) => void; onClose: () => void; onInsert: (code: string) => void;
}) {
  return <div className="ld-chat-picker ld-chat-face-panel" role="group" aria-label={ui.faceTitle}>
    <PickerHeading title={ui.faceTitle} onClose={onClose} />
    {FACE_PAGES.map((_, index) => <SkinButton key={index} sprite="page" label={`Trang ${index + 1}`}
      className="ld-chat-face-page" aria-pressed={page === index} data-ui-sound={22}
      style={{ left: facePageX(index) }} onClick={() => onPage(index)}>{index + 1}</SkinButton>)}
    <div className="ld-chat-face-slots">
      {FACE_PAGES[page].faces.map(({ id, slot: [left, top, width, height] }) =>
        <button key={id} type="button" className="ld-chat-face-slot" aria-label={`#${id}`} data-ld-tooltip={`#${id}`}
          style={{ left, top, width, height }} onClick={() => onInsert(`#${id} `)}>
          <ChatFace id={id} picker />
        </button>)}
    </div>
  </div>;
}

function PickerHeading({ title, onClose }: { title: string; onClose: () => void }) {
  return <>
    <h2 className="ld-window-title ld-chat-picker-title"><BitmapText className="" value={title} /></h2>
    <SkinButton className="ld-chat-picker-help" sprite="help" label="Trợ giúp" disabled />
    <SkinButton className="ld-chat-picker-close" sprite="close" label="Đóng" onClick={onClose} />
  </>;
}

export const ChatPanel = memo(function ChatPanel({ active, shortcuts, hasSchool, lines, send, onNotice }: {
  active: boolean; shortcuts: boolean; hasSchool: boolean; lines: readonly ChatLine[];
  send: (request: ChatRequest) => Promise<ActionResult>; onNotice: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const draftRef = useRef("");
  const sending = useRef(false);
  const sent = useRef<string[]>([]);
  const recalled = useRef<{ cursor: number; draft: string } | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; scale: number; size: Size }>(undefined);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState(0);
  const [channel, setChannel] = useState<ChatChannel>("near");
  const [popup, setPopup] = useState<Popup>();
  const root = useEscapeDismiss<HTMLElement>(() => setPopup(undefined), active && !!popup);
  const [facePage, setFacePage] = useState(0);
  const [size, setSize] = useState(FRAME_SIZE);
  const [scroll, setScroll] = useState({ max: 0, top: 0 });
  const showScroll = scroll.max > 0;
  const activeChannel = draft.startsWith("/") ? "private" : channel === "menpai" && !hasSchool ? "near" : channel;
  const channels = useMemo<ChatChannel[]>(() => hasSchool ? ["near", "scene", "menpai"] : ["near", "scene"], [hasSchool]);
  const privateNames = useMemo(() => [...new Set(lines.toReversed().flatMap(line => {
    const message = line.message;
    if (message?.channel !== "private") return [];
    const name = message.mine ? message.target : message.sender;
    return name ? [name] : [];
  }))].slice(0, 3), [lines]);
  const matching = useMemo(() => lines.filter(line => {
    const allowed = TAB_CHANNELS[tab];
    return !allowed || (line.message ? allowed.includes(line.message.channel) : tab === 1);
  }), [lines, tab]);

  useEffect(() => {
    if (!popup) return;
    function dismiss(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setPopup(undefined);
    }
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [popup]);

  useEffect(() => {
    if (!active || !shortcuts) return;
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.altKey && event.code === "Comma") {
        event.preventDefault();
        const next = channels[(channels.indexOf(activeChannel) + 1) % channels.length];
        replaceChannel(next);
        return;
      }
      if (event.altKey || event.key !== "Enter" || (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("button, input, textarea, select, a, dialog, [role='dialog']")))) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  useLayoutEffect(() => {
    if (!active || !log.current) return;
    if (following.current) log.current.scrollTop = log.current.scrollHeight;
    readScroll();
  }, [active, showScroll, size, matching]);

  function readScroll() {
    const view = log.current;
    if (!view) return;
    const max = Math.max(0, view.scrollHeight - view.clientHeight);
    const top = view.scrollTop;
    following.current = top >= max - 2;
    setScroll(previous => previous.max === max && previous.top === top ? previous : { max, top });
  }

  function changeDraft(value: string) {
    draftRef.current = value;
    setDraft(value);
  }

  function replaceChannel(next: ChatChannel, name?: string) {
    const text = draftRef.current;
    const previousName = privateNames.toSorted((a, b) => b.length - a.length)
      .find(name => text.toLowerCase().startsWith(`/${name.toLowerCase()} `));
    const body = previousName ? text.slice(previousName.length + 2) : text.replace(/^\/\S+\s*/, "");
    const nextDraft = name ? `/${name} ${body}` : body;
    setChannel(next);
    changeDraft(nextDraft.slice(0, CHAT_MAX_LENGTH));
    setPopup(undefined);
    input.current?.focus();
  }

  function insert(code: string) {
    const field = input.current;
    const next = draftRef.current + code;
    if (next.length <= CHAT_MAX_LENGTH) {
      changeDraft(next);
      requestAnimationFrame(() => field?.setSelectionRange(next.length, next.length));
    }
    setPopup(undefined);
    field?.focus();
  }

  function recall(direction: -1 | 1) {
    if (!sent.current.length) return;
    const previous = recalled.current ?? { cursor: sent.current.length, draft: draftRef.current };
    const cursor = clamp(previous.cursor + direction, 0, sent.current.length);
    recalled.current = { ...previous, cursor };
    changeDraft(sent.current[cursor] ?? previous.draft);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draftRef.current;
    if (!active || sending.current || !text.trim() || !isChatText(text)) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && event.currentTarget.contains(focused)) focused.blur();
    sending.current = true;
    try {
      const result = await send({ channel: activeChannel, text });
      if (result.ok) {
        sent.current = [...sent.current.slice(1 - CHAT_HISTORY_SIZE), text];
        recalled.current = null;
        if (draftRef.current === text) {
          const to = result.chatTarget;
          changeDraft(to ? `/${to} ` : "");
          setChannel(to ? "private" : activeChannel);
        }
      } else if (result.code !== "chat_empty") {
        onNotice(WARNINGS[result.code ?? ""] ?? result.message ?? "Đã mất kết nối với game server.");
      }
    } finally {
      sending.current = false;
    }
  }

  function selectTab(index: number) {
    following.current = true;
    setTab(index);
  }

  function adjustSize(width: number, height: number) {
    setPopup(undefined);
    setSize(current => ({ width: clamp(current.width + width, 320, 608), height: clamp(current.height + height, 255, 423) }));
  }

  function startResize(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || !root.current) return;
    const scale = root.current.getBoundingClientRect().width / size.width;
    if (!scale) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, scale, size };
    setPopup(undefined);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function resize(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    setSize({ width: clamp(Math.round(start.size.width + (event.clientX - start.x) / start.scale), 320, 608),
      height: clamp(Math.round(start.size.height - (event.clientY - start.y) / start.scale), 255, 423) });
  }

  function saveHistory() {
    const content = matching.map(({ message, text }) => {
      const value = chatParts(text).map(part => "text" in part ? part.text : "face" in part ? `#${part.face} ` : "\n").join("");
      return message ? `[${CHAT_CHANNELS[message.channel].label}][${message.sender}]: ${value}` : value;
    }).join("\r\n");
    if (!content) return;
    const download = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = download;
    link.download = "chat.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(download), 1000);
  }

  const tools: Partial<Record<typeof TOOLBAR[number], () => void>> = {
    input: () => input.current?.focus(), color: () => setPopup(popup === "color" ? undefined : "color"),
    face: () => setPopup(popup === "face" ? undefined : "face"), save: saveHistory,
    larger: () => adjustSize(0, 28), smaller: () => adjustSize(0, -28),
    wider: () => adjustSize(18, 0), narrower: () => adjustSize(-18, 0),
  };

  return <section ref={root} className="ld-chat" aria-label="Chat" hidden={!active} style={{ width: size.width, height: size.height }}>
    <div className="ld-chat-tabs" aria-label="Lịch sử chat">
      {ui.tabs.slice(0, TAB_CHANNELS.length).map((label, index) => <SkinButton sprite="tab" key={label} label={label}
        aria-pressed={tab === index} onClick={() => selectTab(index)}>{label}</SkinButton>)}
    </div>
    <div className="ld-chat-history" data-scrollbar={showScroll || undefined}>
      <div className="ld-chat-history-ink" />
      <div className="ld-chat-log" ref={log} role="log" aria-label="Tin nhắn" onScroll={readScroll}>
        <div className="ld-chat-log-lines">
          {matching.map(({ key, message, text }) => {
            if (!message) return <div className="ld-chat-line" key={key}><ChatText text={text} color="#ff0000" outline={OUTLINE} /></div>;
            const name = message.mine ? message.target : message.sender;
            const ink = CHANNEL_INK[message.channel];
            return <div className="ld-chat-line" key={key}>
              <span className="ld-chat-outlined" style={{ color: ink }}>[{CHAT_CHANNELS[message.channel].label}]</span>
              {name ? <button type="button" className="ld-chat-name ld-chat-outlined"
                style={{ color: message.channel === "near" ? NEAR_PLAYER_LINK_INK : ink }}
                onClick={() => replaceChannel("private", name)}>[{name}]</button>
                : <span className="ld-chat-outlined">[{message.sender}]</span>}
              <ChatText text={": " + text} color="#ffffff" outline={OUTLINE} />
            </div>;
          })}
        </div>
      </div>
      {showScroll && <div className="ld-chat-scroll">
        <SkinButton sprite="up" label="Cuộn lên" onClick={() => log.current?.scrollBy(0, -16)} />
        <div className="ld-chat-scroll-track">
          <input className="ld-chat-scroll-range" type="range" aria-label="Cuộn lịch sử chat" min={0} max={scroll.max}
            value={scroll.top} onChange={event => { if (log.current) log.current.scrollTop = event.target.valueAsNumber; }}
            style={{ "--ld-chat-normal": spritePosition(ui.sprites.thumb[0]), "--ld-chat-hover": spritePosition(ui.sprites.thumb[1]),
              "--ld-chat-pushed": spritePosition(ui.sprites.thumb[2]) } as CSSProperties} />
        </div>
        <SkinButton sprite="down" label="Cuộn xuống" onClick={() => log.current?.scrollBy(0, 16)} />
        <SkinButton sprite="end" label="Đến tin nhắn mới nhất" onClick={() => log.current?.scrollTo(0, log.current.scrollHeight)} />
      </div>}
      <SkinButton className="ld-chat-resize" sprite="resize" label="Đổi kích thước khung chat" onPointerDown={startResize}
        onPointerMove={resize} onLostPointerCapture={() => { drag.current = undefined; }} />
    </div>
    <div className="ld-chat-tools">
      {TOOLBAR.map(tool => <SkinButton key={tool} sprite={tool} label={ui.tooltips[tool]} disabled={!tools[tool]}
        aria-expanded={tool === "color" || tool === "face" ? popup === tool : undefined} onClick={tools[tool]} />)}
    </div>
    <form className="ld-chat-compose" onSubmit={submit}>
      <div className="ld-chat-toolbar-skin" />
      <div className="ld-chat-edit-skin" />
      <SkinButton className="ld-chat-channel-select" sprite={activeChannel} label={CHAT_CHANNELS[activeChannel].label}
        aria-haspopup="true" aria-expanded={popup === "channel"}
        onClick={() => setPopup(popup === "channel" ? undefined : "channel")} />
      <input ref={input} className="ld-chat-input" aria-label="Nhập tin nhắn" type="text" value={draft} maxLength={CHAT_MAX_LENGTH}
        autoComplete="off" spellCheck={false} onChange={event => { recalled.current = null; changeDraft(event.target.value); }}
        onKeyDown={event => {
          if (event.key === "Enter" && (event.nativeEvent.isComposing || event.repeat)) event.preventDefault();
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            recall(event.key === "ArrowUp" ? -1 : 1);
          }
        }} />
      <SkinButton className="ld-chat-submit" sprite="send" label="Gửi tin nhắn" type="submit" />
      <SkinButton className="ld-chat-speaker" sprite="speaker" label="Tiểu Lạt Bá" disabled />
    </form>
    {popup === "channel" && <div className="ld-chat-channel-menu" role="group" aria-label="Chọn kênh chat">
      {channels.map(item => <button key={item} type="button" onClick={() => replaceChannel(item)} className="ld-chat-channel-item">
        <span className="ld-chat-channel-icon" style={{ backgroundPosition: spritePosition(ui.sprites[item][0]) }} />{CHAT_CHANNELS[item].label}
      </button>)}
      {privateNames.map(name => <button key={name} type="button" onClick={() => replaceChannel("private", name)} className="ld-chat-channel-item">
        <span className="ld-chat-channel-icon" style={{ backgroundPosition: spritePosition(ui.sprites.private[0]) }} />{name}
      </button>)}
    </div>}
    {popup === "color" && <div className="ld-chat-picker ld-chat-color-panel" role="group" aria-label={ui.colorTitle}>
      <PickerHeading title={ui.colorTitle} onClose={() => setPopup(undefined)} />
      <div className="ld-chat-swatches">
        {ui.colors.map(([code, color]) => <button key={code} type="button" aria-label={code} data-ld-tooltip={code}
          style={{ backgroundColor: color }} onClick={() => insert(code)} />)}
      </div>
    </div>}
    {popup === "face" && <FacePicker page={facePage} onPage={setFacePage} onClose={() => setPopup(undefined)} onInsert={insert} />}
  </section>;
});
