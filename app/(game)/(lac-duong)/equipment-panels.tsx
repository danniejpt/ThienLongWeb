"use client";

import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { CharacterPreview } from "./character-preview";
import { useDialogWindow, useEscapeDismiss } from "./dialog-escape";
import { equipmentAppearance } from "./equipment-appearance";
import { NATIVE_PRIMARY_STAT_TOOLTIPS } from "./native-tooltip";
import { BitmapText } from "./hud-font";
import type { CombatState } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS, recoveryCooldownKey } from "@/lib/lac-duong-combat/recovery-items";
import { RECOVERY_ITEM_MIME } from "@/lib/lac-duong-combat/shortcuts";
import { PET_SHOP_ITEMS } from "@/lib/lac-duong-pets/catalog";
import { medicineCooldownKey, npcMedicine } from "@/lib/npc-pharmacy";
import { EquipmentItemIcon as ItemIcon, ShopAppearanceDescription, useEquipmentItemHover } from "./equipment-tooltip";
import gemComposeClient from "./gem-compose-client.json";
import { GEM_COMPOSE_SLOTS, GemComposePanel, gemComposeRect, type GemComposeSlot } from "./gem-compose-panel";
import type { GraphicsQuality } from "./graphics-settings";
import { Money } from "./money";
import { SlotCooldown } from "./native-action";
import { RepeatButton } from "./repeat-button";
import { useEquipmentWindowDrag } from "./equipment-window-drag";
import {
  EQUIPMENT_WINDOW_POSITION_KEY, layoutEquipmentWindows,
  getEquipmentWindowGeometry, parseEquipmentWindowPositions, type EquipmentWindowKind, type EquipmentWindowMode,
  type EquipmentWindowPositions, type WindowPoint, type WindowViewport,
} from "./equipment-window-layout";
import {
  EQUIP_SLOTS, EQUIPMENT_TEMPLATES, GEM_FAMILIES, GEM_ITEMS, MATERIAL_ITEMS, SHOP_OFFERS, STAT_LABELS,
  canEquipGem, gemComposeRecipe, getBagItemName, getSocketFee, isGemComposeCharm, npcShopSellPrice, purchaseLimit, PRIMARY_STATS, type PrimaryAllocation, type Stats,
  type BagItem, type BagTab, type EquipmentAction, type EquipmentItem, type EquipmentState, type StackItem,
} from "./equipment-state";
import { MOUNT_SLOT, OUTFIT_SLOT, WEAPON_SKIN_SLOT } from "./shop-appearance";
import { TOKEN_SLOT } from "@/lib/lac-duong-combat/command-token";
import { TATTOO_SLOT } from "@/lib/lac-duong-combat/dragon-tattoo";
import { SOUL_SLOT } from "@/lib/lac-duong-combat/martial-soul";
import { HIDDEN_WEAPON_SLOT } from "@/lib/lac-duong-combat/hidden-weapon";
import { isHoaDangItem } from "@/lib/hoa-dang";
import "./equipment-panels.css";
import "./equipment-appearance-slots.css";

export type EquipmentWindow = EquipmentWindowKind;
export { Money } from "./money";
export type GemMode = EquipmentWindowMode;
export type GemWindow = {
  mode: GemMode;
  itemId?: string;
  gemId?: string;
  materialId?: string;
  socket?: number;
  gemIds?: readonly (string | null)[];
};
export type EquipmentWindows = Partial<Record<Exclude<EquipmentWindow, "gem">, boolean>> & { gem?: GemWindow | false };
export type PendingDiscard = {
  itemId: string;
  name: string;
  quantity: number;
  revision: number;
};

type Props = {
  state: EquipmentState;
  characterStats: Stats;
  windows: EquipmentWindows;
  openingOrder: readonly EquipmentWindow[];
  onClose: (window: EquipmentWindow) => void;
  onGemChange: (previous: GemWindow, changes: Partial<GemWindow>) => void;
  onMessage: (message: string) => void;
  discard: PendingDiscard | null;
  onDiscardClose: (discard: PendingDiscard) => void;
  onUseVoucher: (itemId: string) => void;
  act: (action: EquipmentAction) => Promise<boolean>;
  characterVisual?: ReactNode;
  graphicsQuality?: GraphicsQuality;
  renderSkills?: (placement: PanelPlacement) => ReactNode;
  renderLoot?: (placement: PanelPlacement) => ReactNode;
  renderPharmacy?: (placement: PanelPlacement) => ReactNode;
  onSellItem?: (itemId: string) => void;
  pharmacySellMode?: boolean;
  cooldownState: Pick<CombatState, "now" | "cooldowns">;
};

export type PanelPlacement = {
  point: WindowPoint;
  viewport: WindowViewport;
  scale: number;
  remember: (point: WindowPoint) => void;
};
type PanelProps = Pick<Props, "state" | "act"> & { close: () => void; placement: PanelPlacement };
type Offer = (typeof SHOP_OFFERS)[number];
type ShopCategory = Offer["kind"] | "artifact" | NonNullable<Offer["category"]>;
type ItemDrag = { tab: BagTab; index: number; itemId: string };

const BAG_TABS: { id: BagTab; label: string; caption: string }[] = [
  { id: "items", label: "Đạo cụ", caption: "ĐC" },
  { id: "materials", label: "Nguyên liệu", caption: "NL" },
  { id: "quest", label: "Nhiệm vụ", caption: "NV" },
];
const SHOP_CATEGORIES: { id: ShopCategory; label: string }[] = [
  { id: "equipment", label: "Trang bị 8x" },
  { id: "artifact", label: "Thần khí" },
  { id: "outfit", label: "Thời trang" },
  { id: "mount", label: "Thú cưỡi" },
  { id: "weaponSkin", label: "Huyễn sắc" },
  { id: "gem", label: "Bảo thạch" },
  { id: "material", label: "Phù khảm/tháo" },
  { id: "token", label: "Lệnh bài" },
  { id: "hiddenWeapon", label: "Ám khí" },
  { id: "tattoo", label: "Long văn" },
  { id: "refine", label: "Giám định, cường hóa" },
  { id: "engraving", label: "Điêu văn" },
  { id: "soul", label: "Võ hồn" },
  { id: "provision", label: "Món ăn, dược phẩm" },
  { id: "petEgg", label: "Trứng Trân Thú" },
  { id: "petSkill", label: "Kỹ năng Trân Thú" },
  { id: "petChest", label: "Trân Thú Bách Bảo Rương" },
];
const SHOP_EQUIPMENT_TYPES = EQUIP_SLOTS.filter(slot => ![0, 11, 13, OUTFIT_SLOT, MOUNT_SLOT, WEAPON_SKIN_SLOT, TOKEN_SLOT, HIDDEN_WEAPON_SLOT, TATTOO_SLOT, SOUL_SLOT].includes(slot.id))
  .map(slot => ({ id: slot.id, name: slot.name.replace(/ [12]$/, "") }));
