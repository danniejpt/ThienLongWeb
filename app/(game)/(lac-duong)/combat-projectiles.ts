import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinnedMesh } from "three/addons/utils/SkeletonUtils.js";
import type { CombatState, MobRecipient, Recipient } from "@/lib/lac-duong-combat/model";
import type { ActorComboPhase } from "./actor";
import { playerJoint } from "./character-model";
import { createCombatBeam, type CombatBeamSource } from "./combat-beam";
import { createCombatBillboardMaterial, createCombatBillboards } from "./combat-billboards";
import { createBatchedGltfLoader } from "./gltf-batches";
import { createLightStepRibbons, type LightStepRibbonConfig } from "./light-step-ribbons";

type Vector = [number, number, number];
type Range = [number, number];
type Frames = number[][];
type Revolution = { axis: Vector; speed: number; center: Vector; centerMax?: Vector | null; rate: number; curve: Frames; repeat: number };
type LayerScroll = { texture: number; scale: Range; offset: Range; speed: Range; overlayOffset?: Range; overlayClamp?: boolean };
type Layer = {
  mode: "point" | "oriented_self" | "perpendicular_common" | "perpendicular_self" | "oriented_common" | "mesh";
  mesh?: string;
  meshAnimation?: { clip: string; loop: boolean; speed: number };
  texture: number;
  textureClamp?: boolean;
  atlas?: { rows: number; columns: number; repeat: number };
  uvScale: Range;
  scroll?: LayerScroll;
  blend: string;
  nativeAdditive?: true;
  gain: number;
  local: boolean;
  at: number;
  limit: number;
  offset: Vector;
  origin: Vector;
  quota: number;
  rate: number;
  emission: number;
  lifetime: Range;
  direction: Vector;
  spread: number;
  velocity: Range;
  overrideVelocity?: [Vector, Vector];
  acceleration: Vector;
  randomAcceleration?: [Vector, Vector];
  emitter: "Box" | "Point" | "Ring" | "PolarEmitter";
  shape: Vector;
  ringInner: Range;
  polar: [Range, Range, Range];
  polarStep?: Vector;
  flipPolar: boolean;
  size: [Range, Range];
  uniformSize: boolean;
  scale: Frames;
  scaleRepeat: number;
  scaleRate: Vector;
  colors: Frames;
  colorRepeat: number;
  color: [number, number, number, number];
  opacity: number;
  revolution?: Revolution;
  rotation: [Range, Range, Range];
  spin: [Range, Range, Range];
  normal: Vector;
  up: Vector;
  uvRotation: boolean;
};
type SourceEffect = { lifetime: number; layers: Layer[]; beams?: CombatBeamSource[] };
type Phase = "start" | "charge" | "release";
type EffectKey = number | string;
type Quaternion = [number, number, number, number];
type Binding = { effect: string; point: string; at: number; follow: boolean; offset: Vector; rotation?: Quaternion };
type Bullet = { id: number; travel: string; impact: string; speed: number; from: string; to: string; at: number };
type Variant = { charge: Binding[]; release: Binding[]; bullet?: Bullet };
type SkillActions = Variant & { variants?: Record<number, Variant> };
type SourceSkill = SkillActions & { start: Binding[]; hitEffect?: StatusAttachment };
type SourceLocator = { bone: string; translation: Vector; rotation: Quaternion };
type StatusAttachment = { effect: string; point: string };
/** The seals of Trùng Lâu look like the acupoint seal of Minh Giáo. */
const SEAL_PRESENTATIONS: Readonly<Record<number, number>> = { 464: 113, 465: 113 };

type StatusPresentation = { start?: StatusAttachment; persistent?: StatusAttachment; connection?: string };
type Manifest = {
  skills: Record<number, SourceSkill>;
  femaleActions?: Record<number, SkillActions>;
  effects: Record<string, SourceEffect>;
  locators: Record<string, SourceLocator>;
  statuses?: Record<number, StatusPresentation>;
  femaleLocators?: Record<string, SourceLocator>;
  femaleStatusLocators?: Record<string, SourceLocator>;
  meleeRibbons?: { actions: Record<number, string[]>; layouts: Record<string, LightStepRibbonConfig[]> };
  outfitGems?: (StatusAttachment & { itemId: number })[];
};
export type HitTarget = { root: THREE.Object3D; hitHeight: number; headHeight?: number; animatedAttachments?: true };

export type CombatParticlePlay = {
  skillId: number;
  phase: Phase | "channel";
  now: number;
  hitAt?: number;
  castId?: EffectKey;
  skillVariant?: number;
  caster: THREE.Object3D;
  casterHitHeight?: number;
  origin?: { x: number; z: number };
  projectile?: "only" | "omit";
  target?: HitTarget;
  signal?: AbortSignal;
  /** The share of small particles to show, below 1 for bystanders in a crowd. */
  density?: number;
};

type Transform = (seconds: number, position: THREE.Vector3, rotation: THREE.Quaternion) => void;
type ParticleMesh = { root: THREE.Object3D; material: THREE.MeshBasicMaterial; mixer?: THREE.AnimationMixer };
type Particle = {
  mesh?: ParticleMesh;
  worldPosition: THREE.Vector3;
  rotation: THREE.Quaternion;
  scale: THREE.Vector3;
  tint: THREE.Color;
  opacity: number;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  force: THREE.Vector3;
  position: THREE.Vector3;
  direction: THREE.Quaternion;
  dimensions: Vector;
  angles: Vector;
  spin: Vector;
  start: number;
  lifetime: number;
  elapsed: number;
  displacement?: THREE.Vector3;
  orbit?: { point: THREE.Vector3; center: THREE.Vector3; elapsed: number };
};
/** Every particle on screen that shares a picture, a shape and a blend. They are drawn together. */
type SharedBatch = ReturnType<typeof createCombatBillboards>;
type Emitter = { source: Layer; index: number; particles: Particle[]; batch?: SharedBatch };
type RunningBeam = { source: CombatBeamSource; renderer: ReturnType<typeof createCombatBeam>; endpoint: Transform };
type Running = {
  time: number;
  duration: number;
  cutoffAt?: number;
  position: Transform;
  /** The position follows the clock, as for a projectile. Otherwise one sample serves the whole frame. */
  timed?: true;
  sampledFrame: number;
  sampledPosition: THREE.Vector3;
  sampledRotation: THREE.Quaternion;
  emitters: Emitter[];
  beams: RunningBeam[];
  castId?: EffectKey;
  signal?: AbortSignal;
  density?: number;
  statusInstanceId?: EffectKey;
};
type ActiveStatusEffect = {
  presentationId: number;
  root: THREE.Object3D;
  owner?: THREE.Object3D;
  persistent?: Running;
};
type MeleeCombo = {
  action: string;
  ribbons: ReturnType<typeof createLightStepRibbons>[];
  frame: number;
  cue?: MeleeCue;
  cueKey?: string;
  elapsedMs?: number;
};
type MeleeCue = { caster: THREE.Object3D };
type VisibleStatus = {
  key: string;
  presentationId: number;
  target: HitTarget;
  owner?: THREE.Object3D;
  appliedAt: number;
};
type Projectile = {
  endsAt: number;
  position: Transform;
  impact: string;
  track?: (now: number) => void;
  signal?: AbortSignal;
  density?: number;
};

