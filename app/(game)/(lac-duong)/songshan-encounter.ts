import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { BACH_LAM_HY_ID, BACH_LAM_HY_MODEL } from "@/lib/lac-duong-combat/bach-lam-hy";
import { lightStepArcHeight, lightStepGroundHeight } from "@/lib/lac-duong-combat/light-step";
import { SONGSHAN_CHASE_SPEED_MULTIPLIER, songshanTargetStats, type SongshanBag, type SongshanLootItem, type SongshanMob, type SongshanSpawn,
  type SongshanState, type SongshanStatusSource } from "@/lib/lac-duong-combat/songshan";
import { balanceSongshanSpawn } from "@/lib/lac-duong-combat/songshan-balance";
import type { CombatStats } from "@/lib/lac-duong-combat/model";
import type { WorldView } from "@/lib/luoyang-online/protocol";
import { mobMotionFrame } from "./online-client";
import { BACH_LAM_HY_FALL_MS, createBachLamHyActionClips, createBachLamHyPlayback } from "./bach-lam-hy-animation";
import { createBachLamHyAura, createBachLamHyLight, createBachLamHyWisps } from "./bach-lam-hy-aura";
import { disposeScene, type SongshanManifest, type SongshanModelInfo } from "./client-assets";
import { createCombatBodyPicker } from "./combat-picking";
import { loadAnimatedTitle, loadCreatureTitles } from "./creature-board";
import { CLIENT_ASSET_ROOT } from "./game-maps";
import { createBatchedGltfLoader } from "./gltf-batches";
import { shareSkeletons } from "./light-rig";
import { createMovementPlayback, MOVEMENT_PLAYBACK_DELAY_MS } from "./movement-playback";
import type { CityBounds, MapPoint, createNavigation } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { projectLabel } from "./world-label";
import { createSongshanLootEffects } from "./songshan-loot-effects";
import bachLamHy from "./npc-meshy-run.json";

const BASE = CLIENT_ASSET_ROOT + "songshan/";
const MODEL_RANGE = 64;
const MODEL_RETAIN_RANGE = 72;
const LABEL_RANGE = 34;
const MAX_MODEL_LOADS = 3;
const MAX_ACTOR_BUILDS = 2;
const MAX_LABEL_BUILDS = 3;
const POSE_BLEND_SECONDS = 0.12;
const BACH_LAM_HY_MODEL_INFO: SongshanModelInfo = {
  url: bachLamHy.model.url, height: bachLamHy.model.height * bachLamHy.model.scale, scale: bachLamHy.model.scale,
  sourceBaseY: 0, clips: { idle: bachLamHy.model.idle, walk: bachLamHy.model.run, run: bachLamHy.model.run },
};

type Pose = keyof SongshanModelInfo["clips"];
type LabelMaker = Awaited<ReturnType<typeof loadNpcLabelMaker>>;
type Actor = {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  info: SongshanModelInfo;
  clips: THREE.AnimationClip[];
  preparing?: true;
  label?: ReturnType<LabelMaker>;
  animatedTitle?: Awaited<ReturnType<typeof loadAnimatedTitle>>;
  pose?: Pose;
  action?: THREE.AnimationAction;
  fading?: { action: THREE.AnimationAction; endsAt: number };
  poseAt?: number;
  lastMovedAt?: number;
  flying?: boolean;
  movement?: ReturnType<typeof createMovementPlayback>;
  bachLamHyPlayback?: ReturnType<typeof createBachLamHyPlayback>;
  bachLamHyAura?: ReturnType<typeof createBachLamHyAura>;
  visualLift?: number;
};

export type SongshanTarget = {
  id: string;
  spawnId: string;
  name: string;
  title?: string;
  level: number;
  hp: number;
  maxHp: number;
  claimed: boolean;
  position: MapPoint;
  activity?: SongshanSpawn["activity"];
  stats: CombatStats;
  portraitUrl?: string;
  root?: THREE.Object3D;
  hitHeight?: number;
  headHeight?: number;
};

