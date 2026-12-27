
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "./client-assets";
import type { ModelStore } from "./shared-models";
import { WEAPON_SKIN_ASSETS } from "./shop-appearance";
import { hasWeaponShowcase } from "./weapon-showcase";
import type { EffectBank, EffectBinding, EffectDefinition, WeaponParticles } from "./weapon-skin-effects.mjs";

type Socket = {
  bone: string;
  translation: [number, number, number];
  rotation: [number, number, number, number];
};

type Skin = {
  file: string;
  defaultAnimation: string | null;
  effects: { effect: string; anchor: string; instance: string }[];
};

type Showcase = {
  animation: string;
  actorFile: string;
  actorLocator: string;
  duration: number;
  effects: Skin["effects"];
  offset: [number, number, number];
  relativeTime: number;
  worldEffect: string;
};

type SkinManifest = {
  sockets: Record<"male" | "female", Socket>;
  models: Record<string, Skin>;
  effects: Record<string, EffectDefinition>;
  showcase?: Record<"male" | "female", Showcase>;
};

export type LoadedWeaponShowcase = {
  actorClip: THREE.AnimationClip;
  sample(elapsedMs?: number): void;
  particles(actorRoot: THREE.Object3D): Promise<WeaponParticles | undefined>;
};

let manifestRequest: Promise<SkinManifest> | undefined;
const effectRequests = new Map<string, Promise<EffectBank>>();
const showcaseClips = new Map<string, Promise<THREE.AnimationClip | null>>();

function skinManifest() {
  return manifestRequest ??= fetch(WEAPON_SKIN_ASSETS + "manifest.json").then(response => {
    if (!response.ok) throw new Error("Missing weapon skin manifest");
    return response.json() as Promise<SkinManifest>;
  }).catch(error => {
    manifestRequest = undefined;
    throw error;
  });
}

function loadShowcaseActor(showcase: Showcase) {
  const { actorFile, animation } = showcase;
  let request = showcaseClips.get(actorFile);
  if (!request) {
    request = new GLTFLoader().loadAsync(WEAPON_SKIN_ASSETS + actorFile).then(resource =>
      THREE.AnimationClip.findByName(resource.animations, animation)).catch(error => {
        showcaseClips.delete(actorFile);
        throw error;
      });
    showcaseClips.set(actorFile, request);
  }
  return request;
}

async function fetchSkin(file: string, signal: AbortSignal) {
  const response = await fetch(WEAPON_SKIN_ASSETS + file, { signal });
  if (!response.ok) return;
  const bytes = await response.arrayBuffer();
  if (!signal.aborted) return new GLTFLoader().parseAsync(bytes, WEAPON_SKIN_ASSETS);
}

function weaponBindings(model: THREE.Object3D, links: Skin["effects"]) {
  const bindings: EffectBinding[] = [];
  for (const link of links) {
    const anchor = model.getObjectByName(link.anchor);
    if (anchor) bindings.push({ anchor, effect: link.effect, tag: link.instance + "-" + link.anchor });
  }
  return bindings;
}

async function loadParticles(manifest: SkinManifest, parent: THREE.Object3D, bindings: EffectBinding[], signal: AbortSignal, name?: string) {
  if (signal.aborted || !bindings.length) return;
  const engine = await import("./weapon-skin-effects.mjs");
  if (signal.aborted) return;
  const banks = await Promise.all([...new Set(bindings.map(binding => binding.effect))].map(name => {
    let request = effectRequests.get(name);
    if (!request) {
      request = engine.loadFxBank(manifest.effects, [name], file => new GLTFLoader().loadAsync(WEAPON_SKIN_ASSETS + file),
        WEAPON_SKIN_ASSETS).catch(error => {
        effectRequests.delete(name);
        throw error;
      });
      effectRequests.set(name, request);
    }
    return request;
  }));
  if (signal.aborted) return;
  const bank = { templates: new Map(banks.flatMap(bank => [...bank.templates])) };
  return engine.createWeaponFx(bank, parent, bindings, name);
}

export async function loadWeaponSkin(id: number, right: THREE.Object3D, signal: AbortSignal, models?: ModelStore) {
  const manifest = await skinManifest();
  const skin = manifest.models[id];
  const gender = right.name === manifest.sockets.male.bone ? "male" : "female";
  const socket = manifest.sockets[gender];
  if (!skin || socket.bone !== right.name || signal.aborted) return;
  const resource = models ? await models.load(WEAPON_SKIN_ASSETS + skin.file, signal) : await fetchSkin(skin.file, signal);
  if (!resource) return;
  const model = resource.scene.getObjectByName("weapon-right");
  if (!model || signal.aborted) {
    disposeScene(resource.scene);
    return;
  }
  model.name = "weapon-skin-" + id;
  model.position.fromArray(socket.translation);
  model.quaternion.fromArray(socket.rotation);

  const showcase = hasWeaponShowcase(id) ? manifest.showcase?.[gender] : undefined;
  const foldedClip = THREE.AnimationClip.findByName(resource.animations, skin.defaultAnimation ?? "");
  const weaponClip = showcase && THREE.AnimationClip.findByName(resource.animations, showcase.animation);
  const mixer = foldedClip || weaponClip ? new THREE.AnimationMixer(model) : undefined;
  const folded = foldedClip && mixer?.clipAction(foldedClip);
  function fold() {
    if (!folded || !foldedClip) return;
    // The source DefaultAnimation folds the umbrella as it is equipped.
    folded.play();
    folded.time = foldedClip.duration;
    folded.paused = true;
    mixer?.update(0);
  }
  fold();

  async function prepareShowcase(): Promise<LoadedWeaponShowcase | undefined> {
    if (!showcase || !weaponClip || !mixer || !model) return;
    const actorClip = await loadShowcaseActor(showcase);
    if (signal.aborted || !actorClip) return;
    const sampled = mixer.clipAction(weaponClip).setLoop(THREE.LoopOnce, 1);
    let active = false;
    return {
      actorClip,
      sample(elapsedMs) {
        if (elapsedMs === undefined) {
          if (!active) return;
          sampled.stop();
          active = false;
          fold();
          return;
        }
        if (!active) {
          folded?.stop();
          sampled.play();
          sampled.paused = true;
          active = true;
        }
        sampled.time = Math.min(elapsedMs / 1000, weaponClip.duration);
        mixer.update(0);
      },
      async particles(actorRoot) {
        const feet = new THREE.Group();
        feet.name = showcase.actorLocator;
        feet.position.fromArray(showcase.offset);
        const bindings = weaponBindings(model, showcase.effects);
        bindings.push({ anchor: feet, effect: showcase.worldEffect, tag: gender + "-showcase",
          start: showcase.relativeTime * showcase.duration });
        const fx = await loadParticles(manifest, model, bindings, signal, "Native weapon showcase effects");
        if (!fx) return;
        (actorRoot.getObjectByName("Starter") ?? actorRoot).add(feet);
        return { ...fx, dispose() { fx.dispose(); feet.removeFromParent(); } };
      },
    };
  }

  return {
    model,
    backingScene: resource.scene,
    particles: () => loadParticles(manifest, model, weaponBindings(model, skin.effects), signal),
    prepareShowcase: weaponClip ? prepareShowcase : undefined,
  };
}
