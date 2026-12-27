import { useState } from "react";
import { APTITUDE_ROLL_MAX, APTITUDE_STATS, aptitudeFee, aptitudeLow, aptitudePercent, ENHANCE_LOW_GEAR, ENHANCE_MAX, ENHANCE_SCROLLS, ENHANCE_SET_LEVELS, ENHANCE_SET_PIECES,
  ENHANCE_SETS, ENHANCE_STEPS, ENHANCE_SUPREME, enhanceChance, enhanceEssence, enhancePercent, enhancePierce, enhanceSetTier, enhanceSure, enhanceTransferFee, REFINE_MATERIALS } from "@/lib/lac-duong-combat/refinement";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { EQUIPMENT_TEMPLATES, equipmentSlotIds, gearBase, isPlainGear, materialCount, ownedGear, refinableGear, STAT_LABELS, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { FORGE_NPCS } from "./forge-npcs";
import { Money } from "./money";
import { Choices, Fee, fmt, Icon, Material, statText, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

type TabProps = UpgradeTabProps<EquipmentItem>;

const TABS = [
  { id: "identify", label: "Giám định" },
  { id: "enhance", label: "Cường hóa" },
  { id: "transfer", label: "Chuyển" },
  { id: "aptitude", label: "Tư chất" },
] as const;

export const gearTemplate = (item: EquipmentItem) => EQUIPMENT_TEMPLATES.get(item.itemId)!;
export const gearLabel = (item: EquipmentItem) => `${gearTemplate(item).name}${item.enhance ? ` +${item.enhance}` : ""}${item.unidentified ? " (chưa giám định)" : ""}`;
export const NotIdentified = () => <p className="ld-token-short">Hãy giám định trang bị này trước.</p>;

/** Gear for the same place that can receive what this one carries. */
export function samePlaceGear(state: EquipmentState, item: EquipmentItem, owned = ownedGear) {
  const place = equipmentSlotIds(gearTemplate(item).equipPoint)[0];
  return owned(state).filter(other => other.id !== item.id && !other.locked && !other.unidentified && equipmentSlotIds(gearTemplate(other).equipPoint)[0] === place);
}

function IdentifyTab({ state, item, busy, run }: TabProps) {
  if (!item.unidentified) return <p>{isPlainGear(gearTemplate(item)) ? "Trang bị này đã được giám định." : "Vật phẩm này không cần giám định."}</p>;
  return <>
    <p>Trang bị rơi từ boss và sự kiện cần giám định để hiện thuộc tính và mặc được. Bấm chuột phải vào món đồ trong Tay nải cũng giám định được.</p>
    <Material {...{ state, busy, run }} material={REFINE_MATERIALS.scroll} need={1} />
    <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, REFINE_MATERIALS.scroll)} onClick={() => run({ type: "refineIdentify", itemId: item.id })}>Giám định</button>
  </>;
}

function EnhanceTab({ state, item, busy, run }: TabProps) {
  const level = item.enhance ?? 0, [goal, setGoal] = useState(1), [tries, setTries] = useState(1);
  const { equipPoint: point, requiredLevel } = gearTemplate(item), target = Math.max(goal, Math.min(ENHANCE_MAX, level + 1));
  if (item.unidentified) return <NotIdentified />;
  const step = ENHANCE_STEPS[level], fails = item.enhanceFails ?? 0, base = enhanceEssence(requiredLevel, level);
  const essence = base === REFINE_MATERIALS.essence ? { ...base, source: "Rơi từ quái Tung Sơn, boss và sự kiện" } : base;
  const pierce = (at: number) => Object.entries(enhancePierce(point, at)).map(([stat, value]) => `, ${statText(stat, value)}`).join("");
  const goals = [level + 1, ...[ENHANCE_SUPREME, 20, 30, 40, 50, 60, 70, 80, 90, ENHANCE_MAX].filter(goal => goal > level + 1)];
  const scrolls = ENHANCE_SCROLLS.filter(scroll => scroll.level > level && materialCount(state, scroll));
  return <>
    <p>Đang +{level}: chỉ số cơ bản tăng {enhancePercent(point, level)}%{pierce(level)}.</p>
    {!step ? <p>Trang bị đã cường hóa đến cấp cao nhất.</p> : <>
      <p>+{level + 1}: tăng {enhancePercent(point, level + 1)}%{pierce(level + 1)}. Tỷ lệ thành công {fmt(enhanceChance(level, fails) / 100)}%. Thất bại không giảm cấp và làm tỷ lệ lần sau cao hơn.
        {enhanceSure(level) > 1 && ` Chắc chắn thành công sau nhiều nhất ${fmt(enhanceSure(level) - fails)} lần nữa.`}</p>
      <Choices label="Dừng khi đạt" value={goals.includes(target) ? target : goals[0]} onChoose={setGoal} options={goals.map(value => ({ value, label: `+${value}` }))} />
      <Choices label="Số lần" value={tries} onChoose={setTries} options={[1, 10, 100, 500].map(value => ({ value, label: `${value} lần` }))} />
      <Material {...{ state, busy, run }} material={essence} need={1} />
      <Fee><Money copper={step.fee} />, mỗi lần 1 {essence.name}</Fee>
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, essence) || state.wallet.gold < step.fee}
        onClick={() => run({ type: "refineEnhance", itemId: item.id, target, tries })}>Cường hóa đến +{target}</button>
      {scrolls.map(scroll => <button key={scroll.itemId} type="button" disabled={busy} onClick={() => run({ type: "refineScroll", itemId: item.id, level: scroll.level })}>
        Dùng {scroll.name}: lên thẳng +{scroll.level}</button>)}
    </>}
    {ENHANCE_SETS.map(({ name, group, slots, tiers, pierced }) => {
      const reached = enhanceSetTier(slots, state.equipped), shown = tiers[Math.max(0, reached - 1)];
      return <p key={name} className={reached ? undefined : "ld-token-dim"}>{name} {reached}/{tiers.length}: {ENHANCE_SET_PIECES} món đang mặc ({group}) cùng đạt +{ENHANCE_SET_LEVELS.join(", +")}.
        {` ${reached ? "Đang có" : "Bậc đầu"}: ${Object.entries(shown.stats).map(([stat, value]) => statText(stat, value)).join(", ")}${shown.pierce ? `, ${STAT_LABELS[pierced]} +${shown.pierce}%` : ""}.`}</p>;
    })}
  </>;
}

