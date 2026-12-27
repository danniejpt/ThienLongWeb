import { useState } from "react";
import { TOKEN_CLAIM_KNB, TOKEN_GRADES, TOKEN_JEWEL_COLORS, TOKEN_JEWEL_FEE, TOKEN_JEWEL_KNB, TOKEN_JEWEL_MAX_LEVEL,
  TOKEN_JEWEL_UP_FEE, TOKEN_JEWELS, TOKEN_LEARN_KNB, TOKEN_LINES, TOKEN_MATERIALS, TOKEN_MAX_STARS, TOKEN_REFORGE_FEE, TOKEN_SKILL_FEE,
  TOKEN_SKILLS, TOKEN_STAR_FEE, TOKEN_STARS, tokenGrade, tokenJewelCost, tokenJewelRefund, tokenJewelValue, tokenLineValue, tokenSkillText,
  type TokenData, type TokenGrade, type TokenJewelColor } from "@/lib/lac-duong-combat/command-token";
import type { ActionResult, EquipmentIntent } from "@/lib/luoyang-online/protocol";
import { knowsTokenSkill, ownedTokens, STAT_LABELS, tokenMaterialCount, type EquipmentItem, type EquipmentState } from "./equipment-state";
import { Money } from "./money";
import { TOKEN_NPC } from "./token-npc";
import { Fee, fmt, Icon, Material, Stars, statText, UpgradeDialog, type UpgradeTabProps } from "./upgrade-dialog";

const TABS = [
  { id: "grade", label: "Thăng cấp" },
  { id: "star", label: "Tăng sao" },
  { id: "lines", label: "Mở rộng" },
  { id: "jewels", label: "Bảo châu" },
  { id: "skill", label: "Kỹ năng" },
] as const;
type Token = EquipmentItem & { token: TokenData };
type TabProps = UpgradeTabProps<Token>;
const gradeOf = (item: Token) => tokenGrade(item.itemId)!;

const jewelText = (stat: string, level: number) => statText(stat, tokenJewelValue({ id: stat, level }));

function GradeTab({ state, item, busy, run }: TabProps) {
  const grade = gradeOf(item);
  const next = grade < 5 ? TOKEN_GRADES[grade + 1 as TokenGrade] : undefined;
  const price = TOKEN_GRADES[grade].upgradeKnb ?? 0;
  return <>
    <table className="ld-token-table">
      <thead><tr><th>Lệnh Bài</th><th>Chính xác</th><th>Bảo châu</th><th>Mở rộng</th><th>Kỹ năng</th></tr></thead>
      <tbody>{Object.entries(TOKEN_GRADES).map(([level, row]) => <tr key={level} aria-current={Number(level) === grade || undefined}>
        <th><Icon name={row.icon} size={20} /> {row.name}</th><td>+{fmt(row.accuracy)}</td><td>{row.jewels} lỗ</td><td>{row.lines} dòng</td><td>{level === "5" ? "Có" : "Không"}</td>
      </tr>)}</tbody>
    </table>
    {next ? <>
      <Fee>{fmt(price)} KNB</Fee>
      <button type="button" className="ld-token-main" disabled={busy || state.wallet.knb < price} onClick={() => run({ type: "tokenUpgrade", itemId: item.id })}>
        Thăng lên {next.name}
      </button>
    </> : <p>Lệnh Bài đã đạt cấp cao nhất.</p>}
  </>;
}

