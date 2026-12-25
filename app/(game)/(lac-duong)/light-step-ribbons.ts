import * as THREE from "three";

type SourceRibbon = {
  attachTime: number;
  bone: string;
  offset: [number, number, number];
  rotation: [number, number, number, number];
  pointCount: number;
  lifeTime: number;
  vertexLifeTime?: number;
  width: number;
  startColor: [number, number, number, number];
  endColor: [number, number, number, number];
  startAlpha: number;
  endAlpha: number;
  fadeInTime: number;
  fadeOutTime: number;
  interpolationSteps: number;
  interpolated: boolean;
};

export type LightStepRibbonConfig = {
  actions: readonly string[];
  material: string;
  texture: number;
  ribbons: readonly SourceRibbon[];
};

export type LightStepRibbonPhase = {
  key: string | number;
  action: string;
  elapsedMs: number;
  clipDurationMs: number;
};

const WORLD_UNIT = 0.01;
const MS_PER_SECOND = 1000;
const FLOAT32_EPSILON = 2 ** -23;

const VERTEX_SHADER = /* glsl */`
  attribute vec3 ribbonColor;
  varying vec3 diffuseColor;
  varying vec2 textureCoordinate;

  void main() {
    diffuseColor = ribbonColor;
    textureCoordinate = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */`
  uniform sampler2D ribbonMap;
  varying vec3 diffuseColor;
  varying vec2 textureCoordinate;

  void main() {
    vec3 texel = texture2D(ribbonMap, textureCoordinate).rgb;
    gl_FragColor = vec4(texel * diffuseColor, 1.0);
  }
