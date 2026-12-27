import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import * as THREE from "three";
import { CLIENT_ASSET_ROOT, GAME_MAPS } from "../../app/(game)/(lac-duong)/game-maps";
import { TONGLIEU_CAULDRONS, TONGLIEU_SIDES, TONGLIEU_SIZE, TONGLIEU_STRUCTURES } from "../../app/(game)/(lac-duong)/tonglieu-map";
import { createGlb } from "./tlbb-glb";
import { readDds, readHeightmap } from "./tlbb-files";

// Turns the converted Song–Liao scene into the files a game map needs. Run it again only when the research files change.
const SOURCE = "research/songliao-war", ROOT = join("public", CLIENT_ASSET_ROOT);
const target = GAME_MAPS.tonglieu;
const HALF = TONGLIEU_SIZE / 2;
const NAV_CELL = 0.5, NAV_SIZE = TONGLIEU_SIZE / NAV_CELL;
/** Models that carry a floor above the terrain. */
const FLOOR = /石桥|铁箅|出生台$|帅台$|将台$|阶梯|台阶|石板/;
/** The meteors and the floating lamp only look right in motion, so they live in a file of their own. */
const MOVING = /陨石|漂浮灯/;
/** Tallest step between two neighbouring half-metre cells. */
const STEP = 0.9;
/** Widest hole a walker steps over, in cells on either side. */
const GAP = 3;

type Accessor = { bufferView: number; byteOffset?: number; componentType: number; count: number; type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT4" };
type Primitive = { attributes: Record<string, number>; indices: number; material: number };
type Node = { name: string; mesh?: number; skin?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] };
type Material = { name: string; alphaMode?: string; pbrMetallicRoughness: { baseColorTexture: { index: number } } };
type Gltf = { scenes: { nodes: number[] }[]; nodes: Node[]; meshes: { name: string; primitives: Primitive[] }[]; materials: Material[];
  textures: { source: number; sampler: number }[]; images: { bufferView: number; mimeType: string; name: string }[]; accessors: Accessor[];
  bufferViews: { byteOffset: number; byteLength: number }[]; skins: { inverseBindMatrices: number; joints: number[] }[];
  animations: { name: string; samplers: { input: number; output: number; interpolation: string }[]; channels: { sampler: number; target: { node: number; path: string } }[] }[] };

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

async function openModel() {
  const file = await readFile(join(SOURCE, "songliao-war.glb"));
  const length = file.readUInt32LE(12);
  const gltf: Gltf = JSON.parse(file.toString("utf8", 20, 20 + length));
  const data = file.subarray(28 + length);
  const bytes = (view: number) => data.subarray(gltf.bufferViews[view].byteOffset, gltf.bufferViews[view].byteOffset + gltf.bufferViews[view].byteLength);
  function cells(index: number): Float32Array | Uint32Array {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index];
    const size = componentType === 5126 || componentType === 5125 ? 4 : 2, total = count * WIDTH[type];
    const buffer = Uint8Array.from(bytes(bufferView).subarray(byteOffset, byteOffset + total * size)).buffer;
    return componentType === 5126 ? new Float32Array(buffer) : componentType === 5125 ? new Uint32Array(buffer) : Uint32Array.from(new Uint16Array(buffer));
  }
  return { gltf, bytes, cells };
}
type Source = Awaited<ReturnType<typeof openModel>>;

const placed = (node: Node) => new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
  new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1])));

/** Animated models keep their mesh under the skeleton. Its bind pose is the shape used when nothing moves. */
function objects({ gltf }: Source) {
  return gltf.scenes[0].nodes.map(index => {
    const node = gltf.nodes[index];
    const mesh = node.mesh ?? node.children?.map(child => gltf.nodes[child].mesh).find(child => child !== undefined);
    if (mesh === undefined) throw new Error("No mesh in " + node.name);
    return { index, node, mesh, ground: node.name.startsWith("Ground") };
  });
}

