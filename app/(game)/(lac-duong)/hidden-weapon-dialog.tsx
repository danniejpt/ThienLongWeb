import { useState } from "react";
import { ELEMENT_LABELS, HIDDEN_WEAPON_EXP_FEE, HIDDEN_WEAPON_MATERIALS, HIDDEN_WEAPON_MAX_LEVEL, HIDDEN_WEAPON_MAX_STARS,
  HIDDEN_WEAPON_POISON_FEE, HIDDEN_WEAPON_POISON_MAX, HIDDEN_WEAPON_PRICES, HIDDEN_WEAPON_QUALITY_FEE, HIDDEN_WEAPON_REBIRTH_FEE, HIDDEN_WEAPON_REFINE_FEE,
  HIDDEN_WEAPON_SKILL_FEE, HIDDEN_WEAPON_SKILL_LEVELS, HIDDEN_WEAPON_SKILLS, HIDDEN_WEAPON_STAR_FEE, HIDDEN_WEAPON_STARS, HIDDEN_WEAPON_STATS,
  HIDDEN_WEAPON_UPGRADES, HIDDEN_WEAPON_WASH_FEE, HIDDEN_WEAPONS, hiddenWeaponAttack, hiddenWeaponAttribute, hiddenWeaponBlocked, hiddenWeaponBreakFee,
  hiddenWeaponComboPercent, hiddenWeaponExp, hiddenWeaponExpToStop, hiddenWeaponGrade, hiddenWeaponPoisonCost, hiddenWeaponPoisonValue,
  hiddenWeaponQualityMax, hiddenWeaponQualityName, hiddenWeaponSkillText, hiddenWeaponWashLimit, type HiddenWeaponData, type HiddenWeaponGrade,
  type HiddenWeaponPoisonLine } from "@/lib/lac-duong-combat/hidden-weapon";
import type { Elements } from "@/lib/lac-duong-combat/model";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { materialCount, ownedHiddenWeapons, STAT_LABELS, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { Money } from "./money";
import { Choices, Fee, fmt, Icon, Material, Stars, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

type Weapon = EquipmentItem & { hiddenWeapon: HiddenWeaponData };
type TabProps = UpgradeTabProps<Weapon>;

const TABS = [
  { id: "train", label: "Tu luyện" },
  { id: "points", label: "Tẩy điểm" },
  { id: "quality", label: "Phẩm chất" },
  { id: "skills", label: "Kỹ năng" },
  { id: "upgrade", label: "Luyện chế" },
  { id: "poison", label: "Tôi độc" },
] as const;
const gradeOf = (item: EquipmentItem) => hiddenWeaponGrade(item.itemId)!;
const TRIES = [1, 10, 50].map(value => ({ value, label: `${value} lần` }));

function TrainTab({ state, item, busy, run }: TabProps) {
  const { level, exp } = item.hiddenWeapon;
  const { rebirth } = HIDDEN_WEAPON_MATERIALS;
  const need = hiddenWeaponExp(level), full = hiddenWeaponExpToStop(item.hiddenWeapon);
  const next = HIDDEN_WEAPON_SKILL_LEVELS.find(required => required > level);
  const breakFee = hiddenWeaponBreakFee(level);
  return <>
    <p>Đeo Ám Khí khi diệt quái để tích điểm tu luyện. Gặp bình cảnh sẽ tự trừ phí và đột phá nếu đủ tiền. Mỗi cấp thêm từ 1 đến 5 điểm thuộc tính ngẫu nhiên. {next && `Đến cấp ${next} sẽ lĩnh ngộ một kỹ năng.`}</p>
    {level >= HIDDEN_WEAPON_MAX_LEVEL ? <p>Ám Khí đã tu luyện đến cấp cao nhất.</p> : hiddenWeaponBlocked(level) ? <>
      <p>Ám Khí đang ở bình cảnh cấp {level}. Hãy đột phá tại đây, hoặc mang đủ phí rồi đeo đi diệt quái để tự đột phá.</p>
      <Fee><Money copper={breakFee} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || state.wallet.gold < breakFee} onClick={() => run({ type: "hiddenWeaponBreak", itemId: item.id })}>Đột phá lên cấp {level + 1}</button>
    </> : <>
      <p>Tu luyện: {fmt(exp)}/{fmt(need)}</p>
      <div className="ld-token-swap"><button type="button" disabled={busy || state.wallet.gold < (need - exp) * HIDDEN_WEAPON_EXP_FEE}
        onClick={() => run({ type: "hiddenWeaponTrain", itemId: item.id, full: false })}>Luyện 1 cấp</button><span><Money copper={(need - exp) * HIDDEN_WEAPON_EXP_FEE} /></span></div>
      <div className="ld-token-swap"><button type="button" disabled={busy || state.wallet.gold < full * HIDDEN_WEAPON_EXP_FEE}
        onClick={() => run({ type: "hiddenWeaponTrain", itemId: item.id, full: true })}>Luyện đến bình cảnh</button><span><Money copper={full * HIDDEN_WEAPON_EXP_FEE} /></span></div>
    </>}
    {level > 1 && <>
      <hr />
      <p>Dục Hỏa trùng sinh đưa Ám Khí về cấp 1 để tu luyện lại điểm thuộc tính. Kỹ năng đã lĩnh ngộ sẽ mất.</p>
      <Material {...{ state, busy, run }} material={rebirth} need={1} />
      <Fee><Money copper={HIDDEN_WEAPON_REBIRTH_FEE} /></Fee>
      <button type="button" disabled={busy || !materialCount(state, rebirth) || state.wallet.gold < HIDDEN_WEAPON_REBIRTH_FEE}
        onClick={() => { if (window.confirm(`Đưa Ám Khí từ cấp ${level} về cấp 1?`)) run({ type: "hiddenWeaponRebirth", itemId: item.id }); }}>Trùng sinh</button>
    </>}
  </>;
}

function PointsTab({ state, item, busy, run }: TabProps) {
  const { points, quality, level, washes } = item.hiddenWeapon;
  const [stat, setStat] = useState(0);
  const [tries, setTries] = useState(1);
  const left = hiddenWeaponWashLimit(level) - washes;
  const count = Math.max(1, Math.min(tries, left, points[stat] - 1));
  const { wash } = HIDDEN_WEAPON_MATERIALS;
  return <>
    <p>Chọn thuộc tính muốn giảm. Mỗi lần chuyển 1 điểm sang một thuộc tính khác ngẫu nhiên. Còn <strong>{fmt(left)}</strong> lần ở cấp {level}.</p>
    {HIDDEN_WEAPON_STATS.map((key, index) => <label key={key} className="ld-token-line">
      <input type="radio" name="hidden-weapon-stat" checked={stat === index} onChange={() => setStat(index)} />
      <span>{STAT_LABELS[key]}: {points[index]} điểm</span><small>đang cộng {fmt(hiddenWeaponAttribute(points[index], quality))}</small>
    </label>)}
    <Choices label="Số lần chuyển" options={TRIES} value={tries} onChoose={setTries} />
    <Material {...{ state, busy, run }} material={wash} need={count} />
    <Fee><Money copper={count * HIDDEN_WEAPON_WASH_FEE} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || left < 1 || points[stat] < 2 || materialCount(state, wash) < count || state.wallet.gold < count * HIDDEN_WEAPON_WASH_FEE}
      onClick={() => run({ type: "hiddenWeaponWash", itemId: item.id, stat, tries: count })}>Tẩy điểm</button>
  </>;
}

