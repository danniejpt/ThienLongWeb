import { DUEL_ARENA_SIZE } from "./duel-arena";
import type { CityBounds, MapPoint } from "./navigation";
import { WAR_MAP_SIZE, WAR_NPC } from "./war-map";

export const CLIENT_ASSET_ROOT = "/assets/lac-duong-local/";

export const GAME_MAPS = {
  luoyang: {
    name: "Lạc Dương",
    size: 512,
    layout: "city.json",
    model: "city.glb",
    mobileModel: "city.mobile.glb",
    nav: "city-nav.bin",
    height: "city-height.bin",
    minimap: "ui-map-luoyang",
    environment: "environment/",
    gate: { x: 256, z: 465 },
    arrival: { x: 256, z: 459 },
    destination: "songshan",
  },
  songshan: {
    name: "Tung Sơn",
    size: 320,
    layout: "songshan/layout.json",
    model: "songshan/map.glb",
    mobileModel: "songshan/map.mobile.glb",
    nav: "songshan/nav.bin",
    height: "songshan/height.bin",
    minimap: "songshan/minimap",
    environment: "songshan/environment/",
    gate: { x: 34, z: 55 },
    arrival: { x: 42, z: 54 },
    destination: "luoyang",
  },
  // Built from duel-arena.ts. Only an accepted duel leads here, so its gate is out of reach.
  loidai: {
    name: "Lôi Đài",
    size: DUEL_ARENA_SIZE,
    layout: "",
    model: "",
    mobileModel: "",
    nav: "",
    height: "",
    minimap: "",
    environment: "environment/",
    gate: { x: -1_000, z: -1_000 },
    arrival: { x: DUEL_ARENA_SIZE / 2, z: DUEL_ARENA_SIZE / 2 },
    destination: "luoyang",
  },
  // Cut from Tung Sơn by scripts/lac-duong/build-war-map.ts. Players enter and leave through the guild war steward.
  cochien: {
    name: "Cổ Chiến Trường",
    size: WAR_MAP_SIZE,
    layout: "cochien/layout.json",
    model: "cochien/map.glb",
    mobileModel: "cochien/map.mobile.glb",
    nav: "cochien/nav.bin",
    height: "cochien/height.bin",
    minimap: "cochien/minimap",
    environment: "songshan/environment/",
    gate: { x: -1_000, z: -1_000 },
    arrival: WAR_NPC.point,
    destination: "luoyang",
  },
} as const;

export type GameMapId = keyof typeof GAME_MAPS;
export const REMOVED_LUOYANG_NPCS: ReadonlySet<number | string> = new Set([68, 88]);
export const GEM_NPC_ID = 77;
export const PORTAL_RADIUS = 2;
export const RELIVE_POINT: MapPoint = { x: 177, z: 327 };

export const RELIVE_WAIT_MS = 300_000;

export function toWorldPoint(bounds: CityBounds, point: MapPoint): MapPoint {
  return { x: bounds.minX + point.x, z: bounds.minZ + point.z };
}
