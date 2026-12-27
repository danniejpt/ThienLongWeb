import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, DragEvent, FocusEvent, PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  DUMMY_NAME, DUMMY_STATS, isMobRecipient, isPeerRecipient, isPetRecipient, PRACTICE_TARGET_NAMES, SHORTCUT_KEYS,
  type ActiveCast, type CombatStatusDisplay, type CombatCatalog, type CombatCommand, type CombatEvent,
  type CombatManual, type CombatSchool, type CombatSkill, type CombatState, type PracticeRole, type Recipient,
} from "../../../lib/lac-duong-combat/model";
import { activeCastSkill, combatComboCapacity, combatMobMaxHp } from "../../../lib/lac-duong-combat/engine";
import { canCancelPlayerStatus } from "../../../lib/lac-duong-combat/manual-status-cancel";
import { RECOVERY_ITEMS, type RecoveryItemDefinition } from "../../../lib/lac-duong-combat/recovery-items";
import { canAssignShortcut, RECOVERY_ITEM_MIME } from "../../../lib/lac-duong-combat/shortcuts";
import { luoyangPortrait } from "../../../lib/luoyang-character";
import { CHALLENGING_TITLE } from "../../../lib/luoyang-online/presence";
import { COMBAT_FLOAT_MS, type CombatAnchor, type PetSkillFloat } from "./combat-session";
import { Panel as EquipmentPanel, type PanelPlacement } from "./equipment-panels";
import type { RecoveryItem } from "./equipment-state";
import { SlotCooldown } from "./native-action";
import { EquipmentItemIcon, useEquipmentItemHover } from "./equipment-tooltip";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import { PET_VISUALS } from "./pet-models";
import "./equipment-tooltip.css";
import "./combat-overlay.css";

export interface CombatOverlayProps {
  state: CombatState;
  catalog: CombatCatalog;
  onPracticeTarget?: (role?: PracticeRole) => void;
  onPracticeAction?: (action: Extract<CombatCommand, { type: "practiceAction" }>["action"]) => void;
  onCancelBuff?: (instanceId: number) => void;
  anchors?: Partial<Record<Recipient, CombatAnchor>>;
  petSkillFloats?: readonly PetSkillFloat[];
  player?: { name: string; level: number; portrait?: string };
  petTargetSpecies?: string;
}

export interface CombatHotbarSlotProps {
  index: number;
  skill?: CombatSkill | null;
  recovery?: RecoveryItemDefinition;
  recoveryItem?: RecoveryItem;
  cooldownMs: number;
  onShortcut: (index: number) => void;
  onBind: (index: number, id: number) => void;
  onMoveShortcut: (fromIndex: number, toIndex: number, id: number) => void;
  onClearShortcut: (index: number) => void;
  className: string;
  backgroundPositionX?: CSSProperties["backgroundPositionX"];
  disabled?: boolean;
}

const SKILL_MIME = "application/x-lac-duong-skill";
export const SHORTCUT_MIME = "application/x-lac-duong-shortcut";

export function readShortcutDrag(data: DataTransfer) {
  const match = /^(\d+):(\d+)$/.exec(data.getData(SHORTCUT_MIME));
  return match && { fromIndex: Number(match[1]), id: Number(match[2]) };
}
const NUMBER = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const FLOAT_KINDS = new Set<CombatEvent["kind"]>(["damage", "heal", "miss", "immune", "absorb"]);

function seconds(ms: number) {
  return NUMBER.format(Math.ceil(Math.max(0, ms) / 100) / 10) + " giây";
}

function skillTiming(skill: CombatSkill) {
  if (skill.passive) return "Bị động";
  if (skill.mobility) return "Ctrl + nhấp đất";
  if (skill.chargeMs > 0) return "Tụ " + seconds(skill.chargeMs);
  if (skill.channelMs > 0) return "Dẫn " + seconds(skill.channelMs);
  return "Phát ngay";
}

function SkillIcon({ iconUrl }: { iconUrl?: string }) {
  return <span className="ld-combat-skill-icon" aria-hidden="true">
    {iconUrl && <img src={iconUrl} alt="" draggable={false} />}
  </span>;
}

export type SkillTooltipContent = { name: string; iconUrl?: string; lines: readonly string[]; description?: string };
type SkillHover = { anchor: HTMLElement; item: CombatSkill | CombatManual | SkillTooltipContent; side: "above" | "right" };

const TOOLTIP_COLORS: Record<string, string> = {
  R: "#ff0000", G: "#00ff00", B: "#0000ff", Y: "#ffff00", W: "#ffffff",
  K: "#000000", O: "#ffa500", P: "#ff00ff",
};

