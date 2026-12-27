import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { HOANINI_ID } from "@/lib/hoa-dang";
import { disposeScene } from "./client-assets";
import { createCombatBodyPicker } from "./combat-picking";
import { loadAnimatedTitle, loadCreatureTitles } from "./creature-board";
import { GEM_NPC_ID, isBattleMap, REMOVED_LUOYANG_NPCS, toWorldPoint, type GameMapId } from "./game-maps";
import { createHoaniniAura } from "./hoanini-aura";
import { shareSkeletons } from "./light-rig";
import { LONG_BA_THIEN } from "./long-ba-thien";
import type { CityBounds, MapPoint } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { SACH_LAM } from "./sach-lam";
import { VAN_VUONG, createVanVuongAura } from "./van-vuong";
import { PHOENIX_NPC } from "./phoenix-map";
import { TONGLIEU_NPC } from "./tonglieu-map";
import { STARTER_NPC } from "./starter-npc";
import { FORGE_NPCS } from "./forge-npcs";
import { TATTOO_NPC } from "./tattoo-npc";
import { TOKEN_NPC } from "./token-npc";
import { WAR_NPC } from "./war-map";
import { projectLabel } from "./world-label";

const PREFIX = "/assets/lac-duong-local/";
const MODEL_PATH = /^\/assets\/lac-duong-local\/npc-[a-z0-9_-]+\.glb$/i;
const MODEL_RADIUS = 68;
const LABEL_RADIUS = 34;
const LABEL_OFFSET = 0.23;
const MAX_LOADS = 4;

type ModelInfo = { url: string; idle?: string; run?: string; height?: number; scale?: number };
type Placement = MapPoint & {
  id: number | string;
  model: number | string;
  name: string;
  title?: string;
  titleAnimation?: number;
  y?: number;
  heading?: number;
  patrol?: { radius: number; speed: number };
};
type Manifest = {
  scene: string;
  models: Record<string, ModelInfo>;
  placements: Placement[];
};
type LabelMaker = Awaited<ReturnType<typeof loadNpcLabelMaker>>;
type Npc = {
  placement: Placement;
  root: THREE.Group;
  model: THREE.Object3D;
  labelHeight: number;
  poseRadius: number;
  poseTime: number;
  preparing: boolean;
  mixer?: THREE.AnimationMixer;
  label?: ReturnType<LabelMaker>;
  animatedTitle?: Awaited<ReturnType<typeof loadAnimatedTitle>>;
  aura?: ReturnType<typeof createVanVuongAura> | ReturnType<typeof createHoaniniAura>;
};

