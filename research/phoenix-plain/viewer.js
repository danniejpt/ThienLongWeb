import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createEffects } from "./effects.js";
// The original client lights in gamma space, so colour management stays off.
T.ColorManagement.enabled = false;
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.outputColorSpace = T.LinearSRGBColorSpace;
document.body.prepend(r.domElement);
const s = new T.Scene(), c = new T.PerspectiveCamera(45, 1, .3, 1500), o = new OrbitControls(c, r.domElement);
const status = document.getElementById("s"), bar = document.getElementById("b");
const V = {
  "Bệ cờ giữa thành": [[30, 20, 34], [2, 3, 1]], "Cổng thành chính": [[18, 14, -134], [2, 6, -97]],
  "Trụ Tây Bắc (gió)": [[-42, 20, -44], [-68, 3, -70]], "Trụ Đông Bắc (nước)": [[43, 20, -44], [69, 3, -70]],
  "Trụ Tây Nam (sấm)": [[-43, 20, 43], [-69, 3, 69]], "Trụ Đông Nam (lửa)": [[44, 20, 44], [70, 3, 70]],
  "Phố trong thành": [[4, 14, -30], [2, 3, -75]], "Điểm hồi sinh": [[-104, 22, 78], [-130, 6, 102]],
  "Toàn cảnh": [[0, 150, 215], [0, 0, 10], 1], "Từ trên xuống": [[0, 390, .1], [0, 0, 0], 1],
};
let fog;
window.go = n => { const [p, t, far] = V[n]; c.position.set(...p); o.target.set(...t); s.fog = far ? null : fog; o.update(); };
const button = (n, f) => { const b = document.createElement("button"); b.textContent = n; b.onclick = f; bar.append(b); };
for (const n in V) button(n, () => go(n));
button("Bật/tắt sương", () => { s.fog = s.fog ? null : fog; });
const fit = () => { r.setSize(innerWidth, innerHeight); c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); };
addEventListener("resize", fit); fit();
const fx = await (await fetch("effects.json")).json(), rgb = v => new T.Color(...v);
fog = new T.Fog(rgb(fx.env["fog.colour"]), fx.env["fog.linear start"] / 100, fx.env["fog.linear end"] / 100);
s.background = rgb(fx.env.background ?? fx.env["fog.colour"]);
s.add(new T.AmbientLight(rgb(fx.env.ambient), Math.PI));
for (const l of fx.lights) {
  if (l.direction) { const d = new T.DirectionalLight(rgb(l.diffuse), Math.PI); d.position.set(...l.direction.map(v => -v * 100)); s.add(d); }
  else { const p = new T.PointLight(rgb(l.diffuse), Math.PI, l.range / 100, 0); p.position.set(...l.position.map(v => v / 100)); s.add(p); }
}
const clamp = m => { m.onBeforeCompile = p => { p.fragmentShader = p.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = min(outgoingLight, diffuseColor.rgb);\n#include <opaque_fragment>"); }; return m; };
const g = await new GLTFLoader().loadAsync("phoenix-plain.glb"), made = new Map();
const loader = new T.TextureLoader();
const waves = await Promise.all(Array.from({ length: 28 }, (_, i) => loader.loadAsync(`water/${i}.jpg`)));
for (const w of waves) { w.flipY = false; w.wrapS = w.wrapT = T.RepeatWrapping; }
const water = new T.MeshBasicMaterial({ map: waves[0], vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
g.scene.updateMatrixWorld(true);
// The same model stands in many places, so each one is drawn once per piece.
const groups = new Map();
g.scene.traverse(m => {
  if (!m.isMesh) return;
  const key = m.geometry.uuid, list = groups.get(key) ?? [];
  list.push(m); groups.set(key, list);
});
for (const list of groups.values()) {
  const { geometry, material: a } = list[0];
  if (a.name === "Water") { for (const m of list) { s.add(new T.Mesh(geometry, water)); } continue; }
  if (!made.has(a)) {
    a.map.colorSpace = T.NoColorSpace; a.map.anisotropy = 8; a.map.needsUpdate = true;
    const q = { map: a.map, side: a.side, alphaTest: a.alphaTest, name: a.name };
    made.set(a, a.isMeshBasicMaterial ? new T.MeshBasicMaterial(q) : clamp(new T.MeshLambertMaterial(q)));
  }
  const all = new T.InstancedMesh(geometry, made.get(a), list.length);
  list.forEach((m, i) => all.setMatrixAt(i, m.matrixWorld));
  all.computeBoundingSphere(); all.name = list[0].name; s.add(all);
}
const effects = await createEffects(s, fx);
go("Bệ cờ giữa thành");
const clock = new T.Clock();
let time = 0;
window.step = d => { time += d; water.map = waves[Math.floor(time * 14) % 28]; effects.update(d, c); o.update(); r.render(s, c); };
r.setAnimationLoop(() => step(Math.min(.05, clock.getDelta())));
Object.assign(window, { S: s, R: r, C: c, effects, ready: 1 });
status.textContent = "Kéo chuột để xoay, lăn để phóng to, chuột phải để dời";
