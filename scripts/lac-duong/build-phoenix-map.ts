import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import * as THREE from "three";
import { CLIENT_ASSET_ROOT, GAME_MAPS } from "../../app/(game)/(lac-duong)/game-maps";
import { PHOENIX_CRYSTALS, PHOENIX_FLAG_POINT, PHOENIX_GATES, PHOENIX_MAP_SIZE } from "../../app/(game)/(lac-duong)/phoenix-map";
import { readDds, readHeightmap } from "./tlbb-files";
import { createGlb } from "./tlbb-glb";

// Turns the converted scene PhoenixPlain of the original client into the files the game needs. Usage:
//   node --import tsx scripts/lac-duong/build-phoenix-map.ts [research/phoenix-plain]
const folder = process.argv[2] ?? "research/phoenix-plain";
const ROOT = join("public", CLIENT_ASSET_ROOT);
const target = GAME_MAPS.phuonghoang;
const SIZE = PHOENIX_MAP_SIZE;
const HALF = SIZE / 2;
const NAV_CELL = 0.5;
const UNIT = 0.01;
/** The original is a night scene that is too dark to fight in. */
const GROUND_GAIN = 1.5, GROUND_LIFT = 7;
const OBJECT_GAIN = 1.2;
const TEXTURES = { desktop: { ground: 640, groundQuality: 74, object: 512, quality: 84 }, mobile: { ground: 384, groundQuality: 72, object: 256, quality: 80 } };

