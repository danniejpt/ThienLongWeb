import { useState } from "react";
import type { ActionResult } from "@/lib/luoyang-online/protocol";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import { STARTER_NPC } from "./starter-npc";

export function StarterDialog({ school, taken, take, onClose }: {
  /** Name of the player's school, or undefined before joining one. */
  school?: string;
  taken: boolean;
  take: () => Promise<ActionResult>;
  onClose: () => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const [answer, setAnswer] = useState<string>();
  const lines = answer ? [answer]
    : taken ? ["Các hạ đã nhận trang bị rồi. Mỗi nhân vật chỉ được nhận một lần."]
    : !school ? ["Hãy gia nhập môn phái trước, rồi quay lại đây nhận trang bị hợp với phái mình."]
    : [`Ta có sẵn trọn bộ trang bị cho đệ tử ${school}, đã khảm bảo thạch, kèm thú cưỡi và thời trang.`,
      "Mỗi nhân vật chỉ nhận một lần. Ô nào đang mặc đồ thì món mới nằm trong Tay nải."];

  async function receive() {
    setWaiting(true);
    const result = await take();
    setWaiting(false);
    setAnswer(result.message ?? (result.ok ? "Đã nhận bộ trang bị." : "Chưa nhận được. Hãy thử lại."));
  }

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title={STARTER_NPC.name} className="ld-van-vuong-dialog" onClose={onClose} draggable>
      <div className="ld-equip-npc-content">
        {lines.map(line => <p key={line} className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={line} /></p>)}
        {school && !taken && <nav className="ld-equip-npc-menu" aria-label="Nhận trang bị">
          <button type="button" disabled={waiting} onClick={() => void receive()}>
            <BitmapText className="ld-equip-npc-text" value="Nhận trọn bộ trang bị" />
          </button>
        </nav>}
      </div>
      <footer className="ld-equip-npc-actions">
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}
