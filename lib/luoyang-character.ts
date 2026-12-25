import catalog from "./luoyang-character-options.json";

export const LUOYANG_PATH = "/";
export const ONBOARDING_ASSETS = "/assets/lac-duong-local/onboarding/";
export const CHARACTER_OPTIONS = catalog;

export const HAIR_COLORS = {
  natural: { label: "Nguyên bản", hex: "#262628" },
  chestnut: { label: "Nâu hạt dẻ", hex: "#895139" },
  wine: { label: "Đỏ rượu", hex: "#8f3349" },
  ink: { label: "Xanh mực", hex: "#3b527e" },
  silver: { label: "Bạc", hex: "#bdc9d3" },
  honey: { label: "Vàng mật", hex: "#ba894d" },
} as const;

export const CHARACTER_NAME_MAX = 12;

export type Gender = keyof typeof CHARACTER_OPTIONS;
export type HairColor = keyof typeof HAIR_COLORS;
export type HairDyeColor = `#${string}`;
export type LuoyangAppearance = {
  gender: Gender;
  hairId: number;
  faceId: number;
  hairColor: HairColor | HairDyeColor;
  avatarId: number;
};
export type LuoyangCharacter = LuoyangAppearance & { name: string };

export function defaultLuoyangAppearance(gender: Gender): LuoyangAppearance & { hairColor: HairColor } {
  const { hair, face, avatar } = CHARACTER_OPTIONS[gender];
  return { gender, hairId: hair[0].id, faceId: face[0].id, hairColor: "natural", avatarId: avatar[0].id };
}

export function luoyangPortrait(avatarId?: number) {
  return avatarId === undefined ? "/assets/lac-duong-local/ui-player-portrait.png" : ONBOARDING_ASSETS + `avatar-${avatarId}.png`;
}
