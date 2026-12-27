import { useState } from "react";
import { SOUL_BEADS, SOUL_FEED_MAX, SOUL_FORGET_FEE, SOUL_KNB, SOUL_LEARN_FEE, SOUL_LEVEL, SOUL_GROWTH_ODDS, SOUL_LIFE_HITS, SOUL_LINE_MAX, SOUL_LINES, SOUL_MATERIALS,
  SOUL_MAX_COMPOSE, SOUL_MAX_LIFE, SOUL_RENEW_FEE, SOUL_SHARD_EXP, SOUL_SKILL_LEVELS, SOUL_SKILL_MAX, SOUL_SLOT_MAX_TRIES, SOUL_STONES, SOUL_STUDY_FEES, soulBead,
  soulComposeFee, soulComposeRecipe, soulExp, soulExpLeft, soulLineFee, soulLineValue, soulQuickRecipe, soulSkill, soulSkillFee, soulSlotStep, soulStats, soulStone, SOULS, type SoulData } from "@/lib/lac-duong-combat/martial-soul";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { materialCount, ownedSouls, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { FORGE_NPCS } from "./forge-npcs";
import { Money } from "./money";
import { PhantomTab } from "./phantom-tab";
import { Choices, Fee, fmt, Icon, Material, statText, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

type Soul = EquipmentItem & { soul: SoulData };
type TabProps = UpgradeTabProps<Soul>;

const TABS = [
  { id: "grow", label: "Bồi dưỡng" },
  { id: "compose", label: "Hợp thành" },
  { id: "lines", label: "Mở rộng" },
  { id: "skills", label: "Kỹ năng" },
  { id: "stones", label: "Hợp đá" },
  { id: "phantom", label: "Huyễn Hồn" },
] as const;
const MATERIALS = SOUL_MATERIALS;
const SHARDS = Object.keys(SOUL_SHARD_EXP) as (keyof typeof SOUL_SHARD_EXP)[];

function GrowTab({ state, item, busy, run }: TabProps) {
  const [shard, setShard] = useState<keyof typeof SOUL_SHARD_EXP>("shard1"), [count, setCount] = useState(10), [tries, setTries] = useState(1), [fine, setFine] = useState(0);
  const growth = fine ? MATERIALS.fineGrowth : MATERIALS.growth, odds = SOUL_GROWTH_ODDS[fine ? "fine" : "plain"];
  const { soul } = item, left = soulExpLeft(soul, state.character.level), need = Math.min(count, Math.ceil(left / SOUL_SHARD_EXP[shard]));
  return <>
    {left ? <>
      <p>Cấp {soul.level}, kinh nghiệm {fmt(soul.exp)}/{fmt(soulExp(soul.level))}. Đeo Võ Hồn khi diệt quái cũng tăng kinh nghiệm. Cấp Võ Hồn không vượt cấp nhân vật.</p>
      <Choices label="Nguyên liệu" value={shard} onChoose={setShard} options={SHARDS.map(value => ({ value, label: `+${fmt(SOUL_SHARD_EXP[value])}` }))} />
      <Choices label="Số viên" value={count} onChoose={setCount} options={[1, 10, 100, SOUL_FEED_MAX].map(value => ({ value, label: value === SOUL_FEED_MAX ? "Tối đa" : `${value} viên` }))} />
      <Material {...{ state, busy, run }} material={MATERIALS[shard]} need={need} />
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, MATERIALS[shard])} onClick={() => run({ type: "soulFeed", itemId: item.id, material: shard, count: need })}>Dùng</button>
    </> : <p>Võ Hồn cấp {soul.level}, đã đạt cấp cao nhất hiện tại.</p>}
    <hr />
    <p>Tuổi thọ {soul.life}/{SOUL_MAX_LIFE}. Cứ {SOUL_LIFE_HITS} đòn đánh trúng thì trừ 1. Hết tuổi thọ thì Võ Hồn mất tác dụng.</p>
    {soul.life < SOUL_MAX_LIFE && <>
      <Material {...{ state, busy, run }} material={MATERIALS.life} need={1} />
      <Fee><Money copper={SOUL_RENEW_FEE} /></Fee>
      <button type="button" disabled={busy || !materialCount(state, MATERIALS.life) || state.wallet.gold < SOUL_RENEW_FEE} onClick={() => run({ type: "soulLife", itemId: item.id })}>Hồi tuổi thọ</button>
    </>}
    <hr />
    <p>Độ trưởng thành {soul.growth}/900. Trưởng thành càng cao, mọi thuộc tính càng mạnh. Tẩy ra mức thấp hơn thì giữ mức cũ.</p>
    {soul.growth < 900 && <>
      <Choices label="Loại đá" value={fine} onChoose={setFine} options={[{ value: 0, label: MATERIALS.growth.name }, { value: 1, label: MATERIALS.fineGrowth.name }]} />
      <p className="ld-token-dim">Tỷ lệ: từ 700 là {fmt((odds[2] + odds[3] + odds[4] + odds[5]) / 10)}%, từ 750 là {fmt((odds[3] + odds[4] + odds[5]) / 10)}%, đạt 900 là {fmt(odds[5] / 10)}%.</p>
      <Choices label="Số lần tẩy" value={tries} onChoose={setTries} options={[1, 10, 50].map(value => ({ value, label: `${value} lần` }))} />
      <Material {...{ state, busy, run }} material={growth} need={1} />
      <Fee><Money copper={SOUL_RENEW_FEE} /> mỗi lần</Fee>
      <button type="button" disabled={busy || !materialCount(state, growth) || state.wallet.gold < SOUL_RENEW_FEE} onClick={() => run({ type: "soulGrowth", itemId: item.id, fine: !!fine, tries })}>Tẩy trưởng thành</button>
    </>}
  </>;
}