type Accessor = { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string };
type Source = {
  nodes: { name: string; mesh: number; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  materials: { name: string; doubleSided?: boolean; alphaMode?: string; extensions?: object; pbrMetallicRoughness: { baseColorTexture?: { index: number } } }[];
  textures: { source: number }[];
  images: { bufferView: number; name: string }[];
  accessors: Accessor[];
  bufferViews: { byteOffset: number; byteLength: number }[];
};

function openGlb(file: Buffer) {
  const length = file.readUInt32LE(12);
  const gltf: Source = JSON.parse(file.subarray(20, 20 + length).toString("utf8"));
  const body = file.subarray(28 + length);
  const bytes = (view: number) => body.subarray(gltf.bufferViews[view].byteOffset, gltf.bufferViews[view].byteOffset + gltf.bufferViews[view].byteLength);
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>;
  function cells(index: number) {
    const accessor = gltf.accessors[index];
    const data = Uint8Array.from(bytes(accessor.bufferView)).buffer;
    const count = accessor.count * width[accessor.type];
    return accessor.componentType === 5126 ? new Float32Array(data, 0, count) : accessor.componentType === 5125 ? new Uint32Array(data, 0, count) : new Uint16Array(data, 0, count);
  }
  return { gltf, bytes, floats: (index: number) => cells(index) as Float32Array, indices: (index: number) => Uint32Array.from(cells(index)) };
}

/** Closed areas of the original client. Each one is a polygon in map coordinates. */
function readRegions(file: Buffer) {
  if (file.toString("latin1", 0, 14) !== "REGION_EDIT_01") throw new Error("Unknown region file");
  const regions: [number, number][][] = [];
  let at = 18;
  for (let left = file.readUInt32LE(14); left > 0; left--) {
    const count = file.readUInt32LE(at + 8);
    at += 12;
    regions.push(Array.from({ length: count }, (_, index) => [file.readFloatLE(at + index * 12), file.readFloatLE(at + index * 12 + 4)]));
    at += count * 12;
  }
  if (at !== file.length) throw new Error("The region file has a different length");
  return regions;
}

/** The faces that characters stand on: bridges, stairs and platforms. Faces far from open ground or under it are left out. */
function readWalkFaces(file: Buffer, open: (x: number, z: number) => boolean, ground: (x: number, z: number) => number) {
  if (file.readUInt32LE(0) !== 0xff000002) throw new Error("Unknown collision file");
  let at = 6;
  const models = Array.from({ length: file.readUInt16LE(4) }, () => {
    const count = file.readUInt16LE(at);
    const points = Array.from({ length: count }, (_, index) => new THREE.Vector3(...[0, 4, 8].map(axis => file.readFloatLE(at + 2 + index * 12 + axis))));
    at += 2 + count * 12;
    const corners = Array.from({ length: file.readUInt16LE(at) * 3 }, (_, index) => file.readUInt16LE(at + 2 + index * 2));
    at += 2 + corners.length * 2;
    return { points, corners };
  });
  // Origin and cell size of a lookup grid that is not needed here.
  at += 24;
  const positions: number[] = [], indices: number[] = [];
  const known = new Map<string, number>();
  const count = file.readUInt16LE(at);
  at += 2;
  for (let index = 0; index < count; index++, at += 42) {
    const [sx, sy, sz, x, y, z, qw, qx, qy, qz] = Array.from({ length: 10 }, (_, field) => file.readFloatLE(at + field * 4));
    const place = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(qx, qy, qz, qw).normalize(), new THREE.Vector3(sx, sy, sz));
    const { points, corners } = models[file.readUInt16LE(at + 40)];
    for (let corner = 0; corner < corners.length; corner += 3) {
      const [a, b, c] = [0, 1, 2].map(side => points[corners[corner + side]].clone().applyMatrix4(place).multiplyScalar(UNIT));
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      if (Math.abs(normal.y) < normal.length() * 0.5) continue;
      if (normal.length() < 0.002 || [a, b, c].every(point => point.y < ground(point.x, point.z) - 0.02)) continue;
      const box = new THREE.Box3().setFromPoints([a, b, c]);
      let near = false;
      for (let x = box.min.x - 0.5; !near && x <= box.max.x + 0.5; x += 0.5) for (let z = box.min.z - 0.5; !near && z <= box.max.z + 0.5; z += 0.5) near = open(x, z);
      if (!near) continue;
      for (const point of normal.y > 0 ? [a, b, c] : [a, c, b]) {
        const key = point.toArray().map(axis => axis.toFixed(3)).join();
        let index = known.get(key);
        if (index === undefined) {
          known.set(key, index = positions.length / 3);
          positions.push(point.x, point.y, point.z);
        }
        indices.push(index);
      }
    }
  }
  if (at !== file.length) throw new Error("The collision file has a different length");
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

function buildNavigation(regions: [number, number][][]) {
  const columns = SIZE / NAV_CELL;
  const closed = new Uint8Array(columns * columns);
  for (const region of regions) {
    const zs = region.map(point => point[1]);
    const from = Math.max(0, Math.floor(Math.min(...zs) / NAV_CELL)), to = Math.min(columns - 1, Math.ceil(Math.max(...zs) / NAV_CELL));
    for (let row = from; row <= to; row++) {
      const z = (row + 0.5) * NAV_CELL;
      const cuts: number[] = [];
      region.forEach(([ax, az], index) => {
        const [bx, bz] = region[(index + 1) % region.length];
        if (az > z !== bz > z) cuts.push(ax + (z - az) / (bz - az) * (bx - ax));
      });
      cuts.sort((left, right) => left - right);
      for (let cut = 0; cut + 1 < cuts.length; cut += 2) {
        for (let column = Math.max(0, Math.ceil(cuts[cut] / NAV_CELL - 0.5)); column < columns && (column + 0.5) * NAV_CELL <= cuts[cut + 1]; column++) closed[row * columns + column] = 1;
      }
    }
  }
  // Keep only the ground that can be reached from the flag.
  const cells = new Uint8Array(columns * columns).fill(1);
  const waiting = [Math.floor(PHOENIX_FLAG_POINT.z / NAV_CELL) * columns + Math.floor(PHOENIX_FLAG_POINT.x / NAV_CELL)];
  while (waiting.length) {
    const cell = waiting.pop()!;
    if (!cells[cell] || closed[cell]) continue;
    cells[cell] = 0;
    const column = cell % columns;
    if (column) waiting.push(cell - 1);
    if (column < columns - 1) waiting.push(cell + 1);
    if (cell >= columns) waiting.push(cell - columns);
    if (cell < columns * (columns - 1)) waiting.push(cell + columns);
  }
  for (const { name, x, z } of [...PHOENIX_CRYSTALS, ...PHOENIX_GATES]) {
    if (cells[Math.floor(z / NAV_CELL) * columns + Math.floor(x / NAV_CELL)]) throw new Error(name + " cannot be reached");
  }
  return { cells, columns };
}

/** Bushes never hide the player and trees fade. Other names stay neutral, because the original regions already close walls and fences. */
function nodeName(name: string, index: number) {
  const kind = /^(?:枯枝|草|大灌|西域芦苇)/.test(name) ? "0灌木 " : /^(?:杨树|大竹|小竹|枯树|烧焦树)/.test(name) ? "0树木 " : "Phoenix ";
  return kind + index;
}

async function writeModel(source: ReturnType<typeof openGlb>, walk: ReturnType<typeof readWalkFaces>, waterFrame: Buffer, path: string, size: typeof TEXTURES.desktop) {
  const { gltf, bytes, floats, indices } = source;
  const glb = createGlb();
  const textures = new Map<number, number>();
  const materials = new Map<number, number>();
  async function texture(index: number, ground: boolean) {
    const known = textures.get(index);
    if (known !== undefined) return known;
    const { bufferView, name } = gltf.images[gltf.textures[index].source];
    const limit = ground ? size.ground : size.object;
    const picture = sharp(bytes(bufferView)).resize(limit, limit, { fit: "inside", withoutEnlargement: true });
    const { channels = 3 } = await sharp(bytes(bufferView)).metadata();
    const gain = ground ? GROUND_GAIN : OBJECT_GAIN, lift = ground ? GROUND_LIFT : 0;
    const brightened = picture.linear(channels === 4 ? [gain, gain, gain, 1] : gain, channels === 4 ? [lift, lift, lift, 0] : lift);
    const made = glb.texture(await brightened.webp({ quality: ground ? size.groundQuality : size.quality, alphaQuality: 90, effort: 4 }).toBuffer(), "image/webp", ground ? name : "phoenix-" + index, ground ? 0 : 1);
    textures.set(index, made);
    return made;
  }
  async function material(index: number, ground: boolean) {
    const known = materials.get(index);
    if (known !== undefined) return known;
    const { alphaMode, doubleSided, extensions, pbrMetallicRoughness: { baseColorTexture } } = gltf.materials[index];
    glb.materials.push({ name: ground ? target.name + " terrain" : "phoenix-" + index, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1,
      ...(baseColorTexture && { baseColorTexture: { index: await texture(baseColorTexture.index, ground) } }) },
      ...(alphaMode === "MASK" && { alphaMode, alphaCutoff: 0.42 }), ...(doubleSided && { doubleSided }), ...(extensions && { extensions }) });
    materials.set(index, glb.materials.length - 1);
    return glb.materials.length - 1;
  }

  const placed = Map.groupBy(gltf.nodes, node => node.mesh);
  let water = 0;
  for (const [index, nodes] of placed) {
    const { name, primitives } = gltf.meshes[index];
    const ground = name.startsWith("Ground");
    if (name.startsWith("Water")) {
      if (!water++) glb.materials.push({ name: "haihuwater", alphaMode: "BLEND", doubleSided: true,
        pbrMetallicRoughness: { baseColorTexture: { index: glb.texture(waterFrame, "image/webp", "haihuwater", 1) }, metallicFactor: 0, roughnessFactor: 1 } });
      const surface = glb.materials.findIndex(entry => (entry as { name: string }).name === "haihuwater");
      const [{ attributes, indices: corners }] = primitives;
      const positions = floats(attributes.POSITION);
      glb.meshes.push({ name, primitives: [{ attributes: { POSITION: glb.floats(positions, 3),
        NORMAL: glb.floats(Float32Array.from({ length: positions.length }, (_, axis) => axis % 3 === 1 ? 1 : 0), 3),
        TEXCOORD_0: glb.floats(floats(attributes.TEXCOORD_0), 2), COLOR_0: glb.floats(floats(attributes.COLOR_0), 4) },
        indices: glb.indices(indices(corners)), material: surface }] });
      glb.nodes.push({ name, mesh: glb.meshes.length - 1 });
      continue;
    }
    const parts = [];
    for (const { attributes, indices: corners, material: surface } of primitives) parts.push({ attributes: {
      POSITION: glb.floats(floats(attributes.POSITION), 3), NORMAL: glb.floats(floats(attributes.NORMAL), 3), TEXCOORD_0: glb.floats(floats(attributes.TEXCOORD_0), 2) },
      indices: glb.indices(indices(corners)), material: await material(surface, ground) });
    const label = ground ? name : nodeName(name, index);
    glb.meshes.push({ name: label, primitives: parts });
    const mesh = glb.meshes.length - 1;
    if (nodes.length === 1) {
      const { translation, rotation, scale } = nodes[0];
      glb.nodes.push({ name: label, mesh, ...(translation && { translation }), ...(rotation && { rotation }), ...(scale && { scale }) });
      continue;
    }
    const instances = (field: "translation" | "rotation" | "scale", width: 3 | 4, fallback: number[]) =>
      glb.floats(Float32Array.from(nodes.flatMap(node => node[field] ?? fallback)), width, false);
    glb.nodes.push({ name: label, mesh, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: instances("translation", 3, [0, 0, 0]),
      ROTATION: instances("rotation", 4, [0, 0, 0, 1]), SCALE: instances("scale", 3, [1, 1, 1]) } } } });
  }

  // walk-surface.ts reads the heights of this mesh and hides it.
  glb.materials.push({ name: "walk-surface" });
  glb.meshes.push({ name: "Walk Surface", primitives: [{ attributes: { POSITION: glb.floats(walk.positions, 3) },
    indices: glb.indices(walk.indices), material: glb.materials.length - 1 }] });
  glb.nodes.push({ name: "Walk Surface", mesh: glb.meshes.length - 1 });
  const file = glb.finish({ extensions: ["EXT_mesh_gpu_instancing", "KHR_materials_unlit"] });
  await writeFile(join(ROOT, path), file);
  return file.length;
}