function SkillTooltipText({ value }: { value: string }) {
  const parts = value.split(/(#[cC][0-9a-fA-F]{6}|#[RGBYWKOPrnb]|#?\{[A-Z]:[^{}]+\})/);
  let color: string | undefined;
  return <>{parts.map((part, index) => {
    if (!part || part === "#b") return null;
    if (part === "#r" || part === "#n") return <br key={index} />;
    if (/^#c[0-9a-f]{6}$/i.test(part)) {
      color = "#" + part.slice(2);
      return null;
    }
    if (part.length === 2 && part.startsWith("#") && TOOLTIP_COLORS[part[1]]) {
      color = TOOLTIP_COLORS[part[1]];
      return null;
    }
    return <span key={index} style={{ color }}>{/^#?\{[A-Z]:/.test(part) ? "…" : part}</span>;
  })}</>;
}

export function useSkillHover(side: SkillHover["side"]) {
  const tooltipId = useId();
  const [hover, setHover] = useState<SkillHover>();

  function clear(anchor?: HTMLElement) {
    setHover(current => !anchor || current?.anchor === anchor ? undefined : current);
  }

  return {
    clear,
    bind(item?: SkillHover["item"] | null) {
      if (!item) return {};
      return {
        "aria-describedby": hover?.item === item ? tooltipId : undefined,
        onPointerEnter(event: PointerEvent<HTMLButtonElement>) {
          if (event.pointerType !== "touch") setHover({ anchor: event.currentTarget, item, side });
        },
        onPointerLeave(event: PointerEvent<HTMLButtonElement>) { clear(event.currentTarget); },
        onFocus(event: FocusEvent<HTMLButtonElement>) { setHover({ anchor: event.currentTarget, item, side }); },
        onBlur(event: FocusEvent<HTMLButtonElement>) { clear(event.currentTarget); },
      };
    },
    tooltip: hover && <SkillTooltip id={tooltipId} hover={hover} />,
  };
}

function SkillTooltip({ id, hover }: { id: string; hover: SkillHover }) {
  const node = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const tip = node.current;
    if (!tip) return;
    const place = () => {
      const { anchor } = hover;
      if (!anchor.isConnected) return;
      const rect = anchor.getBoundingClientRect();
      const gap = 4;
      const maxLeft = Math.max(gap, window.innerWidth - tip.offsetWidth - gap);
      const maxTop = Math.max(gap, window.innerHeight - tip.offsetHeight - gap);
      const right = rect.right + gap;
      const above = rect.top - tip.offsetHeight - gap;
      const left = hover.side === "above"
        ? (rect.left + rect.right - tip.offsetWidth) / 2
        : right <= maxLeft ? right : rect.left - tip.offsetWidth - gap;
      const top = hover.side === "above" ? (above >= gap ? above : rect.bottom + gap) : rect.top;
      tip.style.left = Math.max(gap, Math.min(maxLeft, left)) + "px";
      tip.style.top = Math.max(gap, Math.min(maxTop, top)) + "px";
      tip.style.visibility = "visible";
    };
    const observer = new ResizeObserver(place);
    observer.observe(tip);
    place();
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [hover]);

  const { item, anchor } = hover;
  const isSkill = "rank" in item;
  const lines = "lines" in item ? item.lines : isSkill ? ["Bậc " + item.rank,
    item.manualRequirement && item.manualRequirement > 0 ? "Tâm pháp yêu cầu " + item.manualRequirement : null]
    : ["Tâm pháp · Cấp " + item.lastSegment];
  const description = "lines" in item ? item.description
    : (isSkill ? item.clientTooltip : null) || item.clientDescription || (isSkill ? item.note : null);
  return createPortal(<aside ref={node} id={id} role="tooltip" className="ld-super-tooltip ld-combat-skill-tooltip">
    <div className="ld-super-tooltip-title">{item.name}</div>
    <div className="ld-super-tooltip-header">
      <div className="ld-super-tooltip-icon"><SkillIcon iconUrl={item.iconUrl} /></div>
      <div className="ld-super-tooltip-metadata">{lines.map(line => line && <div key={line}>{line}</div>)}</div>
    </div>
    {description && <p className="ld-super-tooltip-description ld-super-tooltip-text-frame">
      <SkillTooltipText value={description} />
    </p>}
  </aside>, anchor.closest(".ld-game") ?? document.body);
}

export const CombatHotbarSlot = memo(function CombatHotbarSlot({
  index, skill, recovery, recoveryItem, cooldownMs, onShortcut, onBind, onMoveShortcut, onClearShortcut,
  className, backgroundPositionX, disabled = false,
}: CombatHotbarSlotProps) {
  const [over, setOver] = useState(false);
  const hover = useSkillHover("above");
  const itemHover = useEquipmentItemHover();
  const key = SHORTCUT_KEYS[index];
  const id = skill?.id ?? recovery?.id;
  const name = skill?.name ?? recovery?.name;
  const depleted = !!recovery && !recoveryItem;
  const title = name ? `${key} · ${name}${depleted ? " · Hết thuốc" : ""}` : key + " · Kéo kỹ năng hoặc bình hồi vào đây";

  function clearHover() {
    hover.clear();
    itemHover.clear();
  }

  function drop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setOver(false);
    clearHover();
    if (disabled) return;
    if (event.dataTransfer.types.includes(SHORTCUT_MIME)) {
      const move = readShortcutDrag(event.dataTransfer);
      if (!move) return;
      if (move.fromIndex !== index) onMoveShortcut(move.fromIndex, index, move.id);
      return;
    }
    const medicine = event.dataTransfer.types.includes(RECOVERY_ITEM_MIME);
    const value = event.dataTransfer.getData(medicine ? RECOVERY_ITEM_MIME : SKILL_MIME);
    if (!/^\d+$/.test(value) || (medicine && !RECOVERY_ITEMS.has(Number(value)))) return;
    onBind(index, Number(value));
  }

  return <><button
    className={className + " ld-combat-key"}
    style={{ backgroundPositionX }}
    type="button"
    disabled={disabled}
    data-item-draggable={id !== undefined && !disabled}
    aria-label={title}
    aria-keyshortcuts={key}
    {...(recovery ? itemHover.bind<HTMLButtonElement>(`hotbar-${index}-${id}`, {
      kind: "recovery", itemId: recovery.id, item: recoveryItem, unavailable: depleted,
    }) : hover.bind(skill))}
    data-ld-tooltip={id === undefined && index < 10 ? title : undefined}
    data-filled={id !== undefined}
    data-drop={over}
    data-depleted={depleted || undefined}
    onClick={() => { itemHover.clear(); if (id !== undefined) onShortcut(index); }}
    onContextMenu={event => {
      event.preventDefault();
      clearHover();
      if (id !== undefined) onShortcut(index);
    }}
    onKeyDown={event => {
      if (event.key === "Escape") clearHover();
      if (id !== undefined && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        onClearShortcut(index);
      }
    }}
    onDragStart={event => {
      if (disabled || id === undefined) return;
      clearHover();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(SHORTCUT_MIME, `${index}:${id}`);
    }}
    onDragEnd={() => {
      clearHover();
      setOver(false);
    }}
    onDragOver={event => {
      const shortcut = event.dataTransfer.types.includes(SHORTCUT_MIME);
      if (disabled || (!shortcut && !event.dataTransfer.types.includes(SKILL_MIME) &&
        !event.dataTransfer.types.includes(RECOVERY_ITEM_MIME))) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = shortcut ? "move" : "copy";
      if (!over) clearHover();
      setOver(true);
    }}
    onDragLeave={() => setOver(false)}
    onDrop={drop}
  >
    {skill && <SkillIcon iconUrl={skill.iconUrl} />}
    {recovery && <EquipmentItemIcon kind="recovery" itemId={recovery.id} />}
    {index < 10 && <BitmapText className="ld-native-action-keycap" value={key} />}
    <SlotCooldown remaining={cooldownMs} />
  </button>{hover.tooltip}</>;
});

function StatusChip({ entry, now, onCancel }: { entry: CombatStatusDisplay; now: number; onCancel?: (id: number) => void }) {
  const tooltipId = useId();
  const { status, expiresAt } = entry;
  const removable = onCancel && canCancelPlayerStatus(entry, now);
  const remaining = expiresAt === null ? null : Math.ceil(Math.max(0, expiresAt - now) / 1000);
  const details = [
    expiresAt !== null ? "Còn " + seconds(expiresAt - now) : "Duy trì",
    status.actionLocks?.length ? "Hạn chế hành động" : null,
    status.disoriented ? "Đi loạn khi Thất Minh" : status.moveLocked ? "Hạn chế di chuyển" : null,
    status.immuneToDamage ? "Miễn sát thương" : null,
    status.immuneToControl ? "Miễn khống chế" : status.immunityGroups?.length ? "Miễn một số trạng thái" : null,
    status.stealthLevel ? "Nhận sát thương hoặc dùng kỹ năng sẽ hiện thân" : null,
    status.trapDetection ? "Dò bẫy có Tâm pháp thấp hơn" : null,
    status.rageGainPercent ? `Nhận Nộ +${status.rageGainPercent}%` : null,
    status.skillModifier?.channelPercent ? `Thời gian dẫn chiêu ${status.skillModifier.channelPercent}%` : null,
    entry.remainingSkillUses !== undefined ? `Còn ${entry.remainingSkillUses} lượt` : null,
    status.attackChain ? `Liên trảm ${entry.chainHits ?? 0}/${status.attackChain.length}` : null,
    status.revival ? `Hồi sinh với ${status.revival.hpPercent}% Huyết và ${status.revival.mpPercent}% Khí` : null,
    status.intervalMs ? "Nhịp " + seconds(status.intervalMs) : null,
    entry.absorbRemaining !== undefined ? "Lá chắn còn " + NUMBER.format(entry.absorbRemaining) : null,
  ].filter(Boolean);

  return <button
    type="button"
    className="ld-combat-status"
    data-kind={status.kind}
    aria-label={status.label}
    aria-describedby={tooltipId}
    data-combat-ui
    onContextMenu={removable ? event => {
      event.preventDefault();
      event.stopPropagation();
      onCancel(entry.instanceId);
    } : undefined}
  >
    {status.iconUrl ? <img src={status.iconUrl} alt="" draggable={false} />
      : <span className="ld-combat-status-fallback" aria-hidden="true">{status.label.slice(0, 1)}</span>}
    {remaining !== null && <small className="ld-combat-status-time" aria-hidden="true">
      {remaining <= 60 ? remaining : remaining < 3600 ? Math.ceil(remaining / 60) + "p"
        : remaining < 86400 ? Math.ceil(remaining / 3600) + "h" : Math.ceil(remaining / 86400) + "n"}
    </small>}
    <span className="ld-combat-status-tip" id={tooltipId} role="tooltip">
      <strong><BitmapText className="ld-combat-status-title" value={status.label} /></strong>
      {status.clientDescription && <span>{status.clientDescription}</span>}
      <span className="ld-combat-status-details">{details.join(" · ")}</span>
      {removable && <span>Nhấn chuột phải để hủy</span>}
    </span>
  </button>;
}

export function StatusRow({ entries, now, label, limit, className, onCancel }: {
  entries: readonly CombatStatusDisplay[]; now: number; label: string; limit: number;
  className?: string; onCancel?: (id: number) => void;
}) {
  const visible = entries.filter(({ status, expiresAt }) => !status.hiddenFromHud && (expiresAt === null || expiresAt > now)).slice(0, limit);
  if (visible.length === 0) return null;
  return <div className={className ? `ld-combat-status-row ${className}` : "ld-combat-status-row"} aria-label={label}>
    {/* Several rivals each number their own effects, so an effect number may repeat. */}
    {visible.map((entry, index) => <StatusChip key={visible.findIndex(other => other.instanceId === entry.instanceId) === index ? entry.instanceId : `${entry.instanceId}:${index}`} entry={entry} now={now} onCancel={onCancel} />)}
  </div>;
}

function TargetPanel({ state, recipient, player, petTargetSpecies, schoolName, onPracticeTarget, onPracticeAction }: {
  state: CombatState;
  recipient: Recipient;
  player?: CombatOverlayProps["player"];
  petTargetSpecies?: string;
  schoolName?: string;
  onPracticeTarget?: CombatOverlayProps["onPracticeTarget"];
  onPracticeAction?: CombatOverlayProps["onPracticeAction"];
}) {
  const self = recipient === "player";
  const pet = isPetRecipient(recipient);
  const peer = isPeerRecipient(recipient) ? state.peers?.[recipient] : undefined;
  if (isPeerRecipient(recipient) && !peer) return null;
  const mob = isMobRecipient(recipient) ? state.mobs?.[recipient] : undefined;
  const practice = recipient === "dummy" ? state.practice : undefined;
  const name = self ? player?.name || "Nhân vật" : practice ? PRACTICE_TARGET_NAMES[practice.role] : peer?.name ?? mob?.name ?? DUMMY_NAME;
  const petPortrait = pet && petTargetSpecies ? PET_VISUALS[petTargetSpecies]?.portrait : undefined;
  const portrait = self ? player?.portrait ?? luoyangPortrait() : petPortrait ?? peer?.portraitUrl ?? mob?.portraitUrl;
  const level = peer?.level ?? mob?.level ?? (self ? player?.level : undefined);
  const resources = self ? state.player : peer ?? practice ?? mob?.fighter;
  const body = self ? state.player : peer ?? practice ?? mob;
  const title = peer?.challenging ? CHALLENGING_TITLE : mob?.title;
  const ownership = mob?.claimed === undefined ? undefined : mob.claimed ? "self" : mob.claimedByOther ? "other" : "unclaimed";
  const maxHp = isMobRecipient(recipient) ? combatMobMaxHp(state, recipient) : body?.maxHp ?? 100;
  const summary = body ? undefined
    : `Huyết vô hạn · Nội thủ ${NUMBER.format(DUMMY_STATS.defense.internal)} · Ngoại thủ ${NUMBER.format(DUMMY_STATS.defense.external)} · Né tránh ${NUMBER.format(DUMMY_STATS.evasion)} · Kháng mỗi hệ ${NUMBER.format(DUMMY_STATS.defense.ice)}`;
  const gauges = [{ label: "Huyết", art: "ld-native-hp",
    value: body?.hp ?? 100, max: maxHp }];
  if (resources && !pet) gauges.push(
    { label: "Khí", art: "ld-native-mp", value: resources.mp, max: resources.maxMp },
    { label: "Nộ", art: "ld-native-sp", value: resources.rage, max: resources.maxRage },
  );
  return <section className="ld-combat-target" aria-label="Mục tiêu đã chọn" data-target={recipient}
    data-peer={peer ? "true" : undefined} data-practice={practice?.role} data-ownership={ownership} data-boss={mob?.fighter ? "true" : undefined}>
    {self && schoolName && <span className="ld-combat-target-camp" data-ld-tooltip={schoolName}>{schoolName}</span>}
    <div className="ld-combat-target-frame" aria-hidden="true" />
    <h2 className="ld-combat-target-name" data-ld-tooltip={mob?.claimed ? [title, "Thuộc về bạn"].filter(Boolean).join(" · ") : title}>
      <BitmapText className="ld-combat-target-name-text" value={name} />
    </h2>
    <div className="ld-combat-target-gauges">
      {gauges.map(({ label, art, value, max }) => {
        const current = Math.min(Math.max(0, value), max);
        return <div key={art} className="ld-combat-target-gauge" role="meter"
          data-ld-tooltip={summary ?? label + " " + NUMBER.format(current) + " / " + NUMBER.format(max)}
          aria-label={body ? label : "Huyết cọc"} aria-valuemin={0} aria-valuemax={max}
          aria-valuenow={current} aria-valuetext={body ? undefined : "Vô hạn"}>
          <i className={art} style={{ width: (max > 0 ? current / max * 100 : 0) + "%" }} aria-hidden="true" />
        </div>;
      })}
    </div>
    <span className="ld-combat-target-level" aria-hidden="true">
      {level !== undefined
        ? <BitmapText className="ld-combat-target-level-text" value={String(level)} />
        : body ? null : "∞"}
    </span>
    <span className="ld-combat-target-badge" aria-hidden="true" />
    <span className="ld-combat-target-portrait" aria-hidden="true"
      style={portrait ? { backgroundImage: `url("${portrait}")` } : undefined} />
    <span className="ld-combat-target-relation" aria-hidden="true" />
    <StatusRow entries={peer?.buffs ?? state.statuses[recipient] ?? []} now={state.now}
      label={pet ? "Hiệu ứng trân thú" : peer ? "Buff người chơi" : "Hiệu ứng mục tiêu"} limit={20} />
    {practice && onPracticeTarget && <div className="ld-combat-practice">
      <button type="button" onClick={() => onPracticeTarget(practice.role)}>Đặt lại</button>
      {practice.role === "opponent" && practice.hp > 0 && onPracticeAction && state.schoolId === 6 &&
        <button type="button" disabled={!!practice.channel} onClick={() => onPracticeAction("channel")}>Dẫn thử</button>}
      {practice.role === "opponent" && practice.hp > 0 && onPracticeAction && state.schoolId === 8 &&
        <button type="button" disabled={state.traps.some(trap => trap.opponentMastery !== undefined)}
          onClick={() => onPracticeAction("trap")}>Đặt bẫy đối thủ</button>}
      {practice.channel && <output className="ld-combat-practice-cast" aria-label="Thời gian dẫn của đối thủ">
        {seconds(practice.channel.totalMs)}
      </output>}
    </div>}
  </section>;
}

function floatLabel(event: CombatEvent) {
  if (event.kind === "miss") return event.label;
  if (event.kind === "immune") return "Miễn dịch";
  if (event.kind === "absorb") return "Hấp thu";
  if (event.amount === undefined) return event.label;
  if (event.kind === "heal") return "+" + Math.abs(event.amount);
  return "-" + Math.abs(event.amount);
}

function CombatFloat({ at, kind, text, anchor, now, npc, pet, resource, critical, aboveHeal }: {
  at: number; kind: CombatEvent["kind"] | "skill"; text: string; critical?: boolean;
  anchor?: CombatAnchor; now: number; npc?: boolean; pet?: boolean; resource?: CombatEvent["resource"]; aboveHeal?: boolean;
}) {
  const [origin, setOrigin] = useState(() => anchor && { ...anchor, delay: Math.max(0, now - at) });
  useEffect(() => {
    if (!origin && anchor) setOrigin({ ...anchor, delay: Math.max(0, now - at) });
  }, [anchor, at, now, origin]);
  if (!origin) return null;
  const healing = kind === "heal";
  const point = healing ? anchor ?? origin : origin;

  return <span
    className="ld-combat-float"
    data-kind={critical ? "critical" : kind}
    data-npc={npc || undefined}
    data-pet={pet || undefined}
    data-resource={healing ? resource ?? "hp" : undefined}
    data-above-heal={aboveHeal || undefined}
    style={{
      left: point.x + "%",
      top: point.y + "%",
      "--ld-float-delay": -origin.delay + "ms",
    } as CSSProperties}
  ><span>{text}</span></span>;
}

function FloatingEvents({ state, anchors, skills, petSkillFloats }: {
  state: CombatState;
  anchors: CombatOverlayProps["anchors"];
  skills: ReadonlyMap<number, CombatSkill>;
  petSkillFloats?: readonly PetSkillFloat[];
}) {
  return <div className="ld-combat-floats" aria-hidden="true">
    {state.events.map(event => {
      if (event.at > state.now || state.now - event.at >= COMBAT_FLOAT_MS) return null;
      if (event.kind === "cast" && event.phase === "release" && event.skillId !== undefined) {
        const skill = skills.get(event.skillId);
        if (!skill?.showCastName) return null;
        const aboveHeal = state.events.some(result => result.kind === "heal" && result.resource !== "mp" && (result.amount ?? 0) > 0
          && result.target === (event.source ?? "player") && result.skillId === event.skillId && result.at === event.at);
        return <CombatFloat key={event.id + ":" + event.at} at={event.at} kind="skill" text={skill.name}
          anchor={anchors?.[event.source ?? "player"]} now={state.now} npc={!!event.source} aboveHeal={aboveHeal} />;
      }
      if (!event.target || !FLOAT_KINDS.has(event.kind)) return null;
      if (event.amount === 0 && (event.kind === "damage" || event.kind === "heal")) return null;
      return <CombatFloat key={event.id + ":" + event.at} at={event.at}
        kind={event.kind} critical={event.critical} text={floatLabel(event)} npc={!!event.source} pet={!!event.pet}
        resource={event.resource} anchor={anchors?.[event.target]} now={state.now} />;
    })}
    {petSkillFloats?.map(event => <CombatFloat key={event.key} at={event.at} kind="skill" text={event.text}
      anchor={event.anchor} now={event.shownAt} pet />)}
  </div>;
}

function castProgress(endsAt: number, totalMs: number, now: number) {
  return Math.min(1, Math.max(0, 1 - (endsAt - now) / Math.max(1, totalMs)));
}

export function CastMeter({ cast, now, label }: { cast: Pick<ActiveCast, "endsAt" | "totalMs" | "id" | "phase">; now: number; label: string }) {
  const track = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLElement>(null);
  const light = useRef<HTMLElement>(null);
  const { endsAt, totalMs, id } = cast;
  useLayoutEffect(() => {
    if (!track.current || !fill.current || !light.current) return;
    const now = performance.now();
    const start = castProgress(endsAt, totalMs, now);
    const width = track.current.offsetWidth;
    const playback: KeyframeAnimationOptions = { duration: Math.max(0, endsAt - now), fill: "both" };
    const progress = fill.current.animate({ clipPath: [`inset(0 ${100 * (1 - start)}% 0 0)`, "inset(0 0% 0 0)"] }, playback);
    const edge = light.current.animate({
      transform: [`translateX(calc(${width * start}px - 50%))`, `translateX(calc(${width}px - 50%))`],
    }, playback);
    return () => { progress.cancel(); edge.cancel(); };
  }, [endsAt, totalMs, id]);

  return <div className="ld-combat-cast" data-phase={cast.phase} role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(castProgress(endsAt, totalMs, now) * 100)}>
    <span ref={track} className="ld-combat-cast-track" aria-hidden="true">
      <i ref={fill} className="ld-combat-cast-fill" />
      <i ref={light} className="ld-combat-cast-light" />
    </span>
    <BitmapText className="ld-combat-cast-label" value={label} />
  </div>;
}

