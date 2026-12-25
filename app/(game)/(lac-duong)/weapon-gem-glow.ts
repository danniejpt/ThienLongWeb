import * as THREE from "three";
import { GEM_ITEMS } from "./equipment-state";
import client from "./weapon-gem-client.json";

type Hand = "right" | "left";
type GlowPoints = { start: number[]; end: number[] };
type ById<T> = Partial<Record<number, T>>;

const glowData: {
  effectByGemType: ById<ById<number>>;
  opacityByLevel: ById<number>;
  opacityByItem: ById<number>;
  palettes: ById<string[]>;
  weaponPoints: ById<Partial<Record<Hand, GlowPoints>>>;
} = client;

const vertexShader = /* glsl */ `
  uniform vec3 glowStart;
  uniform vec3 glowEnd;
  uniform float halfWidth;
  varying vec2 glowUv;

  void main() {
    glowUv = uv;
    vec3 start = (modelViewMatrix * vec4(glowStart, 1.0)).xyz;
    vec3 end = (modelViewMatrix * vec4(glowEnd, 1.0)).xyz;
    vec2 axis = end.xy - start.xy;
    float lengthOnScreen = length(axis);
    vec2 forward = lengthOnScreen > 0.00001 ? axis / lengthOnScreen : vec2(0.0, 1.0);
    vec2 across = vec2(forward.y, -forward.x);
    float scale = length(modelViewMatrix[0].xyz);

    vec3 center = mix(start, end, uv.y);
    center.xy += (across * (uv.x * 2.0 - 1.0) + forward * (uv.y * 2.0 - 1.0)) * halfWidth * scale;
    center.z += min(halfWidth * 0.25, 4.0) * scale;
    gl_Position = projectionMatrix * vec4(center, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 glowColor;
  uniform vec3 accentColor;
  uniform float strength;
  uniform float elapsed;
  varying vec2 glowUv;

  void main() {
    float across = glowUv.x * 2.0 - 1.0;
    float along = glowUv.y;
    float taper = smoothstep(0.0, 0.19, along) * (1.0 - smoothstep(0.79, 1.0, along));
    float veil = exp(-4.4 * across * across) * (1.0 - smoothstep(0.7, 1.0, abs(across)));
    float drift = across + sin(along * 14.0 - elapsed * 3.8) * 0.22;
    float strand = exp(-41.0 * drift * drift);

    float glints = 0.0;
    for (int i = 0; i < 5; ++i) {
      float seed = float(i);
      float travel = fract(elapsed * (0.36 + 0.045 * seed) + seed * 0.38);
      vec2 center = vec2(0.55 * sin(seed * 2.4 + elapsed * 1.4), 0.08 + 0.84 * travel);
      vec2 offset = (vec2(across, along) - center) * vec2(13.0, 37.0);
      glints += exp(-dot(offset, offset)) * sin(travel * 3.14159);
    }
    float pulse = 0.87 + 0.13 * sin(elapsed * 3.1 + along * 7.0);
    float opacity = taper * strength * (0.44 * veil * pulse + 0.30 * strand + 0.75 * glints);
    vec3 color = mix(glowColor, accentColor, min(1.0, 0.46 * strand + glints));
    gl_FragColor = vec4(color, min(1.0, opacity));
    #include <colorspace_fragment>
  }
`;

export function createWeaponGemGlow(weaponId: number, right: THREE.Object3D, left?: THREE.Object3D) {
  const points = glowData.weaponPoints[weaponId];
  if (!points?.right) return;

  const geometry = new THREE.PlaneGeometry();
  const elapsed = { value: 0 };
  const glowColor = { value: new THREE.Color() };
  const accentColor = { value: new THREE.Color() };
  const strength = { value: 0 };
  const meshes: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  let enabled = false;

  function attach(parent: THREE.Object3D, segment: GlowPoints) {
    const glowStart = new THREE.Vector3().fromArray(segment.start);
    const glowEnd = new THREE.Vector3().fromArray(segment.end);
    const halfWidth = THREE.MathUtils.clamp(glowStart.distanceTo(glowEnd) * 0.22, 13, 23);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        elapsed, glowColor, accentColor, strength,
        glowStart: { value: glowStart }, glowEnd: { value: glowEnd }, halfWidth: { value: halfWidth },
      },
      vertexShader, fragmentShader, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "weapon-gem-glow";
    mesh.visible = false;
    // The shader positions the billboard between two points on the weapon.
    mesh.frustumCulled = false;
    parent.add(mesh);
    meshes.push(mesh);
  }

  attach(right, points.right);
  if (left && points.left) attach(left, points.left);

  function updateVisibility() {
    for (const mesh of meshes) mesh.visible = enabled && strength.value > 0;
  }

  return {
    setGem(itemId?: number) {
      const gem = itemId === undefined ? undefined : GEM_ITEMS.get(itemId);
      const effect = gem && glowData.effectByGemType[gem.typeCode]?.[gem.gemIndex];
      const palette = effect === undefined ? undefined : glowData.palettes[effect];
      const opacity = gem && (glowData.opacityByItem[gem.itemId] ?? glowData.opacityByLevel[gem.level]);
      strength.value = 0;
      if (palette && opacity !== undefined) {
        glowColor.value.set(palette[0]);
        accentColor.value.set(palette[1]);
        // Keep low-level gems visible against the brighter WebGL scene.
        strength.value = THREE.MathUtils.lerp(0.44, 1, opacity / 255);
      }
      updateVisibility();
    },
    update(delta: number, visible: boolean) {
      if (visible && strength.value > 0) elapsed.value += delta;
      if (visible === enabled) return;
      enabled = visible;
      updateVisibility();
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.material.dispose();
      }
      geometry.dispose();
    },
  };
}
