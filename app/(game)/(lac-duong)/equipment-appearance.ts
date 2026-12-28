import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { ActorPoseSample } from "./actor";
import { playerJoint } from "./character-model";
import { disposeScene } from "./client-assets";
import type { EffectLightSample } from "./effect-lighting";
import type { EquippedAppearance } from "./equipped-appearance";
import { createSoulAppearance, type SoulMoment } from "./soul-appearance";
import type { ModelStore } from "./shared-models";
import { shopAppearance } from "./shop-appearance";
import { loadWeaponEffect } from "./weapon-effects";
import { createWeaponGemGlow } from "./weapon-gem-glow";
import { weaponShowcaseFrame, type WeaponShowcase } from "./weapon-showcase";
import { loadWeaponSkin, type LoadedWeaponShowcase } from "./weapon-skin";
import type { WeaponParticles } from "./weapon-skin-effects.mjs";
import { createWeaponSkinLight, sampleWeaponSkinLight } from "./weapon-skin-light";

export { equipmentAppearance, type EquippedAppearance } from "./equipped-appearance";

const WEAPONS = new Set([
  10200018, 10201018, 10202018, 10203018, 10204018, 10205018,
  10300004, 10302004, 10304004, 10305004,
  10200026, 10201026, 10202026, 10203026, 10204026, 10205026,
  10300100, 10301100, 10301200, 10302100, 10303100, 10303200, 10304100, 10305100, 10305200,
]);
const WEAPON_ASSETS = "/assets/lac-duong-local/equipment-weapons/";

type SkinResource = NonNullable<Awaited<ReturnType<typeof loadWeaponSkin>>>;
type HeldSkin = {
  id: number;
  resource: SkinResource;
  showcaseRequested?: boolean;
  showcase?: LoadedWeaponShowcase;
  pose?: ActorPoseSample;
};
type ShowcasePlayback = {
  source: LoadedWeaponShowcase;
  startsAt: number;
  elapsedMs: number;
  particlesRequested?: boolean;
  particles?: WeaponParticles;
};

type Sharing = {
  /** Lets players with the same weapon share one copy of its model. */
  models?: ModelStore;
  /** Gets a weapon ready to draw before it is put in the hand. */
  prepare?: (model: THREE.Object3D, signal: AbortSignal) => Promise<void>;
};

