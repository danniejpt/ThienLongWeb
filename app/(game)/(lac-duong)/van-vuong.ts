import * as THREE from "three";
import { CLIENT_ASSET_ROOT } from "./game-maps";

export const VAN_VUONG = {
  id: "van-vuong",
  name: "Văn Vương",
  title: "Đại Sứ Lạc Dương",
  point: { x: 193, z: 318 },
  heading: -1.57,
  model: { url: CLIENT_ASSET_ROOT + "npc-van-vuong.glb", idle: "idle", scale: 1.1 },
} as const;

const SPARK_COUNT = 16;

export function createVanVuongAura(root: THREE.Group, model: THREE.Object3D) {
  const time = { value: 0 };
  const opacity = { value: 0 };
  const robeGlow = { value: 0 };
  const gold = { value: new THREE.Color(0xffc773) };
  const jade = { value: new THREE.Color(0x8af5df) };
  // The base-color texture provides a night fill with the NPC's own colors.
  const luminousMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  function lightCostume(source: THREE.Material) {
    if (!(source instanceof THREE.MeshStandardMaterial) || !source.map) return source;
    const existing = luminousMaterials.get(source);
    if (existing) return existing;
    const material = source.clone();
    material.emissiveMap = source.map;
    material.emissive.set(0xfff3eb);
    material.emissiveIntensity = 0;
    material.customProgramCacheKey = () => source.customProgramCacheKey() + "|van-vuong-robe";
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { vanVuongTime: time, vanVuongRobeGlow: robeGlow, vanVuongGold: gold, vanVuongJade: jade });
      // Mask the light in the rest pose so it follows the cloth through the idle animation.
      shader.vertexShader = `varying vec2 vVanVuongCloth;\n${shader.vertexShader}`.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vVanVuongCloth = position.xy;
      `);
      shader.fragmentShader = `
        uniform float vanVuongTime, vanVuongRobeGlow;
        uniform vec3 vanVuongGold, vanVuongJade;
        varying vec2 vVanVuongCloth;
        ${shader.fragmentShader}
      `.replace("#include <opaque_fragment>", `
        float robeHeight = vVanVuongCloth.y;
        float fromCenter = abs(vVanVuongCloth.x);
        float collar = mix(1.49, 1.60, smoothstep(0.075, 0.20, fromCenter));
        float cloth = smoothstep(0.22, 0.34, robeHeight) * (1.0 - smoothstep(collar, collar + 0.045, robeHeight));
        if (cloth > 0.0 && vanVuongRobeGlow > 0.0) {
          vec3 albedo = diffuseColor.rgb;
          float skin = smoothstep(0.038, 0.12, albedo.r - albedo.g) * smoothstep(0.07, 0.21, albedo.r - albedo.b);
          float brightness = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
          float embroidery = smoothstep(0.16, 0.48, brightness);
          float facing = clamp(abs(dot(nonPerturbedNormal, normalize(vViewPosition))), 0.0, 1.0);
          float edge = 1.0 - facing;
          float wave = 0.5 + 0.5 * cos(7.6 * robeHeight + 3.0 * fromCenter - 1.65 * vanVuongTime);
          float shimmer = wave * wave;
          vec3 rim = mix(vanVuongJade, vanVuongGold, 0.48 + 0.37 * wave) * edge * edge * edge * (0.47 + 0.28 * shimmer);
          vec3 trim = vanVuongGold * embroidery * (0.14 + 0.29 * shimmer);
          vec3 headroom = clamp(1.0 - 0.48 * outgoingLight, 0.30, 1.0);
          outgoingLight += vanVuongRobeGlow * cloth * (1.0 - skin) * (rim + trim) * headroom;
        }
        #include <opaque_fragment>
      `);
    };
    luminousMaterials.set(source, material);
    return material;
  }
  model.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.material = Array.isArray(object.material) ? object.material.map(lightCostume) : lightCostume(object.material);
    }
  });

  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 2.25).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    ...additive,
    uniforms: { time, opacity, gold, jade },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time, opacity;
      uniform vec3 gold, jade;
      varying vec2 vUv;
      void main() {
        vec2 p = 2.0 * vUv - 1.0;
        float radius = length(p);
        float angle = atan(p.y, p.x);
        float shimmer = 0.5 + 0.5 * cos(2.0 * angle - 1.3 * time);
        float pool = 0.29 * exp(-4.8 * radius * radius);
        float ring = exp(-69.0 * abs(radius - 0.59)) * (0.32 + 0.68 * shimmer * shimmer);
        float trace = exp(-85.0 * abs(radius - 0.74 + 0.028 * sin(3.0 * angle + time)));
        vec3 color = mix(gold, jade, clamp(trace * 0.76, 0.0, 1.0));
        float glow = (pool + ring + trace * (0.18 + 0.38 * (1.0 - shimmer))) * (1.0 - smoothstep(0.79, 1.0, radius));
        gl_FragColor = vec4(color, min(1.0, opacity * glow));
        #include <colorspace_fragment>
      }
    `,
  }));
  halo.position.y = 0.03;
  halo.visible = false;

  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARK_COUNT * 3), 3));
  sparkGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.3);
  const sparkMaterial = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { time, opacity, gold, jade, pixels: { value: 1 } },
    vertexShader: `
      uniform float time, pixels;
      varying float vLife, vTint;
      void main() {
        float seed = float(gl_VertexID) * 0.618034;
        float life = fract(seed + time * (0.14 + 0.12 * fract(seed * 7.31)));
        float angle = 6.283185 * seed + 1.8 * life;
        float radius = mix(0.82, 0.42, life) + 0.10 * fract(seed * 3.79);
        vec3 p = vec3(cos(angle) * radius, 0.05 + 1.32 * life, sin(angle) * radius);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixels * (0.065 + 0.04 * fract(seed * 2.4)) / -view.z, 2.0, 18.0);
        vLife = smoothstep(0.0, 0.18, life) * (1.0 - smoothstep(0.48, 1.0, life));
        vTint = step(0.70, fract(seed));
      }
    `,
    fragmentShader: `
      uniform float opacity;
      uniform vec3 gold, jade;
      varying float vLife, vTint;
      void main() {
        float radius = length(2.0 * gl_PointCoord - 1.0);
        float core = 1.0 - smoothstep(0.05, 0.44, radius);
        float bloom = (1.0 - smoothstep(0.0, 1.0, radius)) * 0.48;
        vec3 color = mix(mix(gold, jade, vTint), vec3(1.0), 0.7 * core);
        gl_FragColor = vec4(color, vLife * opacity * (0.52 * core + bloom));
        #include <colorspace_fragment>
      }
    `,
  });
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  sparks.visible = false;
  root.add(halo, sparks);

  return {
    update(delta: number, night: number, effectsEnabled: boolean, distance: number, pixels: number) {
      for (const material of luminousMaterials.values()) material.emissiveIntensity = 0.48 * night;
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 15, 25);
      robeGlow.value = fade * (0.49 + 0.53 * night) * (effectsEnabled ? 1 : 0.65);
      opacity.value = fade * (0.32 + 0.49 * night);
      halo.visible = opacity.value > 0.01;
      sparks.visible = halo.visible && effectsEnabled;
      if (halo.visible) time.value += delta;
      sparkMaterial.uniforms.pixels.value = pixels;
    },
    dispose() {
      sparks.removeFromParent();
      sparkGeometry.dispose();
      sparkMaterial.dispose();
    },
  };
}