function StarTab({ state, item, busy, run }: TabProps) {
  const { stars, fails } = item.token;
  const [tries, setTries] = useState(1);
  const { chance, sure, power } = TOKEN_STARS[stars];
  if (stars === TOKEN_MAX_STARS) return <p>Lệnh Bài đã đạt 8 sao. Thuộc tính mở rộng phát huy 100%.</p>;
  const next = TOKEN_STARS[stars + 1 as typeof stars];
  const left = sure - fails;
  return <>
    <p>{stars} sao lên {stars + 1} sao: thuộc tính mở rộng phát huy từ {power}% lên {next.power}%, kỹ năng bị động mạnh hơn.</p>
    <p>Tỉ lệ mỗi lần: {(chance * 100).toLocaleString("vi-VN")}%. Chắc chắn thành công sau tối đa <strong>{left}</strong> lần nữa.</p>
    <div className="ld-token-choices" role="group" aria-label="Số lần thử">
      {[1, 10, 50].map(count => <button key={count} type="button" aria-pressed={tries === count} onClick={() => setTries(count)}>{count} lần</button>)}
    </div>
    <Material {...{ state, busy, run }} material={TOKEN_MATERIALS.star} need={Math.min(tries, left)} />
    <Fee><Money copper={TOKEN_STAR_FEE} /> mỗi lần, dừng ngay khi lên sao</Fee>
    <button type="button" className="ld-token-main" disabled={busy || !tokenMaterialCount(state, "star") || state.wallet.gold < TOKEN_STAR_FEE}
      onClick={() => run({ type: "tokenStar", itemId: item.id, tries })}>Tăng sao</button>
  </>;
}

function LinesTab({ state, item, busy, run }: TabProps) {
  const { lines, stars } = item.token;
  const [picked, setPicked] = useState<number[]>([]);
  if (!lines.length) return <p>Kim Lan Lệnh mở dòng đầu tiên, Tụ Nghĩa Lệnh hai dòng, Sáp Huyết Lệnh ba dòng.</p>;
  const toggle = (line: number) => setPicked(current => current.includes(line) ? current.filter(entry => entry !== line) : [...current, line].sort());
  return <>
    <p>Chọn dòng muốn tẩy luyện. Dòng không chọn được giữ nguyên.</p>
    {lines.map((stat, line) => <label key={line} className="ld-token-line">
      <input type="checkbox" checked={picked.includes(line)} onChange={() => toggle(line)} />
      <span>{stat ? statText(stat, tokenLineValue(stat, stars)) : "Chưa tẩy luyện"}</span>
      {stat && stars < TOKEN_MAX_STARS && <small>tối đa {fmt(TOKEN_LINES[stat].value)}{stat.endsWith("Percent") ? "%" : ""}</small>}
    </label>)}
    <Material {...{ state, busy, run }} material={TOKEN_MATERIALS.reforge} need={Math.max(1, picked.length)} />
    <Fee><Money copper={Math.max(1, picked.length) * TOKEN_REFORGE_FEE} /></Fee>
    <button type="button" className="ld-token-main" disabled={busy || !picked.length || tokenMaterialCount(state, "reforge") < picked.length || state.wallet.gold < picked.length * TOKEN_REFORGE_FEE}
      onClick={() => run({ type: "tokenReforge", itemId: item.id, lines: picked })}>Tẩy luyện</button>
  </>;
}

