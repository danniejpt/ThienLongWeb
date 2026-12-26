import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp, { type Sharp } from "sharp";
import { CLIENT_ASSET_ROOT, GAME_MAPS } from "../../app/(game)/(lac-duong)/game-maps";
import { createGlb, loadPixels } from "./tlbb-glb";
import { readGridInfo, readHeightmap, readOgreMesh, readText, type OgreSubMesh, type Pixels } from "./tlbb-files";

// Converts a scene of the original TLBB client into the files a game map needs. Usage:
//   node --import tsx scripts/lac-duong/import-tlbb-map.ts <folder with Client/ and tlbb/> loidai
const SCENES = {
  loidai: { scene: "leitai_2", minimap: "jpg_leitai_2scene_0_0.dds" },
} as const;
const [folder, id] = process.argv.slice(2);
if (!folder || !(id in SCENES)) throw new Error("Usage: import-tlbb-map.ts <client folder> " + Object.keys(SCENES).join("|"));
const mapId = id as keyof typeof SCENES;
const source = SCENES[mapId], target = GAME_MAPS[mapId];
const DATA = join(folder, "Client", "Data"), ROOT = join("public", CLIENT_ASSET_ROOT);
/** The client measures in centimetres. */
const UNIT = 0.01;
const PATCH = 32;
/** Pixels of one terrain tile while its layers are blended. */
const TILE = 128;
const NAV_CELL = 0.5;
/** Birds need their skeleton animation to look right. */
const SKIPPED = /飞鸟/;
const LANTERN = /灯笼|灯\.(?:mesh|model)$/;

