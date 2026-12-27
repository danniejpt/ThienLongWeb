import { useState } from "react";
import { ADVANCE_FEE, ADVANCE_LEVEL, advanceCap, advanceLeft, advanceNeed, advanceRefund, advanceTool, ENGRAVING_COMPOSE_FEE, ENGRAVING_FEATURES, ENGRAVING_LEVEL,
  ENGRAVING_MATERIALS, ENGRAVING_MAX_COUNT, ENGRAVING_MAX_LEVEL, ENGRAVING_REMOVE_FEE, ENGRAVING_TRANSFER_FEE, ENGRAVINGS, engravingIcon, engravingProduct, engravingRaiseCost,
  engravingText, FEATURE_ADVANCE, FEATURE_MAX_LEVEL, FEATURE_STEPS, featureValue, fitsEngraving, USABLE_FEATURES, type EngravingData } from "@/lib/lac-duong-combat/engraving";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { MATERIAL_ITEMS, materialCount, ownedGear, STAT_LABELS, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { FORGE_NPCS } from "./forge-npcs";
import { Money } from "./money";
import { gearLabel, gearTemplate, NotIdentified, samePlaceGear } from "./refine-dialog";
import { Choices, Fee, fmt, Icon, Material, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

type TabProps = UpgradeTabProps<EquipmentItem>;

const TABS = [
  { id: "carve", label: "Khắc" },
  { id: "compose", label: "Hợp thành" },
  { id: "advance", label: "Tinh hội" },
  { id: "feature", label: "Đặc tính" },
] as const;
const MATERIALS = ENGRAVING_MATERIALS;
const text = (engraving: EngravingData) => engravingText(engraving, stat => STAT_LABELS[stat]);

function CarveTab({ state, item, busy, run }: TabProps) {
  const [chosen, setChosen] = useState(""), [target, setTarget] = useState("");
  const { engraving } = item, point = gearTemplate(item).equipPoint;
  if (item.unidentified) return <NotIdentified />;
  if (!engraving) {
    const products = [...new Set(state.bag.materials.flatMap(entry => entry?.kind === "material" ? entry.itemId : []))].flatMap(itemId => {
      const product = engravingProduct(itemId);
      return product && fitsEngraving(product.kind, point) ? [{ itemId, ...product }] : [];
    });
    return <>
      <p>Chọn điêu văn hợp với món đồ này để khắc. Chưa có thì mở mục Hợp thành.</p>
      {products.length ? <div className="ld-token-swap"><select aria-label="Điêu văn" value={chosen} onChange={event => setChosen(event.target.value)}>
        <option value="">Chọn điêu văn trong Tay nải</option>
        {products.map(({ itemId, kind, level }) => <option key={itemId} value={itemId}>{ENGRAVINGS[kind].name} cấp {level}: {text({ kind, level })}</option>)}
      </select></div> : <p className="ld-token-dim">Tay nải chưa có điêu văn phù hợp.</p>}
      <Material {...{ state, busy, run }} material={MATERIALS.solvent} need={1} />
      <button type="button" className="ld-token-main" disabled={busy || !products.some(({ itemId }) => String(itemId) === chosen) || !materialCount(state, MATERIALS.solvent)}
        onClick={() => run({ type: "engravingApply", itemId: item.id, product: Number(chosen) })}>Khắc điêu văn</button>
    </>;
  }
  const cost = engravingRaiseCost(engraving), targets = samePlaceGear(state, item).filter(other => !other.engraving && fitsEngraving(engraving.kind, gearTemplate(other).equipPoint));
  return <>
    <p className="ld-token-line">{ENGRAVINGS[engraving.kind].name} cấp {engraving.level}: {text(engraving)}</p>
    {engraving.level >= ENGRAVING_MAX_LEVEL ? <p>Điêu văn đã đạt cấp cao nhất.</p> : <>
      <p>Cấp {engraving.level + 1}: {text({ ...engraving, level: engraving.level + 1 })}</p>
      <Material {...{ state, busy, run }} material={MATERIALS.silk} need={cost} />
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, MATERIALS.silk) < cost} onClick={() => run({ type: "engravingRaise", itemId: item.id })}>Nâng cấp</button>
    </>}
    <hr />
    <Material {...{ state, busy, run }} material={MATERIALS.powder} need={1} />
    <Fee><Money copper={ENGRAVING_REMOVE_FEE} />. Điêu văn về Tay nải, giữ nguyên cấp.</Fee>
    <button type="button" disabled={busy || !!engraving.advance || !materialCount(state, MATERIALS.powder) || state.wallet.gold < ENGRAVING_REMOVE_FEE}
      onClick={() => run({ type: "engravingRemove", itemId: item.id })}>{engraving.advance ? "Cần hồi thoái tinh hội để tháo" : "Tháo điêu văn"}</button>
    {targets.length > 0 && <>
      <div className="ld-token-swap"><select aria-label="Trang bị nhận điêu văn" value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">Chuyển sang trang bị cùng loại</option>
        {targets.map(other => <option key={other.id} value={other.id}>{gearLabel(other)}</option>)}
      </select>
      <button type="button" disabled={busy || !targets.some(({ id }) => id === target) || state.wallet.gold < ENGRAVING_TRANSFER_FEE}
        onClick={() => run({ type: "engravingTransfer", itemId: item.id, targetId: target })}>Chuyển</button></div>
      <Fee><Money copper={ENGRAVING_TRANSFER_FEE} />. Giữ nguyên cấp, tinh hội và đặc tính.</Fee>
    </>}
  </>;
}