function TransferTab({ state, item, busy, run }: TabProps) {
  const [chosen, setChosen] = useState("");
  const level = item.enhance ?? 0;
  if (item.unidentified) return <NotIdentified />;
  if (!level) return <p>Hãy chọn trang bị đã cường hóa ở phía trên để chuyển sang món khác.</p>;
  const low = (gear: EquipmentItem) => gearTemplate(gear).requiredLevel < ENHANCE_LOW_GEAR;
  const targets = samePlaceGear(state, item, refinableGear).filter(other => (other.enhance ?? 0) < level && low(other) === low(item));
  return <>
    <p>Chuyển +{level} sang một món cùng loại đang có cấp thấp hơn. Trang bị này trở về +0.</p>
    {!targets.length ? <p className="ld-token-dim">Không có trang bị cùng loại phù hợp.</p> : <>
      <div className="ld-token-swap"><select aria-label="Trang bị nhận" value={chosen} onChange={event => setChosen(event.target.value)}>
        <option value="">Chọn trang bị nhận</option>
        {targets.map(other => <option key={other.id} value={other.id}>{gearLabel(other)}</option>)}
      </select></div>
      <Fee><Money copper={enhanceTransferFee(level)} />, chắc chắn thành công</Fee>
      <button type="button" className="ld-token-main" disabled={busy || !targets.some(({ id }) => id === chosen) || state.wallet.gold < enhanceTransferFee(level)}
        onClick={() => run({ type: "refineTransfer", itemId: item.id, targetId: chosen })}>Chuyển cường hóa</button>
    </>}
  </>;
}

function AptitudeTab({ state, item, busy, run }: TabProps) {
  const template = gearTemplate(item), base = gearBase(item), { aptitude } = item, fee = aptitudeFee(template.requiredLevel, !!aptitude);
  if (template.trungLau) return <p>Trùng Lâu không có tư chất.</p>;
  if (item.unidentified) return <NotIdentified />;
  return <>
    <p>Tư chất tăng thêm chỉ số cơ bản của trang bị. Mỗi loại từ {aptitudeLow(!!template.artifact)} đến {APTITUDE_ROLL_MAX} điểm. Chỉ loại có trên món đồ mới có tác dụng.</p>
    {aptitude && <table className="ld-token-table"><thead><tr><th>Tư chất</th><th>Điểm</th><th>Tăng</th></tr></thead><tbody>
      {APTITUDE_STATS.map((stat, index) => <tr key={stat} aria-current={base[stat] ? true : undefined}>
        <th>{STAT_LABELS[stat]}</th><td>{aptitude[index]}</td><td>{aptitudePercent(stat, aptitude[index])}%</td>
      </tr>)}
    </tbody></table>}
    {aptitude && <Material {...{ state, busy, run }} material={REFINE_MATERIALS.sand} need={1} />}
    <Fee><Money copper={fee} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || state.wallet.gold < fee || (!!aptitude && !materialCount(state, REFINE_MATERIALS.sand))}
      onClick={() => run({ type: "refineAptitude", itemId: item.id })}>{aptitude ? "Giám định lại" : "Giám định tư chất"}</button>
  </>;
}

const PANELS = { identify: IdentifyTab, enhance: EnhanceTab, transfer: TransferTab, aptitude: AptitudeTab };

export function RefineDialog({ state, send, onClose }: {
  state: EquipmentState; send: (intent: EquipmentIntent) => Promise<ActionResult>; onClose: () => void;
}) {
  return <UpgradeDialog npc={FORGE_NPCS.refine.name} subject="trang bị" {...{ state, send, onClose }} items={refinableGear(state)} tabs={TABS} panels={PANELS} optionLabel={gearLabel}
    summary={(item, name) => <>
      <Icon name={gearTemplate(item).icon} size={48} />
      <div>{name ?? <strong>{gearLabel(item)}</strong>}<br />{gearTemplate(item).equipmentTypeName}, cấp {gearTemplate(item).requiredLevel}</div>
    </>}
    empty={() => <p>Hãy mang theo một món trang bị rồi quay lại.</p>} />;
}
