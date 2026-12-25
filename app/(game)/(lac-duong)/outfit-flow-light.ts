import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

type Float4 = [number, number, number, number];
type FlowLight = {
  control: number;
  reflection: number;
  factor: Float4;
  nativeOnly?: boolean;
  outline?: { control: number; power: [number, number]; color: Float4 };
};

type OutfitScroll = {
  color: number;
  mask: number;
  offset: [number, number];
  speed: [number, number];
  emissive: [number, number, number];
  colorScale: number;
  blend: "add" | "zero one_minus_src_colour" | "alpha_blend";
  nativeOnly?: boolean;
};

export function applyNativeSurfaceLighting(material: THREE.MeshStandardMaterial) {
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;
  const cacheKey = previousCacheKey.call(material);
  material.customProgramCacheKey = () => cacheKey + "|outfit-native-surface-light";
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    // The client applies bounded surface lighting to the base texture, then draws the separate effect pass.
    shader.fragmentShader = shader.fragmentShader.replace(
      "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;",
      "vec3 outgoingLight = min(totalDiffuse + totalEmissiveRadiance, diffuseColor.rgb);",
    );
  };
  material.needsUpdate = true;
  return () => {
    material.onBeforeCompile = previousCompile;
    material.customProgramCacheKey = previousCacheKey;
    material.needsUpdate = true;
  };
}