const BuySoul = ({ state, busy, run }: Pick<TabProps, "state" | "busy" | "run">) => <div className="ld-token-swap">{Object.values(SOULS).map(({ itemId, name, side }) =>
  <button key={itemId} type="button" disabled={busy || state.wallet.knb < SOUL_KNB} onClick={() => run({ type: "purchase", offerId: `knb-${itemId}` })}>
    {name} ({side === "external" ? "ngoại công" : "nội công"}): {fmt(SOUL_KNB)} KNB</button>)}</div>;

function ComposeTab({ state, item, busy, run }: TabProps) {
  const [chosen, setChosen] = useState("");
  const { soul } = item;
  if (soul.compose >= SOUL_MAX_COMPOSE) return <p>Võ Hồn đã hợp thành đến cấp cao nhất.</p>;
  const foods = ownedSouls(state).filter(other => other.id !== item.id && !other.locked && other.soul.compose === soul.compose && !Object.values(state.equipped).some(worn => worn?.id === other.id));
  return <>
    <p>Hợp thành cấp {soul.compose} lên {soul.compose + 1}. Mỗi cấp cho mở thêm một ô thuộc tính. Cần một Võ Hồn khác cùng cấp hợp thành, món đó sẽ mất.</p>
    <div className="ld-token-swap"><select aria-label="Võ Hồn dùng làm nguyên liệu" value={chosen} onChange={event => setChosen(event.target.value)}>
      <option value="">{foods.length ? "Chọn Võ Hồn nguyên liệu" : "Không có Võ Hồn cùng cấp trong Tay nải"}</option>
      {foods.map(other => <option key={other.id} value={other.id}>{SOULS[other.itemId].name} cấp {other.soul.level}</option>)}
    </select></div>
    <Fee><Money copper={soulComposeFee(soul.compose)} />, chắc chắn thành công</Fee>
    <button type="button" className="ld-token-main" disabled={busy || !foods.some(({ id }) => id === chosen) || state.wallet.gold < soulComposeFee(soul.compose)}
      onClick={() => { if (window.confirm("Võ Hồn nguyên liệu sẽ mất. Tiếp tục?")) run({ type: "soulCompose", itemId: item.id, foodId: chosen }); }}>Hợp thành</button>
    <hr />
    <p className="ld-token-dim">Mua thêm Võ Hồn cấp hợp thành 1:</p>
    <BuySoul {...{ state, busy, run }} />
  </>;
}

