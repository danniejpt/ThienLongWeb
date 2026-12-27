import { useEffect, useState } from "react";
import { GUILDS, guildName, type GuildId } from "@/lib/luoyang-online/guilds";
import { GUILD_COLORS, PHOENIX_FLAG_POINTS, PHOENIX_GOAL, PHOENIX_NEUTRAL_COLOR, type PhoenixIntent, type PhoenixView } from "@/lib/luoyang-online/phoenix";
import { BitmapText, BitmapWords } from "./hud-font";
import type { MapPoint } from "./navigation";
import { NpcMenuWindow } from "./npc-menu-window";
import { PHOENIX_CORNERS, PHOENIX_CRYSTALS, PHOENIX_GATES, PHOENIX_MAP_SIZE, PHOENIX_NPC } from "./phoenix-map";
import "./duel-panel.css";
import "./war-panel.css";
import "./phoenix-panel.css";

const NUMBER = new Intl.NumberFormat("vi-VN");
const shortName = (id: GuildId) => GUILDS.find(guild => guild.id === id)!.short;
const cssColor = (owner?: GuildId) => "#" + (owner ? GUILD_COLORS[owner] : PHOENIX_NEUTRAL_COLOR).toString(16).padStart(6, "0");

type Send = (intent: PhoenixIntent) => void;
export type MapMarker = MapPoint & { id: string; label: string; color: string; kind: "crystal" | "flag" };

/** What the maps mark: every crystal in the colour of its owner, and the banner wherever it is. */
export function phoenixMarkers({ crystals, flag }: PhoenixView): MapMarker[] {
  const markers: MapMarker[] = crystals.map(({ id, owner }, index) => {
    const { name, x, z } = PHOENIX_CRYSTALS[index];
    return { id, kind: "crystal", x, z, color: cssColor(owner), label: `${name}: ${owner ? guildName(owner) : "chưa có chủ"}` };
  });
  if (flag.state !== "away") markers.push({ id: "flag", kind: "flag", x: flag.x, z: flag.z, color: "#ffd257",
    label: flag.state === "carried" ? `Cờ: ${flag.name} (${shortName(flag.guild)})` : "Phượng Hoàng Kỳ" });
  return markers;
}

export function PhoenixDialog({ guild, view, send, onClose }: { guild?: GuildId; view?: PhoenixView; send: Send; onClose: () => void }) {
  const [changing, setChanging] = useState(false);
  const [corner, setCorner] = useState<number>();
  const choosing = !guild || changing;
  const members = (id: GuildId) => view?.scores.find(score => score.guild === id)?.members ?? 0;
  const lines = choosing ? ["Muốn vào Phượng Hoàng Cổ Thành, các hạ phải đứng về một bang."]
    : corner !== undefined ? [`Góc ${PHOENIX_CORNERS[corner]} có hai doanh trại. Các hạ xuất phát từ đâu?`]
    : [`Các hạ đang ở ${guildName(guild)}. Bốn trụ ở bốn góc thành: phá trụ là chiếm, mỗi trụ cho bang 1 điểm một giây.`,
      `Giữa thành có Phượng Hoàng Kỳ. Mang cờ về trụ bang mình được ${PHOENIX_FLAG_POINTS} điểm. Bang nào đủ ${NUMBER.format(PHOENIX_GOAL)} điểm trước thì thắng.`,
      "Không cần ghi danh. Các hạ vào là bot của cả ba bang tự kéo vào theo."];

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title={PHOENIX_NPC.name} className="ld-van-vuong-dialog" onClose={onClose} draggable>
      <div className="ld-equip-npc-content">
        {lines.map(line => <p key={line} className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={line} /></p>)}
        <nav className="ld-equip-npc-menu" aria-label={choosing ? "Chọn bang hội" : "Chọn doanh trại"}>
          {choosing ? GUILDS.map(({ id, name }) => <button key={id} type="button" onClick={() => {
            send({ type: "join", guild: id });
            setChanging(false);
          }}><BitmapText className="ld-equip-npc-text" value={`${name} (${members(id)} người trong thành)`} /></button>)
            : corner !== undefined ? PHOENIX_GATES.map((gate, index) => gate.corner === corner && <button key={gate.name} type="button"
              onClick={() => send({ type: "enter", gate: index })}><BitmapText className="ld-equip-npc-text" value={gate.name} /></button>)
            : <>
              <button type="button" onClick={() => send({ type: "enter", gate: null })}>
                <BitmapText className="ld-equip-npc-text" value="Vào từ doanh trại của bang" />
              </button>
              {PHOENIX_CORNERS.map((name, index) => <button key={name} type="button" onClick={() => setCorner(index)}>
                <BitmapText className="ld-equip-npc-text" value={`Vào từ góc ${name}`} />
              </button>)}
            </>}
        </nav>
      </div>
      <footer className="ld-equip-npc-actions">
        {!choosing && <button type="button" className="ld-van-vuong-back" onClick={() => corner === undefined ? setChanging(true) : setCorner(undefined)}>
          <BitmapText className="ld-equip-npc-text" value={corner === undefined ? "Đổi bang" : "Quay lại"} />
        </button>}
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}