type Options = {
  scene: THREE.Scene;
  bounds: CityBounds;
  manifest?: SongshanManifest;
  state?: SongshanState;
  presentation?: () => Pick<WorldView, "mobs" | "bags" | "serverTime"> | undefined;
  isBachLamHyMap?: () => boolean;
  /** Models made in code or prepared elsewhere, by model number. */
  builtModels?: ReadonlyMap<number, { scene: THREE.Group; info: SongshanModelInfo }>;
  initialEffectsEnabled?: boolean;
  prepareShaders?: (object: THREE.Object3D) => Promise<unknown>;
  prepareBossTextures?: (object: THREE.Object3D, signal: AbortSignal) => Promise<void>;
  navigation: Pick<ReturnType<typeof createNavigation>, "route" | "directLanding">;
  heightAt: (x: number, z: number) => number;
  onDamagePlayer: (amount: number, now: number, id: string, skillId?: number) => void;
};

export function createSongshanEncounter({ scene, bounds, manifest, state, presentation, isBachLamHyMap = () => true, builtModels,
  initialEffectsEnabled = false, prepareShaders, prepareBossTextures, navigation, heightAt, onDamagePlayer }: Options) {
  const controller = new AbortController();
  const { signal } = controller;
  const layer = new THREE.Group();
  layer.name = "Quái và túi chiến lợi phẩm";
  scene.add(layer);
  // Keep this light outside the culled boss rig so visibility never changes the map's shader programs.
  const bachLamHyLight = createBachLamHyLight();
  const bossOnMap = isBachLamHyMap();
  bachLamHyLight.visible = bossOnMap && initialEffectsEnabled;
  scene.add(bachLamHyLight);
  // One boss occupies the map at a time. Reuse the prepared effect through respawns.
  const bachLamHyWisps = createBachLamHyWisps(BACH_LAM_HY_MODEL_INFO.height);
  if (bossOnMap) bachLamHyWisps.prepareFirstDraw(scene);
  const loader = createBatchedGltfLoader(signal);
  const pickBossBody = createCombatBodyPicker();
  const modelBounds = new THREE.Sphere();
  const models = new Map<number, Pick<GLTF, "scene" | "animations"> | null>();
  for (const [id, { scene: built }] of builtModels ?? []) models.set(id, { scene: built, animations: [] });
  const pendingModels: {
    mob: SongshanMob; info: SongshanModelInfo; confirmed: MapPoint; distanceSquared: number; model?: Pick<GLTF, "scene" | "animations">;
  }[] = [];
  const actors = new Map<string, Actor>();
  const bagActors = new Map<string, THREE.Object3D>();
  const statsByType = new Map<number, CombatStats>();
  const selection = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, fog: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -7,
  }));
  selection.rotation.x = -Math.PI / 2;
  selection.position.y = 0.05;
  selection.visible = false;
  layer.add(selection);
  let labelMaker: LabelMaker | undefined;
  let titleSources: ReturnType<typeof loadCreatureTitles> | undefined;
  let lootEffects: ReturnType<typeof createSongshanLootEffects> | undefined;
  let bagModel: GLTF | null | undefined;
  let nextBagLoadAt = 0;
  let loads = 0;
  let selected: string | null = null;
  let indexedMobs: readonly SongshanMob[] | undefined;
  const mobsById = new Map<string, SongshanMob>();
  const mobs = () => presentation ? presentation()?.mobs ?? [] : state?.mobs() ?? [];
  const bags = () => presentation ? presentation()?.bags ?? [] : state?.bags() ?? [];
  const findBag = (id: string) => presentation ? presentation()?.bags.find(bag => bag.id === id) : state?.bag(id);
  const groupKey = (bag: SongshanBag) => bag.groupId ?? bag.id;
  const lootGroup = (id: string) => Array.from(bags()).filter(bag => groupKey(bag) === id);

  function findMob(id: string) {
    if (!presentation) return state?.target(id);
    const visible = presentation()?.mobs;
    if (visible !== indexedMobs) {
      indexedMobs = visible;
      mobsById.clear();
      for (const mob of visible ?? []) mobsById.set(mob.id, mob);
    }
    return mobsById.get(id);
  }

  const toWorld = ({ x, z }: MapPoint): MapPoint => ({ x: x + bounds.minX, z: z + bounds.minZ });
  const toNative = ({ x, z }: MapPoint): MapPoint => ({ x: x - bounds.minX, z: z - bounds.minZ });
  const terrain = {
    route(from: MapPoint, destination: MapPoint) {
      return navigation.route(toWorld(from), toWorld(destination)).map(toNative);
    },
    direct(from: MapPoint, destination: MapPoint) {
      if (from.x === destination.x && from.z === destination.z) return true;
      const point = toWorld(destination);
      const end = navigation.directLanding(toWorld(from), point);
      return !!end && Math.hypot(end.x - point.x, end.z - point.z) < 0.15;
    },
  };

  async function readModel(url: string) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("Thiếu tài nguyên " + url);
    const data = await response.arrayBuffer();
    signal.throwIfAborted();
    const asset = await loader.parseAsync(data, BASE);
    if (signal.aborted) {
      disposeScene(asset.scene);
      signal.throwIfAborted();
    }
    return asset;
  }

  async function readSelection() {
    const response = await fetch(CLIENT_ASSET_ROOT + "npc-selection-ring.png", { signal });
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
  }

  if (manifest) state?.initialize(manifest.placements.map(balanceSongshanSpawn), manifest.eliteCandidates);
  void readSelection().catch(() => undefined);
  void loadNpcLabelMaker(signal).then(maker => { labelMaker = maker; }).catch(() => undefined);

  function loadBagModel() {
    bagModel = null;
    lootEffects ??= createSongshanLootEffects(layer);
    void readModel(BASE + "loot/bag.glb").then(asset => { bagModel = asset; }).catch(error => {
      if (signal.aborted) return;
      bagModel = undefined;
      nextBagLoadAt = performance.now() + 3000;
      console.warn(error);
    });
  }

  function loadModel(id: number, info: SongshanModelInfo) {
    if (loads >= MAX_MODEL_LOADS || models.has(id)) return;
    models.set(id, null);
    loads++;
    void readModel(info.url).then(async asset => {
      if (id === BACH_LAM_HY_MODEL) {
        await prepareBossTextures?.(asset.scene, signal).catch(() => undefined);
        if (signal.aborted) { disposeScene(asset.scene); return; }
        const idle = THREE.AnimationClip.findByName(asset.animations, bachLamHy.model.idle);
        if (idle) asset.animations.push(...createBachLamHyActionClips(asset.scene, idle));
      } else if (prepareShaders) {
        await prepareShaders(asset.scene).catch(() => undefined);
      }
      if (signal.aborted) { disposeScene(asset.scene); return; }
      models.set(id, asset);
    }).catch(error => {
      if (!signal.aborted) console.warn(error);
    }).finally(() => { loads--; });
  }

  function removeLabel(sprite?: THREE.Sprite) {
    if (!sprite) return;
    sprite.removeFromParent();
    sprite.material.map?.dispose();
    sprite.material.dispose();
  }

  async function addBossTitle(id: string, actor: Actor) {
    const titleId = bachLamHy.placement.titleAnimation;
    const source = (await (titleSources ??= loadCreatureTitles(signal)))[titleId];
    if (!source || actors.get(id) !== actor) return;
    const title = await loadAnimatedTitle(titleId, source, signal);
    if (actors.get(id) !== actor) { removeLabel(title.sprite); return; }
    actor.animatedTitle = title;
    title.sprite.position.y = actor.info.height + 0.2;
    title.sprite.visible = false;
    actor.root.add(title.sprite);
    removeLabel(actor.label?.sprite);
    actor.label = undefined;
  }

  function addActor(asset: Pick<GLTF, "scene" | "animations">, info: SongshanModelInfo, mob: SongshanMob) {
    const model = clone(asset.scene);
    shareSkeletons(model);
    if (info.scale !== undefined) model.scale.multiplyScalar(info.scale);
    const root = new THREE.Group().add(model);
    root.name = mob.spawn.name;
    root.rotation.y = mob.heading;
    const actor: Actor = { root, model, mixer: new THREE.AnimationMixer(model), clips: asset.animations, info,
      movement: presentation && createMovementPlayback({ coasting: true }) };
    actors.set(mob.id, actor);
    if (info === BACH_LAM_HY_MODEL_INFO) {
      actor.bachLamHyPlayback = createBachLamHyPlayback(actor.mixer, actor.clips);
      actor.bachLamHyAura = createBachLamHyAura(root, model, info.height, bachLamHyLight, bachLamHyWisps);
      if (prepareShaders) {
        actor.preparing = true;
        const finish = () => { actor.preparing = undefined; };
        void prepareShaders(root).then(finish, finish);
      }
      void addBossTitle(mob.id, actor).catch(() => undefined);
    }
    return actor;
  }

  function removeActor(id: string, actor: Actor) {
    if (selection.parent === actor.root) layer.add(selection);
    actor.bachLamHyAura?.dispose();
    actor.root.removeFromParent();
    actor.mixer.stopAllAction();
    actor.mixer.uncacheRoot(actor.model);
    const skeletons = new Set<THREE.Skeleton>();
    actor.model.traverse(object => { if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton); });
    skeletons.forEach(skeleton => skeleton.dispose());
    removeLabel(actor.label?.sprite);
    removeLabel(actor.animatedTitle?.sprite);
    actors.delete(id);
  }

  function animate(actor: Actor, mob: SongshanMob, now: number, delta: number, moving: boolean) {
    const hit = mob.hitAt !== undefined && now - mob.hitAt < 360;
    const sprinting = moving && mob.phase === "chase" && !mob.disoriented;
    let pose: Pose = "idle";
    let poseAt: number | undefined;
    let actionMs: number | undefined;
    if (mob.phase === "dead") {
      pose = "death";
      poseAt = mob.phaseAt;
    } else if (mob.flight) {
      pose = "leap";
      poseAt = mob.flight.startedAt;
      actionMs = mob.flight.endsAt - poseAt;
    } else if (mob.phase === "attack") {
      pose = "attack";
      poseAt = mob.strike?.startedAt ?? mob.phaseAt;
      actionMs = mob.strike ? mob.strike.endsAt - mob.strike.startedAt : mob.spawn.attackMs;
    } else if (sprinting) pose = "run";
    else if (hit) { pose = "hit"; poseAt = mob.hitAt; }
    else if (moving) pose = mob.disoriented || mob.phase === "wander" ? "walk" : "run";
    if (actor.pose !== pose || actor.poseAt !== poseAt) {
      const clip = THREE.AnimationClip.findByName(actor.clips, actor.info.clips[pose] ?? actor.info.clips.idle ?? pose);
      if (clip && (actor.action?.getClip() !== clip || poseAt !== undefined)) {
        const previous = actor.action;
        const action = actor.mixer.clipAction(clip);
        if (actor.fading?.action !== action) actor.fading?.action.stop();
        actor.fading = undefined;
        action.reset();
        if (previous && previous !== action) {
          previous.fadeOut(POSE_BLEND_SECONDS);
          action.fadeIn(POSE_BLEND_SECONDS);
          actor.fading = { action: previous, endsAt: actor.mixer.time + POSE_BLEND_SECONDS };
        }
        action.clampWhenFinished = poseAt !== undefined;
        if (poseAt !== undefined) {
          action.setLoop(THREE.LoopOnce, 1);
          action.timeScale = actionMs === undefined ? 1 : clip.duration * 1000 / Math.max(1, actionMs);
          action.time = Math.min(clip.duration, Math.max(0, now - poseAt) / 1000 * action.timeScale);
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.timeScale = 1;
        }
        action.play();
        actor.action = action;
      }
      actor.pose = pose;
      actor.poseAt = poseAt;
    }
    if (actor.action && actor.pose === "run") actor.action.timeScale = sprinting ? SONGSHAN_CHASE_SPEED_MULTIPLIER : 1;
    actor.mixer.update(delta);
    if (actor.fading && actor.mixer.time >= actor.fading.endsAt) {
      actor.fading.action.stop();
      actor.fading = undefined;
    }
  }

  function sampleFlight(flight: NonNullable<SongshanMob["flight"]>, now: number) {
    const from = toWorld(flight.from), to = toWorld(flight.to);
    const t = THREE.MathUtils.clamp((now - flight.startedAt) / Math.max(1, flight.endsAt - flight.startedAt), 0, 1);
    const x = THREE.MathUtils.lerp(from.x, to.x, t), z = THREE.MathUtils.lerp(from.z, to.z, t);
    const base = lightStepGroundHeight(heightAt(x, z), heightAt(from.x, from.z), heightAt(to.x, to.z),
      Math.hypot(to.x - from.x, to.z - from.z), t);
    return { x, z, y: base + lightStepArcHeight(from, to, { x, z }) };
  }

  function moveBachLamHy(actor: Actor, mob: SongshanMob, x: number, z: number, flightY: number | undefined,
    now: number, delta: number, gliding: boolean, relocated: boolean) {
    const position = actor.root.position;
    const dx = x - position.x, dz = z - position.z;
    const attacking = mob.cast || mob.strike || mob.phase === "attack";
    const followsPath = gliding && flightY === undefined && !attacking && Math.hypot(dx, dz) > 0.001;
    const facing = followsPath ? Math.atan2(dx, dz) : mob.heading;
    const angle = facing - actor.root.rotation.y;
    if (relocated) actor.root.rotation.y = facing;
    else actor.root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-delta * (attacking ? 22 : 16)));

    const fallen = mob.phase === "dead";
    const fallProgress = fallen ? Math.max(0, (now - mob.phaseAt) / BACH_LAM_HY_FALL_MS) : 0;
    const ground = heightAt(x, z);
    const hover = 0.62 + 0.07 * Math.sin(now * 0.0025);
    const lift = hover * (1 - THREE.MathUtils.smoothstep(fallProgress, 0, 0.74));
    const y = (flightY ?? ground) + lift;
    position.set(x, y, z);
    actor.visualLift = y - ground;
    actor.root.rotation.z = -1.38 * THREE.MathUtils.smoothstep(fallProgress, 0.2, 1);
  }

  function inView(frustum: THREE.Frustum | undefined, x: number, y: number, z: number, height: number) {
    if (!frustum) return true;
    modelBounds.center.set(x, y + height * 0.5, z);
    modelBounds.radius = Math.max(3, height);
    return frustum.intersectsSphere(modelBounds);
  }

  function syncActors(now: number, delta: number, player: MapPoint, nightAmount: number, effectsEnabled: boolean,
    frustum?: THREE.Frustum) {
    const serverTime = presentation?.()?.serverTime;
    pendingModels.length = 0;
    for (const [id, actor] of actors) {
      if (!findMob(id)) removeActor(id, actor);
    }
    for (const mob of mobs()) {
      const confirmed = toWorld(mob.position);
      const existing = actors.get(mob.id);
      const distanceSquared = (confirmed.x - player.x) ** 2 + (confirmed.z - player.z) ** 2;
      const nearby = distanceSquared <= (MODEL_RANGE + (existing?.root.visible ? 2 : 0)) ** 2;
      if ((!existing && !nearby) || distanceSquared > MODEL_RETAIN_RANGE ** 2) {
        if (existing) removeActor(mob.id, existing);
        continue;
      }
      const model = models.get(mob.spawn.modelId);
      const info = mob.spawn.modelId === BACH_LAM_HY_MODEL ? BACH_LAM_HY_MODEL_INFO
        : builtModels?.get(mob.spawn.modelId)?.info ?? manifest?.models[mob.spawn.modelId];
      const death = model && mob.phase === "dead" ? THREE.AnimationClip.findByName(model.animations, info?.clips.death ?? "death") : null;
      const deathMs = info === BACH_LAM_HY_MODEL_INFO ? 1_200 : (death?.duration ?? 0) * 1000;
      if (mob.phase === "dead" && now - mob.phaseAt > deathMs) {
        if (existing) removeActor(mob.id, existing);
        continue;
      }
      if (!info) continue;
      if (existing) {
        updateActor(existing, mob, confirmed, nearby, false);
      } else if (model !== null && (info === BACH_LAM_HY_MODEL_INFO ||
        inView(frustum, confirmed.x, heightAt(confirmed.x, confirmed.z), confirmed.z, info.height))) {
        pendingModels.push({ mob, info, confirmed, distanceSquared, model });
      }
    }

    pendingModels.sort((left, right) => left.distanceSquared - right.distanceSquared);
    let builds = 0;
    for (const { mob, info, confirmed, model } of pendingModels) {
      if (!model) loadModel(mob.spawn.modelId, info);
      else if (builds < MAX_ACTOR_BUILDS) {
        builds++;
        updateActor(addActor(model, info, mob), mob, confirmed, true, true);
      }
    }
    pendingModels.length = 0;

    const selectedActor = selected ? actors.get(selected) : undefined;
    if (selection.parent !== (selectedActor?.root ?? layer)) (selectedActor?.root ?? layer).add(selection);
    selection.position.y = (selectedActor?.info.sourceBaseY ?? 0) + 0.05 - (selectedActor?.visualLift ?? 0);
    selection.visible = !!selectedActor && !!selected && !!findMob(selected)?.hp && !!selection.material.map;
    selection.rotation.z += delta * 0.2 * Math.PI;

    function updateActor(actor: Actor, mob: SongshanMob, confirmed: MapPoint, nearby: boolean, created: boolean) {
      const flight = mob.flight && sampleFlight(mob.flight, now);
      if (flight && !actor.flying) actor.movement?.clear();
      const traveling = !mob.cast && !mob.strike && (mob.phase === "wander" || mob.phase === "chase" || mob.phase === "return");
      const sample = mobMotionFrame(mob);
      const sampleTime = sample?.serverTime ?? serverTime;
      const relocated = !flight && sampleTime !== undefined &&
        actor.movement?.push(confirmed, sampleTime, sample?.receivedAt ?? now, mob.phase === "dead", traveling);
      const { x, z } = flight ?? actor.movement?.at(now) ?? confirmed;
      const position = actor.root.position;
      const moved = !created && Math.hypot(x - position.x, z - position.z) > 0.0001;
      if (relocated) actor.lastMovedAt = actor.bachLamHyPlayback && actor.flying ? now : undefined;
      else if (moved && !actor.movement?.isSettling()) actor.lastMovedAt = now;
      const moving = !flight && now - (actor.lastMovedAt ?? -Infinity) < MOVEMENT_PLAYBACK_DELAY_MS;
      if (actor.bachLamHyPlayback) {
        moveBachLamHy(actor, mob, x, z, flight?.y, now, delta, moving, created || (!!relocated && !actor.flying));
      } else {
        if (flight || actor.flying || created || x !== position.x || z !== position.z) {
          position.set(x, (flight?.y ?? heightAt(x, z)) - (actor.info.sourceBaseY || 0), z);
        }
        if (actor.movement) {
          const difference = mob.heading - actor.root.rotation.y;
          actor.root.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-delta * 18));
        } else actor.root.rotation.y = mob.heading;
      }
      actor.flying = !!flight;
      actor.root.visible = !actor.preparing && nearby && inView(frustum, x, position.y, z, actor.info.height);
      if (!actor.root.visible) {
        // Keep the rig cached without walking its skeleton on every render frame.
        actor.root.removeFromParent();
        actor.pose = undefined;
        return;
      }
      if (!actor.root.parent) layer.add(actor.root);
      if (actor.bachLamHyPlayback) {
        actor.bachLamHyPlayback.update(mob, now, delta, moving);
        actor.bachLamHyAura?.update(mob, now, delta, nightAmount, effectsEnabled);
      } else animate(actor, mob, now, delta, moving);
    }
  }

  function syncBags(now: number, player: MapPoint) {
    if (!bagModel) {
      if (bagModel !== undefined || now < nextBagLoadAt) return;
      for (const bag of bags()) {
        const { x, z } = toWorld(bag.position);
        if (Math.hypot(x - player.x, z - player.z) > MODEL_RANGE) continue;
        loadBagModel();
        break;
      }
      return;
    }
    const byGroup = new Map(Array.from(bags(), bag => [groupKey(bag), bag]));
    for (const [id, object] of bagActors) {
      if (byGroup.has(id) && Math.hypot(object.position.x - player.x, object.position.z - player.z) <= MODEL_RANGE) continue;
      object.removeFromParent();
      bagActors.delete(id);
    }
    for (const [id, bag] of byGroup) {
      const { x, z } = toWorld(bag.position);
      if (bagActors.has(id) || Math.hypot(x - player.x, z - player.z) > MODEL_RANGE) continue;
      const object = bagModel.scene.clone();
      object.position.set(x, heightAt(x, z), z);
      layer.add(object);
      bagActors.set(id, object);
    }
  }

  function describe(mob: SongshanMob): SongshanTarget {
    const { id, hp, position, spawn } = mob;
    const actor = actors.get(id);
    let stats = statsByType.get(spawn.typeId);
    if (!stats) {
      stats = songshanTargetStats(spawn);
      statsByType.set(spawn.typeId, stats);
    }
    return {
      id, spawnId: spawn.id, name: spawn.name, title: spawn.title, hp, maxHp: spawn.maxHp,
      level: spawn.level, claimed: mob.claimed, position, activity: spawn.activity, stats, portraitUrl: spawn.portraitUrl,
      root: actor?.root, hitHeight: actor && actor.info.sourceBaseY + (actor.info.height - actor.info.sourceBaseY) * 0.6,
      headHeight: actor?.info.height,
    };
  }

  const projected = new THREE.Vector3();
  const anchor = new THREE.Vector3();

  return {
    update(now: number, deltaSeconds: number, player: MapPoint, playerAlive: boolean, playerStats?: CombatStats,
      statusFor?: SongshanStatusSource, nightAmount = 0, effectsEnabled = false, frustum?: THREE.Frustum) {
      if (signal.aborted) return;
      bachLamHyLight.visible = effectsEnabled && isBachLamHyMap();
      bachLamHyLight.intensity = 0;
      state?.update(now, deltaSeconds, toNative(player), playerAlive, terrain,
        (amount, id, skillId) => onDamagePlayer(amount, now, id, skillId), playerStats, statusFor);
      syncActors(now, deltaSeconds, player, nightAmount, effectsEnabled, frustum);
      syncBags(now, player);
    },
    bossDanger() {
      if (!presentation) return state?.bossMob()?.danger;
      return presentation()?.mobs.find(mob => mob.spawn.id === BACH_LAM_HY_ID)?.danger;
    },
    bossEffects() {
      const boss = presentation?.()?.mobs.find(mob => mob.spawn.id === BACH_LAM_HY_ID);
      return boss?.effects && { mobId: boss.id, ...boss.effects };
    },
    updateLabels(camera: THREE.PerspectiveCamera, viewportHeight: number, player: MapPoint, delta: number) {
      lootEffects?.update(delta, camera, Array.from(bagActors.values(), object => object.position));
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) / Math.max(1, viewportHeight);
      let builds = 0;
      for (const [id, actor] of actors) {
        if (!actor.root.visible) continue;
        const { x, z } = actor.root.position;
        const mob = (x - player.x) ** 2 + (z - player.z) ** 2 < LABEL_RANGE ** 2 && findMob(id);
        if (!mob || !mob.hp) {
          if (actor.label) actor.label.sprite.visible = false;
          if (actor.animatedTitle) actor.animatedTitle.sprite.visible = false;
          continue;
        }
        if (!actor.label && labelMaker && builds < MAX_LABEL_BUILDS) {
          actor.label = labelMaker(mob.spawn.name, actor.animatedTitle ? undefined : mob.spawn.title,
            mob.spawn.baseAi === 0 ? { color: "#ff0000", outline: "#880000" } : undefined);
          actor.label.sprite.position.y = actor.info.height + 0.2;
          actor.root.add(actor.label.sprite);
          builds++;
        }
        const label = actor.label;
        if (!label) continue;
        label.sprite.getWorldPosition(anchor);
        label.sprite.visible = projectLabel(anchor, camera, projected);
        if (label.sprite.visible) label.sprite.scale.set(label.width * pixel, label.height * pixel, 1);
        if (actor.animatedTitle) {
          actor.animatedTitle.sprite.visible = label.sprite.visible;
          if (label.sprite.visible) actor.animatedTitle.update(performance.now(), pixel);
        }
      }
    },
    project(id: string, camera: THREE.Camera) {
      const actor = actors.get(id);
      if (!actor?.root.visible) return;
      actor.root.localToWorld(anchor.set(0, actor.info.height + 0.35, 0));
      if (projectLabel(anchor, camera, projected)) return { x: projected.x, y: projected.y };
    },
    pick(raycaster: THREE.Raycaster, limit = raycaster.far) {
      let nearest: { kind: "mob" | "loot"; id: string; distance: number } | undefined;
      const previousFar = raycaster.far;
      raycaster.far = Math.min(limit, previousFar);
      function accept(kind: "mob" | "loot", id: string, distance: number | undefined) {
        if (distance === undefined || distance >= raycaster.far) return;
        nearest = { kind, id, distance };
        raycaster.far = distance;
      }
      function consider(kind: "mob" | "loot", id: string, object: THREE.Object3D, recursive: boolean) {
        object.updateWorldMatrix(true, recursive);
        const first = raycaster.intersectObject(object, recursive)[0];
        accept(kind, id, first?.distance);
      }
      try {
        for (const [id, actor] of actors) {
          const mob = findMob(id);
          if (!mob?.hp || !actor.root.visible) continue;
          if (actor.info === BACH_LAM_HY_MODEL_INFO) {
            if (mob.phase === "return") continue;
            accept("mob", id, pickBossBody(raycaster, actor.model, actor.info.height));
          } else consider("mob", id, actor.model, true);
          const sprite = actor.label?.sprite;
          if (sprite?.visible && raycaster.camera) consider("mob", id, sprite, false);
          const title = actor.animatedTitle?.sprite;
          if (title?.visible && raycaster.camera) consider("mob", id, title, false);
        }
        for (const [id, object] of bagActors) consider("loot", id, object, true);
      } finally {
        raycaster.far = previousFar;
      }
      return nearest;
    },
    select(id: string | null) { selected = id; },
    castIds() { return Array.from(mobs()).flatMap<string | number>(mob => mob.effects ? mob.effects.activeCast ?? [] : mob.cast?.id ?? []); },
    target(id: string) {
      const mob = findMob(id);
      return mob && describe(mob);
    },
    targets() {
      const targets: SongshanTarget[] = [];
      for (const mob of mobs()) {
        if (mob.hp > 0) targets.push(describe(mob));
      }
      return targets;
    },
    hit(id: string, amount: number, now: number, attacker: MapPoint) {
      return state?.hit(id, amount, now, toNative(attacker)) ?? false;
    },
    provoke(id: string, now: number, attacker: MapPoint) { state?.provoke(id, toNative(attacker), now); },
    taunt(id: string, now: number) { state?.taunt(id, now); },
    clampHealth(id: string, maximum: number) { state?.clampHealth(id, maximum); },
    loot: findBag,
    lootGroup,
    lootPosition(id: string) {
      const bag = findBag(id) ?? lootGroup(id)[0];
      return bag && toWorld(bag.position);
    },
    pickup(id: string, player: MapPoint, accept: (item: SongshanLootItem) => boolean) {
      if (!state?.pickup(id, toNative(player), accept, performance.now())) return false;
      return true;
    },
    dispose() {
      if (signal.aborted) return;
      controller.abort();
      bachLamHyLight.removeFromParent();
      bachLamHyLight.dispose();
      lootEffects?.dispose();
      state?.leave(performance.now());
      for (const [id, actor] of actors) removeActor(id, actor);
      bachLamHyWisps.dispose();
      for (const bag of bagActors.values()) bag.removeFromParent();
      bagActors.clear();
      for (const asset of models.values()) if (asset) layer.add(asset.scene);
      if (bagModel) layer.add(bagModel.scene);
      layer.removeFromParent();
      disposeScene(layer);
    },
  };
}

export type SongshanEncounter = ReturnType<typeof createSongshanEncounter>;
