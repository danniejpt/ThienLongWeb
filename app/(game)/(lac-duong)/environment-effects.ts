import * as THREE from "three";
import { createLanterns, type LanternAssets } from "./lanterns";

const BASE = "/assets/lac-duong-local/environment/";
const PARTICLE_CELL_SIZE = 64;
const PARTICLE_SETTINGS = {
  low: { radius: 0, plants: 0, splash: 0, splashPerEmitter: 0 },
  medium: { radius: 32, plants: 36, splash: 24, splashPerEmitter: 8 },
  high: { radius: 48, plants: 64, splash: 48, splashPerEmitter: 12 },
};

type Vector = [number, number, number];
type Pair = [number, number];
export type EnvironmentQuality = keyof typeof PARTICLE_SETTINGS;
export type EnvironmentLightKey = { hour: number; ambient: Vector; main: Vector; fill: Vector; fog: Vector; sky: Vector; near: number; far: number };
export type EnvironmentLighting = {
  ambient: Vector;
  main: { color: Vector; direction: Vector; castShadow: boolean };
  fill: { color: Vector; direction: Vector; castShadow: boolean };
  local: { position: Vector; color: Vector; range: number }[];
  cycle?: EnvironmentLightKey[];
};

type WaterFamily = {
  file: string;
  frameSize: Pair;
  columns: number;
  frames: number[];
  duration: number;
};
type WaterSurface = { height: number; material: string; replacement?: string };
type WaterAnimation = { frames: number[]; duration: number; texture: THREE.DataArrayTexture; frame: { value: number } };
type WaterMesh = { mesh: THREE.Mesh; original: THREE.MeshStandardMaterial; active?: WaterAnimation };
type ParticlePlacement = { position: Vector; rotation: [number, number, number, number] };
type ParticleLayer = {
  tile: number;
  additive: boolean;
  placements: ParticlePlacement[];
  quota: number;
  origin: Vector;
  spread: Vector;
  velocity: Vector;
  velocityRange: [Vector, Vector];
  acceleration: Vector;
  life: Pair;
  size: [Pair, Pair];
  color: Vector;
  opacity: number;
  rotation: Pair;
  spin: Pair;
};
type ParticleManifest = { file: string; columns: number; layers: ParticleLayer[] };
type EnvironmentManifest = {
  version: number;
  lighting: EnvironmentLighting;
  lanterns?: LanternAssets;
  water: { surfaces: WaterSurface[]; families: Record<string, WaterFamily> };
  particles?: ParticleManifest;
};
type Particle = { origin: THREE.Vector3; velocity: THREE.Vector3; life: number; phase: number; turn: number; spin: number };
type Emitter = {
  layer: ParticleLayer;
  particles: Particle[];
  color: THREE.Color;
  bounds: THREE.Sphere;
  acceleration: THREE.Vector3;
  distance: number;
};

async function loadBitmap(base: string, file: string, signal: AbortSignal) {
  const url = base + file;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Thiếu hiệu ứng môi trường ${file}`);
  return createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

async function loadWater(base: string, family: WaterFamily, signal: AbortSignal): Promise<WaterAnimation> {
  const image = await loadBitmap(base, family.file, signal);
  try {
    signal.throwIfAborted();
    const [width, height] = family.frameSize;
    const layers = Math.max(...family.frames) + 1;
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || image.width !== width * family.columns || image.height !== height * Math.ceil(layers / family.columns)) {
      throw new Error(`Atlas nước không đúng kích thước ${family.file}`);
    }
    context.drawImage(image, 0, 0);
    const pixels = new Uint8Array(width * height * 4 * layers);
    for (let i = 0; i < layers; i++) {
      const frame = context.getImageData((i % family.columns) * width, Math.floor(i / family.columns) * height, width, height);
      pixels.set(frame.data, i * width * height * 4);
    }
    const texture = new THREE.DataArrayTexture(pixels, width, height, layers);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return { frames: family.frames, duration: family.duration, texture, frame: { value: 0 } };
  } finally {
    image.close();
  }
}

function makeWaterMaterial(water: WaterMesh) {
  const material = water.original.clone();
  const frame = { value: 0 };
  const atlas = { value: null as THREE.DataArrayTexture | null };
  material.forceSinglePass = true;
  material.customProgramCacheKey = () => "luoyang-water-array";
  material.onBeforeCompile = shader => {
    shader.uniforms.luoyangWaterFrames = atlas;
    shader.uniforms.luoyangWaterFrame = frame;
    shader.fragmentShader = `uniform highp sampler2DArray luoyangWaterFrames;
      uniform highp float luoyangWaterFrame;
      ${shader.fragmentShader}`.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          diffuseColor *= texture(luoyangWaterFrames, vec3(vMapUv, luoyangWaterFrame));
        #endif
      `);
  };
  return { material, frame, atlas };
}

