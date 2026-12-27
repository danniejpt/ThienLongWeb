import { useState } from "react";
import { TATTOO_BRUSH_TRADE, TATTOO_BRUSHES, TATTOO_EXTENDED, TATTOO_EXTENDED_MAX, TATTOO_FEE, TATTOO_FEED_MAX, TATTOO_GROWTH, TATTOO_ITEM_ID, TATTOO_KNB,
  TATTOO_MATERIALS, TATTOO_MAX_LEVEL, TATTOO_MAX_STARS, TATTOO_NAME, TATTOO_STARS, tattooExtendedCost, tattooExtendedStat, tattooGrowthLeft,
  tattooGrowthNeed, tattooLineCount, tattooLineValue, type TattooData, type TattooExtendedKind } from "@/lib/lac-duong-combat/dragon-tattoo";
import { ELEMENT_LABELS } from "@/lib/lac-duong-combat/hidden-weapon";
import type { Elements } from "@/lib/lac-duong-combat/model";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { materialCount, ownedTattoos, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { Money } from "./money";
import { TATTOO_NPC } from "./tattoo-npc";
import { Choices, Fee, fmt, Icon, Material, Stars, statText, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

type Tattoo = EquipmentItem & { tattoo: TattooData };
type TabProps = UpgradeTabProps<Tattoo>;

const TABS = [
  { id: "grow", label: "Trưởng thành" },
  { id: "star", label: "Tăng sao" },
  { id: "lines", label: "Tẩy thuộc tính" },
  { id: "extended", label: "Mở rộng" },
] as const;

function GrowTab({ state, item, busy, run }: TabProps) {
  const { level, growth } = item.tattoo;
  const [material, setMaterial] = useState<keyof typeof TATTOO_GROWTH>("growth");
  const [count, setCount] = useState(1);
  const [food, setFood] = useState("");
  if (level >= TATTOO_MAX_LEVEL) return <p>Long Văn đã đạt cấp 100.</p>;
  const left = tattooGrowthLeft(item.tattoo), points = TATTOO_GROWTH[material], entry = TATTOO_MATERIALS[material];
  const need = Math.min(count, Math.ceil(left / points));
  const foods = ownedTattoos(state).filter(other => other.id !== item.id && !other.locked && !Object.values(state.equipped).some(worn => worn?.id === other.id));
  return <>
    <p>Cấp {level}, trưởng thành {fmt(growth)}/{fmt(tattooGrowthNeed(level))}. Cần thêm {fmt(left)} điểm để đạt cấp 100. Cấp càng cao, thuộc tính càng mạnh và số dòng càng nhiều.</p>
    <Choices label="Nguyên liệu" value={material} onChoose={setMaterial}
      options={(Object.keys(TATTOO_GROWTH) as (keyof typeof TATTOO_GROWTH)[]).map(value => ({ value, label: `${TATTOO_MATERIALS[value].name} (+${TATTOO_GROWTH[value]})` }))} />
    <Choices label="Số viên" value={count} onChoose={setCount} options={[1, 10, 100, TATTOO_FEED_MAX].map(value => ({ value, label: value === TATTOO_FEED_MAX ? "Tới cấp 100" : `${value} viên` }))} />
    <Material {...{ state, busy, run }} material={entry} need={need} />
    <button type="button" className="ld-token-main" disabled={busy || materialCount(state, entry) < need}
      onClick={() => run({ type: "tattooGrow", itemId: item.id, material, count: need })}>Dùng</button>
    {foods.length > 0 && <div className="ld-token-swap">
      <select aria-label="Long Văn dùng làm nguyên liệu" value={food} onChange={event => setFood(event.target.value)}>
        <option value="">Dùng Long Văn khác trong Tay nải</option>
        {foods.map(other => <option key={other.id} value={other.id}>Long Văn cấp {other.tattoo.level}, {other.tattoo.stars} sao</option>)}
      </select>
      <button type="button" disabled={busy || !foods.some(({ id }) => id === food)}
        onClick={() => { if (window.confirm("Long Văn được chọn sẽ mất. Tiếp tục?")) run({ type: "tattooFeed", itemId: item.id, foodId: food }); }}>Dung hợp</button>
    </div>}
  </>;
}

function StarTab({ state, item, busy, run }: TabProps) {
  const { stars } = item.tattoo;
  const { jade, brush, brushes = 0, power } = TATTOO_STARS[stars];
  const { brush3, brush4, star } = TATTOO_MATERIALS;
  const usable = brush ? TATTOO_BRUSHES.slice(TATTOO_BRUSHES.findIndex(entry => entry === brush)).reduce((sum, entry) => sum + materialCount(state, TATTOO_MATERIALS[entry]), 0) : 0;
  const trades = Math.floor(materialCount(state, brush3) / TATTOO_BRUSH_TRADE);
  return <>
    {stars >= TATTOO_MAX_STARS ? <p>Long Văn đã đạt 9 sao. Thuộc tính chính phát huy {power}%.</p> : <>
      <p>{stars} sao lên {stars + 1} sao: thuộc tính chính phát huy từ {power}% lên {TATTOO_STARS[stars + 1].power}%.</p>
      <Material {...{ state, busy, run }} material={star} need={jade} />
      {brush && <Material {...{ state, busy, run }} material={TATTOO_MATERIALS[brush]} need={brushes} />}
      {brush && usable > materialCount(state, TATTOO_MATERIALS[brush]) && <p className="ld-token-dim">Tính cả loại cao hơn: {fmt(usable)}/{fmt(brushes)}.</p>}
      <Fee><Money copper={TATTOO_FEE} />, chắc chắn thành công</Fee>
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, star) < jade || usable < brushes || state.wallet.gold < TATTOO_FEE}
        onClick={() => run({ type: "tattooStar", itemId: item.id })}>Tăng sao</button>
    </>}
    <hr />
    <div className="ld-token-swap"><button type="button" disabled={busy || trades < 1} onClick={() => run({ type: "tattooBrush", count: trades })}>Đổi {trades > 0 ? fmt(trades) : ""} {brush4.name}</button>
      <span>{TATTOO_BRUSH_TRADE} {brush3.name} đổi 1 {brush4.name}.</span></div>
  </>;
}