export function createOutfitFlowLight(model: GLTF, scene = model.scene, nativeLighting = false,
  loadSharedTexture?: (index: number) => Promise<THREE.Texture>) {
  const materials = new Map<THREE.MeshStandardMaterial, FlowLight>();
  const scrolling = new Map<THREE.MeshStandardMaterial, OutfitScroll>();
  const emissiveFabric = new Set<THREE.MeshStandardMaterial>();
  const depthPasses: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; parent: THREE.Object3D }[] = [];
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) continue;
      const effect = material.userData.outfitFlowLight as FlowLight | undefined;
      if (effect) materials.set(material, effect);
      const scroll = material.userData.outfitScroll as OutfitScroll | undefined;
      if (scroll) scrolling.set(material, scroll);
      if (nativeLighting && material.emissiveMap === material.map) emissiveFabric.add(material);
    }
    const material = object.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || !material.map || !object.parent) return;
    const cutoff: unknown = material.userData.outfitDepthCutoff;
    if (typeof cutoff !== "number") return;
    // The native two-pass material writes depth at its alpha threshold before blending the fabric.
    const depth = new THREE.MeshBasicMaterial({
      map: material.map, alphaTest: cutoff, colorWrite: false, side: material.side,
    });
    const mesh = object.clone(false);
    mesh.material = depth;
    mesh.raycast = () => {};
    depthPasses.push({ mesh, material: depth, parent: object.parent });
  });
  if (!materials.size && !scrolling.size && !depthPasses.length && !emissiveFabric.size) return undefined;

  for (const { mesh, parent } of depthPasses) parent.add(mesh);

  const time = { value: 0 };
  const enabled = { value: true };
  const night = { value: 0 };
  const tint = { value: new THREE.Color(0) };
  const textures = new Map<number, Promise<THREE.Texture>>();
  const loaded = new Set<THREE.Texture>();
  const preparations: Promise<void>[] = [];
  const restoreMaterial: (() => void)[] = [];
  let disposed = false;

  function release(texture: THREE.Texture) {
    texture.dispose();
    if (!loadSharedTexture && typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }

  function loadTexture(index: number, colorSpace: THREE.ColorSpace) {
    let task = textures.get(index);
    if (!task) {
      task = (loadSharedTexture?.(index) ?? model.parser.getDependency("texture", index) as Promise<THREE.Texture>).then(texture => {
        if (disposed) {
          release(texture);
        } else {
          texture.colorSpace = colorSpace;
          texture.needsUpdate = true;
          loaded.add(texture);
        }
        return texture;
      });
      textures.set(index, task);
    }
    return task;
  }

  for (const material of emissiveFabric) restoreMaterial.push(applyNativeSurfaceLighting(material));

  for (const [material, effect] of materials) {
    const { outline, nativeOnly } = effect;
    preparations.push(Promise.all([
      loadTexture(effect.control, THREE.NoColorSpace),
      loadTexture(effect.reflection, nativeOnly ? THREE.NoColorSpace : THREE.SRGBColorSpace),
      outline && loadTexture(outline.control, THREE.NoColorSpace),
    ]).then(([control, reflection, outlineMap]) => {
      if (disposed) return;
      reflection.wrapS = reflection.wrapT = THREE.RepeatWrapping;
      const previousCompile = material.onBeforeCompile;
      const previousCacheKey = material.customProgramCacheKey;
      const cacheKey = previousCacheKey.call(material);
      material.customProgramCacheKey = () => `${cacheKey}|outfit-flow-light:${!!nativeOnly}:${!!outline}`;
      material.onBeforeCompile = (shader, renderer) => {
        previousCompile.call(material, shader, renderer);
        Object.assign(shader.uniforms, {
          outfitFlowTime: time,
          outfitFlowEnabled: enabled,
          outfitFlowNight: night,
          outfitFlowTint: tint,
          outfitFlowMask: { value: control },
          outfitFlowTexture: { value: reflection },
          outfitFlowFactor: { value: new THREE.Vector4(...effect.factor) },
        });
        if (outline && outlineMap) Object.assign(shader.uniforms, {
          outfitOutlineMask: { value: outlineMap },
          outfitOutlinePower: { value: new THREE.Vector2(...outline.power) },
          outfitOutlineColor: { value: new THREE.Vector4(...outline.color) },
        });
        shader.vertexShader = `varying vec3 vOutfitFlowNormal;\n${shader.vertexShader}`.replace(
          "#include <defaultnormal_vertex>",
          "#include <defaultnormal_vertex>\nvOutfitFlowNormal = normalize(objectNormal);",
        );
        const composition = nativeOnly ? `
          vec4 sampleColor = sRGBTransferOETF(vec4(outgoingLight, 1.0));
          sampleColor.rgb += flowColor * flowMask;
          ${outline ? `
          float facing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
          float exponent = outfitOutlinePower.y == 0.0 ? 1.0 : pow(facing, outfitOutlinePower.y);
          float rim = outfitOutlineColor.a * pow(1.0 - facing, outfitOutlinePower.x * exponent);
          vec4 outlineMask = texture2D(outfitOutlineMask, vMapUv);
          sampleColor.rgb += outfitOutlineColor.rgb * outlineMask.rgb * outlineMask.a * rim;
          diffuseColor.a = clamp(diffuseColor.a * (1.0 + rim), 0.0, 1.0);` : ""}
          outgoingLight = sRGBTransferEOTF(sampleColor).rgb;
        ` : `
          outgoingLight += flowColor * flowMask;
          float nightMask = flowMask * (2.0 - flowMask);
          vec3 highlight = min(flowColor * 1.9 + outfitFlowTint * 0.24, vec3(0.92));
          outgoingLight += highlight * nightMask * outfitFlowNight;
        `;
        shader.fragmentShader = `
          varying vec3 vOutfitFlowNormal;
          uniform bool outfitFlowEnabled;
          uniform float outfitFlowTime, outfitFlowNight;
          uniform sampler2D outfitFlowMask, outfitFlowTexture;
          uniform vec4 outfitFlowFactor;
          uniform vec3 outfitFlowTint;
          ${outline ? `uniform sampler2D outfitOutlineMask;
          uniform vec2 outfitOutlinePower;
          uniform vec4 outfitOutlineColor;` : ""}
          ${shader.fragmentShader}
        `.replace("#include <opaque_fragment>", `
          if (outfitFlowEnabled) {
            vec2 flowNormal = ${nativeOnly ? "normalize(vOutfitFlowNormal).xy" : "vOutfitFlowNormal.xy"};
            vec2 flowUV = flowNormal * outfitFlowFactor.xy + outfitFlowTime * outfitFlowFactor.zw * 0.1;
            float flowMask = texture2D(outfitFlowMask, vMapUv).r;
            vec3 flowColor = texture2D(outfitFlowTexture, flowUV).rgb;
            ${composition}
            ${outline && !nativeOnly ? `
            float facing = abs(dot(normal, normalize(vViewPosition)));
            float outlineMask = texture2D(outfitOutlineMask, vMapUv).r;
            float rim = pow(clamp(1.0 - facing + outfitOutlinePower.y, 0.0, 1.0), outfitOutlinePower.x);
            outgoingLight += outfitOutlineColor.rgb * outfitOutlineColor.a * rim * outlineMask;` : ""}
          }
          #include <opaque_fragment>
        `);
      };
      material.needsUpdate = true;
      restoreMaterial.push(() => {
        material.onBeforeCompile = previousCompile;
        material.customProgramCacheKey = previousCacheKey;
        material.needsUpdate = true;
      });
    }).catch(() => undefined));
  }

  for (const [material, effect] of scrolling) {
    const visible = material.visible;
    material.visible = false;
    restoreMaterial.push(() => { material.visible = visible; });
    preparations.push(Promise.all([
      loadTexture(effect.color, effect.nativeOnly ? THREE.NoColorSpace : THREE.SRGBColorSpace),
      loadTexture(effect.mask, THREE.NoColorSpace),
    ]).then(([texture, mask]) => {
      if (disposed) return;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.needsUpdate = true;
      const previousCompile = material.onBeforeCompile;
      const previousCacheKey = material.customProgramCacheKey;
      const cacheKey = previousCacheKey.call(material);
      const previousRender = {
        blending: material.blending, blendSrc: material.blendSrc, blendDst: material.blendDst,
        blendSrcAlpha: material.blendSrcAlpha, blendDstAlpha: material.blendDstAlpha,
        toneMapped: material.toneMapped, fog: material.fog, depthWrite: material.depthWrite,
      };
      const darken = effect.blend === "zero one_minus_src_colour";
      const alphaBlend = effect.blend === "alpha_blend";
      if (alphaBlend) {
        material.blending = THREE.NormalBlending;
        material.depthWrite = false;
      } else {
        material.blending = THREE.CustomBlending;
        material.blendSrc = darken ? THREE.ZeroFactor : THREE.OneFactor;
        material.blendDst = darken ? THREE.OneMinusSrcColorFactor : THREE.OneFactor;
        material.blendSrcAlpha = THREE.ZeroFactor;
        material.blendDstAlpha = THREE.OneFactor;
      }
      material.toneMapped = false;
      material.fog = false;
      material.customProgramCacheKey = () => `${cacheKey}|outfit-scroll:${!!effect.nativeOnly}:${alphaBlend}`;
      material.onBeforeCompile = (shader, renderer) => {
        previousCompile.call(material, shader, renderer);
        Object.assign(shader.uniforms, {
          outfitScrollTime: time,
          outfitScrollEnabled: enabled,
          outfitScrollMask: { value: mask },
          outfitScrollTexture: { value: texture },
          outfitScrollOffset: { value: new THREE.Vector2(...effect.offset) },
          outfitScrollSpeed: { value: new THREE.Vector2(...effect.speed) },
          outfitScrollEmission: { value: new THREE.Vector3(...effect.emissive).multiplyScalar(effect.colorScale) },
        });
        const uniforms = `
          uniform float outfitScrollTime;
          uniform bool outfitScrollEnabled;
          uniform sampler2D outfitScrollMask, outfitScrollTexture;
          uniform vec2 outfitScrollOffset, outfitScrollSpeed;
          uniform vec3 outfitScrollEmission;
        `;
        if (alphaBlend) {
          // The native Mtl_Model_TwoTex pass multiplies both texture alpha channels.
          shader.fragmentShader = uniforms + shader.fragmentShader
            .replace("#include <map_fragment>", `
              vec2 scrollUv = vMapUv + fract(outfitScrollOffset + outfitScrollTime * outfitScrollSpeed);
              vec4 scrollLayer = texture2D(outfitScrollTexture, scrollUv);
              vec4 scrollBase = texture2D(outfitScrollMask, vMapUv);
              diffuseColor.rgb *= sRGBTransferEOTF(vec4(scrollBase.rgb * scrollLayer.rgb, 1.0)).rgb;
              diffuseColor.a *= outfitScrollEnabled ? scrollBase.a * scrollLayer.a : 0.0;
            `)
            .replace("#include <emissivemap_fragment>", `
              #include <emissivemap_fragment>
              totalEmissiveRadiance += diffuseColor.rgb * outfitScrollEmission;
            `);
          return;
        }
        shader.fragmentShader = uniforms + shader.fragmentShader.replace("#include <opaque_fragment>", `
          vec2 scrollUv = vMapUv + fract(outfitScrollOffset + outfitScrollTime * outfitScrollSpeed);
          vec3 scrollColor = texture2D(outfitScrollTexture, scrollUv).rgb;
          vec3 scrollMask = texture2D(outfitScrollMask, vMapUv).rgb;
          outgoingLight = outfitScrollEnabled
            ? clamp(scrollMask * scrollColor * outfitScrollEmission, 0.0, 1.0) * opacity
            : vec3(0.0);
          ${effect.nativeOnly ? "outgoingLight = sRGBTransferEOTF(vec4(outgoingLight, 1.0)).rgb;" : ""}
          diffuseColor.a = 0.0;
          #include <opaque_fragment>
        `);
      };
      material.visible = visible;
      material.needsUpdate = true;
      restoreMaterial.push(() => {
        Object.assign(material, previousRender);
        material.onBeforeCompile = previousCompile;
        material.customProgramCacheKey = previousCacheKey;
        material.needsUpdate = true;
      });
    }).catch(() => undefined));
  }

  return {
    ready: Promise.all(preparations),
    textures: loaded as ReadonlySet<THREE.Texture>,
    setEnabled(value: boolean) { enabled.value = value; },
    setNight(amount: number, color?: THREE.Color) {
      night.value = amount;
      if (color) tint.value.copy(color);
    },
    update(delta: number) { time.value += delta; },
    dispose() {
      disposed = true;
      for (let i = restoreMaterial.length - 1; i >= 0; i--) restoreMaterial[i]();
      for (const { mesh, material } of depthPasses) {
        mesh.removeFromParent();
        material.dispose();
      }
      loaded.forEach(release);
      loaded.clear();
    },
  };
}
