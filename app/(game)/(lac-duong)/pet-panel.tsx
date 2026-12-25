import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  PET_ATTRIBUTE_LABELS, PET_AUTOMATIC_SLOTS, PET_FOOD, PET_MANUAL_SLOTS, PET_MAX_HAPPINESS, PET_MIN_HAPPINESS,
  PET_SKILLS, PET_SPECIES, PET_TEMPERAMENT_LABELS, PET_TYPE_LABELS,
} from "@/lib/lac-duong-pets/catalog";
import { PET_ATTRIBUTES, type PetAttribute, type PetInspection, type PublicPetDetails, type PetRecord, type PetRoster } from "@/lib/lac-duong-pets/model";
import { petDetails, petFreePoints, petGrowthLabel, petRosterLimit, petXpToNext } from "@/lib/lac-duong-pets/rules";
import { PET_NAME_MAX, PET_NAME_MIN, petDisplayName } from "@/lib/lac-duong-pets";
import type { ActionResult, PetIntent } from "@/lib/luoyang-online/protocol";
import { useSkillHover } from "./combat-overlay";
import { useDialogWindow } from "./dialog-escape";
import { useEquipmentWindowDrag } from "./equipment-window-drag";
import { clampEquipmentWindowPosition, getEquipmentWindowGeometry, type WindowPoint } from "./equipment-window-layout";
import { BitmapText } from "./hud-font";
import { PetModelPreview } from "./pet-model-preview";
import { PetReleaseDialog } from "./pet-release-dialog";
import { petSkillTooltipContent } from "./pet-skill-tooltip";
import "./pet-panel.css";

const combatStats = [
  ["physicalAttack", "Ngoại công"], ["magicAttack", "Nội công"],
  ["physicalDefense", "Ngoại thủ"], ["magicDefense", "Nội thủ"],
  ["dodge", "Né tránh"], ["hit", "Chính xác"],
  ["crit", "Hội công"], ["critDefense", "Hội thủ"],
] as const;
const formatNumber = new Intl.NumberFormat("vi-VN");
const UI_ROOT = "/assets/lac-duong-local/pets/ui/";
const aptitudeLabels: Record<PetAttribute, string> = {
  strength: "Tư chất cường lực", spirit: "Tư chất nội công", vitality: "Tư chất thể lực",
  willpower: "Tư chất trí lực", agility: "Tư chất thân pháp",
};
const typeBadge = { physical: 1, magic: 2, balanced: 3 } as const;
type Points = Partial<Record<PetAttribute, number>>;

export type SendPet = (intent: PetIntent) => Promise<ActionResult>;

export function PetInspectMenu({ x, y, onClose, onInspect }: {
  x: number;
  y: number;
  onClose: () => void;
  onInspect: () => void;
}) {
  const menu = useDialogWindow<HTMLDivElement>(onClose);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) onClose();
    }
    window.addEventListener("pointerdown", dismiss, true);
    return () => window.removeEventListener("pointerdown", dismiss, true);
  }, [menu, onClose]);
  return <div ref={menu} className="ld-pet-inspect-menu" role="menu" aria-label="Trân thú" data-combat-ui
    style={{ left: Math.max(0, Math.min(x, innerWidth - 146)), top: Math.max(0, Math.min(y, innerHeight - 26)) }}>
    <button type="button" role="menuitem" onClick={onInspect}>
      <BitmapText className="ld-pet-text" value="Xem thông tin cụ thể" />
    </button>
  </div>;
}

type Props = {
  roster?: PetRoster;
  inspection?: PetInspection;
  selectedPetId?: string;
  onSelectPet?: (id: string) => void;
  playerLevel: number;
  foodAvailable: boolean;
  disabled?: boolean;
  onClose: () => void;
  send?: SendPet;
};

