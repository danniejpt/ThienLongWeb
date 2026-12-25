import * as THREE from "three";
import { BRIDGE_MODEL } from "./walk-surface";

type Instance = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 };
type Surface = {
  mesh: THREE.Mesh;
  transform: THREE.Matrix4;
  bounds: THREE.Box3;
  blockingMaterials: boolean[];
  probeMaterials: THREE.Material | THREE.Material[];
  instance?: Instance;
  modelParts?: Surface[];
};
type Fade = { update: (blocked: boolean, delta: number) => boolean; dispose: () => void };
type PrepareShader = (mesh: THREE.Mesh) => Promise<unknown>;

const hiddenScale = new THREE.Vector3(0, 0, 0);
const excluded = /^(?:ground|water)|0灌木|(?:^|[\s_])(?:grass|bush)(?:$|[\d\s_])/i;
const tree = /0树木|(?:^|[\s_])(?:foliage|tree)(?:$|[\d\s_])/i;
const blockedOpacity = 0.14;
const releaseDelay = 0.17;
const trainingGateName = "新洛阳练武场牌坊";
const redLanternName = "新洛阳灯笼01";
// The four lantern strings beside the training gate are independent placements in luoyang_new_SP.Scene.
const trainingGateLanterns = [
  new THREE.Vector3(-56.8544, 8.13803, 13.3251),
  new THREE.Vector3(-56.6898, 8.23504, 16.8587),
  new THREE.Vector3(-56.7137, 8.16836, 23.1193),
  new THREE.Vector3(-55.9379, 8.14623, 27.4668),
];

function setInstanceMatrix({ mesh, index }: Instance, matrix: THREE.Matrix4) {
  mesh.setMatrixAt(index, matrix);
  mesh.instanceMatrix.addUpdateRange(index * 16, 16);
  mesh.instanceMatrix.needsUpdate = true;
}

function prepareFade(surface: Surface, prepareShader?: PrepareShader): Fade {
  const { mesh, instance } = surface;
  const original = mesh.material;
  const sources = Array.isArray(original) ? original : [original];
  const materials: { material: THREE.Material; opacity: number; alphaTest: number }[] = [];
  const color = instance?.mesh.instanceColor ? new THREE.Color() : null;
  if (color && instance) instance.mesh.getColorAt(instance.index, color);
  const copies = sources.map(source => {
    const material = source.clone();
    if (source.visible && source.opacity > 0) {
      material.transparent = true;
      material.depthWrite = false;
      // Two-sided cutout cards already render both faces in one pass when opaque.
      if (source.alphaTest > 0 && source.side === THREE.DoubleSide) material.forceSinglePass = true;
      materials.push({ material, opacity: source.opacity, alphaTest: source.alphaTest });
    }
    if (color && "color" in material && material.color instanceof THREE.Color) material.color.multiply(color);
    return material;
  });
  const replacement = Array.isArray(original) ? copies : copies[0];
  const castShadow = mesh.castShadow;
  const overlay = instance ? new THREE.Mesh(mesh.geometry, replacement) : undefined;
  let ready = !prepareShader;
  let active = false;
  let amount = 1;
  let clearFor = 0;

  if (prepareShader) {
    const finish = () => { ready = true; };
    void prepareShader(overlay ?? new THREE.Mesh(mesh.geometry, replacement)).then(finish, finish);
  }

  function activate() {
    active = true;
    if (instance && overlay) {
      // Only the obstructing instance leaves the opaque batch. The clone shares its geometry and textures.
      if (!instance.mesh.boundingSphere) instance.mesh.computeBoundingSphere();
      if (!instance.mesh.boundingBox) instance.mesh.computeBoundingBox();
      overlay.matrixAutoUpdate = false;
      overlay.matrix.copy(instance.matrix);
      overlay.layers.mask = mesh.layers.mask;
      overlay.renderOrder = mesh.renderOrder;
      overlay.receiveShadow = mesh.receiveShadow;
      mesh.add(overlay);
      overlay.updateMatrixWorld(true);
      setInstanceMatrix(instance, instance.matrix.clone().scale(hiddenScale));
    } else {
      mesh.material = replacement;
      mesh.castShadow = false;
    }
  }

  return {
    update(blocked, delta) {
      clearFor = blocked ? 0 : clearFor + delta;
      const staysFaded = clearFor < releaseDelay;
      if (!active) {
        if (!blocked || !ready) return !staysFaded;
        activate();
      }
      const next = THREE.MathUtils.damp(amount, staysFaded ? blockedOpacity : 1, staysFaded ? 20 : 10, delta);
      if (!staysFaded && next >= 0.985) return true;
      if (next !== amount) {
        amount = next;
        for (const { material, opacity, alphaTest } of materials) {
          material.opacity = opacity * amount;
          // Fade the visible leaf pixels without cutting more holes in the alpha mask.
          material.alphaTest = alphaTest * amount;
        }
      }
      return false;
    },
    dispose() {
      if (active) {
        if (instance) {
          overlay?.removeFromParent();
          setInstanceMatrix(instance, instance.matrix);
        } else {
          mesh.material = original;
          mesh.castShadow = castShadow;
        }
      }
      copies.forEach(material => material.dispose());
    },
  };
}