type Vector = [number, number, number];
type Attributes = Record<string, string>;
const attributes = (text: string): Attributes => Object.fromEntries([...text.matchAll(/([\w.]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
const elements = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "g"))].map(match => attributes(match[1]));
const numbers = (text: string) => text.trim().split(/\s+/).map(Number);

function sceneObjects(xml: string) {
  return [...xml.matchAll(/<Object\b([^>]*)>([\s\S]*?)<\/Object>/g)].map(([, head, body]) => ({ ...attributes(head),
    properties: Object.fromEntries([...body.matchAll(/<Property\b([^>]*)>/g)].map(match => attributes(match[1])).map(({ name, value }) => [name, value])) as Attributes }));
}

/** Texture coordinates of a tile corner, where bit 0 is x and bit 1 is z. Bits of the orientation: mirror x, mirror z, turn, one repeated corner. */
function pixmapCorner(corner: number, orientation: number, flipped: boolean) {
  if (orientation & 8) corner = flipped ? (corner === 2 ? 1 : corner) : corner === 3 ? 0 : corner;
  const x = corner & 1, z = corner >> 1;
  const [u, v] = orientation & 4 ? [1 - z, x] : [x, z];
  return [orientation & 1 ? 1 - u : u, orientation & 2 ? 1 - v : v];
}

async function loadTerrain() {
  const xml = readText(await readFile(join(DATA, "Scene", source.scene + ".Terrain")));
  const head = elements(xml, "Terrain")[0], scale = elements(xml, "scale")[0], centre = elements(xml, "centre")[0] ?? { x: "0", y: "0", z: "0" };
  const columns = Number(head.xsize), rows = Number(head.zsize);
  if (Number(scale.x) * UNIT !== 1 || Number(scale.z) * UNIT !== 1 || columns % PATCH || rows % PATCH) throw new Error("Only one-metre terrain grids are supported");
  const minX = Number(centre.x) * UNIT - columns / 2, minZ = Number(centre.z) * UNIT - rows / 2;
  const heights = readHeightmap(await readFile(join(DATA, "Scene", source.scene + ".Heightmap")), columns, rows)
    .map(height => (Number(centre.y) + height * Number(scale.y)) * UNIT);
  const grid = readGridInfo(await readFile(join(DATA, "Scene", source.scene + ".GridInfo")), columns, rows);
  const textures = await Promise.all(elements(xml, "texture").map(texture => loadPixels(join(DATA, "Brushes", texture.filename))));
  const pixmaps = elements(xml, "pixmap").map(pixmap => ({ texture: textures[Number(pixmap.textureId)],
    left: Number(pixmap.left ?? 0), top: Number(pixmap.top ?? 0), right: Number(pixmap.right ?? 1), bottom: Number(pixmap.bottom ?? 1) }));
  const lightmap = await sharp(join(DATA, "Scene", source.scene + ".lightmap.png")).removeAlpha().toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
  return { columns, rows, minX, minZ, heights, grid, pixmaps, lightmap };
}
type Terrain = Awaited<ReturnType<typeof loadTerrain>>;

function paintPatch({ columns, rows, grid, pixmaps, lightmap }: Terrain, left: number, top: number) {
  const size = PATCH * TILE;
  const pixels = Buffer.alloc(size * size * 3);
  const light = (x: number, z: number) => {
    const { width, height } = lightmap.info;
    const u = Math.max(0, Math.min(width - 1, x / columns * width - 0.5)), v = Math.max(0, Math.min(height - 1, z / rows * height - 0.5));
    const column = Math.min(width - 2, Math.floor(u)), row = Math.min(height - 2, Math.floor(v)), tx = u - column, tz = v - row;
    const at = (dx: number, dz: number) => lightmap.data[((row + dz) * width + column + dx) * lightmap.info.channels];
    return ((at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - tz) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * tz) / 255;
  };
  for (let row = 0; row < PATCH; row++) for (let column = 0; column < PATCH; column++) {
    const { layers, flipped } = grid[(top + row) * columns + left + column];
    const painted = layers.filter(([pixmap]) => pixmap > 0).map(([pixmap, orientation]) => ({ ...pixmaps[pixmap - 1],
      corners: [0, 1, 2, 3].map(corner => pixmapCorner(corner, orientation, flipped)) }));
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const tx = (x + 0.5) / TILE, tz = (y + 0.5) / TILE;
      // Weights of the four corners inside the triangle that covers this pixel.
      const near = tx + tz <= 1;
      const a = flipped ? 1 - Math.max(tx, tz) : near ? 1 - tx - tz : 0, b = flipped ? Math.max(0, tx - tz) : near ? tx : 1 - tz;
      const c = flipped ? Math.max(0, tz - tx) : near ? tz : 1 - tx, d = 1 - a - b - c;
      let red = 0, green = 0, blue = 0;
      for (let layer = 0; layer < painted.length; layer++) {
        const { texture, left: from, right, top: high, bottom, corners } = painted[layer];
        const u = a * corners[0][0] + b * corners[1][0] + c * corners[2][0] + d * corners[3][0];
        const v = a * corners[0][1] + b * corners[1][1] + c * corners[2][1] + d * corners[3][1];
        const column = Math.min(texture.width - 1, Math.floor((from + (right - from) * u) * texture.width));
        const line = Math.min(texture.height - 1, Math.floor((high + (bottom - high) * v) * texture.height));
        const at = (line * texture.width + column) * 4;
        const alpha = layer ? texture.data[at + 3] / 255 : 1;
        red += (texture.data[at] - red) * alpha;
        green += (texture.data[at + 1] - green) * alpha;
        blue += (texture.data[at + 2] - blue) * alpha;
      }
      const shade = light(left + column + tx, top + row + tz), at = ((row * TILE + y) * size + column * TILE + x) * 3;
      pixels[at] = red * shade;
      pixels[at + 1] = green * shade;
      pixels[at + 2] = blue * shade;
    }
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 3 } });
}

