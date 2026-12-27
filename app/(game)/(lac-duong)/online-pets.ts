import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { PetRecipient, Recipient } from "@/lib/lac-duong-combat/model";
import { PET_RUN_SPEED, PET_SKILLS, PET_SPRINT_MULTIPLIER } from "@/lib/lac-duong-pets/catalog";
import type { WorldPet } from "@/lib/luoyang-online/presence";
import { PET_INSPECT_RANGE } from "@/lib/luoyang-online/protocol";
import effectManifest from "../../../public/assets/lac-duong-local/pets/effects-manifest.json";
import { createSelfPicker } from "./combat-picking";
import { createCombatProjectiles, type HitTarget } from "./combat-projectiles";
import { COMBAT_FLOAT_MS, type PetSkillFloat } from "./combat-session";
import type { EffectLightSample } from "./effect-lighting";
import { CLIENT_ASSET_ROOT, toWorldPoint } from "./game-maps";
import { shareSkeletons } from "./light-rig";
import { createMovementPlayback, MOVEMENT_PLAYBACK_DELAY_MS } from "./movement-playback";
import type { CityBounds, MapPoint } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { petMotionFrame, type ClientPresence } from "./online-client";
import { disposePetRig, retainPetModel } from "./pet-model-resource";
import { PET_VISUALS, type PetLight } from "./pet-models";
import { createPetMutationAppearance } from "./pet-mutation-appearance";
import { projectLabel } from "./world-label";

const ANIMATION_DISTANCE_SQUARED = 28 ** 2;
const LABEL_DISTANCE_SQUARED = 32 ** 2;
const EFFECT_EVENT_WINDOW_MS = 1_500;
const LOCOMOTION_BLEND_SECONDS = MOVEMENT_PLAYBACK_DELAY_MS / 1000;
const PET_BATTLE_IDLE_MS = 8_000;
const MUTATION_EFFECT_LIMIT = 2;
const SUMMON_WARM_EXPIRY_MS = 15_000;
const LABEL_STYLE = { color: "#8455a6", outline: "#ffffff" };
const LABEL_HEIGHT_OFFSET = 0.25;
const FX_VARIANTS: Readonly<Partial<Record<string, number>>> = effectManifest.variants;
const NAMED_SKILLS = new Set(effectManifest.castNames);
export const PET_OWNER_STATUS_PRESENTATIONS: ReadonlySet<number> = new Set(effectManifest.ownerStatusPresentations);
export type PetEffectStatus = Parameters<ReturnType<typeof createCombatProjectiles>["syncPeerStatuses"]>[0][number];
const SKILL_PRESENTATION: Readonly<Partial<Record<number, {
  actions: Partial<Record<string, { clip: string; durationMs: number }>>;
  hasHit: boolean;
}>>> = effectManifest.skills;

type Label = ReturnType<Awaited<ReturnType<typeof loadNpcLabelMaker>>>;
type CachedLabel = Omit<Label, "sprite"> & { material: THREE.SpriteMaterial; users: number };
type Source = { ready: Promise<GLTF>; model?: GLTF; failed?: true; release: () => void };
type PetClip = "idle" | "run" | "attack" | "attack-2" | "skill" | "idle-special" | "idle-special-2";
type PreparedPet = { model: THREE.Group; appearance: ReturnType<typeof createPetMutationAppearance> };
type WarmSummon = {
  source: Source;
  petId?: string;
  request: AbortController;
  ready: Promise<void>;
  expiry: ReturnType<typeof setTimeout>;
  finished?: true;
  castObserved?: true;
  pet?: PreparedPet;
};
type Rig = {
  model: THREE.Group;
  asset: GLTF;
  mixer?: THREE.AnimationMixer;
  clips: Partial<Record<PetClip, THREE.AnimationAction>>;
  action?: THREE.AnimationAction;
  fading?: { action: THREE.AnimationAction; until: number };
  attackId?: number;
  idle?: { intervalMs: number; nextAt?: number; battleUntil: number; gesture?: THREE.AnimationAction };
  appearance?: ReturnType<typeof createPetMutationAppearance>;
};
type Actor = {
  pet: WorldPet;
  root: THREE.Group;
  matrixDirty: boolean;
  motion: ReturnType<typeof createMovementPlayback<WorldPet>>;
  height: number;
  hitTarget: HitTarget;
  light?: PetLight;
  effectDistance: number;
  selected: THREE.Mesh;
  lifetime: AbortController;
  effectAttack?: number;
  effectHit?: number;
  namedAttack?: number;
  rig?: Rig;
  label?: Label;
};
type Options = {
  scene: THREE.Scene;
  bounds: CityBounds;
  heightAt: (x: number, z: number) => number;
  prepareModel?: (model: THREE.Object3D, signal: AbortSignal, extra?: Iterable<THREE.Texture>) => Promise<void>;
  prepareShaders?: (model: THREE.Object3D) => Promise<unknown>;
  updatePetSkillFloats?: (now: number, events?: readonly PetSkillFloat[]) => void;
};