function PetProgress({ label, current, max, percent = false }: { label: string; current?: number; max?: number; percent?: boolean }) {
  if (current === undefined || max === undefined) return <div className="ld-pet-progress ld-pet-field" aria-hidden="true" />;
  const shown = Math.min(Math.max(0, current), max);
  const value = percent ? `${Math.floor(100 * shown / Math.max(1, max))}%` : `${formatNumber.format(shown)}/${formatNumber.format(max)}`;
  return <div className="ld-pet-progress ld-pet-field" role="meter" aria-label={label}
    aria-valuemin={0} aria-valuemax={Math.max(1, max)} aria-valuenow={shown} aria-valuetext={percent ? value : undefined}>
    <BitmapText className="ld-pet-text" value={`${label}:`} />
    <BitmapText className="ld-pet-text" value={value} />
  </div>;
}

function PetSkills({ pet, canCast, onCast }: { pet?: PublicPetDetails; canCast: boolean; onCast: (id: number) => void }) {
  const hover = useSkillHover("right");
  const skills = useMemo(() => pet?.skillIds.flatMap(id => {
    const skill = PET_SKILLS.get(id);
    return skill ? [{ skill, tooltip: petSkillTooltipContent(skill, pet.level, pet.temperament) }] : [];
  }) ?? [], [pet]);
  const count = PET_MANUAL_SLOTS + PET_AUTOMATIC_SLOTS;
  return <section className="ld-pet-skills" aria-label="Kỹ năng trân thú">
    {Array.from({ length: count }, (_, index) => {
      const entry = skills[index];
      if (!entry) return <span key={index} className="ld-pet-skill-slot" aria-hidden="true" />;
      const { skill, tooltip } = entry;
      const enabled = skill.kind === "manual" && canCast;
      return <button type="button" className="ld-pet-skill-slot" key={skill.id}
        {...hover.bind(tooltip)} aria-label={skill.name} aria-disabled={!enabled || undefined}
        onClick={enabled ? () => onCast(skill.id) : undefined}>
        <img src={`${UI_ROOT}skill-${skill.id}.png`} alt="" />
      </button>;
    })}
    {hover.tooltip}
  </section>;
}

function PetStage({ pet }: { pet?: PublicPetDetails }) {
  const [turn, setTurn] = useState<-1 | 0 | 1>(0);
  const species = pet && PET_SPECIES.get(pet.speciesId);
  return <section className="ld-pet-stage" aria-label="Trân thú">
    <img src={UI_ROOT + "stage-head.png"} className="ld-pet-stage-head" alt="" />
    {pet && species && <>
      <div className="ld-pet-stage-model"><PetModelPreview speciesId={pet.speciesId} turn={turn} /></div>
      <div className="ld-pet-carry"><BitmapText className="ld-pet-text" value={`Cấp ${species.carryLevel}`} />
        <BitmapText className="ld-pet-text" value="mang theo" /></div>
      <div className="ld-pet-growth"><BitmapText className="ld-pet-text" value="Độ trưởng thành" />
        <BitmapText className="ld-pet-growth-value" value={petGrowthLabel(pet.speciesId, pet.growth)} /></div>
      <img className="ld-pet-type" src={`${UI_ROOT}type-${typeBadge[pet.type]}.png`}
        alt={PET_TYPE_LABELS[pet.type]} data-ld-tooltip={`Loại ${PET_TYPE_LABELS[pet.type]}`} />
      <BitmapText className="ld-pet-temperament" value={PET_TEMPERAMENT_LABELS[pet.temperament]} />
    </>}
    {([-1, 1] as const).map(direction => <button type="button" className="ld-pet-turn" key={direction}
      data-direction={direction === -1 ? "left" : "right"}
      aria-label={direction === -1 ? "Xoay trân thú sang trái" : "Xoay trân thú sang phải"}
      disabled={!pet}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setTurn(direction);
      }}
      onLostPointerCapture={() => setTurn(0)}
      onKeyDown={event => { if (event.key === " " || event.key === "Enter") setTurn(direction); }}
      onKeyUp={event => { if (event.key === " " || event.key === "Enter") setTurn(0); }}
      onBlur={() => setTurn(0)} />)}
  </section>;
}