export function createEquipmentAppearance(root: THREE.Object3D, { models, prepare }: Sharing = {}) {
  const right = playerJoint(root, "Bone02_m");
  const left = playerJoint(root, "Bone02_m_mirror01");
  const soul = createSoulAppearance(root, { models, prepare });
  let previousWeapon: number | null | undefined;
  let weaponGemId: number | undefined;
  let weapons: THREE.Object3D[] = [];
  let weaponVisible = true;
  let effectsEnabled = true;
  let pendingWeapon: AbortController | undefined;
  let weaponEffect: Awaited<ReturnType<typeof loadWeaponEffect>>;
  let gemGlow: ReturnType<typeof createWeaponGemGlow>;
  let skinParticles: WeaponParticles | undefined;
  let startSkinParticles: (() => void) | undefined;
  let skinTime = 0;
  let skinDetail = true;
  let heldSkin: HeldSkin | undefined;
  let skinLight: ReturnType<typeof createWeaponSkinLight>;
  let showcasePlayback: ShowcasePlayback | undefined;
  const showcaseFrame = { startsAt: 0, elapsedMs: 0 };

  function stopShowcase() {
    if (!showcasePlayback) return;
    showcasePlayback.source.sample();
    showcasePlayback.particles?.dispose();
    showcasePlayback = undefined;
  }

  function clearWeapons() {
    stopShowcase();
    heldSkin = undefined;
    skinLight = undefined;
    weaponEffect?.dispose();
    weaponEffect = undefined;
    gemGlow?.dispose();
    gemGlow = undefined;
    skinParticles?.dispose();
    skinParticles = undefined;
    startSkinParticles = undefined;
    skinTime = 0;
    if (weapons.length) disposeScene(new THREE.Group().add(...weapons));
    weapons = [];
  }

  function applyWeaponVisibility() {
    for (const weapon of weapons) weapon.visible = weaponVisible;
    gemGlow?.update(0, effectsEnabled && weaponVisible);
    const animateSkin = effectsEnabled && weaponVisible && skinDetail;
    skinParticles?.setVisible(animateSkin && !showcasePlayback);
    showcasePlayback?.particles?.setVisible(animateSkin);
  }

  async function readWeapon(url: string, signal: AbortSignal) {
    if (models) return models.load(url, signal);
    const response = await fetch(url, { signal });
    if (!response.ok) return;
    const buffer = await response.arrayBuffer();
    if (!signal.aborted) return new GLTFLoader().parseAsync(buffer, WEAPON_ASSETS);
  }

  async function loadNativeWeapon(id: number, signal: AbortSignal) {
    if (!right) return false;
    const native = await readWeapon(`${WEAPON_ASSETS}${id}.glb`, signal);
    if (!native) return false;
    const main = native.scene.getObjectByName("weapon-right");
    const offhand = native.scene.getObjectByName("weapon-left");
    if (signal.aborted || !main || (offhand && !left)) {
      disposeScene(native.scene);
      return false;
    }
    const effect = loadWeaponEffect(native, signal).catch(() => undefined);
    const glow = createWeaponGemGlow(id, main, offhand);
    if (prepare) {
      await effect;
      await prepare(native.scene, signal);
      if (signal.aborted) {
        glow?.dispose();
        (await effect)?.dispose();
        disposeScene(native.scene);
        return false;
      }
    }
    clearWeapons();
    right.add(main);
    // Keep the native scene to dispose attached meshes and any shared material exactly once.
    weapons = [native.scene, main];
    if (offhand && left) {
      left.add(offhand);
      weapons.push(offhand);
    }
    gemGlow = glow;
    gemGlow?.setGem(weaponGemId);
    applyWeaponVisibility();
    const loadedEffect = await effect;
    if (signal.aborted) loadedEffect?.dispose();
    else weaponEffect = loadedEffect;
    return true;
  }

  async function loadSkin(id: number, signal: AbortSignal) {
    if (!right) return false;
    const result = await loadWeaponSkin(id, right, signal, models);
    if (!result) return false;
    await prepare?.(result.backingScene, signal);
    if (signal.aborted) {
      disposeScene(result.backingScene);
      return false;
    }
    clearWeapons();
    right.add(result.model);
    weapons = [result.backingScene, result.model];
    heldSkin = { id, resource: result };
    skinLight = createWeaponSkinLight(id, result.model);
    applyWeaponVisibility();
    startSkinParticles = () => {
      startSkinParticles = undefined;
      void result.particles().then(particles => {
        if (signal.aborted) particles?.dispose();
        else {
          skinParticles = particles;
          skinParticles?.setVisible(effectsEnabled && weaponVisible && skinDetail && !showcasePlayback);
        }
      }).catch(() => undefined);
    };
    return true;
  }

  function showcasePose(timing: WeaponShowcase | undefined, serverNow: number): ActorPoseSample | undefined {
    const held = heldSkin;
    if (!timing || !held || timing.itemId !== held.id) {
      stopShowcase();
      return;
    }
    if (!held.showcaseRequested && held.resource.prepareShowcase) {
      // Load the shared body clip during the stationary interval.
      held.showcaseRequested = true;
      void held.resource.prepareShowcase().then(showcase => {
        if (!showcase || heldSkin !== held) return;
        held.showcase = showcase;
        held.pose = { clip: showcase.actorClip, elapsedMs: 0 };
      }).catch(() => undefined);
    }
    const frame = weaponShowcaseFrame(timing, serverNow, showcaseFrame);
    if (!frame || !held.showcase || !held.pose) {
      stopShowcase();
      return;
    }
    if (frame.startsAt !== showcasePlayback?.startsAt) {
      stopShowcase();
      showcasePlayback = { source: held.showcase, startsAt: frame.startsAt, elapsedMs: frame.elapsedMs };
    }
    if (showcasePlayback) showcasePlayback.elapsedMs = frame.elapsedMs;
    held.showcase.sample(frame.elapsedMs);
    held.pose.elapsedMs = frame.elapsedMs;
    return held.pose;
  }

  function updateShowcase(playback: ShowcasePlayback, visible: boolean, camera?: THREE.Camera) {
    if (visible && !playback.particlesRequested) {
      playback.particlesRequested = true;
      void playback.source.particles(root).then(particles => {
        if (showcasePlayback !== playback) {
          particles?.dispose();
          return;
        }
        playback.particles = particles;
        particles?.setVisible(effectsEnabled && weaponVisible && skinDetail);
      }).catch(() => undefined);
    }
    playback.particles?.setVisible(visible);
    if (visible && camera) playback.particles?.update(playback.elapsedMs / 1000, camera);
  }

  function update(delta: number, effectsEnabled?: boolean, camera?: THREE.Camera, showSkinEffects?: boolean, soulMoment?: SoulMoment): void;
  function update(appearance: EquippedAppearance): Promise<void> | undefined;
  function update(value: EquippedAppearance | number, enableEffects = true, camera?: THREE.Camera, showSkinEffects = true, soulMoment?: SoulMoment) {
    if (typeof value === "number") {
      effectsEnabled = enableEffects;
      skinDetail = showSkinEffects;
      soul.update(value, enableEffects, camera, soulMoment);
      const animate = effectsEnabled && weaponVisible;
      weaponEffect?.update(value, animate);
      gemGlow?.update(value, animate);
      const animateSkin = animate && skinDetail;
      const animateIdle = animateSkin && !showcasePlayback;
      if (animateIdle) startSkinParticles?.();
      skinParticles?.setVisible(animateIdle);
      if (animateIdle && camera && skinParticles) skinParticles.update(skinTime += value, camera);
      if (showcasePlayback) updateShowcase(showcasePlayback, animateSkin, camera);
      return;
    }
    const { weaponId, weaponSkinId } = value;
    const loadingSoul = soul.set(value.soulVisual);
    const skin = shopAppearance(weaponSkinId)?.category === "weaponSkin" ? weaponSkinId : undefined;
    const visibleId = skin ?? weaponId;
    const gemChanged = weaponGemId !== value.weaponGemId;
    weaponGemId = value.weaponGemId;
    if (visibleId !== previousWeapon) {
      previousWeapon = visibleId;
      pendingWeapon?.abort();
      const native = weaponId != null && WEAPONS.has(weaponId) ? weaponId : undefined;
      if (skin === undefined && native === undefined) {
        clearWeapons();
        return loadingSoul;
      }
      const { signal } = pendingWeapon = new AbortController();
      async function replace() {
        if (skin !== undefined && await loadSkin(skin, signal).catch(() => false)) return;
        if (!signal.aborted && native !== undefined && await loadNativeWeapon(native, signal).catch(() => false)) return;
        if (!signal.aborted) clearWeapons();
      }
      return loadingSoul ? Promise.all([replace(), loadingSoul]).then(() => undefined) : replace();
    }
    if (gemChanged) gemGlow?.setGem(weaponGemId);
    return loadingSoul;
  }

  return {
    update,
    showcasePose,
    sampleLight(sample: EffectLightSample) {
      return effectsEnabled && weaponVisible && skinDetail && !!skinLight && sampleWeaponSkinLight(skinLight, sample);
    },
    setWeaponVisible(visible: boolean) {
      if (visible === weaponVisible) return;
      weaponVisible = visible;
      applyWeaponVisibility();
    },
    dispose() {
      pendingWeapon?.abort();
      clearWeapons();
      soul.dispose();
    },
  };
}