/** Height of every floor above a point, from the models people walk on. */
function floorLevels(source: Source) {
  const triangles = new Map<number, THREE.Vector3[][]>();
  const normal = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const { node, mesh } of objects(source)) {
    if (!FLOOR.test(node.name)) continue;
    const matrix = placed(node);
    for (const { attributes, indices } of source.gltf.meshes[mesh].primitives) {
      const positions = source.cells(attributes.POSITION), order = source.cells(indices);
      const point = (index: number) => new THREE.Vector3().fromArray(positions as Float32Array, order[index] * 3).applyMatrix4(matrix);
      for (let index = 0; index < order.length; index += 3) {
        const face = [point(index), point(index + 1), point(index + 2)];
        normal.crossVectors(a.subVectors(face[1], face[0]), b.subVectors(face[2], face[0]));
        if (normal.y < normal.length() * 0.5 || !normal.y) continue;
        const xs = face.map(({ x }) => Math.floor(x + HALF)), zs = face.map(({ z }) => Math.floor(z + HALF));
        for (let z = Math.min(...zs); z <= Math.max(...zs); z++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
          const key = z * 1_000 + x, bucket = triangles.get(key);
          if (bucket) bucket.push(face);
          else triangles.set(key, [face]);
        }
      }
    }
  }
  return (x: number, z: number) => (triangles.get(Math.floor(z) * 1_000 + Math.floor(x)) ?? []).flatMap(([p, q, r]) => {
    const px = x - HALF - p.x, pz = z - HALF - p.z;
    const ux = q.x - p.x, uz = q.z - p.z, vx = r.x - p.x, vz = r.z - p.z, area = ux * vz - uz * vx;
    const u = (px * vz - pz * vx) / area, v = (ux * pz - uz * px) / area;
    return u < -0.001 || v < -0.001 || u + v > 1.001 ? [] : [p.y + u * (q.y - p.y) + v * (r.y - p.y)];
  });
}

function closedCells(regions: { P: [number, number, number][] }[]) {
  const closed = new Uint8Array(NAV_SIZE * NAV_SIZE);
  for (const { P: outline } of regions) {
    const zs = outline.map(point => point[1]);
    for (let row = Math.max(0, Math.floor(Math.min(...zs) / NAV_CELL)); row < Math.min(NAV_SIZE, Math.ceil(Math.max(...zs) / NAV_CELL)); row++) {
      const z = (row + 0.5) * NAV_CELL;
      const crossings = outline.flatMap(([x, y], index) => {
        const [nextX, nextY] = outline[(index + 1) % outline.length];
        return (y > z) === (nextY > z) ? [] : [x + (z - y) / (nextY - y) * (nextX - x)];
      }).sort((left, right) => left - right);
      for (let pair = 0; pair + 1 < crossings.length; pair += 2) {
        for (let column = Math.max(0, Math.ceil(crossings[pair] / NAV_CELL - 0.5)); column < NAV_SIZE && (column + 0.5) * NAV_CELL <= crossings[pair + 1]; column++) {
          closed[row * NAV_SIZE + column] = 1;
        }
      }
    }
  }
  return closed;
}