function makeEmitter(layer: ParticleLayer, placement: ParticlePlacement): Emitter {
  const [w, x, y, z] = placement.rotation;
  const rotation = new THREE.Quaternion(x, y, z, w).normalize();
  const center = new THREE.Vector3(...layer.origin).applyQuaternion(rotation).add(new THREE.Vector3(...placement.position));
  const acceleration = new THREE.Vector3(...layer.acceleration).applyQuaternion(rotation);
  const color = new THREE.Color().setRGB(...layer.color, THREE.SRGBColorSpace);
  const particles = Array.from({ length: Math.min(layer.quota, PARTICLE_SETTINGS.high.splashPerEmitter) }, () => {
    const origin = new THREE.Vector3(...layer.spread.map(axis => axis * (Math.random() - 0.5)) as Vector)
      .applyQuaternion(rotation).add(center);
    const velocity = new THREE.Vector3(...layer.velocity.map((axis, index) => (
      axis + THREE.MathUtils.lerp(layer.velocityRange[0][index], layer.velocityRange[1][index], Math.random())
    )) as Vector).applyQuaternion(rotation);
    return { origin, velocity, life: THREE.MathUtils.lerp(...layer.life, Math.random()), phase: Math.random(),
      turn: THREE.MathUtils.degToRad(THREE.MathUtils.lerp(...layer.rotation, Math.random())),
      spin: THREE.MathUtils.degToRad(THREE.MathUtils.lerp(...layer.spin, Math.random())) };
  });
  const bounds = new THREE.Sphere(center, Math.hypot(...layer.spread) * 0.5 + 9);
  return { layer, particles, color, bounds, acceleration, distance: 0 };
}

