// Readers for the file formats of the original TLBB client.

/** Reads the text files of the client, which mix UTF-8 and GBK. */
export function readText(file: Buffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(file); }
  catch { return new TextDecoder("gbk").decode(file); }
}

export type OgreGeometry = { positions: Float32Array; normals?: Float32Array; uvs?: Float32Array };
export type OgreSubMesh = { material: string; indices: Uint32Array; geometry: OgreGeometry };

/** Reads the geometry of an Ogre 1.x binary mesh in its bind pose. */
export function readOgreMesh(file: Buffer): OgreSubMesh[] {
  let at = 0;
  const u16 = () => { at += 2; return file.readUInt16LE(at - 2); };
  const u32 = () => { at += 4; return file.readUInt32LE(at - 4); };
  const flag = () => file[at++] !== 0;
  const line = () => {
    const end = file.indexOf(10, at);
    if (end < 0) throw new Error("Unfinished mesh text");
    const text = readText(file.subarray(at, end)).replace(/\r$/, "");
    at = end + 1;
    return text;
  };
  const chunk = () => { const start = at, id = u16(); return { id, end: start + u32() }; };
  const next = () => at + 6 <= file.length ? file.readUInt16LE(at) : 0;

  function geometry(): OgreGeometry {
    const count = u32();
    const elements: { source: number; semantic: number; offset: number; index: number }[] = [];
    const buffers = new Map<number, { start: number; stride: number }>();
    while (next() === 0x5100 || next() === 0x5200) {
      if (chunk().id === 0x5100) {
        while (next() === 0x5110) {
          chunk();
          const source = u16();
          u16();
          elements.push({ source, semantic: u16(), offset: u16(), index: u16() });
        }
      } else {
        const binding = u16(), stride = u16();
        if (chunk().id !== 0x5210) throw new Error("Mesh vertex data is missing");
        buffers.set(binding, { start: at, stride });
        at += stride * count;
      }
    }
    const read = (semantic: number, width: number) => {
      const element = elements.find(entry => entry.semantic === semantic && entry.index === 0);
      const buffer = element && buffers.get(element.source);
      if (!element || !buffer) return;
      return Float32Array.from({ length: count * width }, (_, index) =>
        file.readFloatLE(buffer.start + Math.floor(index / width) * buffer.stride + element.offset + index % width * 4));
    };
    const positions = read(1, 3);
    if (!positions) throw new Error("Mesh has no positions");
    return { positions, normals: read(4, 3), uvs: read(7, 2) };
  }

  if (u16() !== 0x1000) throw new Error("Not an Ogre mesh");
  line();
  if (chunk().id !== 0x3000) throw new Error("Ogre mesh has no body");
  flag();
  let shared: OgreGeometry | undefined;
  const parts: { material: string; indices: Uint32Array; geometry?: OgreGeometry }[] = [];
  while (at + 6 <= file.length) {
    if (next() === 0x5000) { chunk(); shared = geometry(); continue; }
    const { id, end } = chunk();
    if (id !== 0x4000) {
      if (end <= at || end > file.length) break;
      at = end;
      continue;
    }
    const material = line(), usesShared = flag(), count = u32(), wide = flag();
    const part: (typeof parts)[number] = { material, indices: Uint32Array.from({ length: count }, () => wide ? u32() : u16()) };
    if (!usesShared) {
      if (chunk().id !== 0x5000) throw new Error("Mesh part has no geometry");
      part.geometry = geometry();
    }
    while ([0x4010, 0x4100, 0x4200].includes(next())) {
      const extra = chunk();
      if (extra.id === 0x4010 && u16() !== 4) throw new Error("Only triangle lists are supported");
      at = extra.end;
    }
    parts.push(part);
  }
  return parts.map(part => {
    const source = part.geometry ?? shared;
    if (!source) throw new Error("Shared mesh geometry is missing");
    return { ...part, geometry: source };
  });
}

export type Pixels = { width: number; height: number; data: Uint8Array };