/** Walks out from the camps over the terrain and the floors, so that a deck above a pit is told apart from the pit itself. */
function walkable(closed: Uint8Array, terrain: Float32Array, levels: (x: number, z: number) => number[]) {
  const stride = TONGLIEU_SIZE + 1;
  const ground = (x: number, z: number) => {
    const column = Math.min(TONGLIEU_SIZE - 1, Math.floor(x)), row = Math.min(TONGLIEU_SIZE - 1, Math.floor(z)), tx = x - column, tz = z - row;
    const at = (dx: number, dz: number) => terrain[(row + dz) * stride + column + dx];
    return (at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - tz) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * tz;
  };
  const options = (x: number, z: number) => [ground(x, z), ...levels(x, z)];
  const heights = new Float32Array(NAV_SIZE * NAV_SIZE).fill(NaN);
  const queue: number[] = [];
  for (const { camp } of TONGLIEU_SIDES) {
    const cell = Math.floor(camp.z / NAV_CELL) * NAV_SIZE + Math.floor(camp.x / NAV_CELL);
    if (closed[cell]) throw new Error("A camp is closed");
    heights[cell] = Math.max(...options(camp.x, camp.z));
    queue.push(cell);
  }
  const spread = () => { while (queue.length) {
    const cell = queue.pop()!, column = cell % NAV_SIZE, row = Math.floor(cell / NAV_SIZE);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = column + dx, z = row + dz, to = z * NAV_SIZE + x;
      if (x < 0 || z < 0 || x >= NAV_SIZE || z >= NAV_SIZE || closed[to] || !Number.isNaN(heights[to])) continue;
      const reachable = options((x + 0.5) * NAV_CELL, (z + 0.5) * NAV_CELL).filter(height => Math.abs(height - heights[cell]) <= STEP);
      if (!reachable.length) continue;
      heights[to] = Math.max(...reachable);
      queue.push(to);
    }
  } };
  /** Feet span the bars of a grate and the joints between bridge sections. */
  const span = (cell: number, step: number) => {
    const side = (direction: number) => {
      for (let distance = 1; distance <= GAP; distance++) {
        const height = heights[cell + direction * step * distance];
        if (height === undefined || closed[cell + direction * step * distance]) return;
        if (!Number.isNaN(height)) return height;
      }
    };
    const before = side(-1), after = side(1);
    return before !== undefined && after !== undefined && Math.abs(before - after) <= STEP ? (before + after) / 2 : undefined;
  };
  spread();
  for (let found = true; found;) {
    const filled = new Map<number, number>();
    for (let cell = 0; cell < heights.length; cell++) {
      if (closed[cell] || !Number.isNaN(heights[cell])) continue;
      const height = span(cell, 1) ?? span(cell, NAV_SIZE);
      if (height !== undefined) filled.set(cell, height);
    }
    for (const [cell, height] of filled) { heights[cell] = height; queue.push(cell); }
    found = filled.size > 0;
    spread();
  }
  return heights;
}

/** The game keeps one height for each metre. Corners beside a floor take the floor, or its edge would sag. */
function bakeHeights(terrain: Float32Array, walked: Float32Array) {
  const stride = TONGLIEU_SIZE + 1;
  const baked = terrain.slice();
  for (let z = 0; z < stride; z++) for (let x = 0; x < stride; x++) {
    let total = 0, weight = 0;
    for (const reach of [1, 2, 4]) {
      for (let row = z * 2 - reach; row < z * 2 + reach; row++) for (let column = x * 2 - reach; column < x * 2 + reach; column++) {
        const height = row < 0 || column < 0 || row >= NAV_SIZE || column >= NAV_SIZE ? NaN : walked[row * NAV_SIZE + column];
        if (!Number.isNaN(height)) { total += height; weight++; }
      }
      if (weight) break;
    }
    if (weight) baked[z * stride + x] = total / weight;
  }
  return baked;
}

