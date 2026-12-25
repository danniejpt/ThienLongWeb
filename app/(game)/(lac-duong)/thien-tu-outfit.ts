import * as THREE from "three";
import { playerJoint } from "./character-model";

const LIGHT_COLOR = 0xc7dbff;
const FILL_COLOR = 0xe9f1ff;
const OUTFIT_MATERIAL = "冰雪2024时装";
const COLLAR_OFFSET = new THREE.Vector3(0.1, 0, 0.78);

export function createThienTuOutfitLight() {
  const light = new THREE.PointLight(FILL_COLOR, 0, 4.6, 0);
  light.name = "ThienTuOutfitLight";
  return light;
}

export function createThienTuOutfitShimmer(model: THREE.Object3D, light: THREE.PointLight) {
  const time = { value: 0 };
  const strength = { value: 0 };
  const hue = { value: new THREE.Color(LIGHT_COLOR) };
  const materials = new Map<THREE.Material, THREE.Material>();
  const bindings: { mesh: THREE.Mesh; material: THREE.Mesh["material"] }[] = [];

  function decorate(source: THREE.Material) {
    if (!(source instanceof THREE.MeshStandardMaterial) || !source.name.includes(OUTFIT_MATERIAL)) return source;
    const existing = materials.get(source);
    if (existing) return existing;
    const material = source.clone();
    material.customProgramCacheKey = () => source.customProgramCacheKey() + "|thien-tu-outfit";
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { outfitTime: time, outfitStrength: strength, outfitHue: hue });
      shader.fragmentShader = `
        uniform float outfitTime, outfitStrength;
        uniform vec3 outfitHue;
        ${shader.fragmentShader}
      `.replace("#include <opaque_fragment>", `
        #ifdef USE_MAP
          float sweep = 1.0 - smoothstep(0.045, 0.22,
            abs(fract(dot(vMapUv, vec2(0.42, 0.58)) - outfitTime * 0.19) - 0.5));
          vec2 tile = vMapUv * 31.0;
          float seed = fract(dot(floor(tile), vec2(0.75487767, 0.56984030)));
          float twinkle = smoothstep(0.9, 1.0, cos(seed * 6.2831853 + outfitTime * 2.4));
          float glint = 1.0 - smoothstep(0.02, 0.16, length(fract(tile) - 0.5));
          float edge = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
          float brightness = clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
          float fabricGlow = 0.075 + 0.24 * smoothstep(0.08, 0.78, brightness);
          float sheen = (0.12 * sweep + 0.05 * edge * edge + 0.28 * glint * twinkle)
            * mix(0.45, 1.0, brightness);
          vec3 headroom = clamp(vec3(1.0) - outgoingLight, vec3(0.0), vec3(1.0));
          outgoingLight += outfitHue * outfitStrength * min(fabricGlow + sheen, 0.43) * headroom;
        #endif
        #include <opaque_fragment>
      `);
    };
    materials.set(source, material);
    return material;
  }

  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const old = object.material;
    const next = Array.isArray(old) ? old.map(decorate) : decorate(old);
    if (Array.isArray(old) ? (Array.isArray(next) && next.every((material, index) => material === old[index])) : next === old) return;
    bindings.push({ mesh: object, material: old });
    object.material = next;
  });
  if (!bindings.length) return;

  const head = playerJoint(model, "m_Bip01_Head");
  const chest = playerJoint(model, "m_Bip01_Spine1");
  const headPosition = new THREE.Vector3();
  const forwardOffset = new THREE.Vector3();
  const facing = new THREE.Quaternion();
  return {
    update(now: number, delta: number, position: THREE.Vector3 | undefined, effectsEnabled: boolean, nightAmount = 0) {
      time.value = now / 1_000;
      const targetStrength = (effectsEnabled ? 1 : 0.55) * THREE.MathUtils.lerp(0.7, 1, nightAmount);
      strength.value = THREE.MathUtils.damp(strength.value, position ? targetStrength : 0, 12, delta);
      if (position) {
        if (head) {
          head.getWorldPosition(headPosition);
          if (chest) chest.getWorldPosition(light.position).lerp(headPosition, 0.72);
          else light.position.copy(headPosition).y -= 0.12;
        } else {
          model.getWorldPosition(light.position).y += 1.55;
        }
        // A source in front of the animated collar reaches the face and the paving below.
        model.getWorldQuaternion(facing);
        light.position.add(forwardOffset.copy(COLLAR_OFFSET).applyQuaternion(facing));
      }
      light.distance = effectsEnabled ? 4.6 : 3.7;
      const pulse = 1 + 0.07 * Math.sin(time.value * 2.1);
      const spill = effectsEnabled ? THREE.MathUtils.lerp(0.42, 1.28, nightAmount)
        : THREE.MathUtils.lerp(0.28, 0.72, nightAmount);
      light.intensity = THREE.MathUtils.damp(light.intensity, position ? spill * pulse : 0, 10, delta);
      if (light.intensity < 0.01) light.intensity = 0;
    },
    dispose() {
      for (const { mesh, material } of bindings) mesh.material = material;
      for (const material of materials.values()) material.dispose();
    },
  };
}
