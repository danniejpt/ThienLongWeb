import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

type WeaponParticle = [x: number, y: number, z: number, vx: number, vy: number, vz: number, start: number, roll: number];

type Emitter = {
  size: [number, number];
  lifetime: number;
  opacity: number;
  fadeOut: number;
  shrinks: boolean;
  colorIn: [number, number, number];
  colorOut: [number, number, number];
  particles: WeaponParticle[];
};

type EffectData = { texture: number; gain: number; emitters: Emitter[] };

const vertexShader = /* glsl */ `
  attribute vec3 particleOrigin;
  attribute vec3 particleVelocity;
  attribute vec4 particleShape;
  attribute vec4 particleTiming;
  attribute vec3 particleColorIn;
  attribute vec3 particleColorOut;
  uniform float elapsed;
  varying vec2 spriteUv;
  varying vec3 spriteColor;
  varying float spriteOpacity;

  void main() {
    float seconds = elapsed - particleTiming.x;
    if (seconds < 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float age = mod(seconds, particleTiming.y);
    float progress = age / particleTiming.y;
    if (progress < 0.3) {
      spriteColor = particleColorIn * (progress / 0.3);
    } else if (progress < 0.6) {
      spriteColor = mix(particleColorIn, particleColorOut, (progress - 0.3) / 0.3);
    } else {
      spriteColor = particleColorOut * ((1.0 - progress) / 0.4);
    }
    spriteOpacity = particleTiming.z * clamp((particleTiming.y - age) / particleTiming.w, 0.0, 1.0);
    spriteUv = vec2(uv.x, 1.0 - uv.y);

    vec4 center = modelViewMatrix * vec4(particleOrigin + particleVelocity * age, 1.0);
    float size = 1.0 - progress * particleShape.w;
    float c = cos(particleShape.z);
    float s = sin(particleShape.z);
    vec2 localOffset = mat2(c, s, -s, c) * (position.xy * particleShape.xy * size);
    vec2 inheritedScale = vec2(length(modelViewMatrix[0].xyz), length(modelViewMatrix[1].xyz));
    center.xy += localOffset * inheritedScale;
    gl_Position = projectionMatrix * center;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D particleMap;
  uniform float gain;
  varying vec2 spriteUv;
  varying vec3 spriteColor;
  varying float spriteOpacity;

  void main() {
    vec4 texel = texture2D(particleMap, spriteUv);
    float opacity = texel.a * spriteOpacity;
    gl_FragColor = vec4(texel.rgb * spriteColor * gain * opacity, opacity);
    #include <colorspace_fragment>
  }
`;

function createBillboards(emitters: Emitter[]) {
  const count = emitters.reduce((sum, emitter) => sum + emitter.particles.length, 0);
  if (!count) return undefined;

  const origins = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const shapes = new Float32Array(count * 4);
  const timings = new Float32Array(count * 4);
  const colorsIn = new Float32Array(count * 3);
  const colorsOut = new Float32Array(count * 3);
  let radius = 0;
  let index = 0;
  const first = new THREE.Color();
  const second = new THREE.Color();
  for (const emitter of emitters) {
    const { size, lifetime, opacity, fadeOut, shrinks, colorIn, colorOut } = emitter;
    first.setRGB(...colorIn, THREE.SRGBColorSpace);
    second.setRGB(...colorOut, THREE.SRGBColorSpace);
    for (const [x, y, z, vx, vy, vz, start, roll] of emitter.particles) {
      origins.set([x, y, z], index * 3);
      velocities.set([vx, vy, vz], index * 3);
      shapes.set([size[0], size[1], roll, Number(shrinks)], index * 4);
      timings.set([start, lifetime, opacity, Math.max(0.001, fadeOut)], index * 4);
      first.toArray(colorsIn, index * 3);
      second.toArray(colorsOut, index * 3);
      const travel = Math.hypot(vx, vy, vz) * lifetime;
      radius = Math.max(radius, Math.hypot(x, y, z) + travel + Math.hypot(...size) / 2);
      index++;
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
  ], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("particleOrigin", new THREE.InstancedBufferAttribute(origins, 3));
  geometry.setAttribute("particleVelocity", new THREE.InstancedBufferAttribute(velocities, 3));
  geometry.setAttribute("particleShape", new THREE.InstancedBufferAttribute(shapes, 4));
  geometry.setAttribute("particleTiming", new THREE.InstancedBufferAttribute(timings, 4));
  geometry.setAttribute("particleColorIn", new THREE.InstancedBufferAttribute(colorsIn, 3));
  geometry.setAttribute("particleColorOut", new THREE.InstancedBufferAttribute(colorsOut, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
  geometry.instanceCount = count;
  return geometry;
}

function disposeTexture(texture: THREE.Texture) {
  texture.dispose();
  if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
}

export async function loadWeaponEffect(model: GLTF, signal: AbortSignal) {
  const sources: { anchor: THREE.Object3D; data: EffectData }[] = [];
  model.scene.traverse(anchor => {
    const data = anchor.userData.weaponEffect as EffectData | undefined;
    if (data && Number.isInteger(data.texture) && Array.isArray(data.emitters)) sources.push({ anchor, data });
  });
  const first = sources[0]?.data;
  if (!first || sources.some(({ data }) => data.texture !== first.texture || data.gain !== first.gain)) return;

  const loadedTexture: unknown = await model.parser.getDependency("texture", first.texture).catch(() => undefined);
  if (!(loadedTexture instanceof THREE.Texture)) return;
  const texture = loadedTexture;
  if (signal.aborted) {
    disposeTexture(texture);
    return;
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  const elapsed = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { particleMap: { value: texture }, gain: { value: first.gain }, elapsed },
    vertexShader, fragmentShader,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const batches: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  function dispose() {
    for (const batch of batches) {
      batch.removeFromParent();
      batch.geometry.dispose();
    }
    material.dispose();
    disposeTexture(texture);
  }
  try {
    for (const { anchor, data } of sources) {
      const geometry = createBillboards(data.emitters);
      if (!geometry) continue;
      const batch = new THREE.Mesh(geometry, material);
      batch.visible = false;
      anchor.add(batch);
      batches.push(batch);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  if (!batches.length) {
    dispose();
    return;
  }

  return {
    update(delta: number, enabled: boolean) {
      if (enabled) elapsed.value += delta;
      for (const batch of batches) batch.visible = enabled;
    },
    dispose,
  };
}
