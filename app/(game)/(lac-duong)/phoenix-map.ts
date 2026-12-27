import type { MapPoint } from "./navigation";

// The original scene PhoenixPlain, converted by scripts/lac-duong/build-phoenix-map.ts.
export const PHOENIX_MAP_SIZE = 320;

/** The four altars at the inner corners of the city. */
export const PHOENIX_CRYSTALS = [
  { id: "phong", name: "Trụ Phong", place: "Tây Bắc", x: 92, z: 90 },
  { id: "thuy", name: "Trụ Thủy", place: "Đông Bắc", x: 229, z: 90 },
  { id: "loi", name: "Trụ Lôi", place: "Tây Nam", x: 91, z: 229 },
  { id: "hoa", name: "Trụ Hỏa", place: "Đông Nam", x: 230, z: 230 },
] as const;
export type CrystalId = (typeof PHOENIX_CRYSTALS)[number]["id"];

/** The platform in the middle where the banner stands. */
export const PHOENIX_FLAG_POINT: MapPoint = { x: 162, z: 161 };

/** The eight camps of the original, two behind each corner of the city. */
export const PHOENIX_GATES: readonly (MapPoint & { name: string; corner: 0 | 1 | 2 | 3 })[] = [
  { name: "Doanh Càn", corner: 0, x: 66, z: 35 },
  { name: "Doanh Đoài", corner: 0, x: 34, z: 60 },
  { name: "Doanh Khôn", corner: 1, x: 252, z: 28 },
  { name: "Doanh Chấn", corner: 1, x: 288, z: 62 },
  { name: "Doanh Tốn", corner: 2, x: 292, z: 250 },
  { name: "Doanh Khảm", corner: 2, x: 261, z: 291 },
  { name: "Doanh Ly", corner: 3, x: 68, z: 291 },
  { name: "Doanh Cấn", corner: 3, x: 28, z: 239 },
];
export const PHOENIX_CORNERS = ["Tây Bắc", "Đông Bắc", "Đông Nam", "Tây Nam"] as const;

/** Where the bots of each guild gather, in the order of the guild list. Everyone else picks a camp freely. */
export const PHOENIX_CORNER_OF_GUILD = [0, 1, 2] as const;

/** The herald stands across the square from the guild war steward. */
export const PHOENIX_NPC = { id: "phuong-hoang", name: "Sứ Giả Phượng Hoàng", title: "Phượng Hoàng Cổ Thành", model: "67", point: { x: 177, z: 330 }, heading: Math.PI } as const;
export const PHOENIX_NPC_RANGE = 5;