function createBatch(atlas: THREE.Texture, columns: number, additive: boolean, capacity: number) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  quad.dispose();
  const center = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("particleCenter", center);
  geometry.setAttribute("particleShape", shape);
  geometry.setAttribute("particleTint", tint);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    defines: additive ? { ADDITIVE_PARTICLES: 1 } : {},
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), atlas: { value: atlas }, columns: { value: columns } },
    vertexShader: `
      attribute vec3 particleCenter;
      attribute vec4 particleShape;
      attribute vec4 particleTint;
      varying vec2 particleUv;
      varying vec4 spriteTint;
      varying float opacity;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(particleCenter, 1.0);
        vec2 corner = position.xy * particleShape.xy;
        float angle = particleShape.z;
        mvPosition.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * corner;
        gl_Position = projectionMatrix * mvPosition;
        particleUv = vec2(uv.x, 1.0 - uv.y);
        spriteTint = particleTint;
        opacity = particleShape.w;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float columns;
      varying vec2 particleUv;
      varying vec4 spriteTint;
      varying float opacity;
      #include <fog_pars_fragment>
      void main() {
        vec2 tile = (particleUv * ${PARTICLE_CELL_SIZE - 1}.0 + 0.5) / ${PARTICLE_CELL_SIZE}.0;
        vec2 atlasUv = vec2((spriteTint.w + tile.x) / columns, tile.y);
        gl_FragColor = texture2D(atlas, atlasUv) * vec4(spriteTint.xyz, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef ADDITIVE_PARTICLES
          #ifdef USE_FOG
            #ifdef FOG_EXP2
              gl_FragColor.a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
            #else
              gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
            #endif
          #endif
        #else
          #include <fog_fragment>
        #endif
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = additive ? "Luoyang waterfall particles" : "Luoyang petals and bamboo particles";

  return {
    mesh,
    update(emitters: Emitter[], time: number, budget: number, perEmitter: number) {
      let count = 0;
      for (const emitter of emitters) {
        const { layer, particles, color, acceleration } = emitter;
        if (layer.additive !== additive) continue;
        for (let i = 0; i < Math.min(particles.length, perEmitter, budget - count); i++) {
          const p = particles[i];
          const age = (time + p.phase * p.life) % p.life;
          const progress = age / p.life;
          const accelerationScale = 0.5 * age * age;
          center.setXYZ(count, p.origin.x + p.velocity.x * age + acceleration.x * accelerationScale,
            p.origin.y + p.velocity.y * age + acceleration.y * accelerationScale,
            p.origin.z + p.velocity.z * age + acceleration.z * accelerationScale);
          const fadeIn = THREE.MathUtils.smoothstep(progress, 0, additive ? 0.4 : 0.1);
          const alpha = layer.opacity * fadeIn * (1 - THREE.MathUtils.smoothstep(progress, 0.4, 1));
          shape.setXYZW(count, THREE.MathUtils.lerp(layer.size[0][0], layer.size[1][0], progress),
            THREE.MathUtils.lerp(layer.size[0][1], layer.size[1][1], progress), p.turn + age * p.spin, alpha);
          tint.setXYZW(count++, color.r, color.g, color.b, layer.tile);
        }
        if (count >= budget) break;
      }
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (count > 0) {
        center.needsUpdate = shape.needsUpdate = tint.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

function createParticles(scene: THREE.Scene, settings: ParticleManifest, bitmap: ImageBitmap) {
  const atlas = new THREE.Texture(bitmap);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.flipY = false;
  atlas.generateMipmaps = false;
  atlas.minFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
  const plants = createBatch(atlas, settings.columns, false, PARTICLE_SETTINGS.high.plants);
  const splash = createBatch(atlas, settings.columns, true, PARTICLE_SETTINGS.high.splash);
  scene.add(plants.mesh, splash.mesh);
  const emitters = settings.layers.flatMap(layer => layer.placements.map(placement => makeEmitter(layer, placement)));
  const nearby: Emitter[] = [];
  const viewProjection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  let previousQuality: EnvironmentQuality | undefined;
  let checkAt = 0;

  return {
    update(time: number, camera: THREE.Camera, player: { x: number; z: number }, quality: EnvironmentQuality) {
      const budget = PARTICLE_SETTINGS[quality];
      if (time >= checkAt || quality !== previousQuality) {
        checkAt = time + 0.2;
        previousQuality = quality;
        nearby.length = 0;
        if (budget.radius > 0) {
          camera.updateMatrixWorld();
          viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          frustum.setFromProjectionMatrix(viewProjection);
          for (const emitter of emitters) {
            const { center } = emitter.bounds;
            emitter.distance = (center.x - player.x) ** 2 + (center.z - player.z) ** 2;
            if (emitter.distance < budget.radius ** 2 && frustum.intersectsSphere(emitter.bounds)) nearby.push(emitter);
          }
          nearby.sort((a, b) => a.distance - b.distance);
        }
      }
      plants.update(nearby, time, budget.plants, 3);
      splash.update(nearby, time, budget.splash, budget.splashPerEmitter);
    },
    dispose() {
      plants.dispose();
      splash.dispose();
      atlas.dispose();
      bitmap.close();
    },
  };
}

export function createEnvironmentEffects(scene: THREE.Scene, city: THREE.Object3D,
  onLighting?: (data: EnvironmentLighting) => void, base = BASE, prepareShaders?: (object: THREE.Object3D) => Promise<unknown>,
  lightingOnly = false) {
  const controller = new AbortController();
  const signal = controller.signal;
  const lanterns = createLanterns(scene, city, prepareShaders);
  const water: WaterMesh[] = [];
  city.traverse(object => {
    if (object instanceof THREE.Mesh && /^water/i.test(object.name) && object.material instanceof THREE.MeshStandardMaterial) {
      water.push({ mesh: object, original: object.material });
    }
  });
  const waterMaterials = new Map<WaterMesh, ReturnType<typeof makeWaterMaterial>>();
  const animations = new Map<string, WaterAnimation>();
  const pending = new Set<string>();
  let surfaces: WaterSurface[] = [];
  let manifest: EnvironmentManifest | undefined;
  let particles: ReturnType<typeof createParticles> | undefined;
  let particlesRequested = false;
  let haloRequested = false;
  let time = 0;
  let quality: EnvironmentQuality = "low";

  function applyWater() {
    if (!manifest) return;
    const { families } = manifest.water;
    const added: [WaterMesh, THREE.MeshStandardMaterial][] = [];
    water.forEach((item, index) => {
      const surface = surfaces[index];
      if (!surface) return;
      const primary = surface.material;
      const target = quality === "high" && surface.replacement && families[surface.replacement]
        ? surface.replacement : primary;
      if (!pending.has(target) && families[target]) {
        pending.add(target);
        void loadWater(base, families[target], signal).then(animation => {
          if (signal.aborted) { animation.texture.dispose(); return; }
          animations.set(target, animation);
          applyWater();
        }).catch(() => undefined);
      }
      const animation = animations.get(target) ?? animations.get(primary);
      if (!animation || item.active === animation) return;
      let material = waterMaterials.get(item);
      if (!material) {
        material = makeWaterMaterial(item);
        waterMaterials.set(item, material);
        added.push([item, material.material]);
      }
      item.active = animation;
      material.atlas.value = animation.texture;
    });

    if (!added.length) return;
    const installMaterials = () => {
      if (signal.aborted) return;
      for (const [item, material] of added) item.mesh.material = material;
    };
    if (!prepareShaders) {
      installMaterials();
      return;
    }

    // Keep the original water visible while the animated shader compiles in parallel.
    const shaderMeshes = new THREE.Group();
    for (const [item, material] of added) shaderMeshes.add(new THREE.Mesh(item.mesh.geometry, material));
    void prepareShaders(shaderMeshes).then(installMaterials, installMaterials);
  }

  function prepareParticles() {
    if (!manifest?.particles || quality === "low" || particlesRequested) return;
    particlesRequested = true;
    const settings = manifest.particles;
    void loadBitmap(base, settings.file, signal).then(bitmap => {
      if (signal.aborted) { bitmap.close(); return; }
      particles = createParticles(scene, settings, bitmap);
    }).catch(() => undefined);
  }

  function prepareLanterns(nightAmount: number) {
    if (!manifest?.lanterns || quality === "low" || nightAmount <= 0 || haloRequested) return;
    haloRequested = true;
    void loadBitmap(base, manifest.lanterns.file, signal).then(bitmap => {
      if (signal.aborted) { bitmap.close(); return; }
      lanterns.applyHaloImage(bitmap);
    }).catch(() => undefined);
  }

  void fetch(base + "manifest.json", { signal }).then(async response => {
    if (!response.ok) return;
    const asset: EnvironmentManifest = await response.json();
    if (signal.aborted || asset.version !== 1) return;
    if (lightingOnly) {
      onLighting?.(asset.lighting);
      return;
    }
    manifest = asset;
    const center = new THREE.Vector3();
    surfaces = water.map(({ mesh, original }) => {
      mesh.geometry.computeBoundingBox();
      mesh.geometry.boundingBox!.getCenter(center).applyMatrix4(mesh.matrixWorld);
      const authored = asset.water.surfaces.find(surface => surface.material === original.name && Math.abs(center.y - surface.height) < 0.002);
      return authored ?? { height: center.y, material: original.name };
    });
    onLighting?.(asset.lighting);
    if (asset.lanterns) lanterns.applyAssets(asset.lanterns);
    applyWater();
    prepareParticles();
  }).catch(() => undefined);

  return {
    update(delta: number, camera: THREE.Camera, player: { x: number; z: number }, nextQuality: EnvironmentQuality, nightAmount = 0) {
      time += delta;
      if (quality !== nextQuality) {
        quality = nextQuality;
        applyWater();
        prepareParticles();
      }
      prepareLanterns(nightAmount);
      lanterns.update(delta, camera, player, quality, nightAmount);
      for (const animation of animations.values()) {
        const frame = Math.floor((time % animation.duration) / animation.duration * animation.frames.length);
        animation.frame.value = animation.frames[frame];
      }
      for (const [item, material] of waterMaterials) {
        if (item.active) material.frame.value = item.active.frame.value;
      }
      particles?.update(time, camera, player, quality);
    },
    dispose() {
      controller.abort();
      particles?.dispose();
      lanterns.dispose();
      for (const [item, material] of waterMaterials) {
        item.mesh.material = item.original;
        material.material.dispose();
      }
      for (const animation of animations.values()) animation.texture.dispose();
    },
  };
}