function clonePet(asset: GLTF, light?: PetLight) {
  const model = clone(asset.scene) as THREE.Group;
  shareSkeletons(model);
  if (light || asset.asset.extras?.petNativeMaterials) {
    model.traverse(object => { if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false; });
  }
  return model;
}

function disposePrepared({ model, appearance }: PreparedPet) {
  appearance.dispose();
  disposePetRig(model);
}

function attachRig(actor: Actor, asset: GLTF, prepared?: PreparedPet) {
  const model = prepared?.model ?? clonePet(asset, actor.light);
  const rig: Rig = { model, asset, clips: {}, appearance: prepared?.appearance };
  const visual = PET_VISUALS[actor.pet.speciesId];
  const idleIntervalMs = visual?.idleIntervalMs;
  for (const clip of asset.animations) {
    const name = clip.name.toLowerCase();
    const gesture = name === "idle-special" || name === "idle-special-2";
    const secondAttack = name === "attack-2" && visual?.nativeAttacks;
    if (gesture && !idleIntervalMs) continue;
    if (name !== "idle" && name !== "run" && name !== "attack" && name !== "skill" && !gesture && !secondAttack) continue;
    rig.mixer ??= new THREE.AnimationMixer(model);
    const action = rig.mixer.clipAction(clip);
    if (name === "attack" || name === "skill" || gesture || secondAttack) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    rig.clips[name] = action;
  }
  if (idleIntervalMs && rig.clips["idle-special"] && rig.clips["idle-special-2"]) {
    rig.idle = { intervalMs: idleIntervalMs, battleUntil: 0 };
  }
  actor.rig = rig;
  actor.root.add(model);
  actor.matrixDirty = true;
}

function petIdleAction(rig: Rig, now: number, moving: boolean, attacking: boolean, attack?: WorldPet["attack"]) {
  const idle = rig.idle;
  if (!idle) return rig.clips.idle;
  if (attack?.effect === "damage") idle.battleUntil = Math.max(idle.battleUntil, attack.at + PET_BATTLE_IDLE_MS);
  if (moving || attacking || idle.gesture?.paused) {
    idle.gesture = undefined;
    idle.nextAt = undefined;
  }
  if (!moving && !attacking && !idle.gesture) {
    if (idle.nextAt === undefined || now >= idle.nextAt) {
      const due = idle.nextAt !== undefined;
      idle.nextAt = now + Math.trunc(idle.intervalMs * (150 - Math.floor(Math.random() * 100)) / 100);
      if (due && now >= idle.battleUntil) idle.gesture = rig.clips[Math.random() < 0.5 ? "idle-special" : "idle-special-2"];
    }
  }
  return idle.gesture ?? rig.clips.idle;
}

