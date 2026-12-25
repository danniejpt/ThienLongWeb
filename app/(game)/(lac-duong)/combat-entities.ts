import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DUMMY_NAME, DUMMY_POSITION } from "@/lib/lac-duong-combat/model";
import { disposeScene } from "./client-assets";
import type { CityBounds, MapPoint } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { projectLabel } from "./world-label";

export const SECT_TRAINER_POSITION = { x: 187, z: 316 } as const;
export const SECT_TRAINER_NAME = "Triệu Thiên Sư";
const SECT_TRAINER_TITLE = "Tiếp Dẫn Sứ";

const ASSET_BASE = "/assets/lac-duong-local/";
const STAKE_SOURCE = "training-stake";
const STAKE_SOURCE_NAME = THREE.PropertyBinding.sanitizeNodeName(STAKE_SOURCE);
const TRAINER_PATH = "npc-2539.glb";

export type CombatSceneEntityId = "dummy" | "trainer";
export type CombatEntityAnchor = "damage" | "name" | "body" | "ground";

export type CombatSceneEntity = {
  id: CombatSceneEntityId;
  name: string;
  clientPosition: Readonly<MapPoint>;
  root: THREE.Group;
};

type Label = ReturnType<Awaited<ReturnType<typeof loadNpcLabelMaker>>>;
type Entity = CombatSceneEntity & {
  hitArea: THREE.Box3;
  anchors: Record<CombatEntityAnchor, number>;
  label?: Label;
};

function reuseTrainingStake(city: THREE.Object3D, destination: THREE.Vector3) {
  const transform = new THREE.Matrix4();
  const original = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const source: { mesh?: THREE.Mesh; distance: number } = { distance: Infinity };
  city.traverse(object => {
    const name: string = object.userData.name ?? "";
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !(name.startsWith(STAKE_SOURCE) || object.name.startsWith(STAKE_SOURCE_NAME))) return;
    mesh.updateWorldMatrix(true, false);
    const instances = (mesh as THREE.InstancedMesh).isInstancedMesh ? mesh as THREE.InstancedMesh : undefined;
    for (let index = 0; index < (instances?.count ?? 1); index++) {
      if (instances) {
        instances.getMatrixAt(index, transform);
        transform.premultiply(mesh.matrixWorld);
      } else transform.copy(mesh.matrixWorld);
      position.setFromMatrixPosition(transform);
      const distance = Math.hypot(position.x - destination.x, position.z - destination.z);
      if (distance >= source.distance) continue;
      source.mesh = mesh;
      source.distance = distance;
      original.copy(transform);
    }
  });
  if (!source.mesh) return;
  // Reuse the nearest native instance's scale and orientation. The city owns the mesh resources.
  const stake = new THREE.Mesh(source.mesh.geometry, source.mesh.material);
  stake.name = STAKE_SOURCE;
  original.decompose(stake.position, stake.quaternion, stake.scale);
  stake.position.set(0, 0, 0);
  stake.castShadow = source.mesh.castShadow;
  stake.receiveShadow = source.mesh.receiveShadow;
  return stake;
}