function PetSheet({ pet, owner, record, roster, active, playerLevel, foodAvailable, disabled, send }: {
  pet?: PetInspection;
  owner: boolean;
  record?: PetRecord;
  roster?: ReactNode;
  active: boolean;
  playerLevel: number;
  foodAvailable: boolean;
  disabled?: boolean;
  send?: SendPet;
}) {
  const [points, setPoints] = useState<Points>({});
  const [pending, setPending] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [draftName, setDraftName] = useState<{ base: string; value: string }>();
  const running = useRef(false);
  const species = pet && PET_SPECIES.get(pet.speciesId);
  const name = pet?.name ?? "";
  const nameValue = draftName?.base === name ? draftName.value : name;
  const nextName = nameValue.trim();
  const nameLength = Array.from(nextName).length;
  const validName = nameLength >= PET_NAME_MIN && nameLength <= PET_NAME_MAX && nextName !== name;
  const free = record ? petFreePoints(record) : 0;
  const spent = Object.values(points).reduce((total, value) => total + value, 0);
  const locked = !!disabled || pending;
  const xpTarget = pet?.xp === undefined ? undefined : petXpToNext(pet.level);
  const carryLevel = species?.carryLevel ?? 1;
  const happiness = pet?.happiness;
  const canSummon = !!pet && pet.hp > 0 && happiness !== undefined && happiness >= PET_MIN_HAPPINESS && playerLevel >= carryLevel;

  async function run(intent: PetIntent, after?: (result: ActionResult) => void) {
    if (!send || disabled || running.current) return;
    running.current = true;
    setPending(true);
    try {
      const result = await send(intent);
      if (result.ok) after?.(result);
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  function adjust(key: PetAttribute, amount: number) {
    setPoints(current => {
      const assigned = Object.values(current).reduce((total, value) => total + value, 0);
      const value = current[key] ?? 0;
      if (value + amount < 0 || assigned + amount > free) return current;
      return { ...current, [key]: value + amount };
    });
  }

  return <div className="ld-pet-sheet" data-owner={owner || undefined}>
    <PetStage pet={pet} />
    <PetSkills pet={pet} canCast={!!record && active && !locked}
      onCast={skillId => { if (pet) void run({ type: "cast", petId: pet.id, skillId }); }} />
    {owner && <form className="ld-pet-identity ld-pet-lace" onSubmit={event => {
      event.preventDefault();
      if (!record || locked || !validName) return;
      void run({ type: "rename", petId: record.id, name: nextName }, result => {
        setDraftName({ base: name, value: result.pet?.name ?? nextName });
      });
    }}>
      <BitmapText className="ld-pet-text" value="Tên trân thú" />
      <input className="ld-pet-name" type="text" aria-label="Tên trân thú" maxLength={PET_NAME_MAX}
        autoComplete="off" disabled={!record || locked} value={nameValue}
        onChange={event => setDraftName({ base: name, value: event.currentTarget.value })} />
      <button type="submit" disabled={!record || locked || !validName}><BitmapText className="ld-pet-button-label" value="Đổi" /></button>
    </form>}
    <section className="ld-pet-vitals ld-pet-lace" aria-label="Thông tin trân thú">
      <div className="ld-pet-level"><BitmapText className="ld-pet-text" value={pet ? `Cấp: ${pet.level}` : ""} /></div>
      <div className="ld-pet-care">
        <PetProgress label="Máu" current={pet?.hp} max={pet?.stats.maxHp} />
        {owner && <button type="button" disabled={!pet || locked || !foodAvailable}
          data-ld-tooltip={`Dùng ${PET_FOOD.name} để hồi ${formatNumber.format(PET_FOOD.heal)} sinh lực và tăng 1 điểm hoan hỉ.`}
          onClick={() => { if (pet) void run({ type: "feed", petId: pet.id }); }}><BitmapText className="ld-pet-button-label" value="Ăn" /></button>}
        {(owner || happiness !== undefined) && <PetProgress label="Hoan hỷ" current={happiness} max={PET_MAX_HAPPINESS} />}
        {owner && <button type="button" disabled={!pet || locked || !foodAvailable || happiness === undefined || happiness >= PET_MIN_HAPPINESS}
          data-ld-tooltip={`Dùng ${PET_FOOD.name} để đưa hoan hỉ lên ${PET_MIN_HAPPINESS}.`}
          onClick={() => { if (pet) void run({ type: "play", petId: pet.id }); }}><BitmapText className="ld-pet-button-label" value="Chơi" /></button>}
        {(owner || xpTarget !== undefined) && <PetProgress label="Kinh nghiệm" current={pet?.xp} max={xpTarget} percent={owner} />}
        {owner && <button type="button" className="ld-pet-campaign" disabled={!pet || locked || (!active && !canSummon)}
          data-ld-tooltip={!pet ? undefined : active ? "Thu hồi trân thú" : (happiness ?? 0) < PET_MIN_HAPPINESS
            ? `Cần ít nhất ${PET_MIN_HAPPINESS} điểm hoan hỉ để xuất chiến.` : pet.hp <= 0 ? "Hãy cho trân thú ăn để hồi sinh lực."
              : playerLevel < carryLevel ? `Yêu cầu nhân vật cấp ${carryLevel}.` : undefined}
          onClick={() => { if (pet) void run({ type: active ? "recall" : "summon", petId: pet.id }); }}>
          <BitmapText className="ld-pet-button-label" value={active ? "Nghỉ ngơi" : "Xuất chiến"} />
        </button>}
        {species && <div className="ld-pet-progress ld-pet-field">
          <BitmapText className="ld-pet-text" value={species.mutationRank === undefined
            ? "Trân Thú Bảo Bảo" : `Biến Dị Đời ${species.mutationRank}`} />
        </div>}
        {owner && <button type="button" className="ld-pet-release" disabled={!record || locked || active}
          data-ld-tooltip={active ? "Thú quý đang tham chiến, không thể phóng sinh." : undefined}
          onClick={() => setReleaseOpen(true)}>
          <BitmapText className="ld-pet-button-label" value="Thả" />
        </button>}
      </div>
    </section>
    {roster}
    {owner && pet && record && releaseOpen && <PetReleaseDialog name={pet.name}
      speciesName={species?.id.startsWith("nam-minh-long-quy-") ? "Biến Dị Nam Minh Long Quân" : (species?.name ?? pet.name)}
      disabled={locked || active} onClose={() => setReleaseOpen(false)}
      onConfirm={() => { if (!active) void run({ type: "release", petId: record.id }, () => setReleaseOpen(false)); }} />}
    <section className="ld-pet-attributes" aria-label="Thuộc tính và tư chất">
      <dl className="ld-pet-primaries ld-pet-lace">
        {PET_ATTRIBUTES.map(key => <div className="ld-pet-stat-row" key={key}>
          <dt><BitmapText className="ld-pet-text" value={`${PET_ATTRIBUTE_LABELS[key]}:`} /></dt>
          <dd className="ld-pet-point">
            <BitmapText className={`ld-pet-field ld-pet-number${points[key] ? " ld-pet-point-draft" : ""}`}
              value={pet ? formatNumber.format(pet.attributes[key] + (points[key] ?? 0)) : ""} />
            {owner && <button type="button" className="ld-pet-plus" disabled={!record || locked || spent >= free}
              aria-label={`Tăng ${PET_ATTRIBUTE_LABELS[key]}`} onClick={() => adjust(key, 1)} />}
            {owner && <button type="button" className="ld-pet-minus" disabled={!record || locked || !points[key]}
              aria-label={`Giảm ${PET_ATTRIBUTE_LABELS[key]}`} onClick={() => adjust(key, -1)} />}
          </dd>
        </div>)}
      </dl>
      {owner && <div className="ld-pet-allocate">
        <BitmapText className="ld-pet-text" value={record ? `Điểm: ${Math.max(0, free - spent)}` : "Điểm:"} />
        <button type="button" disabled={!record || locked || spent === 0 || spent > free}
          onClick={() => { if (pet) void run({ type: "allocate", petId: pet.id, points }, () => setPoints({})); }}>
          <BitmapText className="ld-pet-button-label" value="Duyệt" /></button>
      </div>}
      <dl className="ld-pet-aptitudes ld-pet-lace">
        {PET_ATTRIBUTES.map(key => <div className="ld-pet-stat-row" key={key}>
          <dt><BitmapText className="ld-pet-text" value={aptitudeLabels[key]} /></dt>
          <dd><BitmapText className="ld-pet-field ld-pet-number" value={pet ? formatNumber.format(pet.aptitudes[key]) : ""} /></dd>
        </div>)}
      </dl>
    </section>
    <dl className="ld-pet-combat-stats" aria-label="Chỉ số chiến đấu">
      {combatStats.map(([key, label]) => <div className="ld-pet-field" key={key}>
        <dt><BitmapText className="ld-pet-text" value={`${label}:`} /></dt>
        <dd><BitmapText className="ld-pet-number" value={pet ? formatNumber.format(pet.stats[key]) : ""} /></dd>
      </div>)}
    </dl>
  </div>;
}

export const PetPanel = memo(function PetPanel({ roster, inspection, selectedPetId, onSelectPet, playerLevel, foodAvailable, disabled, onClose, send }: Props) {
  const titleId = useId();
  const ref = useDialogWindow<HTMLElement>(onClose);
  const [viewport, setViewport] = useState(() => typeof window === "undefined"
    ? { width: 1024, height: 600 } : { width: innerWidth, height: innerHeight });
  const [position, setPosition] = useState<WindowPoint>();
  useEffect(() => {
    const resize = () => setViewport({ width: innerWidth, height: innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const kind = inspection ? "petInspect" : "pet";
  const { scale } = getEquipmentWindowGeometry(kind, viewport);
  const point = clampEquipmentWindowPosition(kind, position ?? {
    x: inspection ? viewport.width * 0.38 - 85 : 0,
    y: viewport.height * 0.12,
  }, viewport);
  const drag = useEquipmentWindowDrag(ref, kind, { point, viewport, remember: setPosition });
  const listed = roster?.pets.find(pet => pet.id === selectedPetId) ??
    roster?.pets.find(pet => pet.id === roster.activePetId) ?? roster?.pets[0];
  const selected = useMemo(() => inspection ?? (listed && petDetails(listed)), [inspection, listed]);
  const active = !!inspection || (!!selected && selected.id === roster?.activePetId);
  const title = selected?.name ?? "Trân thú";
  const chooser = !inspection && <nav className="ld-pet-roster" aria-label="Bảng trân thú">
    <BitmapText className="ld-pet-roster-title" value={`Bảng trân thú ${roster?.pets.length ?? 0}/${petRosterLimit(playerLevel)}`} />
    <div className="ld-pet-roster-list">
      {roster?.pets.map(pet => <button type="button" key={pet.id} aria-pressed={pet.id === selected?.id}
        data-active={pet.id === roster.activePetId || undefined}
        onClick={() => onSelectPet?.(pet.id)}><BitmapText className="ld-pet-text" value={petDisplayName(pet)} /></button>)}
    </div>
  </nav>;
  return <section ref={ref} className="ld-pet-panel" role="dialog" aria-labelledby={inspection ? undefined : titleId}
    aria-label={inspection ? "Thông tin trân thú" : undefined} data-inspect={inspection ? "true" : undefined} data-combat-ui
    style={{ left: point.x, top: point.y, transform: scale === 1 ? undefined : `scale(${scale})` }}>
    <header className="ld-pet-dialog-title" {...drag}>
      <h2 id={titleId}>{title}</h2>
    </header>
    <button type="button" className="ld-pet-help" aria-label="Trợ giúp trân thú" disabled />
    <button type="button" className="ld-pet-close" aria-label="Đóng bảng trân thú" onClick={onClose} />
    <div className="ld-pet-panel-content">
      <PetSheet key={selected?.id ?? "empty"} pet={selected} owner={!inspection} record={inspection ? undefined : listed}
        roster={chooser} active={active} playerLevel={playerLevel} foodAvailable={foodAvailable} disabled={disabled} send={send} />
    </div>
  </section>;
});
