import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { applyParticleDissolve, type NativeParticleDissolve } from "./mount-particle-dissolve";
import { createNativeParticleOrbit, type NativeRevoluMove, type NativeRevolution } from "./mount-particle-motion";

const NATIVE_PARTICLE_UNIT = 0.01;
const NATIVE_PARTICLE_STEP = 0.033;
type Axes = [number, number, number];
export type ParticleClipClock = { phase: string; time: number };
type Options = { brightness?: number; size?: number; transparentBackdrop?: boolean;
  loadSharedTexture?: (index: number) => Promise<THREE.Texture> };
type Billboard = {
  mode: "oriented_common" | "oriented_self" | "perpendicular_common";
  direction: Axes;
  up: Axes;
  center: [number, number];
};
type Scroll = { mask: number; scale: [number, number]; offset: [number, number]; speed: [number, number] };
type Atlas = { rows: number; columns: number; repeat: number };
type CloudBlend = "screen" | "color-x2";
type Movement = {
  useStartVelocity: boolean;
  startVelocityMin: Axes;
  startVelocityMax: Axes;
  randomnessMin: Axes;
  randomnessMax: Axes;
};
type Particle = [
  x: number, y: number, z: number, vx: number, vy: number, vz: number, lifetime: number, offset: number,
  rotation: number, spin?: { start: Axes; speed: Axes },
];
type Layer = {
  anchor: string;
  phase: string;
  delay: number;
  duration: number;
  texture: number;
  mesh?: string;
  size: [number, number];
  colors: number[][];
  sizes: number[][];
  alpha: number;
  additive: boolean;
  particles: Particle[];
  source?: string;
  render?: {
    position: Axes;
    rotation: [number, number, number, number];
    meshRotation?: [number, number, number, number];
    meshDepth?: number;
    acceleration?: Axes;
    accelerationAfterOrbit?: boolean;
    localSpace?: boolean;
    revolution?: NativeRevolution;
    revoluMove?: NativeRevoluMove;
    movement?: Movement;
    speedRelativeSizeFactor?: number;
    emissionPeriod?: number;
    cloudBlend?: CloudBlend;
    darken: boolean;
    screen?: boolean;
    billboard?: Billboard;
    scroll?: Scroll;
    atlas?: Atlas;
    dissolve?: NativeParticleDissolve;
    colorRepeat?: number;
    uvRotation?: boolean;
  };
};
type ParticleNode = {
  object: THREE.Object3D;
  material: THREE.SpriteMaterial | THREE.MeshBasicMaterial;
  orient?: (roll: number, velocity?: THREE.Vector3) => boolean;
  invalidBasis?: true;
  motion?: { cycle: number; position: THREE.Vector3; velocity: THREE.Vector3 };
  dissolveThreshold?: { value: number };
};
type WorldEmitter = {
  anchor: THREE.Object3D;
  local: THREE.Matrix4;
  matrix: THREE.Matrix4;
  origin: THREE.Vector3;
  orientation: THREE.Quaternion;
  scale: THREE.Vector3;
};
type ParticleLayer = {
  source: Layer;
  group: THREE.Group;
  nodes: ParticleNode[];
  plane?: THREE.PlaneGeometry;
  world?: WorldEmitter;
  orbit?: ReturnType<typeof createNativeParticleOrbit>;
  kinetic: boolean;
  elapsed?: number;
};
type DeferredPhase = { pending: Layer[]; layers: ParticleLayer[] };

function sample(keys: number[][], t: number, axis: number, fallback: number) {
  if (keys.length === 0) return fallback;
  const next = keys.findIndex(key => key[0] > t);
  if (next < 0) return keys.at(-1)?.[axis] ?? fallback;
  const after = keys[next];
  const before = keys[next - 1];
  if (!before) return after[axis] ?? fallback;
  return THREE.MathUtils.lerp(before[axis] ?? fallback, after[axis] ?? fallback,
    (t - before[0]) / (after[0] - before[0]));
}

