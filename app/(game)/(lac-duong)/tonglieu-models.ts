import type { SideId, StructureKind } from "./tonglieu-map";

const ACTORS = "/assets/lac-duong-local/tonglieu/actors/";
type TongLieuActor = StructureKind | "xe";
/** Numbers of their own, so that they never meet the monsters of Tung Sơn. */
const IDS: Record<TongLieuActor, Record<SideId, number>> = {
  outer: { lieu: 99_001, tong: 99_001 },
  "thanh-long": { lieu: 99_002, tong: 99_002 },
  "bach-ho": { lieu: 99_003, tong: 99_003 },
  "chu-tuoc": { lieu: 99_004, tong: 99_004 },
  "huyen-vu": { lieu: 99_005, tong: 99_005 },
  "chu-soai": { lieu: 99_006, tong: 99_007 },
  xe: { lieu: 99_008, tong: 99_009 },
};
export const tongLieuModel = (kind: TongLieuActor, side: SideId) => IDS[kind][side];

const MOVES = { idle: "idle", run: "run", walk: "run", attack: "attack", hit: "hit", death: "death" } as const;
const tower = (file: string, height: number, scale: number) => ({ url: ACTORS + file + ".glb", height, sourceBaseY: 0, scale, clips: { attack: "attack" } });
/** Heights are in metres on the battlefield, after scaling. */
export const TONGLIEU_MODELS = {
  99001: { ...tower("thap", 8.6, 1.4), clips: { idle: "idle", attack: "idle" } },
  99002: tower("thanh-long", 6.3, 1.8),
  99003: tower("bach-ho", 6.7, 1.8),
  99004: tower("chu-tuoc", 7.9, 1.3),
  99005: tower("huyen-vu", 6.3, 1.8),
  99006: { url: ACTORS + "soai-lieu.glb", height: 4.6, sourceBaseY: 0, scale: 1.6, clips: MOVES },
  99007: { url: ACTORS + "soai-tong.glb", height: 4.4, sourceBaseY: 0, scale: 1.6, clips: MOVES },
  99008: { url: ACTORS + "xe-lieu.glb", height: 3.6, sourceBaseY: 0, scale: 1.25, clips: MOVES },
  99009: { url: ACTORS + "xe-tong.glb", height: 3.3, sourceBaseY: 0, scale: 1.25, clips: MOVES },
};
/** What a fallen tower leaves behind. The commander leaves nothing. */
export const TONGLIEU_RUINS: Partial<Record<StructureKind, { url: string; scale: number }>> = {
  outer: { url: ACTORS + "thap-vo.glb", scale: 1.4 },
  "thanh-long": { url: ACTORS + "thanh-long-vo.glb", scale: 1.8 },
  "bach-ho": { url: ACTORS + "bach-ho-vo.glb", scale: 1.8 },
  "chu-tuoc": { url: ACTORS + "chu-tuoc-vo.glb", scale: 1.3 },
  "huyen-vu": { url: ACTORS + "huyen-vu-vo.glb", scale: 1.8 },
};
export const TONGLIEU_CAULDRON_MODELS = {
  tay: { url: ACTORS + "dinh-tay.glb", scale: 1.35 },
  trung: { url: ACTORS + "dinh-trung.glb", scale: 1.1 },
  dong: { url: ACTORS + "dinh-dong.glb", scale: 1.8 },
};
