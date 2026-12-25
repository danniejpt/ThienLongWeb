import { HAIR_COLORS, type Gender, type HairColor, type HairDyeColor, type LuoyangAppearance } from "./luoyang-character";
import data from "./luoyang-appearance-services.generated.json";
import { APPEARANCE_FEE, APPEARANCE_NPC_IDS, type AppearanceService } from "./luoyang-npc-services";

export type AppearanceStyleService = Exclude<AppearanceService, "hair">;
export type AppearanceServiceChoice =
  | { kind: "hair"; color: HairDyeColor }
  | { kind: "face"; faceId: number }
  | { kind: "hairstyle"; hairId: number };

const feeGold = APPEARANCE_FEE / 10_000;
const sourceFees = {
  hair: "Nhuộm tóc: chỉ cần Thuốc Nhuộm Tóc và ít tiền là có thể nhuộm tóc.",
  hairstyle: "Đổi tóc: Cần đổi kiểu tóc nào thì cần phát hình đồ đó. Đương nhiên ta sẽ thu 1 chút chi phí. Nếu không có phát hình đồ, thì ta không thể giúp các hạ được đâu.",
  face: "Nhớ mang theo tiền và Định Nhan Châu nhé!",
};
const serviceVerbs = { hair: "nhuộm tóc", hairstyle: "đổi kiểu tóc", face: "sửa dung mạo" };

function guide(kind: AppearanceService) {
  const plain = data.npcs[kind].guide.replace(/#[cg][\da-f]{6}|#[WY]/gi, "")
    .replace(/#r/g, " ").replace(/\s+/g, " ").trim();
  return plain.replace(sourceFees[kind], "Mỗi lần " + serviceVerbs[kind] + " tốn " + feeGold + " vàng.");
}

export const APPEARANCE_SERVICE_NPCS = {
  hair: { ...data.npcs.hair, id: APPEARANCE_NPC_IDS.hair,
    greeting: data.npcs.hair.greeting.replace("thuốc nhuộm tóc", feeGold + " vàng"), guide: guide("hair") },
  face: { ...data.npcs.face, id: APPEARANCE_NPC_IDS.face, guide: guide("face") },
  hairstyle: { ...data.npcs.hairstyle, id: APPEARANCE_NPC_IDS.hairstyle, guide: guide("hairstyle") },
} as const;

export const HAIR_CHANNEL_MAX = 200;
export const HAIR_BRIGHTNESS_SCALE = 240;
export const HAIR_BRIGHTNESS_MAX = 126;

export type HairDyeChannels = [red: number, green: number, blue: number];

export function hairDyeChannels(color: LuoyangAppearance["hairColor"]): HairDyeChannels {
  const hex = HAIR_COLORS[color as HairColor]?.hex ?? color;
  const rgb = Number.parseInt(hex.slice(1), 16);
  return [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255];
}

export function formatHairDye(rgb: HairDyeChannels): HairDyeColor {
  const hex = rgb.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("");
  return `#${hex}`;
}

// UI_CEGUI's hair colour adjustment uses CEGUI::colour's HSL luminance on a 0–240 scale.
export function hairDyeBrightness(rgb: HairDyeChannels) {
  const darkest = Math.fround(Math.min(...rgb) / 255);
  const lightest = Math.fround(Math.max(...rgb) / 255);
  return Math.trunc((darkest + lightest) * HAIR_BRIGHTNESS_SCALE / 2);
}

export function changeHairDyeBrightness([red, green, blue]: HairDyeChannels, brightness: number): HairDyeChannels {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const highest = Math.max(r, g, b);
  const lowest = Math.min(r, g, b);
  const range = highest - lowest;
  const lightness = brightness / HAIR_BRIGHTNESS_SCALE;
  if (!range) {
    const gray = Math.min(HAIR_CHANNEL_MAX, Math.trunc(lightness * 255));
    return [gray, gray, gray];
  }

  const originalLightness = (highest + lowest) / 2;
  const saturation = range / (1 - Math.abs(2 * originalLightness - 1));
  const chroma = saturation * (1 - Math.abs(2 * lightness - 1));
  const base = lightness - chroma / 2;
  const adjusted = (channel: number) => Math.min(HAIR_CHANNEL_MAX,
    Math.trunc((base + (channel - lowest) / range * chroma) * 255));
  return [adjusted(r), adjusted(g), adjusted(b)];
}

export function isAppearanceServiceHairColor(color: unknown): color is HairDyeColor {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/.test(color)) return false;
  const rgb = hairDyeChannels(color as HairDyeColor);
  return rgb.every(channel => channel <= HAIR_CHANNEL_MAX) && hairDyeBrightness(rgb) <= HAIR_BRIGHTNESS_MAX;
}

export function isAppearanceServiceStyle(gender: Gender, kind: AppearanceStyleService, id: unknown): id is number {
  return typeof id === "number" && data[kind][gender].includes(id);
}