/** Decodes the largest level of a DXT1, DXT3 or DXT5 texture to RGBA. */
export function readDds(file: Buffer): Pixels {
  if (file.toString("latin1", 0, 4) !== "DDS ") throw new Error("Not a DDS texture");
  const height = file.readUInt32LE(12), width = file.readUInt32LE(16);
  const format = file.toString("latin1", 84, 88);
  const data = new Uint8Array(width * height * 4);
  if (!["DXT1", "DXT3", "DXT5"].includes(format)) throw new Error("Unsupported DDS format " + JSON.stringify(format));
  let at = 128;
  const expand = (color: number) => [(color >> 11) * 255 / 31, (color >> 5 & 63) * 255 / 63, (color & 31) * 255 / 31];
  for (let top = 0; top < height; top += 4) for (let left = 0; left < width; left += 4) {
    const alpha = new Array<number>(16).fill(255);
    if (format === "DXT3") {
      for (let index = 0; index < 16; index++) alpha[index] = (file[at + (index >> 1)] >> (index & 1) * 4 & 15) * 17;
      at += 8;
    } else if (format === "DXT5") {
      const a = file[at], b = file[at + 1];
      const levels = a > b ? [a, b, ...[1, 2, 3, 4, 5, 6].map(step => ((7 - step) * a + step * b) / 7)]
        : [a, b, ...[1, 2, 3, 4].map(step => ((5 - step) * a + step * b) / 5), 0, 255];
      const bits = file.readUIntLE(at + 2, 6);
      for (let index = 0; index < 16; index++) alpha[index] = levels[Math.floor(bits / 8 ** index) % 8];
      at += 8;
    }
    const first = file.readUInt16LE(at), second = file.readUInt16LE(at + 2), picks = file.readUInt32LE(at + 4);
    at += 8;
    const from = expand(first), to = expand(second);
    const mix = (weight: number) => from.map((channel, index) => channel * (1 - weight) + to[index] * weight);
    const cut = format === "DXT1" && first <= second;
    const colors = [from, to, cut ? mix(1 / 2) : mix(1 / 3), cut ? [0, 0, 0] : mix(2 / 3)];
    for (let index = 0; index < 16; index++) {
      const x = left + index % 4, y = top + (index >> 2);
      if (x >= width || y >= height) continue;
      const pick = picks >>> index * 2 & 3;
      data.set([...colors[pick], cut && pick === 3 ? 0 : alpha[index]].map(Math.round), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** Decodes an uncompressed 24-bit or 32-bit TGA to RGBA. */
export function readTga(file: Buffer): Pixels {
  const width = file.readUInt16LE(12), height = file.readUInt16LE(14), depth = file[16] / 8;
  if (file[2] !== 2 || (depth !== 3 && depth !== 4)) throw new Error("Unsupported TGA texture");
  const start = 18 + file[0], topDown = (file[17] & 32) !== 0;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = start + ((topDown ? y : height - 1 - y) * width + x) * depth;
    data.set([file[from + 2], file[from + 1], file[from], depth === 4 ? file[from + 3] : 255], (y * width + x) * 4);
  }
  return { width, height, data };
}

export type TerrainGrid = { layers: [pixmap: number, orientation: number][]; flipped: boolean };

export function readGridInfo(file: Buffer, columns: number, rows: number): TerrainGrid[] {
  if (file.toString("latin1", 0, 4) !== "IGEF" || file.readUInt32LE(8) !== columns || file.readUInt32LE(12) !== rows) throw new Error("Unexpected terrain grid");
  let at = 16;
  const wide = file.readUInt32LE(4) >= 0x00100002 && file[at++] !== 0;
  return Array.from({ length: columns * rows }, () => {
    const layers = [0, 1].map((): [number, number] => {
      const pixmap = wide ? file.readUInt16LE(at) : file[at];
      at += wide ? 2 : 1;
      return [pixmap, file[at++]];
    });
    return { layers, flipped: (file[at++] & 1) !== 0 };
  });
}

export function readHeightmap(file: Buffer, columns: number, rows: number) {
  const count = (columns + 1) * (rows + 1);
  if (file.toString("latin1", 0, 4) !== "MHEF" || file.readUInt32LE(8) !== columns + 1 || file.readUInt32LE(12) !== rows + 1) throw new Error("Unexpected heightmap");
  return Float32Array.from({ length: count }, (_, index) => file.readFloatLE(16 + index * 4));
}
