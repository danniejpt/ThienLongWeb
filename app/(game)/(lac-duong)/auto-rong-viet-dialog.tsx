import { useEffect, useId, useMemo, useRef, type RefObject } from "react";
import type { CombatCatalog } from "@/lib/lac-duong-combat/model";
import { autoAttackOptions, autoRecoveryOptions, type AutoRecoveryRule, type AutoRongVietSettings,
  type RecoveryResource } from "./auto-rong-viet";
import type { EquipmentState } from "./equipment-state";
import type { WindowPoint } from "./equipment-window-layout";
import { BitmapText } from "./hud-font";
import "./auto-rong-viet.css";

const THRESHOLDS = [10, 20, 30, 40, 50, 60, 70, 80, 90].map(id => ({ id, label: `< ${id}%` }));
const TAGLINE = "Auto Rồng Việt - Auto Tốt Nhất Trên Thị Trường";
type Choice = { id: number; label: string; disabled?: boolean };

function AutoSelect({ label, empty, value, choices, onChange }: {
  label: string;
  empty: string;
  value: number | null;
  choices: readonly Choice[];
  onChange: (value: number | null) => void;
}) {
  const selected = choices.find(choice => choice.id === value);
  return (
    <span className="ld-auto-combo">
      <span className="ld-auto-combo-text" aria-hidden="true"><BitmapText className="ld-auto-text" value={selected?.label ?? empty} /></span>
      <select className="ld-auto-select" aria-label={label} data-ld-tooltip={selected?.label ?? empty}
        value={selected?.id ?? ""} onChange={event => onChange(event.currentTarget.value ? Number(event.currentTarget.value) : null)}>
        <option value="">{empty}</option>
        {choices.map(choice => <option key={choice.id} value={choice.id} disabled={choice.disabled}>{choice.label}</option>)}
      </select>
    </span>
  );
}

function RecoveryRow({ equipment, resource, rule, onChange }: {
  equipment: EquipmentState;
  resource: RecoveryResource;
  rule: AutoRecoveryRule;
  onChange: (rule: AutoRecoveryRule) => void;
}) {
  const label = resource === "hp" ? "Hồi máu" : "Hồi khí";
  const items: Choice[] = autoRecoveryOptions(equipment, resource).map(item => ({ id: item.id, label: item.name }));
  if (rule.itemId !== null && !items.some(item => item.id === rule.itemId)) {
    items.push({ id: rule.itemId, label: "Dược phẩm không có sẵn", disabled: true });
  }
  return (
    <div className="ld-auto-recovery-row">
      <BitmapText className="ld-auto-text" value={label} />
      <AutoSelect label={`Ngưỡng ${label.toLowerCase()}`} empty="Không" value={rule.below || null} choices={THRESHOLDS}
        onChange={below => onChange({ ...rule, below: below ?? 0 })} />
      <AutoSelect label={`Dược phẩm ${label.toLowerCase()}`} empty="Tự chọn trong tay nải" value={rule.itemId} choices={items}
        onChange={itemId => onChange({ ...rule, itemId })} />
    </div>
  );
}

type AutoRongVietDialogProps = {
  settings: AutoRongVietSettings;
  equipment: EquipmentState;
  catalog: CombatCatalog;
  schoolId: number | null;
  position: RefObject<WindowPoint | null>;
  onChange: (settings: AutoRongVietSettings) => void;
  onClose: () => void;
};

function placeDialog(dialog: HTMLDialogElement, point: WindowPoint | null): WindowPoint {
  const { width, height } = dialog.getBoundingClientRect();
  const maxX = window.innerWidth - width;
  const maxY = window.innerHeight - height;
  const x = Math.max(0, Math.min(point?.x ?? maxX / 2, maxX));
  const y = Math.max(0, Math.min(point?.y ?? maxY / 2, maxY));
  const zoom = width / dialog.offsetWidth;
  dialog.style.translate = `${x / zoom}px ${y / zoom}px`;
  return { x, y };
}