function QualityTab({ state, item, busy, run }: TabProps) {
  const { quality } = item.hiddenWeapon;
  const [fine, setFine] = useState(false);
  const [tries, setTries] = useState(1);
  const best = hiddenWeaponQualityMax(gradeOf(item));
  const jade = fine ? HIDDEN_WEAPON_MATERIALS.fineQuality : HIDDEN_WEAPON_MATERIALS.quality;
  return <>
    <p>Phẩm chất {fmt(quality)} ({hiddenWeaponQualityName(quality)}), cao nhất {fmt(best)}. Phẩm chất nhân với điểm thuộc tính và quyết định sức mạnh kỹ năng.</p>
    {quality >= best ? <p>Phẩm chất đã đạt mức cao nhất.</p> : <>
      <p>Chỉ thay khi ra phẩm chất cao hơn, dừng ngay khi đạt mức cao nhất.</p>
      <Choices label="Loại ngọc" value={fine ? 1 : 0} onChoose={value => setFine(value === 1)}
        options={[{ value: 0, label: HIDDEN_WEAPON_MATERIALS.quality.name }, { value: 1, label: HIDDEN_WEAPON_MATERIALS.fineQuality.name }]} />
      <Choices label="Số lần tẩy" options={TRIES} value={tries} onChoose={setTries} />
      <Material {...{ state, busy, run }} material={jade} need={tries} />
      <Fee><Money copper={HIDDEN_WEAPON_QUALITY_FEE} /> mỗi lần</Fee>
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, jade) || state.wallet.gold < HIDDEN_WEAPON_QUALITY_FEE}
        onClick={() => run({ type: "hiddenWeaponQuality", itemId: item.id, fine, tries })}>Tẩy phẩm chất</button>
    </>}
  </>;
}

