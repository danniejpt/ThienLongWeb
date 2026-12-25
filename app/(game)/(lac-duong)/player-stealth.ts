import { MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material, type Object3D } from "three";

const STEALTH_OPACITY = 0.4;
const FADE_MS = 1000;

type Surface = Pick<Material, "opacity" | "transparent" | "alphaTest" | "depthWrite">;

export function createPlayerStealthFade(rig: Object3D) {
  const surfaces = new Map<Material, Surface>();
  let from = 1;
  let to = 1;
  let startedAt = 0;

  function restore() {
    for (const [material, surface] of surfaces) {
      const recompile = material.transparent !== surface.transparent;
      Object.assign(material, surface);
      if (recompile) material.needsUpdate = true;
    }
    surfaces.clear();
  }

  return {
    update(stealthed: boolean, now: number) {
      const opacity = MathUtils.lerp(from, to, MathUtils.clamp((now - startedAt) / FADE_MS, 0, 1));
      const target = stealthed ? STEALTH_OPACITY : 1;
      if (target !== to) {
        from = opacity;
        to = target;
        startedAt = now;
      }
      if (opacity === 1) {
        if (surfaces.size) restore();
        return;
      }

      // The world owns these model materials. Include newly attached gear while the fade is active.
      rig.traverseVisible(object => {
        if (!(object instanceof Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (!(material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial)) continue;
          let surface = surfaces.get(material);
          if (!surface) {
            const { opacity, alphaTest, transparent, depthWrite } = material;
            surface = { opacity, alphaTest, transparent, depthWrite };
            surfaces.set(material, surface);
          }
          if (!material.transparent) {
            material.transparent = true;
            material.needsUpdate = true;
          }
          material.depthWrite = false;
          material.opacity = surface.opacity * opacity;
          // Keep cutout texture edges at the authored threshold as the whole model fades.
          material.alphaTest = surface.alphaTest * opacity;
        }
      });
    },
    dispose: restore,
  };
}
