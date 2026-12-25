import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HOA_DANG_ASCENT_MS, HOA_DANG_ASSETS, HOA_DANG_LANTERN_NAME, type HoaDangScene } from "@/lib/hoa-dang";
import { disposeScene } from "./client-assets";
import { CLIENT_ASSET_ROOT, toWorldPoint } from "./game-maps";
import type { CityBounds, MapPoint } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";

export type HoaDangTarget = { kind: "lamp" | "bag"; lampId: string };
const LANTERN_HOVER_HEIGHT = 0.24;
const LANTERN_LIGHT_HEIGHT = 0.68;

type SceneObject = {
  target: HoaDangTarget;
  root: THREE.Group;
  baseY: number;
  label: ReturnType<Awaited<ReturnType<typeof loadNpcLabelMaker>>>;
  fliesAt: number | null;
  expiresAt: number;
};
type PropModel = { scene: THREE.Group; height: number };

export function createHoaDangWorld(scene: THREE.Scene, bounds: CityBounds, heightAt: (x: number, z: number) => number) {
  const abort = new AbortController();
  const layer = new THREE.Group();
  layer.name = "Hoa Đăng";
  scene.add(layer);
  const props = new Map<string, SceneObject>();
  const lights = Array.from({ length: 3 }, () => new THREE.PointLight(0xffc278, 0, 4.8, 2));
  // Culling the event props must not invalidate the map's light shaders.
  scene.add(...lights);
  let models: Record<HoaDangTarget["kind"], PropModel> | undefined;
  let makeLabel: Awaited<ReturnType<typeof loadNpcLabelMaker>> | undefined;
  let loadAfter = 0;
  let lastSource: HoaDangScene | undefined;
  let clockOffset = 0;

  async function loadMedia() {
    const loader = new GLTFLoader();
    const signal = abort.signal;
    const files = await Promise.allSettled([
      loader.loadAsync(HOA_DANG_ASSETS + "lantern.glb"),
      loader.loadAsync(CLIENT_ASSET_ROOT + "songshan/loot/bag.glb"),
      loadNpcLabelMaker(signal),
    ]);
    const [lamp, bag, labels] = files;
    if (signal.aborted || lamp.status !== "fulfilled" || bag.status !== "fulfilled" || labels.status !== "fulfilled") {
      if (lamp.status === "fulfilled") disposeScene(lamp.value.scene);
      if (bag.status === "fulfilled") disposeScene(bag.value.scene);
      if (!signal.aborted) loadAfter = Date.now() + 8_000;
      return;
    }
    lamp.value.scene.traverse(object => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) {
        object.material.emissive.set(0xffffff);
        object.material.emissiveMap = object.material.map;
        object.material.emissiveIntensity = 0.3;
      }
    });
    function groundModel(model: THREE.Group, clearance = 0) {
      const box = new THREE.Box3().setFromObject(model);
      model.position.y += clearance - box.min.y;
      return { scene: model, height: box.max.y - box.min.y + clearance };
    }
    // The native lotus lantern is authored in centimeters.
    lamp.value.scene.scale.setScalar(0.01);
    models = { lamp: groundModel(lamp.value.scene, LANTERN_HOVER_HEIGHT), bag: groundModel(bag.value.scene) };
    makeLabel = labels.value;
    lastSource = undefined;
  }

  function put(key: string, target: HoaDangTarget, position: MapPoint, name: string, fliesAt: number | null, expiresAt = Infinity) {
    if (props.has(key) || !models || !makeLabel) return;
    const model = models[target.kind];
    const root = new THREE.Group().add(model.scene.clone());
    const point = toWorldPoint(bounds, position);
    const baseY = heightAt(point.x, point.z);
    const label = target.kind === "lamp" ? makeLabel(HOA_DANG_LANTERN_NAME, name) : makeLabel(name);
    label.sprite.position.y = Math.max(0.25, model.height) + 0.08;
    root.add(label.sprite);
    root.position.set(point.x, baseY, point.z);
    layer.add(root);
    props.set(key, { target, root, baseY, label, fliesAt, expiresAt });
  }

  function remove(key: string, object: SceneObject) {
    object.root.removeFromParent();
    disposeScene(object.label.sprite);
    props.delete(key);
  }

  return {
    update(source: HoaDangScene | undefined, player: MapPoint, camera: THREE.PerspectiveCamera, viewportHeight: number, visible: boolean) {
      layer.visible = visible;
      if (!visible) {
        for (const light of lights) light.intensity = 0;
        return;
      }
      if (source !== lastSource) {
        lastSource = source;
        clockOffset = source ? Date.now() - source.serverTime : 0;
        if (source && (source.lamps.length || source.bags.length) && !models && Date.now() >= loadAfter) {
          loadAfter = Infinity;
          void loadMedia();
        }
        const present = new Set<string>();
        for (const lamp of source?.lamps ?? []) {
          const key = "hoa-dang:lamp:" + lamp.id;
          present.add(key);
          put(key, { kind: "lamp", lampId: lamp.id }, lamp.position, lamp.name, lamp.fliesAt);
        }
        for (const bag of source?.bags ?? []) {
          const key = "hoa-dang:bag:" + bag.id;
          present.add(key);
          put(key, { kind: "bag", lampId: bag.id }, bag.position, "Bọc Hoa Đăng", null, bag.expiresAt);
        }
        for (const [key, object] of props) if (!present.has(key)) remove(key, object);
      }
      const now = Date.now() - clockOffset;
      const pixels = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, viewportHeight);
      const nearbyLights: { distance: number; point: THREE.Vector3 }[] = [];
      for (const { root, baseY, label, fliesAt, expiresAt } of props.values()) {
        const distance = Math.hypot(root.position.x - player.x, root.position.z - player.z);
        const lift = fliesAt === null ? 0 : Math.max(0, (now - fliesAt) / HOA_DANG_ASCENT_MS);
        root.visible = distance < 55 && lift < 1 && now < expiresAt;
        root.position.y = baseY + 18 * lift * lift;
        label.sprite.visible = distance < 28;
        label.sprite.scale.set(label.width * pixels, label.height * pixels, 1);
        if (fliesAt !== null && root.visible && distance < 13) nearbyLights.push({ distance, point: root.position });
      }
      nearbyLights.sort((a, b) => a.distance - b.distance);
      for (const [index, light] of lights.entries()) {
        const selected = nearbyLights[index];
        light.intensity = selected ? 1.35 : 0;
        if (selected) light.position.copy(selected.point).y += LANTERN_LIGHT_HEIGHT;
      }
    },
    target(id: string | number) { return typeof id === "string" ? props.get(id)?.target : undefined; },
    pick(raycaster: THREE.Raycaster, limit: number) {
      if (!layer.visible) return;
      let hit: (MapPoint & { id: string; kind: HoaDangTarget["kind"]; distance: number }) | undefined;
      const far = raycaster.far;
      const now = Date.now() - clockOffset;
      for (const [id, { target, root, fliesAt, expiresAt }] of props) {
        if (!root.visible || now >= expiresAt || (fliesAt !== null && now >= fliesAt)) continue;
        raycaster.far = hit?.distance ?? limit;
        const intersect = raycaster.intersectObject(root, true)[0];
        if (intersect) hit = { id, kind: target.kind, x: root.position.x, z: root.position.z, distance: intersect.distance };
      }
      raycaster.far = far;
      return hit;
    },
    dispose() {
      abort.abort();
      for (const [key, object] of props) remove(key, object);
      if (models) for (const model of Object.values(models)) disposeScene(model.scene);
      layer.removeFromParent();
      scene.remove(...lights);
      for (const light of lights) light.dispose();
    },
  };
}
