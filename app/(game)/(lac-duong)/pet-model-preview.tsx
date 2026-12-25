"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { prepareModelTextures } from "./client-assets";
import { disposePetRig, PET_TEXTURES_PER_FRAME, retainPetModel } from "./pet-model-resource";
import { PET_VISUALS, type PetVisual } from "./pet-models";
import { createPetMutationAppearance } from "./pet-mutation-appearance";
import "./pet-model-preview.css";

const PREVIEW_IDLE_MS = 30_000;
type PreviewStage = ReturnType<typeof createPreviewStage>;
let standby: { stage: PreviewStage; expiry: number } | undefined;

function acquireStage(asset: PetVisual) {
  if (standby?.stage.asset === asset) {
    const { stage, expiry } = standby;
    standby = undefined;
    window.clearTimeout(expiry);
    if (stage.reusable()) return stage;
    stage.dispose();
  }
  return createPreviewStage(asset);
}

function releaseStage(stage: PreviewStage) {
  stage.detach();
  if (!stage.reusable()) {
    stage.dispose();
    return;
  }
  if (standby) {
    window.clearTimeout(standby.expiry);
    standby.stage.dispose();
  }
  standby = { stage, expiry: window.setTimeout(() => {
    standby = undefined;
    stage.dispose();
  }, PREVIEW_IDLE_MS) };
}

function createPreviewStage(asset: PetVisual) {
  const controller = new AbortController();
  const { signal } = controller;
  const resource = retainPetModel(asset.url);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.04, 48);
  scene.add(new THREE.HemisphereLight(0xfffbf6, 0xccc5bd, 2));
  const light = new THREE.DirectionalLight(0xfff6e7, 2);
  light.position.set(-2, 4, 3);
  scene.add(light);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let host: HTMLDivElement | undefined;
  let readTurn: (() => number) | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  let observer: ResizeObserver | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let model: THREE.Object3D | undefined;
  let size: THREE.Vector3 | undefined;
  let appearance: ReturnType<typeof createPetMutationAppearance> | undefined;
  let frame = 0;
  let previous = 0;
  let width = 0;
  let height = 0;
  let prepared = false;
  let redraw = false;

  function requestFrame() {
    if (prepared && host && width && height && !frame && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function tick(at: number) {
    frame = 0;
    if (!host || !renderer || !model || document.hidden || !width || !height || signal.aborted) return;
    const turn = readTurn?.() ?? 0;
    const animate = !motion.matches;
    if (redraw || ((animate || turn) && at - previous >= 1000 / 24)) {
      const delta = previous ? Math.min(0.10, (at - previous) / 1000) : 0;
      previous = at;
      redraw = false;
      model.rotation.y += turn * delta * 1.8;
      if (animate) {
        mixer?.update(delta);
        appearance?.update(delta, 0);
      }
      renderer.render(scene, camera);
      host.dataset.ready = "true";
    }
    if (animate || turn) requestFrame();
    else previous = 0;
  }

  function resize() {
    const nextWidth = host?.clientWidth ?? 0;
    const nextHeight = host?.clientHeight ?? 0;
    if (width === nextWidth && height === nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    if (!renderer || !width || !height) return;
    camera.aspect = width / height;
    const center = asset.camera?.height ?? 0;
    const radius = size ? Math.hypot(size.x, size.z) / 2 : 0;
    const distance = asset.camera?.distance ?? (size ? radius + Math.max(size.y / 2, radius / camera.aspect) /
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : 5);
    camera.position.set(distance * 0.35, center + distance * 0.13, distance);
    camera.lookAt(0, center, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    redraw = true;
    requestFrame();
  }

  function visibility() {
    previous = 0;
    redraw = true;
    requestFrame();
  }

  function show() {
    if (!host || !renderer || !model) return;
    model.rotation.y = 0;
    mixer?.setTime(0);
    host.append(renderer.domElement);
    observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    visibility();
  }

  function detach() {
    cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    observer = undefined;
    document.removeEventListener("visibilitychange", visibility);
    motion.removeEventListener("change", visibility);
    renderer?.domElement.remove();
    if (host) delete host.dataset.ready;
    host = undefined;
    readTurn = undefined;
    width = height = 0;
  }

  async function prepare() {
    const parsed = await resource.ready;
    signal.throwIfAborted();
    // An already cached model can resolve in the same task as the opening click.
    // Let the native panel paint before preparing the WebGL preview.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const rig = clone(parsed.scene) as THREE.Group;
    model = rig;
    const idle = parsed.animations.find(clip => clip.name === "idle");
    if (idle) {
      mixer = new THREE.AnimationMixer(rig);
      mixer.clipAction(idle).play();
    }
    if (!asset.camera) {
      mixer?.update(0);
      rig.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(rig);
      if (!bounds.isEmpty()) {
        size = bounds.getSize(new THREE.Vector3());
        rig.position.sub(bounds.getCenter(new THREE.Vector3()));
        model = new THREE.Group().add(rig);
      }
    }
    scene.add(model);
    if (asset.light || parsed.asset.extras?.petNativeMaterials) {
      rig.traverse(object => { if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false; });
      appearance = createPetMutationAppearance(parsed, rig, asset.light, { transparentBackdrop: true });
      appearance.update(0, 0);
      await appearance.ready;
      signal.throwIfAborted();
    }
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    await Promise.all([
      prepareModelTextures(renderer, scene, signal, appearance?.textures, PET_TEXTURES_PER_FRAME),
      renderer.compileAsync(scene, camera),
    ]);
    signal.throwIfAborted();
    prepared = true;
    show();
  }

  void prepare().catch(() => undefined);
  return {
    asset,
    attach(element: HTMLDivElement, turn: () => number) {
      host = element;
      readTurn = turn;
      document.addEventListener("visibilitychange", visibility);
      motion.addEventListener("change", visibility);
      if (prepared) show();
    },
    detach,
    requestFrame,
    reusable: () => prepared && !!renderer && !renderer.getContext().isContextLost(),
    dispose() {
      controller.abort();
      detach();
      mixer?.stopAllAction();
      appearance?.dispose();
      if (model) disposePetRig(model);
      renderer?.dispose();
      renderer?.forceContextLoss();
      resource.release();
    },
  };
}

export function PetModelPreview({ speciesId, turn = 0 }: { speciesId?: string; turn?: number }) {
  const surface = useRef<HTMLDivElement>(null);
  const stage = useRef<PreviewStage | undefined>(undefined);
  const turnInput = useRef(turn);
  const asset = speciesId ? PET_VISUALS[speciesId] : undefined;
  useLayoutEffect(() => {
    turnInput.current = turn;
    stage.current?.requestFrame();
  }, [turn]);

  useEffect(() => {
    const host = surface.current;
    if (!host || !asset) return;
    const current = stage.current = acquireStage(asset);
    current.attach(host, () => turnInput.current);
    return () => {
      stage.current = undefined;
      releaseStage(current);
    };
  }, [asset]);

  return <div key={asset?.url} className="ld-pet-model-preview" ref={surface} aria-hidden="true" />;
}
