import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import * as THREE from "three";
import type { CityLayout } from "../../app/(game)/(lac-duong)/client-assets";
import { CLIENT_ASSET_ROOT, GAME_MAPS } from "../../app/(game)/(lac-duong)/game-maps";
import { warHeightfield, warMapBounds, warNavigation, WAR_BOSS_POINT, WAR_MAP_SIZE, WAR_ORIGIN } from "../../app/(game)/(lac-duong)/war-map";

// Cuts the guild battlefield out of the exported Tung Sơn files. Run it again only when those files change.
const ROOT = join("public", CLIENT_ASSET_ROOT);
const source = GAME_MAPS.songshan, target = GAME_MAPS.cochien;
/** Scenery kept beyond the walkable window, so that the edge of the cut stays behind the fog. */
const MARGIN = 28;

type Accessor = { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; min?: number[]; max?: number[]; normalized?: boolean };
type Texture = { index: number };
type Gltf = {
  scenes: { nodes: number[] }[];
  nodes: { name?: string; mesh?: number; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[];
    extensions?: { EXT_mesh_gpu_instancing: { attributes: Record<string, number> } } }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; material?: number }[] }[];
  materials: Record<string, unknown>[];
  textures: { source: number; sampler?: number }[];
  images: { bufferView: number }[];
  accessors: Accessor[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; target?: number }[];
  buffers: { byteLength: number }[];
};

/** Renumbers the entries that are still used, in the order they are first asked for. */
function keepUsed<Entry>(entries: readonly Entry[]) {
  const moved = new Map<number, number>();
  const kept: Entry[] = [];
  return { kept, use(index: number, copy: (entry: Entry) => Entry = entry => structuredClone(entry)) {
    let next = moved.get(index);
    if (next === undefined) {
      next = kept.length;
      moved.set(index, next);
      kept.push(undefined as Entry);
      kept[next] = copy(entries[index]);
    }
    return next;
  } };
}

function cropModel(file: Buffer, area: THREE.Box2) {
  const jsonLength = file.readUInt32LE(12);
  const gltf: Gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString("utf8"));
  const data = file.subarray(28 + jsonLength);
  const chunks: Buffer[] = [];
  const views: Gltf["bufferViews"] = [];
  let size = 0;
  function addView(bytes: Buffer, viewTarget?: number) {
    const padding = -size & 3;
    if (padding) chunks.push(Buffer.alloc(padding));
    size += padding;
    views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, ...(viewTarget && { target: viewTarget }) });
    chunks.push(bytes);
    size += bytes.length;
    return views.length - 1;
  }
  const viewBytes = (index: number) => {
    const view = gltf.bufferViews[index];
    return data.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  };
  const copiedViews = new Map<number, number>();
  const copyView = (index: number) => {
    let next = copiedViews.get(index);
    if (next === undefined) copiedViews.set(index, next = addView(viewBytes(index), gltf.bufferViews[index].target));
    return next;
  };
  const accessors: Accessor[] = [];
  const copiedAccessors = new Map<number, number>();
  const copyAccessor = (index: number) => {
    let next = copiedAccessors.get(index);
    if (next === undefined) {
      const accessor = gltf.accessors[index];
      accessors.push({ ...accessor, bufferView: copyView(accessor.bufferView) });
      copiedAccessors.set(index, next = accessors.length - 1);
    }
    return next;
  };
  const images = keepUsed(gltf.images), textures = keepUsed(gltf.textures), materials = keepUsed(gltf.materials), meshes = keepUsed(gltf.meshes);
  const copyTexture = (index: number) => textures.use(index, texture => ({ ...texture,
    source: images.use(texture.source, image => ({ ...image, bufferView: copyView(image.bufferView) })) }));
  const copyMaterial = (index: number) => materials.use(index, material => {
    const copy = structuredClone(material);
    (function walk(value: unknown) {
      if (!value || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        if (key.endsWith("Texture") && child && typeof child === "object" && "index" in child) (child as Texture).index = copyTexture((child as Texture).index);
        else walk(child);
      }
    })(copy);
    return copy;
  });
  const copyMesh = (index: number) => meshes.use(index, mesh => ({ ...mesh, primitives: mesh.primitives.map(primitive => ({ ...primitive,
    attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([name, accessor]) => [name, copyAccessor(accessor)])),
    ...(primitive.indices !== undefined && { indices: copyAccessor(primitive.indices) }),
    ...(primitive.material !== undefined && { material: copyMaterial(primitive.material) }) })) }));

  function meshBox(index: number) {
    const box = new THREE.Box3();
    for (const { attributes } of gltf.meshes[index].primitives) {
      const { min, max } = gltf.accessors[attributes.POSITION];
      if (min && max) box.union(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)));
    }
    return box;
  }
  const inside = (box: THREE.Box3, matrix: THREE.Matrix4) => {
    const { min, max } = box.clone().applyMatrix4(matrix);
    return max.x > area.min.x && min.x < area.max.x && max.z > area.min.y && min.z < area.max.y;
  };
  const floats = (index: number, width: number) => {
    const accessor = gltf.accessors[index];
    if (accessor.componentType !== 5126) throw new Error("Instance data must use floats");
    const bytes = viewBytes(accessor.bufferView);
    const start = accessor.byteOffset ?? 0;
    return new Float32Array(Uint8Array.from(bytes.subarray(start, start + accessor.count * width * 4)).buffer);
  };

  const nodes: Gltf["nodes"] = [];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const base = new THREE.Matrix4();
    if (node.matrix) base.fromArray(node.matrix);
    else base.compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new THREE.Vector3(...(node.scale ?? [1, 1, 1])));
    const box = meshBox(node.mesh);
    const attributes = node.extensions?.EXT_mesh_gpu_instancing.attributes;
    if (!attributes) {
      if (inside(box, base)) nodes.push({ ...node, mesh: copyMesh(node.mesh) });
      continue;
    }
    const widths: Record<string, number> = { TRANSLATION: 3, ROTATION: 4, SCALE: 3 };
    const values = Object.fromEntries(Object.entries(attributes).map(([name, index]) => [name, floats(index, widths[name])]));
    const count = gltf.accessors[Object.values(attributes)[0]].count;
    const read = (name: string, item: number, fallback: number[]) => {
      const width = widths[name];
      return values[name] ? [...values[name].subarray(item * width, (item + 1) * width)] : fallback;
    };
    const kept = Array.from({ length: count }, (_, item) => item).filter(item => inside(box, base.clone().multiply(new THREE.Matrix4().compose(
      new THREE.Vector3(...read("TRANSLATION", item, [0, 0, 0])), new THREE.Quaternion(...read("ROTATION", item, [0, 0, 0, 1])),
      new THREE.Vector3(...read("SCALE", item, [1, 1, 1]))))));
    if (!kept.length) continue;
    const next = Object.fromEntries(Object.keys(attributes).map(name => {
      const width = widths[name];
      const cells = Float32Array.from(kept.flatMap(item => [...values[name].subarray(item * width, (item + 1) * width)]));
      accessors.push({ bufferView: addView(Buffer.from(cells.buffer)), componentType: 5126, count: kept.length, type: width === 4 ? "VEC4" : "VEC3" });
      return [name, accessors.length - 1];
    }));
    nodes.push({ ...node, mesh: copyMesh(node.mesh), extensions: { EXT_mesh_gpu_instancing: { attributes: next } } });
  }

  const body = Buffer.concat([...chunks, Buffer.alloc(-size & 3)]);
  const json = Buffer.from(JSON.stringify({ ...gltf, scenes: [{ ...gltf.scenes[0], nodes: nodes.map((_, index) => index) }], nodes,
    meshes: meshes.kept, materials: materials.kept, textures: textures.kept, images: images.kept, accessors, bufferViews: views,
    buffers: [{ byteLength: body.length }] }));
  const text = Buffer.concat([json, Buffer.alloc(-json.length & 3, " ")]);
  const header = Buffer.alloc(20), divider = Buffer.alloc(8);
  header.write("glTF", 0, "latin1");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + text.length + body.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.write("JSON", 16, "latin1");
  divider.writeUInt32LE(body.length, 0);
  divider.write("BIN\0", 4, "latin1");
  return Buffer.concat([header, text, divider, body]);
}