const PREFIX = "/assets/lac-duong-local/combat/";
const LIEN_CHAU_HU_THI_DOC_ID = 432;
const DARKENING_BLEND = "zero one_minus_src_colour";
const FIRST_BATCH_CAPACITY = 64;
const SOURCE_UNIT = 0.01;
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const TAU = Math.PI * 2;
const radians = THREE.MathUtils.degToRad;

export function bindCombatLocator(root: THREE.Object3D, source: SourceLocator | undefined): Transform | undefined {
  if (!source) return;
  const anchor = source.bone ? playerJoint(root, source.bone) : root;
  if (!anchor) return;
  const offset = new THREE.Quaternion(...source.rotation);
  const translation = new THREE.Vector3(...source.translation);
  const anchorScale = new THREE.Vector3();
  return (_, position, rotation) => {
    anchor.updateWorldMatrix(true, false);
    anchor.matrixWorld.decompose(position, rotation, anchorScale);
    position.copy(translation).applyMatrix4(anchor.matrixWorld);
    rotation.multiply(offset);
  };
}

export function bindCombatStatusAttachment(binding: StatusAttachment, source: SourceLocator | undefined,
  player: THREE.Object3D, target?: HitTarget): Transform | undefined {
  const root = target?.root ?? player;
  const native = (!target || target.animatedAttachments) ? bindCombatLocator(root, source) : undefined;
  if (native) return (now, position, rotation) => {
    native(now, position, rotation);
    rotation.identity();
  };
  if (!target) return;
  const anchors: Record<string, number | undefined> = {
    "身体受击点": target.hitHeight,
    "身体中心点": target.hitHeight,
    "脚下光圈点": 0,
    "头顶状态点": target.headHeight,
  };
  const height = anchors[binding.point];
  if (height === undefined) return;
  return (_, position, rotation) => {
    root.getWorldPosition(position).y += height;
    rotation.identity();
  };
}

function random([min, max]: Range) {
  return THREE.MathUtils.lerp(min, max, Math.random());
}

function vectorBetween(first: Vector, last: Vector) {
  return new THREE.Vector3(random([first[0], last[0]]), random([first[1], last[1]]), random([first[2], last[2]]));
}

function valueAt(frames: Frames, phase: number, component: number, base: number) {
  if (!frames.length) return base;
  for (let index = 1; index < frames.length; index++) {
    const left = frames[index - 1];
    const right = frames[index];
    if (phase <= right[0]) {
      return THREE.MathUtils.lerp(left[component], right[component],
        THREE.MathUtils.clamp((phase - left[0]) / (right[0] - left[0]), 0, 1));
    }
  }
  return frames[frames.length - 1][component];
}

function cycle(phase: number, repeat = 1) {
  return repeat === 1 ? phase : (phase * repeat) % 1;
}

function spawnOffset(layer: Layer, index: number) {
  if (layer.emitter === "PolarEmitter") {
    const step = layer.polarStep;
    const [radius, theta, phi] = layer.polar.map(([min, max], axis) => step ? min + step[axis] * index : random([min, max]));
    // Native PolarEmitter measures inclination from Z and azimuth from X.
    const planar = radius * Math.sin(radians(theta % 360));
    const x = planar * Math.cos(radians(phi % 360));
    const y = planar * Math.sin(radians(phi % 360));
    const z = radius * Math.cos(radians(theta % 360));
    return new THREE.Vector3(x, layer.flipPolar ? z : y, layer.flipPolar ? y : z);
  }
  if (layer.emitter === "Box") return new THREE.Vector3(...layer.shape.map(size => (Math.random() - 0.5) * size));
  if (layer.emitter === "Ring") {
    const phi = Math.random() * TAU;
    const x = Math.cos(phi) * random([layer.ringInner[0], 1]) * layer.shape[0] * 0.5;
    const y = Math.sin(phi) * random([layer.ringInner[1], 1]) * layer.shape[1] * 0.5;
    return new THREE.Vector3(x, y, (Math.random() - 0.5) * layer.shape[2]);
  }
  return new THREE.Vector3();
}

function spawnVelocity(layer: Layer) {
  if (layer.overrideVelocity) return vectorBetween(...layer.overrideVelocity);
  const axis = new THREE.Vector3(...layer.direction).normalize();
  if (layer.spread <= 0 || axis.lengthSq() === 0) return axis.multiplyScalar(random(layer.velocity));
  const y = random([Math.cos(radians(layer.spread)), 1]);
  const angle = Math.random() * TAU;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, axis)).multiplyScalar(random(layer.velocity));
}

function blend(material: THREE.MeshBasicMaterial, mode: Layer["blend"]) {
  if (mode === "replace") material.blending = THREE.NoBlending;
  else if (mode === "add" || mode === "colour_blend" || mode.endsWith("one_minus_src_colour")) {
    material.blending = THREE.CustomBlending;
    material.blendSrc = mode === "colour_blend" ? THREE.SrcColorFactor
      : mode.startsWith("zero ") ? THREE.ZeroFactor : THREE.OneFactor;
    material.blendDst = mode === "add" ? THREE.OneFactor : THREE.OneMinusSrcColorFactor;
    // Native particle passes blend scene color. Preserve canvas coverage for browser compositing.
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
  } else if (mode === "src_alpha one") material.blending = THREE.AdditiveBlending;
}

/** Thins out a dense layer. Sparse layers and set formations carry the shape of an effect and stay whole. */
function layerDensity(layer: Layer, density = 1) {
  return layer.quota > 3 && !layer.polarStep ? density : 1;
}

/** Adding or scaling the scene color gives the same picture in any order, so these particles need no depth sorting. */
function isBatched(layer: Layer) {
  return !layer.scroll && !layer.meshAnimation && (layer.blend === "add" || layer.blend === DARKENING_BLEND);
}

function disposeTexture(texture: THREE.Texture) {
  texture.dispose();
  if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
}

function disposeModel(model: GLTF) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  model.scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