function animateActor(actor: Actor, now: number, delta: number, moving: boolean) {
  const rig = actor.rig;
  if (!rig?.mixer) return;
  const attack = actor.pet.attack;
  const skill = attack?.skillId === undefined ? undefined : SKILL_PRESENTATION[attack.skillId];
  const presentation = skill?.actions[actor.pet.speciesId];
  let clip = presentation?.clip;
  if (attack && rig.clips["attack-2"]) {
    // The basic species share the action kind for each spell. Use the new rig's own clip duration.
    clip ??= skill?.actions.hedgehog?.clip;
    if ((!clip || clip === "attack") && attack.effect === "damage" && attack.id % 2 === 0) clip = "attack-2";
  }
  const attackClip = clip === "skill" || clip === "idle" || clip === "attack-2" ? rig.clips[clip] : rig.clips.attack;
  const durationMs = presentation?.durationMs ?? (attackClip?.getClip().duration ?? 0) * 1000;
  const age = attack ? now - attack.at : Infinity;
  const attacking = age >= 0 && age < durationMs;
  const idle = petIdleAction(rig, now, moving, attacking, attack);
  const action = attacking ? attackClip : moving ? rig.clips.run ?? rig.clips.idle : idle;
  if (action !== rig.action || (attacking && attack?.id !== rig.attackId)) {
    const previous = rig.action;
    const fading = rig.fading?.action;
    rig.fading = undefined;
    if (fading && fading !== action) fading.stop();
    if (action && previous && !attacking && rig.attackId === undefined) {
      // Run and idle use the source clip clocks. Start each one-shot gesture from its first frame.
      if (action === rig.idle?.gesture) action.reset();
      action.play().crossFadeFrom(previous, LOCOMOTION_BLEND_SECONDS, false);
      rig.fading = { action: previous, until: rig.mixer.time + LOCOMOTION_BLEND_SECONDS };
    } else {
      previous?.stop();
      action?.reset().play();
      if (action && attacking) action.time = Math.min(action.getClip().duration, age / 1000);
    }
    rig.action = action;
    rig.attackId = attacking ? attack?.id : undefined;
  }
  rig.mixer.update(delta);
  if (rig.fading && rig.mixer.time >= rig.fading.until) {
    rig.fading.action.stop();
    rig.fading = undefined;
  }
  return true;
}

