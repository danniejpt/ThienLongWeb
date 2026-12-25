import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HOA_DANG_DAILY_COUNT, HOA_DANG_LANTERN_NAME, HOA_DANG_TUNG_SON_DROP_PERCENT, type HoaDangIntent, type HoaDangPlayerView, type HoaDangRankingEntry,
  type HoaDangScene } from "@/lib/hoa-dang";
import { HOA_DANG_VOUCHER_DROP_PERCENT } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import { CastMeter } from "./combat-overlay";
import type { HoaDangTarget } from "./hoa-dang-world";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import "./hoa-dang.css";

const ENDPOINT = "/game/hoa-dang";
const NPC_TEXT = "ld-equip-npc-text";

export function useHoaDangScene(enabled: boolean) {
  const [scene, setScene] = useState<HoaDangScene>();
  const live = useRef<HoaDangScene | undefined>(undefined);
  const fetchNow = useRef<() => void>(() => undefined);
  const read = useCallback(() => live.current, []);
  const reload = useCallback(() => fetchNow.current(), []);

  useEffect(() => {
    if (!enabled) {
      live.current = undefined;
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    async function refresh() {
      if (pending || controller.signal.aborted) return;
      clearTimeout(timer);
      pending = true;
      try {
        const response = await fetch(ENDPOINT, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const next = await response.json() as HoaDangScene;
        if (!controller.signal.aborted) {
          live.current = next;
          setScene(next);
        }
      } catch { /* The next refresh retries after a temporary disconnect. */ }
      finally {
        pending = false;
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1500);
      }
    }
    fetchNow.current = () => void refresh();
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
      fetchNow.current = () => undefined;
      live.current = undefined;
    };
  }, [enabled]);
  return { scene: enabled ? scene : undefined, read, reload };
}

export type HoaniniPage = "greeting" | "ranking";

type WindowsProps = {
  npcPage?: HoaniniPage;
  onNpcPageChange: (page?: HoaniniPage) => void;
  scene?: HoaDangScene;
  player?: HoaDangPlayerView;
  target?: HoaDangTarget;
  closeTarget: () => void;
  hasHammer: boolean;
  hasProtection: boolean;
  send: (intent: HoaDangIntent) => Promise<boolean>;
};