function JewelTab({ state, item, busy, run }: TabProps) {
  const { jewels } = item.token;
  const [chosen, setSlot] = useState(0);
  const slot = Math.min(chosen, jewels.length - 1);
  const jewel = jewels[slot];
  const [choice, setChoice] = useState("");
  const [levels, setLevels] = useState(1);
  const taken = new Set(jewels.flatMap((entry, index) => entry && index !== slot ? [TOKEN_JEWELS[entry.id].color] : []));
  const colors = (Object.keys(TOKEN_JEWEL_COLORS) as TokenJewelColor[]).filter(color => !taken.has(color));
  const steps = jewel ? Math.min(levels, TOKEN_JEWEL_MAX_LEVEL - jewel.level) : 0;
  const stones = jewel ? tokenJewelCost(jewel.level, steps) : 0;
  const options = colors.flatMap(color => Object.keys(TOKEN_JEWELS).filter(id => TOKEN_JEWELS[id].color === color && id !== jewel?.id));
  const next = options.includes(choice) ? choice : "";
  const fitFee = TOKEN_JEWEL_FEE * (jewel ? 2 : 1);
  return <>
    <div className="ld-token-slots" role="group" aria-label="Lỗ bảo châu">
      {jewels.map((entry, index) => <button key={index} type="button" aria-pressed={slot === index} aria-label={`Lỗ ${index + 1}${entry ? `: ${STAT_LABELS[entry.id]} cấp ${entry.level}` : " trống"}`}
        onClick={() => { setSlot(index); setChoice(""); }}>
        {entry ? <Icon name={TOKEN_JEWEL_COLORS[TOKEN_JEWELS[entry.id].color].icon} /> : <span>Trống</span>}
        {entry && <small>{entry.level}</small>}
      </button>)}
    </div>
    {jewel && <>
      <p><strong>{TOKEN_JEWEL_COLORS[TOKEN_JEWELS[jewel.id].color].name}</strong> cấp {jewel.level}: {jewelText(jewel.id, jewel.level)}
        {steps > 0 && <> → cấp {jewel.level + steps}: {jewelText(jewel.id, jewel.level + steps)}</>}</p>
      {steps > 0 && <>
        <div className="ld-token-choices" role="group" aria-label="Số cấp muốn thăng">
          {[1, 5, 10, TOKEN_JEWEL_MAX_LEVEL].map(count => <button key={count} type="button" aria-pressed={levels === count} onClick={() => setLevels(count)}>
            {count === TOKEN_JEWEL_MAX_LEVEL ? "Tới 50" : `+${count}`}</button>)}
        </div>
        <Material {...{ state, busy, run }} material={TOKEN_MATERIALS.jewel} need={stones} />
        <Fee><Money copper={steps * TOKEN_JEWEL_UP_FEE} /></Fee>
        <button type="button" className="ld-token-main" disabled={busy || tokenMaterialCount(state, "jewel") < stones || state.wallet.gold < steps * TOKEN_JEWEL_UP_FEE}
          onClick={() => run({ type: "tokenJewelUp", itemId: item.id, slot, levels: steps })}>Thăng cấp bảo châu</button>
      </>}
    </>}
    {jewel && jewel.level > 1
      ? <div className="ld-token-swap"><button type="button" disabled={busy || state.wallet.gold < TOKEN_JEWEL_FEE} onClick={() => run({ type: "tokenShatter", itemId: item.id, slot })}>Kích toái</button>
        <span>Về cấp 1 và hoàn {fmt(tokenJewelRefund(jewel.level))} {TOKEN_MATERIALS.jewel.name}. Phí <Money copper={TOKEN_JEWEL_FEE} />. Kích toái xong mới đổi được bảo châu khác.</span></div>
      : <>
        <div className="ld-token-swap">
          <select aria-label="Chọn bảo châu" value={next} onChange={event => setChoice(event.target.value)}>
            <option value="">{jewel ? "Đổi sang bảo châu khác" : "Chọn bảo châu"}</option>
            {colors.map(color => <optgroup key={color} label={TOKEN_JEWEL_COLORS[color].name}>
              {options.filter(id => TOKEN_JEWELS[id].color === color).map(id => <option key={id} value={id}>{jewelText(id, 1)} (cấp 50: {fmt(tokenJewelValue({ id, level: TOKEN_JEWEL_MAX_LEVEL }))})</option>)}
            </optgroup>)}
          </select>
          <button type="button" disabled={busy || !next || state.wallet.knb < TOKEN_JEWEL_KNB || state.wallet.gold < fitFee}
            onClick={() => { run({ type: "tokenJewel", itemId: item.id, slot, jewel: next }); setChoice(""); }}>Khảm</button>
        </div>
        <Fee>{fmt(TOKEN_JEWEL_KNB)} KNB và <Money copper={fitFee} /></Fee>
      </>}
  </>;
}