function SkillsTab({ state, item, busy, run }: TabProps) {
  const weapon = item.hiddenWeapon;
  const { skill, combo } = HIDDEN_WEAPON_MATERIALS;
  return <>
    {weapon.skills.map((kind, slot) => <p key={slot}><strong>{HIDDEN_WEAPON_SKILLS[slot].name}</strong>: {kind === null
      ? `lĩnh ngộ khi tu luyện đến cấp ${HIDDEN_WEAPON_SKILL_LEVELS[slot]}` : hiddenWeaponSkillText(weapon, slot)}.</p>)}
    <p className="ld-token-dim">Mở bảng Kỹ năng, mục Sơ cấp, để kéo các kỹ năng này xuống thanh phím tắt.</p>
    <Material {...{ state, busy, run }} material={skill} need={1} />
    <Fee><Money copper={HIDDEN_WEAPON_SKILL_FEE} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || weapon.skills[0] === null || !materialCount(state, skill) || state.wallet.gold < HIDDEN_WEAPON_SKILL_FEE}
      onClick={() => run({ type: "hiddenWeaponSkill", itemId: item.id })}>Lĩnh ngộ lại</button>
    {weapon.combo && <>
      <hr />
      <p><strong>Liên Kích Ám Khí</strong>, năm đòn trong 5 giây:</p>
      <ol>{weapon.combo.map((element, strike) => <li key={strike}>Thêm {fmt(hiddenWeaponComboPercent(strike, weapon.stars))}% {ELEMENT_LABELS[element].toLowerCase()} công</li>)}</ol>
      <Material {...{ state, busy, run }} material={combo} need={1} />
      <Fee><Money copper={HIDDEN_WEAPON_SKILL_FEE} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, combo) || state.wallet.gold < HIDDEN_WEAPON_SKILL_FEE}
        onClick={() => run({ type: "hiddenWeaponCombo", itemId: item.id })}>Tẩy Liên Kích</button>
    </>}
  </>;
}

function UpgradeTab({ state, item, busy, run }: TabProps) {
  const grade = gradeOf(item), { level, stars } = item.hiddenWeapon;
  const rule = HIDDEN_WEAPON_UPGRADES[grade];
  if (grade === 4) {
    if (stars >= HIDDEN_WEAPON_MAX_STARS) return <p>Kim Sí Linh Vũ đã đạt 8 sao.</p>;
    const { cost, bonus } = HIDDEN_WEAPON_STARS[stars], { star } = HIDDEN_WEAPON_MATERIALS;
    return <>
      <p>{stars} sao lên {stars + 1} sao: Liên Kích và thuộc tính tôi độc tăng thêm từ {bonus}% lên {HIDDEN_WEAPON_STARS[stars + 1].bonus}%.</p>
      <Material {...{ state, busy, run }} material={star} need={cost} />
      <Fee><Money copper={HIDDEN_WEAPON_STAR_FEE} />, chắc chắn thành công</Fee>
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, star) < cost || state.wallet.gold < HIDDEN_WEAPON_STAR_FEE}
        onClick={() => run({ type: "hiddenWeaponStar", itemId: item.id })}>Tăng sao</button>
    </>;
  }
  if (!rule) return <p>Phi Hoàng Thạch không thể luyện thành loại khác. Mai Hoa Tiêu luyện được thành Băng Phách Thần Châm rồi Kim Sí Linh Vũ.</p>;
  const next = HIDDEN_WEAPONS[grade + 1 as HiddenWeaponGrade], material = HIDDEN_WEAPON_MATERIALS[rule.material];
  return <>
    <p><Icon name={next.icon} /> Luyện thành <strong>{next.name}</strong>. Cấp tu luyện, điểm thuộc tính và kỹ năng được giữ nguyên.</p>
    <p>Yêu cầu tu luyện cấp {rule.level} (đang ở cấp {level}).</p>
    <Material {...{ state, busy, run }} material={material} need={rule.count} />
    <Fee><Money copper={rule.fee} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || level < rule.level || materialCount(state, material) < rule.count || state.wallet.gold < rule.fee}
      onClick={() => run({ type: "hiddenWeaponUpgrade", itemId: item.id })}>Luyện chế</button>
  </>;
}

const POISON_LINES: readonly { id: HiddenWeaponPoisonLine; label: string }[] = [
  { id: "maxHp", label: "Huyết" }, { id: "attack", label: "Công thuộc tính" }, { id: "accuracy", label: "Chính xác" }];
const ELEMENTS = Object.keys(ELEMENT_LABELS) as Elements[];

