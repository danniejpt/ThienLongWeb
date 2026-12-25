import * as THREE from "three";

export function createHoaniniAura(model: THREE.Object3D, spill: THREE.PointLight) {
  const night = { value: 0 };
  const shimmer = { value: 0 };
  const time = { value: 0 };
  const restore: (() => void)[] = [];

  model.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial) || !object.material.map) return;
    const source = object.material;
    const material = source.clone();
    material.customProgramCacheKey = () => source.customProgramCacheKey() + "|hoanini-embroidery";
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { hoaniniNight: night, hoaniniShimmer: shimmer, hoaniniTime: time });
      shader.vertexShader = `varying float vHoaniniHeight;\n${shader.vertexShader}`.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vHoaniniHeight = position.y;
      `);
      // The face fill follows the painted skin tones. Glints stay on the clothing UVs.
      shader.fragmentShader = `
        uniform float hoaniniNight, hoaniniShimmer, hoaniniTime;
        varying float vHoaniniHeight;
        ${shader.fragmentShader}
      `.replace("#include <opaque_fragment>", `
        vec3 base = diffuseColor.rgb;
        float face = smoothstep(1.50, 1.62, vHoaniniHeight);
        outgoingLight += base * hoaniniNight * mix(0.10, 0.40, face);

        float robe = smoothstep(0.13, 0.23, vHoaniniHeight) * (1.0 - smoothstep(1.43, 1.53, vHoaniniHeight));
        if (hoaniniShimmer > 0.0) {
          vec2 weave = vMapUv * 72.0;
          vec2 cell = floor(weave);
          vec2 point = abs(fract(weave) - 0.5);
          float footprint = length(fwidth(weave));
          float seed = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float pulse = max(0.0, cos(hoaniniTime * (1.5 + 1.1 * seed) + 6.2831853 * seed));
          float blink = pow(pulse, 10.0) * smoothstep(0.69, 0.98, seed);
          float core = 1.0 - smoothstep(0.07, 0.21, length(point));
          float rays = exp(-43.0 * min(point.x, point.y)) * (1.0 - smoothstep(0.04, 0.39, max(point.x, point.y)));
          float glint = blink * (core + 0.59 * rays) * (1.0 - smoothstep(0.22, 0.92, footprint));

          float skin = smoothstep(0.10, 0.24, base.r - base.g) * smoothstep(0.13, 0.28, base.r - base.b);
          float thread = smoothstep(0.13, 0.48, dot(base, vec3(0.2126, 0.7152, 0.0722)));
          float warm = smoothstep(0.02, 0.24, base.r - base.b);
          vec3 tint = mix(vec3(0.64, 0.69, 1.0), vec3(1.0, 0.77, 0.46), warm);
          float edge = 1.0 - clamp(abs(dot(nonPerturbedNormal, normalize(vViewPosition))), 0.0, 1.0);
          float wave = 0.5 + 0.5 * sin(vHoaniniHeight * 8.0 - hoaniniTime * 1.7);
          float sweep = thread * (0.035 + 0.13 * wave * wave) + 0.14 * edge * edge * edge;
          vec3 headroom = clamp(1.0 - 0.48 * outgoingLight, 0.30, 1.0);
          outgoingLight += tint * robe * (1.0 - skin) * hoaniniShimmer * headroom * (sweep + 1.7 * glint * thread);
        }
        #include <opaque_fragment>
      `);
    };
    object.material = material;
    restore.push(() => {
      object.material = source;
      material.dispose();
    });
  });

  return {
    update(delta: number, nightAmount: number, effectsEnabled: boolean, distance: number) {
      night.value = THREE.MathUtils.smoothstep(nightAmount, 0.12, 0.95);
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 12, 22);
      shimmer.value = fade * (effectsEnabled ? 0.31 + 0.79 * night.value : 0.15 + 0.19 * night.value);
      time.value += delta;
      spill.intensity = fade * night.value * (effectsEnabled ? 1.42 : 0.82) * (0.96 + 0.04 * Math.sin(time.value * 1.7));
      if (spill.intensity > 0) model.localToWorld(spill.position.set(0.06, 0.88, 0.53));
    },
    dispose() {
      for (const reset of restore) reset();
    },
  };
}