type Effects = {
  instances: { s: string; p: number[]; q: number[] }[];
  lights: { type?: string; diffuse: number[]; position?: number[]; range?: number }[];
};

/** The burning houses and the smoke above them, in the particle format of environment-effects.ts. */
async function writeEnvironment(effects: Effects, waterHeights: number[]) {
  const picture = (file: string) => sharp(join(folder, "fx", file)).resize(64, 64, { fit: "fill" });
  const { data: smoke } = await picture("png_烟试验12.png").removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const soft = Buffer.alloc(64 * 64 * 4);
  for (let pixel = 0; pixel < 64 * 64; pixel++) soft.set([255, 255, 255, smoke[pixel]], pixel * 4);
  const tiles = [await picture("jpg_火03.png").removeAlpha().ensureAlpha().png().toBuffer(), await picture("jpg_火05.png").removeAlpha().ensureAlpha().png().toBuffer(),
    await sharp(soft, { raw: { width: 64, height: 64, channels: 4 } }).png().toBuffer()];
  await sharp({ create: { width: 64 * tiles.length, height: 64, channels: 4, background: "#0000" } })
    .composite(tiles.map((input, index) => ({ input, left: index * 64, top: 0 }))).png().toFile(join(ROOT, target.environment, "particles.png"));
  const at = (system: string) => effects.instances.filter(({ s }) => s === system).map(({ p, q }) => ({ position: p, rotation: q }));
  const flame = { additive: true, origin: [0, 0.2, 0], spread: [2, 0.2, 2], velocity: [0, 0.6, 0], velocityRange: [[-0.4, 0, -0.4], [0.4, 0.3, 0.4]],
    acceleration: [0, 2.4, 0], life: [1.1, 1.5], rotation: [0, 360], spin: [-180, 180] };
  const layers = [
    { ...flame, tile: 0, placements: at("凤凰战场_大火01"), quota: 10, size: [[1.9, 1.9], [0.7, 1.1]], color: [1, 0.6, 0.15], opacity: 0.75 },
    { ...flame, tile: 1, placements: at("凤凰战场_大火03"), quota: 10, size: [[1.7, 1.7], [0.5, 0.9]], color: [1, 0.36, 0.05], opacity: 0.75 },
    { ...flame, tile: 0, placements: at("凤凰战场_小火01"), quota: 8, spread: [0.4, 0.1, 0.4], size: [[0.8, 0.9], [0.3, 0.5]], color: [1, 0.55, 0.12], opacity: 0.8 },
    { ...flame, tile: 2, additive: false, placements: [...at("凤凰战场_烟"), ...at("凤凰战场_大火烟")], quota: 3, origin: [0, 2, 0], velocity: [0, 1.2, 0],
      acceleration: [0, 0.5, 0], life: [2.2, 3], size: [[1.6, 1.6], [5, 5]], color: [0.16, 0.15, 0.19], opacity: 0.45, spin: [-20, 20] },
  ];
  const dusk = { ambient: [0.62, 0.6, 0.78], main: [1, 0.78, 0.6], fill: [0.45, 0.5, 0.85], fog: [0.27, 0.24, 0.38], sky: [0.27, 0.24, 0.38], near: 26, far: 92 };
  await writeFile(join(ROOT, target.environment, "manifest.json"), JSON.stringify({
    version: 1,
    lighting: {
      ambient: dusk.ambient,
      main: { color: dusk.main, direction: [0.177305, -0.620324, -0.308204], castShadow: true },
      fill: { color: dusk.fill, direction: [-0.832865, -0.3, 0.966741], castShadow: false },
      local: effects.lights.filter(light => light.position).map(({ diffuse, position, range = 200 }) => ({
        position: position!.map(axis => axis * UNIT), color: diffuse, range: Math.max(6, range * UNIT) })),
      // It is always dusk here, whatever the hour in the city.
      cycle: [6, 18].map(hour => ({ hour, ...dusk })),
    },
    water: {
      surfaces: waterHeights.map(height => ({ height, material: "haihuwater" })),
      families: { haihuwater: { file: "../../songshan/environment/water-haihuwater.webp", frameSize: [128, 128], columns: 8,
        frames: Array.from({ length: 28 }, (_, index) => index % 14), duration: 2 } },
    },
    particles: { file: "particles.png", columns: tiles.length, layers },
  }, null, 1) + "\n");
}

