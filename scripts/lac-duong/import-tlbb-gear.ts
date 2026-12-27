import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CLIENT_ASSET_ROOT } from "../../app/(game)/(lac-duong)/game-maps";
import catalog from "../../research/lac-duong-equipment/equipment-8x.json";
import { createGlb, loadPixels } from "./tlbb-glb";
import { readOgreMesh } from "./tlbb-files";

// Adds the level 110 to 118 gear, the level 102 artifacts and the Trùng Lâu treasures of the original TLBB client. Usage:
//   node --import tsx scripts/lac-duong/import-tlbb-gear.ts <folder with Client/> <EquipBase.txt of a later server>
const [folder, laterItems] = process.argv.slice(2);
if (!folder || !laterItems) throw new Error("Usage: import-tlbb-gear.ts <client folder> <later EquipBase.txt>");
const DATA = join(folder, "Client", "Data"), ASSETS = join("public", CLIENT_ASSET_ROOT);

const NAMES: Record<number, string> = {
  10200026: "Trì Mã", 10201026: "Lộc Minh Thương", 10202026: "Khải Minh", 10203026: "Quân Thiên", 10204026: "San Hô Phiến", 10205026: "Tứ Diệp Quỹ",
  10210067: "Kiểu Nguyệt Cân", 10210077: "Côn Lôn Cân", 10210087: "Tiên Tri Quán",
  10211067: "Khai Minh Ngoa", 10211077: "Thanh Tu Hài", 10211087: "Thất Long Ngoa",
  10212067: "Kiền Tâm Hộ Thủ", 10212077: "Giới Luật Thủ", 10212087: "Hiên Viên Thủ",
  10213067: "Cao Xương Bào", 10213077: "Sinh Cơ Cừu", 10213087: "Phong Toại Khải",
  10214027: "Quy Túc", 10215027: "Nhật Nguyệt Kiên", 10220027: "Khấp Lộ Liên", 10221027: "Trích Tiên Đới",
  10222027: "Cát Tường Dạ", 10223027: "Ưng Tường Văn Chương",
};
const ARTIFACTS: Record<number, string> = {
  10300100: "Đại Hạ Long Tước", 10301100: "Đại Tần Phong Đích", 10301200: "Đại Đường Côn Nhạc", 10302100: "Đại Thương Trần Ảnh",
  10303100: "Đại Chu Lam Dạ", 10303200: "Đại Tấn Tinh Ngân", 10304100: "Đại Tống Quân Sầm", 10305100: "Đại Hán Hoằng Cương",
  10305200: "Đại Tùy Ngưng Sương",
};
const TRUNG_LAU: Record<number, string> = { 10422016: "Trùng Lâu Giới", 10423024: "Trùng Lâu Ngọc", 10423025: "Chân · Trùng Lâu Ngọc" };
/** The client predates these, so they come from a later server's table. Their icon sheets (Necklace2, Shoulder2 and NewCloth5) must come from a later client too. */
const LATER_TRUNG_LAU: Record<number, string> = {
  10413102: "Trùng Lâu Giáp", 10413104: "Chân · Trùng Lâu Giáp", 10415055: "Trùng Lâu Kiên", 10415056: "Chân · Trùng Lâu Kiên",
  10420088: "Trùng Lâu Liên", 10420089: "Chân · Trùng Lâu Liên",
};
/** Icons of the statuses that artifacts and Trùng Lâu set off. */
const STATUS_ICONS = ["Buff0_9", "Buff2_8", "Buff2_10", "Buff2_12", "Buff2_13", "Buff6_13"];
const BASE_COLUMNS = { externalAttack: 26, internalAttack: 27, externalDefense: 28, internalDefense: 29, accuracy: 30, evasion: 31 };
/** The client calls the robe slot 2, but characters in this game wear it in slot 16. */
const ROBE = { source: 2, slot: 16 };
// How the hand joints hold a weapon, the same for every weapon of the client.
const HANDS = {
  right: { translation: [-0.000006, -0.000005, -0.000007], rotation: [-0.7071067811863873, -0.7071067811863873, 0, -6.732051033795384e-7] },
  left: { translation: [0.000003, -0.000014, -0.000009], rotation: [-7.071059585394904e-7, 0, -0.7071059585394904, 0.7071076038322939] },
};