const bytes = (cells: Uint8Array | Float32Array) => Buffer.from(cells.buffer, cells.byteOffset, cells.byteLength);
const cellsOf = (file: Buffer) => Uint8Array.from(file);

async function main() {
  const layout: CityLayout & Record<string, unknown> = JSON.parse(await readFile(join(ROOT, source.layout), "utf8"));
  if (!layout.navigation || !layout.heightfield) throw new Error("The Tung Sơn layout has no grids");
  const bounds = warMapBounds(layout.bounds);
  await mkdir(join(ROOT, "cochien"), { recursive: true });

  const { cells: nav, ...navigation } = warNavigation({ ...layout.navigation, cells: cellsOf(await readFile(join(ROOT, source.nav))) }, layout.bounds);
  const { cells: heights, ...heightfield } = warHeightfield({ ...layout.heightfield,
    cells: new Float32Array(cellsOf(await readFile(join(ROOT, source.height))).buffer) }, layout.bounds);
  await writeFile(join(ROOT, target.nav), bytes(nav));
  await writeFile(join(ROOT, target.height), bytes(heights));
  const { exportStats: _stats, ...rest } = layout;
  await writeFile(join(ROOT, target.layout), JSON.stringify({ ...rest, bounds,
    spawn: { x: bounds.minX + WAR_BOSS_POINT.x, z: bounds.minZ + WAR_BOSS_POINT.z },
    navigation: { ...navigation, url: CLIENT_ASSET_ROOT + target.nav }, heightfield: { ...heightfield, url: CLIENT_ASSET_ROOT + target.height },
  }, null, 2) + "\n");

  const area = new THREE.Box2(new THREE.Vector2(bounds.minX - MARGIN, bounds.minZ - MARGIN), new THREE.Vector2(bounds.maxX + MARGIN, bounds.maxZ + MARGIN));
  for (const [from, to] of [[source.model, target.model], [source.mobileModel, target.mobileModel]]) {
    await writeFile(join(ROOT, to), cropModel(await readFile(join(ROOT, from)), area));
  }

  const picture = join(ROOT, source.minimap + ".png");
  const { width = 0 } = await sharp(picture).metadata();
  const scale = width / source.size;
  const region = { left: Math.round(WAR_ORIGIN.x * scale), top: Math.round((MINIMAP_NORTH_UP ? source.size - WAR_ORIGIN.z - WAR_MAP_SIZE : WAR_ORIGIN.z) * scale),
    width: Math.round(WAR_MAP_SIZE * scale), height: Math.round(WAR_MAP_SIZE * scale) };
  await sharp(picture).extract(region).webp({ quality: 88 }).toFile(join(ROOT, target.minimap + ".webp"));
  await sharp(picture).extract(region).webp({ quality: 78 }).toFile(join(ROOT, target.minimap + ".mobile.webp"));
}

/** Whether the map picture has the highest z at its top edge. */
const MINIMAP_NORTH_UP = false;

void main();
