/** The three NPCs who work on ordinary gear, on engravings and on the martial soul. */
export type ForgeService = "refine" | "engraving" | "soul";
export const FORGE_NPCS = {
  refine: { id: "phong-ho-tu", name: "Phong Hồ Tử", title: "Giám Định, Cường Hóa", model: "105", point: { x: 172, z: 320 }, heading: 0 },
  engraving: { id: "truong-hang-long", name: "Trương Hàng Long", title: "Điêu Văn Đại Sư", model: "256", point: { x: 188, z: 320 }, heading: 0 },
  soul: { id: "vu-dong", name: "Vũ Đồng", title: "Võ Hồn Đại Sư", model: "336", point: { x: 187, z: 334 }, heading: Math.PI },
} as const satisfies Record<ForgeService, object>;
export const FORGE_NPC_RANGE = 5;
export const FORGE_SERVICES = Object.keys(FORGE_NPCS) as ForgeService[];
export const forgeServiceOf = (npcId: number | string) => FORGE_SERVICES.find(service => FORGE_NPCS[service].id === npcId);