async function writeScene(source: Source, mobile: boolean) {
  const { gltf, bytes, cells } = source;
  const glb = createGlb();
  const materials = new Map<number, number>(), textures = new Map<number, number>();
  async function material(index: number, ground: boolean) {
    const known = materials.get(index);
    if (known !== undefined) return known;
    const copy = structuredClone(gltf.materials[index]);
    const from = copy.pbrMetallicRoughness.baseColorTexture.index;
    let texture = textures.get(from);
    copy.name = (ground ? "terrain-" : "songliao-") + index;
    if (texture === undefined) {
      const image = gltf.images[gltf.textures[from].source];
      let picture: Buffer = bytes(image.bufferView);
      const limit = ground ? 512 : 256;
      if (mobile) {
        const small = sharp(picture).resize(limit, limit, { fit: "inside", withoutEnlargement: true });
        picture = await (image.mimeType === "image/png" ? small.png({ compressionLevel: 9 }) : small.jpeg({ quality: 82 })).toBuffer();
      }
      textures.set(from, texture = glb.texture(picture, image.mimeType, image.name, ground ? 0 : 1));
    }
    copy.pbrMetallicRoughness.baseColorTexture.index = texture;
    glb.materials.push(copy);
    materials.set(index, glb.materials.length - 1);
    return glb.materials.length - 1;
  }

  const groups = new Map<number, ReturnType<typeof objects>>();
  for (const object of objects(source)) {
    if (MOVING.test(object.node.name)) continue;
    groups.set(object.mesh, [...(groups.get(object.mesh) ?? []), object]);
  }
  for (const [mesh, members] of groups) {
    const { ground, node } = members[0];
    const primitives = [];
    for (const { attributes, indices, material: paint } of gltf.meshes[mesh].primitives) primitives.push({
      attributes: { POSITION: glb.floats(cells(attributes.POSITION) as Float32Array, 3), NORMAL: glb.floats(cells(attributes.NORMAL) as Float32Array, 3),
        TEXCOORD_0: glb.floats(cells(attributes.TEXCOORD_0) as Float32Array, 2) },
      indices: glb.indices(cells(indices) as Uint32Array), material: await material(paint, ground) });
    // The original regions already close walls and gates, so the names stay neutral and the client adds no walls of its own.
    const label = ground ? node.name : (FLOOR.test(node.name) ? "Songliao floor " : "Songliao ") + mesh;
    glb.meshes.push({ name: label, primitives });
    const next = glb.meshes.length - 1;
    if (members.length === 1) glb.nodes.push({ name: label, mesh: next, ...(node.translation && { translation: node.translation, rotation: node.rotation, scale: node.scale }) });
    else {
      const values = (key: "translation" | "rotation" | "scale") => Float32Array.from(members.flatMap(member => member.node[key]!));
      glb.nodes.push({ name: label, mesh: next, extensions: { EXT_mesh_gpu_instancing: { attributes: {
        TRANSLATION: glb.floats(values("translation"), 3, false), ROTATION: glb.floats(values("rotation"), 4, false),
        SCALE: glb.floats(values("scale"), 3, false) } } } });
    }
  }
  return glb.finish({ extensions: ["EXT_mesh_gpu_instancing", "KHR_materials_unlit"] });
}

