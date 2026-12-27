import * as THREE from "three";

// Plays the particle systems of the original battlefield, listed in environment/effects.json. Source lengths are centimetres.

type Triple = [number, number, number];
type Numbers = Record<string, number | undefined>;
type Fading = Numbers & Record<`colour${number}`, Triple | undefined>;
type Scaling = Numbers & { uniform_size?: string; use_interpolated_scale?: string } & Record<`scale${number}`, Triple | undefined>;
type System = {
  tex: string; quota: number; blend: "add" | string; gain: number; slices?: number; stacks?: number; repeat_times?: number; billboard_type?: string;
  particle_width?: number; particle_height?: number; mesh?: { pos: number[]; uv: number[]; idx: number[] };
  emitters: (Numbers & { kind: string; direction?: Triple; position?: Triple })[];
  affectors: {
    ColourFading?: Fading; ScaleInterpolator?: Scaling; Rotator?: Numbers; MeshRotator?: Numbers;
    Movement?: { acceleration?: Triple; randomness_min?: Triple; randomness_max: Triple; start_velocity_min?: Triple; start_velocity_max: Triple };
    Revolution?: { rotation_axis: Triple; rotation_speed: number; radius_increment?: number };
  };
};
type EffectData = { systems: Record<string, System>; instances: { s: string; p: Triple; q: [number, number, number, number] }[] };
type Stage = { t: number; v: Triple };
type Particle = { pos: THREE.Vector3; v: THREE.Vector3; w: number; h: number; age: number; life: number; a: number; spin: number; b: number; tilt: number };

const RADIANS = Math.PI / 180;
const PREWARM_STEPS = 120;
const between = (from: number, to: number) => from + Math.random() * (to - from);
const vector = (value: Triple | undefined, fallback: Triple = [0, 0, 0]) => new THREE.Vector3(...(value ?? fallback));

function stages(source: Numbers & Record<string, unknown>, name: string, first: Triple, rest: Triple): Stage[] {
  return Array.from({ length: 6 }, (_, index) => ({ t: (source[`time${index}`] as number | undefined) ?? (index ? 1 : 0),
    v: (source[name + index] as Triple | undefined) ?? (index ? rest : first) }));
}

