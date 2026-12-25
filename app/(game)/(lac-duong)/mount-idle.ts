import * as THREE from "three";
import type { EffectLightSample } from "./effect-lighting";

type Vector = [number, number, number];
type Range = [number, number];
type Keyframes = [time: number, ...components: number[]][];

type Layer = {
  billboard: boolean;
  delay: number;
  unit: number;
  lifetime: Range;
  rate: number;
  duration: number;
  quota: number;
  size: Range;
  offset: Vector;
  origin: Vector;
  shape: Vector;
  direction: Vector;
  spread: number;
  velocity: Range;
  blend: "screen" | "alpha" | "add";
  alpha: number;
  fadeOut: number;
  colors: Keyframes;
  sizeKeys: Keyframes;
  roll: number;
  growth?: number;
  force?: Vector;
};

type Particle = {
  object: THREE.Mesh | THREE.Sprite;
  material: THREE.MeshBasicMaterial | THREE.SpriteMaterial;
  layer: Layer;
  start: number;
  lifetime: number;
  size: Range;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
};

function sample(frames: Keyframes, time: number, component: number) {
  let before = frames[0];
  if (time <= before[0]) return before[component];
  for (let index = 1; index < frames.length; index++) {
    const after = frames[index];
    if (time <= after[0]) {
      return THREE.MathUtils.lerp(before[component], after[component], (time - before[0]) / (after[0] - before[0]));
    }
    before = after;
  }
  return before[component];
}

export function createMountIdleEffect(root: THREE.Object3D) {
  const effect = root.getObjectByName("MountIdleEffect");
  if (!effect) return undefined;
  effect.visible = false;
  effect.scale.setScalar(1);

  const particles: Particle[] = [];
  const force = new THREE.Vector3();
  const moonCenter = new THREE.Vector3();
  let moon: Particle | undefined;
  let elapsed = 0;
  for (const child of [...effect.children]) {
    if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) continue;
    const layer = child.userData as Layer;
    const source = child.material;
    const map = source.map;
    if (map) map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const surface = { map, transparent: true, depthWrite: false, fog: false, toneMapped: false };
    const roll = THREE.MathUtils.degToRad(layer.roll);
    const count = layer.billboard ? Math.min(layer.quota, Math.ceil(layer.rate * layer.duration)) : 1;

    for (let index = 0; index < count; index++) {
      const object = layer.billboard
        ? new THREE.Sprite(new THREE.SpriteMaterial({ ...surface, rotation: roll }))
        : new THREE.Mesh(child.geometry, new THREE.MeshBasicMaterial({ ...surface, side: THREE.DoubleSide }));
      const material = object.material;
      if (layer.blend === "screen") {
        material.blending = THREE.CustomBlending;
        material.blendSrc = THREE.OneFactor;
        material.blendDst = THREE.OneMinusSrcColorFactor;
      } else if (layer.blend === "add") {
        material.blending = THREE.AdditiveBlending;
      }

      object.renderOrder = 10 + particles.length;
      if (!layer.billboard) object.rotation.z = roll;
      object.visible = false;
      effect.add(object);

      const origin = new THREE.Vector3(...layer.offset).add(new THREE.Vector3(...layer.origin));
      const velocity = new THREE.Vector3(...layer.direction);
      let size = layer.size;
      if (layer.billboard) {
        const angle = Math.random() * Math.PI * 2;
        origin.x += Math.cos(angle) * layer.shape[0] / 2;
        origin.y += (Math.random() - 0.5) * layer.shape[1];
        origin.z += Math.sin(angle) * layer.shape[2] / 2;
        if (layer.spread === 180) velocity.randomDirection();
        if (!layer.sizeKeys.length) {
          const width = THREE.MathUtils.lerp(...layer.size, Math.random());
          size = [width, width];
        }
      }
      velocity.multiplyScalar(THREE.MathUtils.lerp(...layer.velocity, Math.random()));
      const particle = { object, material, layer, start: layer.delay + (index + 1) / layer.rate,
        lifetime: THREE.MathUtils.lerp(...layer.lifetime, Math.random()), size, origin, velocity };
      particles.push(particle);
      if (!layer.billboard && map?.name === "moon-glow") {
        child.geometry.computeBoundingBox();
        child.geometry.boundingBox?.getCenter(moonCenter);
        moon = particle;
      }
    }
    source.dispose();
    if (layer.billboard) child.geometry.dispose();
    child.removeFromParent();
  }

  return {
    hide() { effect.visible = false; },
    sampleLight(light: EffectLightSample) {
      if (!effect.visible || !moon?.object.visible) return false;
      const onset = THREE.MathUtils.smoothstep(elapsed - moon.start, 0, 0.18);
      const strength = moon.material.opacity * onset;
      if (strength < 0.01) return false;
      moon.object.localToWorld(light.position.copy(moonCenter));
      light.color.set(0xfaf2dc);
      light.intensity = strength;
      light.range = 6.2;
      return true;
    },
    update(time: number) {
      elapsed = time;
      effect.visible = false;
      for (const { object, material, layer, start, lifetime, size, origin, velocity } of particles) {
        const age = time - start;
        object.visible = age >= 0 && age < lifetime;
        if (!object.visible) continue;
        effect.visible = true;
        const progress = age / lifetime;
        const fade = Math.min(1, (lifetime - age) / layer.fadeOut);
        material.opacity = layer.alpha * fade * sample(layer.colors, progress, 4);
        material.color.setRGB(sample(layer.colors, progress, 1), sample(layer.colors, progress, 2),
          sample(layer.colors, progress, 3));
        if (layer.blend === "screen") material.color.multiplyScalar(material.opacity);

        const growth = (layer.growth ?? 0) * age;
        object.position.copy(origin).addScaledVector(velocity, age);
        if (layer.force) object.position.addScaledVector(force.set(...layer.force), age * age / 2);
        const width = size[0] * layer.unit;
        if (layer.sizeKeys.length) {
          object.scale.set(width * sample(layer.sizeKeys, progress, 1),
            size[1] * layer.unit * sample(layer.sizeKeys, progress, 2),
            layer.billboard ? 1 : width * sample(layer.sizeKeys, progress, 3));
        } else {
          object.scale.set(width + growth, size[1] * layer.unit + growth, 1);
        }
      }
    },
  };
}