/** Keeps the moving objects with their skeletons and clips. */
function writeMoving({ gltf, bytes }: Source) {
  const chunks: Buffer[] = [];
  let size = 0;
  const kept = { nodes: new Map<number, number>(), meshes: new Map<number, number>(), materials: new Map<number, number>(), textures: new Map<number, number>(),
    accessors: new Map<number, number>(), views: new Map<number, number>(), skins: new Map<number, number>() };
  const out = { nodes: [] as object[], meshes: [] as object[], materials: [] as object[], textures: [] as object[], images: [] as object[],
    accessors: [] as object[], bufferViews: [] as object[], skins: [] as object[] };
  function use(map: Map<number, number>, list: object[], index: number, copy: () => object) {
    let next = map.get(index);
    if (next === undefined) {
      map.set(index, next = list.push({}) - 1);
      list[next] = copy();
    }
    return next;
  }
  const view = (index: number) => use(kept.views, out.bufferViews, index, () => {
    const data = bytes(index), byteOffset = size;
    chunks.push(data, Buffer.alloc(-data.length & 3));
    size += data.length + (-data.length & 3);
    return { buffer: 0, byteOffset, byteLength: data.length };
  });
  const accessor = (index: number) => use(kept.accessors, out.accessors, index, () => ({ ...gltf.accessors[index], bufferView: view(gltf.accessors[index].bufferView) }));
  const material = (index: number) => use(kept.materials, out.materials, index, () => {
    const copy = structuredClone(gltf.materials[index]), slot = copy.pbrMetallicRoughness.baseColorTexture;
    slot.index = use(kept.textures, out.textures, slot.index, () => {
      const image = gltf.images[gltf.textures[slot.index].source];
      return { source: out.images.push({ ...image, bufferView: view(image.bufferView) }) - 1, sampler: 0 };
    });
    return copy;
  });
  const node = (index: number): number => use(kept.nodes, out.nodes, index, () => {
    const { mesh, skin, children, ...rest } = gltf.nodes[index];
    return { ...rest, ...(children && { children: children.map(node) }),
      ...(mesh !== undefined && { mesh: use(kept.meshes, out.meshes, mesh, () => ({ ...gltf.meshes[mesh], primitives: gltf.meshes[mesh].primitives.map(primitive => ({
        attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([name, at]) => [name, accessor(at)])), indices: accessor(primitive.indices), material: material(primitive.material) })) })) }),
      ...(skin !== undefined && { skin: use(kept.skins, out.skins, skin, () => ({ inverseBindMatrices: accessor(gltf.skins[skin].inverseBindMatrices), joints: gltf.skins[skin].joints.map(node) })) }) };
  });
  const roots = gltf.scenes[0].nodes.filter(index => MOVING.test(gltf.nodes[index].name)).map(node);
  const animations = gltf.animations.filter(({ channels }) => kept.nodes.has(channels[0].target.node)).map(({ name, samplers, channels }) => ({ name,
    samplers: samplers.map(sampler => ({ ...sampler, input: accessor(sampler.input), output: accessor(sampler.output) })),
    channels: channels.map(channel => ({ ...channel, target: { ...channel.target, node: kept.nodes.get(channel.target.node)! } })) }));
  const text = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: roots }], ...out, animations,
    samplers: [{ wrapS: 10497, wrapT: 10497 }], buffers: [{ byteLength: size }], extensionsUsed: ["KHR_materials_unlit"] }));
  const json = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]), header = Buffer.alloc(20), divider = Buffer.alloc(8);
  header.write("glTF", 0, "latin1");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + size, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16, "latin1");
  divider.writeUInt32LE(size, 0);
  divider.write("BIN\0", 4, "latin1");
  return Buffer.concat([header, json, divider, ...chunks]);
}