const SHOP_PAGE_SIZE = 20;
const ITEM_DRAG = "application/x-lac-duong-item";
const PANEL_HELP: Record<Exclude<EquipmentWindow, "loot">, string> = {
  bag: "Alt+A mở Tay nải. Nhấp phải để mặc đồ hoặc dùng thuốc. Kéo bình hồi lên thanh công cụ nhanh để gán phím.",
  character: "Alt+C mở Nhân vật. Kéo trang bị từ Tay nải vào khe hoặc nhấp chuột phải để tháo.",
  shop: "Chọn mặt hàng để xem giá và duyệt mua bằng KNB.",
  pharmacy: "Nhấp phải vật phẩm trong Tay nải để bán. Chọn vật phẩm ở hàng Mua lại để lấy lại món đã bán.",
  gem: "Nhấp phải vật phẩm trong Tay nải, kéo thả hoặc bấm ô để chọn. Mỗi họ ngọc dùng một lần trên món đồ, áp dụng cho cả bốn lỗ.",
  skills: "Chọn tâm pháp để xem chiêu thức. Kéo chiêu thức vào một ô phím tắt trên thanh thao tác.",
};
const num = new Intl.NumberFormat("vi-VN");
const fmt = (n: number) => num.format(n);
const GEM_NPC_GREETING = "    Ngươi có thể đem mấy viên Bảo Thạch giống nhau hợp thành 1 viên Bảo Thạch cao hơn 1 cấp, đem nguyên liệu của mấy viên cấp thấp hợp thành 1 nguyên liệu cao hơn 1 cấp, cũng có thể khoan lỗ khảm Bảo Thạch lên trang bị, cũng có thể gỡ bỏ Bảo Thạch";
const EMPTY_COMPOSE_SLOTS: readonly null[] = GEM_COMPOSE_SLOTS.map(() => null);
const COMPOSE_TITLE = gemComposeClient.texts.title.replace(/^#g[\da-f]{6}/i, "");

const GEM_SHOP: ReadonlySet<string> = new Set(["gem", "material", "token", "hiddenWeapon", "tattoo", "refine", "engraving", "soul", "provision"]);
const COMBAT_STATS = [
  "externalAttack", "internalAttack", "externalDefense", "internalDefense",
  "accuracy", "evasion", "criticalAttack", "criticalDefense",
];
const ELEMENTS = [
  { name: "Băng", key: "ice" }, { name: "Hỏa", key: "fire" },
  { name: "Huyền", key: "mystic" }, { name: "Độc", key: "poison" },
];

export function Panel({ title, visibleTitle, detail, kind, mode, close, onHelp, placement, children, open = true }: {
  title: string; visibleTitle?: string; detail?: string; kind: Exclude<EquipmentWindow, "loot">; mode?: GemMode;
  close: () => void; onHelp?: () => void; placement: PanelPlacement; children: ReactNode; open?: boolean;
}) {
  const dialog = useDialogWindow<HTMLElement>(close, open);
  const [help, setHelp] = useState(false);
  const drag = useEquipmentWindowDrag(dialog, kind, placement, mode, open);
  const { point } = placement;
  const compose = mode === "compose";

  useEffect(() => {
    if (!open) setHelp(false);
  }, [open]);

  return (
    <section ref={dialog} className="ld-equip-panel" data-window={kind} data-mode={mode}
      role="dialog" aria-label={title} inert={!open}
      style={{ left: point.x, top: point.y,
        visibility: open ? undefined : "hidden",
        width: compose ? gemComposeClient.frame.width : undefined, height: compose ? gemComposeClient.frame.height : undefined,
        transform: placement.scale === 1 ? undefined : `scale(${placement.scale})` }}>
      <header className="ld-equip-header" {...drag}>
        <button className="ld-equip-help" type="button" aria-label={"Trợ giúp " + title}
          style={compose ? gemComposeRect("help") : undefined}
          aria-expanded={onHelp ? undefined : help} onClick={onHelp ?? (() => setHelp(open => !open))}>?</button>
        <h2 style={compose ? gemComposeRect("title") : undefined}>{kind === "character" || kind === "shop" || kind === "pharmacy" || (kind === "gem" && mode === "menu")
          ? visibleTitle ?? title
          : <BitmapText className="ld-equip-title-text" value={visibleTitle ?? title} />}</h2>
        {detail && <span className="ld-equip-sr-only">{detail}</span>}
        <button className="ld-equip-close" type="button" onClick={close} aria-label={"Đóng " + title}
          style={compose ? gemComposeRect("close") : undefined}>×</button>
      </header>
      {children}
      {help && <p className="ld-equip-help-popover" role="status">{PANEL_HELP[kind]}</p>}
    </section>
  );
}

function dragItem(event: DragEvent, item: ItemDrag, recoveryId?: number) {
  event.dataTransfer.effectAllowed = recoveryId === undefined ? "move" : "copyMove";
  event.dataTransfer.setData(ITEM_DRAG, JSON.stringify(item));
  if (recoveryId !== undefined) event.dataTransfer.setData(RECOVERY_ITEM_MIME, String(recoveryId));
}

export function draggedBagItem(event: DragEvent): ItemDrag | null {
  try {
    const value = JSON.parse(event.dataTransfer.getData(ITEM_DRAG)) as ItemDrag;
    if (!BAG_TABS.some(tab => tab.id === value?.tab) || !Number.isInteger(value.index) || typeof value.itemId !== "string") return null;
    return value;
  } catch {
    return null;
  }
}

export function acceptBagItemDrag(event: DragEvent) {
  if (!event.dataTransfer.types.includes(ITEM_DRAG)) return false;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  return true;
}

function SocketRow({ item, onSelect, selected, disabled }: {
  item?: EquipmentItem; onSelect?: (index: number) => void; selected?: number; disabled?: (index: number) => boolean;
}) {
  const hover = useEquipmentItemHover();
  return (
    <div className="ld-equip-sockets" aria-label="Bốn lỗ bảo thạch">
      {(item?.sockets ?? [null, null, null, null]).map((id, index) => {
        const gem = id === null ? undefined : GEM_ITEMS.get(id);
        const label = "Lỗ " + (index + 1) + (gem ? " · " + gem.name : " · Trống");
        const content = gem && <ItemIcon kind="gem" itemId={gem.itemId} />;
        const key = `socket-${item?.id ?? "empty"}-${index}`;
        return onSelect
          ? <button type="button" key={index} onClick={() => onSelect(index)} aria-pressed={selected === index}
            disabled={disabled?.(index)} aria-label={label}
            {...(gem && hover.bind<HTMLButtonElement>(key, { kind: "gem", itemId: gem.itemId }))}>{content}</button>
          : <span key={index} aria-label={label}
            {...(gem && hover.bind<HTMLSpanElement>(key, { kind: "gem", itemId: gem.itemId }))}>{content}</span>;
      })}
    </div>
  );
}

function Wallet({ wallet }: { wallet: EquipmentState["wallet"] }) {
  return (
    <dl className="ld-equip-wallet">
      <div data-currency="gold"><dt className="ld-equip-sr-only">Tiền</dt><dd><Money copper={wallet.gold} /></dd></div>
      <div data-currency="knb"><dt>KNB</dt><dd>{fmt(wallet.knb)}</dd></div>
    </dl>
  );
}

function BagPanel({
  state, act, close, placement, selectGemItem, reserved, cooldownState, pickGemsOnClick, canReuseGemStack,
  onUseVoucher, onSellItem, pharmacySellMode,
}: PanelProps & Pick<Props, "cooldownState" | "onUseVoucher" | "onSellItem" | "pharmacySellMode"> & {
  selectGemItem?: (item: BagItem) => void; reserved: ReadonlySet<string>;
  pickGemsOnClick?: boolean;
  canReuseGemStack?: (item: BagItem) => boolean;
}) {
  const hover = useEquipmentItemHover();
  const [tab, setTab] = useState<BagTab>("items");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [splitCount, setSplitCount] = useState("1");
  const slots = state.bag[tab];
  const selected = slots.find(item => item?.id === selectedId);
  const used = slots.filter(Boolean).length;
  const stackSize = selected && selected.kind !== "equipment" ? selected.quantity : 1;
  const isReserved = (item: BagItem | null | undefined) => !!item && reserved.has(item.id);
  const selectionReserved = isReserved(selected);
  const usableLoot = selected?.kind === "loot" &&
    (isHoaDangItem(selected.itemId) || PET_SHOP_ITEMS.has(selected.itemId));
  function switchTab(value: BagTab) {
    setTab(value);
    setSelectedId(null);
    setSplitting(false);
  }

  async function useItem(item: BagItem | null) {
    if (!item || isReserved(item)) return;
    hover.clear();
    if (item.kind === "recovery") await act({ type: "useRecovery", itemId: item.id });
    else if (item.kind === "medicine") await act({ type: "useMedicine", itemId: item.id });
    else if (item.kind === "voucher" && !item.locked) onUseVoucher(item.id);
    else if (item.kind === "loot" && (isHoaDangItem(item.itemId) || PET_SHOP_ITEMS.has(item.itemId))) {
      await act({ type: "useLoot", itemId: item.id });
    }
    else if (item.kind === "equipment" && item.unidentified) await act({ type: "refineIdentify", itemId: item.id });
    else if (item.kind === "equipment" && await act({ type: "equip", itemId: item.id })) setSelectedId(null);
  }

  function putInSlot(event: DragEvent, index: number) {
    event.preventDefault();
    const value = draggedBagItem(event);
    if (value?.tab === tab && slots[value.index]?.id === value.itemId && value.index !== index &&
        !isReserved(slots[value.index]) && !isReserved(slots[index])) {
      void act({ type: "move", tab, from: value.index, to: index });
    }
  }

  return (
    <Panel title="Tay nải" detail={used + " / " + slots.length + " ô"} kind="bag" close={close} placement={placement}>
      <div className="ld-equip-bag-tabs ld-equip-tabs" aria-label="Ngăn tay nải">
        {BAG_TABS.map(entry => <button key={entry.id} type="button" onClick={() => switchTab(entry.id)}
          aria-pressed={entry.id === tab} aria-label={entry.label} data-ld-tooltip={entry.label}>{entry.caption}</button>)}
      </div>
      <div className="ld-equip-bag-grid" aria-label="Ô vật phẩm">
        {slots.map((item, index) => {
          const name = item ? getBagItemName(item) : undefined;
          const busy = isReserved(item);
          const canPick = !busy || (item !== null && canReuseGemStack?.(item) === true);
          const recovery = item?.kind === "recovery" ? RECOVERY_ITEMS.get(item.itemId) : undefined;
          const medicine = item?.kind === "medicine" ? npcMedicine(item.itemId) : undefined;
          const cooldownKey = recovery ? recoveryCooldownKey(recovery) : medicine && medicineCooldownKey(medicine);
          const endsAt = cooldownKey ? cooldownState.cooldowns[cooldownKey] ?? 0 : 0;
          const salePrice = onSellItem && item ? npcShopSellPrice(item) || undefined : undefined;
          return (
            <button className="ld-equip-cell" type="button" key={index} disabled={!canPick}
              data-service-locked={busy || undefined} data-item-draggable={Boolean(item && !item.locked && canPick)}
              aria-label={name ? name + " · Ô " + (index + 1) : "Ô trống " + (index + 1)}
              aria-description={busy ? "Đang được giữ trong bảng bảo thạch" : undefined}
              aria-pressed={Boolean(item && item.id === selectedId)}
              {...(item && hover.bind<HTMLButtonElement>(`bag-${item.id}`, { kind: item.kind, itemId: item.itemId, item, salePrice }))}
              onClick={() => {
                if (item && onSellItem && pharmacySellMode) {
                  hover.clear();
                  onSellItem(item.id);
                  return;
                }
                setSelectedId(item?.id ?? null);
                setSplitting(false);
                if (pickGemsOnClick && item && (item.kind === "gem" || isGemComposeCharm(item))) selectGemItem?.(item);
              }}
              onContextMenu={event => {
                event.preventDefault();
                if (!item || !canPick) return;
                if (onSellItem) {
                  hover.clear();
                  onSellItem(item.id);
                }
                else if (item.kind === "recovery" || item.kind === "medicine" || item.kind === "voucher") void useItem(item);
                else if (selectGemItem) selectGemItem(item);
                else if (item.kind === "loot" && (item.denomination !== undefined || isHoaDangItem(item.itemId))) {
                  hover.clear();
                  void act({ type: "useLoot", itemId: item.id });
                }
                else void useItem(item);
              }}
              onDragStart={event => {
                hover.clear();
                if (item && !item.locked && canPick) {
                  dragItem(event, { tab, index, itemId: item.id }, item.kind === "recovery" ? item.itemId : undefined);
                }
                else event.preventDefault();
              }}
              onDragOver={busy ? undefined : acceptBagItemDrag} onDrop={event => putInSlot(event, index)}>
              {item && <><ItemIcon kind={item.kind} itemId={item.itemId} />
                {item.kind === "loot" && item.remaining !== undefined ? <span className="ld-equip-quantity">{item.remaining}</span>
                  : item.kind !== "equipment" && item.quantity > 1 && <span className="ld-equip-quantity">{item.quantity}</span>}
                {(item.locked || item.bound) && <span className="ld-equip-lock" aria-hidden="true">{item.locked ? "▣" : "◈"}</span>}
              </>}
              {cooldownKey && <SlotCooldown remaining={endsAt - cooldownState.now} />}
            </button>
          );
        })}
      </div>
      <div className="ld-equip-bag-tools" aria-label="Thao tác tay nải">
        <button type="button" onClick={() => void useItem(selected ?? null)}
          disabled={(selected?.kind !== "equipment" && selected?.kind !== "recovery" && selected?.kind !== "medicine" && selected?.kind !== "voucher" && !usableLoot) ||
            selected?.locked || selectionReserved}>
          {selected?.kind === "recovery" || selected?.kind === "medicine" || selected?.kind === "voucher" || usableLoot ? "Dùng" : selected?.kind === "equipment" && selected.unidentified ? "Giám định" : "Mặc"}
        </button>
        <button type="button" onClick={() => void act({ type: "sort", tab })}
          disabled={used < 2 || slots.some(isReserved)}>Xếp</button>
        <button type="button" onClick={() => { if (selected && !selectionReserved) void act({ type: "toggleLock", itemId: selected.id }); }}
          disabled={!selected || selectionReserved}>{selected?.locked ? "Mở khóa" : "Khóa"}</button>
        <button type="button" onClick={() => { setSplitCount("1"); setSplitting(value => !value); }}
          disabled={stackSize < 2 || selected?.locked || selectionReserved}>Chia</button>
      </div>
      {splitting && selected && stackSize > 1 && !selected.locked && !selectionReserved && <form className="ld-equip-split" onSubmit={async event => {
        event.preventDefault();
        if (await act({ type: "split", itemId: selected.id, quantity: Number(splitCount) })) setSplitting(false);
      }}>
        <label>Số lượng tách <input type="number" min="1" max={stackSize - 1} value={splitCount}
          onChange={event => setSplitCount(event.target.value)} required /></label>
        <button type="submit">Tách</button>
      </form>}
      <Wallet wallet={state.wallet} />
    </Panel>
  );
}

function normalizeSearch(value: string) {
  return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/\p{Diacritic}/gu, "").replaceAll("đ", "d");
}