async function writeMinimap() {
  const tiles = await Promise.all(Array.from({ length: 25 }, async (_, index) => {
    const column = Math.floor(index / 5), row = index % 5;
    const { width, height, data } = readDds(await readFile(join(folder, "source", `jpg_PhoenixPlain_${column}_${row}.dds`)));
    return { input: await sharp(data, { raw: { width, height, channels: 4 } }).removeAlpha().png().toBuffer(), left: column * width, top: row * height };
  }));
  const sheet = await sharp({ create: { width: 1280, height: 1280, channels: 3, background: "#000" } }).composite(tiles).png().toBuffer();
  await sharp(sheet).linear(1.25, 6).webp({ quality: 86 }).toFile(join(ROOT, target.minimap + ".webp"));
  await sharp(sheet).linear(1.25, 6).resize(1024, 1024).webp({ quality: 78 }).toFile(join(ROOT, target.minimap + ".mobile.webp"));
}

async function main() {
  await mkdir(join(ROOT, target.environment), { recursive: true });
  const original = (extension: string) => readFile(join(folder, "source", "PhoenixPlain." + extension));
  const { cells, columns } = buildNavigation(readRegions(await original("Region")));
  const heights = readHeightmap(await original("Heightmap"), SIZE, SIZE);
  await writeFile(join(ROOT, target.nav), cells);
  await writeFile(join(ROOT, target.height), Buffer.from(heights.buffer, heights.byteOffset, heights.byteLength));
  const minX = -HALF, minZ = -HALF;
  await writeFile(join(ROOT, target.layout), JSON.stringify({
    bounds: { minX, maxX: HALF, minZ, maxZ: HALF }, spawn: { x: minX + target.arrival.x, z: minZ + target.arrival.z },
    groundY: heights[Math.round(target.arrival.z) * (SIZE + 1) + Math.round(target.arrival.x)],
    fog: { color: [0.27, 0.24, 0.38], near: 26, far: 92 },
    navigation: { url: CLIENT_ASSET_ROOT + target.nav, columns, rows: columns, minX, minZ, cellSize: NAV_CELL },
    heightfield: { url: CLIENT_ASSET_ROOT + target.height, columns: SIZE + 1, rows: SIZE + 1, minX, minZ, cellSize: 1 },
  }, null, 2) + "\n");

  const source = openGlb(await readFile(join(folder, "phoenix-plain.glb")));
  const waterHeights = source.gltf.meshes.filter(({ name }) => name.startsWith("Water")).map(({ primitives: [{ attributes }] }) => source.floats(attributes.POSITION)[1]);
  await writeEnvironment(JSON.parse(await readFile(join(folder, "effects.json"), "utf8")), waterHeights);
  await writeMinimap();
  const walk = readWalkFaces(await original("WCollision"),
    (x, z) => cells[Math.floor((z + HALF) / NAV_CELL) * columns + Math.floor((x + HALF) / NAV_CELL)] === 0,
    (x, z) => heights[Math.round(z + HALF) * (SIZE + 1) + Math.round(x + HALF)]);
  const waterFrame = await sharp(join(folder, "water", "0.jpg")).resize(128, 128).webp({ quality: 84 }).toBuffer();
  const sizes = await Promise.all([writeModel(source, walk, waterFrame, target.model, TEXTURES.desktop), writeModel(source, walk, waterFrame, target.mobileModel, TEXTURES.mobile)]);
  console.log(`phuonghoang: ${cells.filter(cell => !cell).length} open cells, ${walk.indices.length / 3} walk faces, water at ${waterHeights.join(", ")}, ${sizes.map(size => (size / 1e6).toFixed(1) + " MB").join(" and ")}`);
}

void main();