function PoisonTab({ state, item, busy, run }: TabProps) {
  const { poison, stars } = item.hiddenWeapon;
  const [element, setElement] = useState<Elements>(poison?.element ?? "ice");
  const [line, setLine] = useState<HiddenWeaponPoisonLine>("attack");
  const [tries, setTries] = useState(1);
  if (gradeOf(item) !== 4) return <p>Chỉ Kim Sí Linh Vũ mới tôi độc được. Kim Sí Linh Vũ rơi từ boss và sự kiện, hoặc luyện chế từ Băng Phách Thần Châm.</p>;
  const pearl = HIDDEN_WEAPON_MATERIALS.poison, cost = poison ? hiddenWeaponPoisonCost(poison, line) : 1;
  return <>
    <Choices label="Thuộc tính tôi độc" value={element} onChoose={setElement} options={ELEMENTS.map(value => ({ value, label: ELEMENT_LABELS[value] }))} />
    <div className="ld-token-swap">
      <button type="button" disabled={busy || poison?.element === element || state.wallet.gold < HIDDEN_WEAPON_POISON_FEE}
        onClick={() => run({ type: "hiddenWeaponPoison", itemId: item.id, element })}>{poison ? "Đổi thuộc tính" : "Tôi độc"}</button>
      <span><Money copper={HIDDEN_WEAPON_POISON_FEE} />{poison && ". Điểm đã luyện được giữ nguyên."}</span>
    </div>
    {poison && <>
      {POISON_LINES.map(({ id, label }) => <label key={id} className="ld-token-line">
        <input type="radio" name="hidden-weapon-poison" checked={line === id} onChange={() => setLine(id)} />
        <span>{id === "attack" ? STAT_LABELS[`${poison.element}Attack`] : label}: {fmt(poison[id])}/{fmt(HIDDEN_WEAPON_POISON_MAX[id])}</span>
        <small>đang cộng {fmt(hiddenWeaponPoisonValue(poison, id, stars))}</small>
      </label>)}
      <Choices label="Số lần luyện" options={TRIES} value={tries} onChoose={setTries} />
      <Material {...{ state, busy, run }} material={pearl} need={cost} />
      <Fee><Money copper={HIDDEN_WEAPON_REFINE_FEE} /> và {cost} viên mỗi lần, chắc chắn tăng</Fee>
      <button type="button" className="ld-token-main" disabled={busy || poison[line] >= HIDDEN_WEAPON_POISON_MAX[line] || materialCount(state, pearl) < cost || state.wallet.gold < HIDDEN_WEAPON_REFINE_FEE}
        onClick={() => run({ type: "hiddenWeaponRefine", itemId: item.id, line, tries })}>Luyện độc</button>
    </>}
  </>;
}

const PANELS = { train: TrainTab, points: PointsTab, quality: QualityTab, skills: SkillsTab, upgrade: UpgradeTab, poison: PoisonTab };

export function HiddenWeaponDialog({ state, send, onClose }: {
  state: EquipmentState;
  send: (intent: EquipmentIntent) => Promise<ActionResult>;
  onClose: () => void;
}) {
  return <UpgradeDialog npc="Yến Thanh" subject="Ám Khí" {...{ state, send, onClose }} items={ownedHiddenWeapons(state)} tabs={TABS} panels={PANELS}
    optionLabel={item => `${HIDDEN_WEAPONS[gradeOf(item)].name} cấp ${item.hiddenWeapon.level}`}
    summary={(item, name) => <>
      <Icon name={HIDDEN_WEAPONS[gradeOf(item)].icon} size={48} />
      <div>{name ?? <strong>{HIDDEN_WEAPONS[gradeOf(item)].name}</strong>}<br />
        Tu luyện cấp {item.hiddenWeapon.level}, phẩm chất {fmt(item.hiddenWeapon.quality)}, nội ngoại công +{fmt(hiddenWeaponAttack(item.hiddenWeapon.level))}
        {gradeOf(item) === 4 && <> <Stars count={item.hiddenWeapon.stars} max={HIDDEN_WEAPON_MAX_STARS} /></>}</div>
    </>}
    empty={(busy, run) => <>
      <p>Ám Khí tăng nội ngoại công và năm thuộc tính cơ bản, mang bốn lỗ bảo thạch và ba kỹ năng: ném, đả huyệt, hộ thể.</p>
      <p>Mai Hoa Tiêu tu luyện lên được thành Băng Phách Thần Châm rồi Kim Sí Linh Vũ.</p>
      {(Object.keys(HIDDEN_WEAPON_PRICES).map(Number) as HiddenWeaponGrade[]).map(grade => {
        const { itemId, name, icon } = HIDDEN_WEAPONS[grade], price = HIDDEN_WEAPON_PRICES[grade]!;
        return <p key={grade} className="ld-token-material"><Icon name={icon} /> <span>{name}</span>
          <button type="button" disabled={busy || state.wallet.knb < price} onClick={() => run({ type: "purchase", offerId: `knb-${itemId}` })}>Mua ({fmt(price)} KNB)</button></p>;
      })}
    </>} />;
}
