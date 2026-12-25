import type { CSSProperties, DragEvent } from "react";
import gemComposeClient from "./gem-compose-client.json";
import { EquipmentItemIcon, useEquipmentItemHover } from "./equipment-tooltip";
import { gemComposeOdds, gemComposeRecipe, getBagItemName, type StackItem } from "./equipment-state";
import { BitmapText } from "./hud-font";
import "./gem-compose.css";

const ASSETS = "/assets/lac-duong-local/gem-compose/";
const { texts, controls } = gemComposeClient;
export const GEM_COMPOSE_SLOTS = ["gem1", "gem2", "gem3", "gem4", "gem5"] as const;
export type GemComposeSlot = number | "charm";

export function gemComposeRect(control: keyof typeof controls): CSSProperties {
  const [left, top, width, height] = controls[control];
  return { position: "absolute", left, top, width, height };
}

const COINS = [
  { icon: "gold", unit: "vàng", value: 10_000 },
  { icon: "silver", unit: "bạc", value: 100 },
  { icon: "copper", unit: "đồng", value: 1 },
] as const;

function ComposeMoney({ control, value }: { control: "fee" | "jiaozi" | "gold"; value: number }) {
  const iconSet = control === "gold" ? "gold" : "jiaozi";
  return (
    <>
      <div className="ld-compose-label" style={gemComposeRect(`${control}Label`)}>
        <BitmapText value={texts[`${control}Label`]} className="ld-compose-text" />
      </div>
      <div className="ld-equip-money ld-compose-money" style={gemComposeRect(control)}>
        {COINS.map(({ icon, unit, value: divisor }, index) => {
          const units = Math.floor(value / divisor);
          return <span key={icon} className="ld-equip-coin">
            <BitmapText value={String(index === 0 ? units : units % 100)} className="ld-compose-text" />
            <img src={ASSETS + iconSet + "-" + icon + ".png"} alt={unit} width={16} height={16} />
          </span>;
        })}
      </div>
    </>
  );
}

function ComposeInfo() {
  const [intro, minimum] = texts.info.split("#G");
  return (
    <div className="ld-compose-info" style={gemComposeRect("info")}>
      <span className="ld-equip-sr-only">{intro + minimum}</span>
      <span className="ld-compose-info-words" aria-hidden="true">
        {[intro.trimEnd(), minimum].flatMap((line, index) => line.split(" ").map((word, pos) => (
          <BitmapText key={`${index}-${pos}`} value={word + " "}
            className={index === 1 ? "ld-compose-word ld-compose-minimum" : "ld-compose-word"} />
        )))}
      </span>
    </div>
  );
}

export function GemComposePanel({ stones, charm, jiaozi, gold, waiting, onDragOver, onDrop, onRemove, onSubmit, onCancel }: {
  stones: readonly (StackItem | undefined)[];
  charm?: StackItem;
  jiaozi: number;
  gold: number;
  waiting: boolean;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void;
  onDrop: (event: DragEvent<HTMLButtonElement>, slot: GemComposeSlot) => void;
  onRemove: (slot: GemComposeSlot) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const hover = useEquipmentItemHover();
  const selected = stones.filter(stone => stone !== undefined);
  const recipe = selected[0] && gemComposeRecipe(selected[0].itemId);
  const odds = gemComposeOdds(selected.length, charm !== undefined);
  const rate = texts.rate.replace(/^#c[\da-f]{6}/i, "");
  const message = recipe ? rate + ": " + (odds === undefined ? texts.invalidCount : `${odds}%`) : rate;

  function itemSlot(control: typeof GEM_COMPOSE_SLOTS[number] | "charm", slot: GemComposeSlot, item?: StackItem) {
    const label = slot === "charm" ? texts.charmLabel : texts.gemLabel + " " + (slot + 1);
    const key = item && `compose-${control}-${item.id}`;
    return (
      <button key={control} type="button" className="ld-compose-slot" style={gemComposeRect(control)}
        aria-label={item ? label + " " + getBagItemName(item) : label}
        {...(item && key && hover.bind<HTMLButtonElement>(key, { kind: item.kind, itemId: item.itemId, item }))}
        onDragOver={waiting ? undefined : onDragOver}
        onDrop={event => { if (!waiting) onDrop(event, slot); }}
        onContextMenu={event => {
          event.preventDefault();
          if (!waiting && item) {
            hover.clear();
            onRemove(slot);
          }
        }}
        onClick={() => {
          if (!waiting && item) {
            hover.clear();
            onRemove(slot);
          }
        }}>
        {item && <EquipmentItemIcon kind={item.kind} itemId={item.itemId} />}
      </button>
    );
  }

  return (
    <form onSubmit={event => { event.preventDefault(); onSubmit(); }}>
      <ComposeInfo />
      <div className="ld-compose-rate" style={gemComposeRect("rate")} role="status">
        <BitmapText value={message} className="ld-compose-text" />
      </div>
      <div className="ld-compose-label ld-compose-gem-label" style={gemComposeRect("gemLabel")}>
        <BitmapText value={texts.gemLabel} className="ld-compose-text" />
      </div>
      {GEM_COMPOSE_SLOTS.map((name, index) => itemSlot(name, index, stones[index]))}
      <div className="ld-compose-label" style={gemComposeRect("charmLabel")}>
        <BitmapText value={texts.charmLabel} className="ld-compose-text" />
      </div>
      {itemSlot("charm", "charm", charm)}
      {/* The client layout places both widgets in the same row. Show the fee there while a recipe is selected. */}
      {recipe ? <ComposeMoney control="fee" value={recipe.fee} /> : <ComposeMoney control="jiaozi" value={jiaozi} />}
      <ComposeMoney control="gold" value={gold} />
      <span className="ld-compose-footer" style={gemComposeRect("footer")} aria-hidden="true" />
      <button type="submit" className="ld-compose-submit" style={gemComposeRect("submit")} disabled={waiting || odds === undefined}>
        <BitmapText value={texts.submit} className="ld-compose-text" />
      </button>
      <button type="button" className="ld-compose-cancel" style={gemComposeRect("cancel")} onClick={onCancel}>
        <BitmapText value={texts.cancel} className="ld-compose-text" />
      </button>
    </form>
  );
}