function patchGeometry({ columns, rows, minX, minZ, heights, grid }: Terrain, left: number, top: number) {
  const stride = PATCH + 1;
  const height = (x: number, z: number) => heights[Math.max(0, Math.min(rows, z)) * (columns + 1) + Math.max(0, Math.min(columns, x))];
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let row = 0; row <= PATCH; row++) for (let column = 0; column <= PATCH; column++) {
    const x = left + column, z = top + row;
    positions.push(minX + x, height(x, z), minZ + z);
    const slope = [height(x - 1, z) - height(x + 1, z), 2, height(x, z - 1) - height(x, z + 1)];
    normals.push(...slope.map(axis => axis / Math.hypot(...slope)));
    uvs.push(column / PATCH, row / PATCH);
    if (row === PATCH || column === PATCH) continue;
    const a = row * stride + column, b = a + stride;
    // terrain-height.ts reads the diagonal of each tile back from this order.
    indices.push(...(grid[z * columns + x].flipped ? [a, b, b + 1, a, b + 1, a + 1] : [a, b, a + 1, a + 1, b, b + 1]));
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices) };
}

/** Material scripts by name. Only the first texture and the alpha test are used. */
async function loadMaterials() {
  const scripts = new TextDecoder("gbk").decode(await readFile(join(DATA, "Material", "all.material")));
  return new Map([...scripts.matchAll(/^material[ \t]+(.+?)[ \t]*\r?\n\{([\s\S]*?)^\}/gm)].map(([, name, body]) => [name.trim(),
    { texture: /\btexture[ \t]+(.+?)[ \t]*[\r\n]/.exec(body)?.[1], cutout: /alpha_rejection|alpha_blend/.test(body) }]));
}

async function loadObjects(xml: string) {
  const models = new Map<string, { parts: OgreSubMesh[]; placements: { position: Vector; rotation: number[] }[] }>();
  const lanterns: Vector[] = [];
  async function place(file: string, position: Vector, rotation: number[]) {
    let model = models.get(file);
    if (!model) models.set(file, model = { parts: readOgreMesh(await readFile(join(DATA, "Model", file))), placements: [] });
    model.placements.push({ position, rotation });
  }
  for (const { properties } of sceneObjects(xml)) {
    const file = properties["mesh name"] ?? properties["model name"];
    if (!file || SKIPPED.test(file)) continue;
    const position = numbers(properties.position ?? "0 0 0").map(axis => axis * UNIT) as Vector;
    if (properties.scale && numbers(properties.scale).some(axis => axis !== 1)) throw new Error("Scaled scene objects are not supported: " + file);
    const [w, ...axes] = numbers(properties.orientation ?? "1 0 0 0");
    const length = Math.hypot(w, ...axes);
    const rotation = [...axes, w].map(axis => axis / length);
    if (LANTERN.test(file)) lanterns.push(position);
    if (properties["mesh name"]) await place(file, position, rotation);
    else {
      // The frame of these models cancels its own offset, so every part keeps its authored position.
      const folderName = file.slice(0, file.lastIndexOf("/") + 1);
      const model = readText(await readFile(join(DATA, "Model", file)));
      for (const { mesh } of elements(model, "entity")) await place(folderName + mesh, position, rotation);
    }
  }
  return { models, lanterns };
}

