import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { THIEN_TU_REFUSAL } from "@/lib/lac-duong-combat/thien-tu";
import { useDialogWindow } from "./dialog-escape";
import { Money } from "./equipment-panels";
import { RELIVE_WAIT_MS } from "./game-maps";
import { LUOYANG_PATH } from "@/lib/luoyang-character";
import type { RankingEntry } from "@/lib/luoyang-online/protocol";
import { BitmapText, BitmapWords } from "./hud-font";
import { LONG_BA_THIEN } from "./long-ba-thien";
import data from "./relive-data.json";
import "./relive-panels.css";

function rect([left, top, width, height]: readonly number[]) {
  return { left, top, width, height };
}

function words(value: string) {
  return <BitmapWords value={value} className="ld-dialog-word" />;
}

function DialogTitle({ style, id, children }: { style: ReturnType<typeof rect>; id: string; children: ReactNode }) {
  const drag = useRef<{ x: number; y: number; left: number; top: number; width: number; height: number }>(null);

  function start(event: PointerEvent<HTMLHeadingElement>) {
    if (event.button !== 0) return;
    const panel = event.currentTarget.parentElement!;
    const { left, top, width, height } = panel.getBoundingClientRect();
    drag.current = { x: event.clientX, y: event.clientY, left, top, width, height };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function move(event: PointerEvent<HTMLHeadingElement>) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { x, y, left, top, width, height } = drag.current;
    const panel = event.currentTarget.parentElement!;
    panel.style.left = Math.max(0, Math.min(innerWidth - width, left + event.clientX - x)) + "px";
    panel.style.top = Math.max(0, Math.min(innerHeight - height, top + event.clientY - y)) + "px";
  }

  return <h2 className="ld-client-dialog-title" id={id} style={style} onPointerDown={start} onPointerMove={move}
    onLostPointerCapture={() => { drag.current = null; }}>
    <span style={{ backgroundImage: "linear-gradient(" + data.relive.titleGradient.join(", ") + ")",
      fontSize: data.relive.titleSize + "pt" }}>{children}</span>
  </h2>;
}

function remaining(deadline: number) {
  return Math.max(0, Math.ceil((deadline - performance.now()) / 1_000));
}