export function HoaDangWindows({ npcPage, onNpcPageChange, scene, player, target, closeTarget, hasHammer, hasProtection, send }: WindowsProps) {
  const [ranking, setRanking] = useState<HoaDangRankingEntry[] | null>();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const offset = useRef(0);
  const placing = player?.placing;
  const casting = placing ?? player?.breaking;
  const active = target?.kind === "lamp" || !!casting;
  const serverTime = player?.serverTime ?? scene?.serverTime;
  const cast = useMemo(() => casting && serverTime !== undefined ? ({
    id: casting.startedAt,
    phase: placing ? "charge" as const : "channel" as const,
    totalMs: casting.completesAt - casting.startedAt,
    endsAt: performance.now() + casting.completesAt - serverTime,
  }) : undefined, [casting, placing, serverTime]);
  useEffect(() => {
    if (serverTime !== undefined) offset.current = Date.now() - serverTime;
  }, [serverTime]);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now() - offset.current);
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (npcPage !== "ranking") return;
    const controller = new AbortController();
    setRanking(undefined);
    void fetch(ENDPOINT + "?ranking=1", { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("ranking");
        return response.json() as Promise<{ entries: HoaDangRankingEntry[] }>;
      })
      .then(data => { if (!controller.signal.aborted) setRanking(data.entries); })
      .catch(() => { if (!controller.signal.aborted) setRanking(null); });
    return () => controller.abort();
  }, [npcPage]);

  async function submit(intent: HoaDangIntent, close?: () => void) {
    if (busy) return;
    setBusy(true);
    try { if (await send(intent)) close?.(); }
    finally { setBusy(false); }
  }

  const seconds = (until: number) => Math.max(0, Math.ceil((until - (now || serverTime || Date.now())) / 1000));
  const meter = cast && casting && seconds(casting.completesAt) > 0 ?
    <CastMeter cast={cast} now={performance.now()} label={placing ? "Đặt Hoa Đăng" : "Phá Long Đăng"} /> : null;
  const lamp = target?.kind === "lamp" ? scene?.lamps.find(entry => entry.id === target.lampId) : undefined;
  const lampOpen = !!lamp && !lamp.flying;
  let title: string;
  let close: () => void;
  let content: React.ReactNode;
  let footer: React.ReactNode;

  if (lampOpen) {
    const protectedUntil = lamp.mine ? Math.max(lamp.protectedUntil, player?.protectedUntil ?? 0) : lamp.protectedUntil;
    const protectedFor = seconds(protectedUntil);
    const remaining = seconds(lamp.fliesAt);
    title = HOA_DANG_LANTERN_NAME;
    close = closeTarget;
    content = <>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT} value={"Người thắp " + lamp.name} /></p>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT} value={`Còn ${remaining} giây trước khi đèn bay.`} /></p>
      {protectedFor > 0 && <p className="ld-equip-npc-greeting">
        <BitmapWords className={NPC_TEXT} value={`Đang được bảo vệ trong ${protectedFor} giây.`} />
      </p>}
      {lamp.mine && hasProtection && <div className="ld-equip-npc-menu">
        <button type="button" disabled={busy || !remaining} onClick={() => void submit({ type: "protect" })}>
          <BitmapText className={NPC_TEXT} value="Dùng bùa bảo vệ" />
        </button>
      </div>}
      {!lamp.mine && <>
        <div className="ld-equip-npc-menu">
          <button type="button" disabled={!hasHammer || protectedFor > 0 || busy || !!casting || !remaining}
            onClick={() => void submit({ type: "break", lampId: lamp.id }, closeTarget)}>
            <BitmapText className={NPC_TEXT} value="Dùng Búa phá Long Đăng" />
          </button>
        </div>
        {!hasHammer && <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT} value="Cần Búa phá Long Đăng trong Tay nải." /></p>}
      </>}
    </>;
  } else if (npcPage === "ranking") {
    title = "Xếp hạng Hoa Đăng";
    close = () => onNpcPageChange("greeting");
    content = <>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT} value="Bằng điểm thì người đạt mốc trước xếp trên." /></p>
      {ranking?.length ? <ol className="ld-hoa-dang-ranking">
        {ranking.map(({ name, score }, index) => <li key={name}>
          <BitmapText className={NPC_TEXT} value={`${index + 1}. ${name}`} />
          <BitmapText className={NPC_TEXT} value={`${score} điểm`} />
        </li>)}
      </ol> : <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT}
        value={ranking === null ? "Chưa tải được bảng xếp hạng." : ranking ? "Chưa có người ghi điểm." : "Đang tải..."} /></p>}
    </>;
    footer = <footer className="ld-equip-npc-actions">
      <button type="button" onClick={close}><BitmapText className={NPC_TEXT} value="Quay lại" /></button>
    </footer>;
  } else if (npcPage === "greeting") {
    title = "Hoanini";
    close = () => onNpcPageChange();
    content = <>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT}
        value={`Đại hiệp ghé thật đúng lúc! Mỗi ngày ta gửi bằng hữu ${HOA_DANG_DAILY_COUNT} Hoa Đăng. Chọn chỗ trống, nhấp phải đèn trong Tay nải rồi vận khí 3 giây.`} /></p>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT}
        value={`Muốn thắp thêm, bằng hữu cứ qua Tung Sơn hành hiệp nhé. Hạ quái thường hay tinh anh có ${HOA_DANG_TUNG_SON_DROP_PERCENT}% cơ hội rơi Hoa Đăng.`} /></p>
      <p className="ld-equip-npc-greeting"><BitmapWords className={NPC_TEXT}
        value={`Đèn bay sau 3 phút và để lại bọc ngay chỗ thắp. Nếu còn suất, bọc có ${HOA_DANG_VOUCHER_DROP_PERCENT}% cơ hội chứa phiếu dùng Auto Rồng Việt miễn phí một tháng.`} /></p>
      <div className="ld-equip-npc-menu">
        <button type="button" disabled={busy || player?.canClaim === false}
          onClick={() => void submit({ type: "claim" })}>
          <BitmapText className={NPC_TEXT}
            value={player?.canClaim === false ? "Đã nhận Hoa Đăng hôm nay" : "Nhận " + HOA_DANG_DAILY_COUNT + " Hoa Đăng"} />
        </button>
        <button type="button" onClick={() => onNpcPageChange("ranking")}><BitmapText className={NPC_TEXT} value="Bảng xếp hạng" /></button>
      </div>
    </>;
  } else return meter;

  return <>{meter}<div className="ld-equipment-layers ld-hoa-dang-layer" data-equipment-panel>
    <NpcMenuWindow key={lampOpen ? "lamp" : "hoanini"} title={title} className="ld-hoa-dang-window" onClose={close}
      draggable={!lampOpen}>
      <div key={title} className="ld-equip-npc-content">{content}</div>
      {footer}
    </NpcMenuWindow>
  </div></>;
}
