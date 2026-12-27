import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Mesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { CityLayout } from "../../app/(game)/(lac-duong)/client-assets";
import { GAME_MAPS, REMOVED_LUOYANG_NPCS, type GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { sampleHeight } from "../../app/(game)/(lac-duong)/navigation";
import { terrainDiagonals } from "../../app/(game)/(lac-duong)/terrain-height";
import { collectWallObstacles } from "../../app/(game)/(lac-duong)/wall-collision";
import { balanceSongshanSpawn } from "../../lib/lac-duong-combat/songshan-balance";
import type { PackedMap, PackedWorld } from "../../lib/luoyang-online/geometry";

const root = process.argv[2] ?? "public/assets/lac-duong-local";
const signature = createHash("sha256");

async function read(asset: string) {
  const data = await readFile(join(root, asset));
  signature.update(asset).update(data);
  return data;
}

// The collision exporter only needs geometry, transforms and material names/alpha settings.
function geometryOnly(glb: Buffer) {
  if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(4) !== 2 || glb.readUInt32LE(16) !== 0x4e4f534a) {
    throw new Error("Expected a local glTF 2 binary map");
  }
  const jsonLength = glb.readUInt32LE(12);
  const model = JSON.parse(glb.toString("utf8", 20, 20 + jsonLength));
  delete model.images;
  delete model.textures;
  delete model.samplers;
  model.materials = (model.materials ?? []).map(({ name, alphaMode, alphaCutoff, doubleSided }: Record<string, unknown>) =>
    ({ name, alphaMode, alphaCutoff, doubleSided }));
  model.extensionsUsed = (model.extensionsUsed ?? []).filter((name: string) => name === "EXT_mesh_gpu_instancing");
  model.extensionsRequired = (model.extensionsRequired ?? []).filter((name: string) => name === "EXT_mesh_gpu_instancing");
  const json = Buffer.from(JSON.stringify(model));
  const padded = (json.length + 3) & ~3;
  const remaining = glb.subarray(20 + jsonLength);
  const packed = Buffer.alloc(20 + padded + remaining.length, 0x20);
  glb.copy(packed, 0, 0, 20);
  packed.writeUInt32LE(packed.length, 8);
  packed.writeUInt32LE(padded, 12);
  json.copy(packed, 20);
  remaining.copy(packed, 20 + padded);
  return Uint8Array.from(packed).buffer;
}

async function packMap(id: keyof PackedWorld["maps"]): Promise<PackedMap> {
  const files = GAME_MAPS[id];
  const layout = JSON.parse((await read(files.layout)).toString("utf8")) as CityLayout;
  const { navigation, heightfield, bounds, spawn, colliders = [] } = layout;
  if (!navigation || !heightfield) throw new Error("Missing server geometry for " + id);
  const cells = await read(files.nav);
  const height = await read(files.height);
  const heightGrid = { ...heightfield, cells: new Float32Array(Uint8Array.from(height).buffer) };
  const { scene } = await new GLTFLoader().parseAsync(geometryOnly(await read(files.model)), "");
  scene.updateMatrixWorld(true);
  const ground: Mesh[] = [];
  scene.traverse(object => {
    const mesh = object as Mesh;
    if (mesh.isMesh && mesh.name.toLowerCase().startsWith("ground")) ground.push(mesh);
  });
  const diagonals = terrainDiagonals(ground, heightGrid);
  const walls = collectWallObstacles(scene, (x, z) => sampleHeight(heightGrid, x, z, diagonals));
  console.log(`${id}: ${cells.length} navigation cells, ${walls.length} obstacles`);
  return { bounds, spawn, colliders, navigation, cells: cells.toString("base64"), walls };
}

async function main() {
  const maps = { luoyang: await packMap("luoyang"), songshan: await packMap("songshan"), loidai: await packMap("loidai"),
    phuonghoang: await packMap("phuonghoang"), tonglieu: await packMap("tonglieu") };
  const directory = JSON.parse((await read("npcs.json")).toString("utf8")) as { placements: PackedWorld["npcs"] };
  const npcs = directory.placements.filter(npc => !REMOVED_LUOYANG_NPCS.has(npc.id))
    .map(({ id, x, z }) => ({ id, x, z }));
  const songshan = JSON.parse((await read("songshan/mobs.json")).toString("utf8")) as PackedWorld["songshan"];
  const version = signature.digest("hex");
  const pack: PackedWorld = {
    version, maps, npcs, songshan: { placements: songshan.placements.map(balanceSongshanSpawn), eliteCandidates: songshan.eliteCandidates },
  };
  await writeFile("data/luoyang-world.v1.json.gz", gzipSync(JSON.stringify(pack)));
  await writeFile(join(root, "online-world.json"), JSON.stringify({ version }) + "\n");
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