function SkillTab({ state, item, busy, run }: TabProps) {
  const grade = gradeOf(item);
  const { skill: current, stars } = item.token;
  const [picked, setPicked] = useState(current ?? 1);
  const skill = TOKEN_SKILLS.get(picked)!;
  const known = knowsTokenSkill(state, picked);
  return <>
    {grade < 5 && <p>Chỉ Bá Vương Lệnh mới có kỹ năng bị động. Các hạ có thể học trước.</p>}
    <div className="ld-token-skills">
      <ul aria-label="Kỹ năng bị động">{Array.from(TOKEN_SKILLS.values(), entry => <li key={entry.id}>
        <button type="button" aria-pressed={picked === entry.id} data-known={knowsTokenSkill(state, entry.id)} onClick={() => setPicked(entry.id)}>
          {entry.name}{current === entry.id ? " ✓" : ""}</button>
      </li>)}</ul>
      <div>
        <p><Icon name={skill.icon} /> <strong>{skill.name}</strong></p>
        <p>{stars} sao: {tokenSkillText(picked, stars)}</p>
        {stars < TOKEN_MAX_STARS && <p className="ld-token-dim">8 sao: {tokenSkillText(picked, TOKEN_MAX_STARS)}</p>}
        <p className="ld-token-dim">Mọi kỹ năng dùng chung thời gian hồi.</p>
      </div>
    </div>
    {known ? <>
      <Fee><Money copper={TOKEN_SKILL_FEE} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || grade < 5 || current === picked || state.wallet.gold < TOKEN_SKILL_FEE}
        onClick={() => run({ type: "tokenSkill", itemId: item.id, skill: picked })}>{current === picked ? "Đang dùng" : "Dùng kỹ năng này"}</button>
    </> : <>
      <Fee>{fmt(TOKEN_LEARN_KNB)} KNB, học một lần</Fee>
      <button type="button" className="ld-token-main" disabled={busy || state.wallet.knb < TOKEN_LEARN_KNB} onClick={() => run({ type: "tokenLearn", skill: picked })}>Học kỹ năng</button>
    </>}
  </>;
}

const PANELS = { grade: GradeTab, star: StarTab, lines: LinesTab, jewels: JewelTab, skill: SkillTab };

export function TokenDialog({ state, send, onClose }: {
  state: EquipmentState;
  send: (intent: EquipmentIntent) => Promise<ActionResult>;
  onClose: () => void;
}) {
  return <UpgradeDialog npc={TOKEN_NPC.name} subject="Lệnh Bài" {...{ state, send, onClose }} items={ownedTokens(state)} tabs={TABS} panels={PANELS}
    optionLabel={item => `${TOKEN_GRADES[gradeOf(item)].name} ${item.token.stars} sao`}
    summary={(item, name) => <>
      <Icon name={TOKEN_GRADES[gradeOf(item)].icon} size={48} />
      <div>{name ?? <strong>{TOKEN_GRADES[gradeOf(item)].name}</strong>}<br /><Stars count={item.token.stars} max={TOKEN_MAX_STARS} /></div>
    </>}
    empty={(busy, run) => <>
      <p>Bang Hội Lệnh Bài tăng Chính xác, mang bốn lỗ bảo thạch, bốn Tứ Tượng Bảo Châu, ba dòng mở rộng và một kỹ năng bị động.</p>
      <p>Lệnh Bài bắt đầu từ {TOKEN_GRADES[1].name}, thăng dần tới {TOKEN_GRADES[5].name} và 8 sao.</p>
      <Fee>{fmt(TOKEN_CLAIM_KNB)} KNB</Fee>
      <button type="button" className="ld-token-main" disabled={busy || state.wallet.knb < TOKEN_CLAIM_KNB} onClick={() => run({ type: "tokenClaim" })}>Nhận Lệnh Bài</button>
    </>} />;
}