export function PhoenixPanel({ guild, view, clockOffset, position, send, onFlag, onPrize }: {
  guild?: GuildId;
  view: PhoenixView;
  /** Browser clock minus server clock. */
  clockOffset: number;
  position?: MapPoint;
  send: Send;
  /** Walks to the banner and lifts it. */
  onFlag: () => void;
  /** Walks to the prize bag and opens it. */
  onPrize: (id: string) => void;
}) {
  const [now, setNow] = useState(() => performance.now());
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const { self, scores, crystals, flag, feed, phase, ranking, winner, uncontested } = view;
  if (!self) return null;
  const seconds = (at?: number) => at === undefined ? 0 : Math.max(0, Math.ceil((at + clockOffset - now) / 1000));
  const clock = (at?: number) => `${Math.floor(seconds(at) / 60)}:${String(seconds(at) % 60).padStart(2, "0")}`;
  const flagText = self.carrying ? "Các hạ đang giữ cờ. Mang về trụ bang mình!"
    : flag.state === "away" ? `Cờ xuất hiện sau ${seconds(flag.backAt)} giây`
    : flag.state === "carried" ? `${flag.name} (${shortName(flag.guild)}) đang giữ cờ` : flag.state === "standing" ? "Cờ đang ở giữa thành" : "Cờ rơi trên đất!";
  const dot = ({ x, z }: MapPoint) => ({ left: x / PHOENIX_MAP_SIZE * 100 + "%", top: z / PHOENIX_MAP_SIZE * 100 + "%" });

  return <>
    <section className="ld-war-board ld-phoenix-board" aria-label="Phượng Hoàng Cổ Thành" data-combat-ui>
      <header>
        <strong>Phượng Hoàng Cổ Thành</strong>
        <time>{phase === "over" ? "Kết thúc" : clock(view.until)}</time>
        <button type="button" aria-expanded={open} aria-label={open ? "Thu gọn bảng điểm" : "Mở bảng điểm"} onClick={() => setOpen(!open)}>{open ? "–" : "+"}</button>
      </header>
      {phase === "sealed" && <p>Trụ mở sau {seconds(view.until)} giây.</p>}
      <ul className="ld-phoenix-scores">{scores.map(score => <li key={score.guild} data-own={score.guild === guild || undefined}>
        <span>{shortName(score.guild)}</span>
        <span className="ld-phoenix-bar" role="meter" aria-label={`Điểm ${guildName(score.guild)}`} aria-valuemin={0} aria-valuemax={PHOENIX_GOAL} aria-valuenow={score.points}>
          <i style={{ width: 100 * score.points / PHOENIX_GOAL + "%", background: cssColor(score.guild) }} /><b>{NUMBER.format(score.points)}</b>
        </span>
        <span title="Quân trong thành">{score.members}</span>
      </li>)}</ul>
      {open && <>
        <div className="ld-phoenix-map" role="img" aria-label={phoenixMarkers(view).map(marker => marker.label).join(". ")}>
          {phoenixMarkers(view).map(marker => <span key={marker.id} data-kind={marker.kind} style={{ ...dot(marker), background: marker.color }} />)}
          {position && <span data-kind="self" style={dot(position)} />}
        </div>
        <ul className="ld-phoenix-crystals">{crystals.map((crystal, index) => <li key={crystal.id}>
          <i style={{ background: cssColor(crystal.owner) }} />{PHOENIX_CRYSTALS[index].name}
          <span>{crystal.health > 0 ? crystal.health + "%" : `${seconds(crystal.backAt)}s`}</span>
        </li>)}</ul>
      </>}
      <p className="ld-phoenix-flag" data-own={self.carrying}>{flagText}</p>
      {!self.carrying && (flag.state === "standing" || flag.state === "dropped") && phase === "running" && self.reviveAt === undefined &&
        <button type="button" className="ld-phoenix-take" onClick={onFlag}>Chạy tới đoạt cờ</button>}
      <footer>
        <span>Hạ {self.kills} · Ngã {self.deaths} · Trụ {self.captures} · Cờ {self.flags}</span>
        <button type="button" onClick={() => send({ type: "leave" })}>Rời trận</button>
      </footer>
      {open && <ol className="ld-war-feed" aria-label="Diễn biến">{feed.slice(-2).map(entry => <li key={entry.id}>{entry.text}</li>)}</ol>}
    </section>
    {phase === "over" ? <section className="ld-phoenix-result" role="status" data-combat-ui>
      <h2 style={{ color: winner && cssColor(winner) }}>{winner ? `${guildName(winner)} chiến thắng!` : "Hòa!"}</h2>
      {ranking.length > 0 && <ol>{ranking.map((entry, index) => <li key={index + entry.name}>
        <span>{entry.name}</span><span>{shortName(entry.guild)}</span><b>{entry.kills}</b>
      </li>)}</ol>}
      {self.prize && <button type="button" onClick={() => onPrize(self.prize!)}>Nhặt thưởng</button>}
      <small>{self.prize ? "Phần thưởng nằm trên mặt đất, nhớ nhặt." : self.rewarded ? "Các hạ đã nhặt thưởng." : uncontested ? "Không có bang nào khác tham chiến nên trận này không có thưởng." : "Các hạ chưa đủ công lao để nhận thưởng."} Về Lạc Dương sau {seconds(view.until)} giây.</small>
    </section>
      : self.reviveAt !== undefined ? <div className="ld-duel-call" data-result="lost" role="status">
        Đã ngã xuống<small>Hồi sinh sau {seconds(self.reviveAt)} giây</small>
      </div> : self.protectedUntil !== undefined && seconds(self.protectedUntil) > 0 && <div className="ld-war-safe" role="status">
        Được bảo vệ {seconds(self.protectedUntil)} giây. Ra chiêu hoặc đoạt cờ là mất bảo vệ.
      </div>}
  </>;
}
