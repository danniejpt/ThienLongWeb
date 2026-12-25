"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { NPC_PHARMACY_MENU, NPC_PHARMACY_STOCK, NPC_SHOP_MAX_PURCHASE, type NpcMedicine } from "@/lib/npc-pharmacy";
import { Panel, type PanelPlacement } from "./equipment-panels";
import { getBagItemName, type NpcShopBuybackEntry } from "./equipment-state";
import { EquipmentItemIcon, useEquipmentItemHover } from "./equipment-tooltip";
import { BitmapText } from "./hud-font";
import { Money } from "./money";
import { NpcMenuWindow } from "./npc-menu-window";
import ui from "./npc-pharmacy-ui.generated.json";
import "./npc-pharmacy-panel.css";

type PharmacyPanelProps = {
  gold: number;
  jiaozi?: number;
  buyback: readonly NpcShopBuybackEntry[];
  placement: PanelPlacement;
  pending?: boolean;
  sellMode?: boolean;
  onSellModeChange?: (active: boolean) => void;
  onBuy: (itemId: number, quantity: number) => void;
  onBuyback: (saleId: string) => void;
  onClose: () => void;
};

const { labels, shop, bulk, items: slots } = ui;

function rect([left, top, width, height]: readonly number[]): CSSProperties {
  return { left, top, width, height };
}

function BulkMoney({ label, labelRect, fieldRect, moneyRect, exceed, children }: {
  label: string;
  labelRect: readonly number[];
  fieldRect: readonly number[];
  moneyRect: readonly number[];
  exceed?: boolean;
  children: ReactNode;
}) {
  return <>
    <div className="ld-pharmacy-bulk-label" style={rect(labelRect)}>
      <BitmapText className="ld-pharmacy-text" value={label} />
    </div>
    <span aria-hidden="true" className="ld-pharmacy-money-field" style={rect(fieldRect)} />
    <span className="ld-pharmacy-money" style={rect(moneyRect)} data-exceed={exceed || undefined}>{children}</span>
  </>;
}

function BulkBuying({ item, gold, jiaozi, pending, onBuy, onClose }: {
  item: NpcMedicine;
  gold: number;
  jiaozi: number;
  pending: boolean;
  onBuy: (quantity: number) => void;
  onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(String(NPC_SHOP_MAX_PURCHASE));
  const field = useRef<HTMLInputElement>(null);
  const count = Number(quantity);
  const total = item.price * count;
  const [x, y] = ui.bulkFrame.anchor;
  const [width, height] = ui.bulkFrame.size;

  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);

  return <div className="ld-pharmacy-bulk-layer"
    style={{ "--shop-bulk-x": x * 100 + "%", "--shop-bulk-y": y * 100 + "%",
      "--shop-bulk-width": width + "px", "--shop-bulk-height": height + "px" } as CSSProperties}>
    <NpcMenuWindow className="ld-pharmacy-bulk" title={item.name} onClose={onClose} draggable>
      <button className="ld-equip-help" type="button" style={rect(bulk.help)}
        data-ld-tooltip={labels.bulkHint} aria-label={"Trợ giúp " + labels.bulk}
        onClick={() => field.current?.focus()} />
      <form aria-label={labels.bulk} onSubmit={event => {
        event.preventDefault();
        if (count && !pending) onBuy(count);
      }}>
        <BulkMoney label={labels.price} labelRect={bulk.priceLabel} fieldRect={bulk.priceField} moneyRect={bulk.price}>
          <Money copper={item.price} bitmap />
        </BulkMoney>
        <label className="ld-pharmacy-bulk-label" htmlFor="ld-pharmacy-quantity" style={rect(bulk.quantityLabel)}>
          <BitmapText className="ld-pharmacy-text" value={labels.quantity} />
        </label>
        <input ref={field} id="ld-pharmacy-quantity" className="ld-pharmacy-quantity" type="text" inputMode="numeric"
          maxLength={2} value={quantity} autoComplete="off" style={rect(bulk.quantity)}
          onChange={event => {
            const digits = event.currentTarget.value.replace(/\D/g, "");
            setQuantity(digits === "" ? "" : String(Math.min(Number(digits), NPC_SHOP_MAX_PURCHASE)));
          }} />
        <BulkMoney label={labels.total} labelRect={bulk.totalLabel} fieldRect={bulk.totalField} moneyRect={bulk.total} exceed={total > gold}>
          <Money copper={total} bitmap />
        </BulkMoney>
        <BulkMoney label={labels.jiaozi} labelRect={bulk.jiaoziLabel} fieldRect={bulk.jiaoziField} moneyRect={bulk.jiaozi}>
          <Money copper={jiaozi} bitmap currency="jiaozi" />
        </BulkMoney>
        <BulkMoney label={labels.gold} labelRect={bulk.goldLabel} fieldRect={bulk.goldField} moneyRect={bulk.gold}>
          <Money copper={gold} bitmap />
        </BulkMoney>
        <button className="ld-pharmacy-button" data-art="accept" type="submit" style={rect(bulk.accept)} disabled={!count || pending}>
          <BitmapText className="ld-pharmacy-text" value={labels.accept} />
        </button>
        <button className="ld-pharmacy-button" data-art="cancel" type="button" style={rect(bulk.cancel)} onClick={onClose}>
          <BitmapText className="ld-pharmacy-text" value={labels.cancel} />
        </button>
      </form>
    </NpcMenuWindow>
  </div>;
}