`;

type RibbonSample = { inner: THREE.Vector3; outer: THREE.Vector3; timeMs: number };
type RibbonEdge = "inner" | "outer";

function interpolateEdge(samples: RibbonSample[], edge: RibbonEdge, position: number, result: THREE.Vector3) {
  const last = samples.length - 1;
  const index = Math.floor(position);
  const first = samples[index][edge];
  if (index === last) return result.copy(first);
  const second = samples[index + 1][edge];
  const closed = samples[0][edge].equals(samples[last][edge]);
  const before = index ? samples[index - 1][edge] : closed ? samples[last - 1][edge] : first;
  const after = index + 2 <= last ? samples[index + 2][edge] : closed ? samples[1][edge] : second;
  const t = position - index;
  const t2 = t * t;
  const t3 = t2 * t;
  const firstTangent = (t3 - 2 * t2 + t) * 0.5;
  const secondTangent = (t3 - t2) * 0.5;
  return result.copy(first).multiplyScalar(2 * t3 - 3 * t2 + 1 - secondTangent)
    .addScaledVector(second, -2 * t3 + 3 * t2 + firstTangent)
    .addScaledVector(before, -firstTangent)
    .addScaledVector(after, secondTangent);
}

// The client packs diffuse colors to bytes with Ogre's SSE ARGB conversion.
function packColor(channel: number) {
  const value = Math.fround(Math.fround(channel) * 255);
  const lower = Math.floor(value);
  const rounded = value - lower === 0.5 ? lower + (lower % 2) : Math.round(value);
  return THREE.MathUtils.clamp(rounded, 0, 255) / 255;
}

function createRibbon(source: SourceRibbon, material: THREE.ShaderMaterial) {
  const sampleLimit = Math.floor(source.pointCount / 2);
  const interpolation = source.interpolated ? source.interpolationSteps : 1;
  const sampleCount = sampleLimit * interpolation;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(sampleCount * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(sampleCount * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(sampleCount * 4), 2).setUsage(THREE.DynamicDrawUsage);
  const indices: number[] = [];
  for (let pair = 0; pair + 1 < sampleCount; pair++) {
    const vertex = pair * 2;
    indices.push(vertex, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
  }
  geometry.setAttribute("position", positions);
  geometry.setAttribute("ribbonColor", colors);
  geometry.setAttribute("uv", uv);
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `AnimationRibbon · ${source.bone}`;
  mesh.visible = false;
  mesh.frustumCulled = false;
  const [w, x, y, z] = source.rotation;
  const rotation = new THREE.Quaternion(x, y, z, w);
  const offset = new THREE.Vector3(...source.offset).multiplyScalar(WORLD_UNIT);
  const width = source.width * WORLD_UNIT;
  const boneOrientation = new THREE.Quaternion();
  const samples: RibbonSample[] = [];
  const spareSamples: RibbonSample[] = [];
  const point = new THREE.Vector3();
  let bone: THREE.Object3D | undefined;
  let elapsed = 0;
  let previousClipTime: number | undefined;
  let started = false;
  let startAlpha = 1;
  let endAlpha = 1;

  function clearHistory() {
    spareSamples.push(...samples.splice(0));
    mesh.visible = false;
    geometry.setDrawRange(0, 0);
  }

  function clear() {
    clearHistory();
    started = false;
    elapsed = 0;
    previousClipTime = undefined;
    startAlpha = 1;
    endAlpha = 1;
    bone = undefined;
  }

  function updateAlpha() {
    if (Math.abs(source.startAlpha - 1) <= FLOAT32_EPSILON) {
      startAlpha = endAlpha = 1;
      return;
    }
    const progress = source.lifeTime > 0 ? elapsed / source.lifeTime : 0;
    if (progress < source.fadeInTime) {
      const fade = progress / source.fadeInTime;
      startAlpha *= fade;
      endAlpha *= fade;
    } else if (progress > source.fadeOutTime) {
      const fade = (1 - progress) / source.fadeOutTime;
      startAlpha *= fade;
      endAlpha *= fade;
    } else {
      startAlpha = source.startAlpha;
      endAlpha = source.endAlpha;
    }
  }

  function color(vertex: number, rgb: SourceRibbon["startColor"], brightness: number) {
    colors.setXYZ(vertex, packColor(rgb[0] * brightness), packColor(rgb[1] * brightness), packColor(rgb[2] * brightness));
  }

  function update(nowMs: number, deltaMs: number, phase: LightStepRibbonPhase) {
    if (!bone || sampleLimit < 2 || interpolation < 1) return;
    const attachMs = source.attachTime * phase.clipDurationMs;
    const previous = previousClipTime ?? 0;
    previousClipTime = phase.elapsedMs;
    const reached = phase.elapsedMs < previous
      ? attachMs >= previous || attachMs < phase.elapsedMs
      : previous <= attachMs && attachMs < phase.elapsedMs;
    if (reached) {
      // A new activation resets the lifetime while keeping any existing vertex history.
      started = true;
      elapsed = 0;
    }
    if (!started) return;
    elapsed += deltaMs / MS_PER_SECOND;
    if (source.lifeTime > 0 && elapsed >= source.lifeTime) {
      clearHistory();
      return;
    }
    const vertexLifeMs = (source.vertexLifeTime ?? 0) * MS_PER_SECOND;
    while (samples.length && (samples.length >= sampleLimit ||
      (vertexLifeMs > 0 && nowMs - samples[samples.length - 1].timeMs >= vertexLifeMs))) {
      spareSamples.push(samples.pop()!);
    }
    const sample = spareSamples.pop() ?? { inner: new THREE.Vector3(), outer: new THREE.Vector3(), timeMs: 0 };
    sample.timeMs = nowMs;
    bone.getWorldQuaternion(boneOrientation);
    bone.getWorldPosition(sample.inner).add(point.copy(offset).applyQuaternion(boneOrientation));
    boneOrientation.multiply(rotation);
    sample.outer.set(1, 0, 0).applyQuaternion(boneOrientation).normalize().multiplyScalar(width).add(sample.inner);
    samples.unshift(sample);
    updateAlpha();
    if (samples.length < 2) return;

    const pairs = samples.length * interpolation;
    for (let pair = 0; pair < pairs; pair++) {
      const u = pair / (pairs - 1);
      const i = pair * 2;
      const position = u * (samples.length - 1);
      const inner = source.interpolated ? interpolateEdge(samples, "inner", position, point) : samples[pair].inner;
      positions.setXYZ(i, inner.x, inner.y, inner.z);
      const outer = source.interpolated ? interpolateEdge(samples, "outer", position, point) : samples[pair].outer;
      positions.setXYZ(i + 1, outer.x, outer.y, outer.z);
      color(i, source.endColor, endAlpha * (1 - u));
      color(i + 1, source.startColor, startAlpha * (1 - u));
      uv.setXY(i, u, 1);
      uv.setXY(i + 1, u, 0);
    }
    positions.needsUpdate = colors.needsUpdate = uv.needsUpdate = true;
    geometry.setDrawRange(0, (pairs - 1) * 6);
    mesh.visible = true;
  }

  return { mesh, clear, update, bind(root: THREE.Object3D) { bone = root.getObjectByName(source.bone); } };
}

export function createLightStepRibbons(parent: THREE.Object3D, config: LightStepRibbonConfig, texture: THREE.Texture) {
  const material = new THREE.ShaderMaterial({
    name: config.material,
    uniforms: { ribbonMap: { value: texture } },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });
  const actions = new Set(config.actions);
  const ribbons = config.ribbons.map(ribbon => createRibbon(ribbon, material));
  for (const { mesh } of ribbons) parent.add(mesh);
  let instance: LightStepRibbonPhase["key"] | undefined;
  let action: string | undefined;
  let actor: THREE.Object3D | undefined;
  let previousTime: number | undefined;
  let disposed = false;

  function clearRibbons() {
    instance = action = actor = undefined;
    for (const ribbon of ribbons) ribbon.clear();
  }

  function clear() {
    previousTime = undefined;
    clearRibbons();
  }

  return {
    update(nowMs: number, actorRoot?: THREE.Object3D, phase?: LightStepRibbonPhase) {
      if (disposed) return;
      const deltaMs = previousTime === undefined ? 0 : Math.max(0, nowMs - previousTime);
      previousTime = nowMs;
      if (!actorRoot || !phase || !actions.has(phase.action)) {
        if (instance !== undefined) clearRibbons();
        return;
      }
      if (instance !== phase.key || actor !== actorRoot || action !== phase.action) {
        clearRibbons();
        instance = phase.key;
        action = phase.action;
        actor = actorRoot;
        for (const ribbon of ribbons) ribbon.bind(actorRoot);
      }
      actorRoot.updateWorldMatrix(true, true);
      for (const ribbon of ribbons) ribbon.update(nowMs, deltaMs, phase);
    },
    clear,
    dispose() {
      if (disposed) return;
      disposed = true;
      clear();
      material.dispose();
      for (const { mesh } of ribbons) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    },
  };
}
