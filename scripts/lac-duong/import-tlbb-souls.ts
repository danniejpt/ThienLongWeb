import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CLIENT_ASSET_ROOT } from "../../app/(game)/(lac-duong)/game-maps";
import { createGlb, loadPixels } from "./tlbb-glb";
import { readOgreMesh } from "./tlbb-files";

// Adds the models of martial souls and phantom souls. Usage:
//   node --import tsx scripts/lac-duong/import-tlbb-souls.ts <folder>
// The folder holds the cys_wh_* and 武魂* meshes and textures of the 372dragon test data, next to its cys_wuhun.material.
const [folder] = process.argv.slice(2);
if (!folder) throw new Error("Usage: import-tlbb-souls.ts <folder>");

/** The original visual of each mesh. The package lacks the table between them: the kind shows in the model itself, and the
 * three tiers follow the order in which its material script lists them. */
const PHANTOM_MESHES: Record<number, string> = {
  729: "60deb0be9b107de7", 730: "dc63ea2ffee0a796", 731: "e5302c381a005478",
  732: "3d5e89df06b2eeec", 733: "39b76ad7c0bc6a64", 734: "f563c9c674839d28",
  735: "f7f4aa997cb4413f", 736: "17beb98a6cdbb9eb", 737: "13f5ef2e085fe094",
  738: "61b1f0d743c88e14", 739: "ce72bf8d5e726427", 740: "9ca5eef6e7b8394c",
  741: "98de0b9c605491dd", 742: "af25916aced64bc0", 743: "61d1b1ef3ed8e858",
  744: "c57d1321ae11d120", 745: "2c834bdd1f90a2f0", 746: "ddc6a23312bbfd7d",
};
const SOUL_MESHES: Record<number, string> = { 699: "武魂琉璃焰20090722", 703: "武魂琉璃焰变异20090722", 704: "武魂御瑶盘20090722", 705: "武魂御瑶盘变异20090722" };
const MAX_TEXTURE = 256;

async function main() {
  const script = await readFile(join(folder, "cys_wuhun.material"), "latin1");
  const textures = new Map(script.split(/^material[ \t]+/m).slice(1).map(part => [part.match(/^\S+/)![0], part.match(/cys_wh_\w+\.dds/)?.[0]]));
  const target = join("public", CLIENT_ASSET_ROOT, "souls");
  await mkdir(target, { recursive: true });

  const meshes = [...Object.entries(PHANTOM_MESHES).map(([id, name]) => [id, "cys_wh_" + name] as const), ...Object.entries(SOUL_MESHES)];
  for (const [visual, name] of meshes) {
    const phantom = Number(visual) in PHANTOM_MESHES, glb = createGlb(), known = new Map<string, number>(), primitives = [];
    for (const part of readOgreMesh(await readFile(join(folder, name + ".mesh")))) {
      const texture = phantom ? textures.get(part.material) : `jpg_${name}.dds`;
      if (!texture) throw new Error("No texture for " + part.material);
      let material = known.get(texture);
      if (material === undefined) {
        const { width, height, data } = await loadPixels(join(folder, texture));
        const cutout = data.some((value, index) => index % 4 === 3 && value < 128);
        const picture = sharp(data, { raw: { width, height, channels: 4 } }).resize(MAX_TEXTURE, MAX_TEXTURE, { fit: "inside", withoutEnlargement: true });
        const index = cutout ? glb.texture(await picture.png({ compressionLevel: 9 }).toBuffer(), "image/png", visual, 1)
          : glb.texture(await picture.removeAlpha().jpeg({ quality: 90 }).toBuffer(), "image/jpeg", visual, 1);
        glb.materials.push({ name: visual, doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index } },
          ...(cutout && { alphaMode: "MASK", alphaCutoff: 0.5 }),
          // The original lights phantoms fully at any hour.
          ...(phantom && { extensions: { KHR_materials_unlit: {} } }) });
        known.set(texture, material = glb.materials.length - 1);
      }
      const { positions, normals, uvs } = part.geometry;
      primitives.push({ attributes: { POSITION: glb.floats(positions, 3), ...(normals && { NORMAL: glb.floats(normals, 3) }), ...(uvs && { TEXCOORD_0: glb.floats(uvs, 2) }) },
        indices: glb.indices(part.indices), material });
    }
    glb.meshes.push({ name: visual, primitives });
    glb.nodes.push({ name: "soul", mesh: 0 });
    await writeFile(join(target, visual + ".glb"), glb.finish({ ...(phantom && { extensions: ["KHR_materials_unlit"] }), extras: { visual: Number(visual) } }));
  }
  console.log(`${meshes.length} soul models`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
