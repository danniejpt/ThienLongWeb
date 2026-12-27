import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import * as THREE from "three";
import type { LuoyangAppearance } from "@/lib/luoyang-character";
import { createActor } from "./actor";
import { playerJoint } from "./character-model";
import { disposeScene, loadPlayerOutfit, loadPlayerResource, prepareModelTextures,
  updatePlayerAppearance, type ActorResource } from "./client-assets";
import { createEquipmentAppearance, type EquippedAppearance } from "./equipment-appearance";
import { TOUCH_PORTRAIT_MEDIA } from "./game-device";
import type { GraphicsQuality } from "./graphics-settings";
import { RepeatButton } from "./repeat-button";
import { shopAppearance, shopOutfitAsset } from "./shop-appearance";
import "./character-preview.css";

const ROTATION_STEP = Math.PI / 7;
const ROTATION_HOLD_STEP = Math.PI / 28;

type Props = EquippedAppearance & {
  appearance?: LuoyangAppearance;
  weaponName?: string;
  quality?: GraphicsQuality;
  portrait?: string;
  roleControls?: boolean;
  visible?: boolean;
};

function lightPreview(scene: THREE.Scene, roleControls: boolean) {
  if (roleControls) {
    const ambient = new THREE.HemisphereLight(0xfffbf6, 0xccc5bd, 2.0);
    const key = new THREE.DirectionalLight(0xfff5eb, 0.88);
    key.position.set(-2.1, 1.3, 5.2);
    const fill = new THREE.DirectionalLight(0xf4f7ff, 0.52);
    fill.position.set(2.8, 0.2, 5.6);
    scene.add(ambient, key, fill);
    return;
  }

  const ambient = new THREE.HemisphereLight(0xf5fff4, 0x6e786c, 2.15);
  const key = new THREE.DirectionalLight(0xfff2cc, 2);
  key.position.set(-3, 4, 5);
  const rim = new THREE.DirectionalLight(0x91daca, 1.35);
  rim.position.set(3, 2, -3);
  scene.add(ambient, key, rim);
}

