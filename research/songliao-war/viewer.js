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
  "Đài tướng Liêu": [[0, 15, -88], [0, 3, -125]], "Trại Liêu": [[-112, 17, -62], [-138, 2, -92]], "Cổng Liêu": [[22, 13, -38], [0, 2, -62]],
  "Cầu giữa": [[30, 17, 26], [0, 0, 0]], "Đài soái Tống": [[0, 15, 100], [0, 5, 140]], "Trại Tống": [[112, 17, 46], [142, 2, 78]],
  "Toàn cảnh": [[0, 150, 210], [0, 0, 10], 1], "Từ trên xuống": [[0, 390, .1], [0, 0, 0], 1],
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
s.background = rgb(fx.env.background);
s.add(new T.AmbientLight(rgb(fx.env.ambient), Math.PI));
for (const l of fx.lights) {
  if (l.direction) { const d = new T.DirectionalLight(rgb(l.diffuse), Math.PI); d.position.set(...l.direction.map(v => -v * 100)); s.add(d); }
  else { const p = new T.PointLight(rgb(l.diffuse), Math.PI, l.range / 100, 0); p.position.set(...l.position.map(v => v / 100)); s.add(p); }
}
const clamp = m => { m.onBeforeCompile = p => { p.fragmentShader = p.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = min(outgoingLight, diffuseColor.rgb);\n#include <opaque_fragment>"); }; return m; };
const g = await new GLTFLoader().loadAsync("songliao-war.glb"), made = new Map();
g.scene.traverse(m => {
  if (!m.isMesh) return;
  const a = m.material;
  if (!made.has(a)) {
    a.map.colorSpace = T.NoColorSpace; a.map.anisotropy = 8; a.map.needsUpdate = true;
    const q = { map: a.map, side: a.side, alphaTest: a.alphaTest, name: a.name };
    made.set(a, a.isMeshBasicMaterial ? new T.MeshBasicMaterial(q) : clamp(new T.MeshLambertMaterial(q)));
  }
  m.material = made.get(a);
  if (m.isSkinnedMesh) m.frustumCulled = false;
});
s.add(g.scene);
const mixer = new T.AnimationMixer(g.scene);
for (const a of g.animations) mixer.clipAction(a).play();
const effects = await createEffects(s, fx);
go("Đài tướng Liêu");
const clock = new T.Clock();
window.step = d => { mixer.update(d); effects.update(d, c); o.update(); r.render(s, c); };
r.setAnimationLoop(() => step(Math.min(.05, clock.getDelta())));
Object.assign(window, { S: s, R: r, C: c, effects, animations: g.animations.length, ready: 1 });
status.textContent = "Kéo chuột để xoay, lăn để phóng to, chuột phải để dời";