function ComposeTab({ state, item, busy, run }: TabProps) {
  const point = gearTemplate(item).equipPoint;
  const kinds = ENGRAVINGS.filter(kind => fitsEngraving(kind.id, point));
  const [chosen, setKind] = useState(kinds[0]?.id), [count, setCount] = useState(1);
  const kind = kinds.find(({ id }) => id === chosen);
  if (!kind) return <p>Món đồ này không khắc được điêu văn.</p>;
  const blueprint = MATERIAL_ITEMS.get(kind.blueprintId)!, fee = ENGRAVING_COMPOSE_FEE * count;
  const enough = materialCount(state, blueprint) >= count && materialCount(state, MATERIALS.dye) >= kind.dye * count && materialCount(state, MATERIALS.paper) >= kind.paper * count;
  return <>
    <div className="ld-token-swap"><select aria-label="Loại điêu văn" value={kind.id} onChange={event => setKind(Number(event.target.value))}>
      {kinds.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select></div>
    <p>Cấp 1: {text({ kind: kind.id, level: 1 })}. Cấp 10: {text({ kind: kind.id, level: 10 })}.</p>
    <Choices label="Số lượng" value={count} onChoose={setCount} options={[1, 5, 10].map(value => ({ value, label: `${value} cái` }))} />
    <Material {...{ state, busy, run }} material={{ ...blueprint, price: 50 }} need={count} />
    <Material {...{ state, busy, run }} material={MATERIALS.dye} need={kind.dye * count} />
    {kind.paper > 0 && <Material {...{ state, busy, run }} material={MATERIALS.paper} need={kind.paper * count} />}
    <Fee><Money copper={fee} />, chắc chắn thành công</Fee>
    <button type="button" className="ld-token-main" disabled={busy || !enough || state.wallet.gold < fee} onClick={() => run({ type: "engravingCompose", kind: kind.id, count })}>Hợp thành</button>
  </>;
}

function AdvanceTab({ state, item, busy, run }: TabProps) {
  const [fine, setFine] = useState(0), [count, setCount] = useState(100);
  const { engraving } = item;
  if (!engraving) return <p>Hãy khắc điêu văn vào trang bị này trước.</p>;
  if (!engraving.advance) {
    const tool = advanceTool(gearTemplate(item).equipPoint)!;
    return <>
      <p>Điêu văn từ cấp {ADVANCE_LEVEL} mở được tinh hội. Mỗi cấp tinh hội tăng thêm thuộc tính, tối đa bằng 5 lần cấp điêu văn.</p>
      {engraving.level < ADVANCE_LEVEL && <p className="ld-token-short">Điêu văn đang ở cấp {engraving.level}.</p>}
      <Material {...{ state, busy, run }} material={tool} need={1} />
      <Fee><Money copper={ADVANCE_FEE} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || engraving.level < ADVANCE_LEVEL || !materialCount(state, tool) || state.wallet.gold < ADVANCE_FEE}
        onClick={() => run({ type: "engravingAdvance", itemId: item.id })}>Mở tinh hội</button>
    </>;
  }
  const left = advanceLeft(engraving), silk = fine ? MATERIALS.spiritSilk : MATERIALS.silk, need = Math.min(count, Math.ceil(left / (fine ? 5 : 1)));
  const refund = advanceRefund(engraving);
  return <>
    <p>Tinh hội cấp {engraving.advance}/{advanceCap(engraving.level)}{left > 0 && `, ${fmt(engraving.exp ?? 0)}/${fmt(advanceNeed(engraving.advance))} điểm`}. Đang có: {text(engraving)}.</p>
    {left ? <>
      <Choices label="Nguyên liệu" value={fine} onChoose={setFine} options={[{ value: 0, label: "Kim Tàm Ti (+1)" }, { value: 1, label: "Linh Tàm Ti (+5)" }]} />
      <Choices label="Số lượng" value={count} onChoose={setCount} options={[10, 100, 1000, ENGRAVING_MAX_COUNT].map(value => ({ value, label: value === ENGRAVING_MAX_COUNT ? "Tối đa" : fmt(value) }))} />
      <Material {...{ state, busy, run }} material={silk} need={need} />
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, silk)} onClick={() => run({ type: "engravingTemper", itemId: item.id, fine: !!fine, count: need })}>Tăng tinh hội</button>
    </> : <p>{engraving.level >= ENGRAVING_MAX_LEVEL ? "Tinh hội đã đạt cấp cao nhất." : "Hãy nâng cấp điêu văn để tăng tiếp."}</p>}
    <hr />
    <p className="ld-token-dim">Hồi thoái trả lại Tinh Hội Thạch và {fmt(refund.silk)} Linh Tàm Ti. Phí {fmt(refund.knb)} KNB.</p>
    <button type="button" disabled={busy || state.wallet.knb < refund.knb}
      onClick={() => { if (window.confirm("Tinh hội và đặc tính của điêu văn này sẽ mất. Tiếp tục?")) run({ type: "engravingRevert", itemId: item.id }); }}>Hồi thoái tinh hội</button>
  </>;
}

