"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import * as THREE from "three";
import type { LuoyangAppearance } from "@/lib/luoyang-character";
import native from "./appearance-service-layouts.generated.json";
import { disposeScene, loadPlayerResource, updatePlayerAppearance } from "./client-assets";
import { BitmapText } from "./hud-font";
import { RepeatButton } from "./repeat-button";

type View = { root: THREE.Group; draw: () => void };
const HEAD_CAMERA = native.headCamera;

export function AppearanceHeadPreview({ appearance, model, left, right }: {
  appearance: LuoyangAppearance;
  model: CSSProperties;
  left: CSSProperties;
  right: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef(0);
  const look = useRef(appearance);
  const loadedAppearance = useRef<LuoyangAppearance | undefined>(undefined);
  const [view, setView] = useState<View>();
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const { gender } = appearance;

  useLayoutEffect(() => { look.current = appearance; }, [appearance]);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const controller = new AbortController();
    const { signal } = controller;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: surface, alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      setStatus("unavailable");
      return;
    }
    renderer.setClearColor(0, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    const scene = new THREE.Scene();
    const pivot = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(HEAD_CAMERA.fov, 1);
    const key = new THREE.DirectionalLight(0xffffff);
    scene.add(pivot, key, key.target, new THREE.AmbientLight(0xffffff));
    let root: THREE.Group | undefined;

    function draw() {
      if (signal.aborted || !root) return;
      pivot.rotation.y = heading.current;
      renderer.render(scene, camera);
    }

    function resizeModel() {
      if (signal.aborted || !root) return;
      const { clientWidth: width, clientHeight: height } = surface!;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw();
    }

    function onContextLost(event: Event) {
      event.preventDefault();
      controller.abort();
      setStatus("unavailable");
    }

    const resize = new ResizeObserver(resizeModel);
    resize.observe(surface);
    surface.addEventListener("webglcontextlost", onContextLost, { signal });
    const initialAppearance = look.current;
    setView(undefined);
    setStatus("loading");
    void loadPlayerResource(signal, initialAppearance).then(resource => {
      if (signal.aborted) {
        disposeScene(resource.model.scene);
        return;
      }
      root = resource.model.scene;
      const idle = resource.model.animations.find(clip => clip.name === "idle");
      if (idle) {
        const mixer = new THREE.AnimationMixer(root);
        mixer.clipAction(idle).play();
        mixer.setTime(0);
      }
      // Player_Head presents the base actor through Camera_Head. The lens crops
      // the body below the shoulders and stays fixed when the player picks a different style.
      pivot.add(root);
      const starter = root.getObjectByName("Starter");
      if (!starter) throw new Error("Thiếu mô hình nhân vật xem trước.");
      const { x, y, z } = starter.getWorldPosition(new THREE.Vector3());
      const scale = starter.scale.x;
      const unit = scale * HEAD_CAMERA.worldUnits;
      const { height, distance } = HEAD_CAMERA.presets[gender];
      const targetY = y + height * unit;
      camera.near = HEAD_CAMERA.near * scale;
      camera.position.set(x, targetY + HEAD_CAMERA.eyeLift * distance * unit, z + distance * unit);
      camera.lookAt(x, targetY, z);
      key.position.copy(camera.position);
      key.target.position.set(x, targetY, z);
      resizeModel();
      loadedAppearance.current = initialAppearance;
      setView({ root, draw });
      setStatus("ready");
    }).catch(() => { if (!signal.aborted) setStatus("unavailable"); });

    return () => {
      controller.abort();
      resize.disconnect();
      disposeScene(scene);
      renderer.dispose();
      queueMicrotask(() => { if (!surface.isConnected) renderer.forceContextLoss(); });
    };
  }, [gender]);

  useEffect(() => {
    if (!view || loadedAppearance.current === appearance) return;
    const controller = new AbortController();
    void updatePlayerAppearance(view.root, appearance, controller.signal).then(() => {
      if (controller.signal.aborted) return;
      loadedAppearance.current = appearance;
      view.draw();
      setStatus("ready");
    }).catch(() => { if (!controller.signal.aborted) setStatus("unavailable"); });
    return () => controller.abort();
  }, [view, appearance]);

  function rotate(direction: number) {
    heading.current += direction * HEAD_CAMERA.turnStep;
    view?.draw();
  }

  return <>
    <div className="ld-appearance-model" style={model}>
      <canvas ref={canvas} aria-label="Xem trước ngoại hình" data-ready={status === "ready"} />
      {status !== "ready" && <div className="ld-appearance-model-status" role="status">
        <BitmapText className="" value={status === "loading" ? "Đang tải mô hình…" : "Mô hình chưa khả dụng"} />
      </div>}
    </div>
    <RepeatButton className="ld-appearance-turn" data-turn="left" style={left}
      aria-label="Xoay sang trái" disabled={status !== "ready"} repeatInterval={32}
      onPress={() => rotate(-1)} />
    <RepeatButton className="ld-appearance-turn" data-turn="right" style={right}
      aria-label="Xoay sang phải" disabled={status !== "ready"} repeatInterval={32}
      onPress={() => rotate(1)} />
  </>;
}