export function AutoRongVietDialog({ settings, equipment, catalog, schoolId, position, onChange, onClose }: AutoRongVietDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titlebar = useRef<HTMLElement>(null);
  const title = useId();
  const skills = useMemo(() => autoAttackOptions(catalog, schoolId)
    .map(skill => ({ id: skill.id, label: skill.name })), [catalog, schoolId]);

  useEffect(() => {
    const dialog = ref.current;
    const header = titlebar.current;
    if (!dialog || !header) return;
    const events = new AbortController();
    const { signal } = events;
    let drag: { id: number; offset: WindowPoint } | undefined;

    dialog.showModal();
    const { offsetWidth: width, offsetHeight: height } = dialog;
    const fit = () => {
      const scale = Math.max(0.1, Math.min(1, (window.innerWidth - 12) / width, (window.innerHeight - 12) / height));
      dialog.style.setProperty("--ld-auto-zoom", String(scale));
      const point = placeDialog(dialog, position.current);
      if (position.current) position.current = point;
    };

    header.addEventListener("pointerdown", event => {
      if (drag || event.button !== 0 || (event.target instanceof Element && event.target.closest("button"))) return;
      const { left, top } = dialog.getBoundingClientRect();
      drag = { id: event.pointerId, offset: { x: event.clientX - left, y: event.clientY - top } };
      header.setPointerCapture(event.pointerId);
      event.preventDefault();
    }, { signal });
    window.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      if ((event.buttons & 1) === 0) {
        drag = undefined;
        return;
      }
      position.current = placeDialog(dialog, { x: event.clientX - drag.offset.x, y: event.clientY - drag.offset.y });
    }, { capture: true, signal });
    const endDrag = (event: PointerEvent) => {
      if (drag?.id === event.pointerId) drag = undefined;
    };
    window.addEventListener("pointerup", endDrag, { capture: true, signal });
    window.addEventListener("pointercancel", endDrag, { capture: true, signal });
    header.addEventListener("lostpointercapture", endDrag, { signal });

    fit();
    window.addEventListener("resize", fit, { signal });
    return () => {
      events.abort();
      dialog.close();
    };
  }, [position]);

  function close() {
    ref.current?.close();
    onClose();
  }

  return (
    <dialog ref={ref} className="ld-auto-dialog" aria-labelledby={title} onCancel={event => {
      event.preventDefault();
      close();
    }}>
      <header ref={titlebar} className="ld-auto-titlebar">
        <h2 id={title}>Auto Rồng Việt</h2>
        <button type="button" className="ld-auto-title-close" aria-label="Đóng Auto Rồng Việt" onClick={close}>×</button>
      </header>
      <section className="ld-auto-section ld-auto-section--recovery" aria-label="Tự hồi máu và khí">
        <RecoveryRow equipment={equipment} resource="hp" rule={settings.hp}
          onChange={hp => onChange({ ...settings, hp })} />
        <RecoveryRow equipment={equipment} resource="mp" rule={settings.mp}
          onChange={mp => onChange({ ...settings, mp })} />
      </section>
      <section className="ld-auto-section ld-auto-section--attack" aria-label="Kỹ năng tấn công">
        <label className="ld-auto-check">
          <input type="checkbox" checked={settings.attack}
            onChange={event => onChange({ ...settings, attack: event.currentTarget.checked })} />
          <BitmapText className="ld-auto-text" value="Tự đánh" />
        </label>
        {settings.skills.map((skillId, index) => {
          const label = `Kỹ năng ${index + 1}`;
          return (
            <div className="ld-auto-skill-row" key={index}>
              <BitmapText className="ld-auto-text" value={label} />
              <AutoSelect label={label} empty="Không chọn" value={skillId}
                choices={skills.map(skill => ({ ...skill, disabled: skill.id !== skillId && settings.skills.includes(skill.id) }))}
                onChange={id => onChange({ ...settings, skills: settings.skills.map((skill, slot) => slot === index ? id : skill) })} />
            </div>
          );
        })}
      </section>
      <section className="ld-auto-section ld-auto-section--loot" aria-label="Nhặt vật phẩm">
        <label className="ld-auto-check">
          <input type="checkbox" checked={settings.loot}
            onChange={event => onChange({ ...settings, loot: event.currentTarget.checked })} />
          <BitmapText className="ld-auto-text" value="Tự nhặt bọc" />
        </label>
      </section>
      <div className="ld-auto-caption">
        <BitmapText className="ld-auto-text" value={TAGLINE} />
        <BitmapText className="ld-auto-text" value="Gia hạn auto Rồng Việt đại lý Hoanini: 0977288450" />
      </div>
      <footer className="ld-auto-actions">
        <button type="button" className="ld-auto-close" onClick={close}><BitmapText className="ld-auto-text" value="Đóng" /></button>
        <button type="button" className="ld-auto-toggle" onClick={() => onChange({ ...settings, enabled: !settings.enabled })}>
          <BitmapText className="ld-auto-text" value={settings.enabled ? "Tắt Auto" : "Bật Auto"} />
        </button>
      </footer>
    </dialog>
  );
}
