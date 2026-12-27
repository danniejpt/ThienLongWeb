import { useState, type ReactNode } from "react";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { materialCount, STAT_LABELS, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { Money } from "./money";
import { NpcMenuWindow } from "./npc-menu-window";
import "./token-dialog.css";

/** The window and small parts shared by the NPCs who improve equipment. */

export type UpgradeTabProps<Item> = { state: EquipmentState; item: Item; busy: boolean; run: (intent: EquipmentIntent) => void };

const icon = (name: string) => `/assets/lac-duong-local/equipment-icons/${name}.png`;
const num = new Intl.NumberFormat("vi-VN");
export const fmt = (value: number) => num.format(value);
export const statText = (stat: string, value: number) => `${STAT_LABELS[stat]} +${fmt(value)}${stat.endsWith("Percent") ? "%" : ""}`;

export function Icon({ name, size = 32 }: { name: string; size?: number }) {
  return <img className="ld-token-icon" src={icon(name)} alt="" width={size} height={size} draggable={false} />;
}

export function Stars({ count, max }: { count: number; max: number }) {
  return <span className="ld-token-stars" role="img" aria-label={`${count} sao`}>
    {Array.from({ length: max }, (_, index) => <i key={index} data-lit={index < count} />)}
  </span>;
}

export const Fee = ({ children }: { children: ReactNode }) => <p className="ld-token-fee">Phí: {children}</p>;

export function Choices<T extends string | number>({ label, options, value, onChoose }: {
  label: string; options: readonly { value: T; label: string }[]; value: T; onChoose: (value: T) => void;
}) {
  return <div className="ld-token-choices" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChoose(option.value)}>{option.label}</button>)}
  </div>;
}

/** Shows how much of a material an action needs. Buys whatever is missing when the shop sells it. */
export function Material({ state, material: { itemId, name, icon: image, price, source = "Rơi từ boss và sự kiện" }, need, busy, run }: Pick<UpgradeTabProps<unknown>, "state" | "busy" | "run"> & {
  material: { itemId: number; name: string; icon: string; price?: number; source?: string }; need: number;
}) {
  const have = materialCount(state, { itemId });
  const missing = Math.max(0, need - have);
  return <p className="ld-token-material">
    <Icon name={image} size={24} />
    <span data-short={missing > 0 || undefined}>{name}: {fmt(have)}/{fmt(need)}</span>
    {missing > 0 && (price === undefined ? <small className="ld-token-dim">{source}</small>
      : <button type="button" disabled={busy || state.wallet.knb < missing * price}
        onClick={() => run({ type: "purchase", offerId: `knb-${itemId}`, quantity: missing })}>
        Mua {fmt(missing)} ({fmt(missing * price)} KNB)
      </button>)}
  </p>;
}

export function UpgradeDialog<Item extends EquipmentItem, Tab extends string>({ npc, subject, state, send, onClose, items, optionLabel, summary, tabs, panels, empty }: {
  npc: string;
  /** What the window improves, for labels. */
  subject: string;
  state: EquipmentState;
  send: (intent: EquipmentIntent) => Promise<ActionResult>;
  onClose: () => void;
  items: readonly Item[];
  optionLabel: (item: Item) => string;
  summary: (item: Item, name: ReactNode) => ReactNode;
  tabs: readonly { id: Tab; label: string }[];
  panels: Readonly<Record<Tab, (props: UpgradeTabProps<Item>) => ReactNode>>;
  empty: (busy: boolean, run: (intent: EquipmentIntent) => void) => ReactNode;
}) {
  const [picked, setTab] = useState(tabs[0].id);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string }>();
  const [chosen, setChosen] = useState<string>();
  const item = items.find(entry => entry.id === chosen) ?? items[0];
  // Another item can have fewer tabs.
  const tab = tabs.some(({ id }) => id === picked) ? picked : tabs[0].id;
  const Panel: (props: UpgradeTabProps<Item>) => ReactNode = panels[tab];

  async function perform(intent: EquipmentIntent) {
    setBusy(true);
    const result = await send(intent);
    setBusy(false);
    setAnswer({ ok: result.ok, text: result.message ?? (result.ok ? "Đã xong." : "Chưa thực hiện được. Hãy thử lại.") });
  }
  const run = (intent: EquipmentIntent) => void perform(intent);

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title={npc} className="ld-token-dialog" onClose={onClose} draggable>
      <div className="ld-token-body">
        <p className="ld-token-wallet"><span>KNB: {fmt(state.wallet.knb)}</span><Money copper={state.wallet.gold} /></p>
        {item ? <>
          <div className="ld-token-summary">
            {summary(item, items.length > 1
              ? <select aria-label={`Chọn ${subject}`} value={item.id} onChange={event => { setChosen(event.target.value); setAnswer(undefined); }}>
                {items.map(entry => <option key={entry.id} value={entry.id}>{optionLabel(entry)}{entry.locked ? " (đang khóa)" : ""}</option>)}
              </select> : undefined)}
          </div>
          <nav className="ld-token-tabs" aria-label={`Chức năng ${subject}`} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
            {tabs.map(({ id, label }) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setAnswer(undefined); }}>{label}</button>)}
          </nav>
          <section className="ld-token-panel" aria-label={tabs.find(({ id }) => id === tab)!.label}>
            <Panel key={item.id + tab} {...{ state, item, busy, run }} />
          </section>
        </> : <section className="ld-token-panel">{empty(busy, run)}</section>}
        <p className="ld-token-answer" role="status" data-ok={answer?.ok}>{answer?.text}</p>
      </div>
    </NpcMenuWindow>
  </div>;
}
