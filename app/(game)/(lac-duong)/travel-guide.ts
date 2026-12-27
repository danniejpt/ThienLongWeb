import { bachLamHySpawn } from "@/lib/lac-duong-combat/bach-lam-hy";
import type { SongshanSpawn } from "@/lib/lac-duong-combat/songshan";
import { isServiceNpc, PHARMACY_NPC_ID, VAN_DIEU_DIEU_NPC_ID, type ServiceNpcId } from "@/lib/luoyang-npc-services";
import { GAME_MAPS, GEM_NPC_ID, type GameMapId } from "./game-maps";
import { LONG_BA_THIEN } from "./long-ba-thien";
import type { CityBounds, MapPoint } from "./navigation";
import { SACH_LAM } from "./sach-lam";
import { PHOENIX_CRYSTALS, PHOENIX_FLAG_POINT, PHOENIX_GATES, PHOENIX_NPC } from "./phoenix-map";
import { TONGLIEU_CAULDRONS, TONGLIEU_NPC, TONGLIEU_STRUCTURES } from "./tonglieu-map";
import { STARTER_NPC } from "./starter-npc";
import { HIDDEN_WEAPON_NPC_ID } from "@/lib/lac-duong-combat/hidden-weapon";
import { FORGE_NPCS } from "./forge-npcs";
import { TATTOO_NPC } from "./tattoo-npc";
import { TOKEN_NPC } from "./token-npc";
import { WAR_BOSS_POINT, WAR_GATES, WAR_NPC } from "./war-map";
import nativeGuide from "./travel-guide-data.json";

export type GuideCategory = "npc" | "monster" | "elite" | "transfer";

export type GuideDestination = {
  id: string;
  category: GuideCategory;
  serviceNpc?: ServiceNpcId;
  group: number;
  name: string;
  summary: string;
  tooltip?: string;
  point: MapPoint;
};

type GuideNpc = MapPoint & { id: number | string; name: string; title?: string };
type GuideSpecies = Pick<SongshanSpawn, "name" | "level" | "elite">;
type GuideMonster = { hp: number; position: MapPoint; spawn: GuideSpecies };

const LUOYANG_GUIDE_NPCS = [
  { id: STARTER_NPC.id, summary: "Tặng đồ", tooltip: "Nhận trọn bộ trang bị theo môn phái, một lần", ahead: 2 },
  { id: TOKEN_NPC.id, summary: "Lệnh Bài", tooltip: "Nhận và nâng cấp Bang Hội Lệnh Bài", ahead: 2 },
  { id: TATTOO_NPC.id, summary: "Long Văn", tooltip: "Mua và nâng cấp Long Văn", ahead: 2 },
  { id: FORGE_NPCS.refine.id, summary: "Cường hóa", tooltip: "Giám định, tư chất, cường hóa và chuyển cường hóa trang bị", ahead: 2 },
  { id: FORGE_NPCS.engraving.id, summary: "Điêu Văn", tooltip: "Hợp thành, khắc, nâng cấp và tinh hội điêu văn", ahead: 2 },
  { id: FORGE_NPCS.soul.id, summary: "Võ Hồn", tooltip: "Mua và nâng cấp Võ Hồn", ahead: -2 },
  { id: HIDDEN_WEAPON_NPC_ID, summary: "Ám Khí", tooltip: "Mua, tu luyện và nâng cấp Ám Khí", ahead: 2 },
  { id: WAR_NPC.id, summary: "Bang chiến", tooltip: "Chọn bang hội và vào Cổ Chiến Trường", ahead: -2 },
  { id: PHOENIX_NPC.id, summary: "Đoạt trụ, cướp cờ", tooltip: "Chọn bang hội và vào Phượng Hoàng Cổ Thành", ahead: -2 },
  { id: TONGLIEU_NPC.id, summary: "Tống Liêu", tooltip: "Ghi danh Tống Liêu Đại Chiến và nhận thưởng", ahead: -2 },
  { id: GEM_NPC_ID, summary: "Bảo thạch", tooltip: "Khảm, gỡ và hợp thành bảo thạch" },
  { id: LONG_BA_THIEN.id, summary: "Hồi máu", tooltip: "Hồi máu tại lôi đài" },
  { id: "trainer", summary: "Gia nhập phái", tooltip: "Gia nhập hoặc chuyển môn phái" },
  { id: "hoanini", summary: "Sự kiện", tooltip: "Thắp Hoa Đăng tại Quảng trường Tiền Phủ" },
] as const;

const CLIENT_SERVICE_NPCS = nativeGuide.destinations.luoyang.filter(row => isServiceNpc(row.id));

function withinMap({ x, z }: MapPoint, size: number) {
  return x > 0 && z > 0 && x < size && z < size;
}

function toMapPoint(bounds: CityBounds, { x, z }: MapPoint): MapPoint {
  return { x: x - bounds.minX, z: z - bounds.minZ };
}