function createBladeBillboard(
  plane: THREE.PlaneGeometry, material: THREE.MeshBasicMaterial, billboard: Billboard, particle: Particle, kinetic: boolean,
): ParticleNode {
  const object = new THREE.Mesh(plane, material);
  const axis = new THREE.Vector3(...billboard.direction).normalize();
  const right = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const frame = new THREE.Matrix4();
  const localRoll = new THREE.Quaternion();
  const forward = new THREE.Vector3(0, 0, 1);
  const xAxis = new THREE.Vector3(1, 0, 0);
  let angle = 0;
  function face(up: THREE.Vector3) {
    right.normalize();
    frame.makeBasis(right, up, normal.crossVectors(right, up));
    // The authored vertex rotation is clockwise when looking at the billboard.
    object.quaternion.setFromRotationMatrix(frame).multiply(localRoll.setFromAxisAngle(forward, -angle));
  }

  if (billboard.mode === "perpendicular_common") {
    const up = new THREE.Vector3(...billboard.up);
    right.crossVectors(up, axis).normalize();
    if (right.lengthSq() === 0) return { object, material, invalidBasis: true };
    up.crossVectors(axis, right);
    return { object, material, orient(roll) { angle = roll; face(up); return true; } };
  }

  const self = billboard.mode === "oriented_self";
  const up = self ? new THREE.Vector3(particle[3], particle[4], particle[5]) : axis.clone();
  if (up.lengthSq() === 0) up.copy(axis);
  if (up.lengthSq() === 0 && !(self && kinetic)) return { object, material, invalidBasis: true };
  up.normalize();
  const view = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  object.onBeforeRender = (_renderer, _scene, camera) => {
    if (!object.parent) return;
    inverse.copy(object.parent.matrixWorld).invert();
    if (camera instanceof THREE.OrthographicCamera) camera.getWorldDirection(view).negate().transformDirection(inverse);
    else camera.getWorldPosition(view).applyMatrix4(inverse).sub(object.position);
    right.crossVectors(up, view);
    if (right.lengthSq() < 1e-8) right.crossVectors(up, Math.abs(up.z) < 0.95 ? forward : xAxis);
    face(up);
    object.updateWorldMatrix(false, false);
  };
  return {
    object, material,
    orient(roll, velocity) {
      angle = roll;
      if (self && velocity) up.copy(velocity).normalize();
      return up.lengthSq() > 0;
    },
  };
}

function applyParticleColor(material: THREE.Material, colorX2: boolean, colorCoverage: boolean, nativeScreen: boolean) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|particle-color:${colorX2}:${colorCoverage}:${nativeScreen}`;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    if (colorX2) {
      // Particle_ColorX2_PS doubles the sampled RGB before multiplying the particle tint.
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec4 cloudTexel = texture2D(map, vMapUv);
          vec3 cloudTint = sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb;
          vec3 cloudRGB = sRGBTransferOETF(cloudTexel).rgb * 2.0 * cloudTint;
          diffuseColor.rgb = sRGBTransferEOTF(vec4(cloudRGB, 1.0)).rgb;
          diffuseColor.a *= cloudTexel.a;
        #endif
      `);
    }
    if (colorCoverage) {
      // Black pixels in an additive texture contribute no coverage to the transparent preview.
      // The native ONE/ONE_MINUS_SRC_COLOUR cloud uses RGB independently of source alpha.
      shader.fragmentShader = shader.fragmentShader.replace("#include <colorspace_fragment>", `
        #include <colorspace_fragment>
        ${nativeScreen ? "" : "gl_FragColor.rgb *= gl_FragColor.a;"}
        gl_FragColor.a = clamp(max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)), 0.0, 1.0);
      `);
    }
  };
}

