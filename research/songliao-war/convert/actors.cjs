// Turns the dumped commanders, towers, vehicles and cauldrons into GLB files for the game.
// Run from the project folder: node research/songliao-war/convert/actors.cjs
const fs = require("fs"), path = require("path"), zlib = require("zlib"), sharp = require("sharp"), THREE = require("three");
const SOURCE = "research/songliao-war/source/actors/", OUT = "public/assets/lac-duong-local/tonglieu/actors/";
const dump = JSON.parse(zlib.gunzipSync(fs.readFileSync(SOURCE + "actors.json.gz")));
const ACTORS = {
  "soai-lieu": "boss辽军将100816", "soai-tong": "boss宋军帅20100830",
  "thanh-long": "npc青龙100917", "bach-ho": "npc白虎100914", "chu-tuoc": "NPC朱雀100907", "huyen-vu": "npc100911玄武",
  "thanh-long-vo": "npc100917青龙破", "bach-ho-vo": "npc白虎破100914", "chu-tuoc-vo": "npc100907朱雀破", "huyen-vu-vo": "npc100911玄武破",
  "thap": "长春谷_防御箭塔01", "thap-vo": "长春谷_防御箭塔01破损",
  "xe-lieu": "npc怪辽军车20100901", "xe-tong": "npc怪宋军车100906",
  "dinh-tay": "npc鼎炮100902", "dinh-trung": "npc鼎马100902", "dinh-dong": "npc鼎卒100902",
};
const CLIPS = { "站立": "idle", "跑步": "run", "受击": "hit", "死亡": "death", "远程攻击": "attack", "攻击": "attack", "技能2": "attack", "技能1": "skill", "[auto]": "idle" };
const TEXTURES = { "npc青龙01": "npc100917青龙01", "npc青龙02": "npc100917青龙02", "npc00911玄武01": "npc100911玄武01" };