export function RelivePanel({ defeatedAt, busy, onRelease }: { defeatedAt: number; busy: boolean; onRelease: () => void }) {
  const id = useId();
  const bodyId = useId();
  const element = useRef<HTMLDialogElement>(null);
  const deadline = defeatedAt + RELIVE_WAIT_MS;
  const [open, setOpen] = useState(true);
  const [seconds, setSeconds] = useState(() => remaining(deadline));

  useEffect(() => {
    const dialog = element.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  useEffect(() => {
    const interval = window.setInterval(() => setSeconds(remaining(deadline)), 250);
    const timeout = window.setTimeout(onRelease, Math.max(0, deadline - performance.now()));
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [deadline, onRelease]);

  const { relive } = data;
  const { rects, text } = relive;

  function close() {
    element.current?.close();
    setOpen(false);
  }

  if (!open) return busy ? null : <button type="button" className="ld-client-dialog-button ld-relive-release ld-relive-reopen"
    aria-haspopup="dialog" onClick={() => setOpen(true)}><BitmapText className="ld-relive-caption" value={text.title} /></button>;

  const time = [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
  return <dialog ref={element} className="ld-relive-dialog" aria-labelledby={id} aria-describedby={bodyId} aria-busy={busy}
    onCancel={event => {
      event.preventDefault();
      close();
    }} style={{
      left: "max(0px, calc(50% + " + relive.xOffset + "px))", top: relive.topPercent + "%",
      width: relive.size[0], height: relive.size[1],
    }}>
    <DialogTitle id={id} style={rect(rects.title)}>{text.title}</DialogTitle>
    <button type="button" aria-label="Trợ giúp" disabled className="ld-relive-help" style={rect(rects.help)} />
    <button type="button" aria-label="Đóng hộp thoại hồi sinh" className="ld-relive-close" style={rect(rects.close)} onClick={close} />
    <span aria-hidden="true" className="ld-relive-text-frame" style={rect(rects.body)} />
    <p className="ld-dialog-words" id={bodyId} style={{ ...rect(relive.textArea), color: relive.bodyColor }}>{words(text.body)}</p>
    <span aria-hidden="true" className="ld-relive-blank" style={rect(rects.blank)} />
    <div className="ld-relive-clock" role="timer" style={rect(rects.clock)}>
      <BitmapText className="ld-relive-caption" value={time} />
    </div>
    <button type="button" disabled className="ld-client-dialog-button ld-relive-novice" style={rect(rects.novice)}>
      <BitmapText className="ld-relive-caption" value={text.novice} />
    </button>
    <button type="button" disabled className="ld-client-dialog-button ld-relive-revive" style={rect(rects.revive)}>
      <BitmapText className="ld-relive-caption" value={text.revive} />
    </button>
    <button type="button" disabled={busy} className="ld-client-dialog-button ld-relive-release" style={rect(rects.release)}
      onClick={onRelease}><BitmapText className="ld-relive-caption" value={text.release} /></button>
  </dialog>;
}

function NpcQuestDialog({ name, children, onClose }: {
  name: string; children: ReactNode; onClose: () => void;
}) {
  const id = useId();
  const dialog = useDialogWindow<HTMLElement>(onClose);
  const { size, rects, text, topPercent } = LONG_BA_THIEN;
  return <section ref={dialog} className="ld-healer-dialog" role="dialog" aria-labelledby={id} data-equipment-panel
    style={{ top: topPercent + "%", width: size[0], height: size[1] }}>
    <DialogTitle id={id} style={rect(rects.title)}>{name}</DialogTitle>
    <button type="button" aria-label="Trợ giúp" className="ld-healer-help" disabled style={rect(rects.help)} />
    <button type="button" aria-label="Đóng" className="ld-healer-close" onClick={onClose} style={rect(rects.close)} />
    <span aria-hidden="true" className="ld-healer-content" style={rect(rects.content)} />
    <div className="ld-healer-body" style={rect(rects.body)}>{children}</div>
    <span aria-hidden="true" className="ld-healer-blank" style={rect(rects.blank)} />
    <button type="button" disabled className="ld-client-dialog-button ld-healer-disabled" style={rect(rects.accept)}>
      <BitmapText className="ld-relive-caption" value={text.accept} />
    </button>
    <button type="button" disabled className="ld-client-dialog-button ld-healer-disabled" style={rect(rects.next)}>
      <BitmapText className="ld-relive-caption" value={text.next} />
    </button>
    <button type="button" className="ld-client-dialog-button ld-healer-farewell" onClick={onClose} style={rect(rects.farewell)}>
      <BitmapText className="ld-relive-caption" value={text.farewell} />
    </button>
  </section>;
}

export function HealerPanel({ fee, onTreat, onClose }: { fee: number | null; onTreat: (fee: number) => Promise<boolean>; onClose: () => void }) {
  const [view, setView] = useState<"greeting" | "healthy" | number>("greeting");
  const [busy, setBusy] = useState(false);
  const { name, text } = LONG_BA_THIEN;

  async function treat(cost: number, healthy = false) {
    setBusy(true);
    const accepted = await onTreat(cost);
    setBusy(false);
    if (!accepted) setView("greeting");
    else if (healthy) setView("healthy");
    else onClose();
  }

  return <NpcQuestDialog name={name} onClose={onClose}>
    <p className="ld-dialog-words">{typeof view === "number"
      ? <>{words(text.confirmBefore)}<span className="ld-healer-fee"><Money copper={view} /></span>{words(text.confirmAfter)}</>
      : words(view === "greeting" ? text.greeting : text.healthy)}</p>
    {view === "greeting" && <button className="ld-healer-option" type="button" disabled={busy} onClick={() => {
      if (fee === null) void treat(0, true);
      else if (fee === 0) void treat(0);
      else setView(fee);
    }}><BitmapText className="ld-relive-caption" value={text.offer} /></button>}
    {typeof view === "number" && <>
      <button type="button" className="ld-healer-option ld-healer-confirm" disabled={busy} onClick={() => { void treat(view); }}>
        <BitmapText className="ld-relive-caption" value={text.yes} />
      </button>
      <button type="button" className="ld-healer-option ld-healer-confirm" disabled={busy} onClick={onClose}>
        <BitmapText className="ld-relive-caption" value={text.no} />
      </button>
    </>}
  </NpcQuestDialog>;
}

export function ThienTuDialog({ canChallenge, completed, onChallenge, onClose, onRanking }: {
  canChallenge: boolean; completed: boolean; onChallenge: () => void; onClose: () => void; onRanking?: () => void;
}) {
  return <NpcQuestDialog name="Thiên Tử" onClose={onClose}>
    <p className="ld-dialog-words">{words(canChallenge
      ? "Ta mở cuộc tỷ thí này để rèn luyện võ công và tìm người tài. Các hạ hãy thử sức với ta, Thiên Ý và Thiên Đạo. Nếu vượt qua, ta sẽ mời các hạ về dưới trướng và hậu đãi."
      : completed ? "Các hạ đã vượt qua cuộc tỷ thí. Ta ghi nhận chiến thắng này." : THIEN_TU_REFUSAL)}</p>
    {canChallenge && <button className="ld-healer-option" type="button" onClick={onChallenge}>
      <BitmapText className="ld-relive-caption" value="Khiêu chiến Thiên Tử" />
    </button>}
    {onRanking && <button className="ld-healer-option" type="button" onClick={onRanking}>
      <BitmapText className="ld-relive-caption" value="Bảng xếp hạng sát thương" />
    </button>}
  </NpcQuestDialog>;
}

export function ThienTuRanking({ onClose }: { onClose: () => void }) {
  const [cursor, setCursor] = useState<string | null>("0");
  const [next, setNext] = useState<string | null>(null);
  const [entries, setEntries] = useState<RankingEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (cursor === null) return;
    const request = new AbortController();
    void fetch(LUOYANG_PATH + "game/ranking?cursor=" + encodeURIComponent(cursor), { signal: request.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const page = await response.json() as { entries: RankingEntry[]; nextCursor: string | null };
      if (request.signal.aborted) return;
      setEntries(previous => cursor === "0" ? page.entries : [...previous, ...page.entries]);
      setNext(page.nextCursor);
      setStatus("ready");
    }).catch(() => { if (!request.signal.aborted) setStatus("error"); });
    return () => request.abort();
  }, [cursor]);
  return <NpcQuestDialog name="Bảng xếp hạng Thiên Tử" onClose={onClose}>
    {entries.length > 0 && <table className="ld-thien-tu-ranking ld-dialog-words">
      <thead><tr><th>{words("Hạng")}</th><th>{words("Nhân vật")}</th><th>{words("Điểm")}</th><th>{words("Kết quả")}</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.place}>
        <td>{words(String(entry.place))}</td><td>{words(entry.name)}</td>
        <td title={`Lượt này: ${entry.totalDamage.toLocaleString("vi-VN")}. Cả mùa: ${entry.seasonDamage.toLocaleString("vi-VN")}.`}>
          {words(entry.score.toLocaleString("vi-VN"))}
        </td>
        <td>{words(entry.result === "won" ? "Thắng" : "Thua")}</td>
      </tr>)}</tbody>
    </table>}
    {status === "loading" && <p className="ld-dialog-words" role="status">{words("Đang tải bảng xếp hạng...")}</p>}
    {status === "ready" && entries.length === 0 && <p className="ld-dialog-words">{words("Chưa có lượt đấu được xếp hạng.")}</p>}
    {status === "error" && <p className="ld-dialog-words" role="status">{words("Chưa tải được bảng xếp hạng.")}</p>}
    {status === "ready" && next && <button className="ld-healer-option" type="button" onClick={() => {
      setStatus("loading");
      setCursor(next);
    }}><BitmapText className="ld-relive-caption" value="Xem thêm" /></button>}
  </NpcQuestDialog>;
}