export function NpcPharmacyPanel({
  gold, jiaozi = 0, buyback, pending = false, placement, sellMode = false, onSellModeChange,
  onBuy, onBuyback, onClose,
}: PharmacyPanelProps) {
  const hover = useEquipmentItemHover();
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkItem, setBulkItem] = useState<NpcMedicine>();

  function buy(item: NpcMedicine, bulkPurchase: boolean) {
    if (pending) return;
    hover.clear();
    if (bulkPurchase) setBulkItem(item);
    else onBuy(item.id, 1);
  }

  return <>
    <Panel kind="pharmacy" title={NPC_PHARMACY_MENU.name} close={onClose} placement={placement}>
      {slots.map((slot, index) => {
        const item = NPC_PHARMACY_STOCK[index];
        return <Fragment key={index}>
          {item ? <button type="button" className="ld-equip-cell ld-pharmacy-slot"
            style={rect(slot.icon)} data-shop-item={item.id} aria-label={item.name} disabled={pending}
            {...hover.bind("pharmacy-item-" + item.id, { kind: "medicine", itemId: item.id, goldPrice: item.price })}
            onClick={event => buy(item, bulkMode || event.ctrlKey)}
            onContextMenu={event => event.preventDefault()}>
            <EquipmentItemIcon kind="medicine" itemId={item.id} />
          </button> : <span className="ld-pharmacy-slot-empty" style={rect(slot.icon)} aria-hidden="true" />}
          <span className="ld-pharmacy-item-info" style={rect(slot.info)} aria-hidden="true" />
          {item && <>
            <span className="ld-pharmacy-item-name" style={rect(slot.name)} aria-hidden="true">
              <BitmapText className="ld-pharmacy-text" value={item.name} />
            </span>
            <span className="ld-pharmacy-money" style={rect(slot.price)}><Money copper={item.price} bitmap /></span>
          </>}
        </Fragment>;
      })}
      <button className="ld-pharmacy-button" data-art="trade" type="button" style={rect(shop.sell)}
        aria-pressed={sellMode} onClick={() => {
          setBulkMode(false);
          setBulkItem(undefined);
          onSellModeChange?.(!sellMode);
        }} disabled={!onSellModeChange}>
        <BitmapText className="ld-pharmacy-text" value={labels.sell} />
      </button>
      <button className="ld-pharmacy-button" data-art="trade" type="button" style={rect(shop.bulk)}
        aria-pressed={bulkMode} data-ld-tooltip={labels.bulkHint} onClick={() => {
          onSellModeChange?.(false);
          setBulkMode(value => !value);
        }}>
        <BitmapText className="ld-pharmacy-text" value={labels.bulk} />
      </button>
      {ui.buyback.map((position, index) => {
        const sale = buyback[index];
        if (!sale) return <span key={index} className="ld-pharmacy-slot-empty" style={rect(position)} aria-hidden="true" />;
        const { item, price, saleId } = sale;
        return <button key={index} type="button" className="ld-equip-cell ld-pharmacy-slot"
          style={rect(position)} data-buyback-item={saleId} aria-label={"Mua lại " + getBagItemName(item)}
          disabled={pending} {...hover.bind("pharmacy-buyback-" + saleId, { kind: item.kind, itemId: item.itemId, item, goldPrice: price })}
          onClick={() => { hover.clear(); onBuyback(saleId); }}>
          <EquipmentItemIcon kind={item.kind} itemId={item.itemId} />
          {"quantity" in item && item.quantity > 1 && <span className="ld-equip-quantity">{item.quantity}</span>}
        </button>;
      })}
    </Panel>
    {bulkItem && <BulkBuying key={bulkItem.id} item={bulkItem} gold={gold} jiaozi={jiaozi} pending={pending}
      onClose={() => setBulkItem(undefined)} onBuy={quantity => {
        onBuy(bulkItem.id, quantity);
        setBulkItem(undefined);
      }} />}
  </>;
}
