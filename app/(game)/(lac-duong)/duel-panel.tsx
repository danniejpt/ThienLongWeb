import { useEffect, useState } from "react";
import type { PeerRecipient } from "@/lib/lac-duong-combat/model";
import type { DuelIntent } from "@/lib/luoyang-online/protocol";
import type { DuelView } from "@/lib/luoyang-online/duel";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import "./duel-panel.css";

const RESULTS = { won: "Chiến thắng", lost: "Thất bại", draw: "Hòa" } as const;
const ENDINGS = { knockout: "Đánh gục đối thủ", timeout: "Hết giờ", forfeit: "Đối thủ bỏ cuộc" } as const;

function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function DuelPanel({ duel, clockOffset, selectedPeer, schoolName, send }: {
  duel: DuelView | undefined;
  /** Browser clock minus server clock. */
  clockOffset: number;
  selectedPeer?: { id: PeerRecipient; name: string };
  schoolName: (id: number | null) => string | undefined;
  send: (intent: DuelIntent) => void;
}) {
  const { invite, sent, match } = duel ?? {};
  const [now, setNow] = useState(() => performance.now());
  const running = !!(invite || sent || match);
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(performance.now());
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [running]);
  const left = (at: number) => at + clockOffset - now;

  if (match) {
    const { outcome } = match;
    const wait = left(match.startsAt);
    return <>
      <section className="ld-duel-bar" aria-label="Lôi đài" data-combat-ui>
        <BitmapText className="ld-duel-text" value={`Tỷ võ với ${match.name}`} />
        {!outcome && <strong><BitmapText className="ld-duel-text"
          value={clock(wait > 0 ? match.endsAt - match.startsAt : left(match.endsAt))} /></strong>}
        {!outcome && <button type="button" onClick={() => send({ type: "leave" })}><BitmapText className="ld-duel-text" value="Nhận thua" /></button>}
      </section>
      {!outcome && wait > -900 && <div className="ld-duel-call" role="status">{wait > 0 ? Math.ceil(wait / 1000) : "Khai chiến!"}</div>}
      {outcome && <div className="ld-duel-call" data-result={outcome.result} role="status">
        {RESULTS[outcome.result]}
        <small>{ENDINGS[outcome.ending]} · trở về sau {Math.max(0, Math.ceil(left(outcome.leaveAt) / 1000))} giây</small>
      </div>}
    </>;
  }
  return <>
    {invite && left(invite.expiresAt) > 0 && <div className="ld-equipment-layers" data-equipment-panel>
      <NpcMenuWindow title="Lời mời tỷ võ" className="ld-service-menu ld-duel-invite" draggable
        onClose={() => send({ type: "answer", from: invite.peer, accept: false })}>
        <div className="ld-equip-npc-content">
          {[`${invite.name} (cấp ${invite.level}${schoolName(invite.schoolId) ? ", " + schoolName(invite.schoolId) : ""}) mời các hạ lên lôi đài.`,
            "Đồng ý thì cả hai sang khu lôi đài riêng. Xong trận sẽ trở về chỗ cũ."].map(line =>
            <p key={line} className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={line} /></p>)}
        </div>
        <footer className="ld-equip-npc-actions">
          <button type="button" onClick={() => send({ type: "answer", from: invite.peer, accept: true })}>
            <BitmapText className="ld-equip-npc-text" value="Đồng ý" />
          </button>
          <button type="button" onClick={() => send({ type: "answer", from: invite.peer, accept: false })}>
            <BitmapText className="ld-equip-npc-text" value={`Từ chối (${Math.ceil(left(invite.expiresAt) / 1000)})`} />
          </button>
        </footer>
      </NpcMenuWindow>
    </div>}
    {sent && left(sent.expiresAt) > 0 ? <div className="ld-duel-ask" role="status">
      <BitmapText className="ld-duel-text" value={`Đang chờ ${sent.name} trả lời (${Math.ceil(left(sent.expiresAt) / 1000)})`} />
    </div> : selectedPeer && <div className="ld-duel-ask" data-combat-ui>
      <button type="button" onClick={() => send({ type: "challenge", target: selectedPeer.id })}>
        <BitmapText className="ld-duel-text" value="Mời lên lôi đài" />
      </button>
    </div>}
  </>;
}
