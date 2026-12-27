import type { MapPoint } from "./navigation";

// The original Song–Liao battlefield, converted by scripts/lac-duong/build-tonglieu-map.ts.
export const TONGLIEU_SIZE = 320;
export const TONGLIEU_CENTER: MapPoint = { x: 159, z: 160 };

/** Liêu holds the north of the map, Tống the south. */
export const TONGLIEU_SIDES = [
  { id: "lieu", name: "Liêu", camp: { x: 19, z: 88 }, heading: Math.PI / 2 },
  { id: "tong", name: "Tống", camp: { x: 297, z: 233 }, heading: -Math.PI / 2 },
] as const;
export type SideId = (typeof TONGLIEU_SIDES)[number]["id"];
export const sideName = (id: SideId) => TONGLIEU_SIDES.find(side => side.id === id)!.name;
export const otherSide = (id: SideId): SideId => id === "lieu" ? "tong" : "lieu";
export const CAMP_RADIUS = 26;

export type StructureKind = "outer" | "thanh-long" | "bach-ho" | "chu-tuoc" | "huyen-vu" | "chu-soai";
export type LaneId = "tay" | "trung" | "dong";
export type StructurePlace = MapPoint & { id: string; side: SideId; kind: StructureKind; name: string; lane?: LaneId };
/** The places are the ones written on the original map picture. */
export const TONGLIEU_STRUCTURES: readonly StructurePlace[] = [
  { id: "lieu-tay", side: "lieu", kind: "outer", lane: "tay", name: "Tháp Tây Liêu", x: 108, z: 92 },
  { id: "lieu-trung", side: "lieu", kind: "outer", lane: "trung", name: "Tháp Trung Liêu", x: 160, z: 101 },
  { id: "lieu-dong", side: "lieu", kind: "outer", lane: "dong", name: "Tháp Đông Liêu", x: 212, z: 92 },
  { id: "lieu-thanh-long", side: "lieu", kind: "thanh-long", name: "Thanh Long Tháp Liêu", x: 106, z: 58 },
  { id: "lieu-bach-ho", side: "lieu", kind: "bach-ho", name: "Bạch Hổ Tháp Liêu", x: 126, z: 85 },
  { id: "lieu-chu-tuoc", side: "lieu", kind: "chu-tuoc", name: "Chu Tước Tháp Liêu", x: 194, z: 85 },
  { id: "lieu-huyen-vu", side: "lieu", kind: "huyen-vu", name: "Huyền Vũ Tháp Liêu", x: 212, z: 58 },
  { id: "lieu-chu-soai", side: "lieu", kind: "chu-soai", name: "Chủ Soái Liêu", x: 159, z: 24 },
  { id: "tong-tay", side: "tong", kind: "outer", lane: "tay", name: "Tháp Tây Tống", x: 108, z: 238 },
  { id: "tong-trung", side: "tong", kind: "outer", lane: "trung", name: "Tháp Trung Tống", x: 159, z: 228 },
  { id: "tong-dong", side: "tong", kind: "outer", lane: "dong", name: "Tháp Đông Tống", x: 211, z: 238 },
  { id: "tong-thanh-long", side: "tong", kind: "thanh-long", name: "Thanh Long Tháp Tống", x: 108, z: 277 },
  { id: "tong-bach-ho", side: "tong", kind: "bach-ho", name: "Bạch Hổ Tháp Tống", x: 124, z: 250 },
  { id: "tong-chu-tuoc", side: "tong", kind: "chu-tuoc", name: "Chu Tước Tháp Tống", x: 196, z: 250 },
  { id: "tong-huyen-vu", side: "tong", kind: "huyen-vu", name: "Huyền Vũ Tháp Tống", x: 212, z: 277 },
  { id: "tong-chu-soai", side: "tong", kind: "chu-soai", name: "Chủ Soái Tống", x: 159, z: 295 },
];
export const TONGLIEU_CAULDRONS: readonly (MapPoint & { id: LaneId; name: string })[] = [
  { id: "tay", name: "Đỉnh Tây", x: 106, z: 160 },
  { id: "trung", name: "Đỉnh Trung", x: 159, z: 160 },
  { id: "dong", name: "Đỉnh Đông", x: 210, z: 160 },
];

/** Stands beside the guild war steward in Lạc Dương. */
export const TONGLIEU_NPC = { id: "tong-lieu", name: "Sứ Giả Tống Liêu", title: "Tống Liêu Đại Chiến", model: "67", point: { x: 179, z: 334 },
  heading: Math.PI } as const;
export const TONGLIEU_NPC_RANGE = 5;
