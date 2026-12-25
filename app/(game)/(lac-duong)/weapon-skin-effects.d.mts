
import type { Camera, Object3D } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

export type EffectDefinition = { duration: number; layers: unknown[] };
export type EffectBank = { templates: Map<string, unknown> };
export type EffectBinding = { effect: string; anchor: Object3D; tag: string; start?: number };
export type WeaponParticles = {
  setVisible(visible: boolean): void;
  update(elapsed: number, camera: Camera): void;
  dispose(): void;
};

export function loadFxBank(
  definitions: Record<string, EffectDefinition>,
  names: readonly string[],
  loadModel: (file: string) => Promise<GLTF>,
  basePath: string,
): Promise<EffectBank>;

export function createWeaponFx(bank: EffectBank, parent: Object3D, bindings: readonly EffectBinding[], name?: string): WeaponParticles;