export function createCombatEntities({ scene, bounds, heightAt, city, enabled = true }: {
  scene: THREE.Object3D;
  bounds: Pick<CityBounds, "minX" | "minZ">;
  heightAt: (x: number, z: number) => number;
  city?: THREE.Object3D;
  enabled?: boolean;
}) {
  const layer = new THREE.Group();
  layer.name = "Mục tiêu luyện võ Lạc Dương";
  if (enabled) scene.add(layer);

  function place(id: CombatSceneEntityId, name: string, clientPosition: Readonly<MapPoint>, modelHeight: number): Entity {
    const root = new THREE.Group();
    const x = bounds.minX + clientPosition.x;
    const z = bounds.minZ + clientPosition.z;
    const floor = heightAt(x, z);
    root.name = name;
    // Both placements were verified at Y=4 in luoyang_new_SP.
    root.position.set(x, Number.isFinite(floor) ? floor : 4, z);
    layer.add(root);
    const radius = id === "dummy" ? 0.65 : 0.95;
    const hitArea = new THREE.Box3(new THREE.Vector3(-radius, 0.13, -radius), new THREE.Vector3(radius, modelHeight, radius));
    const anchors = { damage: modelHeight + 0.44, name: modelHeight + 0.14, body: modelHeight * 0.62, ground: 0 };
    return { id, name, clientPosition, root, hitArea, anchors };
  }

  const dummy = place("dummy", DUMMY_NAME, DUMMY_POSITION, 2.01);
  const trainer = place("trainer", SECT_TRAINER_NAME, SECT_TRAINER_POSITION, 3.995);
  const borrowedStake = enabled ? reuseTrainingStake(city ?? scene, dummy.root.getWorldPosition(new THREE.Vector3())) : undefined;
  if (borrowedStake) {
    const nativeBounds = new THREE.Box3().setFromObject(borrowedStake);
    nativeBounds.min.y = Math.max(dummy.hitArea.min.y, nativeBounds.min.y);
    dummy.hitArea.union(nativeBounds);
    dummy.root.add(borrowedStake);
  }
  const entities = { dummy, trainer } as const;
  const placements = [dummy, trainer];
  const selection = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  }));
  selection.rotation.x = -Math.PI / 2;
  selection.position.y = 0.035;
  selection.visible = false;
  layer.add(selection);

  const controller = new AbortController();
  const { signal } = controller;
  let trainerMixer: THREE.AnimationMixer | undefined;
  let selected: CombatSceneEntityId | undefined;

  async function loadTrainer() {
    const response = await fetch(ASSET_BASE + TRAINER_PATH, { signal });
    if (!response.ok) return;
    const buffer = await response.arrayBuffer();
    signal.throwIfAborted();
    const asset = await new GLTFLoader().parseAsync(buffer, ASSET_BASE);
    if (signal.aborted) {
      disposeScene(asset.scene);
      return;
    }
    trainer.root.add(asset.scene);
    const idle = THREE.AnimationClip.findByName(asset.animations, "idle");
    if (idle) {
      trainerMixer = new THREE.AnimationMixer(asset.scene);
      trainerMixer.clipAction(idle).play();
    }
  }

  async function loadSelectionTexture() {
    const response = await fetch(ASSET_BASE + "npc-selection-ring.png", { signal });
    if (!response.ok) return;
    const image = await createImageBitmap(await response.blob(), { imageOrientation: "flipY" });
    if (signal.aborted) {
      image.close();
      return;
    }
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    selection.material.map = texture;
    selection.material.needsUpdate = true;
    selection.visible = selected !== undefined;
  }

  if (enabled && typeof window !== "undefined") {
    void loadTrainer().catch(() => undefined);
    void loadSelectionTexture().catch(() => undefined);
  }
  if (enabled && typeof document !== "undefined" && document.fonts) {
    void loadNpcLabelMaker(signal).then(makeLabel => {
      if (signal.aborted) return;
      for (const entity of placements) {
        entity.label = makeLabel(entity.name, entity.id === "trainer" ? SECT_TRAINER_TITLE : undefined);
        entity.label.sprite.position.y = entity.anchors.name;
        entity.label.sprite.visible = false;
        entity.root.add(entity.label.sprite);
      }
    }).catch(() => undefined);
  }

  const anchor = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const localRay = new THREE.Ray();
  const inverse = new THREE.Matrix4();
  const contact = new THREE.Vector3();
  const labelHits: THREE.Intersection[] = [];

  function projectEntity(entity: Entity, camera: THREE.Camera, point: CombatEntityAnchor) {
    entity.root.localToWorld(anchor.set(0, entity.anchors[point], 0));
    return projectLabel(anchor, camera, projected) && entity.root.visible && !signal.aborted;
  }

  return {
    entities: entities as Readonly<Record<CombatSceneEntityId, CombatSceneEntity>>,
    anchorHeight(id: CombatSceneEntityId, anchor: CombatEntityAnchor) { return entities[id].anchors[anchor]; },
    pick(raycaster: THREE.Raycaster, maxDistance = raycaster.far) {
      if (signal.aborted) return undefined;
      let distance = Math.min(maxDistance, raycaster.far);
      let nearest: Entity | undefined;
      for (const entity of placements) {
        if (!entity.root.visible) continue;
        entity.root.updateWorldMatrix(true, false);
        inverse.copy(entity.root.matrixWorld).invert();
        localRay.copy(raycaster.ray).applyMatrix4(inverse);
        if (localRay.intersectBox(entity.hitArea, contact)) {
          contact.applyMatrix4(entity.root.matrixWorld);
          const hit = raycaster.ray.origin.distanceTo(contact);
          if (hit >= raycaster.near && hit < distance) {
            nearest = entity;
            distance = hit;
          }
        }
        const sprite = entity.label?.sprite;
        if (!sprite?.visible || !raycaster.camera) continue;
        sprite.updateWorldMatrix(false, false);
        labelHits.length = 0;
        const labelHit = raycaster.intersectObject(sprite, false, labelHits)[0];
        if (labelHit && labelHit.distance < distance) {
          nearest = entity;
          distance = labelHit.distance;
        }
      }
      return nearest ? { entity: nearest as CombatSceneEntity, distance } : undefined;
    },
    /** Projects a world anchor to percentages of the 3D viewport (origin at its top-left). */
    project(id: CombatSceneEntityId, camera: THREE.Camera, point: CombatEntityAnchor = "damage") {
      const visible = projectEntity(entities[id], camera, point);
      return { x: projected.x, y: projected.y, visible };
    },
    select(id?: CombatSceneEntityId) {
      if (signal.aborted) return;
      selected = id;
      (id ? entities[id].root : layer).add(selection);
      selection.visible = id !== undefined && !!selection.material.map;
    },
    updateLabels(camera: THREE.PerspectiveCamera, viewportHeight: number, player?: MapPoint, delta = 0) {
      trainerMixer?.update(delta);
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) / Math.max(1, viewportHeight);
      for (const entity of placements) {
        const label = entity.label;
        if (!label) continue;
        const near = !player || Math.hypot(entity.root.position.x - player.x, entity.root.position.z - player.z) < 34;
        label.sprite.visible = near && projectEntity(entity, camera, "name");
        if (label.sprite.visible) label.sprite.scale.set(label.width * pixel, label.height * pixel, 1);
      }
    },
    dispose() {
      if (signal.aborted) return;
      controller.abort();
      borrowedStake?.removeFromParent();
      if (trainerMixer) {
        trainerMixer.stopAllAction();
        trainerMixer.uncacheRoot(trainerMixer.getRoot());
      }
      layer.removeFromParent();
      disposeScene(layer);
    },
  };
}
