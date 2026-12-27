import { useState } from "react";
import { PHANTOM_COMPOSE, PHANTOM_DAILY_TRIES, PHANTOM_DUST, PHANTOM_DUST_RECIPES, PHANTOM_LEVEL, PHANTOM_MAX_RANK, PHANTOM_UNLOCK, phantomChance, phantomCost, phantomFull,
  phantomGrade, phantomLevel, phantomRankText, phantomRate, PHANTOMS, phantomSide, phantomToday, phantomValue, type Phantom, type PhantomSide } from "@/lib/lac-duong-combat/phantom-soul";
import { hoaDangDay } from "@/lib/hoa-dang";
import { activePhantoms, materialCount, type EquipmentItem } from "./equipment-state";
import { Money } from "./money";
import { Choices, Fee, fmt, Icon, Material, statText, type UpgradeTabProps } from "./upgrade-dialog";

const CHANNELS = { external: "ngoại công", internal: "nội công", ice: "băng công", fire: "hỏa công", mystic: "huyền công", poison: "độc công" } as const;
const percent = (rank: number) => `${(phantomRate(rank) / 100).toLocaleString("vi-VN")}%`;

/** What this phantom gives in each place at this rank. */
function Effects({ phantom: { id, stat, channel }, rank, side }: { phantom: Phantom; rank: number; side?: PhantomSide | "none" }) {
  const rows = [["can", "Vị Càn", `, tăng ${percent(rank)} sát thương ${CHANNELS[channel]} gây ra`], ["khon", "Vị Khôn", `, giảm ${percent(rank)} sát thương ${CHANNELS[channel]} phải nhận`],
    [undefined, "Chưa đặt", ""]] as const;
  return rows.map(([place, label, extra]) => <p key={label} className={place === side ? "ld-token-line" : "ld-token-dim"}>
    {label}: {statText(stat, phantomValue(id, rank, place))}{extra}</p>);
}

