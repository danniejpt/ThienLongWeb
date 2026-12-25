import * as THREE from "three";
import type { EffectLightSample } from "./effect-lighting";

// Representative sRGB keys from the native particle color curves in the weapon skin manifest.
// The pinwheel's neutral key comes from its glow layer so its spill stays stable across color changes.
const SPILL_COLORS: Readonly<Partial<Record<number, number>>> = {
  10102105: 0xf583e8,
  10102140: 0xffb046,
  10102145: 0xb3b3b3,
  10102170: 0xcb6aff,
  10102185: 0x7ceff9,
  10102190: 0xff80ff,
  10102205: 0xffacbf,
  10102225: 0xf849a5,
};

export type WeaponSkinLight = { anchor: THREE.Object3D; color: THREE.Color };

export function createWeaponSkinLight(itemId: number, model: THREE.Object3D): WeaponSkinLight | undefined {
  const color = SPILL_COLORS[itemId];
  if (color === undefined) return;
  const anchor = model.getObjectByName("weapon-fx-0");
  if (anchor) return { anchor, color: new THREE.Color(color) };
}

export function sampleWeaponSkinLight(source: WeaponSkinLight, sample: EffectLightSample) {
  source.anchor.getWorldPosition(sample.position);
  sample.color.copy(source.color);
  sample.intensity = 1;
  sample.range = 3.6;
  return true;
}
