import { useEffect, useState } from "react";
import { GUILDS, guildGate, guildName, type GuildId, type WarIntent, type WarView } from "@/lib/luoyang-online/guilds";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import { WAR_GATES, WAR_NPC } from "./war-map";
import "./duel-panel.css";
import "./war-panel.css";

const NUMBER = new Intl.NumberFormat("vi-VN");
const shortName = (id: GuildId) => GUILDS.find(guild => guild.id === id)!.short;

type Send = (intent: WarIntent) => void;

export function WarDialog({ guild, war, send, onClose }: { guild?: GuildId; war?: WarView; send: Send; onClose: () => void }) {
  const [changing, setChanging] = useState(false);
  const choosing = !guild || changing;
  const members = (id: GuildId) => war?.scores.find(score => score.guild === id)?.members ?? 0;
  const lines = choosing
    ? ["Muốn vào Cổ Chiến Trường, các hạ phải đứng về một bang."]
    : [`Các hạ đang ở ${guildName(guild)}. Vào trận, ai khác bang đều là địch. Hạ Boss Bang Chiến để nhận phần thưởng.`,
      "Gọi bang chiến để mọi bang chạy về đây vào trận, rồi chọn cổng của các hạ."];

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title={WAR_NPC.name} className="ld-van-vuong-dialog" onClose={onClose} draggable>
      <div className="ld-equip-npc-content">
        {lines.map(line => <p key={line} className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={line} /></p>)}
        <nav className="ld-equip-npc-menu" aria-label={choosing ? "Chọn bang hội" : "Chọn cổng vào"}>
          {choosing ? GUILDS.map(({ id, name }) => <button key={id} type="button" onClick={() => {
            send({ type: "join", guild: id });
            setChanging(false);
          }}>
            <BitmapText className="ld-equip-npc-text" value={`${name} (${members(id)} người trong trận)`} />
          </button>) : <>
            <button type="button" onClick={() => send({ type: "call" })}>
              <BitmapText className="ld-equip-npc-text" value="Gọi bang chiến" />
            </button>
            {WAR_GATES.map(({ name }, gate) => <button key={name} type="button" onClick={() => send({ type: "enter", gate })}>
              <BitmapText className="ld-equip-npc-text" value={`${gate + 1}. ${name}${gate === guildGate(guild) ? " (bang mình tập hợp)" : ""}`} />
            </button>)}
            <button type="button" onClick={() => send({ type: "enter", gate: null })}>
              <BitmapText className="ld-equip-npc-text" value="Cổng ngẫu nhiên" />
            </button>
          </>}
        </nav>
      </div>
      <footer className="ld-equip-npc-actions">
        {!choosing && <button type="button" className="ld-van-vuong-back" onClick={() => setChanging(true)}>
          <BitmapText className="ld-equip-npc-text" value="Đổi bang" />
        </button>}
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}

export function WarPanel({ guild, war, clockOffset, send }: {
  guild?: GuildId;
  war: WarView;
  /** Browser clock minus server clock. */
  clockOffset: number;
  send: Send;
}) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const { boss, self, scores, feed } = war;
  if (!self) return null;
  const seconds = (at: number) => Math.max(0, Math.ceil((at + clockOffset - now) / 1000));
  const wait = boss.nextAt === undefined ? 0 : seconds(boss.nextAt);
  const bossText = boss.hp > 0 ? `${NUMBER.format(boss.hp)} / ${NUMBER.format(boss.maxHp)}`
    : `Trở lại sau ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`;

  return <>
    <section className="ld-war-board" aria-label="Bang chiến" data-combat-ui>
      <header>
        <strong>{boss.name}</strong>
        <span className="ld-war-boss" role="meter" aria-label="Huyết của boss" aria-valuemin={0} aria-valuemax={boss.maxHp} aria-valuenow={boss.hp}>
          <i style={{ width: 100 * boss.hp / boss.maxHp + "%" }} /><b>{bossText}</b>
        </span>
      </header>
      <table>
        <thead><tr><th scope="col">Bang</th><th scope="col">Quân</th><th scope="col">Hạ</th><th scope="col">Đánh boss</th></tr></thead>
        <tbody>{scores.map(score => <tr key={score.guild} data-own={score.guild === guild || undefined}>
          <th scope="row">{shortName(score.guild)}</th><td>{score.members}</td><td>{score.kills}</td><td>{NUMBER.format(score.bossDamage)}</td>
        </tr>)}</tbody>
      </table>
      <footer>
        <span>Hạ {self.kills} · Ngã {self.deaths}</span>
        <button type="button" onClick={() => send({ type: "leave" })}>Rời trận</button>
      </footer>
      <ol className="ld-war-feed" aria-label="Diễn biến">{feed.slice(-3).map(entry => <li key={entry.id}>{entry.text}</li>)}</ol>
    </section>
    {self.reviveAt !== undefined ? <div className="ld-duel-call" data-result="lost" role="status">
      Đã ngã xuống<small>Hồi sinh sau {seconds(self.reviveAt)} giây</small>
    </div> : self.protectedUntil !== undefined && seconds(self.protectedUntil) > 0 && <div className="ld-war-safe" role="status">
      Được bảo vệ {seconds(self.protectedUntil)} giây. Ra chiêu là mất bảo vệ.
    </div>}
  </>;
}
