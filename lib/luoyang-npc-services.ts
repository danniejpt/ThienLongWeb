export const PHARMACY_NPC_ID = 131;
export const VAN_DIEU_DIEU_NPC_ID = 127;

export const APPEARANCE_NPC_IDS = {
  hair: 47,
  hairstyle: 115,
  face: 113,
} as const;

export type AppearanceService = keyof typeof APPEARANCE_NPC_IDS;
export type ServiceNpcId = typeof PHARMACY_NPC_ID | typeof VAN_DIEU_DIEU_NPC_ID |
  (typeof APPEARANCE_NPC_IDS)[AppearanceService];

export function isServiceNpc(id: number | string): id is ServiceNpcId {
  return id === PHARMACY_NPC_ID || id === VAN_DIEU_DIEU_NPC_ID || id === APPEARANCE_NPC_IDS.hair ||
    id === APPEARANCE_NPC_IDS.hairstyle || id === APPEARANCE_NPC_IDS.face;
}

export function appearanceServiceAtNpc(id: ServiceNpcId | undefined): AppearanceService | undefined {
  if (id === APPEARANCE_NPC_IDS.hair) return "hair";
  if (id === APPEARANCE_NPC_IDS.hairstyle) return "hairstyle";
  if (id === APPEARANCE_NPC_IDS.face) return "face";
}

export const APPEARANCE_FEE = 5 * 10_000;