function isArtifact(itemId: number) {
  return EQUIPMENT_TEMPLATES.get(itemId)?.artifact === true;
}

function WrappedBitmapText({ value, className }: { value: string; className: string }) {
  return value.split(/( +)/).map((part, index) => part &&
    <BitmapText key={index} className={className} value={part} />);
}

function ShopPanel({ state, act, close, placement }: PanelProps) {
  const hover = useEquipmentItemHover();
  const [kind, setKind] = useState<ShopCategory>("equipment");
  const [search, setSearch] = useState("");
  const [family, setFamily] = useState("");
  const [point, setPoint] = useState("");
  const [page, setPage] = useState(0);
  const [offerId, setOfferId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [direct, setDirect] = useState(false);
  const avail = useMemo(() => {
    const query = normalizeSearch(search);
    return SHOP_OFFERS.filter(offer => {
      const category = offer.category ?? (offer.kind === "equipment" && isArtifact(offer.itemId) ? "artifact"
        : offer.kind === "loot" ? "recovery" : offer.kind);
      if (category !== kind) return false;
      if (query && !normalizeSearch(offer.name).includes(query)) return false;
      if (kind === "equipment" && point) return EQUIPMENT_TEMPLATES.get(offer.itemId)?.equipPoint === Number(point);
      if (kind === "gem" && family) return GEM_ITEMS.get(offer.itemId)?.family === family;
      return true;
    });
  }, [kind, search, family, point]);
  const pageCount = Math.max(1, Math.ceil(avail.length / SHOP_PAGE_SIZE));
  const displayPage = Math.min(page, pageCount - 1);
  const visible = avail.slice(displayPage * SHOP_PAGE_SIZE, (displayPage + 1) * SHOP_PAGE_SIZE);
  const selected = visible.find(offer => offer.id === offerId);
  const count = selected?.kind === "equipment" ? 1 : Number(quantity);
  const purchase = useEscapeDismiss<HTMLFormElement>(cancelPurchase, !!selected);

  function cancelPurchase() {
    setOfferId(null);
  }

  function changeCategory(nextKind: ShopCategory) {
    setKind(nextKind);
    setSearch("");
    setFamily("");
    setPoint("");
    setPage(0);
    setOfferId(null);
    setQuantity("1");
  }

  const gemShop = GEM_SHOP.has(kind);
  const recoveryShop = kind === "recovery";
  const petShop = kind === "petEgg" || kind === "petSkill" || kind === "petChest";
  const shopCategories = SHOP_CATEGORIES.filter(({ id }) => {
    if (petShop) return id === "petEgg" || id === "petSkill" || id === "petChest";
    if (gemShop) return GEM_SHOP.has(id);
    return id !== "petEgg" && id !== "petSkill" && id !== "petChest" && !GEM_SHOP.has(id);
  });

  function chooseOffer(offer: Offer) {
    if (direct) {
      void act({ type: "purchase", offerId: offer.id });
    } else {
      hover.clear();
      setOfferId(offer.id);
      setQuantity("1");
    }
  }

  return (
    <Panel title="Shop KNB" visibleTitle="Nguyên Bảo Thương Tiệm" kind="shop" close={close} placement={placement}>
      <div className="ld-equip-shop-tab"><BitmapText className="ld-equip-shop-text" value="Thương Tiệm Nguyên Bảo" /></div>
      <div className="ld-equip-shop-category-row" aria-label="Tiệm Nguyên Bảo">
        <button type="button" aria-pressed={!gemShop && !recoveryShop && !petShop} onClick={() => changeCategory("equipment")}>
          <BitmapText className="ld-equip-shop-text" value="Tiệm Trang Bị" />
        </button>
        <button type="button" aria-pressed={gemShop} onClick={() => changeCategory("gem")}>
          <BitmapText className="ld-equip-shop-text" value="Tiệm Bảo Thạch" />
        </button>
        <button type="button" aria-pressed={petShop} onClick={() => changeCategory("petEgg")}>
          <BitmapText className="ld-equip-shop-text" value="Tiệm Trân Thú" />
        </button>
        <button type="button" aria-pressed={recoveryShop} onClick={() => changeCategory("recovery")}>
          <BitmapText className="ld-equip-shop-text" value="Nam Bắc Kỳ Hoá" />
        </button>
      </div>
      <label className="ld-equip-shop-fitting"><input type="checkbox" checked={direct}
        onChange={event => { setDirect(event.target.checked); setOfferId(null); }} />
        <BitmapText className="ld-equip-shop-text" value="Mua trực tiếp không hỏi" />
      </label>
      <div className="ld-equip-shop-toolbar" aria-label="Số dư">
        <BitmapText className="ld-equip-shop-text" value={`Nguyên Bảo: ${fmt(state.wallet.knb)}`} />
      </div>
      <div className="ld-equip-shop-filter-bar">
          <div className="ld-equip-shop-search">
            <input type="search" aria-label="Tìm mặt hàng" placeholder="Tìm mặt hàng" value={search}
              onChange={event => { setSearch(event.target.value); setPage(0); }} />
          </div>
          {kind === "equipment" && <div className="ld-equip-shop-filter">
            <select aria-label="Loại trang bị" value={point} onChange={event => { setPoint(event.target.value); setPage(0); }}>
              <option value="">Mọi trang bị</option>
              {SHOP_EQUIPMENT_TYPES.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
            </select>
          </div>}
          {kind === "gem" && <div className="ld-equip-shop-filter">
            <select aria-label="Họ bảo thạch" value={family} onChange={event => { setFamily(event.target.value); setPage(0); }}>
              <option value="">Mọi họ ngọc</option>
              {Object.entries(GEM_FAMILIES).map(([id, value]) => <option key={id} value={id}>{value.label}</option>)}
            </select>
          </div>}
      </div>
      <div className="ld-equip-shop-body">
        {!recoveryShop && <nav className="ld-equip-shop-categories ld-equip-tabs" aria-label="Danh mục shop">
          {shopCategories.map(entry => <button type="button" key={entry.id} aria-pressed={kind === entry.id}
              onClick={() => changeCategory(entry.id)}>
              <BitmapText className="ld-equip-shop-text" value={entry.label} />
            </button>)}
        </nav>}
        <div className="ld-equip-shop-list">
          {visible.length > 0 ? <div className="ld-equip-shop-grid">
            {visible.map(offer => {
              const tooltip = hover.bindIcon(`shop-${offer.id}`, offer);
              return <button type="button" key={offer.id} className="ld-equip-offer" aria-label={offer.name}
                aria-pressed={selected?.id === offer.id}
                {...tooltip.button} onClick={() => chooseOffer(offer)}>
                <span className="ld-equip-offer-icon" {...tooltip.icon}>
                  <ItemIcon kind={offer.kind} itemId={offer.itemId} />
                </span>
                <span className="ld-equip-offer-copy">
                  <strong><BitmapText className="ld-equip-shop-text" value={offer.name} /></strong>
                  <small><BitmapText className="ld-equip-shop-text" value={`Nguyên Bảo: ${fmt(offer.price)}`} /></small>
                </span>
              </button>;
            })}
          </div> : <p className="ld-equip-empty"><BitmapText className="ld-equip-shop-text" value="Không tìm thấy mặt hàng." /></p>}
          <div className="ld-equip-pages">
            <button type="button" onClick={() => setPage(displayPage - 1)} disabled={displayPage === 0}>
              <BitmapText className="ld-equip-shop-text" value="Trước" />
            </button>
            <span data-ld-tooltip={`${fmt(avail.length)} mặt hàng`}>
              <BitmapText className="ld-equip-shop-text" value={`${displayPage + 1}/${pageCount}`} />
            </span>
            <button type="button" onClick={() => setPage(displayPage + 1)} disabled={displayPage + 1 === pageCount}>
              <BitmapText className="ld-equip-shop-text" value="Sau" />
            </button>
          </div>
        </div>
      </div>
      {selected && <form ref={purchase} className="ld-equip-buy" aria-label="Xác nhận mua" onSubmit={async event => {
        event.preventDefault();
        if (Number.isInteger(count) && count > 0 && await act({ type: "purchase", offerId: selected.id, quantity: count })) {
          setOfferId(null);
        }
      }}>
        <p className="ld-equip-buy-item">
          <WrappedBitmapText className="ld-equip-shop-word" value={`Dùng ${fmt(selected.price * count)} Nguyên Bảo mua `} />
          <strong><WrappedBitmapText className="ld-equip-shop-word" value={`${selected.name}?`} /></strong>
        </p>
        {selected.category && <ShopAppearanceDescription itemId={selected.itemId} className="ld-equip-buy-description" />}
        {selected.kind !== "equipment" && <label className="ld-equip-buy-count">
          <BitmapText className="ld-equip-shop-text" value="Số lượng" />
          <input aria-label="Số lượng mua" type="number" min="1" max={purchaseLimit(selected)} value={quantity}
            onChange={event => setQuantity(event.target.value)} required />
        </label>}
        <div className="ld-equip-buy-actions">
          <button type="submit" disabled={!Number.isInteger(count) || count <= 0}>
            <BitmapText className="ld-equip-shop-text" value="Mua" />
          </button>
          <button type="button" onClick={cancelPurchase}>
            <BitmapText className="ld-equip-shop-text" value="Huỷ" />
          </button>
        </div>
      </form>}
    </Panel>
  );
}

function CharacterPanel({ state, act, close, placement, stats, visual, reserved, graphicsQuality, open }: PanelProps & {
  stats: Stats;
  visual?: ReactNode;
  reserved: ReadonlySet<string>;
  graphicsQuality?: GraphicsQuality;
  open: boolean;
}) {
  const hover = useEquipmentItemHover();
  const [slotId, setSlotId] = useState<number | null>(null);
  const [elements, setElements] = useState(false);
  const [points, setPoints] = useState<PrimaryAllocation>({});
  const [committingPoints, setCommittingPoints] = useState(false);
  const { character, equipped } = state;
  const staged = Object.values(points).reduce((sum, value) => sum + value, 0);

  useEffect(() => {
    if (!open) {
      setSlotId(null);
      setElements(false);
      setPoints({});
    }
  }, [open]);

  function adjustPoint(stat: (typeof PRIMARY_STATS)[number], count: number) {
    setPoints(current => {
      const before = current[stat] ?? 0;
      const remaining = Math.max(0, character.unspentPoints - Object.values(current).reduce((sum, value) => sum + value, 0));
      const value = before + Math.max(-before, Math.min(remaining, count));
      return value === before ? current : { ...current, [stat]: value };
    });
  }

  async function commitPoints() {
    setCommittingPoints(true);
    try {
      if (await act({ type: "allocatePoints", points })) setPoints({});
    } finally {
      setCommittingPoints(false);
    }
  }
  const selected = slotId === null ? undefined : equipped[slotId];
  const weapon = EQUIPMENT_TEMPLATES.get((equipped[WEAPON_SKIN_SLOT] ?? equipped[0])?.itemId ?? 0);
  async function remove(slot: number) {
    hover.clear();
    if (await act({ type: "unequip", slot })) setSlotId(null);
  }
  async function equipInto(event: DragEvent, slot: number) {
    event.preventDefault();
    const value = draggedBagItem(event);
    const item = value ? state.bag[value.tab][value.index] : null;
    if (value && item?.id === value.itemId && item.kind === "equipment" && !reserved.has(item.id)) {
      if (await act({ type: "equip", itemId: value.itemId, slot })) setSlotId(slot);
    }
  }
  const resources = [
    { label: "Huyết", current: Math.min(character.hp, stats.maxHp), max: stats.maxHp },
    { label: "Khí", current: Math.min(character.mp, stats.maxMp), max: stats.maxMp },
    { label: "Nộ", current: character.rage, max: character.maxRage },
  ];

  return (
    <Panel title="Nhân vật" visibleTitle={character.name} open={open}
      kind="character" close={close} placement={placement}>
      <div className="ld-equip-character">
        <div className="ld-equip-character-gear">
          <div className="ld-equip-gear-grid" aria-label="Khe trang bị">
            {open && EQUIP_SLOTS.map(slot => {
              const item = equipped[slot.id];
              const label = slot.name + (item ? " · " + getBagItemName(item) : " · Trống");
              return (
                <button type="button" key={slot.id} className="ld-equip-gear-slot" data-slot={slot.id}
                  aria-label={label} aria-pressed={slotId === slot.id}
                  {...(item && hover.bind<HTMLButtonElement>(`worn-${item.id}`, { kind: item.kind, itemId: item.itemId, item }))}
                  data-ld-tooltip={item ? undefined : label} onClick={() => setSlotId(slot.id)}
                  onContextMenu={event => { event.preventDefault(); if (item) void remove(slot.id); }}
                  onDragOver={acceptBagItemDrag} onDrop={event => void equipInto(event, slot.id)}>
                  {item && <ItemIcon kind={item.kind} itemId={item.itemId} />}
                </button>
              );
            })}
            <div className="ld-equip-model ld-equip-character-preview">
              {open && ELEMENTS.map(({ name, key }) => <img key={key} className="ld-equip-character-element" data-element={key}
                src={`/assets/lac-duong-local/equipment-ui/element-${key}.png`} alt={name} width={16} height={16}
                draggable={false} tabIndex={0} data-ld-tooltip={[
                  `${name} công: ${stats[key + "Attack"] ?? 0}`,
                  `Kháng ${name}: ${stats[key + "Resistance"] ?? 0}`,
                  `Giảm kháng ${name}: ${stats[key + "ResistanceReduction"] ?? 0}`,
                ].join("\n")} />)}
              {visual ?? <CharacterPreview {...equipmentAppearance(state)}
                weaponName={weapon?.name} quality={graphicsQuality} />}
              {open && <div className="ld-equip-character-identity">
                <BitmapText className="ld-equip-character-level" value={`${character.level}  cấp`} />
                <BitmapText className="ld-equip-character-school" value={character.school} />
                <BitmapText className="ld-equip-power" value={`Lực chiến: ${stats.combatPower}`} />
              </div>}
            </div>
          </div>
          {open && selected && <div className="ld-equip-character-selection">
            <button type="button" className="ld-equip-main-button" onClick={() => { if (slotId !== null) void remove(slotId); }}>Tháo trang bị</button>
          </div>}
        </div>
        {open && <div className="ld-equip-character-stats">
          <div className="ld-equip-resources">
            {resources.map(resource => <div key={resource.label}>
              <BitmapText className="ld-equip-character-text" value={resource.label + ":"} />
              <strong><BitmapText className="ld-equip-character-text" value={resource.current + "/" + resource.max} /></strong>
            </div>)}
          </div>
          {elements ? <table className="ld-equip-elements">
            <thead><tr>{["Hệ", "Công", "Kháng", "Giảm kháng"].map(label => <th key={label}>
              <BitmapText className="ld-equip-character-text" value={label} />
            </th>)}</tr></thead>
            <tbody>{ELEMENTS.map(({ name, key }) => <tr key={key}>
              <th scope="row"><BitmapText className="ld-equip-character-text" value={name} /></th>
              {[key + "Attack", key + "Resistance", key + "ResistanceReduction"].map(stat =>
                <td key={stat}><BitmapText className="ld-equip-character-text" value={String(stats[stat] ?? 0)} /></td>)}
            </tr>)}
              {["pierceDamage", "pierceDefense"].map(stat => <tr key={stat}>
                <th scope="row" colSpan={3}><BitmapText className="ld-equip-character-text" value={STAT_LABELS[stat]} /></th>
                <td><BitmapText className="ld-equip-character-text" value={String(stats[stat] ?? 0)} /></td>
              </tr>)}</tbody>
          </table> : <>
            <dl className="ld-equip-character-values ld-equip-primary-values">
              {PRIMARY_STATS.map(stat => <div key={stat} tabIndex={0}
                data-ld-tooltip={NATIVE_PRIMARY_STAT_TOOLTIPS[stat]?.join("\n")}>
                <dt><BitmapText className="ld-equip-character-text" value={(STAT_LABELS[stat] ?? stat) + ":"} /></dt>
                <dd><BitmapText className="ld-equip-character-text"
                  value={String((stats[stat] ?? 0) + (points[stat] ?? 0))} /></dd>
                <span className="ld-equip-point-buttons">
                  <RepeatButton aria-label={"Cộng " + STAT_LABELS[stat]} data-ld-tooltip="Giữ Shift để cộng 10 điểm"
                    disabled={committingPoints || staged >= character.unspentPoints}
                    onPress={shift => adjustPoint(stat, shift ? 10 : 1)} />
                  <RepeatButton aria-label={"Bớt " + STAT_LABELS[stat]} data-ld-tooltip="Giữ Shift để bớt 10 điểm"
                    disabled={committingPoints || !points[stat]}
                    onPress={shift => adjustPoint(stat, shift ? -10 : -1)} />
                </span>
              </div>)}
            </dl>
            <dl className="ld-equip-character-secondary">
              <div>
                <dt><BitmapText className="ld-equip-character-text" value="Điểm:" /></dt>
                <dd><BitmapText className="ld-equip-character-text" value={String(Math.max(0, character.unspentPoints - staged))} /></dd>
                <button type="button" disabled={committingPoints || !staged || staged > character.unspentPoints}
                  onClick={() => void commitPoints()}><BitmapText className="ld-equip-character-text" value="Duyệt" /></button>
              </div>
            </dl>
            <dl className="ld-equip-character-values ld-equip-combat-values">
              {COMBAT_STATS.map(stat => <div key={stat}>
                <dt><BitmapText className="ld-equip-character-text" value={(STAT_LABELS[stat] ?? stat) + ":"} /></dt>
                <dd><BitmapText className="ld-equip-character-text" value={String(stats[stat] ?? 0)} /></dd>
              </div>)}
            </dl>
          </>}
        </div>}
      </div>
      {open && <nav className="ld-equip-tabs ld-equip-character-tabs" aria-label="Nhóm chỉ số">
        <button type="button" aria-label="Thuộc tính" aria-pressed={!elements} onClick={() => setElements(false)}>
          <BitmapText className="ld-equip-character-text" value="Đồ" />
        </button>
        <button type="button" aria-label="Công và Kháng" aria-pressed={elements} onClick={() => setElements(true)}>
          <BitmapText className="ld-equip-character-text" value="Nhân" />
        </button>
        {["Thú", "Võ Hồn", "Kỵ", "Khác"].map(tab => <button key={tab} type="button" disabled>
          <BitmapText className="ld-equip-character-text" value={tab} />
        </button>)}
      </nav>}
    </Panel>
  );
}

type GemFieldOption = { value: string; label: string; disabled?: boolean };

function GemField({ field, caption, label, item, value, onChange, onDrop, options }: {
  field: BagItem["kind"]; caption: string; label: string; item?: BagItem; value: string;
  onChange: (value: string) => void; onDrop: (event: DragEvent, kind: BagItem["kind"]) => void;
  options: GemFieldOption[];
}) {
  const hover = useEquipmentItemHover();
  const chooserId = useId();
  const chooser = useRef<HTMLDivElement>(null);

  function positionChooser(trigger: HTMLButtonElement) {
    const menu = chooser.current;
    if (!menu) return;
    hover.clear();
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(268, window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placeBelow = spaceBelow >= 130 || spaceBelow >= spaceAbove;
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
    menu.style.top = placeBelow ? `${rect.bottom + 3}px` : "auto";
    menu.style.bottom = placeBelow ? "auto" : `${window.innerHeight - rect.top + 3}px`;
    menu.style.maxHeight = `${Math.min(192, (placeBelow ? spaceBelow : spaceAbove) - 11)}px`;
  }

  return <div className="ld-equip-gem-field" data-field={field} onDragOver={acceptBagItemDrag}
    onDrop={event => onDrop(event, field)}>
    <span className="ld-equip-gem-label">{caption}</span>
    <button type="button" className="ld-equip-gem-action-slot" aria-label={label} popoverTarget={chooserId}
      onClick={event => positionChooser(event.currentTarget)}
      onContextMenu={event => {
        event.preventDefault();
        if (!item) return;
        hover.clear();
        onChange("");
      }}
      {...(item && hover.bind<HTMLButtonElement>(`gem-${item.id}`, { kind: item.kind, itemId: item.itemId, item }))}>
      {item && <ItemIcon itemId={item.itemId} kind={item.kind} />}
    </button>
    <div id={chooserId} ref={chooser} popover="auto" className="ld-equip-gem-chooser" role="group" aria-label={label}>
      {options.map(option => <button key={option.value} type="button" disabled={option.disabled}
        aria-pressed={value === option.value} onClick={() => {
          onChange(option.value);
          chooser.current?.hidePopover();
        }}>{option.label}</button>)}
    </div>
  </div>;
}

function equipmentViewport(): WindowViewport {
  return typeof window === "undefined"
    ? { width: 1024, height: 600 }
    : { width: window.innerWidth, height: window.innerHeight };
}

function DiscardDialog({ item, reserved, act, close }: {
  item: PendingDiscard; reserved: boolean; act: Props["act"]; close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const committing = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const titleId = useId();
  const promptId = useId();

  useEffect(() => {
    const dialog = modal.current;
    if (!dialog) return;
    dialog.showModal();
    cancel.current?.focus();
    return () => dialog.close();
  }, []);

  async function destroy() {
    if (committing.current || reserved) return;
    committing.current = true;
    setWaiting(true);
    await act({ type: "destroy", itemId: item.itemId, expectedRevision: item.revision });
    close();
  }

  const label = item.quantity > 1 ? `${item.name} ×${fmt(item.quantity)}` : item.name;
  return <dialog ref={modal} className="ld-equip-panel ld-equip-discard"
    aria-labelledby={titleId} aria-describedby={promptId} onCancel={event => {
      event.preventDefault();
      close();
    }}>
    <header className="ld-equip-header">
      <span className="ld-equip-help" aria-hidden="true" />
      <h2 id={titleId}><BitmapText className="ld-equip-title-text" value="Tiêu hủy vật phẩm" /></h2>
      <button className="ld-equip-close" type="button" aria-label="Đóng xác nhận tiêu hủy" onClick={close}>×</button>
    </header>
    <form onSubmit={event => { event.preventDefault(); void destroy(); }}>
      <p id={promptId} className="ld-equip-discard-prompt">
        <BitmapText className="ld-equip-discard-line" value={`Các hạ thật lòng muốn tiêu hủy ${label}?`} />
      </p>
      <footer className="ld-equip-discard-actions">
        <button type="submit" disabled={waiting || reserved}><BitmapText className="ld-equip-discard-label" value="Duyệt" /></button>
        <button ref={cancel} type="button" onClick={close}>
          <BitmapText className="ld-equip-discard-label" value="Huỷ" />
        </button>
      </footer>
    </form>
  </dialog>;
}

export function EquipmentPanels({
  state, characterStats, windows, openingOrder, onClose, onGemChange, discard, onDiscardClose,
  act, onMessage, characterVisual, graphicsQuality, renderSkills, renderLoot, renderPharmacy, cooldownState, onUseVoucher,
  onSellItem, pharmacySellMode,
}: Props) {
  const hover = useEquipmentItemHover();
  const composeReview = useRef<{ draft: GemWindow; revision: number } | null>(null);
  const composePending = useRef(false);
  const [composeWaiting, setComposeWaiting] = useState(false);
  const [viewport, setViewport] = useState(equipmentViewport);
  const [positions, setPositions] = useState<EquipmentWindowPositions>(() => {
    try {
      return parseEquipmentWindowPositions(window.localStorage.getItem(EQUIPMENT_WINDOW_POSITION_KEY));
    } catch {
      return {};
    }
  });
  useEffect(() => {
    const resize = () => setViewport(equipmentViewport());
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (!Object.keys(positions).length) return;
    try {
      window.localStorage.setItem(EQUIPMENT_WINDOW_POSITION_KEY, JSON.stringify(positions));
    } catch {
      // In-memory positions still work until leaving the game.
    }
  }, [positions]);

  const draft = windows.gem || undefined;
  const { mode, itemId, gemId, materialId, socket: selectedSocket } = draft ?? {};
  const placed = useMemo(() => layoutEquipmentWindows(openingOrder, viewport, positions, mode),
    [openingOrder, viewport, positions, mode]);

  function place(kind: EquipmentWindow, mode?: GemMode): PanelPlacement {
    return {
      point: placed[kind] ?? { x: 0, y: 0 },
      scale: getEquipmentWindowGeometry(kind, viewport, mode).scale,
      viewport,
      remember: point => setPositions(current => ({ ...current, [kind]: point })),
    };
  }

  const serviceActive = mode === "socket" || mode === "remove";
  const gear = serviceActive ? state.bag.items.filter((item): item is EquipmentItem =>
    item?.kind === "equipment" && item.sockets.length > 0) : [];
  const materials = serviceActive ? state.bag.materials.filter((item): item is StackItem => item?.kind === "material") : [];
  const gems = mode === "socket" ? state.bag.materials.filter((item): item is StackItem => item?.kind === "gem") : [];
  const item = gear.find(entry => entry.id === itemId && !entry.locked);
  const point = item ? EQUIPMENT_TEMPLATES.get(item.itemId)?.equipPoint : undefined;
  const occupied = item?.sockets.filter(id => id !== null).length ?? 0;
  const gem = gems.find(entry => entry.id === gemId && !entry.locked);
  const gemData = gem ? GEM_ITEMS.get(gem.itemId) : undefined;
  const removeItemId = selectedSocket === undefined ? null : item?.sockets[selectedSocket];
  const removeGem = removeItemId == null ? undefined : GEM_ITEMS.get(removeItemId);
  const fee = mode === "socket" && gemData ? getSocketFee(gemData.level, occupied) : 0;
  const usableMaterials = materials.filter(entry => {
    const data = MATERIAL_ITEMS.get(entry.itemId);
    return data !== undefined && data.service === mode && (mode === "socket" || data.level >= (removeGem?.level ?? 1));
  });
  const availableMaterials = usableMaterials.filter(entry => !entry.locked);
  const chosenMaterial = materialId === "" ? undefined
    : availableMaterials.find(entry => entry.id === materialId) ?? availableMaterials[0];
  const composeIds = draft?.gemIds ?? EMPTY_COMPOSE_SLOTS;
  const composeStones = mode === "compose" ? composeIds.map(id => state.bag.materials.find((entry): entry is StackItem =>
    entry?.kind === "gem" && entry.id === id && !entry.locked)) : [];
  const firstComposeStone = composeStones.find(stone => stone !== undefined);
  const composeCharm = firstComposeStone && [...state.bag.items, ...state.bag.materials]
    .filter(isGemComposeCharm).find(entry => entry.id === materialId && !entry.locked);
  const reserved = new Set([item?.id, gem?.id, chosenMaterial?.id, composeCharm?.id, ...composeStones.map(stone => stone?.id)]
    .filter((id): id is string => id !== undefined));

  function updateDraft(changes: Partial<GemWindow>) {
    if (draft) onGemChange(draft, changes);
  }

  function changeMode(next: GemMode) {
    hover.clear();
    composeReview.current = null;
    updateDraft({ mode: next, itemId: undefined, gemId: undefined, materialId: undefined, socket: undefined, gemIds: undefined });
  }

  function selectEquipment(next?: EquipmentItem) {
    if (next && (next.locked || !next.sockets.length)) return;
    const nextPoint = next && EQUIPMENT_TEMPLATES.get(next.itemId)?.equipPoint;
    const retainGem = gem && nextPoint !== undefined && canEquipGem(nextPoint, gem.itemId);
    updateDraft({ itemId: next?.id, socket: undefined, gemId: retainGem ? gem.id : undefined });
  }

  function canSelectGem(entry: StackItem) {
    return mode === "socket" && !entry.locked && point !== undefined && canEquipGem(point, entry.itemId);
  }

  function selectBagItem(entry: BagItem) {
    if (entry.locked || reserved.has(entry.id)) return;
    hover.clear();
    switch (entry.kind) {
      case "equipment":
        selectEquipment(entry);
        break;
      case "gem":
        if (canSelectGem(entry)) updateDraft({ gemId: entry.id });
        break;
      case "material":
        if (availableMaterials.some(option => option.id === entry.id)) updateDraft({ materialId: entry.id });
        break;
    }
  }

  function drop(event: DragEvent, kind: BagItem["kind"]) {
    event.preventDefault();
    const value = draggedBagItem(event);
    const entry = value ? state.bag[value.tab][value.index] : null;
    if (!value || entry?.kind !== kind || entry.id !== value.itemId) return;
    selectBagItem(entry);
  }

  function selectComposeItem(entry: BagItem, slot?: GemComposeSlot) {
    if (composePending.current || entry.locked) return;
    hover.clear();
    const { texts, maxLevel } = gemComposeClient;
    if (isGemComposeCharm(entry)) {
      if (slot !== undefined && slot !== "charm") return onMessage(texts.invalidItem);
      if (!firstComposeStone) return onMessage(texts.noGem);
      if (entry.id !== composeCharm?.id) updateDraft({ materialId: entry.id });
      return;
    }
    if (slot === "charm" || entry.kind !== "gem") return onMessage(texts.invalidItem);
    const stone = GEM_ITEMS.get(entry.itemId);
    if (stone && stone.level >= maxLevel) return onMessage(texts.levelLimit);
    if (!stone || !gemComposeRecipe(entry.itemId)) return onMessage(texts.invalidItem);
    const first = firstComposeStone && GEM_ITEMS.get(firstComposeStone.itemId);
    if (first && (stone.typeCode !== first.typeCode || stone.gemIndex !== first.gemIndex)) return onMessage(texts.differentType);
    if (first && stone.level !== first.level) return onMessage(texts.differentLevel);
    const available = entry.quantity - composeStones.filter((item, index) => index !== slot && item?.id === entry.id).length;
    const targets = composeStones.flatMap((item, index) => item === undefined && index !== slot ? [index] : []);
    if (slot !== undefined) targets.unshift(slot);
    const fill = targets.slice(0, Math.max(0, available));
    if (fill.some(index => composeIds[index] !== entry.id)) {
      updateDraft({ gemIds: composeIds.map((id, index) => fill.includes(index) ? entry.id : id) });
    }
  }

  function canReuseGemStack(item: BagItem) {
    return item.kind === "gem" && !item.locked && composeStones.includes(undefined) &&
      composeStones.filter(stone => stone?.id === item.id).length < item.quantity;
  }

  function dropComposeItem(event: DragEvent, slot: GemComposeSlot) {
    event.preventDefault();
    const drag = draggedBagItem(event);
    const entry = drag && state.bag[drag.tab][drag.index];
    if (entry && entry.id === drag?.itemId) selectComposeItem(entry, slot);
  }

  function removeComposeItem(slot: GemComposeSlot) {
    if (slot === "charm") {
      updateDraft({ materialId: undefined });
      return;
    }
    const gemIds = composeIds.map((id, index) => index === slot ? null : id);
    const hasGem = composeStones.some((stone, index) => stone && index !== slot);
    updateDraft({ gemIds, materialId: hasGem ? materialId : undefined });
  }

  async function composeGems() {
    if (!draft || composePending.current) return;
    const revision = state.revision;
    const confirmed = composeReview.current?.draft === draft && composeReview.current.revision === revision;
    composePending.current = true;
    setComposeWaiting(true);
    hover.clear();
    try {
      const ok = await act({ type: "composeGem", gemIds: composeStones.flatMap(stone => stone ? [stone.id] : []),
        charmId: composeCharm?.id, expectedRevision: revision, confirmed });
      composeReview.current = ok && !confirmed ? { draft, revision } : null;
      if (ok && confirmed) updateDraft({ gemIds: undefined, materialId: undefined });
    } finally {
      composePending.current = false;
      setComposeWaiting(false);
    }
  }

  async function confirm() {
    if (!item || !chosenMaterial) return;
    hover.clear();
    const ok = mode === "socket"
      ? gem && await act({ type: "socket", equipmentId: item.id, gemId: gem.id, materialId: chosenMaterial.id })
      : selectedSocket !== undefined && await act({
        type: "removeGem", equipmentId: item.id, socket: selectedSocket, materialId: chosenMaterial.id,
      });
    if (ok) {
      updateDraft({ itemId: mode === "remove" ? item.id : undefined, gemId: undefined, materialId: "", socket: undefined });
    }
  }

  const closeGem = () => onClose("gem");
  let gemPanel: ReactNode;
  if (mode === "menu") gemPanel = <Panel title="Bành Hoài Ngọc" kind="gem" mode="menu" close={closeGem} placement={place("gem", mode)}>
    <div className="ld-equip-npc-content">
      <p className="ld-equip-npc-greeting">
        <span className="ld-equip-sr-only">{GEM_NPC_GREETING}</span>
        <span aria-hidden="true">{GEM_NPC_GREETING.match(/^ +|\S+ ?/g)?.map((word, index) =>
          <BitmapText key={index} value={word} className="ld-equip-npc-text" />)}</span>
      </p>
      <nav className="ld-equip-npc-menu" aria-label="Dịch vụ bảo thạch">
        <button type="button" onClick={() => changeMode("compose")}>
          <BitmapText value={gemComposeClient.texts.menu} className="ld-equip-npc-text" />
        </button>
        <button type="button" onClick={() => changeMode("socket")}>
          <BitmapText value="Khảm bảo thạch" className="ld-equip-npc-text" />
        </button>
        <button type="button" onClick={() => changeMode("remove")}>
          <BitmapText value="Tháo bảo thạch" className="ld-equip-npc-text" />
        </button>
      </nav>
    </div>
    <footer className="ld-equip-npc-actions">
      <button type="button" disabled><BitmapText value="Nhận" className="ld-equip-npc-text" /></button>
      <button type="button" disabled><BitmapText value="Tiếp" className="ld-equip-npc-text" /></button>
      <button type="button" onClick={closeGem}><BitmapText value="Tạm biệt" className="ld-equip-npc-text" /></button>
    </footer>
  </Panel>;

  else if (mode === "compose") gemPanel = (
    <Panel title={COMPOSE_TITLE} kind="gem" mode="compose" close={closeGem} placement={place("gem", mode)}
      onHelp={() => onMessage(gemComposeClient.texts.info.replace("#G", ""))}>
      <GemComposePanel stones={composeStones} charm={composeCharm} jiaozi={state.wallet.jiaozi ?? 0} gold={state.wallet.gold}
        waiting={composeWaiting} onDragOver={acceptBagItemDrag} onDrop={dropComposeItem} onRemove={removeComposeItem}
        onSubmit={() => { void composeGems(); }} onCancel={closeGem} />
    </Panel>
  );

  else if (serviceActive) gemPanel = (
    <Panel title="Bành Hoài Ngọc" visibleTitle={mode === "socket" ? "Tương khảm bảo thạch" : "Gỡ bỏ bảo thạch"}
      kind="gem" mode={mode} close={closeGem} placement={place("gem", mode)}>
      <div className="ld-equip-gem-body">
        <form onSubmit={event => { event.preventDefault(); void confirm(); }}>
          <div className="ld-equip-gem-rate">{mode === "socket" ? "Tỷ lệ thành công: 100%" : "Ngọc tháo ra giữ nguyên cấp và được khóa."}</div>
          <GemField caption={mode === "socket" ? "Trang bị:" : "Đặt trang bị:"} label="Trang bị trong tay nải"
            field="equipment" item={item} value={itemId ?? ""} onChange={value => selectEquipment(gear.find(entry => entry.id === value))} onDrop={drop}
            options={[{ value: "", label: "Chọn trang bị" }, ...gear.map(entry => ({
              value: entry.id,
              label: `${getBagItemName(entry)} · ${entry.stars}★${entry.locked ? " · Khóa thao tác" : ""}`,
              disabled: entry.locked,
            }))]} />
          <div className="ld-equip-gem-holes">
            <SocketRow item={item} onSelect={mode === "remove" ? socket => updateDraft({ socket }) : undefined}
              selected={mode === "remove" ? selectedSocket : undefined} disabled={index => item?.sockets[index] == null} />
            {mode === "remove" && <span className="ld-equip-gem-hole-label">Chọn bảo thạch muốn gỡ:</span>}
          </div>
          {mode === "socket" && <GemField caption="Đặt bảo thạch:" label="Bảo thạch" field="gem" item={gem}
            value={gemId ?? ""} onChange={value => updateDraft({ gemId: value || undefined })} onDrop={drop}
            options={[{ value: "", label: "Chọn bảo thạch" }, ...gems.map(entry => ({
              value: entry.id,
              disabled: !canSelectGem(entry),
              label: `${getBagItemName(entry)} ×${entry.quantity}${
                point !== undefined && !canEquipGem(point, entry.itemId) ? " · Không hợp trang bị" : ""
              }`,
            }))]} />}
          <GemField caption={mode === "socket" ? "Khảm nạm phù:" : "Đặt trích trừ phù vào:"}
            label={mode === "socket" ? "Phù khảm" : "Phù trích trừ"} field="material" item={chosenMaterial}
            value={chosenMaterial?.id ?? ""} onChange={materialId => updateDraft({ materialId })} onDrop={drop}
            options={[
              ...(availableMaterials.length === 0 ? [{ value: "", label: "Chưa có phù phù hợp", disabled: true }] : []),
              ...usableMaterials.map(entry => ({
                value: entry.id, label: `${getBagItemName(entry)} ×${entry.quantity}`, disabled: entry.locked,
              })),
            ]} />
          {mode === "socket" && <dl className="ld-equip-gem-money">
            <div><dt>Phí cần thiết:</dt><dd><Money copper={fee} /></dd></div>
            <div><dt>Tiền vốn:</dt><dd><Money copper={state.wallet.gold} /></dd></div>
          </dl>}
          <div className="ld-equip-gem-footer">
            <button type="button" onClick={() => changeMode("menu")}>Huỷ</button>
            <button type="submit" className="ld-equip-main-button"
              aria-label={mode === "socket" ? "Khảm ngọc" : "Tháo ngọc"}
              disabled={!item || !chosenMaterial || (mode === "socket" ? !gem : !removeGem)}>
              Duyệt
            </button>
          </div>
        </form>
      </div>
    </Panel>
  );
  return (
    <div className="ld-equipment-layers">
      {(windows.character || characterVisual) && <CharacterPanel state={state} stats={characterStats} act={act} close={() => onClose("character")}
        visual={characterVisual} reserved={reserved} graphicsQuality={graphicsQuality} open={!!windows.character} placement={place("character")} />}
      {/* The bag mounts first when an equipment service opens both windows together. */}
      {windows.bag && <BagPanel state={state} act={act} close={() => onClose("bag")} cooldownState={cooldownState}
        selectGemItem={mode === "compose" ? selectComposeItem : serviceActive ? selectBagItem : undefined}
        pickGemsOnClick={mode === "compose"} canReuseGemStack={mode === "compose" ? canReuseGemStack : undefined}
        reserved={reserved} placement={place("bag")} onUseVoucher={onUseVoucher}
        onSellItem={onSellItem} pharmacySellMode={pharmacySellMode} />}
      {windows.shop && <ShopPanel state={state} act={act} close={() => onClose("shop")} placement={place("shop")} />}
      {gemPanel}
      {windows.pharmacy && renderPharmacy?.(place("pharmacy"))}
      {windows.skills && renderSkills?.(place("skills"))}
      {windows.loot && renderLoot?.(place("loot"))}
      {discard && <DiscardDialog item={discard} reserved={reserved.has(discard.itemId)} act={act}
        close={() => onDiscardClose(discard)} />}
    </div>
  );
}