export function createMountParticles(model: GLTF, { brightness = 1, size = 1, transparentBackdrop, loadSharedTexture }: Options = {}) {
  const declarations = model.asset.extras?.mountParticles as Layer[] | undefined;
  if (!declarations?.length) return;
  const eagerLayers: ParticleLayer[] = [];
  const deferred = new Map<string, DeferredPhase>();
  const textures = new Map<number, Promise<THREE.Texture>>();
  const extra = new Set<THREE.Texture>();
  const variants = new Set<THREE.Texture>();
  const ambientTextures: Promise<void>[] = [];
  let activePhase: DeferredPhase | undefined;
  let disposed = false;
  let time = 0;
  let runTime = 0;

  function textureAt(index: number, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace) {
    if (!textures.has(index)) {
      const task = (loadSharedTexture?.(index) ?? model.parser.getDependency("texture", index) as Promise<THREE.Texture>).then(texture => {
        texture.colorSpace = colorSpace;
        texture.needsUpdate = true;
        if (disposed) release(texture);
        else extra.add(texture);
        return texture;
      });
      textures.set(index, task);
    }
    return textures.get(index)!;
  }

  function release(texture: THREE.Texture) {
    texture.dispose();
    if (!loadSharedTexture && typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }

  function textureVariant(texture: THREE.Texture) {
    const variant = texture.clone();
    variant.center.set(0.5, 0.5);
    variants.add(variant);
    return variant;
  }

  function createLayer(source: Layer): ParticleLayer | undefined {
    const anchor = model.scene.getObjectByName(source.anchor);
    if (!anchor) return;
    const group = new THREE.Group();
    group.name = source.source ?? "Native mount particles";
    group.userData.ignoreWorldPicking = true;
    group.visible = false;
    const { billboard, scroll, darken, screen, cloudBlend, position, rotation, meshRotation, atlas, uvRotation, acceleration,
      localSpace, revolution, revoluMove, movement, dissolve } = source.render ?? {};
    if (position) group.position.fromArray(position);
    if (rotation) group.quaternion.fromArray(rotation).normalize();
    anchor.add(group);
    let world: WorldEmitter | undefined;
    if (localSpace === false) {
      group.updateMatrix();
      world = { anchor, local: group.matrix.clone(), matrix: new THREE.Matrix4(), origin: new THREE.Vector3(),
        orientation: new THREE.Quaternion(), scale: new THREE.Vector3() };
      group.matrixAutoUpdate = false;
    }
    // Earlier exports carried these as raw script fields. The normalized orbit includes its center range.
    const orbitSource = revoluMove ?? revolution;
    const orbit = orbitSource?.centerMin && createNativeParticleOrbit(orbitSource);
    const kinetic = !!world || !!orbit || !!movement || localSpace === true && billboard?.mode === "oriented_self" && !!acceleration;
    const plane = billboard && new THREE.PlaneGeometry(1, 1);
    if (plane) {
      const [x, y] = billboard.center;
      plane.translate(0.5 - x, 0.5 - y, 0);
      plane.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y)));
      const uv = plane.attributes.uv;
      for (let index = 0; index < uv.count; index++) uv.setY(index, 1 - uv.getY(index));
    }
    const geometries: THREE.BufferGeometry[] = [];
    if (source.mesh) {
      const template = model.scene.getObjectByName(source.mesh);
      if (template) template.visible = false;
      template?.traverse(node => {
        if (node instanceof THREE.Mesh) geometries.push(node.geometry);
      });
    }

    const nativeScreen = cloudBlend === "screen";
    const colorCoverage = nativeScreen || !!(transparentBackdrop && source.additive && !darken);
    const materialOptions = {
      transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0,
      blending: darken || screen || colorCoverage ? THREE.CustomBlending : source.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    };
    if (darken || screen || colorCoverage) {
      Object.assign(materialOptions, {
        premultipliedAlpha: !colorCoverage, blendSrc: darken ? THREE.ZeroFactor : THREE.OneFactor,
        blendDst: darken || screen ? THREE.OneMinusSrcColorFactor : THREE.OneFactor,
        blendSrcAlpha: colorCoverage ? THREE.OneFactor : THREE.ZeroFactor,
        blendDstAlpha: colorCoverage ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
      });
    }
    function createParticle(particle: Particle): ParticleNode {
      if (geometries.length || (plane && billboard)) {
        const material = new THREE.MeshBasicMaterial({ ...materialOptions,
          side: THREE.DoubleSide, forceSinglePass: !!source.render });
        if (plane && billboard) return createBladeBillboard(plane, material, billboard, particle, kinetic);
        const object = new THREE.Group();
        object.add(...geometries.map(geometry => new THREE.Mesh(geometry, material)));
        if (meshRotation) {
          for (const mesh of object.children) mesh.quaternion.fromArray(meshRotation).normalize();
        }
        return { object, material };
      }
      const material = new THREE.SpriteMaterial(materialOptions);
      return { object: new THREE.Sprite(material), material };
    }
    const nodes = source.particles.map(particle => {
      const node = createParticle(particle);
      if (kinetic) node.motion = { cycle: -1, position: new THREE.Vector3(), velocity: new THREE.Vector3() };
      return node;
    });
    group.add(...nodes.map(({ object }) => object));
    const assigned = Promise.all([
      textureAt(source.texture),
      scroll && textureAt(scroll.mask, THREE.NoColorSpace),
      dissolve && textureAt(dissolve.texture, THREE.NoColorSpace),
    ]).then(([map, mask, dissolveTexture]) => {
      if (disposed) return;
      const textureMotion = scroll ?? dissolve;
      if (textureMotion) {
        map = textureVariant(map);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        if (scroll) map.repeat.set(1 / scroll.scale[0], 1 / scroll.scale[1]);
        map.offset.set(...textureMotion.offset);
        map.needsUpdate = true;
      }
      const dissolveMap = dissolveTexture && textureVariant(dissolveTexture);
      if (dissolveMap) {
        dissolveMap.wrapS = dissolveMap.wrapT = THREE.RepeatWrapping;
        dissolveMap.needsUpdate = true;
      }
      for (const node of nodes) {
        const { material } = node;
        material.map = atlas || uvRotation ? textureVariant(map) : map;
        if (mask) material.alphaMap = uvRotation ? textureVariant(mask) : mask;
        if (dissolve && dissolveMap) node.dissolveThreshold = applyParticleDissolve(material, dissolveMap, dissolve);
        const colorX2 = cloudBlend === "color-x2";
        if (colorX2 || colorCoverage) applyParticleColor(material, colorX2, colorCoverage, nativeScreen);
        material.needsUpdate = true;
      }
    }).catch(() => undefined);
    if (source.phase === "ambient") ambientTextures.push(assigned);
    return { source, group, nodes, plane, world, orbit, kinetic };
  }

  for (const source of declarations) {
    if (loadSharedTexture && source.phase !== "ambient") {
      if (source.mesh) {
        const template = model.scene.getObjectByName(source.mesh);
        if (template) template.visible = false;
      }
      const phase = deferred.get(source.phase) ?? { pending: [], layers: [] };
      phase.pending.push(source);
      deferred.set(source.phase, phase);
      continue;
    }
    const layer = createLayer(source);
    if (layer) eagerLayers.push(layer);
  }

  function randomBetween(min: number, max: number) {
    return min === max ? min : THREE.MathUtils.randFloat(min, max);
  }

  function simulate({ source, nodes, world, orbit }: ParticleLayer, elapsed: number, step: number, restart: boolean) {
    const { acceleration, accelerationAfterOrbit, emissionPeriod, movement } = source.render ?? {};
    const addsForce = !orbit || accelerationAfterOrbit;
    const force = addsForce ? acceleration : undefined;
    const noise = addsForce ? movement : undefined;
    if (step > 0) orbit?.prepare(step, world?.origin);
    for (let index = 0; index < nodes.length; index++) {
      const motion = nodes[index].motion!;
      const [x, y, z, vx, vy, vz, lifetime, offset] = source.particles[index];
      const period = emissionPeriod ?? lifetime;
      const ageInCycles = elapsed / period - offset;
      const cycle = Math.floor(ageInCycles);
      if (cycle < 0) continue;
      const born = restart || cycle !== motion.cycle;
      const age = (ageInCycles - cycle) * period;
      if (emissionPeriod && age >= lifetime) continue;
      if (born) {
        motion.cycle = cycle;
        motion.position.set(x, y, z);
        motion.velocity.set(vx, vy, vz);
        if (world) {
          motion.position.applyMatrix4(world.matrix).multiplyScalar(1 / NATIVE_PARTICLE_UNIT);
          motion.velocity.applyQuaternion(world.orientation);
        }
        motion.position.addScaledVector(motion.velocity, age);
        if (movement?.useStartVelocity) {
          // Movement::_initParticle runs after the emitter's local-to-world transform.
          const { startVelocityMin: min, startVelocityMax: max } = movement;
          motion.velocity.set(randomBetween(min[0], max[0]), randomBetween(min[1], max[1]), randomBetween(min[2], max[2]));
        }
      }
      if (!step) continue;
      orbit?.direction(motion.position, motion.velocity, born ? 0 : age);
      if (force) {
        motion.velocity.x += force[0] * step;
        motion.velocity.y += force[1] * step;
        motion.velocity.z += force[2] * step;
      }
      if (noise) {
        const { randomnessMin: min, randomnessMax: max } = noise;
        motion.velocity.x += randomBetween(min[0], max[0]) * step;
        motion.velocity.y += randomBetween(min[1], max[1]) * step;
        motion.velocity.z += randomBetween(min[2], max[2]) * step;
      }
      motion.position.addScaledVector(motion.velocity, step);
    }
  }

  function nativeTick(elapsed: number) {
    return Math.floor(elapsed / NATIVE_PARTICLE_STEP + 1e-8);
  }

  function advanceMotion(layer: ParticleLayer, elapsed: number, previous: number | undefined, delta: number) {
    const { world, group } = layer;
    const restart = previous === undefined || elapsed < previous;
    // A newly loaded or sought clip has no previous bone pose to replay. Only simulate this frame's delta.
    const from = nativeTick(Math.max(restart ? 0 : previous, elapsed - delta));
    const to = nativeTick(elapsed);
    if (world) {
      const { anchor, local, matrix, origin, orientation, scale } = world;
      anchor.updateWorldMatrix(true, false);
      if (restart || from < to) {
        // Ogre _triggerEmitters takes the derived bone pose at birth before it moves existing points.
        matrix.multiplyMatrices(anchor.matrixWorld, local).decompose(origin, orientation, scale);
        origin.multiplyScalar(1 / NATIVE_PARTICLE_UNIT);
      }
      group.matrix.copy(anchor.matrixWorld).invert();
      group.matrixWorldNeedsUpdate = true;
    }
    if (restart) simulate(layer, from * NATIVE_PARTICLE_STEP, 0, true);
    for (let tick = from + 1; tick <= to; tick++) simulate(layer, tick * NATIVE_PARTICLE_STEP, NATIVE_PARTICLE_STEP, false);
    return to * NATIVE_PARTICLE_STEP;
  }

  function updateLayer(layer: ParticleLayer, clock: number, clipEffect: boolean, delta: number) {
    const { source, group, nodes, world, kinetic, elapsed: previous } = layer;
    const elapsed = clock - source.delay;
    group.visible = elapsed >= 0 && (!source.duration || elapsed <= source.duration);
    layer.elapsed = group.visible ? elapsed : undefined;
    if (!group.visible) return;
    const sampledTime = kinetic ? advanceMotion(layer, elapsed, previous, delta) : elapsed;
    const { scroll, atlas, colorRepeat = 1, uvRotation, darken, screen, acceleration, emissionPeriod,
      billboard, speedRelativeSizeFactor = 0, meshDepth, dissolve } = source.render ?? {};
    const textureMotion = scroll ?? dissolve;
    const unit = world ? NATIVE_PARTICLE_UNIT : 1;
    const glowing = source.additive && !darken;
    const gain = glowing ? brightness : 1;
    const spread = (glowing ? size : 1) * unit;
    const stretch = billboard?.mode === "oriented_self" && speedRelativeSizeFactor > 0;
    for (const [index, { object, material, orient, invalidBasis, motion, dissolveThreshold }] of nodes.entries()) {
      const [x, y, z, vx, vy, vz, lifetime, offset, rotation, spin] = source.particles[index];
      // The native world/affector state starts at emission, including on ambient layers.
      const period = emissionPeriod ?? lifetime;
      const ageInCycles = sampledTime / period + (emissionPeriod || motion || clipEffect || source.phase === "run" ? -offset : offset);
      const progress = THREE.MathUtils.euclideanModulo(ageInCycles, 1);
      const age = progress * period;
      if (emissionPeriod && age >= lifetime) {
        object.visible = false;
        continue;
      }
      const t = emissionPeriod ? age / lifetime : progress;
      const colorPhase = (t * colorRepeat) % 1;
      const alpha = sample(source.colors, colorPhase, 4, 1);
      const map = material.map;
      object.visible = !!map && !invalidBasis && ageInCycles >= 0 && alpha > 0;
      if (!map || !object.visible) continue;
      if (dissolve && dissolveThreshold) dissolveThreshold.value = sample(dissolve.curve, t, 1, 0);
      const opacity = source.alpha * alpha;
      material.opacity = THREE.MathUtils.clamp(opacity, 0, 1);
      const emission = source.render && glowing && !screen ? gain * Math.max(1, opacity) : gain;
      material.color.setRGB(sample(source.colors, colorPhase, 1, 1), sample(source.colors, colorPhase, 2, 1),
        sample(source.colors, colorPhase, 3, 1), THREE.SRGBColorSpace).multiplyScalar(emission);
      if (atlas) {
        const { rows, columns, repeat } = atlas;
        const frame = Math.floor(((t * repeat) % 1) * rows * columns);
        const row = Math.floor(frame / columns);
        const sprite = material instanceof THREE.SpriteMaterial;
        // glTF has V=0 at the top. Three's sprites use V=1 at the top.
        map.repeat.set(1 / columns, (sprite ? -1 : 1) / rows);
        map.offset.set((frame % columns + 0.5) / columns - 0.5, (row + 0.5) / rows - 0.5);
      } else if (textureMotion) {
        const { offset, speed } = textureMotion;
        map.offset.set((offset[0] + elapsed * speed[0]) % 1, (offset[1] + elapsed * speed[1]) % 1);
      }
      if (motion) object.position.copy(motion.position).multiplyScalar(unit);
      else {
        object.position.set(x + vx * age, y + vy * age, z + vz * age);
        if (acceleration) {
          const elapsedSquared = 0.5 * age * age;
          object.position.x += acceleration[0] * elapsedSquared;
          object.position.y += acceleration[1] * elapsedSquared;
          object.position.z += acceleration[2] * elapsedSquared;
        }
      }
      const sx = Math.max(0.001, sample(source.sizes, t, 1, 1));
      const sy = Math.max(0.001, sample(source.sizes, t, 2, sx));
      const roll = spin ? spin.start[2] + spin.speed[2] * age : rotation;
      if (uvRotation) {
        map.rotation = roll;
        if (material.alphaMap) material.alphaMap.rotation = roll;
      }
      const vertexRoll = uvRotation ? 0 : roll;
      if (orient || material instanceof THREE.SpriteMaterial) {
        if (orient) object.visible = orient(vertexRoll, motion?.velocity);
        else if (material instanceof THREE.SpriteMaterial) material.rotation = source.render ? -vertexRoll : vertexRoll;
        // Ogre's speed-relative oriented_self keeps X normalized and uses raw direction for Y.
        const height = stretch ? sy * (motion?.velocity.length() ?? Math.hypot(vx, vy, vz)) * speedRelativeSizeFactor : sy;
        object.scale.set(sx * source.size[0] * spread, height * source.size[1] * spread, 1);
      } else {
        if (spin) object.rotation.set(spin.start[0] + spin.speed[0] * age,
          spin.start[1] + spin.speed[1] * age, roll, "YXZ");
        else object.rotation.z = roll;
        const [width, height] = source.render ? source.size : [1, 1];
        const sz = Math.max(0.001, sample(source.sizes, t, 3, sx));
        object.scale.set(sx * width * spread, sy * height * spread, sz * (meshDepth ?? width) * spread);
      }
    }
  }

  function hideLayers(layers: ParticleLayer[]) {
    for (const layer of layers) {
      layer.group.visible = false;
      layer.elapsed = undefined;
    }
  }

  function hide() {
    time = 0;
    runTime = 0;
    hideLayers(eagerLayers);
    if (activePhase) hideLayers(activePhase.layers);
    activePhase = undefined;
  }

  function disposeLayers(layers: ParticleLayer[]) {
    for (const { group, nodes, plane } of layers) {
      group.removeFromParent();
      nodes.forEach(({ material }) => material.dispose());
      plane?.dispose();
    }
    layers.length = 0;
  }

  return {
    ready: Promise.all(ambientTextures),
    hide,
    update(delta: number, moving: boolean, relax: number, jump: number, clip?: ParticleClipClock) {
      if (disposed) return;
      time += delta;
      if (loadSharedTexture) {
        for (const layer of eagerLayers) updateLayer(layer, time, false, delta);
        const phase = clip && deferred.get(clip.phase);
        if (phase !== activePhase) {
          if (activePhase) hideLayers(activePhase.layers);
          activePhase = phase;
          if (phase) {
            for (const source of phase.pending) {
              const layer = createLayer(source);
              if (layer) phase.layers.push(layer);
            }
            phase.pending.length = 0;
          }
        }
        if (clip && phase) for (const layer of phase.layers) updateLayer(layer, clip.time, true, delta);
        return;
      }
      runTime = moving ? runTime + delta : 0;
      const clocks: Readonly<Partial<Record<string, number>>> = { ambient: time, run: moving ? runTime : -1, relax, jump };
      for (const layer of eagerLayers) {
        const { phase } = layer.source;
        const clipEffect = !!clip && phase !== "ambient";
        const clock = clipEffect ? (phase === clip.phase ? clip.time : -1) : clocks[phase] ?? -1;
        updateLayer(layer, clock, clipEffect, delta);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeLayers(eagerLayers);
      for (const phase of deferred.values()) disposeLayers(phase.layers);
      deferred.clear();
      activePhase = undefined;
      variants.forEach(texture => texture.dispose());
      variants.clear();
      extra.forEach(release);
      extra.clear();
      textures.clear();
    },
  };
}

