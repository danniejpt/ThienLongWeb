import table from "../../research/lac-duong-equipment/phantom-soul.json";
import type { DamageChannel } from "./model";

/** Phantom souls (Huyễn Hồn): six kinds of ten grades with ten levels each. Costs, attributes and effects are the original
 * WuhunWgLevel rows; odds, fees and requirements come from the original server scripts. */

export const PHANTOM_LEVEL = 80;
/** The worn martial soul must be composed this far before its phantoms do anything. */
export const PHANTOM_COMPOSE = 5;
export const PHANTOM_UNLOCK = { shards: 50, fee: 500_000 } as const;
export const PHANTOM_MAX_RANK = table.rows.length - 1;
export const PHANTOM_DAILY_TRIES = 100;
const LEVELS = 11;
/** Percent by the number of raises that succeeded today. */
const CHANCES = [100, 85, 70, 55, 40];
export const phantomChance = (wins: number) => CHANCES[Math.min(wins, CHANCES.length - 1)];

type PhantomItem = { itemId: number; name: string; icon: string; description: string; price?: number; source?: string };
const DUST_USE = "Nâng cấp Huyễn Hồn bậc";
export const PHANTOM_DUST = {
  /** The price is ours. */
  dust: { itemId: 20800012, name: "Hội Kim Trần", icon: "CircularTaskTool20_3", price: 10, description: `${DUST_USE} 1 đến 4 tại Vũ Đồng. Có thể hợp thành Hội Kim Sa hoặc Hội Kim Thạch.` },
  sand: { itemId: 20800014, name: "Hội Kim Sa", icon: "CircularTaskTool20_2", source: "Hợp từ 3 Hội Kim Trần, hoặc rơi từ boss", description: `${DUST_USE} 5 đến 7 tại Vũ Đồng.` },
  stone: { itemId: 20800016, name: "Hội Kim Thạch", icon: "CircularTaskTool20_1", source: "Hợp từ 5 Hội Kim Trần, hoặc rơi từ boss", description: `${DUST_USE} 8 đến 10 tại Vũ Đồng.` },
} as const satisfies Record<string, PhantomItem>;
export const PHANTOM_DUST_RECIPES = { sand: { count: 3, fee: 30_000 }, stone: { count: 5, fee: 50_000 } } as const;

const PHYSICAL = 3, ELEMENTAL = 6;
export type Phantom = { id: number; name: string; icon: string; channel: DamageChannel; stat: string; shard: PhantomItem; column: number };
/** What each one strengthens: its own attack, and the damage of that channel dealt or taken. */
export const PHANTOMS: Readonly<Record<number, Phantom>> = Object.fromEntries(([
  [1, "Linh Cơ Dao Bàn", "internal", PHYSICAL], [2, "Lưu Ly Kim Trản", "external", PHYSICAL], [3, "Thương Hải Du Lân", "ice", ELEMENTAL],
  [4, "Phượng Vũ Sa Hoa", "fire", ELEMENTAL], [5, "Huyền Liên Đạo Ảnh", "mystic", ELEMENTAL], [6, "Cửu U Trẫm Đỉnh", "poison", ELEMENTAL],
] as const).map(([id, name, channel, column]) => {
  const icon = `HuyenHon${id}`;
  return [id, { id, name, icon, channel, column, stat: channel + "Attack", shard: { itemId: 20799998 + id * 2, name: `Huyễn Hồn Tàn Phiến - ${name}`, icon,
    description: `Kích hoạt và thăng bậc Huyễn Hồn ${name} tại Vũ Đồng. Chỉ rơi từ boss và sự kiện.` } }];
}));
export const PHANTOM_SHARDS = Object.values(PHANTOMS).map(({ shard }) => shard);

export type PhantomSide = "can" | "khon";
export type PhantomData = {
  /** How far each unlocked phantom has come: eleven levels, from 0 to 10, in each grade. */
  ranks: Record<number, number>;
  /** The phantom in Càn, which strengthens attack, and the one in Khôn, which strengthens defence. */
  can?: number;
  khon?: number;
  /** Raises tried and raises that worked on this day. */
  day?: string;
  tries?: number;
  wins?: number;
};

