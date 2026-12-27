"use client";

import { EQUIPMENT_EFFECTS } from "@/lib/lac-duong-combat/equipment-effects";
import { createContext, memo, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HOA_DANG_ASSETS, HOA_DANG_ITEMS, isHoaDangItem } from "@/lib/hoa-dang";
import { AUTO_RONG_VIET_VOUCHER_NAME, AUTO_RONG_VIET_VOUCHER_PENDING, HOA_DANG_VOUCHER_SERIAL } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import { RECOVERY_ITEM_COOLDOWN_MS, RECOVERY_ITEMS } from "@/lib/lac-duong-combat/recovery-items";
import { PET_SHOP_ITEMS } from "@/lib/lac-duong-pets/catalog";
import { NPC_PHARMACY_ASSETS, npcMedicine } from "@/lib/npc-pharmacy";
import { AUTO_RONG_VIET_VOUCHER_DESCRIPTION, EQUIPMENT_TEMPLATES, GEM_FAMILIES, GEM_ITEMS, equipmentStatValue, getLootItemName, shopEquipmentStars,
  LOOT_ITEMS, MATERIAL_ITEMS, SHOP_OFFERS, STAT_LABELS,
  type BagItem, type EquipmentState } from "./equipment-state";
import { BitmapText } from "./hud-font";
import { Money } from "./money";
import { petItemDescription, petItemIcon } from "./pet-models";
import { WEAPON_SKIN_ASSETS, shopAppearance } from "./shop-appearance";
import { hasWeaponShowcase, WEAPON_SHOWCASE_IDLE_MS } from "./weapon-showcase";
import "./equipment-tooltip.css";

const ICONS = "/assets/lac-duong-local/equipment-icons/";
const VOUCHER_ICON = "/assets/lac-duong-local/auto-rong-viet-voucher/voucher.png";
const TOOLTIP_ID = "ld-item-tooltip";
const ATTRIBUTE_ORDER = new Map(Object.keys(STAT_LABELS).map((name, index) => [name, index]));
const BASE_ATTRIBUTE_NAMES: Readonly<Record<string, string>> = {
  externalAttack: "Ngoại công căn bản",
  internalAttack: "Nội công căn bản",
  externalDefense: "Ngoại thủ căn bản",
  internalDefense: "Nội thủ cơ bản",
  accuracy: "Chính xác cơ sở",
  evasion: "Né tránh cơ bản",
};
// The client changes the title color after each pair of additional attributes.
const EQUIPMENT_TITLE_COLORS = [
  "#9aff67", "#00d000", "#43dbff", "#2980ff", "#ff8001", "#f25600", "#e6ba00", "#ffff00",
];

type ItemInfo = Pick<BagItem, "kind" | "itemId"> & {
  item?: BagItem; denomination?: number; price?: number; goldPrice?: number; salePrice?: number; unavailable?: boolean;
};
export type EquipmentTooltipText = Record<string, { description: string; type?: string; level?: number }>;
type Hover = { trigger: HTMLElement; key: string; info: ItemInfo };
type HoverControl = { active: Hover | null; setActive: (hover: Hover | null) => void };

const HoverContext = createContext<HoverControl | null>(null);

const ICON_CATALOGS = { equipment: EQUIPMENT_TEMPLATES, gem: GEM_ITEMS, material: MATERIAL_ITEMS, recovery: RECOVERY_ITEMS };

function equipmentIconUrl(kind: BagItem["kind"], itemId: number) {
  if (kind === "voucher") return VOUCHER_ICON;
  if (kind === "medicine") {
    const item = npcMedicine(itemId);
    return item && NPC_PHARMACY_ASSETS + encodeURIComponent(item.icon) + ".png";
  }
  if (kind === "loot" && isHoaDangItem(itemId)) return HOA_DANG_ASSETS + HOA_DANG_ITEMS[itemId].icon;
  if (kind === "loot") {
    const petItem = PET_SHOP_ITEMS.get(itemId);
    if (petItem) return petItemIcon(itemId);
    return LOOT_ITEMS.has(itemId) ? `/assets/lac-duong-local/songshan/loot/item-${itemId}.png` : undefined;
  }
  if (kind === "equipment" && shopAppearance(itemId)?.category === "weaponSkin") return `${WEAPON_SKIN_ASSETS}icons/${itemId}.png`;
  const icon = ICON_CATALOGS[kind].get(itemId)?.icon;
  return icon ? ICONS + encodeURIComponent(icon) + ".png" : undefined;
}

