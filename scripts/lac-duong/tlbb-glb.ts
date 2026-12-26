import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { readDds, readTga, type Pixels } from "./tlbb-files";

/** Collects the parts of a binary glTF file. */
export function createGlb() {
  const chunks: Buffer[] = [], views: object[] = [], accessors: object[] = [], images: object[] = [], textures: object[] = [];
  const materials: object[] = [], meshes: object[] = [], nodes: object[] = [];
  let size = 0;
  function view(bytes: Buffer, use?: number) {
    const padding = -size & 3;
    chunks.push(Buffer.alloc(padding), bytes);
    views.push({ buffer: 0, byteOffset: size + padding, byteLength: bytes.length, ...(use && { target: use }) });
    size += padding + bytes.length;
    return views.length - 1;
  }
  return {
    materials, meshes, nodes,
    floats(cells: Float32Array, width: 2 | 3 | 4, vertices = true) {
      const range = width === 3 && vertices ? { min: [0, 1, 2].map(axis => cells.reduce((low, value, index) => index % 3 === axis ? Math.min(low, value) : low, Infinity)),
        max: [0, 1, 2].map(axis => cells.reduce((high, value, index) => index % 3 === axis ? Math.max(high, value) : high, -Infinity)) } : {};
      accessors.push({ bufferView: view(Buffer.from(cells.buffer), vertices ? 34962 : undefined), componentType: 5126, count: cells.length / width, type: "VEC" + width, ...range });
      return accessors.length - 1;
    },
    indices(cells: Uint32Array) {
      const data = cells.some(index => index > 65_534) ? cells : Uint16Array.from(cells);
      accessors.push({ bufferView: view(Buffer.from(data.buffer), 34963), componentType: data === cells ? 5125 : 5123, count: cells.length, type: "SCALAR" });
      return accessors.length - 1;
    },
    texture(bytes: Buffer, mimeType: string, name: string, sampler: 0 | 1) {
      images.push({ bufferView: view(bytes), mimeType, name });
      textures.push({ source: images.length - 1, sampler });
      return textures.length - 1;
    },
    /** Every node is a root of the scene unless the roots are named. */
    finish({ extensions, roots = nodes.map((_, index) => index), extras }: { extensions?: string[]; roots?: number[]; extras?: object } = {}) {
      const body = Buffer.concat([...chunks, Buffer.alloc(-size & 3)]);
      const text = Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "Lac Duong", ...(extras && { extras }) },
        ...(extensions && { extensionsUsed: extensions }), scene: 0,
        scenes: [{ nodes: roots }], nodes, meshes, materials, textures, images,
        samplers: [{ wrapS: 33071, wrapT: 33071 }, { wrapS: 10497, wrapT: 10497 }], accessors, bufferViews: views, buffers: [{ byteLength: body.length }] }));
      const json = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]);
      const header = Buffer.alloc(20), divider = Buffer.alloc(8);
      header.write("glTF", 0, "latin1");
      header.writeUInt32LE(2, 4);
      header.writeUInt32LE(28 + json.length + body.length, 8);
      header.writeUInt32LE(json.length, 12);
      header.write("JSON", 16, "latin1");
      divider.writeUInt32LE(body.length, 0);
      divider.write("BIN\0", 4, "latin1");
      return Buffer.concat([header, json, divider, body]);
    },
  };
}

export async function loadPixels(path: string): Promise<Pixels> {
  const file = await readFile(path);
  if (/\.dds$/i.test(path)) return readDds(file);
  if (/\.tga$/i.test(path)) return readTga(file);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}