export function listLuoyangGuideDestinations(bounds: CityBounds, npcs: readonly GuideNpc[]): GuideDestination[] {
  const { destination, gate, size } = GAME_MAPS.luoyang;
  const destinations: GuideDestination[] = [{
    id: "portal:" + destination,
    category: "transfer",
    group: 99,
    name: "Bản đồ: " + GAME_MAPS[destination].name,
    summary: "Vận chuyển",
    point: { ...gate },
  }];

  for (const entry of [...LUOYANG_GUIDE_NPCS, ...CLIENT_SERVICE_NPCS]) {
    const { id, summary, tooltip } = entry;
    const npc = npcs.find(placement => placement.id === id);
    if (!npc) continue;
    const point = toMapPoint(bounds, npc);
    // Stop in front of the NPC, not on top of it.
    if ("ahead" in entry) point.z += entry.ahead;
    if (!withinMap(point, size)) continue;
    destinations.push({
      id: "npc:" + typeof id + ":" + id,
      category: "npc",
      ...(isServiceNpc(id) && { serviceNpc: id }),
      group: id === PHARMACY_NPC_ID || id === VAN_DIEU_DIEU_NPC_ID ? 6 : 5,
      name: npc.name,
      summary: id === PHARMACY_NPC_ID ? "Bán thuốc" : summary,
      tooltip: id === VAN_DIEU_DIEU_NPC_ID ? "Luyện kỹ năng, hoàn đồng và kiểm tra trưởng thành" : tooltip,
      point,
    });
  }
  return destinations;
}

export function listSongshanGuideDestinations(
  bounds: CityBounds,
  player: MapPoint,
  spawns: readonly (GuideSpecies & MapPoint)[],
  visibleMobs: Iterable<GuideMonster> = [],
  bachLamHyInLibrary = false,
): GuideDestination[] {
  const size = GAME_MAPS.songshan.size;
  const transfers: GuideDestination[] = nativeGuide.destinations.songshan
    .filter(row => row.group === 99 && withinMap(row.point, size))
    .map(row => ({
      id: "waypoint:" + row.id,
      category: "transfer",
      group: row.group,
      name: row.name,
      summary: row.summary,
      tooltip: row.tooltip,
      point: row.point,
    }));

  const origin = toMapPoint(bounds, player);
  const groups = new Map<string, { destination: GuideDestination; distanceSquared: number; live: boolean }>();

  function consider(spawn: GuideSpecies, point: MapPoint, live: boolean) {
    if (!withinMap(point, size)) return;
    const category = spawn.elite ? "elite" : "monster";
    const id = category + ":" + spawn.name;
    const distanceSquared = (point.x - origin.x) ** 2 + (point.z - origin.z) ** 2;
    const previous = groups.get(id);
    if (live && !previous) return;
    if (previous?.live === live && previous.distanceSquared <= distanceSquared) return;
    groups.set(id, { distanceSquared, live, destination: {
      id,
      category,
      group: spawn.elite ? -1 : 1,
      name: spawn.name,
      summary: spawn.elite ? "Đầu mục" : "Cấp " + spawn.level,
      tooltip: spawn.name + " · Cấp " + spawn.level,
      point: { x: point.x, z: point.z },
    } });
  }

  // Map placements define the roster. Visible living mobs refine each species' destination.
  for (const spawn of spawns) consider(spawn, spawn, false);
  if (bachLamHyInLibrary) {
    const boss = bachLamHySpawn("songshan");
    consider(boss, boss, false);
  }
  for (const { hp, position, spawn } of visibleMobs) {
    if (hp > 0) consider(spawn, position, true);
  }
  return [...transfers, { id: SACH_LAM.id, category: "npc", group: 2, name: SACH_LAM.name,
    summary: "Thư viện Tung Sơn", point: SACH_LAM.point }, ...Array.from(groups.values(), entry => entry.destination)];
}

export function listWarGuideDestinations(): GuideDestination[] {
  return [
    { id: "war:boss", category: "elite", group: -1, name: "Boss Bang Chiến", summary: "Đầu mục", point: { ...WAR_BOSS_POINT } },
    ...WAR_GATES.map(({ name, x, z }): GuideDestination =>
      ({ id: "war:" + name, category: "transfer", group: 99, name, summary: "Cổng vào", point: { x, z } })),
  ];
}

export function listPhoenixGuideDestinations(): GuideDestination[] {
  return [
    { id: "phoenix:flag", category: "elite", group: -1, name: "Phượng Hoàng Kỳ", summary: "Giữa thành", point: { ...PHOENIX_FLAG_POINT } },
    ...PHOENIX_CRYSTALS.map(({ id, name, place, x, z }): GuideDestination =>
      ({ id: "phoenix:" + id, category: "elite", group: -1, name, summary: place, point: { x: x + 2, z } })),
    ...PHOENIX_GATES.map(({ name, x, z }): GuideDestination =>
      ({ id: "phoenix:" + name, category: "transfer", group: 99, name, summary: "Doanh trại", point: { x, z } })),
  ];
}

export function listTongLieuGuideDestinations(): GuideDestination[] {
  return [
    ...TONGLIEU_CAULDRONS.map(({ id, name, x, z }): GuideDestination =>
      ({ id: "tonglieu:dinh-" + id, category: "transfer", group: 99, name, summary: "Chiếm giữ", point: { x: x + 3, z } })),
    ...TONGLIEU_STRUCTURES.map(({ id, name, kind, x, z }): GuideDestination =>
      ({ id: "tonglieu:" + id, category: "elite", group: kind === "outer" ? -1 : 1, name, summary: kind === "outer" ? "Tháp ngoài" : kind === "chu-soai" ? "Chủ soái" : "Tứ Tượng",
        point: { x: x + 3, z } })),
  ];
}

export function readGuidePoint(x: string, z: string, mapId: GameMapId): MapPoint | undefined {
  if (!/^\d{1,3}$/.test(x) || !/^\d{1,3}$/.test(z)) return undefined;
  const point = { x: Number(x), z: Number(z) };
  return withinMap(point, GAME_MAPS[mapId].size) ? point : undefined;
}