export function shopAndLootIconUrls() {
  return [
    VOUCHER_ICON,
    ...SHOP_OFFERS.flatMap(offer => equipmentIconUrl(offer.kind, offer.itemId) ?? []),
    ...Array.from(LOOT_ITEMS.keys()).flatMap(itemId => equipmentIconUrl("loot", itemId) ?? []),
  ];
}

export function inventoryIconUrls({ bag, equipped }: EquipmentState) {
  return [...Object.values(bag).flat(), ...Object.values(equipped)].flatMap(item => {
    if (!item) return [];
    const url = equipmentIconUrl(item.kind, item.itemId);
    return [
      ...(url ? [url] : []),
      ...(item.kind === "equipment" ? item.sockets.flatMap(id => id === null ? [] : equipmentIconUrl("gem", id) ?? []) : []),
    ];
  });
}

export const EquipmentItemIcon = memo(function EquipmentItemIcon({ kind, itemId }: Pick<BagItem, "kind" | "itemId">) {
  const src = equipmentIconUrl(kind, itemId);
  return <span className="ld-equip-icon" data-kind={kind} aria-hidden="true">
    {src && <img src={src} alt="" draggable={false} />}
  </span>;
});

export function useEquipmentItemHover() {
  const context = useContext(HoverContext);
  function clear(trigger?: HTMLElement) {
    if (context && (!trigger || context.active?.trigger === trigger)) context.setActive(null);
  }
  function bind<T extends HTMLElement>(key: string, info: ItemInfo) {
    const show = (trigger: T) => context?.setActive({ trigger, key, info });
    return {
      "data-item-tooltip": key,
      "aria-describedby": context?.active?.key === key ? TOOLTIP_ID : undefined,
      onPointerEnter: (event: React.PointerEvent<T>) => { if (event.pointerType !== "touch") show(event.currentTarget); },
      onPointerLeave: (event: React.PointerEvent<T>) => { if (event.pointerType !== "touch") clear(event.currentTarget); },
      onFocus: (event: React.FocusEvent<T>) => show(event.currentTarget),
      onBlur: (event: React.FocusEvent<T>) => clear(event.currentTarget),
    };
  }
  return {
    clear,
    bind,
    bindIcon(key: string, info: ItemInfo) {
      const { onPointerEnter, onPointerLeave, onFocus, ...keyboard } = bind<HTMLElement>(key, info);
      return {
        icon: { "data-item-tooltip": key, onPointerEnter, onPointerLeave },
        button: {
          ...keyboard,
          onFocus(event: React.FocusEvent<HTMLButtonElement>) {
            if (event.currentTarget.matches(":focus-visible")) onFocus(event);
          },
        },
      };
    },
  };
}

export function EquipmentTooltipScope({ children, labels }: { children: ReactNode; labels?: EquipmentTooltipText }) {
  const [active, setActive] = useState<Hover | null>(null);

  useLayoutEffect(() => {
    if (active && (!active.trigger.isConnected || active.trigger.dataset.itemTooltip !== active.key)) setActive(null);
  });

  return <HoverContext.Provider value={{ active, setActive }}>
    {children}
    {!!active && <EquipmentTooltip key={active.key} hover={active} text={labels?.[active.info.itemId]} />}
  </HoverContext.Provider>;
}

const NATIVE_COLORS: Record<string, string> = {
  W: "#fff", Y: "#ffff00", G: "#00ff00", R: "#ff0000", B: "#0000ff", P: "#ff00ff",
};

function TooltipText({ value }: { value: string }) {
  return <BitmapText value={value} className="ld-super-tooltip-text" />;
}