export function PhantomTab({ state, busy, run }: Pick<UpgradeTabProps<EquipmentItem>, "state" | "busy" | "run">) {
  const [chosen, setChosen] = useState(1), [tries, setTries] = useState(1);
  const data = state.phantoms, phantom = PHANTOMS[chosen], rank = data?.ranks[chosen], side = data && phantomSide(data, chosen);
  const today = phantomToday(data, hoaDangDay(Date.now())), cost = rank === undefined || rank >= PHANTOM_MAX_RANK ? undefined : phantomCost(chosen, rank);
  const full = rank !== undefined && phantomFull(rank), { gold } = state.wallet;
  if (state.character.level < PHANTOM_LEVEL) return <p>Huyễn Hồn mở khi nhân vật đạt cấp {PHANTOM_LEVEL}.</p>;
  return <>
    {!activePhantoms(state) && <p className="ld-token-short">Huyễn Hồn chỉ có tác dụng khi đang đeo Võ Hồn hợp thành từ cấp {PHANTOM_COMPOSE} và còn tuổi thọ.</p>}
    <Choices label="Hiện trên người" value={state.soulLook ?? "can"} onChoose={look => run({ type: "showSoul", look })}
      options={[{ value: "can", label: "Theo vị Càn" }, { value: "khon", label: "Theo vị Khôn" }, { value: "hidden", label: "Ẩn Võ Hồn" }]} />
    <div className="ld-phantoms" role="group" aria-label="Huyễn Hồn">
      {Object.values(PHANTOMS).map(({ id, name, icon }) => {
        const own = data?.ranks[id], place = data && phantomSide(data, id);
        return <button key={id} type="button" aria-pressed={id === chosen} data-known={own !== undefined} onClick={() => setChosen(id)}>
          <Icon name={icon} /><span>{name}<small>{own === undefined ? "Chưa kích hoạt" : `${phantomGrade(own)}-${phantomLevel(own)}${place ? place === "can" ? ", Càn" : ", Khôn" : ""}`}</small></span>
        </button>;
      })}
    </div>
    <p><strong>{phantom.name}</strong>{rank !== undefined && ` ${phantomRankText(rank)}`}</p>
    <Effects phantom={phantom} rank={rank ?? 0} side={rank === undefined ? "none" : side} />
    {rank === undefined ? <>
      <Material {...{ state, busy, run }} material={phantom.shard} need={PHANTOM_UNLOCK.shards} />
      <Fee><Money copper={PHANTOM_UNLOCK.fee} /></Fee>
      <button type="button" className="ld-token-main" disabled={busy || materialCount(state, phantom.shard) < PHANTOM_UNLOCK.shards || gold < PHANTOM_UNLOCK.fee}
        onClick={() => run({ type: "phantomAdvance", phantom: chosen })}>Kích hoạt</button>
    </> : <>
      <Choices label="Vị trí" value={side ?? "none"} onChoose={place => run({ type: "phantomPlace", phantom: chosen, side: place === "none" ? null : place })}
        options={[{ value: "can", label: "Vị Càn (công)" }, { value: "khon", label: "Vị Khôn (thủ)" }, { value: "none", label: "Không đặt" }]} />
      <hr />
      {!cost ? <p>Huyễn Hồn này đã đạt bậc cao nhất.</p> : <>
        <p>{full ? `Thăng lên bậc ${phantomGrade(rank + 1)}, chắc chắn thành công.`
          : `Nâng lên cấp ${phantomLevel(rank) + 1}, tỷ lệ ${phantomChance(today.wins)}%. Thất bại vẫn mất nguyên liệu. Tỷ lệ giảm theo số lần thành công trong ngày. Hôm nay đã nâng ${today.tries}/${PHANTOM_DAILY_TRIES} lần.`}</p>
        {!full && <Choices label="Số lần nâng" value={tries} onChoose={setTries} options={[1, 10, 50].map(value => ({ value, label: `${value} lần` }))} />}
        <Material {...{ state, busy, run }} material={cost.material} need={full ? cost.count : cost.count * tries} />
        <Fee><Money copper={cost.fee} />{full ? "" : " mỗi lần, dừng khi đạt cấp 10"}</Fee>
        <button type="button" className="ld-token-main" disabled={busy || materialCount(state, cost.material) < cost.count || gold < cost.fee || (!full && today.tries >= PHANTOM_DAILY_TRIES)}
          onClick={() => run(full ? { type: "phantomAdvance", phantom: chosen } : { type: "phantomRaise", phantom: chosen, tries })}>{full ? "Thăng bậc" : "Nâng cấp"}</button>
      </>}
    </>}
    <hr />
    <DustCompose {...{ state, busy, run }} />
  </>;
}

function DustCompose({ state, busy, run }: Pick<UpgradeTabProps<EquipmentItem>, "state" | "busy" | "run">) {
  const [product, setProduct] = useState<keyof typeof PHANTOM_DUST_RECIPES>("sand"), [count, setCount] = useState(1);
  const recipe = PHANTOM_DUST_RECIPES[product], need = recipe.count * count, fee = recipe.fee * count;
  return <>
    <p>Hợp {recipe.count} {PHANTOM_DUST.dust.name} thành 1 {PHANTOM_DUST[product].name}, chắc chắn thành công.</p>
    <Choices label="Thành phẩm" value={product} onChoose={setProduct} options={[{ value: "sand", label: PHANTOM_DUST.sand.name }, { value: "stone", label: PHANTOM_DUST.stone.name }]} />
    <Choices label="Số viên" value={count} onChoose={setCount} options={[1, 10, 99].map(value => ({ value, label: `${value} viên` }))} />
    <Material {...{ state, busy, run }} material={PHANTOM_DUST.dust} need={need} />
    <Fee><Money copper={fee} /></Fee>
    <button type="button" disabled={busy || materialCount(state, PHANTOM_DUST.dust) < need || state.wallet.gold < fee} onClick={() => run({ type: "phantomDust", product, count })}>Hợp {fmt(count)} viên</button>
  </>;
}
