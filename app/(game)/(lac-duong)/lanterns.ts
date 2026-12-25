import * as THREE from "three";
import type { EnvironmentQuality } from "./environment-effects";

const HALO_BUDGET = { low: 0, medium: 12, high: 24 };
const HALO_DISTANCE = { low: 0, medium: 24, high: 36 };
const SOURCE_NAME = /(?:新洛阳灯笼0[12]|新花灯0[12]|灯笼[35])/;
const CORE_COLOR = new THREE.Color(0xffbe76);

type LanternModel = { model: string; material: string; bulbs: { center: [number, number, number]; diameter: number }[] };
export type LanternAssets = { file: string; models: LanternModel[] };

type Surface = {
  mesh: THREE.Mesh;
  original: THREE.MeshStandardMaterial;
  emissive: THREE.MeshStandardMaterial;
};
type Fixture = {
  surface: Surface;
  instance: number;
  sphere: THREE.Sphere;
  distance: number;
};

export function createLanterns(scene: THREE.Scene, city: THREE.Object3D,
  prepareShaders?: (object: THREE.Object3D) => Promise<unknown>) {
  const candidateMeshes: { mesh: THREE.Mesh; name: string; original: THREE.MeshStandardMaterial; transforms: THREE.Matrix4[] }[] = [];
  city.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
    const name = SOURCE_NAME.exec(`${node.name} ${node.geometry.name} ${node.parent?.name ?? ""}`)?.[0];
    if (!name || !node.material.map) return;
    const transforms: THREE.Matrix4[] = [];
    if (node instanceof THREE.InstancedMesh) {
      // Read the original transforms now, before camera occlusion can temporarily zero an instance.
      const instance = new THREE.Matrix4();
      for (let index = 0; index < node.count; index++) {
        node.getMatrixAt(index, instance);
        transforms.push(new THREE.Matrix4().multiplyMatrices(node.matrixWorld, instance));
      }
    } else transforms.push(node.matrixWorld.clone());
    candidateMeshes.push({ mesh: node, name, original: node.material, transforms });
  });

  const surfaces: Surface[] = [];
  const materials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  const fixtures: Fixture[] = [];
  const candidates: Fixture[] = [];
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const target = new THREE.Vector3();
  const translation = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  let halo: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
  let bitmap: ImageBitmap | undefined;
  let refreshIn = 0;
  let previousQuality: EnvironmentQuality | undefined;
  let shadersReady = !prepareShaders;
  let disposed = false;

  async function prepareLanternShaders(prepare: NonNullable<typeof prepareShaders>) {
    const regular = new THREE.Group();
    const instanced = new THREE.Group();
    for (const { mesh, emissive } of surfaces) {
      if (mesh instanceof THREE.InstancedMesh) {
        const sample = new THREE.InstancedMesh(mesh.geometry, emissive, 0);
        sample.instanceColor = mesh.instanceColor;
        sample.morphTexture = mesh.morphTexture;
        instanced.add(sample);
      } else regular.add(new THREE.Mesh(mesh.geometry, emissive));
    }

    // A shared material can have a separate GPU program for instanced geometry.
    for (const group of [regular, instanced]) {
      if (disposed) return;
      if (group.children.length) await prepare(group).catch(() => undefined);
    }
    shadersReady = true;
  }

  function isVisible(fixture: Fixture) {
    const { mesh } = fixture.surface;
    for (let parent: THREE.Object3D | null = mesh; parent; parent = parent.parent) {
      if (!parent.visible) return false;
    }
    if (mesh instanceof THREE.InstancedMesh) {
      mesh.getMatrixAt(fixture.instance, matrix);
      if (matrix.getMaxScaleOnAxis() === 0) return false;
    }
    return mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.opacity > 0.8;
  }

  return {
    applyAssets({ models }: LanternAssets) {
      for (const { mesh, name, original, transforms } of candidateMeshes) {
        const model = models.find(shape => shape.model === name && shape.material === original.name);
        if (!model) continue;
        let emissive = materials.get(original);
        if (!emissive) {
          emissive = original.clone();
          emissive.emissive.copy(CORE_COLOR);
          emissive.emissiveMap = original.map;
          emissive.emissiveIntensity = 0;
          materials.set(original, emissive);
        }
        const surface = { mesh, original, emissive };
        surfaces.push(surface);
        transforms.forEach((transform, instance) => {
          const factor = transform.getMaxScaleOnAxis();
          for (const { center, diameter } of model.bulbs) {
            const sphere = new THREE.Sphere(new THREE.Vector3(...center).applyMatrix4(transform), diameter * factor * 0.5);
            fixtures.push({ surface, instance, sphere, distance: 0 });
          }
        });
      }
      candidateMeshes.length = 0;
      if (prepareShaders && surfaces.length) void prepareLanternShaders(prepareShaders);
    },
    applyHaloImage(image: ImageBitmap) {
      if (!fixtures.length) { image.close(); return; }
      bitmap = image;
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.needsUpdate = true;
      const material = new THREE.MeshBasicMaterial({
        map: texture, color: CORE_COLOR, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      });
      halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, HALO_BUDGET.high);
      halo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      halo.name = "Luoyang lantern halos";
      halo.frustumCulled = false;
      halo.count = 0;
      halo.visible = false;
      scene.add(halo);
      refreshIn = 0;
    },
    update(delta: number, camera: THREE.Camera, player: { x: number; z: number }, quality: EnvironmentQuality, nightAmount: number) {
      const brightness = THREE.MathUtils.clamp(nightAmount, 0, 1);
      for (const emissive of materials.values()) emissive.emissiveIntensity = 0.8 * brightness;
      if (shadersReady) for (const { mesh, original, emissive } of surfaces) {
        // A lantern that is currently fading adopts the emissive surface when its original material returns.
        if (mesh.material === original) mesh.material = emissive;
        const current = mesh.material;
        if (current !== emissive && current instanceof THREE.MeshStandardMaterial && current.emissiveMap === emissive.emissiveMap) {
          current.emissiveIntensity = emissive.emissiveIntensity;
        }
      }
      if (!halo) return;
      const budget = HALO_BUDGET[quality];
      halo.visible = brightness > 0.01 && budget > 0;
      if (!halo.visible) { refreshIn = 0; return; }
      halo.material.opacity = 0.38 * brightness;
      refreshIn -= delta;
      if (refreshIn <= 0 || quality !== previousQuality) {
        previousQuality = quality;
        refreshIn = 0.18;
        candidates.length = 0;
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projection);
        const limit = HALO_DISTANCE[quality] ** 2;
        for (const fixture of fixtures) {
          const { x, z } = fixture.sphere.center;
          fixture.distance = (x - player.x) ** 2 + (z - player.z) ** 2;
          if (fixture.distance < limit && frustum.intersectsSphere(fixture.sphere)) candidates.push(fixture);
        }
        candidates.sort((first, second) => first.distance - second.distance);
      }
      camera.getWorldPosition(target);
      camera.getWorldQuaternion(rotation);
      let visible = 0;
      for (const fixture of candidates) {
        if (!isVisible(fixture)) continue;
        const { center, radius } = fixture.sphere;
        const span = Math.min(radius * 5.5, 2.1);
        translation.subVectors(target, center).setLength(radius * 0.35).add(center);
        matrix.compose(translation, rotation, scale.set(span, span, 1));
        halo.setMatrixAt(visible++, matrix);
        if (visible >= budget) break;
      }
      halo.count = visible;
      halo.visible = visible > 0;
      halo.instanceMatrix.needsUpdate = visible > 0;
    },
    dispose() {
      disposed = true;
      for (const { mesh, original, emissive } of surfaces) if (mesh.material === emissive) mesh.material = original;
      for (const emissive of materials.values()) emissive.dispose();
      if (halo) {
        halo.removeFromParent();
        halo.geometry.dispose();
        halo.material.map?.dispose();
        halo.material.dispose();
        halo.dispose();
        bitmap?.close();
      }
    },
  };
}
