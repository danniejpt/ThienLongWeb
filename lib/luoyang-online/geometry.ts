import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { canTraverseChallenge } from "../../app/(game)/(lac-duong)/challenge-area";
import { duelArenaLayout } from "../../app/(game)/(lac-duong)/duel-arena";
import { GAME_MAPS, toWorldPoint, type GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { clearsWalkCircle, createNavigation, type CityBounds, type GridFile, type MapPoint, type WalkClearance } from "../../app/(game)/(lac-duong)/navigation";
import { warMapBounds, warNavigation } from "../../app/(game)/(lac-duong)/war-map";
import { indexWallObstacles, type WallObstacle } from "../../app/(game)/(lac-duong)/wall-collision";
import type { SongshanSpawn, SongshanSpawnPoint } from "../lac-duong-combat/songshan";

export type PackedMap = {
  bounds: CityBounds;
  spawn: MapPoint;
  navigation: GridFile;
  cells: string;
  colliders: CityBounds[];
  walls: WallObstacle[];
};

export type PackedWorld = {
  version: string;
  // The duel arena is generated and the battlefield is cut from Tung Sơn, so neither is part of the packed file.
  maps: Record<Exclude<GameMapId, "loidai" | "cochien">, PackedMap>;
  npcs: (MapPoint & { id: string | number })[];
  songshan: { placements: SongshanSpawn[]; eliteCandidates: Record<string, SongshanSpawnPoint[]> };
};

const waitingRoutes: (() => void)[] = [];

function resumeNextRoute() {
  waitingRoutes.shift()?.();
  if (waitingRoutes.length) setImmediate(resumeNextRoute);
}

function yieldRoute() {
  return new Promise<void>(resolve => {
    waitingRoutes.push(resolve);
    // Advance one search at a time so a burst of requests cannot monopolize the tick.
    if (waitingRoutes.length === 1) setImmediate(resumeNextRoute);
  });
}

function prepareMap(packed: Omit<PackedMap, "cells"> & { cells: string | Uint8Array }, town: boolean) {
  const cells = typeof packed.cells === "string" ? Buffer.from(packed.cells, "base64") : packed.cells;
  if (cells.length !== packed.navigation.columns * packed.navigation.rows) throw new Error("Invalid server navigation grid");
  const nav = createNavigation(packed.bounds, packed.colliders, { ...packed.navigation, cells }, indexWallObstacles(packed.walls));
  const toNative = ({ x, z }: MapPoint) => ({ x: x - packed.bounds.minX, z: z - packed.bounds.minZ });
  const toWorld = (point: MapPoint) => toWorldPoint(packed.bounds, point);
  const bounds = { minX: 0, minZ: 0, maxX: packed.bounds.maxX - packed.bounds.minX, maxZ: packed.bounds.maxZ - packed.bounds.minZ };
  const bounded = (point: MapPoint) => point.x >= 0 && point.x <= bounds.maxX && point.z >= 0 && point.z <= bounds.maxZ;
  const playerTravel = town ? (from: MapPoint, to: MapPoint) => canTraverseChallenge(toNative(from), toNative(to)) : undefined;
  return {
    bounds, toNative, spawn: toNative(packed.spawn),
    canStand(point: MapPoint) {
      const world = toWorld(point);
      return bounded(point) && nav.canStand(world.x, world.z);
    },
    route(from: MapPoint, to: MapPoint) {
      return bounded(to) ? nav.route(toWorld(from), toWorld(to)).map(toNative) : [];
    },
    canWalkDirect(from: MapPoint, to: MapPoint) {
      return bounded(to) && nav.direct(toWorld(from), toWorld(to));
    },
    playerRoute(from: MapPoint, to: MapPoint) {
      return bounded(to) ? nav.route(toWorld(from), toWorld(to), playerTravel).map(toNative) : [];
    },
    schedulePlayerRoute(from: MapPoint, to: MapPoint, signal?: AbortSignal, searchRadius?: number, clearance?: WalkClearance) {
      if (!bounded(to)) return [];
      const destination = toWorld(to);
      const avoid = clearance && { ...clearance, center: toWorld(clearance.center) };
      const radiusSquared = searchRadius === undefined ? Infinity : searchRadius * searchRadius;
      const travel = searchRadius === undefined && !avoid ? playerTravel : (start: MapPoint, end: MapPoint) => {
        const dx = end.x - destination.x, dz = end.z - destination.z;
        return dx * dx + dz * dz <= radiusSquared && (!avoid || clearsWalkCircle(start, end, avoid)) &&
          (!playerTravel || playerTravel(start, end));
      };
      const result = nav.scheduleRoute(toWorld(from), destination, travel, { signal, yieldControl: yieldRoute });
      return Array.isArray(result) ? result.map(toNative) : result.then(path => path.map(toNative));
    },
    traceLanding(from: MapPoint, to: MapPoint) {
      if (!bounded(to)) return undefined;
      const requested = toWorld(to);
      const result = nav.directLanding(toWorld(from), requested);
      return result === requested ? to : result && toNative(result);
    },
    direct(from: MapPoint, to: MapPoint) {
      if (from.x === to.x && from.z === to.z) return true;
      const result = this.traceLanding(from, to);
      return !!result && Math.hypot(result.x - to.x, result.z - to.z) < 0.15;
    },
  };
}

function warMap({ bounds: songshan, navigation, cells, colliders, walls }: PackedMap) {
  const bounds = warMapBounds(songshan);
  const { cells: open, ...grid } = warNavigation({ ...navigation, cells: Uint8Array.from(Buffer.from(cells, "base64")) }, songshan);
  return prepareMap({ bounds, spawn: { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }, navigation: grid,
    cells: open, colliders, walls }, false);
}

export async function loadWorldGeometry(path = "data/luoyang-world.v1.json.gz") {
  const packed = JSON.parse(gunzipSync(await readFile(path)).toString("utf8")) as PackedWorld;
  if (!/^[0-9a-f]{64}$/.test(packed.version)) throw new Error("Invalid server map version");
  const maps = { luoyang: prepareMap(packed.maps.luoyang, true), songshan: prepareMap(packed.maps.songshan, false),
    loidai: prepareMap({ ...duelArenaLayout(), colliders: [], walls: [] }, false), cochien: warMap(packed.maps.songshan) };
  if (Object.keys(GAME_MAPS).some(id => !maps[id as GameMapId])) throw new Error("Missing game map");
  return {
    version: packed.version, maps, songshan: packed.songshan,
    npcs: new Map(packed.npcs.map(({ id, ...world }) => [id, maps.luoyang.toNative(world)])),
  };
}

export type WorldGeometry = Awaited<ReturnType<typeof loadWorldGeometry>>;
