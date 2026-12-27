import { useEffect, useState } from "react";
import type { SongshanLootItem } from "@/lib/lac-duong-combat/songshan";
import {
  SIDE_COLORS, TONGLIEU_ENDINGS, TONGLIEU_GATE_POINTS, TONGLIEU_MIN_POINTS, type TongLieuIntent, type TongLieuView,
} from "@/lib/luoyang-online/tonglieu";
import { describeLootDrop } from "./equipment-state";
import { BitmapText, BitmapWords } from "./hud-font";
import type { MapPoint } from "./navigation";
import { NpcMenuWindow } from "./npc-menu-window";
import type { MapMarker } from "./phoenix-panel";
import { sideName, TONGLIEU_CAULDRONS, TONGLIEU_NPC, TONGLIEU_SIDES, TONGLIEU_SIZE, TONGLIEU_STRUCTURES, type SideId } from "./tonglieu-map";
import "./duel-panel.css";
import "./war-panel.css";
import "./tonglieu-panel.css";

const NUMBER = new Intl.NumberFormat("vi-VN");
const RESULT_ROWS = 10;
const cssColor = (side?: SideId) => side ? "#" + SIDE_COLORS[side].toString(16).padStart(6, "0") : "#d8cba2";
const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const longWait = (seconds: number) => {
  const total = Math.max(1, Math.ceil(seconds / 60)), hours = Math.floor(total / 60);
  return [hours && `${hours} giờ`, total % 60 && `${total % 60} phút`].filter(Boolean).join(" ");
};
const dayTime = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

type Send = (intent: TongLieuIntent) => void;

/** What the maps mark: standing towers in the colour of their side, and the cauldrons in the colour of whoever holds them. */
export function tongLieuMarkers({ structures, cauldrons }: TongLieuView): MapMarker[] {
  return [
    ...structures.flatMap(({ hp }, index): MapMarker[] => {
      const { id, side, name, x, z } = TONGLIEU_STRUCTURES[index];
      return hp > 0 ? [{ id, kind: "crystal", x, z, color: cssColor(side), label: name }] : [];
    }),
    ...cauldrons.map(({ id, owner }, index): MapMarker => {
      const { name, x, z } = TONGLIEU_CAULDRONS[index];
      return { id: "dinh-" + id, kind: "flag", x, z, color: cssColor(owner), label: name };
    }),
  ];
}

/** Notes add up into one amount and equal things into one line. */
function rewardLines(items: readonly SongshanLootItem[]) {
  let knb = 0;
  const names = new Map<string, number>();
  for (const item of items) {
    if ("knbValue" in item) { knb += item.knbValue; continue; }
    const { name } = describeLootDrop(item, "reward");
    names.set(name, (names.get(name) ?? 0) + item.quantity);
  }
  return [`${NUMBER.format(knb)} KNB`, ...[...names].map(([name, count]) => count > 1 ? `${name} x${count}` : name)];
}