function dds(b) {
  const h = b.readUInt32LE(12), w = b.readUInt32LE(16), cc = b.toString("latin1", 84, 88), o = Buffer.alloc(w * h * 4); let p = 128;
  const rgb = v => [((v >> 11) * 527 + 23) >> 6, (((v >> 5) & 63) * 259 + 33) >> 6, ((v & 31) * 527 + 23) >> 6];
  if (!/^DXT[135]$/.test(cc)) throw Error("dds " + cc);
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    let A = null;
    if (cc !== "DXT1") {
      A = [];
      if (cc === "DXT3") for (let i = 0; i < 16; i++) A.push(((b[p + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17);
      else {
        const a0 = b[p], a1 = b[p + 1], t = [a0, a1];
        for (let i = 1; i < (a0 > a1 ? 7 : 5); i++) t.push(a0 > a1 ? ((7 - i) * a0 + i * a1) / 7 : ((5 - i) * a0 + i * a1) / 5);
        if (a0 <= a1) t.push(0, 255);
        let v = 0n; for (let i = 0; i < 6; i++) v |= BigInt(b[p + 2 + i]) << BigInt(8 * i);
        for (let i = 0; i < 16; i++) A.push(t[Number((v >> BigInt(3 * i)) & 7n)]);
      }
      p += 8;
    }
    const c0 = b.readUInt16LE(p), c1 = b.readUInt16LE(p + 2), bits = b.readUInt32LE(p + 4), a = rgb(c0), c = rgb(c1); p += 8;
    const four = c0 > c1 || cc !== "DXT1";
    const P = [a, c, four ? a.map((v, i) => (2 * v + c[i]) / 3) : a.map((v, i) => (v + c[i]) / 2), four ? a.map((v, i) => (v + 2 * c[i]) / 3) : [0, 0, 0]];
    for (let i = 0; i < 16; i++) {
      const X = x + (i & 3), Y = y + (i >> 2); if (X >= w || Y >= h) continue;
      const k = (bits >>> (2 * i)) & 3, q = (Y * w + X) * 4;
      o[q] = P[k][0]; o[q + 1] = P[k][1]; o[q + 2] = P[k][2]; o[q + 3] = A ? A[i] : !four && k === 3 ? 0 : 255;
    }
  }
  return { w, h, d: o };
}
const multiply = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

async function convert(id, source) {
  const { mesh, skel } = dump[source], parts = []; let length = 0;
  const g = { asset: { version: "2.0", generator: "Songliao War actors" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [{ name: id, primitives: [] }],
    materials: [], accessors: [], bufferViews: [], buffers: [], images: [], textures: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    extensionsUsed: ["EXT_texture_webp"], extensionsRequired: ["EXT_texture_webp"] };
  const view = (b, target) => {
    const pad = (4 - length % 4) % 4; if (pad) { parts.push(Buffer.alloc(pad)); length += pad; }
    g.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: b.length, ...(target && { target }) }); parts.push(b); length += b.length;
    return g.bufferViews.length - 1;
  };
  const accessor = (a, type, target, range) => {
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const v = { bufferView: view(Buffer.from(a.buffer, a.byteOffset, a.byteLength), target), componentType: a instanceof Float32Array ? 5126 : a instanceof Uint32Array ? 5125 : 5123, count: a.length / n, type };
    if (range) {
      v.min = Array(n).fill(Infinity); v.max = Array(n).fill(-Infinity);
      a.forEach((value, i) => { v.min[i % n] = Math.min(v.min[i % n], value); v.max[i % n] = Math.max(v.max[i % n], value); });
    }
    return g.accessors.push(v) - 1;
  };
  const index = skel && Object.fromEntries(skel.bones.map((bone, i) => [bone.handle, i]));
  for (const { material, attributes, indices, weights } of mesh.submeshes) {
    const base = TEXTURES[material] ?? material;
    const file = ["tga_", "jpg_"].map(prefix => SOURCE + prefix + base + ".dds").find(fs.existsSync);
    if (!file) throw Error("No texture for " + material);
    const masked = path.basename(file).startsWith("tga_"), picture = dds(fs.readFileSync(file));
    let image = sharp(picture.d, { raw: { width: picture.w, height: picture.h, channels: 4 } }).resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true });
    if (!masked) image = image.removeAlpha();
    g.images.push({ bufferView: view(await image.webp({ quality: 82 }).toBuffer()), mimeType: "image/webp" });
    g.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: g.images.length - 1 } } });
    g.materials.push({ name: id, doubleSided: masked, ...(masked && { alphaMode: "MASK", alphaCutoff: .5 }),
      pbrMetallicRoughness: { baseColorTexture: { index: g.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 1 } });
    const count = attributes.POSITION.length;
    const primitive = { material: g.materials.length - 1, indices: accessor(count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), "SCALAR", 34963),
      attributes: { POSITION: accessor(new Float32Array(attributes.POSITION.flat().map(v => v / 100)), "VEC3", 34962, true),
        NORMAL: accessor(new Float32Array(attributes.NORMAL.flat()), "VEC3", 34962), TEXCOORD_0: accessor(new Float32Array(attributes.TEXCOORD_0.flatMap(row => row.slice(0, 2))), "VEC2", 34962) } };
    if (skel) {
      const joints = new Uint16Array(count * 4), values = new Float32Array(count * 4), used = new Uint8Array(count);
      for (const [vertex, bone, weight] of weights) if (used[vertex] < 4 && weight > 0) { joints[vertex * 4 + used[vertex]] = index[bone]; values[vertex * 4 + used[vertex]++] = weight; }
      for (let v = 0; v < count; v++) {
        const total = values[v * 4] + values[v * 4 + 1] + values[v * 4 + 2] + values[v * 4 + 3];
        if (!total) values[v * 4] = 1; else for (let i = 0; i < 4; i++) values[v * 4 + i] /= total;
      }
      primitive.attributes.JOINTS_0 = accessor(joints, "VEC4", 34962); primitive.attributes.WEIGHTS_0 = accessor(values, "VEC4", 34962);
    }
    g.meshes[0].primitives.push(primitive);
  }
  if (!skel) g.scenes[0].nodes.push(g.nodes.push({ name: id, mesh: 0 }) - 1);
  else {
    const parent = Object.fromEntries(skel.parents.map(([child, above]) => [index[child], index[above]])), worlds = [];
    const world = i => worlds[i] ??= (() => {
      const bone = skel.bones[i], local = new THREE.Matrix4().compose(new THREE.Vector3(...bone.position.map(v => v / 100)), new THREE.Quaternion(...bone.rotation_xyzw).normalize(), new THREE.Vector3(...bone.scale));
      return i in parent ? world(parent[i]).clone().multiply(local) : local;
    })();
    skel.bones.forEach((bone, i) => g.nodes.push({ name: "bone" + i, translation: bone.position.map(v => v / 100), rotation: new THREE.Quaternion(...bone.rotation_xyzw).normalize().toArray(), scale: bone.scale }));
    skel.bones.forEach((_, i) => { if (i in parent) (g.nodes[parent[i]].children ??= []).push(i); else g.scenes[0].nodes.push(i); });
    g.skins = [{ joints: skel.bones.map((_, i) => i), inverseBindMatrices: accessor(new Float32Array(skel.bones.flatMap((_, i) => world(i).clone().invert().elements)), "MAT4") }];
    g.scenes[0].nodes.push(g.nodes.push({ name: id, mesh: 0, skin: 0 }) - 1);
    g.animations = [];
    for (const clip of skel.clips) {
      const name = CLIPS[clip.name]; if (!name) continue;
      const animation = { name, samplers: [], channels: [] };
      const add = (node, path, input, output) => { animation.samplers.push({ input, output, interpolation: "LINEAR" }); animation.channels.push({ sampler: animation.samplers.length - 1, target: { node, path } }); };
      for (const { bone: handle, keys } of clip.tracks) {
        const i = index[handle], bone = skel.bones[i], time = accessor(new Float32Array(keys.map(key => key.time)), "SCALAR", undefined, true); let last;
        add(i, "translation", time, accessor(new Float32Array(keys.flatMap(key => key.translation.map((v, a) => (bone.position[a] + v) / 100))), "VEC3"));
        add(i, "rotation", time, accessor(new Float32Array(keys.flatMap(key => {
          let q = multiply(bone.rotation_xyzw, key.rotation_xyzw); const size = Math.hypot(...q); q = q.map(v => v / size);
          if (last && q.reduce((sum, v, a) => sum + v * last[a], 0) < 0) q = q.map(v => -v);
          return last = q;
        })), "VEC4"));
        if (keys.some(key => key.scale.some(v => Math.abs(v - 1) > 1e-3))) add(i, "scale", time, accessor(new Float32Array(keys.flatMap(key => key.scale.map((v, a) => v * bone.scale[a]))), "VEC3"));
      }
      if (animation.channels.length) g.animations.push(animation);
    }
  }
  if (length % 4) { const pad = 4 - length % 4; parts.push(Buffer.alloc(pad)); length += pad; }
  g.buffers = [{ byteLength: length }];
  let json = Buffer.from(JSON.stringify(g)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const head = Buffer.alloc(20); head.write("glTF"); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + length, 8); head.writeUInt32LE(json.length, 12); head.write("JSON", 16);
  const bin = Buffer.alloc(8); bin.writeUInt32LE(length, 0); bin.write("BIN\0", 4, "latin1");
  fs.writeFileSync(OUT + id + ".glb", Buffer.concat([head, json, bin, ...parts]));
  console.log(id, ((28 + json.length + length) / 1024).toFixed(0) + " KB", g.animations?.map(a => a.name).join(",") ?? "");
}
fs.mkdirSync(OUT, { recursive: true });
(async () => { for (const [id, source] of Object.entries(ACTORS)) await convert(id, source); })();