function FeatureTab({ state, item, busy, run }: TabProps) {
  const { engraving } = item;
  const [chosen, setChosen] = useState(engraving?.feature ?? USABLE_FEATURES[0].id);
  const feature = ENGRAVING_FEATURES[chosen], level = state.engravingFeatures?.[chosen] ?? 0, step = FEATURE_STEPS[level];
  const book = MATERIAL_ITEMS.get(feature.bookId)!;
  return <>
    <p className="ld-token-dim">Đặc tính học một lần dùng cho mọi điêu văn. Mỗi điêu văn có tinh hội từ cấp {FEATURE_ADVANCE} gắn được một đặc tính. Đặc tính giống nhau được cộng dồn đến mức tối đa.</p>
    <div className="ld-token-skills">
      <ul>{USABLE_FEATURES.map(({ id, name }) => <li key={id}>
        <button type="button" aria-pressed={id === chosen} data-known={!!state.engravingFeatures?.[id]} onClick={() => setChosen(id)}>{name}{state.engravingFeatures?.[id] ? ` (cấp ${state.engravingFeatures[id]})` : ""}</button>
      </li>)}</ul>
      <div>
        {level > 0 && <p>Cấp {level}: {feature.text(featureValue(chosen, level))}.</p>}
        {level < FEATURE_MAX_LEVEL && <p>Cấp {level + 1}: {feature.text(featureValue(chosen, level + 1))}.</p>}
        <p className="ld-token-dim">Cộng dồn tối đa {fmt(feature.cap / feature.divisor)}.</p>
      </div>
    </div>
    {step && <>
      <Material {...{ state, busy, run }} material={book} need={step.books} />
      {step.paint > 0 && <Material {...{ state, busy, run }} material={MATERIALS.featurePaint} need={step.paint} />}
      <Fee><Money copper={step.fee} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, book) < step.books || materialCount(state, MATERIALS.featurePaint) < step.paint || state.wallet.gold < step.fee}
        onClick={() => run({ type: "engravingLearn", feature: chosen })}>{level ? "Nâng đặc tính" : "Học đặc tính"}</button>
    </>}
    <hr />
    <p>{engraving?.feature ? `Đang gắn: ${ENGRAVING_FEATURES[engraving.feature].name}.` : "Trang bị này chưa gắn đặc tính."}</p>
    <div className="ld-token-swap">
      <button type="button" disabled={busy || !level || (engraving?.advance ?? 0) < FEATURE_ADVANCE || engraving?.feature === chosen}
        onClick={() => run({ type: "engravingFeature", itemId: item.id, feature: chosen })}>Gắn {feature.name}</button>
      {engraving?.feature !== undefined && <button type="button" disabled={busy} onClick={() => run({ type: "engravingFeature", itemId: item.id, feature: null })}>Gỡ đặc tính</button>}
    </div>
  </>;
}

const PANELS = { carve: CarveTab, compose: ComposeTab, advance: AdvanceTab, feature: FeatureTab };

export function EngravingDialog({ state, send, onClose }: {
  state: EquipmentState; send: (intent: EquipmentIntent) => Promise<ActionResult>; onClose: () => void;
}) {
  return <UpgradeDialog npc={FORGE_NPCS.engraving.name} subject="trang bị" {...{ state, send, onClose }} items={ownedGear(state)} tabs={TABS} panels={PANELS} optionLabel={gearLabel}
    summary={({ engraving, ...item }, name) => <>
      <Icon name={engraving ? engravingIcon(engraving.kind, engraving.level) : gearTemplate(item).icon} size={48} />
      <div>{name ?? <strong>{gearLabel(item)}</strong>}<br />{state.character.level < ENGRAVING_LEVEL ? `Cần đạt cấp ${ENGRAVING_LEVEL} để dùng điêu văn`
        : engraving ? `${ENGRAVINGS[engraving.kind].name} cấp ${engraving.level}` : "Chưa có điêu văn"}</div>
    </>}
    empty={() => <p>Hãy mang theo một món trang bị rồi quay lại.</p>} />;
}