export function createCameraOcclusion(city: THREE.Object3D, prepareShader?: PrepareShader) {
  const cellSize = 12;
  const byCell = new Map<string, Surface[]>();
  const splitModels = new Map<THREE.Group, Surface[][]>();
  const trainingGateParts: Surface[] = [];
  const placement = new THREE.Vector3();
  const cell = (position: number) => Math.floor(position / cellSize);
  const key = (x: number, z: number) => x + "," + z;
  const probeMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  function add(
    mesh: THREE.Mesh,
    blockingMaterials: boolean[],
    probeMaterials: Surface["probeMaterials"],
    isTree: boolean,
    modelGroup?: THREE.Group,
    instance?: Instance,
  ) {
    const transform = mesh.matrixWorld.clone();
    if (instance) transform.multiply(instance.matrix);
    placement.setFromMatrixPosition(transform);
    const attachedLantern = mesh.name.includes(redLanternName)
      && trainingGateLanterns.some(position => position.distanceToSquared(placement) < 0.0001);
    const bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(transform);
    const width = bounds.max.x - bounds.min.x;
    const depth = bounds.max.z - bounds.min.z;
    const height = bounds.max.y - bounds.min.y;
    const largeEnough = Math.max(width, depth) >= 1.5 && (height >= 1 || Math.min(width, depth) >= 1.5);
    const canBlock = !attachedLantern && blockingMaterials.some(Boolean) && (isTree || largeEnough);
    if (!modelGroup && !attachedLantern && !canBlock) return;
    let modelParts: Surface[] | undefined;
    if (attachedLantern || modelGroup?.name.includes(trainingGateName)) {
      modelParts = trainingGateParts;
    } else if (modelGroup) {
      // GLTFLoader splits one model into sibling primitives with the same instance order.
      const instances = splitModels.get(modelGroup) ?? [];
      splitModels.set(modelGroup, instances);
      modelParts = instances[instance?.index ?? 0] ??= [];
    }
    const surface = { mesh, transform, bounds, blockingMaterials, probeMaterials, instance, modelParts };
    modelParts?.push(surface);
    if (!canBlock) return;
    for (let z = cell(bounds.min.z); z <= cell(bounds.max.z); z++) {
      for (let x = cell(bounds.min.x); x <= cell(bounds.max.x); x++) {
        const label = key(x, z);
        const items = byCell.get(label);
        if (items) items.push(surface);
        else byCell.set(label, [surface]);
      }
    }
  }

  city.updateWorldMatrix(true, true);
  city.traverseVisible(object => {
    const mesh = object as THREE.Mesh;
    const parent = mesh.parent;
    if (!mesh.isMesh || excluded.test(mesh.name) || excluded.test(parent?.name ?? "")
      || BRIDGE_MODEL.test(mesh.name) || BRIDGE_MODEL.test(parent?.name ?? "")) return;
    const modelGroup = parent instanceof THREE.Group && parent !== city && parent.children.length > 1
      && parent.children.every(child => child instanceof THREE.Mesh) ? parent : undefined;
    const isTree = tree.test(mesh.name) || tree.test(modelGroup?.name ?? "");
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!materials.some(material => material.visible && material.opacity > 0)) return;
    const blockingMaterials = materials.map(material => material.visible && material.opacity > 0
      && !material.transparent && (isTree || material.alphaTest === 0));
    if (!modelGroup && !mesh.name.includes(redLanternName) && !blockingMaterials.some(Boolean)) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox || mesh.geometry.boundingBox.isEmpty()) return;
    const probeMaterials = Array.isArray(mesh.material) ? materials.map(() => probeMaterial) : probeMaterial;
    const batch = mesh as THREE.InstancedMesh;
    if (batch.isInstancedMesh) {
      for (let index = 0; index < batch.count; index++) {
        const matrix = new THREE.Matrix4();
        batch.getMatrixAt(index, matrix);
        add(batch, blockingMaterials, probeMaterials, isTree, modelGroup, { mesh: batch, index, matrix });
      }
    } else add(mesh, blockingMaterials, probeMaterials, isTree, modelGroup);
  });
  splitModels.clear();

  const probe = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(undefined, probeMaterial);
  const direction = new THREE.Vector3();
  const intersection = new THREE.Vector3();
  const upperBody = new THREE.Vector3();
  const sampledCamera = new THREE.Vector3();
  const sampledCharacter = new THREE.Vector3();
  let sampledUpperBodyOffset: number | undefined;
  const ray = new THREE.Raycaster();
  const seen = new Set<Surface>();
  const blocked = new Set<Surface>();
  const fades = new Map<Surface, Fade>();
  const hits: THREE.Intersection[] = [];

  function findBlockers(camera: THREE.Vector3, character: THREE.Vector3) {
    seen.clear();
    direction.subVectors(character, camera);
    const distance = direction.length();
    if (distance < 0.45) return;
    ray.set(camera, direction.divideScalar(distance));
    ray.near = 0.15;
    ray.far = distance - 0.15;
    for (let z = cell(Math.min(camera.z, character.z)); z <= cell(Math.max(camera.z, character.z)); z++) {
      for (let x = cell(Math.min(camera.x, character.x)); x <= cell(Math.max(camera.x, character.x)); x++) {
        for (const surface of byCell.get(key(x, z)) ?? []) {
          if (blocked.has(surface) || seen.has(surface)) continue;
          seen.add(surface);
          if (!ray.ray.intersectBox(surface.bounds, intersection)
            || (!surface.bounds.containsPoint(camera) && intersection.distanceTo(camera) > ray.far)) continue;
          probe.geometry = surface.mesh.geometry;
          probe.material = surface.probeMaterials;
          probe.matrixWorld.copy(surface.transform);
          hits.length = 0;
          probe.raycast(ray, hits);
          if (!hits.some(hit => surface.blockingMaterials[hit.face?.materialIndex ?? 0])) continue;
          if (surface.modelParts) {
            for (const part of surface.modelParts) blocked.add(part);
          } else blocked.add(surface);
        }
      }
    }
  }

  return {
    update(camera: THREE.Vector3, character: THREE.Vector3, delta: number, upperBodyOffset = 0) {
      const step = Math.max(0, Math.min(delta, 1));
      if (sampledUpperBodyOffset !== upperBodyOffset || !sampledCamera.equals(camera) || !sampledCharacter.equals(character)) {
        sampledCamera.copy(camera);
        sampledCharacter.copy(character);
        sampledUpperBodyOffset = upperBodyOffset;
        blocked.clear();
        findBlockers(camera, character);
        if (upperBodyOffset > 0) {
          upperBody.copy(character);
          upperBody.y += upperBodyOffset;
          findBlockers(camera, upperBody);
        }
        for (const surface of blocked) {
          if (!fades.has(surface)) fades.set(surface, prepareFade(surface, prepareShader));
        }
      }
      for (const [surface, fade] of fades) {
        if (fade.update(blocked.has(surface), step)) {
          fade.dispose();
          fades.delete(surface);
        }
      }
    },
    dispose() {
      fades.forEach(fade => fade.dispose());
      fades.clear();
      blocked.clear();
      seen.clear();
      byCell.clear();
      probeMaterial.dispose();
    },
  };
}