function LinesTab({ state, item, busy, run }: TabProps) {
  const { level, stars, lines } = item.tattoo;
  const [min, max] = tattooLineCount(level), { reroll } = TATTOO_MATERIALS;
  return <>
    {lines.map(stat => <p key={stat} className="ld-token-line">{statText(stat, tattooLineValue(stat, level, stars))}</p>)}
    <p>Tẩy lại toàn bộ thuộc tính chính. Long Văn cấp {level} có {min === max ? min : `từ ${min} đến ${max}`} dòng. Cấp, sao và dòng mở rộng không đổi.</p>
    <Material {...{ state, busy, run }} material={reroll} need={1} />
    <Fee><Money copper={TATTOO_FEE} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, reroll) || state.wallet.gold < TATTOO_FEE}
      onClick={() => run({ type: "tattooReroll", itemId: item.id })}>Tẩy thuộc tính</button>
  </>;
}

const KINDS = Object.keys(TATTOO_EXTENDED) as TattooExtendedKind[];
const ELEMENTS = Object.keys(ELEMENT_LABELS) as Elements[];

function ExtendedTab({ state, item, busy, run }: TabProps) {
  const { extended } = item.tattoo;
  const [kind, setKind] = useState<TattooExtendedKind>("life");
  const line = extended[kind], { values, elements } = TATTOO_EXTENDED[kind];
  const [chosen, setElement] = useState<Elements>();
  const element = elements ? chosen ?? line?.element ?? "ice" : null;
  const same = line && line.element === element;
  const level = same ? line.level : 0, cost = tattooExtendedCost(level), material = TATTOO_MATERIALS[kind];
  return <>
    <Choices label="Dòng mở rộng" value={kind} onChoose={value => { setKind(value); setElement(undefined); }} options={KINDS.map(value => ({ value, label: TATTOO_EXTENDED[value].name }))} />
    {element && <Choices label="Thuộc tính" value={element} onChoose={setElement} options={ELEMENTS.map(value => ({ value, label: ELEMENT_LABELS[value] }))} />}
    <p>{line ? <>Đang có cấp {line.level}: {statText(tattooExtendedStat(kind, line.element), values[line.level - 1])}</> : "Chưa học dòng này."}</p>
    {kind === "pierce" && <p className="ld-token-dim">Kháng của mục tiêu có thể xuống dưới 0 tới mức này sau khi trừ giảm kháng.</p>}
    {level >= TATTOO_EXTENDED_MAX ? <p>Dòng này đã đạt cấp cao nhất.</p> : <>
      <p>Cấp {level + 1}: {statText(tattooExtendedStat(kind, element), values[level])}</p>
      {line && !same && <p className="ld-token-short">Học thuộc tính khác sẽ thay dòng đang có và bắt đầu lại từ cấp 1.</p>}
      <Material {...{ state, busy, run }} material={material} need={cost} />
      <Fee><Money copper={TATTOO_FEE} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, material) < cost || state.wallet.gold < TATTOO_FEE}
        onClick={() => { if (!line || same || window.confirm("Thay dòng đang có và bắt đầu lại từ cấp 1?")) run({ type: "tattooExtend", itemId: item.id, kind, element }); }}>{level ? "Tăng cấp" : "Học"}</button>
    </>}
  </>;
}

const PANELS = { grow: GrowTab, star: StarTab, lines: LinesTab, extended: ExtendedTab };

export function TattooDialog({ state, send, onClose }: {
  state: EquipmentState;
  send: (intent: EquipmentIntent) => Promise<ActionResult>;
  onClose: () => void;
}) {
  return <UpgradeDialog npc={TATTOO_NPC.name} subject={TATTOO_NAME} {...{ state, send, onClose }} items={ownedTattoos(state)} tabs={TABS} panels={PANELS}
    optionLabel={({ tattoo }) => `Long Văn cấp ${tattoo.level}, ${tattoo.stars} sao`}
    summary={({ tattoo }, name) => <>
      <Icon name="LongVan" size={48} />
      <div>{name ?? <strong>{TATTOO_NAME} cấp {tattoo.level}</strong>}<br /><Stars count={tattoo.stars} max={TATTOO_MAX_STARS} /></div>
    </>}
    empty={(busy, run) => <>
      <p>Long Văn tăng Chính xác, Né tránh, có tới bảy thuộc tính chính, ba dòng mở rộng và bốn lỗ bảo thạch.</p>
      <p>Long Văn trưởng thành tới cấp 100 và 9 sao.</p>
      <Fee>{fmt(TATTOO_KNB)} KNB</Fee>
      <button type="button" className="ld-token-main" disabled={busy || state.wallet.knb < TATTOO_KNB} onClick={() => run({ type: "purchase", offerId: `knb-${TATTOO_ITEM_ID}` })}>Mua Long Văn</button>
    </>} />;
}
