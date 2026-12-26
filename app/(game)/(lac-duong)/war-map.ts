import type { CityBounds, GridFile, MapPoint } from "./navigation";

// The guild battlefield is the western meadow of Tung Sơn, cut out so that a crowd loads a much smaller map.
export const WAR_MAP_SIZE = 128;
export const WAR_ORIGIN: MapPoint = { x: 32, z: 16 };
const OPEN_AREA = { minX: 38, maxX: 144, minZ: 34, maxZ: 136 };

const fromSongshan = (x: number, z: number): MapPoint => ({ x: x - WAR_ORIGIN.x, z: z - WAR_ORIGIN.z });

export const WAR_BOSS_POINT = fromSongshan(92, 88);
export const WAR_GATES: readonly (MapPoint & { name: string })[] = [
  { name: "Tây Môn", ...fromSongshan(46, 52) },
  { name: "Nam Môn", ...fromSongshan(50, 126) },
  { name: "Đông Môn", ...fromSongshan(138, 104) },
  { name: "Bắc Môn", ...fromSongshan(118, 42) },
];

/** The steward stands by the market square of Lạc Dương. */
export const WAR_NPC = { id: "bang-chien", name: "Sứ Giả Bang Chiến", title: "Cổ Chiến Trường", model: "67", point: { x: 183, z: 334 }, heading: Math.PI } as const;
export const WAR_NPC_RANGE = 5;

type Grid<Cells> = GridFile & { cells: Cells };

function cut<Cells extends Uint8Array | Float32Array>(source: Grid<Cells>, songshan: CityBounds, extra: number): Grid<Cells> {
  const scale = 1 / source.cellSize;
  const size = WAR_MAP_SIZE * scale + extra;
  const left = WAR_ORIGIN.x * scale, top = WAR_ORIGIN.z * scale;
  const cells = source.cells.slice(0, size * size) as Cells;
  for (let row = 0; row < size; row++) {
    const start = (top + row) * source.columns + left;
    cells.set(source.cells.subarray(start, start + size), row * size);
  }
  return { ...source, cells, columns: size, rows: size, minX: songshan.minX + WAR_ORIGIN.x, minZ: songshan.minZ + WAR_ORIGIN.z };
}

export function warMapBounds(songshan: CityBounds): CityBounds {
  const minX = songshan.minX + WAR_ORIGIN.x, minZ = songshan.minZ + WAR_ORIGIN.z;
  return { minX, maxX: minX + WAR_MAP_SIZE, minZ, maxZ: minZ + WAR_MAP_SIZE };
}

/** Walkable cells of the battlefield. Everything outside the meadow is closed. */
export function warNavigation(source: Grid<Uint8Array>, songshan: CityBounds) {
  const grid = cut(source, songshan, 0);
  for (let row = 0; row < grid.rows; row++) {
    for (let column = 0; column < grid.columns; column++) {
      const x = WAR_ORIGIN.x + (column + 0.5) * grid.cellSize, z = WAR_ORIGIN.z + (row + 0.5) * grid.cellSize;
      if (x < OPEN_AREA.minX || x > OPEN_AREA.maxX || z < OPEN_AREA.minZ || z > OPEN_AREA.maxZ) grid.cells[row * grid.columns + column] = 1;
    }
  }
  return grid;
}

export const warHeightfield = (source: Grid<Float32Array>, songshan: CityBounds) => cut(source, songshan, 1);
