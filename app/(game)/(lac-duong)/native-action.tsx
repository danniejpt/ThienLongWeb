import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PET_MANUAL_SLOTS, PET_SKILLS, petSkillCooldownKey } from "@/lib/lac-duong-pets/catalog";
import type { PetRecord, PetSkillDefinition } from "@/lib/lac-duong-pets/model";
import { useSkillHover } from "./combat-overlay";
import { useEscapeDismiss } from "./dialog-escape";
import { BitmapText } from "./hud-font";
import { petSkillTooltipContent } from "./pet-skill-tooltip";
import "./native-action.css";

const leftMenu = ["Nhân vật", "Kỹ năng", "Trân thú", "Nhiệm vụ", "Giao dịch"];
const rightMenu = ["Túi đồ", "Hảo hữu", "Đội ngũ", "Danh vọng", "Hệ thống"];
const functionKeys = Array.from({ length: 10 }, (_, index) => `F${index + 1}`);

type PetActions = {
  record: PetRecord;
  now: number;
  cooldowns: Readonly<Record<string, number>>;
  aimingSkillId?: number;
  onCast: (skillId: number) => void;
};

type NativeActionProps = {
  ready: boolean;
  mounted?: boolean;
  bagOpen: boolean;
  characterOpen: boolean;
  skillsOpen?: boolean;
  petOpen?: boolean;
  petActions?: PetActions;
  onToggleMount: () => void;
  onToggleBag: () => void;
  onToggleCharacter: () => void;
  onToggleSkills?: () => void;
  onTogglePet?: () => void;
  onOpenDisplay: () => void;
  onOpenSound: () => void;
  renderCombatSlot?: (index: number, className: string, style?: CSSProperties) => ReactNode;
};

export function SlotCooldown({ remaining }: { remaining: number }) {
  if (remaining <= 0) return null;
  const seconds = Math.ceil(remaining / 1000);
  return <span className="ld-slot-cooldown" aria-label={`Còn ${seconds} giây hồi`}>{seconds}</span>;
}

function PetActionButton({ skill, level, remaining, aiming, onCast }: {
  skill: PetSkillDefinition; level: number; remaining: number; aiming: boolean; onCast: () => void;
}) {
  const hover = useSkillHover("above");
  const tooltip = useMemo(() => petSkillTooltipContent(skill, level), [skill, level]);

  function cast() {
    if (remaining > 0) return;
    hover.clear();
    onCast();
  }

  return <><button type="button" className="ld-native-action-upper-key ld-native-pet-action"
    aria-label={skill.name} aria-disabled={remaining > 0 || undefined} data-combat-ui
    data-key-pressed={aiming || undefined} {...hover.bind(tooltip)} onClick={cast}
    onContextMenu={event => { event.preventDefault(); cast(); }}>
    <span aria-hidden="true" className="ld-native-pet-action-icon" style={{ backgroundImage: `url(${tooltip.iconUrl})` }} />
    <SlotCooldown remaining={remaining} />
  </button>{hover.tooltip}</>;
}