export function createCityNpcs(scene: THREE.Scene, bounds: CityBounds, heightAt: (x: number, z: number) => number,
  map: GameMapId, prepareShaders?: (object: THREE.Object3D) => Promise<unknown>,
  prepareTextures?: (object: THREE.Object3D, signal: AbortSignal) => Promise<void>) {
  const layer = new THREE.Group();
  layer.name = "NPC";
  scene.add(layer);
  const hoaniniLight = map === "luoyang" ? new THREE.PointLight(0xe2d3ff, 0, 3.25, 0) : undefined;
  if (hoaniniLight) {
    hoaniniLight.name = "HoaniniClothingLight";
    // Keep the shader's light count stable when the NPC loads or leaves the visible area.
    scene.add(hoaniniLight);
  }
  const controller = new AbortController();
  const { signal } = controller;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const selection = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(new THREE.RingGeometry(0.65, 0.78, 40), new THREE.MeshBasicMaterial({
    color: 0xffd34d, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -7,
  }));
  selection.rotation.x = -Math.PI / 2;
  selection.position.y = 0.04;
  layer.add(selection);
  selection.visible = false;
  const models = new Map<string, { asset?: GLTF; bounds?: THREE.Box3 }>();
  const actors = new Map<Placement["id"], Npc>();
  const pickBody = createCombatBodyPicker();
  const poseBounds = new THREE.Sphere();
  const anchor = new THREE.Vector3();
  const projected = new THREE.Vector3();
  let manifest: Manifest | undefined;
  let makeLabel: LabelMaker | undefined;
  let titleSources: ReturnType<typeof loadCreatureTitles> | undefined;
  let loads = 0;
  let refreshAfter = 0;
  let patrolTime = 0;

  async function loadSelectionTexture() {
    const response = await fetch(PREFIX + "npc-selection-ring.png", { signal });
    if (!response.ok) return;
    const image = await createImageBitmap(await response.blob(), { imageOrientation: "flipY" });
    if (signal.aborted) { image.close(); return; }
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    selection.geometry.dispose();
    selection.geometry = new THREE.PlaneGeometry(1.65, 1.65);
    selection.material.map = texture;
    selection.material.color.set(0xffffff);
    selection.material.needsUpdate = true;
  }

  async function loadManifest() {
    if (map === "loidai" || isBattleMap(map)) return;
    const response = await fetch(PREFIX + "npcs.json", { signal });
    if (!response.ok) return;
    const data: Manifest = await response.json();
    if (signal.aborted || data.scene !== "luoyang_new_SP" || !data.models || !Array.isArray(data.placements)) return;
    if (map === "songshan") {
      const { id, model, name, point, heading } = SACH_LAM;
      data.placements = [{ id, model, name, heading, ...toWorldPoint(bounds, point) }];
    } else {
      const { id, name, title, point, heading, model } = VAN_VUONG;
      data.models[id] = model;
      data.placements.push({ id, model: id, name, title, heading, ...toWorldPoint(bounds, point) });
      for (const { point: place, ...npc } of [WAR_NPC, PHOENIX_NPC, TONGLIEU_NPC, STARTER_NPC, TOKEN_NPC, TATTOO_NPC, ...Object.values(FORGE_NPCS)]) data.placements.push({ ...npc, ...toWorldPoint(bounds, place) });
    }
    const ids = new Set<Placement["id"]>();
    data.placements = data.placements.filter(spot => {
      if (!spot || REMOVED_LUOYANG_NPCS.has(spot.id) || ids.has(spot.id) || !MODEL_PATH.test(data.models[spot.model]?.url ?? "")
        || typeof spot.name !== "string" || !spot.name.trim()
        || !Number.isFinite(spot.x) || !Number.isFinite(spot.z)
        || spot.x <= bounds.minX || spot.x >= bounds.maxX || spot.z <= bounds.minZ || spot.z >= bounds.maxZ) return false;
      ids.add(spot.id);
      return true;
    });
    manifest = data;
    refreshAfter = 0;
    if (!data.placements.length) return;
    void loadSelectionTexture().catch(() => undefined);
    const labelMaker = await loadNpcLabelMaker(signal);
    if (!signal.aborted) makeLabel = labelMaker;
  }
  void loadManifest().catch(() => undefined);

  function loadModel(key: string, info: ModelInfo) {
    const entry: { asset?: GLTF; bounds?: THREE.Box3 } = {};
    models.set(key, entry);
    loads++;
    async function open() {
      const response = await fetch(info.url, { signal });
      if (!response.ok) return;
      const buffer = await response.arrayBuffer();
      signal.throwIfAborted();
      const asset = await loader.parseAsync(buffer, PREFIX);
      if (signal.aborted) { disposeScene(asset.scene); return; }
      entry.asset = asset;
      entry.bounds = new THREE.Box3().setFromObject(asset.scene);
    }
    void open().catch(() => undefined).finally(() => { loads--; refreshAfter = 0; });
  }

  async function addAnimatedTitle(actor: Npc, id: number) {
    const source = (await (titleSources ??= loadCreatureTitles(signal)))[id];
    if (!source) return;
    const title = await loadAnimatedTitle(id, source, signal);
    if (actor.placement.id === HOANINI_ID) await prepareTextures?.(title.sprite, signal).catch(() => undefined);
    if (signal.aborted) { disposeScene(title.sprite); return; }
    actor.animatedTitle = title;
    title.sprite.position.y = actor.labelHeight;
    actor.root.add(title.sprite);
    if (actor.label) {
      actor.label.sprite.removeFromParent();
      disposeScene(actor.label.sprite);
      actor.label = undefined;
    }
    refreshAfter = 0;
  }

  function addNpc(spot: Placement, asset: GLTF, info: ModelInfo, bounds?: THREE.Box3): Npc {
    const model = clone(asset.scene);
    shareSkeletons(model);
    const scale = info.scale ?? 1;
    model.scale.multiplyScalar(scale);
    const root = new THREE.Group().add(model);
    root.name = spot.name;
    root.position.set(spot.x, spot.y !== undefined && Number.isFinite(spot.y) ? spot.y : heightAt(spot.x, spot.z), spot.z);
    if (spot.heading !== undefined && Number.isFinite(spot.heading)) root.rotation.y = spot.heading;
    if (map === "luoyang" && (spot.id === LONG_BA_THIEN.id || spot.id === GEM_NPC_ID)) root.rotation.y += Math.PI;
    const prepareActorTextures = spot.id === HOANINI_ID ? prepareTextures : undefined;
    const preparing = !!(prepareShaders || prepareActorTextures);
    root.visible = !preparing;
    layer.add(root);
    const animation = spot.patrol ? info.run : info.idle;
    const clip = THREE.AnimationClip.findByName(asset.animations, animation ?? "idle");
    const mixer = clip ? new THREE.AnimationMixer(model) : undefined;
    if (mixer && clip) mixer.clipAction(clip).play();
    const height = info.height ?? bounds?.max.y;
    const radius = bounds && !bounds.isEmpty() ? Math.hypot(
      Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)),
      Math.max(Math.abs(bounds.min.y), Math.abs(bounds.max.y)),
      Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)),
    ) : 3;
    const actor: Npc = { placement: spot, root, model, mixer,
      labelHeight: height && Number.isFinite(height) ? height * scale + LABEL_OFFSET : 2.1,
      poseRadius: radius * scale + 1, poseTime: 0, preparing };
    if (spot.id === VAN_VUONG.id) actor.aura = createVanVuongAura(root, model);
    if (spot.id === HOANINI_ID && hoaniniLight) actor.aura = createHoaniniAura(model, hoaniniLight);
    if (preparing) {
      const finish = () => {
        if (signal.aborted) return;
        actor.preparing = false;
        refreshAfter = 0;
      };
      const shaders = prepareShaders?.(root).catch(() => undefined) ?? Promise.resolve();
      void shaders.then(() => prepareActorTextures?.(model, signal)).then(finish, finish);
    }
    if (spot.titleAnimation !== undefined) void addAnimatedTitle(actor, spot.titleAnimation).catch(() => undefined);
    return actor;
  }

  function refresh(player: MapPoint) {
    if (!manifest) return;
    const nearby = [];
    for (const spot of manifest.placements) {
      const actor = actors.get(spot.id);
      const point = actor?.root.position ?? spot;
      const distance = Math.hypot(point.x - player.x, point.z - player.z);
      if (actor) actor.root.visible = distance < MODEL_RADIUS && !actor.preparing;
      if (distance < MODEL_RADIUS) nearby.push({ spot, distance });
    }
    nearby.sort((a, b) => a.distance - b.distance);
    for (const { spot, distance } of nearby) {
      const key = String(spot.model);
      const info = manifest.models[key];
      const model = models.get(key);
      if (!model && loads < MAX_LOADS) loadModel(key, info);
      let actor = actors.get(spot.id);
      if (!actor && model?.asset) {
        actor = addNpc(spot, model.asset, info, model.bounds);
        actors.set(spot.id, actor);
      }
      if (!actor) continue;
      const showLabel = distance < LABEL_RADIUS;
      if (showLabel && !actor.label && makeLabel) {
        actor.label = makeLabel(spot.name, actor.animatedTitle ? undefined : spot.title);
        actor.label.sprite.position.y = actor.labelHeight;
        actor.root.add(actor.label.sprite);
      }
      if (actor.label) actor.label.sprite.visible = showLabel;
      if (actor.animatedTitle) actor.animatedTitle.sprite.visible = showLabel;
    }
  }

  function select(actor?: Npc) {
    (actor?.root ?? layer).add(selection);
    selection.visible = !!actor;
  }

  return {
    layer,
    placements: (): readonly Placement[] => manifest?.placements ?? [],
    locate(id: Placement["id"]) {
      return manifest?.placements.find(spot => spot.id === id);
    },
    hasActor: (id: Placement["id"]) => actors.get(id)?.preparing === false,
    project(id: Placement["id"], camera: THREE.Camera) {
      const actor = actors.get(id);
      if (!layer.visible || !actor?.root.visible) return;
      actor.root.getWorldPosition(anchor);
      anchor.y += actor.labelHeight + 0.4;
      if (projectLabel(anchor, camera, projected)) return { x: projected.x, y: projected.y };
    },
    setVisible(visible: boolean, showLight = true) {
      layer.visible = visible;
      if (hoaniniLight) hoaniniLight.visible = showLight;
    },
    pick(raycaster: THREE.Raycaster, limit: number) {
      if (!layer.visible) return;
      const previousFar = raycaster.far;
      let nearest: Npc | undefined;
      let distance = Math.min(limit, previousFar);
      const intersections: THREE.Intersection[] = [];
      for (const actor of actors.values()) {
        if (!actor.root.visible) continue;
        raycaster.far = distance;
        intersections.length = 0;
        // Hoanini's dense skinned mesh is expensive to test on every mouse movement.
        let bodyHit: number | undefined;
        if (actor.placement.id === HOANINI_ID) bodyHit = pickBody(raycaster, actor.root, actor.labelHeight - LABEL_OFFSET);
        else raycaster.intersectObject(actor.model, true, intersections);
        const label = actor.label?.sprite;
        if (label?.visible) raycaster.intersectObject(label, false, intersections);
        const hit = Math.min(bodyHit ?? Infinity, intersections[0]?.distance ?? Infinity);
        if (hit >= distance) continue;
        nearest = actor;
        distance = hit;
      }
      // The healer remains easy to select between gaps in the animated mesh.
      if (!nearest) {
        const healer = actors.get(LONG_BA_THIEN.id);
        if (healer?.root.visible) {
          raycaster.far = distance;
          const bodyHit = pickBody(raycaster, healer.root, healer.labelHeight - LABEL_OFFSET);
          if (bodyHit !== undefined) {
            nearest = healer;
            distance = bodyHit;
          }
        }
      }
      raycaster.far = previousFar;
      return nearest && { actor: nearest, distance };
    },
    select,
    update(delta: number, player: MapPoint, camera: THREE.PerspectiveCamera, viewportHeight: number,
      frustum: THREE.Frustum, nightAmount: number, effectsEnabled: boolean) {
      if (hoaniniLight) hoaniniLight.intensity = 0;
      if (!layer.visible) return;
      patrolTime += delta;
      refreshAfter -= delta;
      if (refreshAfter <= 0) {
        refreshAfter = 0.18;
        refresh(player);
      }
      layer.updateWorldMatrix(true, false);
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, viewportHeight);
      if (selection.visible) selection.rotation.z += delta * 0.2 * Math.PI;
      for (const actor of actors.values()) {
        const { placement, root, label, mixer, animatedTitle, aura } = actor;
        const patrol = placement.patrol;
        if (patrol) {
          const angle = (patrolTime * patrol.speed / patrol.radius) % (2 * Math.PI);
          const x = placement.x + patrol.radius * Math.cos(angle);
          const z = placement.z + patrol.radius * Math.sin(angle);
          root.position.set(x, heightAt(x, z), z);
          root.rotation.y = -angle;
        }
        if (!root.visible) continue;
        if (label?.sprite.visible && label.sprite.scale.y !== label.height * pixel) {
          label.sprite.scale.set(label.width * pixel, label.height * pixel, 1);
        }
        if (animatedTitle?.sprite.visible) animatedTitle.update(performance.now(), pixel);
        if (mixer || aura) {
          actor.poseTime += delta;
          poseBounds.set(root.position, actor.poseRadius);
          const inView = frustum.intersectsSphere(poseBounds);
          if (inView) {
            mixer?.update(actor.poseTime);
            actor.poseTime = 0;
          }
          if (inView || placement.id === HOANINI_ID) {
            aura?.update(delta, nightAmount, effectsEnabled, Math.hypot(root.position.x - player.x, root.position.z - player.z), 1 / pixel);
          }
        }
        root.updateMatrixWorld(true);
      }
    },
    dispose() {
      controller.abort();
      layer.removeFromParent();
      hoaniniLight?.removeFromParent();
      hoaniniLight?.dispose();
      for (const { mixer, aura } of actors.values()) {
        aura?.dispose();
        if (!mixer) continue;
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot());
      }
      for (const { asset } of models.values()) {
        if (asset) layer.add(asset.scene);
      }
      disposeScene(layer);
    },
  };
}
