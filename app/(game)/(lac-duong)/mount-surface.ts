import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { EffectLightSample } from "./effect-lighting";

type ScrollSource = {
  color: number;
  mask: number;
  offset: [number, number];
  speed: [number, number];
  darken: boolean;
};

export function findMountAuraSurface(root: THREE.Object3D) {
  const surfaces: THREE.SkinnedMesh[] = [];
  root.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const material = object.material;
    const source = material.userData.mountScroll as ScrollSource | undefined;
    if (material.map && (source ? !source.darken : material.map.name === "mount-fur")) {
      surfaces.push(object);
    }
  });
  return surfaces[0];
}

export function createMountSurfaceEffect(model: GLTF, ribbonBrightness = 1, loadSharedTexture?: (index: number) => Promise<THREE.Texture>) {
  const glowPosition = { value: new THREE.Vector3() };
  const glowColor = { value: new THREE.Color(0) };
  const glowRange = { value: 1 };
  const bodyMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  const bodySurfaces: { mesh: THREE.SkinnedMesh; original: THREE.MeshStandardMaterial }[] = [];
  const layers: {
    mesh: THREE.Mesh;
    fallback: THREE.MeshStandardMaterial;
    source: ScrollSource;
    material?: THREE.MeshBasicMaterial;
  }[] = [];

  function addSurfaceGlow(material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial, strength: number) {
    material.customProgramCacheKey = () => `mount-surface-glow-${strength}`;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { mountGlowPosition: glowPosition, mountGlowColor: glowColor, mountGlowRange: glowRange });
      shader.vertexShader = `varying vec3 vMountSurfacePosition;\n${shader.vertexShader}`.replace(
        "#include <project_vertex>", "#include <project_vertex>\nvMountSurfacePosition = mvPosition.xyz;",
      );
      shader.fragmentShader = `
        varying vec3 vMountSurfacePosition;
        uniform vec3 mountGlowPosition, mountGlowColor;
        uniform float mountGlowRange;
        ${shader.fragmentShader}
      `.replace("#include <opaque_fragment>", `
        vec3 mountLight = (viewMatrix * vec4(mountGlowPosition, 1.0)).xyz - vMountSurfacePosition;
        float mountSurfaceFalloff = 1.0 - smoothstep(0.12, mountGlowRange, length(mountLight));
        outgoingLight += diffuseColor.rgb * mountGlowColor * (mountSurfaceFalloff * ${strength.toFixed(2)});
        #include <opaque_fragment>
      `);
    };
  }

  model.scene.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const source = object.material.userData.mountScroll as ScrollSource | undefined;
    if (source) {
      layers.push({ mesh: object, fallback: object.material, source });
      return;
    }
    const original = object.material;
    let material = bodyMaterials.get(original);
    if (!material) {
      material = original.clone();
      if (original.userData.appearanceAdditive) {
        material.blending = THREE.AdditiveBlending;
        material.depthWrite = false;
        material.emissive.setRGB(1, 1, 1);
        material.emissiveMap = original.map;
      }
      // The effect originates inside the fur, so surface scatter supplements the outward-facing normals.
      addSurfaceGlow(material, 0.8);
      bodyMaterials.set(original, material);
    }
    bodySurfaces.push({ mesh: object, original });
    object.material = material;
  });
  if (!layers.length && !bodySurfaces.length) return undefined;

  const textures = new Set<THREE.Texture>();
  const released = new WeakSet<THREE.Texture>();
  let enabled = true;
  let disposed = false;
  let time = 0;
  let temporaryLight: EffectLightSample | undefined;
  let auraLight: EffectLightSample | undefined;

  function applyLight() {
    const sample = temporaryLight ?? auraLight;
    if (!enabled || !sample) {
      glowColor.value.setRGB(0, 0, 0);
      return;
    }
    glowPosition.value.copy(sample.position);
    glowColor.value.copy(sample.color).multiplyScalar(THREE.MathUtils.clamp(sample.intensity, 0, 0.8));
    glowRange.value = THREE.MathUtils.clamp(sample.range * 0.4, 1.1, 1.9);
  }

  function release(texture: THREE.Texture) {
    if (released.has(texture)) return;
    released.add(texture);
    texture.dispose();
    if (!loadSharedTexture && typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }

  async function textureAt(index: number) {
    const texture: unknown = await (loadSharedTexture?.(index) ?? model.parser.getDependency("texture", index));
    if (!(texture instanceof THREE.Texture)) return undefined;
    if (disposed) {
      release(texture);
      return undefined;
    }
    textures.add(texture);
    return texture;
  }

  const preparations = layers.map(layer => {
    const { source } = layer;
    return Promise.all([textureAt(source.color), textureAt(source.mask)]).then(([map, alphaMap]) => {
      if (disposed || !map || !alphaMap) return;
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.offset.set(...source.offset);
      map.needsUpdate = true;
      const brightness = source.darken ? 0.5 : 0.5 * ribbonBrightness;
      layer.material = new THREE.MeshBasicMaterial({
        map, alphaMap, color: new THREE.Color(brightness, brightness, brightness), transparent: true,
        side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, fog: false, toneMapped: false,
        premultipliedAlpha: true, blending: THREE.CustomBlending,
        blendSrc: source.darken ? THREE.ZeroFactor : THREE.OneFactor,
        blendDst: THREE.OneMinusSrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      });
      if (!source.darken) addSurfaceGlow(layer.material, 0.55);
      if (enabled) layer.mesh.material = layer.material;
    }).catch(() => undefined);
  });

  return {
    ready: Promise.all(preparations),
    setLight(sample?: EffectLightSample) {
      temporaryLight = sample;
      applyLight();
    },
    setAuraLight(sample?: EffectLightSample) {
      auraLight = sample;
      applyLight();
    },
    setEnabled(value: boolean) {
      enabled = value;
      applyLight();
      for (const { mesh, fallback, material } of layers) mesh.material = value && material ? material : fallback;
    },
    update(delta: number) {
      time += delta;
      for (const { source, material } of layers) {
        material?.map?.offset.set(
          THREE.MathUtils.euclideanModulo(source.offset[0] + time * source.speed[0], 1),
          THREE.MathUtils.euclideanModulo(source.offset[1] + time * source.speed[1], 1),
        );
      }
    },
    dispose() {
      disposed = true;
      for (const { mesh, original } of bodySurfaces) mesh.material = original;
      bodyMaterials.forEach(material => material.dispose());
      for (const { mesh, fallback, material } of layers) {
        mesh.material = fallback;
        material?.dispose();
      }
      textures.forEach(release);
      textures.clear();
    },
  };
}