export function NativeAction({ ready, mounted, bagOpen, characterOpen, skillsOpen, onToggleMount, onToggleBag, onToggleCharacter,
  petOpen, petActions, onToggleSkills, onTogglePet, onOpenDisplay, onOpenSound, renderCombatSlot }: NativeActionProps) {
  const [systemOpen, setSystemOpen] = useState(false);
  const systemId = useId();
  const systemButton = useRef<HTMLButtonElement>(null);
  const systemMenu = useEscapeDismiss<HTMLDivElement>(closeSystemMenu, systemOpen && ready);
  const manualPetSkills = petActions?.record.skillIds.map(id => PET_SKILLS.get(id))
    .filter((skill): skill is PetSkillDefinition => skill?.kind === "manual").slice(0, PET_MANUAL_SLOTS);

  function closeSystemMenu() {
    setSystemOpen(false);
    systemButton.current?.focus();
  }

  useEffect(() => {
    if (!systemOpen) return;
    function dismiss(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !systemButton.current?.contains(target) && !systemMenu.current?.contains(target)) {
        setSystemOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [systemMenu, systemOpen]);

  return (
    <nav className="ld-native-action" aria-label="Thanh thao tác">
      <div className="ld-native-action-secondary">
        {functionKeys.map((key, index) => renderCombatSlot
          ? <span key={key}>{renderCombatSlot(index + 10, "ld-native-action-upper-key")}</span>
          : (
          <button className="ld-native-action-upper-key" key={key} type="button" disabled={!ready || index !== 0}
            aria-label={index === 0 ? "Cưỡi hoặc xuống ngựa" : `Ô thao tác phụ ${index + 1}`}
            onClick={index === 0 ? onToggleMount : undefined} style={{ backgroundPositionX: `${-32 * index}px` }} />
        ))}
      </div>
      <div className="ld-native-action-tertiary">
        <button className="ld-native-action-upper-key" type="button" disabled={!ready || !renderCombatSlot}
          aria-label={renderCombatSlot ? "Cưỡi hoặc xuống ngựa" : "Ô thao tác phụ 11"}
          aria-pressed={mounted}
          data-ld-tooltip={renderCombatSlot ? "Thú cưỡi (R)" : undefined} onClick={renderCombatSlot ? onToggleMount : undefined}
          style={{ backgroundPositionX: renderCombatSlot ? "0" : "-320px" }} />
        {petActions && manualPetSkills?.map(skill => <PetActionButton key={`${petActions.record.id}:${skill.id}`}
          skill={skill} level={petActions.record.level} aiming={petActions.aimingSkillId === skill.id}
          remaining={(petActions.cooldowns[petSkillCooldownKey(petActions.record.id, skill)] ?? 0) - petActions.now}
          onCast={() => petActions.onCast(skill.id)} />)}
      </div>
      <div className="ld-native-action-base">
        <span className="ld-native-action-wing ld-native-action-wing--left" aria-hidden="true" />
        <span className="ld-native-action-wing ld-native-action-wing--right" aria-hidden="true" />
        <span className="ld-native-action-strip ld-native-action-strip--left" aria-hidden="true" />
        <span className="ld-native-action-strip ld-native-action-strip--right" aria-hidden="true" />
        <span className="ld-native-action-exp" role="meter" aria-label="Kinh nghiệm"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={100} />
        <div className="ld-native-action-center">
          <div className="ld-native-action-keys">
            {functionKeys.map((key, index) => renderCombatSlot
              ? <span key={key}>{renderCombatSlot(index, "ld-native-action-key", { backgroundPositionX: `${-36 * index}px` })}</span>
              : (
              <button className="ld-native-action-key" key={key} type="button" disabled
                aria-label={key} style={{ backgroundPositionX: `${-36 * index}px` }}>
                <span className="ld-native-action-skill" aria-hidden="true" style={{ backgroundPositionX: `${-34 * index}px` }} />
                <BitmapText className="ld-native-action-keycap" value={key} />
              </button>
            ))}
          </div>
          <button type="button" className="ld-native-action-arrow ld-native-action-arrow--extend" aria-label="Thanh phụ" disabled />
          <button type="button" className="ld-native-action-arrow ld-native-action-arrow--previous" aria-label="Trang trước" disabled />
          <BitmapText className="ld-native-action-page" value="1" />
          <button type="button" className="ld-native-action-arrow ld-native-action-arrow--next" aria-label="Trang sau" disabled />
        </div>
        <div className="ld-native-action-menu ld-native-action-menu--left">
          {leftMenu.map((label, index) => {
            const onClick = index === 0 ? onToggleCharacter : index === 1 ? onToggleSkills : index === 2 ? onTogglePet : undefined;
            return <button key={label} className="ld-native-action-menu-button" type="button"
              disabled={!ready} aria-disabled={!onClick || undefined} tabIndex={onClick ? undefined : -1}
              data-ld-tooltip={index === 0 ? `${label} (Alt+C)` : label} aria-label={label}
              aria-expanded={index === 0 ? characterOpen : index === 1 ? skillsOpen : index === 2 ? petOpen : undefined}
              aria-keyshortcuts={index === 0 ? "Alt+C" : undefined} onClick={onClick}
              style={{ backgroundPositionX: `${-40 * index}px` }} />;
          })}
        </div>
        <div className="ld-native-action-menu ld-native-action-menu--right">
          {rightMenu.map((label, index) => {
            const isSystem = index === rightMenu.length - 1;
            const onClick = isSystem ? () => setSystemOpen(open => !open) : index === 0 ? onToggleBag : undefined;
            return <button key={label} ref={isSystem ? systemButton : undefined}
              className="ld-native-action-menu-button" type="button"
              disabled={!ready} aria-disabled={!onClick || undefined} tabIndex={onClick ? undefined : -1}
              data-ld-tooltip={index === 0 ? `Tay nải (Alt+A)` : label} aria-label={label}
              aria-expanded={isSystem ? systemOpen : index === 0 ? bagOpen : undefined}
              aria-controls={isSystem && systemOpen ? systemId : undefined} aria-keyshortcuts={index === 0 ? "Alt+A" : undefined}
              data-ui-sound={isSystem ? (systemOpen ? 26 : 25) : index === 0 ? (bagOpen ? 29 : 28) : undefined}
              onClick={onClick}
              style={{ backgroundPositionX: `${-40 * (index + leftMenu.length)}px` }} />;
          })}
        </div>
        {systemOpen && ready && <div ref={systemMenu} id={systemId} className="ld-system-menu">
          <button type="button" aria-haspopup="dialog" onClick={() => {
            closeSystemMenu();
            onOpenDisplay();
          }}>Cài đặt hiển thị</button>
          <button type="button" className="ld-system-sound" aria-haspopup="dialog" onClick={() => {
            closeSystemMenu();
            onOpenSound();
          }}>Cài đặt âm thanh</button>
        </div>}
      </div>
    </nav>
  );
}
