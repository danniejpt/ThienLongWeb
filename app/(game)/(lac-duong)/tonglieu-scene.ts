import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { SongshanMob } from "@/lib/lac-duong-combat/songshan";
import { SIDE_COLORS, TONGLIEU_CAPTURE_RADIUS, type TongLieuView } from "@/lib/luoyang-online/tonglieu";
import { disposeScene } from "./client-assets";
import type { MapPoint } from "./navigation";
import { createTongLieuEffects } from "./tonglieu-effects";
import { TONGLIEU_CAULDRONS, TONGLIEU_STRUCTURES } from "./tonglieu-map";
import { TONGLIEU_CAULDRON_MODELS, TONGLIEU_RUINS } from "./tonglieu-models";

const NEUTRAL = 0xd8cba2;
const BEAM_HEIGHT = 26;

const groundRing = (inner: number, outer: number, color: number, opacity: number) => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  ring.rotation.x = -Math.PI / 2;
  return ring;
};

function createBeam() {
  const geometry = new THREE.CylinderGeometry(0.35, 0.6, BEAM_HEIGHT, 14, 1, true).translate(0, BEAM_HEIGHT / 2, 0);
  const position = geometry.getAttribute("position");
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: position.count }, (_, index) => {
    const shade = 1 - position.getY(index) / BEAM_HEIGHT;
    return [shade, shade, shade];
  }).flat(), 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    vertexColors: true, side: THREE.DoubleSide, opacity: 0.4 }));
}

type Options = {
  scene: THREE.Scene;
  /** Folder of the map's own effects. */
  environment: string;
  toWorld(point: MapPoint): MapPoint;
  heightAt(x: number, z: number): number;
  shade?: (root: THREE.Object3D) => void;
  prepareShaders?: (object: THREE.Object3D) => Promise<unknown>;
};