export function createOnlinePets({ scene, bounds, heightAt, prepareModel, prepareShaders, updatePetSkillFloats }: Options) {
  const controller = new AbortController();
  const layer = new THREE.Group();
  layer.name = "Trân thú";
  scene.add(layer);
  layer.updateWorldMatrix(true, false);
  const actors = new Map<PetRecipient, Actor>();
  const sources = new Map<string, Source>();
  const labels = new Map<string, CachedLabel>();
  const attackingActors: Actor[] = [];
  const matrixUpdates: Actor[] = [];
  const mutationEffects: Actor[] = [];
  const activeAppearances = new Set<Actor>();
  let lightActor: Actor | undefined;
  const ring = new THREE.PlaneGeometry(1.65, 1.65).rotateX(-Math.PI / 2);
  const selectionMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  let selectionTexture: THREE.Texture | undefined;
  let effects: ReturnType<typeof createCombatProjectiles> | undefined;
  let ringRequested = false;
  const visibility = new THREE.Sphere();
  const pickBounds = new THREE.Box3();
  const pickPoint = new THREE.Vector3();
  const skillProjection = new THREE.Vector3();
  const pickModel = createSelfPicker();
  const seen = new Set<PetRecipient>();
  let previousOwn: WorldPet | undefined;
  let previousPresence: ClientPresence | undefined;
  let warming: WarmSummon | undefined;
  let makeLabel: Awaited<ReturnType<typeof loadNpcLabelMaker>> | undefined;
  void loadNpcLabelMaker(controller.signal).then(create => { makeLabel = create; }, () => {});

  function effectRenderer() {
    return effects ??= createCombatProjectiles(scene, { assetUrl: CLIENT_ASSET_ROOT + "pets/effects.glb", prepareShaders });
  }

  async function loadRing() {
    if (ringRequested) return;
    ringRequested = true;
    const response = await fetch(CLIENT_ASSET_ROOT + "npc-selection-ring.png", { signal: controller.signal });
    if (!response.ok) return;
    const image = await createImageBitmap(await response.blob(), { imageOrientation: "flipY" });
    if (controller.signal.aborted) { image.close(); return; }
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    selectionTexture = selectionMaterial.map = texture;
    selectionMaterial.needsUpdate = true;
  }

  function discardWarmSummon() {
    if (!warming) return;
    clearTimeout(warming.expiry);
    warming.request.abort();
    if (warming.pet) disposePrepared(warming.pet);
    warming = undefined;
  }

  async function prepareSummon(source: Source, speciesId: string, signal: AbortSignal) {
    const asset = await source.ready;
    signal.throwIfAborted();
    const light = PET_VISUALS[speciesId]?.light;
    if (!light && !asset.asset.extras?.petNativeMaterials) return;
    const model = clonePet(asset, light);
    let appearance: PreparedPet["appearance"] | undefined;
    try {
      appearance = createPetMutationAppearance(asset, model, light);
      await appearance.ready;
      signal.throwIfAborted();
      await prepareModel?.(model, signal, appearance.textures);
      signal.throwIfAborted();
      return { model, appearance };
    } catch (error) {
      appearance?.dispose();
      disposePetRig(model);
      throw error;
    }
  }

  function warmSummon(source: Source, speciesId: string, petId?: string) {
    if (!prepareModel || (warming?.source === source && warming.petId === petId)) return;
    discardWarmSummon();
    const request = new AbortController();
    const ready = prepareSummon(source, speciesId, request.signal).then(pet => {
      if (request.signal.aborted) {
        if (pet) disposePrepared(pet);
      } else warm.pet = pet;
    }).catch(() => undefined).finally(() => { warm.finished = true; });
    const warm: WarmSummon = { source, request, ready, petId, expiry: setTimeout(() => {
      if (warming === warm) discardWarmSummon();
    }, SUMMON_WARM_EXPIRY_MS) };
    warming = warm;
  }

  function loadSource(speciesId: string) {
    const path = PET_VISUALS[speciesId]?.url;
    if (!path) return;
    const resource = retainPetModel(path);
    const source: Source = resource;
    sources.set(speciesId, source);
    const { signal } = controller;
    void (async () => {
      try {
        const model = await resource.ready;
        signal.throwIfAborted();
        const warm = warming?.source === source ? warming : undefined;
        await warm?.ready;
        if (!warm?.pet) await prepareModel?.(model.scene, signal);
        signal.throwIfAborted();
        source.model = model;
      } catch {
        source.failed = true;
        resource.release();
      }
    })();
    return source;
  }

  function attachLabel(actor: Actor) {
    if (!makeLabel) return;
    const name = actor.pet.name;
    const cached = labels.get(name);
    if (cached) {
      cached.users++;
      const sprite = new THREE.Sprite(cached.material);
      sprite.center.set(0.5, 0);
      actor.label = { sprite, width: cached.width, height: cached.height };
    } else {
      const label = actor.label = makeLabel(name, undefined, LABEL_STYLE);
      labels.set(name, { width: label.width, height: label.height, material: label.sprite.material, users: 1 });
    }
    actor.label.sprite.position.y = actor.height + LABEL_HEIGHT_OFFSET;
    actor.root.add(actor.label.sprite);
    actor.matrixDirty = true;
  }

  function releaseLabel(actor: Actor) {
    if (!actor.label) return;
    actor.label.sprite.removeFromParent();
    actor.label = undefined;
    const cached = labels.get(actor.pet.name);
    if (!cached || --cached.users) return;
    cached.material.map?.dispose();
    cached.material.dispose();
    labels.delete(actor.pet.name);
  }

  function add(pet: WorldPet) {
    const visuals = PET_VISUALS[pet.speciesId];
    const height = visuals?.height ?? 0.8;
    const root = new THREE.Group();
    root.name = pet.name;
    const selected = new THREE.Mesh(ring, selectionMaterial);
    // Use the same footprint cap as the city's target ring. The model height includes wings and ornaments.
    selected.scale.setScalar(THREE.MathUtils.clamp(height * 0.8, 0.7, 1));
    selected.position.y = 0.035;
    selected.visible = false;
    root.add(selected);
    layer.add(root);
    const motion = createMovementPlayback<WorldPet>({ coasting: true, maxSpeed: PET_RUN_SPEED * PET_SPRINT_MULTIPLIER });
    const hitTarget = { root, hitHeight: height * 0.55, headHeight: height };
    const actor: Actor = { pet, root, matrixDirty: true, height, hitTarget, light: visuals?.light, effectDistance: Infinity,
      motion, selected, lifetime: new AbortController() };
    actors.set(pet.id, actor);
    return actor;
  }

  function releaseAppearance(actor: Actor) {
    activeAppearances.delete(actor);
    if (!actor.rig?.appearance) return;
    actor.rig.appearance.dispose();
    actor.rig.appearance = undefined;
  }

  function release(actor: Actor) {
    actor.lifetime.abort();
    releaseAppearance(actor);
    releaseLabel(actor);
    if (actor.rig) {
      const { model, mixer } = actor.rig;
      mixer?.stopAllAction();
      mixer?.uncacheRoot(model);
      disposePetRig(model);
    }
    actor.root.removeFromParent();
  }

  function put(actor: Actor, { x, z }: MapPoint) {
    const position = actor.root.position;
    if (position.x === x && position.z === z) return;
    position.set(x, heightAt(x, z), z);
    actor.matrixDirty = true;
  }

  function accept(pet: WorldPet, now: number, relocated: boolean) {
    let actor = actors.get(pet.id);
    if (actor && actor.pet.speciesId !== pet.speciesId) {
      release(actor);
      actor = undefined;
    }
    const fresh = !actor;
    actor ??= add(pet);
    if (actor.pet === pet && !fresh && !relocated) return;
    if (actor.pet.name !== pet.name) releaseLabel(actor);
    actor.pet = pet;
    const point = toWorldPoint(bounds, pet.position);
    const sample = petMotionFrame(pet);
    const snapped = actor.motion.push(point, sample?.serverTime ?? now, sample?.receivedAt ?? now, relocated, !!pet.moving, pet);
    if (fresh) actor.root.position.set(point.x, heightAt(point.x, point.z), point.z);
    else if (snapped) put(actor, point);
    if (fresh || snapped) {
      actor.root.rotation.y = pet.heading;
      actor.matrixDirty = true;
    }
  }

  function synchronizeOwn(own: WorldPet | undefined, now: number) {
    const departing = previousOwn?.id;
    if (departing && departing !== own?.id) {
      const actor = actors.get(departing);
      if (actor) release(actor);
      actors.delete(departing);
    }
    if (own) accept(own, now, false);
    previousOwn = own;
  }

  function synchronizePeers(presence: ClientPresence | undefined, now: number) {
    seen.clear();
    const relocated = previousPresence?.stream !== presence?.stream;
    const ownId = previousOwn?.id;
    if (ownId) seen.add(ownId);
    for (const peer of presence?.players ?? []) {
      if (peer.id !== presence?.selfId && !peer.challenging && !peer.stealthed && peer.pet && peer.pet.id !== ownId) {
        seen.add(peer.pet.id);
        accept(peer.pet, now, relocated);
      }
    }
    for (const [id, actor] of actors) {
      if (seen.has(id)) continue;
      release(actor);
      actors.delete(id);
    }
    previousPresence = presence;
  }

  function projectSkillName(actor: Actor, now: number, camera: THREE.PerspectiveCamera): PetSkillFloat | undefined {
    const attack = actor.pet.attack;
    if (attack?.skillId === undefined || actor.namedAttack === attack.id || attack.at > now || now - attack.at >= COMBAT_FLOAT_MS) return;
    const skill = NAMED_SKILLS.has(attack.skillId) && PET_SKILLS.get(attack.skillId);
    if (!skill) {
      actor.namedAttack = attack.id;
      return;
    }
    skillProjection.copy(actor.root.position);
    skillProjection.y += actor.height + LABEL_HEIGHT_OFFSET;
    if (!projectLabel(skillProjection, camera, skillProjection)) return;
    actor.namedAttack = attack.id;
    return { key: `${actor.pet.id}:${attack.id}`, at: attack.at, shownAt: now, text: skill.name,
      anchor: { x: skillProjection.x, y: skillProjection.y } };
  }

  function showEffect(actor: Actor, now: number, findTarget: (id: Recipient) => HitTarget | undefined) {
    const attack = actor.pet.attack;
    if (attack?.skillId === undefined || now - attack.at > EFFECT_EVENT_WINDOW_MS) return;
    const source = SKILL_PRESENTATION[attack.skillId];
    if (!source) return;
    const hitAt = attack.hitAt ?? attack.at;
    const signal = actor.lifetime.signal;
    if (actor.effectAttack !== attack.id) {
      actor.effectAttack = attack.id;
      effectRenderer().play({ skillId: attack.skillId, phase: "release", now: attack.at,
        hitAt: hitAt > attack.at ? hitAt : undefined, skillVariant: FX_VARIANTS[actor.pet.speciesId],
        caster: actor.root, casterHitHeight: actor.hitTarget.hitHeight, target: attack.target && findTarget(attack.target), signal });
    }
    if (source.hasHit && actor.effectHit !== attack.id && attack.targets) {
      actor.effectHit = attack.id;
      const renderer = effectRenderer();
      for (const recipient of attack.targets) {
        const hit = findTarget(recipient);
        if (hit) renderer.playImpact(attack.skillId, hitAt, actor.root, hit, signal);
      }
    }
  }

  function canInspect(id: PetRecipient, player: MapPoint) {
    const pet = actors.get(id)?.pet;
    if (!pet) return false;
    const dx = pet.position.x + bounds.minX - player.x;
    const dz = pet.position.z + bounds.minZ - player.z;
    return dx * dx + dz * dz <= PET_INSPECT_RANGE ** 2;
  }

  return {
    layer,
    preload(speciesId: string, warmEffects: boolean, petId?: string) {
      const previous = sources.get(speciesId);
      const source = !previous || previous.failed ? loadSource(speciesId) : previous;
      if (warmEffects && source) warmSummon(source, speciesId, petId);
    },
    trackSummon(casting: boolean, activePetId: string | null | undefined) {
      if (!warming) return;
      if (casting) warming.castObserved = true;
      else if (warming.castObserved && warming.petId && warming.petId !== activePetId) discardWarmSummon();
    },
    update(own: WorldPet | undefined, presence: ClientPresence | undefined, now: number, delta: number, player: MapPoint,
      frustum: THREE.Frustum, camera: THREE.PerspectiveCamera, viewportHeight: number, selected: Recipient | null | undefined,
      actorEffects: boolean, findTarget: (id: Recipient) => HitTarget | undefined, statusEffects: readonly PetEffectStatus[] = [], night = 0) {
      if (own !== previousOwn) synchronizeOwn(own, now);
      if (presence !== previousPresence) synchronizePeers(presence, now);
      lightActor = undefined;
      if (!actors.size && !effects && !statusEffects.length) {
        updatePetSkillFloats?.(now);
        return;
      }
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, viewportHeight);
      const turnBlend = 1 - Math.exp(-delta * 16);
      let attached: Actor | undefined;
      let skillFloats: PetSkillFloat[] | undefined;
      attackingActors.length = 0;
      matrixUpdates.length = 0;
      mutationEffects.length = 0;
      for (const actor of actors.values()) {
        const point = actor.motion.at(now);
        const pose = actor.motion.pose();
        if (point) put(actor, point);
        const heading = pose?.heading ?? actor.pet.heading;
        if (actor.root.rotation.y !== heading) {
          // Match the player's ground-turn blend, including turns across the -π/π boundary.
          const difference = heading - actor.root.rotation.y;
          const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
          actor.root.rotation.y = Math.abs(angle) < 0.001 ? heading : actor.root.rotation.y + angle * turnBlend;
          actor.matrixDirty = true;
        }
        const { x, y, z } = actor.root.position;
        visibility.center.set(x, y + actor.height / 2, z);
        visibility.radius = actor.height * 1.5;
        actor.root.visible = frustum.intersectsSphere(visibility);
        const idle = actor.rig?.idle;
        if (!actor.root.visible) {
          if (idle) idle.nextAt = undefined;
          continue;
        }
        const distanceSquared = (x - player.x) ** 2 + (z - player.z) ** 2;
        const focused = selected === actor.pet.id;
        if (focused && !ringRequested) void loadRing().catch(() => undefined);
        actor.selected.visible = focused && !!selectionTexture;
        const detailed = focused || distanceSquared <= ANIMATION_DISTANCE_SQUARED;
        if (!detailed && idle) idle.nextAt = undefined;
        if (!actor.rig) {
          const source = sources.get(actor.pet.speciesId) ?? loadSource(actor.pet.speciesId);
          if (!attached && source?.model) {
            let prepared: PreparedPet | undefined;
            if (actor.pet.id === own?.id && warming?.source === source &&
                (!warming.petId || actor.pet.id.endsWith(":" + warming.petId))) {
              if (actorEffects && !warming.finished) continue;
              if (actorEffects && warming.pet) {
                prepared = warming.pet;
                clearTimeout(warming.expiry);
                warming = undefined;
              } else discardWarmSummon();
            }
            attachRig(actor, source.model, prepared);
            if (prepared) activeAppearances.add(actor);
            attached = actor;
          }
        }
        const showLabel = !!actor.rig && (focused || distanceSquared <= LABEL_DISTANCE_SQUARED) && !!makeLabel;
        if (showLabel && !actor.label) attachLabel(actor);
        if (actor.label) {
          const { sprite, width, height } = actor.label;
          sprite.visible = showLabel;
          if (showLabel && sprite.scale.y !== height * pixel) {
            sprite.scale.set(width * pixel, height * pixel, 1);
            actor.matrixDirty = true;
          }
        }
        const animated = detailed && animateActor(actor, now, delta, pose?.moving ?? !!actor.pet.moving);
        if (detailed && actor.rig && (actor.light || (actorEffects && actor.rig.asset.asset.extras?.petNativeMaterials))) {
          actor.effectDistance = actor.pet.id === own?.id ? -2 : focused ? -1 : distanceSquared;
          if (actorEffects) mutationEffects.push(actor);
          else if (night > 0 && actor.light && (!lightActor || actor.effectDistance < lightActor.effectDistance)) lightActor = actor;
        }
        if (actor.matrixDirty || animated) matrixUpdates.push(actor);
        if (actorEffects && actor.pet.attack?.skillId !== undefined) attackingActors.push(actor);
        if (updatePetSkillFloats && actor.rig) {
          const caption = projectSkillName(actor, now, camera);
          if (caption) (skillFloats ??= []).push(caption);
        }
      }
      mutationEffects.sort((left, right) => left.effectDistance - right.effectDistance);
      mutationEffects.length = Math.min(mutationEffects.length, MUTATION_EFFECT_LIMIT);
      for (const actor of activeAppearances) {
        if (!mutationEffects.includes(actor)) releaseAppearance(actor);
      }
      let builtAppearance = false;
      for (const actor of mutationEffects) {
        const { rig, light } = actor;
        if (!rig) continue;
        if (!rig.appearance) {
          if (builtAppearance || actor === attached) continue;
          rig.appearance = createPetMutationAppearance(rig.asset, rig.model, light);
          activeAppearances.add(actor);
          builtAppearance = true;
        }
        const attack = actor.pet.attack;
        const hasSkillEffects = rig.attackId !== undefined && attack?.skillId !== undefined;
        const nativeDamage = rig.clips["attack-2"] && attack?.effect === "damage";
        rig.appearance.update(delta, night, hasSkillEffects && !nativeDamage ? undefined : rig.action);
        if (light) lightActor ??= actor;
      }
      for (const actor of matrixUpdates) {
        actor.root.updateMatrixWorld(true);
        actor.matrixDirty = false;
      }

      if (actorEffects) {
        for (const actor of attackingActors) showEffect(actor, now, findTarget);
        const renderer = statusEffects.length ? effectRenderer() : effects;
        renderer?.syncPeerStatuses(statusEffects, controller.signal);
        renderer?.update(now, camera);
      } else if (effects) {
        effects.dispose();
        effects = undefined;
      }
      updatePetSkillFloats?.(now, skillFloats);
    },
    sampleLight(sample: EffectLightSample, night: number) {
      const light = lightActor?.light;
      if (!lightActor || !light || night <= 0) return false;
      sample.position.copy(lightActor.root.position);
      sample.position.y += light.height;
      sample.color.set(light.color);
      sample.intensity = light.intensity * night * night;
      sample.range = light.range;
      return true;
    },
    canInspect,
    pick(raycaster: THREE.Raycaster, limit: number, player: MapPoint) {
      let nearest: { id: PetRecipient; distance: number } | undefined;
      for (const [id, actor] of actors) {
        if (!actor.root.visible || !actor.rig || !canInspect(id, player)) continue;
        const { x, y, z } = actor.root.position;
        const radius = Math.max(actor.height * 0.63, 0.52);
        pickBounds.min.set(x - radius, y + 0.04, z - radius);
        pickBounds.max.set(x + radius, y + actor.height, z + radius);
        if (!raycaster.ray.intersectBox(pickBounds, pickPoint)) continue;
        const maxDistance = nearest?.distance ?? limit;
        if (raycaster.ray.origin.distanceToSquared(pickPoint) >= maxDistance ** 2 && !pickBounds.containsPoint(raycaster.ray.origin)) continue;
        // The box limits work. Only visible rig geometry may consume a ground click.
        const distance = pickModel(raycaster, actor.rig.model, maxDistance);
        if (distance !== undefined) nearest = { id, distance };
      }
      return nearest;
    },
    target(id: PetRecipient): HitTarget | undefined {
      const actor = actors.get(id);
      if (actor?.rig) return actor.hitTarget;
    },
    dispose() {
      controller.abort();
      discardWarmSummon();
      for (const actor of actors.values()) release(actor);
      actors.clear();
      for (const source of sources.values()) source.release();
      sources.clear();
      effects?.dispose();
      ring.dispose();
      selectionTexture?.dispose();
      if (selectionTexture?.image instanceof ImageBitmap) selectionTexture.image.close();
      selectionMaterial.dispose();
      layer.removeFromParent();
    },
  };
}