export function SkillBook({ school, basicSkills, npcName, onClose, onCast, onFillShortcuts, placement }: {
  school: CombatSchool | undefined;
  basicSkills?: readonly CombatSkill[];
  npcName: string;
  onClose: () => void;
  onCast: (skillId: number) => void;
  onFillShortcuts?: () => void;
  placement: PanelPlacement;
}) {
  const [tab, setTab] = useState<"school" | "basic">(school ? "school" : "basic");
  const [manualId, setManualId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const hover = useSkillHover("right");
  const manuals = school?.manuals ?? [];
  const manual = manuals.find(entry => entry.id === manualId) ?? manuals[0];
  const skills = school?.skills ?? [];
  const visible = tab === "basic"
    ? [...(basicSkills ?? []), ...skills.filter(skill => !manuals.some(entry => entry.id === skill.manualId))]
    : skills.filter(skill => !manual || skill.manualId === manual.id);
  const chosenSkill = visible.find(skill => skill.id === selectedId);
  const selected = chosenSkill ?? (tab === "school" ? manual : visible[0]);
  const description = chosenSkill?.clientTooltip || selected?.clientDescription || chosenSkill?.note;

  function changeTab(next: typeof tab) {
    hover.clear();
    setSelectedId(null);
    setTab(next);
  }

  return <EquipmentPanel title={school ? (tab === "school" ? "Kỹ năng môn phái" : "Kỹ năng sơ cấp") : "Kỹ năng"}
    kind="skills" close={onClose} placement={placement}>
    {!school ? <p className="ld-combat-empty">Chưa học kỹ năng. Gặp {npcName} (187, 316) để chọn môn phái.</p> : <>
      {tab === "school" && <>
        <div className="ld-combat-sect-heading">
          <h3 className="ld-combat-sect-name">{school.name}</h3>
          <button type="button" disabled={!onFillShortcuts} onClick={onFillShortcuts}
            title="Xếp chiêu vào các ô phím tắt còn trống">Xếp vào ô nhanh</button>
        </div>
        <div className="ld-combat-manuals" aria-label="Tâm pháp">
          {manuals.map(entry => <button type="button" key={entry.id} aria-label={entry.name}
            aria-pressed={entry.id === manual?.id} {...hover.bind(entry)}
            onClick={() => { setManualId(entry.id); setSelectedId(null); }}>
            <SkillIcon iconUrl={entry.iconUrl} />
            {!entry.iconUrl && <span className="ld-combat-slot-short" aria-hidden="true">{entry.name[0]}</span>}
          </button>)}
          {Array.from({ length: Math.max(0, 8 - manuals.length) }, (_, index) =>
            <SkillIcon key={index} />)}
        </div>
      </>}
      <div className="ld-combat-skill-list" aria-label={tab === "school" ? "Chiêu thức của tâm pháp" : "Kỹ năng sơ cấp"}
        onScroll={() => hover.clear()}>
        {visible.map(skill => <button className="ld-combat-skill-row" type="button" key={skill.id}
          aria-label={skill.name} aria-pressed={selected === skill} data-availability={skill.support}
          data-item-draggable={canAssignShortcut(skill)} {...hover.bind(skill)}
          onClick={() => setSelectedId(skill.id)}
          onDoubleClick={() => { if (canAssignShortcut(skill)) onCast(skill.id); }}
          onContextMenu={event => {
            event.preventDefault();
            hover.clear();
            if (canAssignShortcut(skill)) onCast(skill.id);
          }}
          onDragStart={event => {
            if (!canAssignShortcut(skill)) return;
            hover.clear();
            event.dataTransfer.effectAllowed = "copy";
            event.dataTransfer.setData(SKILL_MIME, String(skill.id));
          }}>
          <SkillIcon iconUrl={skill.iconUrl} />
          {!skill.iconUrl && <span className="ld-combat-slot-short" aria-hidden="true">{skill.name[0]}</span>}
        </button>)}
        {Array.from({ length: Math.max(0, 5 - visible.length) }, (_, index) => <SkillIcon key={index} />)}
      </div>
      {selected && <>
        <div className="ld-combat-skill-detail">
          <SkillIcon iconUrl={selected.iconUrl} />
          <div>
            <strong>{selected.name}</strong>
            <div>{"lastSegment" in selected ? "Tâm pháp " + selected.lastSegment
              : selected.manualRequirement ? "Tâm pháp yêu cầu " + selected.manualRequirement : skillTiming(selected)}</div>
          </div>
        </div>
        {description && <p className="ld-combat-book-description ld-super-tooltip-text-frame">
          <SkillTooltipText value={description} />
        </p>}
        {chosenSkill?.note && description !== chosenSkill.note && <p className="ld-combat-book-description ld-combat-book-support">
          {chosenSkill.support === "unavailable" ? "Chưa thi triển được. " :
            chosenSkill.support === "partial" ? "Mô phỏng một phần. " : ""}{chosenSkill.note}
        </p>}
      </>}
      {hover.tooltip}
    </>}
    <div className="ld-combat-book-tabs" aria-label="Loại kỹ năng">
      <button type="button" aria-pressed={tab === "basic"} onClick={() => changeTab("basic")}>Sơ cấp</button>
      <button type="button" aria-pressed={tab === "school"} onClick={() => changeTab("school")}>Môn phái</button>
      <button type="button" disabled>Nghề</button>
    </div>
  </EquipmentPanel>;
}

export function CombatSchoolDialog({ schools, currentSchoolId, npcName, onClose, onJoin }: {
  schools: CombatSchool[];
  currentSchoolId: number | null;
  npcName: string;
  onClose: () => void;
  onJoin: (schoolId: number) => void;
}) {
  return <NpcMenuWindow title={npcName} className="ld-combat-school-dialog" onClose={onClose}>
    <div className="ld-equip-npc-content">
      <p className="ld-equip-npc-greeting">
        <BitmapWords className="ld-equip-npc-text"
          value={currentSchoolId === null ? "Chọn môn phái để gia nhập." : "Chọn môn phái muốn chuyển sang."} />
      </p>
      <nav className="ld-equip-npc-menu" aria-label="Chọn môn phái">
        {schools.map(school => <button
          key={school.id}
          type="button"
          aria-pressed={currentSchoolId === school.id}
          onClick={() => onJoin(school.id)}
        >
          <BitmapText className="ld-equip-npc-text" value={school.name} />
        </button>)}
      </nav>
    </div>
    <footer className="ld-equip-npc-actions">
      <button type="button" disabled><BitmapText className="ld-equip-npc-text" value="Nhận" /></button>
      <button type="button" disabled><BitmapText className="ld-equip-npc-text" value="Tiếp" /></button>
      <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
    </footer>
  </NpcMenuWindow>;
}

export function CombatOverlay({
  state, catalog, onPracticeTarget, onPracticeAction, anchors, petSkillFloats, player, petTargetSpecies, onCancelBuff,
}: CombatOverlayProps) {
  const school = catalog.schools.find(entry => entry.id === state.schoolId);
  const skills = useMemo(() => new Map([...(catalog.basicSkills ?? []), ...catalog.schools.flatMap(entry => entry.skills)]
    .map(skill => [skill.id, skill] as const)), [catalog]);
  const cast = state.cast;
  const castSkill = activeCastSkill(state, catalog);

  return <div className="ld-combat-overlay">
    {(state.statuses.player.length > 0 || state.schoolId === 2) && <aside className="ld-combat-self-status" aria-label="Hiệu ứng bản thân">
      {state.schoolId === 2 && <span className="ld-combat-combo" data-ld-tooltip="Mỗi 3 điểm tạo 1 đoạn Liên Kích">
        Liên Kích {state.comboPoints}/{combatComboCapacity(state)}
      </span>}
      <StatusRow entries={state.statuses.player} now={state.now} label="Buff và hạn chế" limit={24} onCancel={onCancelBuff} />
    </aside>}
    {state.selectedTarget && <TargetPanel key={state.selectedTarget} state={state} recipient={state.selectedTarget}
      player={player} petTargetSpecies={petTargetSpecies} schoolName={school?.name}
      onPracticeTarget={onPracticeTarget} onPracticeAction={onPracticeAction} />}
    <FloatingEvents state={state} anchors={anchors} skills={skills} petSkillFloats={petSkillFloats} />
    {cast && <CastMeter
      cast={cast}
      now={state.now}
      label={castSkill?.name ?? "Kỹ năng"}
    />}
  </div>;
}