async function main() {
  const source = await openModel();
  const terrain = readHeightmap(await readFile(join(SOURCE, "source/Songliao_War.Heightmap")), TONGLIEU_SIZE, TONGLIEU_SIZE);
  const closed = closedCells(JSON.parse(await readFile(join(SOURCE, "source/region.json"), "utf8")));
  const walked = walkable(closed, terrain, floorLevels(source));
  const nav = Uint8Array.from(walked, height => Number.isNaN(height) ? 1 : 0);
  for (const { name, x, z } of [...TONGLIEU_STRUCTURES, ...TONGLIEU_CAULDRONS, ...TONGLIEU_SIDES.map(({ name, camp }) => ({ name: "Trại " + name, ...camp }))]) {
    let clear = 0;
    while (clear < 12 && Array.from({ length: 32 }, (_, turn) => turn / 16 * Math.PI).every(angle => !nav[Math.floor((z + Math.sin(angle) * clear) / NAV_CELL) * NAV_SIZE +
      Math.floor((x + Math.cos(angle) * clear) / NAV_CELL)])) clear += 0.5;
    console.log(`${name}: open for ${clear} m, height ${walked[Math.floor(z / NAV_CELL) * NAV_SIZE + Math.floor(x / NAV_CELL)].toFixed(1)}`);
    if (clear < 2) throw new Error(name + " has no room");
  }
  const reached = new Set<number>([TONGLIEU_SIDES[0].camp].map(({ x, z }) => Math.floor(z / NAV_CELL) * NAV_SIZE + Math.floor(x / NAV_CELL)));
  for (const cell of reached) for (const step of [1, -1, NAV_SIZE, -NAV_SIZE]) if (nav[cell + step] === 0) reached.add(cell + step);
  if (reached.size !== nav.filter(cell => !cell).length) throw new Error("The camps are not connected");
  const heights = bakeHeights(terrain, walked);
  await mkdir(join(ROOT, target.environment), { recursive: true });
  await writeFile(join(ROOT, target.nav), nav);
  await writeFile(join(ROOT, target.height), Buffer.from(heights.buffer));

  const effects = JSON.parse(await readFile(join(SOURCE, "effects.json"), "utf8"));
  const { env, lights } = effects as { env: Record<string, number | number[]>; lights: { diffuse: number[]; direction?: number[]; position?: number[]; range?: number }[] };
  const spawn = TONGLIEU_SIDES[0].camp;
  const grid = { minX: -HALF, minZ: -HALF };
  await writeFile(join(ROOT, target.layout), JSON.stringify({
    bounds: { minX: -HALF, maxX: HALF, minZ: -HALF, maxZ: HALF }, spawn: { x: spawn.x - HALF, z: spawn.z - HALF }, groundY: 0,
    fog: { color: env["fog.colour"], near: Number(env["fog.linear start"]) / 100, far: Number(env["fog.linear end"]) / 100 },
    navigation: { url: CLIENT_ASSET_ROOT + target.nav, columns: NAV_SIZE, rows: NAV_SIZE, ...grid, cellSize: NAV_CELL },
    heightfield: { url: CLIENT_ASSET_ROOT + target.height, columns: TONGLIEU_SIZE + 1, rows: TONGLIEU_SIZE + 1, ...grid, cellSize: 1 },
  }, null, 2) + "\n");
  const [cold, warm] = lights.filter(light => light.direction);
  const local = lights.filter(light => light.position).map(({ position, diffuse, range }) => ({ position: position!.map(axis => axis / 100), color: diffuse, range: range! / 100 }));
  await writeFile(join(ROOT, target.environment, "manifest.json"), JSON.stringify({ version: 1, lighting: { ambient: env.ambient,
    main: { color: warm.diffuse, direction: warm.direction, castShadow: true }, fill: { color: cold.diffuse, direction: cold.direction, castShadow: false }, local },
    water: { surfaces: [], families: {} } }, null, 2) + "\n");
  await writeFile(join(ROOT, target.environment, "effects.json"), JSON.stringify({ systems: effects.systems, instances: effects.instances }));
  for (const texture of new Set(Object.values(effects.systems as Record<string, { tex: string }>).map(system => system.tex))) {
    await sharp(join(SOURCE, "fx", texture + ".png")).webp({ quality: 90 }).toFile(join(ROOT, target.environment, encodeURIComponent(texture).replaceAll("%", "") + ".webp"));
  }

  for (const [path, mobile] of [[target.model, false], [target.mobileModel, true]] as const) await writeFile(join(ROOT, path), await writeScene(source, mobile));
  await writeFile(join(ROOT, target.environment, "moving.glb"), writeMoving(source));

  const tiles = await Promise.all(Array.from({ length: 25 }, async (_, index) => {
    const tile = readDds(await readFile(join(SOURCE, `source/jpg_Songliao_War_${Math.floor(index / 5)}_${index % 5}.dds`)));
    return { ...tile, column: Math.floor(index / 5), row: index % 5 };
  }));
  const { width } = tiles[0];
  const map = await sharp({ create: { width: width * 5, height: width * 5, channels: 3, background: "#000" } }).composite(tiles.map(({ data, height, column, row }) =>
    ({ input: Buffer.from(data), raw: { width, height, channels: 4 as const }, left: column * width, top: row * width }))).png().toBuffer();
  await sharp(map).resize(1024, 1024).webp({ quality: 88 }).toFile(join(ROOT, target.minimap + ".webp"));
  await sharp(map).resize(512, 512).webp({ quality: 78 }).toFile(join(ROOT, target.minimap + ".mobile.webp"));
  console.log(`${nav.filter(cell => !cell).length} open cells`);
}

void main();
