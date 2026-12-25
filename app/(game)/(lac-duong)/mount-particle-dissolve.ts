import * as THREE from "three";

export type NativeParticleDissolve = {
  texture: number;
  curve: number[][];
  colorA: [number, number, number];
  colorB: [number, number, number];
  params: [number, number, number, number];
  repeat: [number, number];
  softEdgeWidth: number;
  offset: [number, number];
  speed: [number, number];
};

export function applyParticleDissolve(material: THREE.Material, texture: THREE.Texture, source: NativeParticleDissolve) {
  const threshold = { value: 0 };
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|native-particle-dissolve";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      particleDissolveTexture: { value: texture },
      particleDissolveThreshold: threshold,
      particleDissolveRepeat: { value: new THREE.Vector2(...source.repeat) },
      particleDissolveEdges: { value: new THREE.Vector4(...source.params) },
      particleDissolveColorA: { value: new THREE.Vector3(...source.colorA) },
      particleDissolveColorB: { value: new THREE.Vector3(...source.colorB) },
      particleDissolveSoftWidth: { value: source.softEdgeWidth },
    });
    shader.fragmentShader = `
      uniform sampler2D particleDissolveTexture;
      uniform float particleDissolveThreshold, particleDissolveSoftWidth;
      uniform vec2 particleDissolveRepeat;
      uniform vec4 particleDissolveEdges;
      uniform vec3 particleDissolveColorA, particleDissolveColorB;
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      #include <opaque_fragment>
      float dissolveNoise = texture2D(particleDissolveTexture, vMapUv * particleDissolveRepeat).r;
      float dissolveAlpha = texture2D(particleDissolveTexture, vMapUv).a;
      float dissolveRemaining = dissolveNoise * dissolveAlpha - particleDissolveThreshold;
      if (dissolveRemaining < 0.0) discard;
      vec2 dissolveEdge = 1.0 - clamp((dissolveRemaining - particleDissolveEdges.xy) / particleDissolveEdges.zw, 0.0, 1.0);
      vec3 dissolveColor = sRGBTransferOETF(gl_FragColor).rgb;
      dissolveColor = mix(dissolveColor, particleDissolveColorA, dissolveEdge.x);
      dissolveColor = mix(dissolveColor, particleDissolveColorB, dissolveEdge.y);
      gl_FragColor.rgb = sRGBTransferEOTF(vec4(dissolveColor, 1.0)).rgb;
      float dissolveSoftness = max(1e-6, (particleDissolveSoftWidth + 0.001) * particleDissolveThreshold);
      gl_FragColor.a *= clamp(dissolveRemaining / dissolveSoftness, 0.0, 1.0);
    `);
  };
  material.needsUpdate = true;
  return threshold;
}
