import * as THREE from "three";
import { SOUL_VISUALS, SOULS } from "../../../lib/lac-duong-combat/martial-soul";
import type { DamageChannel } from "../../../lib/lac-duong-combat/model";
import { PHANTOM_VISUALS, PHANTOMS } from "../../../lib/lac-duong-combat/phantom-soul";

/** Light around a martial soul or phantom and the way it strikes. Nội suy: the original table that ties effects to these
 * models is missing, so the colours, the number of motes and the movement here are ours. They do not change any combat value. */

const COLORS: Readonly<Record<DamageChannel, number>> = { external: 0xffc044, internal: 0x4fe6c0, ice: 0x5cb8ff, fire: 0xff6a2a, mystic: 0xb072ff, poison: 0x74e04a };
/** Motes by how far the soul has come. The first one is the halo. */
const MOTES = [16, 28, 42];
const HALO = [0.55, 0.75, 0.95];
const GLOW = [0.5, 0.7, 0.9];
const FADE_FROM = 14, FADE_TO = 24;

export type SoulAuraStyle = { channel: DamageChannel; tier: number };
export function soulAuraStyle(visual: number): SoulAuraStyle | undefined {
  for (const { itemId, side } of Object.values(SOULS)) {
    const tier = SOUL_VISUALS[itemId].indexOf(visual);
    if (tier >= 0) return { channel: side, tier };
  }
  for (const { id, channel } of Object.values(PHANTOMS)) {
    const tier = visual - PHANTOM_VISUALS[id];
    if (tier >= 0 && tier < MOTES.length) return { channel, tier };
  }
}

export const SOUL_STRIKE_MS = 560;
/** How far a strike has carried the soul forward, from 0 to 1 and back, and how far it has spun. */
export function soulStrike(elapsedMs: number | undefined) {
  if (elapsedMs === undefined || !(elapsedMs > 0 && elapsedMs < SOUL_STRIKE_MS)) return;
  const t = elapsedMs / SOUL_STRIKE_MS;
  // Out in a third of the time, back in the rest.
  const reach = t < 0.35 ? 1 - (1 - t / 0.35) ** 2 : 1 - THREE.MathUtils.smoothstep(t, 0.35, 1);
  return { reach, turn: Math.PI * 2 * THREE.MathUtils.smoothstep(t, 0, 1) };
}

export function createSoulAura({ channel, tier }: SoulAuraStyle) {
  const count = MOTES[tier] + 1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.7);
  const uniforms = {
    time: { value: 0 }, opacity: { value: 0 }, strike: { value: 0 }, pixels: { value: 1 },
    halo: { value: HALO[tier] }, orbit: { value: tier ? 1 : 0 }, color: { value: new THREE.Color(COLORS[channel]) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      uniform float time, strike, pixels, halo, orbit;
      varying float vGlow, vHalo;
      void main() {
        float index = float(gl_VertexID), seed = index * 0.618034, size;
        vec3 p = vec3(0.0);
        if (gl_VertexID == 0) {
          size = halo * (1.0 + 0.08 * sin(time * 2.4) + 0.35 * strike);
          vGlow = 0.34 + 0.05 * sin(time * 2.4) + 0.3 * strike;
          vHalo = 1.0;
        } else if (orbit > 0.5 && mod(index, 2.0) > 0.5) {
          // Two tilted rings that turn against each other.
          float way = mod(index, 4.0) > 1.5 ? -1.0 : 1.0, angle = way * time * (1.5 + 3.0 * strike) + seed * 6.283185;
          float radius = 0.3 + 0.12 * strike;
          p = vec3(cos(angle), 0.45 * way * cos(angle), sin(angle)) * radius;
          size = 0.05 + 0.02 * fract(seed * 5.7);
          vGlow = 0.75 + 0.25 * sin(time * 4.0 + seed * 20.0);
          vHalo = 0.0;
        } else {
          float life = fract(seed + time * (0.22 + 0.16 * fract(seed * 7.31)));
          float angle = 6.283185 * seed + 2.2 * life, radius = mix(0.2, 0.07, life) + 0.07 * fract(seed * 3.79) + 0.1 * strike;
          p = vec3(cos(angle) * radius, -0.22 + 0.62 * life, sin(angle) * radius);
          size = 0.04 + 0.03 * fract(seed * 2.4);
          vGlow = smoothstep(0.0, 0.2, life) * (1.0 - smoothstep(0.45, 1.0, life));
          vHalo = 0.0;
        }
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * size / gl_Position.w, 1.5, 512.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      varying float vGlow, vHalo;
      void main() {
        float radius = length(2.0 * gl_PointCoord - 1.0);
        float bloom = 1.0 - smoothstep(0.0, 1.0, radius);
        float core = (1.0 - smoothstep(0.05, 0.45, radius)) * (1.0 - vHalo);
        gl_FragColor = vec4(mix(color, vec3(1.0), 0.65 * core), opacity * vGlow * (bloom * bloom + 0.5 * core));
        #include <colorspace_fragment>
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "soul-aura";
  points.visible = false;
  const viewport = new THREE.Vector4(), at = new THREE.Vector3(), eye = new THREE.Vector3();
  points.onBeforeRender = renderer => { uniforms.pixels.value = renderer.getCurrentViewport(viewport).w / 2; };

  return {
    points,
    /** Strength of the running strike from 0 to 1. */
    update(delta: number, shown: boolean, strike: number, camera?: THREE.Camera) {
      const distance = camera ? at.setFromMatrixPosition(points.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) : 0;
      uniforms.opacity.value = GLOW[tier] * (1 - THREE.MathUtils.smoothstep(distance, FADE_FROM, FADE_TO));
      points.visible = shown && uniforms.opacity.value > 0.01;
      if (!points.visible) return;
      uniforms.time.value += delta;
      uniforms.strike.value = strike;
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