export const CharacterPreview = memo(function CharacterPreview({
  weaponId, weaponGemId, weaponSkinId, armorId, soulVisual, outfitId, weaponName, quality = "medium", appearance, portrait, roleControls = false,
  visible = true,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const appear = useRef<ReturnType<typeof createEquipmentAppearance> | null>(null);
  const previewActor = useRef<ReturnType<typeof createActor> | null>(null);
  const currentAppearance = useRef(appearance);
  const currentOutfitId = useRef(outfitId);
  const changeOutfit = useRef<((id: EquippedAppearance["outfitId"], signal: AbortSignal) => Promise<void>) | null>(null);
  const loadedAppearance = useRef<LuoyangAppearance | undefined>(undefined);
  const previewVisible = useRef(visible);
  const repaint = useRef<(() => void) | null>(null);
  const gender = appearance?.gender;
  const equipped = useRef<EquippedAppearance>({ weaponId, weaponGemId, weaponSkinId, armorId, soulVisual });
  const spin = useRef(0.22);
  const zoom = useRef(1);
  const drag = useRef<{ pointer: number; x: number } | null>(null);
  const currentQuality = useRef(quality);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [player, setPlayer] = useState<ActorResource | null>(null);
  const [appearanceStatus, setAppearanceStatus] = useState<"loading" | "unavailable">();

  useEffect(() => {
    currentQuality.current = quality;
    repaint.current?.();
  }, [quality]);

  useLayoutEffect(() => {
    previewVisible.current = visible;
    repaint.current?.();
  }, [visible]);

  useEffect(() => {
    currentAppearance.current = appearance;
    if (!visible || !appearance || !player || player.info.gender !== appearance.gender) return;
    if (appearance === loadedAppearance.current) {
      setAppearanceStatus(undefined);
      return;
    }
    const request = new AbortController();
    setAppearanceStatus("loading");
    void updatePlayerAppearance(player.model.scene, appearance, request.signal).then(() => {
      if (!request.signal.aborted) {
        loadedAppearance.current = appearance;
        setAppearanceStatus(undefined);
        repaint.current?.();
      }
    }).catch(() => {
      if (!request.signal.aborted) setAppearanceStatus("unavailable");
    });
    return () => request.abort();
  }, [appearance, player, visible]);

  useEffect(() => {
    currentOutfitId.current = outfitId;
    if (!visible || !player) return;
    const request = new AbortController();
    void changeOutfit.current?.(outfitId, request.signal);
    return () => request.abort();
  }, [outfitId, player, visible]);

  useEffect(() => {
    equipped.current = { weaponId, weaponGemId, weaponSkinId, armorId, soulVisual };
    if (!visible || !player) return;
    const loading = appear.current?.update(equipped.current);
    previewActor.current?.setWeapon(weaponId, weaponSkinId);
    previewActor.current?.update(0, 0);
    repaint.current?.();
    void loading?.then(() => repaint.current?.());
  }, [weaponId, weaponGemId, weaponSkinId, armorId, soulVisual, player, visible]);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const controller = new AbortController();
    const { signal } = controller;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: surface, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setStatus("unavailable");
      return;
    }
    setPlayer(null);
    setAppearanceStatus(undefined);
    setStatus("loading");
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const scene = new THREE.Scene();
    const stage = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.02, 20);
    scene.add(stage);
    lightPreview(scene, roleControls);
    let actor: ReturnType<typeof createActor> | undefined;
    let outfit: Awaited<ReturnType<typeof loadPlayerOutfit>> | undefined;
    let outfitAsset: string | undefined;
    let frameId = 0;
    let roleBounds: { top: number; radius: number } | undefined;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const portrait = window.matchMedia(TOUCH_PORTRAIT_MEDIA);
    let previousRatio = 0;
    let previous = 0;
    function frame(now: number) {
      frameId = 0;
      if (signal.aborted || document.hidden || portrait.matches) return;
      const detail = currentQuality.current;
      const interval = detail === "low" ? 66 : detail === "medium" ? 40 : 30;
      if (previous && now - previous < interval) {
        requestFrame();
        return;
      }
      const ratio = Math.min(window.devicePixelRatio, detail === "low" ? 1 : detail === "medium" ? 1.25 : 1.5);
      if (previousRatio !== ratio) {
        renderer.setPixelRatio(ratio);
        previousRatio = ratio;
      }
      const delta = previous ? Math.min((now - previous) / 1000, 0.075) : 0;
      previous = now;
      stage.rotation.y = reduceMotion.matches || !delta ? spin.current
        : THREE.MathUtils.damp(stage.rotation.y, spin.current, 15, delta);
      const turning = Math.abs(stage.rotation.y - spin.current) > 0.001;
      if (!turning) stage.rotation.y = spin.current;
      const animate = !reduceMotion.matches && detail !== "low";
      actor?.setEffectsEnabled(animate);
      if (animate) actor?.update(delta, 0);
      outfit?.flowLight?.setEnabled(animate);
      if (animate) outfit?.flowLight?.update(delta);
      appear.current?.update(delta, animate, camera);
      if (camera.zoom !== zoom.current) fitCamera();
      renderer.render(scene, camera);
      if (animate || turning) requestFrame();
    }
    function requestFrame() {
      if (!previewVisible.current) {
        cancelAnimationFrame(frameId);
        frameId = 0;
        previous = 0;
      } else if (!frameId && actor && !signal.aborted) frameId = requestAnimationFrame(frame);
    }
    repaint.current = requestFrame;
    document.addEventListener("visibilitychange", requestFrame, { signal });
    reduceMotion.addEventListener("change", requestFrame, { signal });
    portrait.addEventListener("change", requestFrame, { signal });

    function fitCamera(viewZoom = zoom.current) {
      const center = 0.93 + 0.62 * (viewZoom - 1);
      const distance = Math.max(3.45, (roleControls ? 2.05 : 2.6) / camera.aspect);
      camera.position.set(0, center + 0.13 + distance * 0.035, distance);
      camera.lookAt(0, center, 0);
      camera.zoom = viewZoom;
      camera.updateProjectionMatrix();
    }

    function fitRoleModel() {
      if (!roleBounds) return;
      const { top, radius } = roleBounds;
      fitCamera(1);
      camera.updateMatrixWorld();
      const point = new THREE.Vector3();
      const fits = (scale: number) => point.set(0, top * scale, 0.28 * scale).project(camera).y <= 0.9 &&
        point.set(radius * scale, top * scale / 2, 0).project(camera).x <= 0.92;
      let scale = 1;
      if (!fits(scale)) {
        let max = scale;
        scale = 0;
        for (let step = 0; step < 8; step++) {
          const candidate = (scale + max) / 2;
          if (fits(candidate)) scale = candidate;
          else max = candidate;
        }
      }
      // The stage origin stays on the pedestal as the model scales around its feet.
      stage.scale.setScalar(scale);
    }

    function fitAppearance() {
      if (!roleControls || !actor) return;
      stage.scale.setScalar(1);
      scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(actor.root, true);
      if (!bounds.isEmpty()) {
        const { min, max } = bounds;
        const head = playerJoint(actor.root, "m_Bip01_Head")?.getWorldPosition(new THREE.Vector3());
        // Some outfit decorations are painted on oversized alpha-masked planes.
        const top = head ? Math.min(max.y, head.y + 0.53) : max.y;
        const radius = Math.hypot(
          Math.max(Math.abs(min.x), Math.abs(max.x)), Math.max(Math.abs(min.z), Math.abs(max.z)),
        );
        roleBounds = { top, radius };
      } else {
        roleBounds = undefined;
      }
      fitRoleModel();
      fitCamera();
    }

    async function applyOutfit(id: EquippedAppearance["outfitId"], requestSignal: AbortSignal) {
      if (!actor || signal.aborted || requestSignal.aborted) return;
      const asset = shopOutfitAsset(shopAppearance(id), gender);
      if (asset === outfitAsset) return;
      const loadingSignal = AbortSignal.any([signal, requestSignal]);
      let replacement: typeof outfit;
      try {
        if (asset) {
          replacement = await loadPlayerOutfit(actor.root, asset, loadingSignal);
          await replacement.flowLight?.ready;
          await prepareModelTextures(renderer, replacement.root, loadingSignal, replacement.flowLight?.textures);
          if (!loadingSignal.aborted && renderer.extensions.has("KHR_parallel_shader_compile")) {
            await renderer.compileAsync(replacement.root, camera, scene);
          }
        }
      } catch {
        replacement?.dispose();
        replacement = undefined;
      }
      if (loadingSignal.aborted) {
        replacement?.dispose();
        return;
      }
      outfit?.dispose();
      outfit = replacement;
      outfitAsset = asset;
      outfit?.attach();
      fitAppearance();
      requestFrame();
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = surface!;
      if (signal.aborted || !width || !height) return;
      camera.aspect = width / height;
      fitRoleModel();
      fitCamera();
      renderer.setSize(width, height, false);
      requestFrame();
    }

    const observe = new ResizeObserver(resize);
    observe.observe(surface);
    resize();

    surface.addEventListener("webglcontextlost", () => {
      controller.abort();
      cancelAnimationFrame(frameId);
      setStatus("unavailable");
    }, { signal });

    const initialAppearance = currentAppearance.current;
    void loadPlayerResource(signal, initialAppearance).then(async resource => {
      if (signal.aborted) {
        disposeScene(resource.model.scene);
        return;
      }
      stage.add(resource.model.scene);
      actor = createActor(resource);
      previewActor.current = actor;
      loadedAppearance.current = initialAppearance;
      actor.setWeapon(equipped.current.weaponId, equipped.current.weaponSkinId);
      actor.update(0, 0);
      appear.current = createEquipmentAppearance(actor.root);
      changeOutfit.current = applyOutfit;
      await Promise.all([
        applyOutfit(currentOutfitId.current, signal),
        appear.current.update(equipped.current),
      ]);
      if (signal.aborted) return;
      if (outfit || equipped.current.weaponId != null || equipped.current.weaponSkinId != null) fitAppearance();
      cancelAnimationFrame(frameId);
      frame(performance.now());
      setPlayer(resource);
      setStatus("ready");
    }).catch(error => {
      if (!signal.aborted) {
        console.warn("Xem trước nhân vật Lạc Dương", error);
        setStatus("unavailable");
      }
    });

    return () => {
      controller.abort();
      observe.disconnect();
      cancelAnimationFrame(frameId);
      repaint.current = null;
      changeOutfit.current = null;
      appear.current?.dispose();
      appear.current = null;
      previewActor.current = null;
      actor?.dispose();
      outfit?.dispose();
      disposeScene(scene);
      renderer.dispose();
      queueMicrotask(() => {
        if (!surface.isConnected) renderer.forceContextLoss();
      });
    };
  }, [gender, roleControls]);

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX };
  }

  function moveDrag(event: PointerEvent<HTMLCanvasElement>) {
    const held = drag.current;
    if (!held || held.pointer !== event.pointerId) return;
    spin.current += (event.clientX - held.x) * 0.013;
    held.x = event.clientX;
    repaint.current?.();
  }

  function stopDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  }

  function rotate(direction: number, repeated: boolean) {
    spin.current += direction * (repeated ? ROTATION_HOLD_STEP : ROTATION_STEP);
    repaint.current?.();
  }

  function adjustZoom(delta: number) {
    zoom.current = THREE.MathUtils.clamp(zoom.current + delta, 0.9, 1.9);
    repaint.current?.();
  }

  return (
    <div className="ld-character-preview">
      <div className="ld-character-preview-stage">
        <canvas ref={canvas} aria-label="Mô hình 3D của nhân vật" data-ready={status === "ready"}
          aria-busy={appearanceStatus === "loading" || undefined}
          onPointerDown={startDrag} onPointerMove={moveDrag}
          onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag} />
        {status !== "ready" && <div className="ld-character-preview-status" role="status">
          {status === "unavailable" && portrait && <img src={portrait} alt="" width={72} height={72} />}
          <span>{status === "loading" ? "Đang tải mô hình…" : "Mô hình chưa khả dụng"}</span>
        </div>}
        {status === "ready" && appearanceStatus && <span className="ld-character-preview-part-status" role="status">
          {appearanceStatus === "loading" ? "Đang tải ngoại hình…" : "Chưa tải được ngoại hình"}
        </span>}
      </div>
      {roleControls ? <div className="ld-role-view-buttons" role="group" aria-label="Góc nhìn nhân vật">
        <RepeatButton data-view="left" disabled={status !== "ready"} aria-label="Xoay nhân vật sang trái"
          repeatInterval={32} onPress={(_shift, repeated) => rotate(-1, repeated)} />
        <RepeatButton data-view="up" disabled={status !== "ready"} aria-label="Phóng to nhân vật"
          onPress={() => adjustZoom(0.12)} />
        <RepeatButton data-view="down" disabled={status !== "ready"} aria-label="Thu nhỏ nhân vật"
          onPress={() => adjustZoom(-0.12)} />
        <RepeatButton data-view="right" disabled={status !== "ready"} aria-label="Xoay nhân vật sang phải"
          repeatInterval={32} onPress={(_shift, repeated) => rotate(1, repeated)} />
      </div> : <div className="ld-character-preview-controls">
        <RepeatButton disabled={status !== "ready"} aria-label="Xoay nhân vật sang trái" repeatInterval={32}
          onPress={(_shift, repeated) => rotate(-1, repeated)}>↶</RepeatButton>
        <span data-ld-tooltip={weaponName}>{weaponName ?? "Tay không"}</span>
        <RepeatButton disabled={status !== "ready"} aria-label="Xoay nhân vật sang phải" repeatInterval={32}
          onPress={(_shift, repeated) => rotate(1, repeated)}>↷</RepeatButton>
      </div>}
    </div>
  );
});

