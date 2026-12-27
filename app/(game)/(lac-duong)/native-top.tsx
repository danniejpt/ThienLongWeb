import { useId, useRef, type CSSProperties, type MouseEvent, type RefObject } from "react";
import type { ServiceNpcId } from "@/lib/luoyang-npc-services";
import type { WorldPet } from "@/lib/luoyang-online/presence";
import { StatusRow } from "./combat-overlay";
import { gameMinute } from "./game-time";
import { BitmapText } from "./hud-font";
import { MapPoints } from "./map-points";
import type { MapMarker } from "./phoenix-panel";
import { NativeSceneMap } from "./scene-map";
import { GAME_MAPS, type GameMapId } from "./game-maps";
import type { MapPoint } from "./navigation";
import { PET_VISUALS } from "./pet-models";
import { formatGameMinute, TimeControls } from "./time-controls";
import type { GuideDestination } from "./travel-guide";
import { TravelGuideControl } from "./travel-guide-panel";
import "./native-top.css";

const ASSETS = "/assets/lac-duong-local/";
// ContexMenu_MyPetMenuFromPetFrame uses StrDictionary entries 713, 807 and 776.
const PET_FRAME_ACTIONS = [["feed", "Ăn"], ["play", "Chơi"], ["recall", "Nghỉ ngơi"]] as const;
type PetFrameAction = typeof PET_FRAME_ACTIONS[number][0];

// The native minimap places one pointer at a fixed position per earthly branch.
const MAP_HOURS = [
  ["Tý", 35, 5], ["Sửu", 39, 10], ["Dần", 40, 16], ["Mẹo", 38, 23],
  ["Thìn", 34, 27], ["Tỵ", 26, 29], ["Ngọ", 18, 27], ["Mùi", 14, 23],
  ["Thân", 11, 16], ["Dậu", 13, 10], ["Tuất", 17, 5], ["Hợi", 26, 1],
] as const;

// Child controls of MiniMap_Background_Frame, which starts at (0, 42).
const MAP_ORNAMENTS = [
  { art: "lock", label: "Khóa an toàn", x: 27, y: 0, width: 24, height: 23 },
  { art: "north", label: "Hướng Bắc", x: 108, y: 0, width: 20, height: 22 },
  { art: "mode", label: "Chế độ chiến đấu", x: 159, y: 4, width: 32, height: 32 },
  { art: "jianghu", label: "Giang hồ", x: 69, y: 4, width: 30, height: 30 },
  { art: "helper", label: "Hướng dẫn chơi", x: 41, y: 23, width: 30, height: 30 },
  { art: "eye", label: "Bản đồ thế giới", x: 32, y: 83, width: 20, height: 22 },
  { art: "auto", label: "Auto Rồng Việt", x: 36, y: 107, width: 31, height: 32 },
  { art: "currency", label: "Nguyên bảo", x: 64, y: 132, width: 31, height: 32 },
  { art: "search", label: "Tiên nhân chỉ lộ", x: 111, y: 139, width: 77, height: 40 },
] as const;

type NativeTopProps = {
  player: { name: string; level: number; hp: number; maxHp: number; mp: number; maxMp: number; rage: number; maxRage: number };
  portrait?: string;
  pet?: Pick<WorldPet, "id" | "name" | "speciesId" | "level" | "hp" | "maxHp" | "buffs"> & { xp: number; maxXp: number; now: number };
  onSelectPet?: () => void;
  onTogglePet?: () => void;
  onPetAction?: (action: PetFrameAction) => void;
  mapOpen: boolean;
  shopOpen: boolean;
  autoOpen: boolean;
  autoEnabled: boolean;
  onMapOpenChange: (open: boolean) => void;
  onToggleShop: () => void;
  onOpenAuto: () => void;
  guideOpen: boolean;
  onToggleGuide: () => void;
  onSelectPlayer?: () => void;
  onTravel: (event: MouseEvent<HTMLButtonElement>) => void;
  mapLayerRef: RefObject<HTMLDivElement | null>;
  mapCoordinates: string;
  gameHour: number;
  onSetGameHour?: (hour: number) => void;
  ready: boolean;
  mapId: GameMapId;
  onGate: () => void;
  markers?: readonly MapMarker[];
  readGuideDestinations: () => GuideDestination[];
  onGuideNavigate: (point: MapPoint, serviceNpc?: ServiceNpcId) => boolean;
};

