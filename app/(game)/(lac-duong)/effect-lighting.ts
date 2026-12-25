import * as THREE from "three";
import type { GraphicsQuality } from "./graphics-settings";

export type EffectLightSample = {
  position: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  range: number;
};

const MOUNT_LIGHT_LEVELS = {
  low: { intensity: 8, range: 4.5 },
  medium: { intensity: 19, range: 7 },
  high: { intensity: 24, range: 8 },
} as const;

const WEAPON_LIGHT_LEVELS = {
  low: { intensity: 0, range: 3 },
  medium: { intensity: 3.6, range: 3.1 },
  high: { intensity: 4.5, range: 3.6 },
} as const;

const AURA_LIGHT_LEVELS = {
  low: { intensity: 7, range: 3.4 },
  medium: { intensity: 12, range: 3.8 },
  high: { intensity: 15, range: 4.2 },
} as const;

const OUTFIT_LIGHT_LEVELS = {
  low: { intensity: 0, range: 1.9 },
  medium: { intensity: 1.65, range: 1.9 },
  high: { intensity: 2, range: 2.1 },
} as const;

function lightSample(): EffectLightSample {
  return { position: new THREE.Vector3(), color: new THREE.Color(), intensity: 0, range: 0 };
}

function applyLight(
  light: THREE.PointLight,
  sample: EffectLightSample | undefined,
  delta: number,
  level: { intensity: number; range: number },
  extendedSource = false,
  absoluteIntensity = false,
) {
  let target = 0;
  if (sample) {
    target = absoluteIntensity ? Math.min(sample.intensity, level.intensity)
      : THREE.MathUtils.clamp(sample.intensity, 0, 1.2) * level.intensity;
    light.position.copy(sample.position);
    light.color.copy(sample.color);
    light.distance = THREE.MathUtils.clamp(sample.range, 0.5, level.range);
    // An outfit glows across a surface. Keep its light bounded close to that surface.
    light.decay = extendedSource ? 0 : 2;
    if (extendedSource) light.intensity = Math.min(light.intensity, level.intensity * 1.2);
  }
  light.intensity = THREE.MathUtils.damp(light.intensity, target, target > light.intensity ? 24 : 16, delta);
  if (light.intensity < 0.015) light.intensity = 0;
}

export function createEffectLighting(scene: THREE.Scene) {
  const weapon = lightSample();
  const peerWeapon = lightSample();
  const mount = lightSample();
  const aura = lightSample();
  const pet = lightSample();
  const outfit = { ...lightSample(), range: OUTFIT_LIGHT_LEVELS.high.range };
  // Keep the light count stable within each quality setting to avoid recompiling shaders mid-effect.
  const light = new THREE.PointLight(0xffffff, 0, 1, 2);
  const mountFill = new THREE.PointLight(0xffffff, 0, 1, 2);
  const outfitFill = new THREE.PointLight(0xffffff, 0, 1, 0);
  light.name = "PlayerEffectLight";
  mountFill.name = "MountAuraLight";
  outfitFill.name = "OutfitNightLight";
  scene.add(light);

  function fill(slot: THREE.PointLight, source: EffectLightSample | undefined, delta: number, quality: GraphicsQuality) {
    const levels = source === weapon || source === peerWeapon ? WEAPON_LIGHT_LEVELS
      : source === aura || source === pet ? AURA_LIGHT_LEVELS : source === outfit ? OUTFIT_LIGHT_LEVELS : MOUNT_LIGHT_LEVELS;
    applyLight(slot, source, delta, levels[quality], source === outfit, source === pet);
  }

  return {
    weapon,
    peerWeapon,
    mount,
    aura,
    outfit,
    pet,
    setQuality(quality: GraphicsQuality) {
      if (quality === "low") {
        mountFill.intensity = 0;
        outfitFill.intensity = 0;
        scene.remove(mountFill, outfitFill);
      } else if (!mountFill.parent) {
        scene.add(mountFill, outfitFill);
      }
    },
    update(delta: number, quality: GraphicsQuality,
      weaponActive: boolean, mountActive: boolean, auraActive: boolean, outfitActive: boolean, peerWeaponActive: boolean, petActive = false) {
      const strongest = mountActive && (!weaponActive || mount.intensity >= weapon.intensity)
        ? mount : weaponActive ? weapon : undefined;
      const fur = auraActive ? aura : undefined;
      const nearbyWeapon = peerWeaponActive ? peerWeapon : undefined;
      const nearbyPet = petActive ? pet : undefined;
      const active = strongest ?? nearbyWeapon ?? (mountFill.parent ? undefined : fur) ?? nearbyPet;
      const extraWeapon = active === mount && weaponActive ? weapon : active !== nearbyWeapon ? nearbyWeapon : undefined;
      const extraPet = active === pet ? undefined : nearbyPet;
      const mountSource = fur ?? (outfitActive ? extraWeapon : undefined) ?? extraPet;
      fill(light, active, delta, quality);
      if (mountFill.parent) fill(mountFill, mountSource, delta, quality);
      if (outfitFill.parent) fill(outfitFill, outfitActive ? outfit : extraWeapon ?? (mountSource === pet ? undefined : extraPet), delta, quality);
    },
    dispose() {
      scene.remove(light, mountFill, outfitFill);
      light.dispose();
      mountFill.dispose();
      outfitFill.dispose();
    },
  };
}
