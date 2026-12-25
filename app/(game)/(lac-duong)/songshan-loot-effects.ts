import * as THREE from "three";
import { CLIENT_ASSET_ROOT } from "./game-maps";

type BagStarSource = {
  url: string;
  size: [number, number];
  emissionRate: number;
  lifetime: number;
  box: [number, number, number];
  speed: [number, number];
  angle: number;
  color: [number, number, number];
  opacity: number;
  peakAt: number;
  gain: number;
};

const LOOT = CLIENT_ASSET_ROOT + "songshan/loot/";

function particlesFor(source: BagStarSource) {
  const count = Math.ceil(source.emissionRate * source.lifetime);
  const cone = Math.cos(THREE.MathUtils.degToRad(source.angle));
  const [width, height, depth] = source.box;
  const randomRange = (min: number, max: number) => THREE.MathUtils.lerp(min, max, Math.random());
  return Array.from({ length: count }, (_, index) => {
    const bearing = Math.random() * Math.PI * 2;
    const up = randomRange(cone, 1);
    const outward = Math.sqrt(1 - up * up);
    return {
      ageOffset: index * source.lifetime / count,
      origin: new THREE.Vector3(randomRange(-width / 2, width / 2), randomRange(-height / 2, height / 2),
        randomRange(-depth / 2, depth / 2)),
      velocity: new THREE.Vector3(Math.cos(bearing) * outward, up, Math.sin(bearing) * outward)
        .multiplyScalar(randomRange(...source.speed)),
      size: randomRange(...source.size),
    };
  });
}

export function createSongshanLootEffects(parent: THREE.Object3D) {
  const controller = new AbortController();
  const { signal } = controller;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  let effect: { source: BagStarSource; particles: ReturnType<typeof particlesFor>; material: THREE.MeshBasicMaterial } | undefined;
  let stars: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
  let time = 0;

  async function load() {
    const response = await fetch(LOOT + "loot.json", { signal });
    if (!response.ok) return;
    const { star }: { star: BagStarSource } = await response.json();
    const texture = await new THREE.TextureLoader().loadAsync(star.url);
    if (signal.aborted) {
      texture.dispose();
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    effect = { source: star, particles: particlesFor(star), material: new THREE.MeshBasicMaterial({
      map: texture, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, depthWrite: false,
    }) };
  }
  void load().catch(() => undefined);

  return {
    update(deltaSeconds: number, camera: THREE.Camera, bagPositions: readonly THREE.Vector3[]) {
      time += deltaSeconds;
      if (!effect) return;
      const { source, particles, material } = effect;
      const count = bagPositions.length * particles.length;
      if (stars && count === 0) stars.visible = false;
      if (!count) return;
      if (!stars || count > stars.instanceMatrix.count) {
        const capacity = Math.max(count, (stars?.instanceMatrix.count ?? 0) * 2);
        stars?.removeFromParent();
        stars?.dispose();
        stars = new THREE.InstancedMesh(geometry, material, capacity);
        stars.name = "baofu";
        stars.frustumCulled = false;
        stars.renderOrder = 4;
        stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        parent.add(stars);
      }
      stars.count = count;
      stars.visible = true;
      pose.quaternion.copy(camera.quaternion);
      let index = 0;
      for (const [bagIndex, bag] of bagPositions.entries()) {
        for (const particle of particles) {
          const age = (time + particle.ageOffset + bagIndex * source.lifetime / (particles.length + 1)) % source.lifetime;
          const phase = age / source.lifetime;
          const fade = phase < source.peakAt ? phase / source.peakAt : (1 - phase) / (1 - source.peakAt);
          pose.position.copy(bag).add(particle.origin).addScaledVector(particle.velocity, age);
          pose.scale.setScalar(particle.size);
          pose.updateMatrix();
          stars.setMatrixAt(index, pose.matrix);
          tint.setRGB(...source.color).multiplyScalar(fade * source.opacity * source.gain);
          stars.setColorAt(index++, tint);
        }
      }
      stars.instanceMatrix.needsUpdate = true;
      if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
    },
    dispose() {
      controller.abort();
      stars?.removeFromParent();
      stars?.dispose();
      effect?.material.map?.dispose();
      effect?.material.dispose();
      effect = undefined;
      geometry.dispose();
    },
  };
}