function art(name: string): CSSProperties {
  return { backgroundImage: `url("${ASSETS}ui-map-${name}.png")` };
}

function NativeMapClock({ gameHour, onSetGameHour }: { gameHour: number; onSetGameHour?: (hour: number) => void }) {
  const minutes = gameMinute(gameHour);
  const branch = Math.floor((minutes + 60) % 1440 / 120);
  const [label, left, top] = MAP_HOURS[branch];
  const time = formatGameMinute(minutes);
  const column = branch % 6;
  const row = Math.floor(branch / 6);

  const face = (
    <>
      <i className="ld-native-map-clock-hour" style={{ backgroundPosition: `${-20 * column}px ${-20 * row}px` }} />
      <i className="ld-native-map-clock-face" />
      <i className="ld-native-map-clock-dot" style={{ left, top }} />
    </>
  );
  if (onSetGameHour) return <TimeControls minutes={minutes} branch={label} onSetGameHour={onSetGameHour}>{face}</TimeControls>;
  return (
    <span className="ld-native-map-clock" role="img" aria-label={`Giờ ${label}, ${time}`} data-ld-tooltip={`${time} · Giờ ${label}`}>
      {face}
    </span>
  );
}

function NativePetFrame({ pet, onSelect, onToggle, onAction }: {
  pet: NonNullable<NativeTopProps["pet"]>;
  onSelect?: () => void;
  onToggle?: () => void;
  onAction?: NativeTopProps["onPetAction"];
}) {
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const hp = Math.max(0, Math.min(pet.hp, pet.maxHp));
  const xp = Math.max(0, Math.min(pet.xp, pet.maxXp));
  const lowHealth = pet.maxHp > 0 && hp / pet.maxHp <= 0.3;
  const portrait = PET_VISUALS[pet.speciesId]?.portrait;
  const tooltip = `Huyết: ${hp}/${pet.maxHp}\nKinh nghiệm: ${xp}/${pet.maxXp}`;

  function openMenu(event: MouseEvent<HTMLElement>) {
    const element = menu.current;
    if (!element) return;
    event.preventDefault();
    if (!element.matches(":popover-open")) element.showPopover();
    const anchor = event.currentTarget.getBoundingClientRect();
    const hasPointer = event.clientX || event.clientY;
    const x = hasPointer ? event.clientX : anchor.left;
    const y = hasPointer ? event.clientY : anchor.bottom;
    element.style.left = `${Math.max(0, Math.min(x, window.innerWidth - element.offsetWidth))}px`;
    element.style.top = `${Math.max(0, Math.min(y, window.innerHeight - element.offsetHeight))}px`;
    if (!hasPointer) element.querySelector("button")?.focus();
  }

  return <section className="ld-native-pet" aria-label={`Trân thú xuất chiến ${pet.name}`}
    data-low-health={lowHealth || undefined} data-combat-ui>
    <button type="button" className="ld-native-pet-select" aria-label={`Chọn trân thú ${pet.name}`}
      aria-haspopup={onAction ? "menu" : undefined} aria-controls={onAction ? menuId : undefined}
      onClick={onSelect} onDoubleClick={onToggle} onContextMenu={openMenu} />
    {portrait && <img className="ld-native-pet-portrait" src={portrait} alt="" draggable={false} />}
    <BitmapText className="ld-native-pet-level" value={String(pet.level)} />
    <span className="ld-native-pet-gauges" role="group" aria-label="Sinh lực và kinh nghiệm trân thú" tabIndex={0}
      data-ld-tooltip={tooltip} onClick={onSelect} onDoubleClick={onToggle} onContextMenu={openMenu}>
      <i className="ld-native-hp ld-native-pet-health" role="meter" aria-label="Huyết trân thú"
        aria-valuemin={0} aria-valuemax={Math.max(1, pet.maxHp)} aria-valuenow={hp}
        style={{ width: `${pet.maxHp > 0 ? hp / pet.maxHp * 100 : 0}%` }} />
      <i className="ld-native-pet-exp" role="meter" aria-label="Kinh nghiệm trân thú"
        aria-valuemin={0} aria-valuemax={Math.max(1, pet.maxXp)} aria-valuenow={xp}
        style={{ width: `${pet.maxXp > 0 ? xp / pet.maxXp * 100 : 0}%` }} />
    </span>
    {!!pet.buffs?.length && <StatusRow className="ld-native-pet-buffs" label="Hiệu ứng trân thú" limit={6}
      entries={pet.buffs.filter(({ status }) => !!status.iconUrl)} now={pet.now} />}
    {onAction && <div ref={menu} id={menuId} className="ld-native-pet-menu" popover="auto" role="menu" aria-label="Trân thú"
      onKeyDown={event => {
        const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
        const current = buttons.findIndex(button => button === event.target);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          buttons[(current + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
        }
      }}>
      {PET_FRAME_ACTIONS.map(([action, label]) => <button key={action} type="button" role="menuitem"
        data-recall={action === "recall" || undefined} onClick={() => { menu.current?.hidePopover(); onAction(action); }}>
        <BitmapText className="ld-native-pet-menu-label" value={label} />
      </button>)}
    </div>}
  </section>;
}

export function NativeTop({
  player, portrait, pet, onSelectPet, onTogglePet, onPetAction, mapOpen, shopOpen, autoOpen, autoEnabled, onMapOpenChange, onToggleShop, onOpenAuto, guideOpen, onToggleGuide,
  onSelectPlayer, onTravel,
  mapLayerRef, mapCoordinates, gameHour, onSetGameHour, ready, mapId, onGate, markers, readGuideDestinations, onGuideNavigate,
}: NativeTopProps) {
  const name = GAME_MAPS[mapId].name;
  const toggleLabel = mapOpen ? "Thu bản đồ" : "Mở bản đồ " + name;
  const lowHealth = player.maxHp > 0 && player.hp / player.maxHp <= 1 / 5;
  const gauges = [
    { label: "Huyết", className: "ld-native-hp", value: player.hp, max: player.maxHp },
    { label: "Khí", className: "ld-native-mp", value: player.mp, max: player.maxMp },
    { label: "Nộ", className: "ld-native-sp", value: player.rage, max: player.maxRage },
  ];
  const portraitStyle = portrait ? { backgroundImage: `url("${portrait}")` } : undefined;
  return (
    <>
      <header className="ld-native-player" aria-label="Nhân vật" data-low-health={lowHealth || undefined}>
        {onSelectPlayer && ready
          ? <button className="ld-native-player-portrait" type="button" aria-label="Chọn bản thân" style={portraitStyle} onClick={onSelectPlayer}
              onContextMenu={event => { event.preventDefault(); onSelectPlayer(); }} />
          : <span className="ld-native-player-portrait" style={portraitStyle} aria-hidden="true" />}
        <BitmapText className="ld-native-player-name" value={player.name} />
        <BitmapText className="ld-native-player-level" value={String(player.level)} />
        <span className="ld-native-player-gauges" role="group" aria-label="Tài nguyên nhân vật" tabIndex={0}
          data-ld-tooltip={gauges.map(({ label, value, max }) => `${label}: ${value}/${max}`).join("\n")}>
          {gauges.map(({ label, className, value, max }) => {
            const current = Math.max(0, Math.min(value, max));
            return <i key={label} className={className} role="meter" aria-label={label}
              aria-valuemin={0} aria-valuenow={current} aria-valuemax={max}
              style={{ width: `${max > 0 ? (current / max) * 100 : 0}%` }} />;
          })}
        </span>
      </header>
      {ready && pet && <NativePetFrame key={pet.id} pet={pet} onSelect={onSelectPet} onToggle={onTogglePet}
        onAction={mapOpen ? undefined : onPetAction} />}

      <aside className="ld-native-map" aria-label={"Bản đồ " + name}>
        <NativeMapClock gameHour={gameHour} onSetGameHour={ready ? onSetGameHour : undefined} />
        <span className="ld-native-map-title" aria-hidden="true" />
        <span className="ld-native-map-place" data-long={name.length > 16 || undefined}>{name}</span>
        <BitmapText className="ld-native-map-coordinates" value={mapCoordinates} />
        <button className="ld-native-map-help ld-native-map-button" type="button" aria-label="Trợ giúp bản đồ"
          style={art("help-states")} disabled={!ready} aria-disabled="true" tabIndex={-1} />
        <button className="ld-native-map-toggle ld-native-map-button" type="button" aria-label="Thu gọn bản đồ nhỏ"
          style={art("zoom-in-states")} disabled={!ready} aria-disabled="true" tabIndex={-1} />

        <div className="ld-native-map-feed" ref={mapLayerRef}>
          <span className="ld-native-map-viewport" aria-hidden="true">
            <span className="ld-native-map-image ld-native-map-image--small"><MapPoints markers={markers} size={GAME_MAPS[mapId].size} /></span>
            <span className="ld-native-map-marker ld-native-map-marker--tracked" />
          </span>

          {mapOpen && <NativeSceneMap key={mapId} ready={ready} mapId={mapId}
            onClose={() => onMapOpenChange(false)} onTravel={onTravel} onGate={onGate} markers={markers} />}
        </div>

        <span className="ld-native-map-chrome" aria-hidden="true" />
        {MAP_ORNAMENTS.map(({ art: icon, label, x, y, width, height }) => {
          const position = { left: x, top: y + 42, width, height };
          if (icon === "auto") {
            const title = label + (autoEnabled ? " (Đang bật)" : " (Đang tắt)");
            return <button key={icon} type="button" className="ld-native-map-button ld-native-map-button--auto"
              aria-label={title} data-ld-tooltip={title} aria-haspopup="dialog" aria-expanded={autoOpen} data-active={autoEnabled}
              disabled={!ready} onClick={onOpenAuto} style={{ ...art("list-states"), ...position }} />;
          }
          const style = { ...art(icon === "mode" ? "mode-peace" : `${icon}-states`), ...position };
          if (icon === "search") {
            return <TravelGuideControl key={icon + mapId} style={style} ready={ready} mapId={mapId}
              readDestinations={readGuideDestinations} onNavigate={onGuideNavigate} />;
          }
          const onClick = icon === "currency" ? onToggleShop : icon === "helper" ? onToggleGuide : undefined;
          return <button key={icon} className={`ld-native-map-button ld-native-map-button--${icon}`}
            type="button" aria-label={label} data-ld-tooltip={label}
            disabled={!ready} aria-disabled={!onClick || undefined} tabIndex={onClick ? undefined : -1}
            aria-expanded={icon === "currency" ? shopOpen : icon === "helper" ? guideOpen : undefined} onClick={onClick} style={style} />;
        })}
        <button className="ld-native-map-plot ld-native-map-button" type="button" aria-label={toggleLabel}
          aria-keyshortcuts="Tab" data-ld-tooltip="Bản đồ khu vực TAB"
          aria-haspopup="dialog" aria-expanded={mapOpen} aria-controls={mapOpen ? "ld-scene-map" : undefined}
          disabled={!ready} style={art("plot-states")} onClick={() => onMapOpenChange(!mapOpen)} />
      </aside>
    </>
  );
}