function sample(list: readonly Stage[], t: number, out: Triple) {
  for (let index = 0; index < list.length - 1; index++) {
    const from = list[index], to = list[index + 1];
    if (from.t > t || t >= to.t) continue;
    const share = (t - from.t) / (to.t - from.t);
    for (let axis = 0; axis < 3; axis++) out[axis] = from.v[axis] * (1 - share) + to.v[axis] * share;
    return;
  }
  const { v } = t < list[0].t ? list[0] : list.find(stage => stage.t >= 1) ?? list[list.length - 1];
  [out[0], out[1], out[2]] = v;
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
const FRAGMENT = "uniform sampler2D map;uniform float gain;varying vec2 vUv;varying vec3 vTint;void main(){gl_FragColor=vec4(min(texture2D(map,vUv).rgb*vTint*gain,1.),1.);}";

function buildSystem(scene: THREE.Object3D, name: string, data: System, places: EffectData["instances"], map: THREE.Texture) {
  const [emitter] = data.emitters, { affectors } = data, most = data.quota * places.length;
  const geometry = new THREE.InstancedBufferGeometry();
  if (data.mesh) {
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(data.mesh.pos, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(data.mesh.uv, 2));
    geometry.setIndex(data.mesh.idx);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
  } else {
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-.5, .5, 0, .5, .5, 0, -.5, -.5, 0, .5, -.5, 0], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
  }
  const attribute = (key: string, width: number) => {
    const made = new THREE.InstancedBufferAttribute(new Float32Array(most * width), width);
    made.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(key, made);
    return made;
  };
  const slots = { pose: attribute("pose", 4), centre: attribute("centre", 3), size: attribute("size", 2), tint: attribute("tint", 3) };
  const added = data.blend === "add";
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: data.mesh ? { SOLID: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { map: { value: map }, gain: { value: data.gain }, slices: { value: data.slices ?? 1 },
      mode: { value: data.billboard_type === "oriented_common" ? 1 : data.billboard_type === "perpendicular_common" ? 2 : 0 } },
    blending: THREE.CustomBlending, blendSrc: added ? THREE.OneFactor : THREE.ZeroFactor, blendDst: added ? THREE.OneFactor : THREE.OneMinusSrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = added ? 6 : 5;
  mesh.name = "Effect " + name;
  scene.add(mesh);
  const direction = vector(emitter.direction, [0, 1, 0]).normalize();
  const up = direction.clone().cross(new THREE.Vector3(1, 0, 0));
  if (up.lengthSq() < 1e-6) up.copy(direction).cross(new THREE.Vector3(0, 1, 0));
  up.normalize();
  const { ColourFading: fading = {}, ScaleInterpolator: scaling } = affectors;
  return { data, emitter, affectors, geometry, slots, direction, up, left: up.clone().cross(direction), fading, scaling, added,
    colours: stages(fading, "colour", [0, 0, 0], [0, 0, 0]), scales: scaling && stages(scaling, "scale", [1, 1, 1], [1, 1, 1]),
    places: places.map(({ p, q: [w, x, y, z] }) => ({ point: vector(p), turn: new THREE.Quaternion(x, y, z, w).normalize(), due: Math.random(), live: [] as Particle[] })) };
}
type Built = ReturnType<typeof buildSystem>;

function emit({ data, emitter, affectors: { Movement: movement, Rotator: rotator, MeshRotator: turner }, scaling, direction, up, left }: Built,
  place: Built["places"][number]): Particle {
  const pos = vector(emitter.position);
  const [width, height, depth] = [emitter.width ?? 100, emitter.height ?? 100, emitter.depth ?? 100].map(size => size / 2);
  if (emitter.kind === "Box") {
    pos.addScaledVector(left, between(-width, width)).addScaledVector(up, between(-height, height)).addScaledVector(direction, between(-depth, depth));
  } else if (emitter.kind === "Ring") {
    const angle = between(0, Math.PI * 2), reach = between(emitter.inner_width ?? .5, 1);
    pos.addScaledVector(left, Math.cos(angle) * width * reach).addScaledVector(up, Math.sin(angle) * height * reach).addScaledVector(direction, between(-depth, depth));
  }
  const v = direction.clone(), cone = (emitter.angle ?? 0) * RADIANS;
  if (cone) v.applyAxisAngle(up, between(0, cone)).applyAxisAngle(direction, between(0, Math.PI * 2));
  v.multiplyScalar(between(emitter.velocity_min ?? emitter.velocity ?? 1, emitter.velocity_max ?? emitter.velocity ?? 1)).applyQuaternion(place.turn);
  if (movement?.start_velocity_min) {
    const [x, y, z] = movement.start_velocity_min.map((from, axis) => between(from, movement.start_velocity_max[axis]));
    v.set(x, y, z);
  }
  pos.applyQuaternion(place.turn).divideScalar(100).add(place.point);
  const base = data.mesh ? 1 : 100, unit = data.mesh ? 1 : 100;
  const w = scaling ? between(scaling.width_range_start ?? base, scaling.width_range_end ?? base) : data.particle_width ?? base;
  const h = !scaling ? data.particle_height ?? base
    : scaling.uniform_size === "false" ? between(scaling.height_range_start ?? base, scaling.height_range_end ?? base) : w;
  return { pos, v: v.divideScalar(100), w: w / unit, h: h / unit, age: 0,
    life: between(emitter.time_to_live_min ?? emitter.time_to_live ?? 5, emitter.time_to_live_max ?? emitter.time_to_live ?? 5),
    a: between(rotator?.rotation_range_start ?? 0, rotator?.rotation_range_end ?? 0) * RADIANS,
    spin: between(rotator?.rotation_speed_range_start ?? turner?.yaw_rotation_speed_range_start ?? 0,
      rotator?.rotation_speed_range_end ?? turner?.yaw_rotation_speed_range_end ?? 0) * RADIANS,
    b: 0, tilt: between(turner?.pitch_rotation_speed_range_start ?? 0, 0) * RADIANS };
}

export async function createTongLieuEffects(scene: THREE.Object3D, base: string, signal: AbortSignal) {
  const response = await fetch(base + "effects.json", { signal });
  if (!response.ok) throw new Error("Không tải được hiệu ứng chiến trường.");
  const data = await response.json() as EffectData;
  const loader = new THREE.TextureLoader();
  const systems = await Promise.all(Object.entries(data.systems).map(async ([name, system]) => {
    const map = await loader.loadAsync(base + encodeURIComponent(system.tex).replaceAll("%", "") + ".webp");
    map.flipY = false;
    map.colorSpace = THREE.NoColorSpace;
    return { name, system, map };
  }));
  signal.throwIfAborted();
  const built = systems.map(({ name, system, map }) => buildSystem(scene, name, system, data.instances.filter(({ s }) => s === name), map));
  const colour: Triple = [0, 0, 0], scale: Triple = [1, 1, 1], axis = new THREE.Vector3(), offset = new THREE.Vector3();

  function simulate(delta: number) {
    for (const system of built) {
      const { data: { quota }, emitter, affectors: { Movement: movement, Revolution: revolution } } = system;
      for (const place of system.places) {
        place.due += delta * (emitter.emission_rate ?? 10);
        for (; place.due >= 1; place.due--) if (place.live.length < quota) place.live.push(emit(system, place));
        for (const particle of place.live) {
          particle.age += delta;
          particle.a += particle.spin * delta;
          particle.b += particle.tilt * delta;
          if (movement?.acceleration) particle.v.addScaledVector(offset.set(...movement.acceleration), delta / 100);
          if (movement?.randomness_min) {
            const [x, y, z] = movement.randomness_min.map((from, index) => between(from, movement.randomness_max[index]));
            particle.v.addScaledVector(offset.set(x, y, z), delta / 100);
          }
          particle.pos.addScaledVector(particle.v, delta);
          if (!revolution) continue;
          axis.set(...revolution.rotation_axis).applyQuaternion(place.turn);
          offset.copy(particle.pos).sub(place.point).applyAxisAngle(axis, revolution.rotation_speed * RADIANS * delta);
          const reach = offset.length();
          if (reach) offset.multiplyScalar(1 + (revolution.radius_increment ?? 0) / 100 * delta / reach);
          particle.pos.copy(place.point).add(offset);
        }
        place.live = place.live.filter(particle => particle.age < particle.life);
      }
    }
  }
  for (let step = 0; step < PREWARM_STEPS; step++) simulate(0.1);

  return {
    update(delta: number, camera: THREE.Camera) {
      simulate(Math.min(delta, 0.1));
      for (const { data: system, places, added, fading, colours, scaling, scales, slots, geometry } of built) {
        const live = places.flatMap(place => place.live);
        if (!added) live.sort((left, right) => right.pos.distanceToSquared(camera.position) - left.pos.distanceToSquared(camera.position));
        const repeats = fading.repeat_times ?? 1, opacity = fading.opacity ?? 1, frames = (system.slices ?? 1) * (system.stacks ?? 1);
        live.forEach((particle, index) => {
          const age = particle.age / particle.life;
          sample(colours, repeats === 1 ? age : age * repeats % 1, colour);
          if (scales && scaling?.use_interpolated_scale !== "false") sample(scales, age, scale);
          else scale[0] = scale[1] = 1;
          slots.centre.setXYZ(index, particle.pos.x, particle.pos.y, particle.pos.z);
          slots.size.setXY(index, particle.w * scale[0], particle.h * scale[1]);
          slots.tint.setXYZ(index, colour[0] * opacity, colour[1] * opacity, colour[2] * opacity);
          slots.pose.setXYZW(index, particle.a, frames > 1 ? Math.floor(age * (system.repeat_times ?? 1) * frames) % frames : 0, particle.b, 0);
        });
        geometry.instanceCount = live.length;
        for (const slot of Object.values(slots)) slot.needsUpdate = true;
      }
    },
    dispose() { for (const { map } of systems) map.dispose(); },
  };
}
