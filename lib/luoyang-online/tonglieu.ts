import { TONGLIEU_STRUCTURES, type LaneId, type SideId, type StructureKind } from "../../app/(game)/(lac-duong)/tonglieu-map";
import type { SongshanLootItem } from "../lac-duong-combat/songshan";

// The rules of Tống Liêu Đại Chiến that both the server and the page need.

/** Registration opens at these times every day, Vietnam time. */
export const TONGLIEU_TIMES = [{ hour: 12, minute: 30 }, { hour: 21, minute: 0 }] as const;
export const TONGLIEU_SIGNUP_MS = 10 * 60_000;
export const TONGLIEU_PREP_MS = 30_000;
export const TONGLIEU_FIGHT_MS = 20 * 60_000;
export const TONGLIEU_RESULT_MS = 30_000;
export const TONGLIEU_TEAM_SIZE = 30;
export const TONGLIEU_RELIVE_MS = 15_000;
export const TONGLIEU_PROTECT_MS = 10_000;
/** A fighter who lost the connection keeps the seat this long. */
export const TONGLIEU_ABSENCE_MS = 3 * 60_000;

export const TONGLIEU_GATE_POINTS = 2_000;
export const TONGLIEU_MIN_POINTS = 80;
export const TONGLIEU_CAPTURE_RADIUS = 6;
export const TONGLIEU_CAPTURE_MS = 8_000;
export const TONGLIEU_CAPTURE_POINTS = { own: 20, team: 50 } as const;
export const TONGLIEU_HOLD = { everyMs: 10_000, points: 5 } as const;
export const TONGLIEU_CART = { hp: 400_000, holdMs: 3 * 60_000, percentPerSecond: 1, speed: 3 } as const;

export type StructureRule = { maxHp: number; percent: number; everyMs: number; range: number; own: number; team: number };
const CARDINAL = { maxHp: 180_000, range: 12, own: 250, team: 500 } as const;
/** Damage is a share of the victim's own maximum health, so that every school fears the same tower. */
export const STRUCTURE_RULES: Record<StructureKind, StructureRule> = {
  outer: { maxHp: 450_000, percent: 8, everyMs: 2_000, range: 12, own: 150, team: 300 },
  "thanh-long": { ...CARDINAL, percent: 6, everyMs: 2_000 },
  "bach-ho": { ...CARDINAL, percent: 15, everyMs: 3_000 },
  "chu-tuoc": { ...CARDINAL, percent: 4, everyMs: 1_000 },
  "huyen-vu": { ...CARDINAL, percent: 5, everyMs: 2_000 },
  "chu-soai": { maxHp: 500_000, percent: 10, everyMs: 2_000, range: 6, own: 500, team: 0 },
};

const VIETNAM_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** The registration window that is open now, or else the next one. */
export function tongLieuWindow(now: number) {
  const day = Math.floor((now + VIETNAM_OFFSET_MS) / DAY_MS) * DAY_MS - VIETNAM_OFFSET_MS;
  for (const start of [day, day + DAY_MS]) {
    for (const { hour, minute } of TONGLIEU_TIMES) {
      const opensAt = start + (hour * 60 + minute) * 60_000;
      if (now < opensAt + TONGLIEU_SIGNUP_MS) return { opensAt, closesAt: opensAt + TONGLIEU_SIGNUP_MS };
    }
  }
  throw new Error("Unreachable");
}

export type TongLieuPhase = "idle" | "signup" | "prep" | "fight" | "result";
export type TongLieuEnding = "commander" | "commander-health" | "towers" | "tower-health" | "points" | "draw";
export type TongLieuRow = { id: string; name: string; side: SideId; rank: number; points: number; kills: number; deaths: number; assists: number };
export type TongLieuResult = { winner?: SideId; ending: TongLieuEnding; rows: readonly TongLieuRow[] };
export type TongLieuReward = { at: number; won: boolean; rank: number; points: number; items: SongshanLootItem[] };

export type TongLieuView = {
  phase: TongLieuPhase;
  /** When registration opens or closes, the fight begins or ends, or everyone goes home. */
  until: number;
  signups: number;
  teams: readonly { side: SideId; points: number; members: number }[];
  /** Health in percent, in the order of TONGLIEU_STRUCTURES. */
  structures: readonly { hp: number; open: boolean }[];
  cauldrons: readonly { id: LaneId; owner?: SideId; taking?: SideId; progress: number }[];
  carts: readonly { side: SideId; hp: number }[];
  feed: readonly { id: number; text: string }[];
  result?: TongLieuResult;
  signed?: true;
  self?: { side: SideId; points: number; kills: number; deaths: number; assists: number; rank: number; reviveAt?: number; protectedUntil?: number };
  reward?: TongLieuReward;
};
export type TongLieuShared = Omit<TongLieuView, "signed" | "self" | "reward">;

export type TongLieuIntent = { type: "signup" } | { type: "cancel" } | { type: "claim" } | { type: "leave" };

export const structureIndex = (id: string) => TONGLIEU_STRUCTURES.findIndex(place => place.id === id);

export const TONGLIEU_ENDINGS: Record<TongLieuEnding, string> = {
  commander: "hạ được chủ soái địch",
  "commander-health": "chủ soái còn nhiều máu hơn",
  towers: "còn nhiều tháp Tứ Tượng hơn",
  "tower-health": "tháp Tứ Tượng còn nhiều máu hơn",
  points: "nhiều điểm phe hơn",
  draw: "hai phe ngang nhau",
};
export const SIDE_COLORS: Record<SideId, number> = { lieu: 0xe0503a, tong: 0x4a86ff };