function NativeDescription({ description, socketsOpen = false, className = "ld-super-tooltip-description ld-super-tooltip-text-frame" }: {
  description: string; socketsOpen?: boolean; className?: string;
}) {
  const visibleDescription = socketsOpen
    ? description.split("#r").filter(line => !/đục lỗ (cao cấp|cấp cao)/i.test(line)).join("#r")
    : description;
  const markers = /(#[cg][0-9a-f]{6}|#\{[^}]+\}|#[rnbWYGRBP])/gi;
  const pieces = visibleDescription.replace(markers, "").trim() ? visibleDescription.split(markers) : [];
  let color: string | undefined;
  return <p className={className}>{pieces.map((text, index) => {
    if (text === "#r" || text === "#n") return <br key={index} />;
    if (/^#[cg][0-9a-f]{6}$/i.test(text)) { color = "#" + text.slice(2); return null; }
    const nativeColor = NATIVE_COLORS[text.slice(1)];
    if (text.length === 2 && text[0] === "#" && nativeColor) { color = nativeColor; return null; }
    if (!text || text === "#b" || /^#\{/.test(text)) return null;
    return <span key={index} style={{ color }}>{text.split(/( +)/).map((word, wordIndex) => (
      word && <TooltipText key={wordIndex} value={word} />
    ))}</span>;
  })}</p>;
}

export function ShopAppearanceDescription({ itemId, className }: { itemId: number; className?: string }) {
  const item = shopAppearance(itemId);
  if (!item) return null;
  const details = item.category === "mount"
    ? `Triệu hồi thú cưỡi ${item.name}.#r#cFFCC00Tốc độ di chuyển khi cưỡi +${(item.speedBonus ?? 0).toLocaleString("vi-VN")}%.#r#GNhấp phải để trang bị. Nhấn R để cưỡi.`
    : `${item.description}#r#GNhấp phải để mặc.${hasWeaponShowcase(itemId)
      ? `#r#WĐứng yên ${WEAPON_SHOWCASE_IDLE_MS / 1000} giây ngoài thủ thế để múa dù.` : ""}`;
  return <NativeDescription className={className} description={`#c33ff99(Sử dụng vĩnh viễn)#r#W${details}`} />;
}

function TooltipStats({ rows, className, base }: { rows: [string, number][]; className?: string; base?: boolean }) {
  if (!rows.length) return null;
  return <div className={className}>{rows.map(([stat, value]) =>
    <div key={stat}>
      <TooltipText value={`${(base ? BASE_ATTRIBUTE_NAMES[stat] : undefined) ?? STAT_LABELS[stat] ?? stat} ${value >= 0 ? "+" : ""}${value}${stat === "maxHpPercent" ? "%" : ""}`} />
    </div>)}</div>;
}

function EquipmentTooltip({ hover, text }: { hover: Hover; text?: EquipmentTooltipText[string] }) {
  const node = useRef<HTMLElement>(null);
  const { kind, itemId, item, denomination, price, goldPrice, salePrice, unavailable } = hover.info;
  const gear = kind === "equipment" ? EQUIPMENT_TEMPLATES.get(itemId) : undefined;
  const gem = kind === "gem" ? GEM_ITEMS.get(itemId) : undefined;
  const material = kind === "material" ? MATERIAL_ITEMS.get(itemId) : undefined;
  const loot = kind === "loot" ? LOOT_ITEMS.get(itemId) : undefined;
  const petItem = kind === "loot" ? PET_SHOP_ITEMS.get(itemId) : undefined;
  const petDescription = petItem && petItemDescription(itemId);
  const voucher = kind === "voucher";
  const zaloLast4 = item?.kind === "voucher" ? item.zaloLast4 : undefined;
  const recovery = kind === "recovery" ? RECOVERY_ITEMS.get(itemId) : undefined;
  const medicine = kind === "medicine" ? npcMedicine(itemId) : undefined;
  const name = voucher ? AUTO_RONG_VIET_VOUCHER_NAME : loot ? getLootItemName(itemId, item?.kind === "loot" ? item.denomination : denomination)
    : (gear ?? gem ?? material ?? recovery ?? medicine)?.name;
  const worn = item?.kind === "equipment" ? item : undefined;
  const effect = gear && EQUIPMENT_EFFECTS[gear.itemId];
  const special = shopAppearance(itemId);
  const hasSockets = !!gear && !special;
  const shopStars = price === undefined ? undefined : shopEquipmentStars(itemId);
  const stars = worn?.stars ?? (special ? 9 : shopStars);
  const titleColor = voucher ? "#ffd978" : special ? "#3c91ff" : gear && (gear.artifact || gear.trungLau ? "#ff0000"
    : EQUIPMENT_TITLE_COLORS[Math.ceil((worn?.affixes.length ?? 0) / 2) - 1] ?? "#ffffff");
  const petItemType = petItem && { egg: "Trứng trân thú", skill: "Bí kíp trân thú", food: "Thức ăn thú",
    reset: "Hoàn Đồng Thiên Thư" }[petItem.kind];
  const type = recovery ? "Dược phẩm đặc biệt"
    : petItemType ?? medicine?.type ?? gear?.equipmentTypeName ?? (gem && GEM_FAMILIES[gem.family]?.label) ?? text?.type;
  const resource = recovery?.resource === "hp" ? "Huyết" : "Khí";
  const format = (value: number) => value.toLocaleString("vi-VN");
  const recoveryDescription = recovery && `Hồi tối đa #G${format(recovery.dose)}#W ${resource} mỗi lần.#rHồi chiêu ${RECOVERY_ITEM_COOLDOWN_MS / 1000} giây.`;
  const voucherOrigin = item?.kind === "voucher" && item.voucherSerial === HOA_DANG_VOUCHER_SERIAL
    ? "Lệnh thưởng của hội Hoa Đăng cùng Hoanini.#r#cFFCC00Toàn sự kiện trao một phiếu."
    : AUTO_RONG_VIET_VOUCHER_DESCRIPTION;
  const voucherDescription = voucher ? voucherOrigin + (zaloLast4
    ? `#r#cFFCC00${AUTO_RONG_VIET_VOUCHER_PENDING} •••• ${zaloLast4}`
    : "#r#c00FF00Nhấn chuột phải để đăng ký nhận giải qua Zalo.") : undefined;
  const base: [string, number][] = Object.entries(gear?.baseStats ?? gem?.stats ?? {})
    .map(([stat, value]) => [stat, equipmentStatValue(value, worn?.stars)]);
  const affixes = worn ? worn.affixes.map(({ stat, value }): [string, number] => [stat, equipmentStatValue(value, worn.stars)])
    .sort(([a], [b]) => (ATTRIBUTE_ORDER.get(a) ?? Infinity) - (ATTRIBUTE_ORDER.get(b) ?? Infinity)) :
      Object.entries(gear?.fixedStats ?? {});
  useLayoutEffect(() => {
    const tip = node.current;
    if (!tip) return;
    const place = () => {
      if (!hover.trigger.isConnected) return;
      const anchor = hover.trigger.querySelector(".ld-equip-icon") ?? hover.trigger;
      const box = anchor.getBoundingClientRect();
      const width = tip.offsetWidth;
      const height = tip.offsetHeight;
      const gap = 4;
      const right = box.right + gap;
      const x = right + width <= window.innerWidth - gap ? right : box.left - width - gap;
      tip.style.left = `${Math.max(gap, Math.min(x, window.innerWidth - width - gap))}px`;
      tip.style.top = `${Math.max(gap, Math.min(box.top, window.innerHeight - height - gap))}px`;
      tip.style.visibility = "visible";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(tip);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [hover, text]);

  if (!name) return null;
  return <aside ref={node} id={TOOLTIP_ID} className="ld-super-tooltip" role="tooltip" data-kind={kind}>
    <div className="ld-super-tooltip-title" style={{ color: titleColor }}>{name}</div>
    <div className="ld-super-tooltip-header">
      <div className="ld-super-tooltip-icon">
        <EquipmentItemIcon itemId={itemId} kind={kind} />
        {item?.locked && <span className="ld-super-tooltip-lock" aria-label="Khóa thao tác" />}
        {item?.bound && <span className="ld-super-tooltip-bound" aria-label="Đã cố định" />}
      </div>
      <div className="ld-super-tooltip-metadata">
        {gear && <><div><TooltipText value={`Đẳng cấp: ${gear.requiredLevel}`} /></div>
          {gear.durability > 0 && <div><TooltipText value={`Độ bền: ${gear.durability}/${gear.durability}`} /></div>}</>}
        {gem && <div><TooltipText value={`Đẳng cấp bảo thạch: ${gem.level}${gem.secondaryLevel ? ` - Cấp ${gem.secondaryLevel}` : ""}`} /></div>}
        {material && text?.level !== undefined && <div><TooltipText value={`Đẳng cấp vật phẩm: ${text.level}`} /></div>}
        {medicine && <div><TooltipText value={`Đẳng cấp: ${medicine.level}`} /></div>}
        {petItem && <div><TooltipText value={`Cấp sử dụng: ${petItem.level}`} /></div>}
        {petItem?.kind === "food" && <div><TooltipText value={`Lượt dùng: ${item?.kind === "loot" ? item.remaining ?? petItem.charges : petItem.charges}/${petItem.charges}`} /></div>}
        {recovery && <>
          <div><TooltipText value={`Đẳng cấp: ${recovery.level}`} /></div>
          <div><TooltipText value={unavailable ? "Hết thuốc trong Tay nải"
            : `Dung lượng: ${format(item?.kind === "recovery" ? item.remaining : recovery.capacity)}/${format(recovery.capacity)}`} /></div>
        </>}
        {item?.bound && item.kind !== "equipment" && <div className="ld-super-tooltip-binding"><TooltipText value="Đã cố định" /></div>}
      </div>
    </div>
    {(type || worn) && <div className="ld-super-tooltip-short">
      <span>{type && <TooltipText value={type} />}</span>
      {stars && <span className="ld-super-tooltip-stars" data-shimmer={stars >= 5} aria-label={`${stars} sao`}>
        {Array.from({ length: Math.max(9, stars) }, (_, index) => <i key={index} data-lit={index < stars} />)}
      </span>}
    </div>}
    {hasSockets && <div className="ld-super-tooltip-sockets" aria-label="Bốn lỗ bảo thạch">
      {(worn?.sockets ?? [null, null, null, null]).map((id, index) =>
        <span key={index} data-fourth={index === 3} aria-label={`Lỗ ${index + 1}${id === null ? " trống" : ": " + GEM_ITEMS.get(id)?.name}`}>
          {id !== null && <EquipmentItemIcon kind="gem" itemId={id} />}
        </span>)}
    </div>}
    {price !== undefined && <div className="ld-super-tooltip-price">
      <span><TooltipText value="Giá mua" /></span><span><TooltipText value={`KNB: ${price}`} /></span>
    </div>}
    {(goldPrice !== undefined || salePrice !== undefined) && <div className="ld-super-tooltip-price">
      <span><TooltipText value={goldPrice !== undefined ? "Giá mua" : "Giá bán"} /></span>
      <Money copper={goldPrice ?? salePrice ?? 0} />
    </div>}
    <div className="ld-super-tooltip-property ld-super-tooltip-text-frame">
      {worn?.bound && <div className="ld-super-tooltip-equipment-binding"><TooltipText value="Đã được cố định" /></div>}
      <TooltipStats rows={base} base={!!gear} />
      <TooltipStats rows={affixes} className="ld-super-tooltip-affixes" />
      {worn?.sockets.map((id, slot) => {
        const socketGem = id === null ? undefined : GEM_ITEMS.get(id);
        if (!socketGem) return null;
        return Object.entries(socketGem.stats).map(([stat, value]) =>
          <div className="ld-super-tooltip-socket-stat" key={slot + "-" + stat}>
            <TooltipText value={`${STAT_LABELS[stat] ?? stat} +${value} `} />
            <span className="ld-super-tooltip-socket-name"><TooltipText value={socketGem.name} /></span>
          </div>);
      })}
    </div>
    {special ? <ShopAppearanceDescription itemId={itemId} />
      : <NativeDescription description={voucherDescription ?? recoveryDescription ?? medicine?.description ??
        (petDescription && petItem?.kind === "food" ? petDescription + "#r#GChơi nâng hoan hỉ lên 60 khi đang dưới mức đó." : petDescription)
        ?? loot?.description ?? text?.description ?? ""}
        socketsOpen={hasSockets} />}
    {effect && <NativeDescription description={`#Y${effect.name}#W#r${effect.chancePercent ? `Đánh trúng có #G${effect.chancePercent}%#W cơ hội` : "Khi mặc:"} ${effect.description}.`} />}
  </aside>;
}