function LinesTab({ state, item, busy, run }: TabProps) {
  const { soul } = item;
  const free = Object.keys(SOUL_LINES).filter(family => !soul.lines.some(line => line.family === family));
  const [chosen, setChosen] = useState(free[0]), [picked, setPicked] = useState(soul.lines[0]?.family), [fine, setFine] = useState(0), [tries, setTries] = useState(1);
  const line = soul.lines.find(({ family }) => family === picked) ?? soul.lines[0], step = soulSlotStep(soul.compose), arrow = fine ? MATERIALS.fineArrow : MATERIALS.arrow;
  const family = free.includes(chosen) ? chosen : free[0], stone = line && line.level < SOUL_LINE_MAX ? soulStone(line.family, line.level) : undefined;
  return <>
    <p>Đã mở {soul.slots}/{soul.compose} ô, học {soul.lines.length} dòng.</p>
    {line && <>
      <Choices label="Dòng đang có" value={line.family} onChoose={setPicked} options={soul.lines.map(entry => ({ value: entry.family, label: `${SOUL_LINES[entry.family].name} ${entry.level}` }))} />
      <p className="ld-token-line">{statText(line.family, soulLineValue(line.family, line.level, soul))} (cấp {line.level})</p>
      {stone ? <>
        <p>Cấp {line.level + 1}: {statText(line.family, soulLineValue(line.family, line.level + 1, soul))}</p>
        <Material {...{ state, busy, run }} material={stone} need={1} />
        <Fee><Money copper={soulLineFee(line.level)} /></Fee>
      </> : <p>Dòng này đã đạt cấp cao nhất.</p>}
      <div className="ld-token-swap">
        {stone && <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, stone) || state.wallet.gold < soulLineFee(line.level)}
          onClick={() => run({ type: "soulRaise", itemId: item.id, family: line.family })}>Nâng dòng</button>}
        <button type="button" disabled={busy || state.wallet.gold < SOUL_FORGET_FEE}
          onClick={() => { if (window.confirm(`Xóa dòng ${SOUL_LINES[line.family].name} cấp ${line.level}?`)) run({ type: "soulForget", itemId: item.id, family: line.family }); }}>Xóa dòng</button>
      </div>
      <hr />
    </>}
    {soul.lines.length < soul.slots ? <>
      <div className="ld-token-swap"><select aria-label="Thuộc tính muốn học" value={family} onChange={event => setChosen(event.target.value)}>
        {free.map(entry => <option key={entry} value={entry}>{SOUL_LINES[entry].name}</option>)}
      </select></div>
      <Material {...{ state, busy, run }} material={SOUL_LINES[family].book} need={1} />
      <Fee><Money copper={SOUL_LEARN_FEE} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, SOUL_LINES[family].book) || state.wallet.gold < SOUL_LEARN_FEE}
        onClick={() => run({ type: "soulLearn", itemId: item.id, family })}>Học dòng mới</button>
    </> : soul.slots < soul.compose ? <>
      <Choices label="Loại tiễn" value={fine} onChoose={setFine} options={[{ value: 0, label: `${MATERIALS.arrow.name} (${fmt(step.chance / 10)}%)` }, { value: 1, label: `${MATERIALS.fineArrow.name} (${fmt(step.fineChance / 10)}%)` }]} />
      <Choices label="Số lần" value={tries} onChoose={setTries} options={[1, 10, 100, SOUL_SLOT_MAX_TRIES].map(value => ({ value, label: `${value} lần` }))} />
      <Material {...{ state, busy, run }} material={arrow} need={1} />
      <Fee><Money copper={step.fee} /> mỗi lần, dừng khi mở được một ô</Fee>
      <button type="button" className="ld-token-main" disabled={busy || !materialCount(state, arrow) || state.wallet.gold < step.fee} onClick={() => run({ type: "soulSlot", itemId: item.id, fine: !!fine, tries })}>Mở ô thuộc tính</button>
    </> : <p>{soul.compose < SOUL_MAX_COMPOSE ? "Hợp thành Võ Hồn lên cấp cao hơn để mở thêm ô." : "Đã mở đủ ô thuộc tính."}</p>}
  </>;
}

function SkillsTab({ state, item, busy, run }: TabProps) {
  const { soul } = item, next = soul.skills.indexOf(null);
  return <>
    {soul.skills.map((skill, slot) => {
      if (!skill) return null;
      const info = soulSkill(skill.id)!, bead = skill.level < SOUL_SKILL_MAX ? soulBead(skill.level) : undefined;
      return <div key={slot}>
        <p><strong>{info.name}</strong> cấp {skill.level}. {info.text(skill.level)}.</p>
        {bead && <>
          <Material {...{ state, busy, run }} material={bead} need={1} />
          <p><button type="button" disabled={busy || !materialCount(state, bead) || state.wallet.gold < soulSkillFee(skill.level)} onClick={() => run({ type: "soulSkillUp", itemId: item.id, slot })}>
            Nâng lên cấp {skill.level + 1}</button> Phí: <Money copper={soulSkillFee(skill.level)} /></p>
        </>}
        <hr />
      </div>;
    })}
    {next >= 0 && <>
      <p>Võ Hồn lĩnh ngộ ngẫu nhiên một kỹ năng ở cấp {SOUL_SKILL_LEVELS.join(", ")}. Kỹ năng chủ động nằm trong mục Sơ cấp của bảng Kỹ năng.</p>
      {soul.level < SOUL_SKILL_LEVELS[next] && <p className="ld-token-short">Võ Hồn cần đạt cấp {SOUL_SKILL_LEVELS[next]}.</p>}
      <Fee><Money copper={SOUL_STUDY_FEES[next]} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || soul.level < SOUL_SKILL_LEVELS[next] || state.wallet.gold < SOUL_STUDY_FEES[next]}
        onClick={() => run({ type: "soulStudy", itemId: item.id })}>Lĩnh ngộ kỹ năng</button>
    </>}
    {soul.skills[0] && <>
      <p>Đổi ngẫu nhiên mọi kỹ năng đang có, giữ nguyên cấp.</p>
      <Material {...{ state, busy, run }} material={MATERIALS.reroll} need={1} />
      <Fee><Money copper={SOUL_RENEW_FEE} /></Fee>
      <button type="button" disabled={busy || !materialCount(state, MATERIALS.reroll) || state.wallet.gold < SOUL_RENEW_FEE} onClick={() => run({ type: "soulReroll", itemId: item.id })}>Đổi kỹ năng</button>
    </>}
  </>;
}

