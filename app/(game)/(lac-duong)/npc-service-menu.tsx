import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import "./npc-service-menu.css";

export function NpcServiceMenu({ title, text, choices, onClose, onBack }: {
  title: string;
  text: readonly string[];
  choices?: readonly { label: string; select: () => void }[];
  onClose: () => void;
  onBack?: () => void;
}) {
  return <div className="ld-equipment-layers ld-service-menu-layer" data-equipment-panel>
    <NpcMenuWindow title={title} className="ld-service-menu" onClose={onClose} draggable>
      <div className="ld-equip-npc-content">
        {text.map(line => <p key={line} className="ld-equip-npc-greeting">
          <BitmapWords className="ld-equip-npc-text" value={line} />
        </p>)}
        {choices && <nav className="ld-equip-npc-menu" aria-label={title}>
          {choices.map(({ label, select }) => <button key={label} type="button" onClick={select}>
            <BitmapText className="ld-equip-npc-text" value={label} />
          </button>)}
        </nav>}
      </div>
      <footer className="ld-equip-npc-actions">
        {onBack && <button className="ld-service-menu-back" type="button" onClick={onBack}>
          <BitmapText className="ld-equip-npc-text" value="Quay lại" />
        </button>}
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}