function useNow() {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function TongLieuDialog({ view, clockOffset, send, onClose }: { view?: TongLieuView; clockOffset: number; send: Send; onClose: () => void }) {
  const now = useNow();
  if (!view) return null;
  const { phase, until, signups, signed, reward } = view;
  const seconds = Math.max(0, Math.ceil((until + clockOffset - now) / 1000));
  const left = phase === "idle" ? longWait(seconds) : minutes(seconds);
  const lines = reward ? [`Trận vừa rồi các hạ ${reward.won ? "thắng" : "chưa thắng"}, đứng hạng ${reward.rank} trong phe với ${NUMBER.format(reward.points)} điểm. Phần thưởng gồm:`,
    ...rewardLines(reward.items).map(line => "- " + line)]
    : phase === "signup" ? [`Đang ghi danh, còn ${left}. Đã có ${signups} người. Tới giờ, các hạ được đưa thẳng vào một phe ngẫu nhiên.`,
      signed ? "Các hạ đã ghi danh. Cứ đi lại thoải mái, nhớ đừng thoát game." : "Chỗ trống sẽ do bot lấp cho đủ 30 đấu 30."]
    : phase === "idle" ? [`Kỳ ghi danh tới mở lúc ${dayTime.format(until)}, còn ${left}. Mỗi ngày có hai trận, 12:30 và 21:00.`,
      `Phá ba tháp ngoài và đủ ${NUMBER.format(TONGLIEU_GATE_POINTS)} điểm phe để mở tháp Tứ Tượng. Hết tháp Tứ Tượng thì đánh được chủ soái.`]
    : ["Trận Tống Liêu đang diễn ra. Xin đợi trận sau."];
  const choice = (label: string, intent: TongLieuIntent) => <button type="button" onClick={() => send(intent)}><BitmapText className="ld-equip-npc-text" value={label} /></button>;

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title={TONGLIEU_NPC.name} className="ld-van-vuong-dialog" onClose={onClose} draggable>
      <div className="ld-equip-npc-content">
        {lines.map(line => <p key={line} className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={line} /></p>)}
        <nav className="ld-equip-npc-menu" aria-label="Tống Liêu Đại Chiến">
          {reward ? choice("Nhận thưởng", { type: "claim" })
            : phase === "signup" && (signed ? choice("Hủy ghi danh", { type: "cancel" }) : choice("Ghi danh", { type: "signup" }))}
        </nav>
      </div>
      <footer className="ld-equip-npc-actions">
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}

export function TongLieuPanel({ view, clockOffset, position, send }: {
  view: TongLieuView;
  /** Browser clock minus server clock. */
  clockOffset: number;
  position?: MapPoint;
  send: Send;
}) {
  const now = useNow();
  const [open, setOpen] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const { self, phase, until, teams, structures, cauldrons, carts, feed, result, signed } = view;
  const seconds = (at: number) => Math.max(0, Math.ceil((at + clockOffset - now) / 1000));
  if (!self) {
    return signed ? <div className="ld-tonglieu-waiting" role="status" data-combat-ui>
      Đã ghi danh Tống Liêu. Vào trận sau {minutes(seconds(until))}.
    </div> : null;
  }
  const enemy = TONGLIEU_SIDES.find(({ id }) => id !== self.side)!.id;
  const towers = (side: SideId) => TONGLIEU_STRUCTURES.flatMap((place, index) => place.side === side ? [{ ...place, ...structures[index] }] : []);
  const enemyTowers = towers(enemy);
  const points = teams.find(({ side }) => side === self.side)?.points ?? 0;
  const target = enemyTowers.some(({ kind, hp }) => kind === "outer" && hp > 0) ? "Phá ba tháp ngoài của địch."
    : points < TONGLIEU_GATE_POINTS ? `Cần đủ ${NUMBER.format(TONGLIEU_GATE_POINTS)} điểm phe để mở tháp Tứ Tượng.`
    : enemyTowers.some(({ kind, hp }) => kind !== "chu-soai" && hp > 0) ? "Phá bốn tháp Tứ Tượng." : "Hạ chủ soái địch!";
  const dot = ({ x, z }: MapPoint) => ({ left: x / TONGLIEU_SIZE * 100 + "%", top: z / TONGLIEU_SIZE * 100 + "%" });

  return <>
    <section className="ld-war-board ld-tonglieu-board" aria-label="Tống Liêu Đại Chiến" data-combat-ui>
      <header>
        <strong style={{ color: cssColor(self.side) }}>Phe {sideName(self.side)}</strong>
        <time>{phase === "result" ? "Kết thúc" : minutes(seconds(until))}</time>
        <button type="button" aria-expanded={open} aria-label={open ? "Thu gọn bảng điểm" : "Mở bảng điểm"} onClick={() => setOpen(!open)}>{open ? "–" : "+"}</button>
      </header>
      <ul className="ld-tonglieu-scores">{teams.map(({ side, points: total, members }) => <li key={side} data-own={side === self.side || undefined}>
        <span>{sideName(side)}</span>
        <span className="ld-tonglieu-bar" role="meter" aria-label={`Điểm phe ${sideName(side)}`} aria-valuemin={0} aria-valuemax={TONGLIEU_GATE_POINTS}
          aria-valuenow={Math.min(total, TONGLIEU_GATE_POINTS)} aria-valuetext={`${NUMBER.format(total)} điểm`}>
          <i style={{ width: Math.min(100, 100 * total / TONGLIEU_GATE_POINTS) + "%", background: cssColor(side) }} /><b>{NUMBER.format(total)}</b>
        </span>
        <span title="Quân số">{members}</span>
      </li>)}</ul>
      {phase !== "result" && <p className="ld-tonglieu-target">{phase === "prep" ? `Mở trại sau ${seconds(until)} giây.` : target}</p>}
      {open && <>
        <div className="ld-tonglieu-map" role="img" aria-label={tongLieuMarkers(view).map(({ label }) => label).join(", ")}>
          {tongLieuMarkers(view).map(marker => <span key={marker.id} data-kind={marker.kind} style={{ ...dot(marker), background: marker.color }} />)}
          {position && <span data-kind="self" style={dot(position)} />}
        </div>
        <ul className="ld-tonglieu-towers">{enemyTowers.map(({ id, name, hp, open: attackable }) => <li key={id} data-open={attackable || undefined} data-down={hp <= 0 || undefined}>
          <span>{name.replace(/ (Liêu|Tống)$/, "").replace(/ Tháp$/, "")}</span><b>{hp > 0 ? Math.ceil(hp) + "%" : "đổ"}</b>
        </li>)}</ul>
        <p className="ld-tonglieu-cauldrons">{cauldrons.map(({ id, owner }, index) => <span key={id} style={{ color: cssColor(owner) }}>
          {TONGLIEU_CAULDRONS[index].name}</span>)}</p>
        {carts.map(({ side, hp }) => <p key={side} style={{ color: cssColor(side) }}>Xe {sideName(side)}: {Math.ceil(hp)}% máu</p>)}
      </>}
      <footer>
        <span>{NUMBER.format(self.points)} điểm, hạng {self.rank}<br />Hạ {self.kills}, ngã {self.deaths}, hỗ trợ {self.assists}</span>
        {!leaving && <button type="button" onClick={() => setLeaving(true)}>Rời trận</button>}
      </footer>
      {leaving && <p className="ld-tonglieu-leave">Rời trận là mất điểm và phần thưởng.
        <button type="button" onClick={() => send({ type: "leave" })}>Vẫn rời</button>
        <button type="button" onClick={() => setLeaving(false)}>Ở lại</button></p>}
      {open && <ol className="ld-war-feed" aria-label="Diễn biến">{feed.slice(-3).map(entry => <li key={entry.id}>{entry.text}</li>)}</ol>}
    </section>
    {phase === "result" && result ? <section className="ld-tonglieu-result" role="status" data-combat-ui>
      <h2 style={{ color: cssColor(result.winner) }}>{result.winner ? `Phe ${sideName(result.winner)} chiến thắng!` : "Hòa!"}</h2>
      <p>{result.winner ? `Lý do: ${TONGLIEU_ENDINGS[result.ending]}.` : "Hai phe đều nhận mức thưởng của phe thua."}</p>
      <div>{TONGLIEU_SIDES.map(({ id: side }) => <table key={side}>
        <caption style={{ color: cssColor(side) }}>Phe {sideName(side)}</caption>
        <thead><tr><th scope="col">Hạng</th><th scope="col">Tên</th><th scope="col">Điểm</th><th scope="col">Hạ</th><th scope="col">Ngã</th></tr></thead>
        <tbody>{result.rows.filter(row => row.side === side && (row.rank <= RESULT_ROWS || (side === self.side && row.rank === self.rank))).map(row =>
          <tr key={row.id} data-own={(side === self.side && row.rank === self.rank) || undefined}>
            <td>{row.rank}</td><td>{row.name}</td><td>{NUMBER.format(row.points)}</td><td>{row.kills}</td><td>{row.deaths}</td>
          </tr>)}</tbody>
      </table>)}</div>
      <small>{self.points >= TONGLIEU_MIN_POINTS ? `Nhận thưởng ở ${TONGLIEU_NPC.name}.` : `Cần ít nhất ${TONGLIEU_MIN_POINTS} điểm mới có thưởng.`} Về Lạc Dương sau {seconds(until)} giây.</small>
    </section>
      : self.reviveAt !== undefined ? <div className="ld-duel-call" data-result="lost" role="status">
        Đã ngã xuống<small>Hồi sinh sau {seconds(self.reviveAt)} giây</small>
      </div> : self.protectedUntil !== undefined && phase === "fight" && seconds(self.protectedUntil) > 0 && <div className="ld-war-safe" role="status">
        Được bảo vệ {seconds(self.protectedUntil)} giây. Ra chiêu là mất bảo vệ.
      </div>}
  </>;
}
