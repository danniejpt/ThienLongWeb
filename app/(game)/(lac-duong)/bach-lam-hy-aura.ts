import * as THREE from "three";
import type { SongshanMob } from "@/lib/lac-duong-combat/songshan";

const JADE = new THREE.Color(0x8ff7dc);
const GOLD = new THREE.Color(0xffd996);

export function createBachLamHyLight() {
  const light = new THREE.PointLight(JADE, 0, 3.7, 0);
  light.name = "BachLamHyNightLight";
  return light;
}

export function createBachLamHyWisps(height: number) {
  const color = { value: JADE.clone() };
  const time = { value: 0 };
  const opacity = { value: 0 };
  const radius = height * 0.4;
  const geometry = new THREE.RingGeometry(radius * 0.69, radius, 56);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    uniforms: { auraTime: time, auraColor: color, auraOpacity: opacity },
    vertexShader: `
      uniform float auraTime;
      varying vec2 vAuraUv;
      void main() {
        vAuraUv = uv;
        vec3 point = position;
        point.z += 0.13 * sin(atan(position.y, position.x) * 2.0 - auraTime * 1.7);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
      }
    `,
    fragmentShader: `
      uniform float auraTime, auraOpacity;
      uniform vec3 auraColor;
      varying vec2 vAuraUv;
      float wisp(float progress, float extent) {
        return smoothstep(0.0, 0.035, progress) * (1.0 - smoothstep(0.045, extent, progress));
      }
      void main() {
        vec2 offset = vAuraUv * 2.0 - 1.0;
        float direction = atan(offset.y, offset.x) / 6.2831853;
        float radius = length(offset);
        float band = smoothstep(0.69, 0.85, radius) * (1.0 - smoothstep(0.85, 1.0, radius));
        float leading = wisp(fract(direction + auraTime * 0.15), 0.24);
        float trailing = wisp(fract(0.47 - direction + auraTime * 0.095), 0.18) * 0.58;
        float light = max(leading, trailing);
        gl_FragColor = vec4(mix(auraColor, vec3(1.0), light * 0.38), auraOpacity * light * band);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height * 0.29;
  mesh.raycast = () => undefined;
  return {
    mesh,
    prepareFirstDraw(scene: THREE.Scene) {
      // A zero-opacity draw initializes the program while the map is still loading.
      const afterRender = mesh.onAfterRender;
      mesh.frustumCulled = false;
      scene.add(mesh);
      mesh.onAfterRender = () => {
        if (mesh.parent === scene) mesh.removeFromParent();
        mesh.frustumCulled = true;
        mesh.onAfterRender = afterRender;
      };
    },
    update(seconds: number, tint: THREE.Color, alpha: number, scale: number) {
      time.value = seconds;
      color.value.copy(tint);
      opacity.value = alpha;
      mesh.visible = alpha > 0.01;
      mesh.scale.setScalar(scale);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function createBachLamHyAura(root: THREE.Group, model: THREE.Object3D, height: number, light: THREE.PointLight,
  wisps: ReturnType<typeof createBachLamHyWisps>) {
  const strength = { value: 0 };
  const nightGlow = { value: 0 };
  const color = { value: JADE.clone() };
  const materials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  const originals: { mesh: THREE.Mesh; material: THREE.Mesh["material"] }[] = [];

  function withRim(source: THREE.Material) {
    if (!(source instanceof THREE.MeshStandardMaterial)) return source;
    const existing = materials.get(source);
    if (existing) return existing;
    const material = source.clone();
    const key = source.customProgramCacheKey();
    material.customProgramCacheKey = () => `${key}|bach-lam-hy-rim`;
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { bossRimStrength: strength, bossNightGlow: nightGlow, bossRimColor: color });
      shader.fragmentShader = `uniform float bossRimStrength, bossNightGlow;\nuniform vec3 bossRimColor;\n${shader.fragmentShader}`
        .replace("#include <opaque_fragment>", `
          float bossFacing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
          float rim = bossRimStrength * pow(1.0 - bossFacing, 2.7);
          float fabric = smoothstep(0.08, 0.76, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
          vec3 headroom = clamp(vec3(1.0) - outgoingLight * 0.55, vec3(0.24), vec3(1.0));
          outgoingLight += bossRimColor * (rim + bossNightGlow * (0.06 + 0.18 * fabric) * headroom);
          #include <opaque_fragment>
        `);
    };
    materials.set(source, material);
    return material;
  }

  // NPC instances share their asset materials. Use local copies for the animated rim uniforms.
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const material = object.material;
    const next = Array.isArray(material) ? material.map(withRim) : withRim(material);
    const same = Array.isArray(material) && Array.isArray(next)
      ? next.every((entry, index) => entry === material[index]) : next === material;
    if (same) return;
    originals.push({ mesh: object, material });
    object.material = next;
  });

  root.add(wisps.mesh);
  let seconds = 0;
  let emphasis = 0;

  return {
    update(mob: SongshanMob, now: number, delta: number, nightAmount: number, effectsEnabled: boolean) {
      seconds += delta;
      const fade = mob.phase === "dead" ? 1 - THREE.MathUtils.smoothstep(now - mob.phaseAt, 0, 420) : 1;
      const cast = mob.cast;
      const charge = cast ? 0.25 + 0.55 * THREE.MathUtils.smoothstep(now, cast.startedAt, cast.endsAt) : 0;
      const age = mob.strike && !mob.danger ? now - mob.strike.startedAt : Infinity;
      const release = THREE.MathUtils.smoothstep(age, 0, 85) * (1 - THREE.MathUtils.smoothstep(age, 85, 450));
      emphasis = THREE.MathUtils.damp(emphasis, Math.max(charge, release), 12, delta);
      color.value.lerpColors(JADE, GOLD, emphasis * 0.68);
      const night = THREE.MathUtils.smoothstep(nightAmount, 0.10, 0.92);
      nightGlow.value = fade * night;
      strength.value = fade * (0.21 + emphasis * 0.3 + night * 0.14);
      wisps.update(seconds, color.value, fade * (0.32 + emphasis * 0.25 + night * 0.16),
        1 + emphasis * 0.07 + night * 0.05);
      light.intensity = effectsEnabled ? nightGlow.value * (0.84 + 0.1 * Math.sin(seconds * 2.1)) : 0;
      if (light.intensity > 0) root.localToWorld(light.position.set(0, height * 0.19, 0));
    },
    dispose() {
      if (wisps.mesh.parent === root) wisps.mesh.removeFromParent();
      for (const original of originals) original.mesh.material = original.material;
      for (const decorated of materials.values()) decorated.dispose();
    },
  };
}
