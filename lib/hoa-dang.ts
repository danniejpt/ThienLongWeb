import type { ArenaPoint } from "./lac-duong-combat/model";
import type { SongshanLootItem } from "./lac-duong-combat/songshan";

export const HOANINI_ID = "hoanini";
export const HOA_DANG_CENTER = { x: 256, z: 246 } as const;
export const HOA_DANG_LANTERN_NAME = "Hoa Đăng Rồng Việt";
export const HOA_DANG_DAILY_COUNT = 10;
export const HOA_DANG_TUNG_SON_DROP_PERCENT = 5;
export const HOA_DANG_PLACE_MS = 3_000;
export const HOA_DANG_FLIGHT_MS = 180_000;
export const HOA_DANG_BAG_MS = 120_000;
export const HOA_DANG_PROTECTION_MS = 180_000;
export const HOA_DANG_BREAK_MS = 3_000;
export const HOA_DANG_ASCENT_MS = 4_000;
export const HOA_DANG_SPACING = 3;
export const HOA_DANG_REACH = 3;
export const HOA_DANG_ITEM = 32000212;
export const HOA_DANG_HAMMER = 39000002;
export const HOA_DANG_PROTECTION = 39000003;
export const HOA_DANG_PROTECTION_PRICE = 5_000;
export const HOA_DANG_ASSETS = "/assets/lac-duong-local/hoa-dang/";

export const HOA_DANG_ITEMS = {
  [HOA_DANG_ITEM]: { name: "Hoa Đăng", icon: "lantern.png", description: "Nhấn chuột phải tại Quảng trường Tiền Phủ để vận khí 3 giây và đặt Hoa Đăng." },
  [HOA_DANG_HAMMER]: { name: "Búa phá Long Đăng", icon: "hammer.png", description: "Chọn đèn của người chơi khác rồi vận khí 3 giây để phá. Đèn đang được bảo vệ sẽ giữ nguyên." },
  [HOA_DANG_PROTECTION]: { name: "Bảo vệ Long Đăng", icon: "protection.png", description: "Nhấn chuột phải để bảo vệ các đèn của bạn khỏi búa trong 3 phút." },
} as const;

export type HoaDangItemId = keyof typeof HOA_DANG_ITEMS;
export type HoaDangDrop = SongshanLootItem | { itemId: HoaDangItemId; quantity: 1 };
export const isHoaDangItem = (id: number): id is HoaDangItemId => Object.hasOwn(HOA_DANG_ITEMS, id);

export function inHoaDangPlaza({ x, z }: ArenaPoint) {
  return x >= 230 && x <= 281 && z >= 233 && z <= 260;
}

export function hoaDangDay(now: number) {
  return new Date(now + 7 * 60 * 60_000).toISOString().slice(0, 10);
}

export type HoaDangPlaceView = { position: ArenaPoint; startedAt: number; completesAt: number };
export type HoaDangBreakView = HoaDangPlaceView & { lampId: string };
export type HoaDangCastResult = { at: number; message: string; ok: boolean };
export type HoaDangPlayerStatus = {
  canClaim: boolean;
  protectedUntil: number;
  placing?: HoaDangPlaceView;
  breaking?: HoaDangBreakView;
  lastPlace?: HoaDangCastResult;
  lastBreak?: HoaDangCastResult;
};
export type HoaDangPlayerView = HoaDangPlayerStatus & { serverTime: number };
export type HoaDangPlayerState = {
  claimedDay?: string;
  protectedUntil?: number;
  placing?: HoaDangPlaceView;
  breaking?: HoaDangBreakView;
  lastPlace?: HoaDangCastResult;
  lastBreak?: HoaDangCastResult;
};
export type HoaDangIntent =
  | { type: "claim" }
  | { type: "place" }
  | { type: "protect" }
  | { type: "break"; lampId: string }
  | { type: "collect"; lampId: string; itemId?: number };

export type HoaDangLamp = { id: string; position: ArenaPoint; name: string; mine: boolean; fliesAt: number; protectedUntil: number; flying: boolean };
export type HoaDangBag = { id: string; position: ArenaPoint; items: HoaDangDrop[]; expiresAt: number };
export type HoaDangRankingEntry = { name: string; score: number; reachedAt: number };
export type HoaDangScene = { lamps: HoaDangLamp[]; bags: HoaDangBag[]; serverTime: number };
