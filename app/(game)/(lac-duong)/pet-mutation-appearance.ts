import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { createMountParticles } from "./mount-particles";
import { createMountSurfaceEffect } from "./mount-surface";
import { createOutfitFlowLight } from "./outfit-flow-light";
import { loadPetEffectTexture } from "./pet-model-resource";
import type { PetLight } from "./pet-models";

export function createPetMutationAppearance(asset: GLTF, model: THREE.Group, light?: PetLight,
  { transparentBackdrop = false }: { transparentBackdrop?: boolean } = {}) {
  const copies = new Map<THREE.Material, THREE.Material>();
  const meshes = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  let hasSurface = false;
  function copy(material: THREE.Material) {
    hasSurface ||= !!material.userData.mountScroll;
    let result = copies.get(material);
    if (!result) {
      result = material.clone();
      copies.set(material, result);
    }
    return result;
  }
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    meshes.set(object, object.material);
    object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
  });
  const instance = { ...asset, scene: model };
  const nativeMaterials = asset.asset.extras?.petNativeMaterials === true;
  const loadTexture = (index: number) => loadPetEffectTexture(asset, index);
  const surface = hasSurface ? createMountSurfaceEffect(instance, 2.5, loadTexture) : undefined;
  const flow = createOutfitFlowLight(instance, model, nativeMaterials, loadTexture);
  const particles = createMountParticles(instance, { loadSharedTexture: loadTexture, transparentBackdrop });
  const body = new Set<THREE.MeshStandardMaterial>();
  for (const mesh of meshes.keys()) {
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!nativeMaterials && material instanceof THREE.MeshStandardMaterial && material.emissiveMap) body.add(material);
    }
  }
  const color = light && new THREE.Color(light.color);
  let previousNight = -1;
  return {
    ready: Promise.all([surface?.ready, flow?.ready, particles?.ready]),
    textures: flow?.textures,
    update(delta: number, night: number, action?: THREE.AnimationAction) {
      if (night !== previousNight) {
        for (const material of body) material.emissiveIntensity = 1 + night * 1.8;
        flow?.setNight(night, color);
        previousNight = night;
      }
      surface?.update(delta);
      flow?.update(delta);
      particles?.update(delta, false, -1, -1, action && { phase: action.getClip().name, time: action.time });
    },
    dispose() {
      particles?.dispose();
      flow?.dispose();
      surface?.dispose();
      for (const [mesh, material] of meshes) mesh.material = material;
      for (const material of copies.values()) material.dispose();
    },
  };
}
