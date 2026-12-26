import * as THREE from "three";
import { CLIENT_ASSET_ROOT, type GameMapId } from "./game-maps";

type Range = [number, number];
type Vector = [number, number, number];
type CurveKey = { time: number; value: number[] };
type LayerSource = {
  name: string;
  file: string;
  billboard: "perpendicular_common" | "oriented_common" | "point";
  additive: boolean;
  textureScale: Range;
  modulation: number;
  quota: number;
  rate: number;
  life: Range;
  size: [Range, Range];
  origin: Vector;
  direction: Vector;
  velocity: Range;
  opacity: number;
  colors: CurveKey[];
  scale: CurveKey[];
  rotation: Range;
  spin: Range;
  polar?: { radius: number; theta: number; thetaStep: number };
};
type PortalManifest = { placements: Partial<Record<GameMapId, Vector[]>>; layers: LayerSource[] };
type Particle = {
  position: Vector;
  life: number;
  ageOffset: number;
  width: number;
  height: number;
  velocity: number;
  rotation: number;
  spin: number;
};
type Layer = { mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; source: LayerSource; particles: Particle[] };

const PORTAL_ASSETS = CLIENT_ASSET_ROOT + "songshan/portal/";
const degrees = Math.PI / 180;
const lerpRange = ([start, end]: Range, fraction: number) => THREE.MathUtils.lerp(start, end, fraction);

function sampleCurve(keys: CurveKey[], phase: number, values: number[]) {
  if (!keys.length) return values.fill(1);
  let first = keys[0];
  let last = first;
  for (const key of keys) {
    last = key;
    if (key.time >= phase) break;
    first = key;
  }
  const progress = first === last ? 0 : (phase - first.time) / (last.time - first.time);
  for (let index = 0; index < values.length; index++) {
    values[index] = THREE.MathUtils.lerp(first.value[index], last.value[index], progress);
  }
  return values;
}

function makeLayer(source: LayerSource, texture: THREE.Texture, geometry: THREE.PlaneGeometry, placements: Vector[]): Layer {
  const count = Math.max(1, Math.min(source.quota, Math.round(source.rate * source.life[1])));
  const particles = placements.flatMap(([x, y, z]) => Array.from({ length: count }, (_, index) => {
    const life = lerpRange(source.life, Math.random());
    const polar = source.polar;
    const angle = polar ? (polar.theta + polar.thetaStep * index) * degrees : 0;
    return {
      position: [x + source.origin[0] + (polar ? polar.radius * Math.sin(angle) : 0), y + source.origin[1],
        z + source.origin[2] + (polar ? polar.radius * Math.cos(angle) : 0)] satisfies Vector,
      life, ageOffset: life * index / count,
      width: lerpRange(source.size[0], Math.random()), height: lerpRange(source.size[1], Math.random()),
      velocity: lerpRange(source.velocity, Math.random()), rotation: lerpRange(source.rotation, Math.random()) * degrees,
      spin: lerpRange(source.spin, Math.random()) * degrees,
    };
  }));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...source.textureScale);
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false,
    blending: source.additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, particles.length);
  mesh.name = source.name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 4;
  mesh.visible = false;
  return { mesh, source, particles };
}

export function createScenePortal(scene: THREE.Scene, mapId: GameMapId) {
  const controller = new AbortController();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const layers: Layer[] = [];
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  const color = [1, 1, 1, 1];
  const scale = [1, 1, 1];
  let time = 0;

  async function load() {
    const response = await fetch(PORTAL_ASSETS + "manifest.json", { signal: controller.signal });
    if (!response.ok) return;
    const manifest: PortalManifest = await response.json();
    const placements = manifest.placements[mapId];
    if (!placements) return;
    const loader = new THREE.TextureLoader();
    const textures = await Promise.allSettled(manifest.layers.map(layer => loader.loadAsync(PORTAL_ASSETS + layer.file)));
    if (controller.signal.aborted || textures.some(texture => texture.status === "rejected")) {
      for (const texture of textures) if (texture.status === "fulfilled") texture.value.dispose();
      return;
    }
    for (const [index, texture] of textures.entries()) {
      if (texture.status !== "fulfilled") continue;
      const layer = makeLayer(manifest.layers[index], texture.value, geometry, placements);
      layers.push(layer);
      scene.add(layer.mesh);
    }
  }
  void load().catch(() => undefined);

  return {
    update(delta: number, camera?: THREE.Camera) {
      time += delta;
      for (const { mesh, source, particles } of layers) {
        for (const [index, particle] of particles.entries()) {
          const age = (time + particle.ageOffset) % particle.life;
          const phase = age / particle.life;
          const distance = age * particle.velocity;
          const [x, y, z] = particle.position;
          pose.position.set(x + source.direction[0] * distance, y + source.direction[1] * distance, z + source.direction[2] * distance);
          if (source.billboard === "perpendicular_common") pose.rotation.set(-Math.PI / 2, 0, 0);
          else if (source.billboard === "oriented_common" && camera) {
            pose.rotation.set(0, Math.atan2(camera.position.x - pose.position.x, camera.position.z - pose.position.z), 0);
          } else if (camera) pose.quaternion.copy(camera.quaternion);
          else pose.quaternion.identity();
          pose.rotateZ(particle.rotation + age * particle.spin);
          sampleCurve(source.scale, phase, scale);
          pose.scale.set(particle.width * scale[0], particle.height * scale[1], 1);
          pose.updateMatrix();
          mesh.setMatrixAt(index, pose.matrix);
          sampleCurve(source.colors, phase, color);
          const intensity = color[3] * source.opacity * source.modulation;
          mesh.setColorAt(index, tint.setRGB(color[0] * intensity, color[1] * intensity, color[2] * intensity));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.visible = true;
      }
    },
    dispose() {
      controller.abort();
      for (const { mesh } of layers) {
        mesh.removeFromParent();
        mesh.material.map?.dispose();
        mesh.material.dispose();
        mesh.dispose();
      }
      layers.length = 0;
      geometry.dispose();
    },
  };
}