export function createCombatProjectiles(scene: THREE.Object3D, { assetUrl = PREFIX + "projectiles.glb", prepareShaders }: {
  assetUrl?: string;
  prepareShaders?: (object: THREE.Object3D) => Promise<unknown>;
} = {}) {
  const group = new THREE.Group();
  group.name = "Hiệu ứng thi triển";
  scene.add(group);
  const abort = new AbortController();
  const plane = new THREE.PlaneGeometry(1, 1);
  const textures = new Map<number, THREE.Texture>();
  const textureVariants = new Map<Layer, THREE.Texture>();
  const overlayVariants = new Map<Layer, THREE.Texture>();
  const batches = new Map<string, SharedBatch | undefined>();
  const layerBatches = new Map<Layer, SharedBatch | undefined>();
  const batchCenter = new THREE.Vector3();
  let frame = 0;
  const warmedMaterials: THREE.MeshBasicMaterial[] = [];
  const running: Running[] = [];
  let activeStatuses = new Map<number, ActiveStatusEffect>();
  let activePeerStatuses = new Map<string, ActiveStatusEffect>();
  const meleeCombos = new Map<THREE.Object3D, MeleeCombo>();
  let meleeFrame = 0;
  const waiting: (() => void)[] = [];
  const cues: { at: number; castId?: EffectKey; melee?: MeleeCue; signal?: AbortSignal; play: () => void }[] = [];
  const projectiles: Projectile[] = [];
  const scratch = new THREE.Vector3();
  const castPosition = new THREE.Vector3();
  const castRotation = new THREE.Quaternion();
  const localPosition = new THREE.Vector3();
  const localRotation = new THREE.Quaternion();
  const velocity = new THREE.Vector3();
  const axisX = new THREE.Vector3();
  const axisY = new THREE.Vector3();
  const axisZ = new THREE.Vector3();
  const cameraOffset = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const orbitCenter = new THREE.Vector3();
  const orbitAxis = new THREE.Vector3();
  const orbitRotation = new THREE.Quaternion();
  const beamStart = new THREE.Vector3();
  const beamEnd = new THREE.Vector3();
  const beamOrientation = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const axisRotation = new THREE.Euler();
  const rollRotation = new THREE.Quaternion();
  const tile = new THREE.Vector4();
  let manifest: Manifest | undefined;
  let asset: GLTF | undefined;
  let loading = true;
  let outfitGemOwner: THREE.Object3D | undefined;
  let outfitGemRuns: AbortController | undefined;

  async function load() {
    const response = await fetch(assetUrl, { signal: abort.signal });
    if (!response.ok) return;
    const data = await response.arrayBuffer();
    if (abort.signal.aborted) return;
    const loader = createBatchedGltfLoader(abort.signal);
    const source = await loader.parseAsync(data, assetUrl.slice(0, assetUrl.lastIndexOf("/") + 1));
    if (abort.signal.aborted) {
      disposeModel(source);
      return;
    }
    asset = source;
    const parsed = source.asset.extras as Manifest | undefined;
    if (!parsed?.skills || !parsed.effects || !parsed.locators) return;
    const effects = Object.values(parsed.effects);
    const layers = effects.flatMap(effect => effect.layers);
    const indices = new Set(layers.map(layer => layer.texture));
    for (const layer of layers) if (layer.scroll) indices.add(layer.scroll.texture);
    for (const effect of effects) {
      for (const beam of effect.beams ?? []) indices.add(beam.texture);
    }
    for (const layouts of Object.values(parsed.meleeRibbons?.layouts ?? {})) {
      for (const layout of layouts) indices.add(layout.texture);
    }
    await Promise.all([...indices].map(async index => {
      const texture: unknown = await source.parser.getDependency("texture", index).catch(() => undefined);
      if (!(texture instanceof THREE.Texture)) return;
      if (abort.signal.aborted) {
        disposeTexture(texture);
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      textures.set(index, texture);
    }));
    if (abort.signal.aborted) return;
    manifest = parsed;
    if (prepareShaders) warmParticleShaders(layers, source.scene, prepareShaders);
    waiting.splice(0).forEach(run => run());
  }

  function locator(root: THREE.Object3D, name: string) {
    return bindCombatLocator(root, sourceLocator(root, name));
  }

  function castLocator(caster: THREE.Object3D, point: string, hitHeight?: number, projectile = false): Transform | undefined {
    const native = locator(caster, point);
    if (native || hitHeight === undefined) return native;

    // The Meshy boss has its own rig; start ranged attacks at the hand used by its strike animation.
    const bone = projectile || point === "Bone02_m" ? "RightHand" : point === "Bone02_m_mirror01" ? "LeftHand"
      : point === "身体中心点" || point === "身体受击点" ? "Spine01" : point === "头顶状态点" ? "Head" : undefined;
    if (!bone && point !== "脚下光圈点") return;
    const anchor = bone ? caster.getObjectByName(bone) : undefined;
    return (_time, position, rotation) => {
      (anchor ?? caster).getWorldPosition(position);
      if (!anchor && bone) position.y += hitHeight;
      caster.getWorldQuaternion(rotation);
    };
  }

  function sourceLocator(root: THREE.Object3D, name: string) {
    const female = manifest?.femaleLocators?.[name] ?? manifest?.femaleStatusLocators?.[name];
    return female && root.getObjectByName("w_Bip01_Head") ? female : manifest?.locators[name];
  }

  function casterActions(skillId: number, caster: THREE.Object3D, source: SourceSkill): SkillActions {
    const female = manifest?.femaleActions?.[skillId];
    return female && caster.getObjectByName("w_Bip01_Head") ? female : source;
  }

  function projectileDestination(target: HitTarget, point: string): Transform {
    const native = target.animatedAttachments && locator(target.root, point);
    return native || ((_, position) => { target.root.getWorldPosition(position).y += target.hitHeight; });
  }

  function spawn(effect: string, atSeconds: number, transform: Transform, duration = 0, castId?: EffectKey,
    statusInstanceId?: EffectKey, endpoint?: Transform, cutoffAt?: number) {
    const source = manifest?.effects[effect];
    if (!source) return;
    const emitters = source.layers.filter(layer => textures.has(layer.texture) && (!layer.scroll || textures.has(layer.scroll.texture)) &&
      (!layer.mesh || asset?.scene.getObjectByName(layer.mesh)))
      .map(layer => ({ source: layer, index: 0, particles: [] }));
    const beams = endpoint ? (source.beams ?? []).flatMap(beam => {
      const texture = textures.get(beam.texture);
      return texture ? [{ source: beam, renderer: createCombatBeam(group, beam, texture), endpoint }] : [];
    }) : [];
    if (!emitters.length && !beams.length) return;
    const run: Running = {
      time: atSeconds, position: transform, duration: duration || source.lifetime,
      cutoffAt, emitters, beams, sampledFrame: -1, sampledPosition: new THREE.Vector3(), sampledRotation: new THREE.Quaternion(),
      castId: source.lifetime === 0 ? castId : undefined,
      statusInstanceId,
    };
    running.push(run);
    return run;
  }

  function syncOutfitGems(now: number, owner?: THREE.Object3D) {
    if (!manifest?.outfitGems || outfitGemOwner === owner) return;
    outfitGemRuns?.abort();
    outfitGemOwner = owner;
    outfitGemRuns = undefined;
    if (!owner) return;
    const controller = outfitGemRuns = new AbortController();
    for (const { effect, point } of manifest.outfitGems) {
      const anchor = locator(owner, point);
      const run = anchor && spawn(effect, now / 1000, anchor, Infinity);
      if (run) run.signal = controller.signal;
    }
  }

  function syncStatuses(now: number, statuses: CombatState["statuses"], caster: THREE.Object3D,
    findTarget: (recipient: Recipient) => HitTarget | undefined,
    sourceObject?: (id: MobRecipient) => THREE.Object3D | undefined) {
    const statusAssets = manifest?.statuses;
    if (!statusAssets) return;
    const next = new Map<number, ActiveStatusEffect>();
    for (const recipient of Object.keys(statuses) as Recipient[]) {
      const target = recipient === "player" ? undefined : findTarget(recipient);
      if (recipient !== "player" && !target) continue;
      for (const { status, instanceId, appliedAt, expiresAt, source } of statuses[recipient] ?? []) {
        const id = status.presentationId;
        if (id === undefined || appliedAt > now || (expiresAt !== null && expiresAt <= now)) continue;
        const native = syncStatus(instanceId, id, appliedAt, caster, target,
          source ? sourceObject?.(source) : caster, activeStatuses.get(instanceId));
        if (native) next.set(instanceId, native);
      }
    }
    activeStatuses = next;
  }

  function syncStatus(key: EffectKey, id: number, appliedAt: number, caster: THREE.Object3D,
    target: HitTarget | undefined, source: THREE.Object3D | undefined, previous: ActiveStatusEffect | undefined,
    signal?: AbortSignal, density?: number) {
    const presentation = manifest?.statuses?.[SEAL_PRESENTATIONS[id] ?? id];
    if (!presentation) return;
    const root = target?.root ?? caster;
    const owner = presentation.connection ? source : undefined;
    const native = previous?.presentationId === id ? previous : undefined;
    if (native?.root === root && native.owner === owner) return native;
    const bind = (binding: StatusAttachment) =>
      bindCombatStatusAttachment(binding, sourceLocator(root, binding.point), caster, target);
    if (!native && presentation.start) {
      const transform = bind(presentation.start);
      const start = transform && spawn(presentation.start.effect, appliedAt / 1000, transform);
      if (start) Object.assign(start, { signal, density });
    }
    const transform = presentation.persistent && bind(presentation.persistent);
    const connection = owner && presentation.connection ? locator(owner, presentation.connection) : undefined;
    const persistent = presentation.persistent && transform
      ? spawn(presentation.persistent.effect, appliedAt / 1000, transform, 0, undefined, key, connection)
      : undefined;
    if (persistent) Object.assign(persistent, { signal, density });
    return { presentationId: id, root, owner, persistent };
  }

  function syncPeerStatuses(statuses: readonly VisibleStatus[], signal?: AbortSignal, density?: number) {
    if (!manifest?.statuses || (!statuses.length && !activePeerStatuses.size)) return;
    const next = new Map<string, ActiveStatusEffect>();
    for (const { key, presentationId, target, owner, appliedAt } of statuses) {
      const native = syncStatus(key, presentationId, appliedAt, target.root, target, owner, activePeerStatuses.get(key), signal, density);
      if (native) next.set(key, native);
    }
    activePeerStatuses = next;
  }

  function atCastOrigin(anchor: Transform, caster: THREE.Object3D, origin: CombatParticlePlay["origin"]): Transform {
    if (!origin) return anchor;
    const rootPosition = new THREE.Vector3();
    return (now, position, rotation) => {
      anchor(now, position, rotation);
      caster.getWorldPosition(rootPosition);
      position.x += origin.x - rootPosition.x;
      position.z += origin.z - rootPosition.z;
    };
  }

  function scheduleBinding(binding: Binding, at: number, caster: THREE.Object3D, castId?: EffectKey, melee?: MeleeCue,
    casterHitHeight?: number, signal?: AbortSignal, origin?: CombatParticlePlay["origin"], density?: number) {
    cues.push({ at, castId, melee, signal, play() {
      const anchor = castLocator(caster, binding.point, casterHitHeight);
      if (!anchor) return;
      const position = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const offsetRotation = binding.rotation && new THREE.Quaternion(...binding.rotation);
      if (!binding.follow) atCastOrigin(anchor, caster, origin)(at, position, rotation);
      const sampled: Transform = (now, point, direction) => {
        if (binding.follow) anchor(now, point, direction);
        else {
          point.copy(position);
          direction.copy(rotation);
        }
        point.add(scratch.set(...binding.offset).multiplyScalar(SOURCE_UNIT).applyQuaternion(direction));
        // A zero OffsetRotation from the client renders with world axes.
        if (offsetRotation) direction.multiply(offsetRotation).normalize();
      };
      const run = spawn(binding.effect, at, sampled, 0, castId);
      if (run) Object.assign(run, { signal, density });
    } });
  }

  function play({ skillId, phase, now, hitAt, castId, skillVariant = 0, caster, casterHitHeight, origin, projectile,
    target, signal, density }: CombatParticlePlay) {
    if (abort.signal.aborted || signal?.aborted) return;
    if (!manifest) {
      if (loading && waiting.length < 16) waiting.push(() => play({ skillId, phase, now, hitAt, castId, skillVariant,
        caster, casterHitHeight, origin, projectile, target, signal, density }));
      return;
    }
    const source = manifest.skills[skillId];
    if (!source) return;
    const actions = casterActions(skillId, caster, source);
    const variant = skillVariant >= 0 ? actions.variants?.[skillVariant] ?? actions : undefined;
    const effectPhase = phase === "channel" ? "charge" : phase;
    const nativeBindings = effectPhase === "start" ? source.start : variant?.[effectPhase];
    // ActionSet 609 uses the same ring in every player slot that defines the cast.
    const bindings = skillId === LIEN_CHAU_HU_THI_DOC_ID && effectPhase === "charge" && !nativeBindings?.length
      ? actions.charge : nativeBindings;
    const activeCast = phase === "charge" || phase === "channel" ? castId : undefined;
    if (projectile !== "only" && (phase !== "release" || !manifest.meleeRibbons?.actions[skillId])) {
      for (const binding of bindings ?? []) {
        scheduleBinding(binding, now / 1000 + binding.at, caster, activeCast, undefined, casterHitHeight, signal, origin, density);
      }
    }
    const bullet = variant?.bullet ?? (hitAt !== undefined ? actions.bullet : undefined);
    if (projectile === "omit" || phase !== "release" || !bullet || !target) return;
    const locator = castLocator(caster, bullet.from, casterHitHeight, true);
    if (!locator) return;
    const anchor = atCastOrigin(locator, caster, origin);
    if (hitAt !== undefined) {
      const releaseOffset = casterHitHeight === undefined ? 0 : Math.min(105, (hitAt - now) * 0.3);
      const at = (now + releaseOffset) / 1000;
      cues.push({ at, signal, play: () => launchHoming(bullet, at, hitAt / 1000, anchor, target, signal, density) });
      return;
    }
    const at = now / 1000 + bullet.at;
    cues.push({ at, signal, play: () => launch(bullet, at, anchor, target, signal, density) });
  }

  function launch(bullet: Bullet, at: number, anchor: Transform, target: HitTarget, signal?: AbortSignal,
    density?: number) {
    const origin = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    anchor(at, origin, rotation);
    const end = new THREE.Vector3();
    projectileDestination(target, bullet.to)(at, end, rotation);
    const step = end.clone().sub(origin);
    const duration = step.length() / bullet.speed;
    if (!(duration > 0)) return;
    const heading = new THREE.Quaternion().setFromUnitVectors(FORWARD, step.normalize());
    const position: Transform = (time, point, rotation) => {
      point.copy(origin).lerp(end, THREE.MathUtils.clamp((time - at) / duration, 0, 1));
      rotation.copy(heading);
    };
    const travel = spawn(bullet.travel, at, position, duration);
    if (travel) {
      Object.assign(travel, { signal, density });
      travel.timed = true;
    }
    projectiles.push({ endsAt: at + duration, position, impact: bullet.impact, signal, density });
  }

  function launchHoming(bullet: Bullet, at: number, endsAt: number, anchor: Transform, target: HitTarget,
    signal?: AbortSignal, density?: number) {
    const head = new THREE.Vector3();
    const heading = new THREE.Quaternion();
    anchor(at, head, heading);
    const previous = head.clone();
    const destination = new THREE.Vector3();
    const targetTransform = projectileDestination(target, bullet.to);
    const targetRotation = new THREE.Quaternion();
    const step = new THREE.Vector3();
    let sampledAt = at;
    let previousAt = at;
    function track(now: number) {
      previous.copy(head);
      previousAt = sampledAt;
      sampledAt = Math.min(now, endsAt);
      targetTransform(sampledAt, destination, targetRotation);
      step.subVectors(destination, head);
      if (step.lengthSq() > 1e-8) heading.setFromUnitVectors(FORWARD, step.normalize());
      // Re-aim between frames and arrive on the authoritative hit deadline.
      const remaining = endsAt - previousAt;
      head.lerp(destination, remaining > 0 ? (sampledAt - previousAt) / remaining : 1);
    }
    const position: Transform = (time, point, rotation) => {
      const span = sampledAt - previousAt;
      point.copy(previous).lerp(head, span > 0 ? THREE.MathUtils.clamp((time - previousAt) / span, 0, 1) : 1);
      rotation.copy(heading);
    };
    const travel = endsAt > at && spawn(bullet.travel, at, position, endsAt - at, undefined, undefined, undefined, endsAt);
    if (travel) {
      Object.assign(travel, { signal, density });
      travel.timed = true;
    }
    projectiles.push({ endsAt, position, impact: bullet.impact, track, signal, density });
  }

  function playImpact(skillId: number, now: number, caster: THREE.Object3D, target: HitTarget, signal?: AbortSignal,
    density?: number) {
    if (abort.signal.aborted || signal?.aborted) return;
    if (!manifest) {
      if (loading && waiting.length < 16) waiting.push(() => playImpact(skillId, now, caster, target, signal, density));
      return;
    }
    const binding = manifest.skills[skillId]?.hitEffect;
    if (!binding) return;
    const transform = bindCombatStatusAttachment(binding, sourceLocator(target.root, binding.point), caster, target);
    const impact = transform && spawn(binding.effect, now / 1000, transform);
    if (impact) Object.assign(impact, { signal, density });
  }

  function layerTexture(layer: Layer) {
    const upstream = textures.get(layer.texture)!;
    let template = textureVariants.get(layer);
    if (!template) {
      template = upstream.clone();
      template.center.set(0.5, 0.5);
      const [scaleU, scaleV] = layer.scroll?.scale ?? layer.uvScale;
      template.repeat.set(1 / scaleU, 1 / scaleV);
      if (layer.scroll && !layer.textureClamp) template.wrapS = template.wrapT = THREE.RepeatWrapping;
      template.flipY = !layer.mesh;
      template.needsUpdate = true;
      textureVariants.set(layer, template);
    }
    return template;
  }

  function particleMaterial(layer: Layer) {
    const material = new THREE.MeshBasicMaterial({
      map: layerTexture(layer), side: THREE.DoubleSide, transparent: true,
      forceSinglePass: !layer.mesh || layer.blend === "add",
      depthWrite: false, toneMapped: false, fog: false,
    });
    blend(material, layer.blend);
    if (layer.scroll) {
      const scroll = layer.scroll;
      let overlay = overlayVariants.get(layer);
      if (!overlay) {
        overlay = textures.get(scroll.texture)!.clone();
        overlay.flipY = !layer.mesh;
        if (scroll.overlayClamp === false) overlay.wrapS = overlay.wrapT = THREE.RepeatWrapping;
        overlay.needsUpdate = true;
        overlayVariants.set(layer, overlay);
      }
      const offset = new THREE.Vector2(...(scroll.overlayOffset ?? [0, 0]));
      material.customProgramCacheKey = () => "native-particle-two-textures";
      material.onBeforeCompile = shader => {
        shader.uniforms.particleOverlay = { value: overlay };
        shader.uniforms.particleOverlayOffset = { value: offset };
        shader.vertexShader = `varying vec2 vParticleOverlayUv;\n${shader.vertexShader}`.replace(
          "#include <uv_vertex>", "#include <uv_vertex>\nvParticleOverlayUv = uv;",
        );
        shader.fragmentShader = `
          varying vec2 vParticleOverlayUv;
          uniform sampler2D particleOverlay;
          uniform vec2 particleOverlayOffset;
          ${shader.fragmentShader}
        `.replace("#include <map_fragment>", `
          #include <map_fragment>
          diffuseColor *= texture2D(particleOverlay, vParticleOverlayUv + particleOverlayOffset);
        `);
      };
    }
    return material;
  }

  function warmParticleShaders(layers: Layer[], models: THREE.Object3D,
    compile: (object: THREE.Object3D) => Promise<unknown>) {
    const samples = new THREE.Group();
    const keys = new Set<string>();
    let instanced = false;
    for (const layer of layers) {
      if (!textures.has(layer.texture) || (layer.scroll && !textures.has(layer.scroll.texture))) continue;
      if (isBatched(layer) && sharedBatch(layer)) {
        instanced = true;
        continue;
      }
      const model = layer.mesh ? models.getObjectByName(layer.mesh) : undefined;
      const sides = layer.mesh && layer.blend !== "add" ? [THREE.BackSide, THREE.FrontSide] : [THREE.DoubleSide];
      const add = (mesh?: THREE.Mesh) => {
        for (const side of sides) {
          const key = `${side}/${!!layer.scroll}/${mesh instanceof THREE.SkinnedMesh}/${mesh?.morphTargetInfluences?.length ?? 0}`;
          if (keys.has(key)) continue;
          keys.add(key);
          const material = particleMaterial(layer);
          material.side = side;
          warmedMaterials.push(material);
          const sample = mesh?.clone(false) ?? new THREE.Mesh(plane);
          sample.material = material;
          samples.add(sample);
        }
      };
      if (model) model.traverse(node => { if (node instanceof THREE.Mesh) add(node); });
      else if (!layer.mesh) add();
    }
    // One program draws every batch.
    const sample = instanced ? new THREE.InstancedMesh(plane, [...batches.values()].find(batch => batch)!.mesh.material, 1) : undefined;
    if (sample) samples.add(sample);
    // Keep the material references so the first cast can reuse the compiled programs.
    void compile(samples).catch(() => undefined).finally(() => sample?.dispose());
  }

  function makeParticleMesh(layer: Layer): ParticleMesh {
    const material = particleMaterial(layer);
    const model = layer.mesh && asset?.scene.getObjectByName(layer.mesh);
    const animation = layer.meshAnimation;
    const root = model ? (animation ? cloneSkinnedMesh(model) : model.clone(true)) : new THREE.Mesh(plane, material);
    const clip = animation && asset && THREE.AnimationClip.findByName(asset.animations, animation.clip);
    const mixer = clip ? new THREE.AnimationMixer(root) : undefined;
    if (animation && clip && mixer) {
      const action = mixer.clipAction(clip);
      if (!animation.loop) action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.timeScale = animation.speed;
      action.play();
    }
    if (model) root.traverse(node => {
      if (node instanceof THREE.Mesh) node.material = material;
    });
    group.add(root);
    return { root, material, mixer };
  }

  /** Reads where an effect is. Climbing a skeleton is slow, so an effect that ignores the clock is read once per frame. */
  function sampleRun(run: Running, time: number, position: THREE.Vector3, rotation: THREE.Quaternion) {
    if (run.timed) {
      run.position(time, position, rotation);
      return;
    }
    if (run.sampledFrame !== frame) {
      run.sampledFrame = frame;
      run.position(time, run.sampledPosition, run.sampledRotation);
    }
    position.copy(run.sampledPosition);
    rotation.copy(run.sampledRotation);
  }

  function makeParticle(layer: Layer, index: number, start: number, run: Running, batched: boolean) {
    const angles = layer.rotation.map(random) as Vector;
    const spin = layer.spin.map(random) as Vector;
    const mesh = batched ? undefined : makeParticleMesh(layer);
    const origin = spawnOffset(layer, index).add(new THREE.Vector3(...layer.origin)).add(new THREE.Vector3(...layer.offset));
    const position = new THREE.Vector3();
    const direction = new THREE.Quaternion();
    if (!layer.local) sampleRun(run, start, position, direction);
    const dim = Math.random();
    const width = THREE.MathUtils.lerp(...layer.size[0], dim);
    const height = layer.uniformSize ? width : random(layer.size[1]);
    const dimensions: Vector = [width, height, width];
    let orbit: Particle["orbit"];
    if (layer.revolution) {
      const point = origin.clone().multiplyScalar(SOURCE_UNIT);
      if (!layer.local) point.applyQuaternion(direction).add(position);
      const { center, centerMax } = layer.revolution;
      orbit = { point, center: centerMax ? vectorBetween(center, centerMax) : new THREE.Vector3(...center), elapsed: 0 };
    }
    const particle: Particle = {
      mesh, worldPosition: mesh?.root.position ?? new THREE.Vector3(), rotation: mesh?.root.quaternion ?? new THREE.Quaternion(),
      scale: mesh?.root.scale ?? new THREE.Vector3(), tint: mesh?.material.color ?? new THREE.Color(), opacity: 1,
      origin, position, direction, dimensions, velocity: spawnVelocity(layer), force: new THREE.Vector3(...layer.acceleration),
      angles, spin, start, lifetime: random(layer.lifetime), elapsed: 0,
      orbit, displacement: layer.randomAcceleration && new THREE.Vector3(),
    };
    if (mesh && layer.mode !== "mesh") mesh.root.onBeforeRender = (_renderer, _scene, camera) => {
      const roll = orientBillboard(particle, layer, camera);
      const texture = mesh.material.map!;
      if (layer.uvRotation) texture.rotation = roll;
      if (layer.atlas) {
        billboardUv(particle, layer);
        texture.repeat.set(tile.x, tile.y);
        texture.offset.set(tile.z, tile.w);
      }
      mesh.root.updateMatrixWorld();
    };
    return particle;
  }

  function orientBillboard(particle: Particle, layer: Layer, camera: THREE.Camera) {
    const { rotation, direction, angles, spin, elapsed, worldPosition } = particle;
    if (layer.mode === "point") {
      if (camera.parent) camera.getWorldQuaternion(rotation);
      else rotation.copy(camera.quaternion);
    }
    else {
      const perpendicular = layer.mode === "perpendicular_common" || layer.mode === "perpendicular_self";
      const self = layer.mode === "oriented_self" || layer.mode === "perpendicular_self";
      axisY.set(...layer.normal);
      if (self) {
        velocity.copy(particle.velocity);
        if (!particle.displacement) velocity.addScaledVector(particle.force, elapsed);
        if (velocity.lengthSq() > 1e-8) axisY.copy(velocity);
      }
      axisY.normalize();
      if (!self || !particle.orbit || layer.local) axisY.applyQuaternion(direction);
      if (perpendicular) {
        axisZ.copy(axisY);
        axisY.set(...layer.up).applyQuaternion(direction).normalize();
      } else cameraOffset.setFromMatrixPosition(camera.matrixWorld).sub(worldPosition).normalize();
      axisX.crossVectors(axisY, perpendicular ? axisZ : cameraOffset).normalize();
      if (axisX.lengthSq() < 1e-8) axisX.set(1, 0, 0);
      if (layer.mode === "perpendicular_self") axisY.crossVectors(axisZ, axisX).normalize();
      else axisZ.crossVectors(axisX, axisY).normalize();
      rotation.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
    }
    const roll = radians(angles[2] + spin[2] * elapsed);
    if (!layer.uvRotation && roll) rotation.multiply(rollRotation.setFromAxisAngle(FORWARD, roll));
    return layer.uvRotation ? roll : 0;
  }

  function billboardUv(particle: Particle, layer: Layer) {
    const { uvScale, atlas } = layer;
    if (!atlas || layer.mode === "mesh") {
      tile.set(1 / uvScale[0], 1 / uvScale[1], 0, 0);
      return;
    }
    const { rows, columns, repeat } = atlas;
    const frame = Math.floor(cycle(particle.elapsed / particle.lifetime, repeat) * rows * columns);
    tile.set(1 / (columns * uvScale[0]), 1 / (rows * uvScale[1]),
      (frame % columns + 0.5) / columns - 0.5, 0.5 - (Math.floor(frame / columns) + 0.5) / rows);
  }

  /** The shape of a layer as one geometry, whatever number of parts its model has. */
  function batchGeometry(layer: Layer) {
    if (!layer.mesh) return plane;
    const model = asset?.scene.getObjectByName(layer.mesh);
    if (!model) return;
    model.updateMatrixWorld(true);
    const toModel = model.matrixWorld.clone().invert();
    const parts: THREE.BufferGeometry[] = [];
    let plain = true;
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const { position, uv } = node.geometry.attributes;
      if (node instanceof THREE.SkinnedMesh || node.morphTargetInfluences?.length || !position || !uv) {
        plain = false;
        return;
      }
      const part = new THREE.BufferGeometry().setAttribute("position", position.clone()).setAttribute("uv", uv.clone());
      if (node.geometry.index) part.setIndex(node.geometry.index.clone());
      parts.push(part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toModel, node.matrixWorld)));
    });
    if (!plain || !parts.length) return;
    return parts.length === 1 ? parts[0] : mergeGeometries(parts) ?? undefined;
  }

  function sharedBatch(layer: Layer) {
    if (layerBatches.has(layer)) return layerBatches.get(layer);
    const key = `${layer.texture}/${layer.blend}/${layer.mesh ?? ""}`;
    if (!batches.has(key)) {
      const geometry = batchGeometry(layer);
      let batch: SharedBatch | undefined;
      if (geometry) {
        const material = createCombatBillboardMaterial(layerTexture(layer));
        blend(material, layer.blend);
        batch = createCombatBillboards(geometry, FIRST_BATCH_CAPACITY, material);
        if (geometry !== plane) geometry.dispose();
        group.add(batch.mesh);
      }
      batches.set(key, batch);
    }
    const batch = batches.get(key);
    layerBatches.set(layer, batch);
    return batch;
  }

  function drawBatched(batch: SharedBatch, particles: Particle[], layer: Layer, camera: THREE.Camera) {
    for (const particle of particles) {
      const { worldPosition, rotation, scale, tint, opacity } = particle;
      // A solid model keeps its own axes and shows its whole picture.
      const roll = layer.mode === "mesh" ? 0 : orientBillboard(particle, layer, camera);
      billboardUv(particle, layer);
      batch.add(worldPosition, rotation, scale, tint, opacity, tile, roll);
    }
  }

  function finishBatches(camera: THREE.Camera) {
    batchCenter.setScalar(0);
    let total = 0;
    for (const batch of batches.values()) {
      if (!batch?.count()) continue;
      batchCenter.add(batch.sum);
      total += batch.count();
    }
    if (total) batchCenter.divideScalar(total);
    // One sorting depth for all batches keeps their order steady. Darkening goes just before the glows, from slightly further away.
    axisZ.setFromMatrixPosition(camera.matrixWorld).sub(batchCenter).normalize().multiplyScalar(-0.01).add(batchCenter);
    for (const batch of batches.values()) {
      batch?.finish(batch.mesh.material.blendSrc === THREE.ZeroFactor ? axisZ : batchCenter);
    }
  }

  function advanceMovement(particle: Particle, layer: Layer, elapsed: number) {
    const { displacement, force, velocity, origin } = particle;
    if (!displacement || !layer.randomAcceleration) {
      return castPosition.copy(origin).addScaledVector(velocity, elapsed).addScaledVector(force, elapsed * elapsed * 0.5);
    }
    const [low, high] = layer.randomAcceleration;
    // MovementAffector adds the configured random acceleration to velocity at each step.
    for (let remaining = elapsed - particle.elapsed; remaining > 0;) {
      const step = Math.min(remaining, 1 / 60);
      velocity.x += (force.x + random([low[0], high[0]])) * step;
      velocity.y += (force.y + random([low[1], high[1]])) * step;
      velocity.z += (force.z + random([low[2], high[2]])) * step;
      displacement.addScaledVector(velocity, step);
      remaining -= step;
    }
    return castPosition.copy(origin).add(displacement);
  }

  function advanceOrbit(particle: Particle, run: Running, layer: Layer, elapsed: number) {
    const { orbit } = particle;
    const { revolution } = layer;
    if (!orbit || !revolution) return;
    orbitAxis.set(...revolution.axis).normalize();
    // RevolutionAffector writes direction for the Euler step from the rotated
    // position delta and an independently normalised radial component.
    while (orbit.elapsed < elapsed) {
      const step = Math.min(elapsed - orbit.elapsed, 1 / 60);
      const age = orbit.elapsed + step;
      if (layer.local) orbitCenter.set(0, 0, 0);
      else sampleRun(run, particle.start + age, orbitCenter, orbitRotation);
      orbitCenter.addScaledVector(orbit.center, SOURCE_UNIT);
      radial.copy(orbit.point).sub(orbitCenter);
      const phase = cycle(age / particle.lifetime, revolution.repeat);
      const rate = valueAt(revolution.curve, phase, 1, revolution.rate);
      particle.velocity.copy(orbit.point);
      orbit.point.copy(radial).applyAxisAngle(orbitAxis, radians(revolution.speed) * step).add(orbitCenter)
        .addScaledVector(radial.normalize(), SOURCE_UNIT * rate * step);
      particle.velocity.sub(orbit.point).multiplyScalar(-1 / step);
      orbit.elapsed = age;
    }
    particle.worldPosition.copy(orbit.point);
    if (layer.local) particle.worldPosition.applyQuaternion(particle.direction).add(particle.position);
  }

  function advanceParticle(particle: Particle, run: Running, layer: Layer, now: number) {
    const elapsed = now - particle.start;
    if (elapsed < 0 || elapsed >= particle.lifetime) return false;
    const phase = elapsed / particle.lifetime;
    const { worldPosition, rotation, scale, position, direction, dimensions, angles, spin, mesh } = particle;
    if (layer.local) {
      position.copy(localPosition);
      direction.copy(localRotation);
    }
    if (particle.orbit) advanceOrbit(particle, run, layer, elapsed);
    else worldPosition.copy(advanceMovement(particle, layer, elapsed).multiplyScalar(SOURCE_UNIT)
      .applyQuaternion(direction)).add(position);
    mesh?.mixer?.update(elapsed - particle.elapsed);
    particle.elapsed = elapsed;
    const colorPhase = cycle(phase, layer.colorRepeat);
    const alpha = layer.opacity * valueAt(layer.colors, colorPhase, 4, layer.color[3]);
    particle.opacity = alpha;
    if (mesh) mesh.material.opacity = alpha;
    const premultiply = !layer.nativeAdditive && (layer.blend === "add" || layer.blend === "one one_minus_src_colour");
    particle.tint.setRGB(valueAt(layer.colors, colorPhase, 1, layer.color[0]),
      valueAt(layer.colors, colorPhase, 2, layer.color[1]), valueAt(layer.colors, colorPhase, 3, layer.color[2]),
      THREE.SRGBColorSpace).multiplyScalar(layer.gain * (premultiply ? alpha : 1));
    const scroll = layer.scroll;
    if (scroll && mesh?.material.map) {
      const time = now - run.time;
      mesh.material.map.offset.set(scroll.offset[0] + scroll.speed[0] * time, scroll.offset[1] + scroll.speed[1] * time);
    }
    const scalePhase = cycle(phase, layer.scaleRepeat);
    const width = Math.max(0, dimensions[0] * valueAt(layer.scale, scalePhase, 1, 1) + layer.scaleRate[0] * elapsed) * SOURCE_UNIT;
    const height = Math.max(0, dimensions[1] * valueAt(layer.scale, scalePhase, 2, 1) + layer.scaleRate[1] * elapsed) * SOURCE_UNIT;
    const depth = Math.max(0, dimensions[2] * valueAt(layer.scale, scalePhase, 3, 1) + layer.scaleRate[2] * elapsed) * SOURCE_UNIT;
    scale.set(width, height, layer.mode === "mesh" ? depth : 1);
    if (layer.mode === "mesh") {
      axisRotation.set(radians(angles[0] + spin[0] * elapsed), radians(angles[1] + spin[1] * elapsed),
        radians(angles[2] + spin[2] * elapsed), "YXZ");
      rotation.copy(direction).multiply(castRotation.setFromEuler(axisRotation));
    }
    return true;
  }

  function release({ mesh }: Particle) {
    if (!mesh) return;
    const { root, mixer, material } = mesh;
    root.removeFromParent();
    if (mixer) {
      mixer.stopAllAction().uncacheRoot(root);
      root.traverse(node => {
        if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
      });
    }
    material.dispose();
  }

  function disposeRun(run: Running) {
    for (const { particles } of run.emitters) {
      for (const particle of particles) release(particle);
    }
    for (const beam of run.beams) beam.renderer.dispose();
  }

  function updateMeleeCombo(now: number, caster: THREE.Object3D, skillId: number | undefined, skillVariant: number,
    phase?: ActorComboPhase, signal?: AbortSignal) {
    const source = manifest?.meleeRibbons;
    const action = phase && skillId !== undefined ? source?.actions[skillId]?.[skillVariant] : undefined;
    if (!phase || !action || skillId === undefined) return;
    let combo = meleeCombos.get(caster);
    if (combo?.action !== action) {
      combo?.ribbons.forEach(ribbon => ribbon.dispose());
      const ribbons = (source?.layouts[action] ?? []).flatMap(layout => {
        const texture = textures.get(layout.texture);
        return texture ? [createLightStepRibbons(group, layout, texture)] : [];
      });
      combo = { action, ribbons, frame: meleeFrame };
      meleeCombos.set(caster, combo);
    }
    combo.frame = meleeFrame;
    const key = `${phase.key}:${action}`;
    // The continuous default action can span several attacks without restarting its visual markers.
    if (combo.cueKey !== key || phase.elapsedMs < (combo.elapsedMs ?? 0)) {
      combo.cueKey = key;
      const cue = combo.cue = { caster };
      const skill = manifest?.skills[skillId];
      const actions = skill && casterActions(skillId, caster, skill);
      const variant = actions?.variants?.[skillVariant] ?? actions;
      const startsAt = (now - phase.elapsedMs) / 1000;
      for (const binding of variant?.release ?? []) scheduleBinding(binding, startsAt + binding.at, caster, undefined, cue, undefined, signal);
    }
    combo.elapsedMs = phase.elapsedMs;
    for (const ribbon of combo.ribbons) ribbon.update(now, caster, { ...phase, action });
  }

  function update(nowMs: number, camera: THREE.Camera, activeCast?: number, additionalCasts?: readonly EffectKey[]) {
    const now = nowMs / 1000;
    frame++;
    for (const [caster, combo] of meleeCombos) {
      if (combo.frame === meleeFrame) continue;
      combo.ribbons.forEach(ribbon => ribbon.dispose());
      meleeCombos.delete(caster);
    }
    meleeFrame++;
    const ended = (id: EffectKey | undefined) => id !== undefined && id !== activeCast && !additionalCasts?.includes(id);
    for (let index = cues.length - 1; index >= 0; index--) {
      const cue = cues[index];
      const cancelled = cue.signal?.aborted || ended(cue.castId) || (cue.melee && meleeCombos.get(cue.melee.caster)?.cue !== cue.melee);
      if (cancelled || now >= cue.at) {
        cues.splice(index, 1);
        if (!cancelled) cue.play();
      }
    }
    for (let index = projectiles.length - 1; index >= 0; index--) {
      const projectile = projectiles[index];
      if (projectile.signal?.aborted) {
        projectiles.splice(index, 1);
        continue;
      }
      projectile.track?.(now);
      const end = projectile.endsAt;
      if (now < end) continue;
      const impact = spawn(projectile.impact, end, (_, pos, rot) => projectile.position(end, pos, rot));
      if (impact) Object.assign(impact, { signal: projectile.signal, density: projectile.density });
      projectiles.splice(index, 1);
    }
    for (let index = running.length - 1; index >= 0; index--) {
      const current = running[index];
      const statusId = current.statusInstanceId;
      const activeStatus = typeof statusId === "number" ? activeStatuses.get(statusId)
        : statusId !== undefined ? activePeerStatuses.get(statusId) : undefined;
      if (ended(current.castId) || current.signal?.aborted ||
          (current.cutoffAt !== undefined && now >= current.cutoffAt) ||
          (statusId !== undefined && activeStatus?.persistent !== current)) {
        disposeRun(current);
        running.splice(index, 1);
        continue;
      }
      let pending = false;
      let sampledLocal = false;
      for (const { source, renderer, endpoint } of current.beams) {
        const age = now - current.time - source.at;
        sampleRun(current, now, beamStart, beamOrientation);
        beamStart.add(scratch.set(...source.offset).multiplyScalar(SOURCE_UNIT).applyQuaternion(beamOrientation));
        endpoint(now, beamEnd, beamOrientation);
        renderer.update(age, beamStart, beamEnd);
        if (age < (source.limit || Infinity)) pending = true;
      }
      for (const emitter of current.emitters) {
        const layer = emitter.source;
        const start = current.time + layer.at;
        const density = layerDensity(layer, current.density);
        const rate = layer.rate * density;
        const duration = Math.min(current.duration || Infinity, layer.emission || Infinity, layer.limit || Infinity);
        const bounded = Number.isFinite(duration) || current.duration === Infinity ||
          current.castId !== undefined || current.statusInstanceId !== undefined
          ? duration : layer.lifetime[1];
        const emission = Math.min(bounded, now - start);
        const due = Math.max(0, Math.floor(rate * emission));
        // Skip emissions that have already expired, even when the emitter stopped before this frame.
        const begin = Math.max(emitter.index, Math.floor(rate * (now - start - layer.lifetime[1])));
        const particles = emitter.particles;
        if (layer.local && !sampledLocal && (particles.length > 0 || due > begin)) {
          sampleRun(current, now, localPosition, localRotation);
          sampledLocal = true;
        }
        let alive = 0;
        for (const particle of particles) {
          if (advanceParticle(particle, current, layer, now)) particles[alive++] = particle;
          else release(particle);
        }
        particles.length = alive;
        const spawnUntil = Math.min(due, begin + Math.max(0, Math.ceil(layer.quota * density) - alive));
        if (!emitter.batch && spawnUntil > begin && isBatched(layer)) emitter.batch = sharedBatch(layer);
        for (let emitted = begin; emitted < spawnUntil; emitted++) {
          const particle = makeParticle(layer, emitted, start + (emitted + 1) / rate, current, !!emitter.batch);
          if (advanceParticle(particle, current, layer, now)) emitter.particles.push(particle);
          else release(particle);
        }
        if (emitter.batch) drawBatched(emitter.batch, particles, layer, camera);
        emitter.index = due;
        if (now <= start + bounded + layer.lifetime[1] || emitter.particles.length) pending = true;
      }
      if (!pending) {
        disposeRun(current);
        running.splice(index, 1);
      }
    }
    finishBatches(camera);
  }

  void load().catch(() => undefined).finally(() => {
    loading = false;
    waiting.length = 0;
  });
  return {
    ready: () => !!manifest,
    play, playImpact, syncStatuses, syncPeerStatuses, syncOutfitGems, updateMeleeCombo, update,
    dispose() {
      abort.abort();
      outfitGemRuns?.abort();
      waiting.length = projectiles.length = cues.length = 0;
      activeStatuses.clear();
      activePeerStatuses.clear();
      for (const combo of meleeCombos.values()) combo.ribbons.forEach(ribbon => ribbon.dispose());
      meleeCombos.clear();
      running.forEach(disposeRun);
      running.length = 0;
      for (const batch of batches.values()) batch?.dispose();
      batches.clear();
      layerBatches.clear();
      for (const material of warmedMaterials) material.dispose();
      warmedMaterials.length = 0;
      group.removeFromParent();
      plane.dispose();
      for (const texture of textureVariants.values()) texture.dispose();
      for (const texture of overlayVariants.values()) texture.dispose();
      for (const texture of textures.values()) disposeTexture(texture);
      if (asset) disposeModel(asset);
    },
  };
}