export const phantomGrade = (rank: number) => Math.floor(rank / LEVELS) + 1;
export const phantomLevel = (rank: number) => rank % LEVELS;
export const phantomRankText = (rank: number) => `bậc ${phantomGrade(rank)} cấp ${phantomLevel(rank)}`;
/** At level 10 only shards take a phantom further, and they never fail. */
export const phantomFull = (rank: number) => phantomLevel(rank) === LEVELS - 1;
export function phantomCost(id: number, rank: number) {
  const [fee, count] = table.rows[rank], grade = phantomGrade(rank);
  return { fee, count, material: phantomFull(rank) ? PHANTOMS[id].shard : grade <= 4 ? PHANTOM_DUST.dust : grade <= 7 ? PHANTOM_DUST.sand : PHANTOM_DUST.stone };
}
export function phantomToday(data: PhantomData | undefined, day: string | undefined) {
  return data && data.day === day ? { tries: data.tries ?? 0, wins: data.wins ?? 0 } : { tries: 0, wins: 0 };
}

/** The attack a phantom adds: most in Càn, less in Khôn, least outside both. */
export const phantomValue = (id: number, rank: number, side?: PhantomSide) => table.rows[rank][PHANTOMS[id].column + (side === "can" ? 0 : side === "khon" ? 1 : 2)];
/** In 10,000. */
export const phantomRate = (rank: number) => table.rows[rank][2];
/** Which soul shows on the body: the phantom in Càn unless chosen otherwise. */
export type SoulLook = "can" | "khon" | "hidden";
/** The original visuals of each phantom at grades 1, 5 and 8. Those of Khôn are the same models under numbers 18 higher. */
export const PHANTOM_VISUALS: Readonly<Record<number, number>> = { 1: 744, 2: 741, 3: 732, 4: 735, 5: 738, 6: 729 };
export function phantomVisual({ ranks, can, khon }: PhantomData, look: SoulLook = "can") {
  // An empty place shows the phantom of the other one.
  const id = look === "khon" ? khon ?? can : can ?? khon;
  if (id === undefined) return;
  const grade = phantomGrade(ranks[id]);
  return PHANTOM_VISUALS[id] + (grade >= 8 ? 2 : grade >= 5 ? 1 : 0);
}
export const phantomSide = (data: PhantomData, id: number): PhantomSide | undefined => data.can === id ? "can" : data.khon === id ? "khon" : undefined;
export function phantomStats(data: PhantomData) {
  const stats: Record<string, number> = {};
  for (const { id, stat } of Object.values(PHANTOMS)) {
    const rank = data.ranks[id];
    if (rank !== undefined) stats[stat] = phantomValue(id, rank, phantomSide(data, id));
  }
  return stats;
}
/** Damage dealt and taken by channel, in 10,000. */
export type ChannelRates = Readonly<{ dealt?: Partial<Record<DamageChannel, number>>; taken?: Partial<Record<DamageChannel, number>> }>;
export function phantomRates({ ranks, can, khon }: PhantomData): ChannelRates | undefined {
  if (!can && !khon) return;
  return { ...(can && { dealt: { [PHANTOMS[can].channel]: phantomRate(ranks[can]) } }), ...(khon && { taken: { [PHANTOMS[khon].channel]: phantomRate(ranks[khon]) } }) };
}

const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
export function validPhantoms(value: unknown): value is PhantomData {
  if (!value || typeof value !== "object") return false;
  const { ranks, can, khon, day, tries, wins } = value as PhantomData;
  if (!ranks || typeof ranks !== "object" || Array.isArray(ranks)) return false;
  if (!Object.entries(ranks).every(([id, rank]) => Object.hasOwn(PHANTOMS, id) && whole(rank, 0, PHANTOM_MAX_RANK))) return false;
  if (![can, khon].every(id => id === undefined || (whole(id, 1, 6) && ranks[id] !== undefined)) || (can !== undefined && can === khon)) return false;
  if (day === undefined) return tries === undefined && wins === undefined;
  return typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) && whole(tries, 0, PHANTOM_DAILY_TRIES) && whole(wins, 0, tries!);
}
