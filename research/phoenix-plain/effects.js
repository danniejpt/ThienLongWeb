import * as T from "three";
// Runs the particle systems listed in effects.json. Source lengths are centimetres.
const rand = (a, b) => a + Math.random() * (b - a);
const vec = (v, d = [0, 0, 0]) => new T.Vector3(...(v ?? d));
function stages(p, name, count, first, rest) {
  return Array.from({ length: count }, (_, i) => ({ t: p[`time${i}`] ?? (i ? 1 : 0), v: p[`${name}${i}`] ?? (i ? rest : first) }));
}
function sample(k, t, out) {
  for (let i = 0; i < k.length - 1; i++) if (k[i].t <= t && t < k[i + 1].t) {
    const f = (t - k[i].t) / (k[i + 1].t - k[i].t);
    for (let a = 0; a < 3; a++) out[a] = k[i].v[a] * (1 - f) + k[i + 1].v[a] * f;
    return out;
  }
  const v = t < k[0].t ? k[0].v : (k.find(e => e.t >= 1) ?? k[k.length - 1]).v;
  out[0] = v[0]; out[1] = v[1]; out[2] = v[2];
  return out;
}
const VERTEX = `attribute vec4 pose;attribute vec3 centre;attribute vec2 size;attribute vec3 tint;varying vec2 vUv;varying vec3 vTint;uniform int mode;uniform float slices;
void main(){vTint=tint;vUv=vec2((uv.x+floor(pose.y))/slices,uv.y);vec3 p;
#ifdef SOLID
vec3 q=position*vec3(size.x,size.y,size.x);float a=pose.x,b=pose.z;q=vec3(q.x*cos(a)+q.z*sin(a),q.y,q.z*cos(a)-q.x*sin(a));q=vec3(q.x,q.y*cos(b)-q.z*sin(b),q.y*sin(b)+q.z*cos(b));p=centre+q;
#else
float a=pose.x;vec2 c=position.xy*size;c=vec2(c.x*cos(a)-c.y*sin(a),c.x*sin(a)+c.y*cos(a));vec3 x=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
if(mode==1){x=normalize(vec3(x.x,0.,x.z));y=vec3(0.,1.,0.);}if(mode==2){x=vec3(1.,0.,0.);y=vec3(0.,1.,0.);}
p=centre+x*c.x+y*c.y;
#endif
gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FRAGMENT = `uniform sampler2D map;uniform float gain;varying vec2 vUv;varying vec3 vTint;void main(){gl_FragColor=vec4(min(texture2D(map,vUv).rgb*vTint*gain,1.),1.);}`;

export async function createEffects(scene, data) {
  const loader = new T.TextureLoader(), systems = [];
  for (const [name, d] of Object.entries(data.systems)) {
    const places = data.instances.filter(i => i.s === name), e = d.emitters[0], A = d.affectors, max = d.quota * places.length;
    const map = await loader.loadAsync(`fx/${encodeURIComponent(d.tex)}.png`);
    map.flipY = false; map.colorSpace = T.NoColorSpace;
    const g = new T.InstancedBufferGeometry();
    if (d.mesh) { g.setAttribute("position", new T.Float32BufferAttribute(d.mesh.pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(d.mesh.uv, 2)); g.setIndex(d.mesh.idx); map.wrapS = map.wrapT = T.RepeatWrapping; }
    else { g.setAttribute("position", new T.Float32BufferAttribute([-.5, .5, 0, .5, .5, 0, -.5, -.5, 0, .5, -.5, 0], 3)); g.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); }
    const attr = (n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(max * k), k); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    const at = { pose: attr("pose", 4), centre: attr("centre", 3), size: attr("size", 2), tint: attr("tint", 3) };
    const material = new T.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: d.mesh ? { SOLID: 1 } : {}, transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { map: { value: map }, gain: { value: d.gain }, slices: { value: d.slices ?? 1 }, mode: { value: d.billboard_type === "oriented_common" ? 1 : d.billboard_type === "perpendicular_common" ? 2 : 0 } },
      blending: T.CustomBlending, blendSrc: d.blend === "add" ? T.OneFactor : T.ZeroFactor, blendDst: d.blend === "add" ? T.OneFactor : T.OneMinusSrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    });
    const mesh = new T.Mesh(g, material); mesh.frustumCulled = false; mesh.renderOrder = d.blend === "add" ? 6 : 5; mesh.name = name; scene.add(mesh);
    const F = A.ColourFading ?? {}, S = A.ScaleInterpolator, M = A.Movement, R = A.Rotator, W = A.MeshRotator;
    const dir = vec(e.direction, [0, 1, 0]).normalize(); let up = dir.clone().cross(new T.Vector3(1, 0, 0)); if (up.lengthSq() < 1e-6) up = dir.clone().cross(new T.Vector3(0, 1, 0)); up.normalize();
    systems.push({ d, e, at, g, F, S, M, R, W, V: A.Revolution, dir, up, left: up.clone().cross(dir), colours: stages(F, "colour", 6, [0, 0, 0], [0, 0, 0]), scales: S && stages(S, "scale", 6, [1, 1, 1], [1, 1, 1]),
      places: places.map(p => ({ p: vec(p.p), q: new T.Quaternion(p.q[1], p.q[2], p.q[3], p.q[0]).normalize(), due: Math.random(), live: [] })) });
  }
  const spawn = (y, h) => {
    const { d, e, S, M, R, W } = y, pos = vec(e.position), size = [e.width ?? 100, e.height ?? 100, e.depth ?? 100].map(v => v / 2);
    if (e.kind === "Box") pos.addScaledVector(y.left, rand(-size[0], size[0])).addScaledVector(y.up, rand(-size[1], size[1])).addScaledVector(y.dir, rand(-size[2], size[2]));
    if (e.kind === "Ring") { const a = rand(0, Math.PI * 2), k = rand(e.inner_width ?? .5, 1); pos.addScaledVector(y.left, Math.cos(a) * size[0] * k).addScaledVector(y.up, Math.sin(a) * size[1] * k).addScaledVector(y.dir, rand(-size[2], size[2])); }
    const v = y.dir.clone(), cone = (e.angle ?? 0) * Math.PI / 180;
    if (cone) v.applyAxisAngle(y.up, rand(0, cone)).applyAxisAngle(y.dir, rand(0, Math.PI * 2));
    v.multiplyScalar(rand(e.velocity_min ?? e.velocity ?? 1, e.velocity_max ?? e.velocity ?? 1)).applyQuaternion(h.q);
    if (M?.start_velocity_min) v.set(...M.start_velocity_min.map((a, i) => rand(a, M.start_velocity_max[i])));
    pos.applyQuaternion(h.q).divideScalar(100).add(h.p);
    const base = d.mesh ? 1 : 100, w = S ? rand(S.width_range_start ?? base, S.width_range_end ?? base) : d.particle_width ?? base;
    const tall = S && S.uniform_size === "false" ? rand(S.height_range_start ?? base, S.height_range_end ?? base) : S ? w : d.particle_height ?? base, unit = d.mesh ? 1 : 100;
    const life = rand(e.time_to_live_min ?? e.time_to_live ?? 5, e.time_to_live_max ?? e.time_to_live ?? 5), rad = Math.PI / 180;
    return { pos, v: v.divideScalar(100), w: w / unit, h: tall / unit, age: 0, life, a: rand(R?.rotation_range_start ?? 0, R?.rotation_range_end ?? 0) * rad, spin: rand(R?.rotation_speed_range_start ?? W?.yaw_rotation_speed_range_start ?? 0, R?.rotation_speed_range_end ?? W?.yaw_rotation_speed_range_end ?? 0) * rad, b: 0, tilt: rand(W?.pitch_rotation_speed_range_start ?? 0, 0) * rad };
  };
  const colour = [0, 0, 0], scale = [1, 1, 1], axis = new T.Vector3(), offset = new T.Vector3();
  const simulate = dt => {
    for (const y of systems) for (const h of y.places) {
      h.due += dt * (y.e.emission_rate ?? 10);
      while (h.due >= 1) { h.due--; if (h.live.length < y.d.quota) { const n = spawn(y, h); h.live.push(n); } }
      for (const n of h.live) {
        n.age += dt; n.a += n.spin * dt; n.b += n.tilt * dt;
        const a = y.M?.acceleration, k = y.M?.randomness_min;
        if (a) n.v.add(offset.set(...a).multiplyScalar(dt / 100));
        if (k) n.v.add(offset.set(...k.map((v, i) => rand(v, y.M.randomness_max[i]))).multiplyScalar(dt / 100));
        n.pos.addScaledVector(n.v, dt);
        if (y.V) { axis.set(...y.V.rotation_axis).applyQuaternion(h.q); offset.copy(n.pos).sub(h.p).applyAxisAngle(axis, y.V.rotation_speed * Math.PI / 180 * dt); const l = offset.length(); if (l) offset.multiplyScalar(1 + (y.V.radius_increment ?? 0) / 100 * dt / l); n.pos.copy(h.p).add(offset); }
      }
      h.live = h.live.filter(n => n.age < n.life);
    }
  };
  for (let i = 0; i < 160; i++) simulate(.1);
  return {
    systems,
    update(dt, camera) {
      simulate(dt);
      for (const y of systems) {
        let i = 0;
        const all = y.places.flatMap(h => h.live);
        if (y.d.blend !== "add") all.sort((a, b) => b.pos.distanceToSquared(camera.position) - a.pos.distanceToSquared(camera.position));
        for (const n of all) {
          const age = n.age / n.life, rep = y.F.repeat_times ?? 1, o = y.F.opacity ?? 1;
          sample(y.colours, rep === 1 ? age : age * rep % 1, colour);
          if (y.S && y.S.use_interpolated_scale !== "false") sample(y.scales, age, scale); else scale[0] = scale[1] = 1;
          y.at.centre.setXYZ(i, n.pos.x, n.pos.y, n.pos.z); y.at.size.setXY(i, n.w * scale[0], n.h * scale[1]);
          y.at.tint.setXYZ(i, colour[0] * o, colour[1] * o, colour[2] * o);
          const frames = (y.d.slices ?? 1) * (y.d.stacks ?? 1);
          y.at.pose.setXYZW(i, n.a, frames > 1 ? Math.floor(age * (y.d.repeat_times ?? 1) * frames) % frames : 0, n.b, 0); i++;
        }
        y.g.instanceCount = i;
        for (const a of Object.values(y.at)) a.needsUpdate = true;
      }
    },
  };
}