async function writeModel(terrain: Terrain, paint: (left: number, top: number) => Sharp, objects: Awaited<ReturnType<typeof loadObjects>>, mobile: boolean) {
  const glb = createGlb();
  const materials = await loadMaterials();
  const known = new Map<string, number>();
  async function material(name: string) {
    let index = known.get(name);
    if (index !== undefined) return index;
    const script = materials.get(name);
    if (!script?.texture) console.warn("No texture for material " + name);
    let texture: number | undefined;
    if (script?.texture) {
      const pixels = await loadPixels(join(DATA, "Material", script.texture));
      let picture = sharp(pixels.data, { raw: { width: pixels.width, height: pixels.height, channels: 4 } });
      if (mobile && Math.max(pixels.width, pixels.height) > 256) picture = picture.resize(256, 256, { fit: "inside" });
      texture = script.cutout ? glb.texture(await picture.png({ compressionLevel: 9 }).toBuffer(), "image/png", name, 1)
        : glb.texture(await picture.removeAlpha().jpeg({ quality: 88 }).toBuffer(), "image/jpeg", name, 1);
    }
    glb.materials.push({ name, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, ...(texture !== undefined && { baseColorTexture: { index: texture } }) },
      ...(script?.cutout && { alphaMode: "MASK", alphaCutoff: 0.42, doubleSided: true }) });
    known.set(name, index = glb.materials.length - 1);
    return index;
  }

  for (let top = 0; top < terrain.rows; top += PATCH) for (let left = 0; left < terrain.columns; left += PATCH) {
    const name = "Ground Terrain " + [left, top].map(edge => String(edge / PATCH).padStart(2, "0")).join("-");
    const size = mobile ? 1024 : 2048;
    const picture = await paint(left, top).resize(size, size).jpeg({ quality: mobile ? 80 : 88 }).toBuffer();
    glb.materials.push({ name: target.name + " terrain", pbrMetallicRoughness: { baseColorTexture: { index: glb.texture(picture, "image/jpeg", name, 0) },
      roughnessFactor: 1, metallicFactor: 0 } });
    const { positions, normals, uvs, indices } = patchGeometry(terrain, left, top);
    glb.meshes.push({ name, primitives: [{ attributes: { POSITION: glb.floats(positions, 3), NORMAL: glb.floats(normals, 3), TEXCOORD_0: glb.floats(uvs, 2) },
      indices: glb.indices(indices), material: glb.materials.length - 1 }] });
    glb.nodes.push({ name, mesh: glb.meshes.length - 1 });
  }

  for (const [file, { parts, placements }] of objects.models) {
    const name = file.replace("/", "_").replace(".mesh", "mesh");
    const primitives = [];
    for (const { material: materialName, indices, geometry } of parts) primitives.push({ attributes: { POSITION: glb.floats(geometry.positions.map(axis => axis * UNIT), 3),
      ...(geometry.normals && { NORMAL: glb.floats(geometry.normals, 3) }), ...(geometry.uvs && { TEXCOORD_0: glb.floats(geometry.uvs, 2) }) },
      indices: glb.indices(indices), material: await material(materialName) });
    glb.meshes.push({ name, primitives });
    const mesh = glb.meshes.length - 1;
    if (placements.length === 1) glb.nodes.push({ name, mesh, translation: placements[0].position, rotation: placements[0].rotation });
    else glb.nodes.push({ name, mesh, extensions: { EXT_mesh_gpu_instancing: { attributes: {
      TRANSLATION: glb.floats(Float32Array.from(placements.flatMap(({ position }) => position)), 3, false),
      ROTATION: glb.floats(Float32Array.from(placements.flatMap(({ rotation }) => rotation)), 4, false) } } } });
  }
  return glb.finish({ extensions: ["EXT_mesh_gpu_instancing"] });
}

/** Keeps only the cells that can be reached from the arrival point. */
async function loadNavigation(columns: number, rows: number) {
  const file = await readFile(join(folder, "tlbb", "Public", "Scene", source.scene + ".nav"));
  const width = file.readUInt16LE(0), depth = file.readUInt16LE(2);
  if (width * NAV_CELL !== columns || depth * NAV_CELL !== rows) throw new Error("Unexpected navigation grid");
  const cells = new Uint8Array(width * depth).fill(1);
  const waiting = [Math.floor(target.arrival.z / NAV_CELL) * width + Math.floor(target.arrival.x / NAV_CELL)];
  while (waiting.length) {
    const cell = waiting.pop()!;
    if (!cells[cell] || file.readUInt32LE(4 + cell * 4)) continue;
    cells[cell] = 0;
    const column = cell % width;
    if (column) waiting.push(cell - 1);
    if (column < width - 1) waiting.push(cell + 1);
    if (cell >= width) waiting.push(cell - width);
    if (cell < width * (depth - 1)) waiting.push(cell + width);
  }
  if (cells.every(Boolean)) throw new Error("The arrival point is closed");
  return { cells, width, depth };
}