/** What stands on the Tống Liêu field besides its fighters: ruins, cauldrons with the colour of their owner, fire rings, meteors and smoke. */
export function createTongLieuScene({ scene, environment, toWorld, heightAt, shade, prepareShaders }: Options) {
  const controller = new AbortController();
  const { signal } = controller;
  const layer = new THREE.Group();
  layer.name = "Chiến Trường Tống Liêu";
  scene.add(layer);
  const loader = new GLTFLoader();
  const failed = (error: unknown) => { if (!signal.aborted) console.error("Không tải được cảnh Tống Liêu.", error); };
  let mixer: THREE.AnimationMixer | undefined;
  let effects: Awaited<ReturnType<typeof createTongLieuEffects>> | undefined;

  async function load(url: string) {
    const model = await loader.loadAsync(url);
    if (signal.aborted) disposeScene(model.scene);
    signal.throwIfAborted();
    await prepareShaders?.(model.scene);
    signal.throwIfAborted();
    return model;
  }

  const place = (object: THREE.Object3D, point: MapPoint) => {
    const { x, z } = toWorld(point);
    object.position.set(x, heightAt(x, z), z);
    return object;
  };

  const cauldrons = TONGLIEU_CAULDRONS.map(spot => {
    const root = place(new THREE.Group(), spot);
    const ring = groundRing(TONGLIEU_CAPTURE_RADIUS - 0.35, TONGLIEU_CAPTURE_RADIUS, NEUTRAL, 0.75);
    const filling = groundRing(0.01, TONGLIEU_CAPTURE_RADIUS - 0.4, NEUTRAL, 0.28);
    // The floor under the ring is not level, so both lie just above its highest point.
    const rise = Math.max(...Array.from({ length: 24 }, (_, index) => {
      const angle = index * Math.PI / 12;
      const { x, z } = root.position;
      return heightAt(x + Math.cos(angle) * TONGLIEU_CAPTURE_RADIUS, z + Math.sin(angle) * TONGLIEU_CAPTURE_RADIUS);
    })) - root.position.y;
    ring.position.y = Math.max(0, rise) + 0.12;
    filling.position.y = Math.max(0, rise) + 0.08;
    const beam = createBeam();
    root.add(ring, filling, beam);
    layer.add(root);
    const { url, scale } = TONGLIEU_CAULDRON_MODELS[spot.id];
    void load(url).then(({ scene: model }) => {
      model.scale.setScalar(scale);
      shade?.(model);
      root.add(model);
    }).catch(failed);
    return { ring, filling, beam };
  });

  const ruins = new Map<number, THREE.Object3D>();
  const ruinModels = new Map<string, Promise<THREE.Object3D>>();
  function ruin(index: number) {
    const spot = TONGLIEU_STRUCTURES[index], asset = TONGLIEU_RUINS[spot.kind];
    if (!asset || ruins.has(index)) return;
    const root = place(new THREE.Group(), spot);
    root.rotation.y = spot.side === "lieu" ? 0 : Math.PI;
    root.scale.setScalar(asset.scale);
    ruins.set(index, root);
    layer.add(root);
    let model = ruinModels.get(asset.url);
    if (!model) ruinModels.set(asset.url, model = load(asset.url).then(({ scene: made }) => made));
    model.then(made => {
      const copy = made.clone();
      shade?.(copy);
      root.add(copy);
    }).catch(failed);
  }

  const fires = [groundRing(0.01, 1, 0xff5a1c, 0.42), groundRing(0.01, 1, 0xff5a1c, 0.42)];
  for (const fire of fires) {
    const edge = groundRing(0.93, 1, 0xffd257, 0.9);
    edge.rotation.x = 0;
    edge.position.z = 0.02;
    fire.add(edge);
    fire.visible = false;
    layer.add(fire);
  }

  void load(environment + "moving.glb").then(({ scene: model, animations }) => {
    layer.add(model);
    mixer = new THREE.AnimationMixer(model);
    for (const clip of animations) mixer.clipAction(clip).play();
  }).catch(failed);
  void createTongLieuEffects(layer, environment, signal).then(made => { effects = made; }).catch(failed);

  return {
    update(view: TongLieuView | undefined, mobs: readonly SongshanMob[], now: number, delta: number, camera: THREE.Camera, detailed: boolean) {
      mixer?.update(delta);
      for (const child of layer.children) if (child.name.startsWith("Effect ")) child.visible = detailed;
      if (detailed) effects?.update(delta, camera);
      cauldrons.forEach(({ ring, filling, beam }, index) => {
        const state = view?.cauldrons[index];
        const color = state?.owner ? SIDE_COLORS[state.owner] : NEUTRAL;
        ring.material.color.setHex(color);
        beam.material.color.setHex(color);
        beam.visible = !!state?.owner;
        filling.visible = !!state?.taking && state.progress > 0;
        if (!state?.taking) return;
        filling.material.color.setHex(SIDE_COLORS[state.taking]);
        filling.scale.setScalar(Math.max(0.05, state.progress));
      });
      view?.structures.forEach(({ hp }, index) => {
        if (hp <= 0) return ruin(index);
        const old = ruins.get(index);
        if (old) { old.removeFromParent(); ruins.delete(index); }
      });
      // One ring for each Chu Tước tower.
      const burning = mobs.flatMap(({ danger }) => danger ?? []);
      fires.forEach((fire, index) => {
        const danger = burning[index];
        fire.visible = !!danger;
        if (!danger) return;
        const { x, z } = toWorld(danger.ground);
        fire.position.set(x, heightAt(x, z) + 0.15, z);
        fire.scale.setScalar(danger.radius);
        fire.material.opacity = 0.36 + 0.12 * Math.sin(now * 0.012);
      });
    },
    dispose() {
      controller.abort();
      mixer?.stopAllAction();
      effects?.dispose();
      layer.removeFromParent();
      disposeScene(layer);
    },
  };
}