const QUICK = [...SOUL_STONES, ...SOUL_BEADS].filter(({ itemId, level }) => level > 2 && soulQuickRecipe(itemId));
const COMPOSABLE = [...SOUL_STONES, ...SOUL_BEADS].filter(({ itemId }) => soulComposeRecipe(itemId));

function StonesTab({ state, busy, run }: TabProps) {
  const [chosen, setChosen] = useState(COMPOSABLE[0].itemId), [count, setCount] = useState(1);
  const source = COMPOSABLE.find(({ itemId }) => itemId === chosen)!, { result, count: each, fee } = soulComposeRecipe(chosen)!;
  return <>
    <p>Nhuận Hồn Thạch hợp được đến cấp 7, Hồn Băng Châu đến cấp 5. Đá cấp 8 và 9 rơi từ boss và sự kiện.</p>
    <div className="ld-token-swap"><select aria-label="Nguyên liệu" value={chosen} onChange={event => setChosen(Number(event.target.value))}>
      {COMPOSABLE.map(entry => <option key={entry.itemId} value={entry.itemId}>{entry.name}: {fmt(materialCount(state, entry))}</option>)}
    </select></div>
    <Choices label="Số viên" value={count} onChoose={setCount} options={[1, 5, 20, 99].map(value => ({ value, label: `${value} viên` }))} />
    <Material {...{ state, busy, run }} material={source} need={each * count} />
    <p>Được {count} {result.name}. Chắc chắn thành công.</p>
    <Fee><Money copper={fee * count} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || materialCount(state, source) < each * count || state.wallet.gold < fee * count}
      onClick={() => run({ type: "soulStone", material: chosen, count })}>Hợp thành</button>
    <hr />
    <QuickStones {...{ state, busy, run }} />
  </>;
}

/** From level 1 to the wanted level in one step. */
function QuickStones({ state, busy, run }: Pick<TabProps, "state" | "busy" | "run">) {
  const [chosen, setChosen] = useState(QUICK[0].itemId), { result, source, count, fee } = soulQuickRecipe(chosen)!;
  return <>
    <p>Hợp nhanh thẳng từ đá cấp 1:</p>
    <div className="ld-token-swap"><select aria-label="Thành phẩm hợp nhanh" value={chosen} onChange={event => setChosen(Number(event.target.value))}>
      {QUICK.map(entry => <option key={entry.itemId} value={entry.itemId}>{entry.name}</option>)}
    </select></div>
    <Material {...{ state, busy, run }} material={source} need={count} />
    <Fee><Money copper={fee} /></Fee>
    <button type="button" disabled={busy || materialCount(state, source) < count || state.wallet.gold < fee} onClick={() => run({ type: "soulQuick", product: result.itemId, count: 1 })}>Hợp nhanh 1 viên</button>
  </>;
}

const PANELS = { grow: GrowTab, compose: ComposeTab, lines: LinesTab, skills: SkillsTab, stones: StonesTab, phantom: PhantomTab };

export function SoulDialog({ state, send, onClose }: {
  state: EquipmentState; send: (intent: EquipmentIntent) => Promise<ActionResult>; onClose: () => void;
}) {
  return <UpgradeDialog npc={FORGE_NPCS.soul.name} subject="Võ Hồn" {...{ state, send, onClose }} items={ownedSouls(state)} tabs={TABS} panels={PANELS}
    optionLabel={({ itemId, soul }) => `${SOULS[itemId].name} cấp ${soul.level}, hợp thành ${soul.compose}`}
    summary={({ itemId, soul }, name) => {
      const { strength = 0, spirit = 0, vitality = 0, willpower = 0, agility = 0 } = soulStats(itemId, soul);
      return <>
        <Icon name={SOULS[itemId].icon} size={48} />
        <div>{name ?? <strong>{SOULS[itemId].name} cấp {soul.level}, hợp thành {soul.compose}</strong>}<br />
          {soul.life ? `Cường lực ${strength}, Nội lực ${spirit}, Thể lực ${vitality}, Trí lực ${willpower}, Thân pháp ${agility}` : "Đã hết tuổi thọ"}</div>
      </>;
    }}
    empty={(busy, run) => <>
      <p>Võ Hồn tăng năm thuộc tính gốc, có tới bảy dòng mở rộng, ba kỹ năng và bốn lỗ bảo thạch. Nhân vật cần cấp {SOUL_LEVEL} để đeo.</p>
      <BuySoul {...{ state, busy, run }} />
    </>} />;
}
