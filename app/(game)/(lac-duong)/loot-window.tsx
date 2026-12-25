"use client";

import { useId, useState } from "react";
import type { HoaDangDrop } from "@/lib/hoa-dang";
import { useDialogWindow } from "./dialog-escape";
import type { PanelPlacement } from "./equipment-panels";
import { describeLootDrop } from "./equipment-state";
import { EquipmentItemIcon, useEquipmentItemHover } from "./equipment-tooltip";
import { useEquipmentWindowDrag } from "./equipment-window-drag";
import { BitmapText } from "./hud-font";
import "./loot-window.css";

export type LootWindowProps = {
  items: readonly { id: string; item: HoaDangDrop }[];
  placement: PanelPlacement;
  busy?: boolean;
  message?: string;
  onClose: () => void;
  onTake: (itemId: string) => void;
  onTakeAll: () => void;
};

const SLOTS = 4;

export function LootWindow({ items, placement, busy = false, message, onClose, onTake, onTakeAll }: LootWindowProps) {
  const dialog = useDialogWindow<HTMLElement>(onClose);
  const title = useId();
  const [page, setPage] = useState(0);
  const drag = useEquipmentWindowDrag(dialog, "loot", placement);
  const hover = useEquipmentItemHover();
  const { point, scale } = placement;
  const pages = Math.max(1, Math.ceil(items.length / SLOTS));
  const activePage = Math.min(page, pages - 1);
  const slots = items.slice(activePage * SLOTS, (activePage + 1) * SLOTS);

  return (
    <section ref={dialog} className="ld-loot-window" data-window="loot" role="dialog" aria-labelledby={title} aria-busy={busy}
      style={{ left: point.x, top: point.y, transform: scale === 1 ? undefined : `scale(${scale})` }}>
      <header className="ld-loot-titlebar" {...drag}>
        <button className="ld-loot-help" type="button" aria-label="Trợ giúp nhặt vật phẩm" disabled />
        <h2 id={title}>Vật phẩm</h2>
        <button className="ld-loot-close" type="button" aria-label="Đóng Vật phẩm" onClick={onClose} />
      </header>
      <button className="ld-loot-action ld-loot-collect" type="button" disabled={busy || items.length === 0}
        onClick={() => { hover.clear(); onTakeAll(); }}><BitmapText className="ld-loot-action-label" value="Nhặt hết" /></button>
      <ul className="ld-loot-items">
        {Array.from({ length: SLOTS }, (_, index) => {
          const slot = slots[index];
          if (!slot) return <li className="ld-loot-empty-slot" key={`slot-${index}`} aria-hidden="true" />;
          const { id, item } = slot;
          const { quantity, itemId } = item;
          const { denomination, equipment, kind, name } = describeLootDrop(item, id);
          const label = quantity > 1 ? `${name}, số lượng ${quantity}` : name;
          const tooltip = hover.bindIcon(`loot-${id}`, { kind, itemId, denomination, item: equipment });
          return <li key={id}>
            <button className="ld-loot-item" type="button" disabled={busy}
              aria-label={`Nhặt ${label}`}
              {...tooltip.button}
              onClick={() => { hover.clear(); onTake(id); }}>
              <span className="ld-loot-icon" {...tooltip.icon}>
                <EquipmentItemIcon kind={kind} itemId={itemId} />
                {quantity > 1 && <span className="ld-loot-quantity">{quantity}</span>}
              </span>
              <span className="ld-loot-item-name">{name}</span>
            </button>
          </li>;
        })}
      </ul>
      <footer className="ld-loot-footer">
        {pages > 1 && <nav aria-label="Trang vật phẩm">
          <button className="ld-loot-action" type="button" disabled={activePage === 0}
            onClick={() => setPage(activePage - 1)}>Trước</button>
          <span>{activePage + 1}/{pages}</span>
          <button className="ld-loot-action" type="button" disabled={activePage + 1 === pages}
            onClick={() => setPage(activePage + 1)}>Sau</button>
        </nav>}
      </footer>
      {message && <p className="ld-loot-status" role="status">{message}</p>}
    </section>
  );
}