const gbk = async (...path: string[]) => new TextDecoder("gbk").decode(await readFile(join(DATA, ...path)));
const parseTable = (text: string) => new Map(text.split(/\r?\n/).map(line => line.split("\t")).map(row => [row[0], row]));
const table = async (name: string) => parseTable(await gbk("Config", name));
const json = async (path: string) => JSON.parse(await readFile(path, "utf8"));
const positive = (columns: [string, number][], row: string[]) =>
  Object.fromEntries(columns.map(([stat, column]) => [stat, Number(row[column])]).filter(([, value]) => Number(value) > 0));

async function main() {
  const [rows, segments, visuals, objects, materials] = await Promise.all([
    table("EquipBase.txt"), table("ItemSegValue.txt"), table("ItemVisualLocator.txt"), gbk("Model", "all.obj"), gbk("Material", "all.material")]);
  const later = parseTable(new TextDecoder("gbk").decode(await readFile(laterItems)));
  for (const id of Object.keys(LATER_TRUNG_LAU)) {
    const row = later.get(id);
    if (!row) throw new Error("The later table has no item " + id);
    // The later table lacks column 23 of the client's.
    rows.set(id, [...row.slice(0, 23), "-1", ...row.slice(23)]);
  }
  const trungLauNames = { ...TRUNG_LAU, ...LATER_TRUNG_LAU };
  const definitions = [...Object.entries(catalog.attributeDefinitions), ["maxHpPercent", { equipBaseColumn: 33, itemSegValueColumn: 2 }] as const];

  const templates = Object.entries({ ...NAMES, ...ARTIFACTS, ...trungLauNames }).map(([id, name]) => {
    const row = rows.get(id);
    if (!row) throw new Error("The client has no item " + id);
    const type = Number(row[3]), point = Number(row[5]), artifact = id in ARTIFACTS, trungLau = id in trungLauNames;
    const relative = catalog.templates.find(item => item.equipmentType === type);
    if (!relative) throw new Error("Unknown gear type " + type);
    const rollOptions = positive(definitions.map(([stat, { equipBaseColumn }]) => [stat, equipBaseColumn]), row);
    return {
      itemId: Number(id), name, ...(artifact && { artifact }), ...(trungLau && { trungLau }), requiredLevel: Number(row[11]), equipPoint: point === ROBE.source ? ROBE.slot : point,
      equipmentType: type, equipmentTypeName: relative.equipmentTypeName, durability: Number(row[16]), icon: row[21],
      visualId: point === 0 ? Number(row[6]) : null, baseStats: positive(Object.entries(BASE_COLUMNS), row), initialValueSegment: Number(row[91]),
      minimumAttributeCount: trungLau ? Number(row[92]) : relative.minimumAttributeCount,
      maximumAttributeCount: trungLau ? Number(row[93]) : relative.maximumAttributeCount, rollOptions,
    };
  });
  const valueSegments = [...new Set(templates.map(item => item.initialValueSegment))].sort((left, right) => left - right).map(segmentId => {
    const row = segments.get(String(segmentId));
    if (!row) throw new Error("The client has no value segment " + segmentId);
    const values = positive(definitions.map(([stat, { itemSegValueColumn }]) => [stat, itemSegValueColumn]), row);
    // The table does not name the unit. Tenths of a percent are the only reading that keeps the line near the others.
    return { segmentId, values: { ...values, maxHpPercent: values.maxHpPercent / 10 } };
  });
  await writeFile(join("research", "lac-duong-equipment", "equipment-11x.json"), JSON.stringify({ valueSegments, templates }, null, 2) + "\n");

  const iconsPath = join(ASSETS, "equipment-icons"), manifestPath = join(iconsPath, "manifest.json");
  const manifest = await json(manifestPath);
  const crop = async (icon: string, target: string) => {
    const sheet = icon.replace(/_\d+$/, "");
    const image = (await gbk("Interface", "Icons", sheet + ".imageset.xml")).match(new RegExp(`Name="${icon}" XPos="(\\d+)" YPos="(\\d+)" Width="(\\d+)" Height="(\\d+)"`));
    if (!image) throw new Error("No icon " + icon);
    const [left, top, width, height] = image.slice(1).map(Number);
    await sharp(join(DATA, "Material", "Icons", sheet + ".jpg")).extract({ left, top, width, height }).png({ compressionLevel: 9 }).toFile(join(target, icon + ".png"));
    return [left, top, left + width, top + height];
  };
  for (const icon of new Set(templates.map(item => item.icon))) manifest.images[icon + ".png"] = { crop: await crop(icon, iconsPath) };
  for (const icon of STATUS_ICONS) await crop(icon, join(ASSETS, "combat", "icons"));
  manifest.images = Object.fromEntries(Object.entries(manifest.images).sort(([left], [right]) => left < right ? -1 : 1));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

  const glowPath = join("app", "(game)", "(lac-duong)", "weapon-gem-client.json");
  const glow = await json(glowPath);
  await mkdir(join(ASSETS, "equipment-weapons"), { recursive: true });
  for (const { itemId, visualId } of templates) {
    if (visualId === null) continue;
    const visual = visuals.get(String(visualId));
    if (!visual) throw new Error("No visual " + visualId);
    const [, name, object, , , leftObject] = visual;
    const start = objects.indexOf(`<Object name="${object}">`);
    const body = objects.slice(start, objects.indexOf("</Object>", start));
    const locator = (id: string) => {
      const found = body.match(new RegExp(`<Locator name="${id}"[^>]*? x="([^"]+)" y="([^"]+)" z="([^"]+)"`));
      if (start < 0 || !found) throw new Error(`No locator ${id} on ${object}`);
      return found.slice(1).map(axis => Math.round(Number(axis) * 10_000) / 10_000);
    };
    const points = { start: locator("武器特效点"), end: locator("武器特效点1") };
    glow.weaponPoints[itemId] = { ...(leftObject && { left: points }), right: points };

    const glb = createGlb();
    const known = new Map<string, number>();
    const primitives = [];
    for (const part of readOgreMesh(await readFile(join(DATA, "Model", name + ".mesh")))) {
      let material = known.get(part.material);
      if (material === undefined) {
        const script = [...materials.matchAll(/^material[ \t]+(.+?)[ \t]*:[ \t]*(\w+)[^{]*\{([^}]*)\}/gm)].find(match => match[1].trim() === part.material);
        const texture = script?.[3].match(/<BaseTexture>[ \t]+(\S+)/)?.[1];
        if (!script || !texture) throw new Error("No texture for " + part.material);
        const cutout = /Alpha$/.test(script[2]);
        const pixels = await loadPixels(join(DATA, "Material", texture));
        const picture = sharp(pixels.data, { raw: { width: pixels.width, height: pixels.height, channels: 4 } });
        const index = cutout ? glb.texture(await picture.png({ compressionLevel: 9 }).toBuffer(), "image/png", texture, 1)
          : glb.texture(await picture.removeAlpha().jpeg({ quality: 90 }).toBuffer(), "image/jpeg", texture, 1);
        glb.materials.push({ name: part.material, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index } },
          ...(cutout && { alphaMode: "MASK", alphaCutoff: 0.42, doubleSided: true }) });
        known.set(part.material, material = glb.materials.length - 1);
      }
      const { positions, normals, uvs } = part.geometry;
      primitives.push({ attributes: { POSITION: glb.floats(positions, 3), ...(normals && { NORMAL: glb.floats(normals, 3) }), ...(uvs && { TEXCOORD_0: glb.floats(uvs, 2) }) },
        indices: glb.indices(part.indices), material });
    }
    glb.meshes.push({ name, primitives });
    const roots = (leftObject ? ["right", "left"] as const : ["right"] as const).map(hand => {
      glb.nodes.push({ name: "weapon-" + hand, ...HANDS[hand], children: [glb.nodes.length + 1] }, { name, mesh: 0 });
      return glb.nodes.length - 2;
    });
    await writeFile(join(ASSETS, "equipment-weapons", itemId + ".glb"), glb.finish({ roots, extras: { itemId, visualId } }));
  }
  await writeFile(glowPath, JSON.stringify(glow, null, 2) + "\n");

  const textPath = join(ASSETS, "equipment-ui", "tooltip-text.json");
  const texts = await json(textPath);
  for (const { itemId, equipmentTypeName, artifact, trungLau, requiredLevel } of templates) {
    texts[itemId] = { description: trungLau ? "Thần khí Ma giới, bên trong phong ấn nguyên linh Ma Tôn Trùng Lâu. Luôn đủ chín dòng thuộc tính." : artifact ? `#YThần khí#W cấp ${requiredLevel}, sức công ngang vũ khí cấp 110.` : `Trang bị cấp ${requiredLevel}, dòng thuộc tính cao hơn đồ 8x.`,
      type: equipmentTypeName };
  }
  await writeFile(textPath, JSON.stringify(texts) + "\n");
  console.log(`${templates.length} items, ${templates.filter(item => item.visualId !== null).length} weapon models`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