async function main() {
  const xml = readText(await readFile(join(DATA, "Scene", source.scene + ".Scene")));
  const terrain = await loadTerrain();
  const { columns, rows, minX, minZ, heights } = terrain;
  if (columns !== target.size || rows !== target.size) throw new Error(`Set the size of ${mapId} to ${columns}`);
  const objects = await loadObjects(xml);
  await mkdir(join(ROOT, target.environment), { recursive: true });

  const nav = await loadNavigation(columns, rows);
  await writeFile(join(ROOT, target.nav), nav.cells);
  await writeFile(join(ROOT, target.height), Buffer.from(heights.buffer));
  const all = sceneObjects(xml).map(object => object.properties);
  const surroundings = all.find(properties => properties["fog.mode"]);
  const [main, fill] = all.filter(properties => properties.type === "directional");
  if (!surroundings || !main || !fill) throw new Error("The scene has no lighting");
  await writeFile(join(ROOT, target.layout), JSON.stringify({
    bounds: { minX, maxX: minX + columns, minZ, maxZ: minZ + rows }, spawn: { x: minX + target.arrival.x, z: minZ + target.arrival.z },
    groundY: heights[Math.round(target.arrival.z) * (columns + 1) + Math.round(target.arrival.x)],
    fog: { color: numbers(surroundings["fog.colour"]), near: Number(surroundings["fog.linear start"]) * UNIT, far: Number(surroundings["fog.linear end"]) * UNIT },
    navigation: { url: CLIENT_ASSET_ROOT + target.nav, columns: nav.width, rows: nav.depth, minX, minZ, cellSize: NAV_CELL },
    heightfield: { url: CLIENT_ASSET_ROOT + target.height, columns: columns + 1, rows: rows + 1, minX, minZ, cellSize: 1 },
  }, null, 2) + "\n");
  const light = (properties: Attributes) => ({ color: numbers(properties.diffuse), direction: numbers(properties.direction), castShadow: properties["cast shadows"] === "true" });
  await writeFile(join(ROOT, target.environment, "manifest.json"), JSON.stringify({ version: 1, lighting: { ambient: numbers(surroundings.ambient), main: light(main), fill: light(fill),
    local: objects.lanterns.map(([x, y, z]) => ({ position: [x, y + 2, z], color: [1, 0.462745, 0.176471], range: 5 })) },
    water: { surfaces: [], families: {} } }, null, 2) + "\n");

  const painted = new Map<string, Sharp>();
  const paint = (left: number, top: number) => {
    const key = left + "," + top, picture = painted.get(key) ?? paintPatch(terrain, left, top);
    painted.set(key, picture);
    return picture.clone();
  };
  for (const [path, mobile] of [[target.model, false], [target.mobileModel, true]] as const) await writeFile(join(ROOT, path), await writeModel(terrain, paint, objects, mobile));
  const map = await loadPixels(join(DATA, "Scene", source.minimap));
  const picture = sharp(map.data, { raw: { width: map.width, height: map.height, channels: 4 } }).removeAlpha().resize(512, 512, { kernel: "lanczos3" });
  await picture.clone().webp({ quality: 88 }).toFile(join(ROOT, target.minimap + ".webp"));
  await picture.clone().webp({ quality: 78 }).toFile(join(ROOT, target.minimap + ".mobile.webp"));
  console.log(`${mapId}: ${objects.models.size} models, ${objects.lanterns.length} lanterns, ${nav.cells.filter(cell => !cell).length} open cells, files in ${(await readdir(join(ROOT, mapId))).join(", ")}`);
}

void main();
