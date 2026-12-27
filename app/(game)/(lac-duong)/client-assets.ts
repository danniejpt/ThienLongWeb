import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { SongshanSpawn, SongshanSpawnPoint } from "@/lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type Gender, type LuoyangAppearance } from "@/lib/luoyang-character";
import { applyHairColor, type ActionSourcePose } from "./character-model";
import type { LightStepRibbonConfig } from "./light-step-ribbons";
import type { CityBounds, Grid, GridFile, MapPoint } from "./navigation";
import { CLIENT_ASSET_ROOT, GAME_MAPS, type GameMapId } from "./game-maps";
import { applyNativeSurfaceLighting, createOutfitFlowLight } from "./outfit-flow-light";
import { closeImage, isBorrowed, moveLease, takeLease, type ModelStore } from "./shared-models";


export type CityLayout = {
  bounds: CityBounds;
  spawn: MapPoint;
  heading?: number;
  groundY?: number;
  fog?: { color: [number, number, number]; near: number; far: number };
  colliders?: CityBounds[];
  navigation?: GridFile;
  heightfield?: GridFile;
};

type Offset = [number, number, number];
type MountRiderMotion = {
  anchor: Offset;
  idle: THREE.AnimationClip;
  run: THREE.AnimationClip;
  relax?: THREE.AnimationClip;
};
type ActorMetadata = {
  name?: string;
  gender?: Gender;
  actionSourcePose?: ActionSourcePose;
  headingOffset?: number;
  groundOffset?: number;
  scale?: number;
  idle?: string;
  relax?: string;
  relaxEffect?: { at: number };
  walk?: string;
  run?: string;
  jump?: string;
  moveJump?: string;
  rideIdle?: string;
  rideRun?: string;
  rideId?: number;
  riderWeapon?: "shown" | "stowed";
  riderPose?: "ride" | "rideWing";
  auraLight?: { color: number; intensity: number; range: number };
  nightLightColor?: string;
  rideAnchor?: Offset;
  seat?: Offset;
  seatBone?: string;
  seatOffset?: Offset;
  riderPack?: boolean;
  riderMotion?: MountRiderMotion;
  frustumCulled?: boolean;
  clientMaterials?: { faceEmission?: { rgb: Offset } };
};

type FemaleRideMotion = {
  standing: readonly [string, string];
  relax: readonly [string, string];
  showWeapon: boolean;
};

export type FemaleRiderActions = {
  clips: THREE.AnimationClip[];
  summon: string;
  mounts: Readonly<Record<number, FemaleRideMotion>>;
};

export type ActorResource = {
  model: GLTF;
  info: ActorMetadata;
  actionClips?: THREE.AnimationClip[];
  femaleRiderActions?: FemaleRiderActions;
  diggingClip?: THREE.AnimationClip;
  diggingTool?: HoaDangDiggingTool;
  stealthClips?: THREE.AnimationClip[];
  combatIdleClips?: THREE.AnimationClip[];
  skillActionGroups?: Readonly<Record<string, readonly (string | null)[]>>;
  hideWeaponGroups?: readonly string[];
};
export type LightStepAsset = {
  clips: Record<number, readonly [string, string, string]>;
  reverse?: readonly [string, string, string];
  durations: ReadonlyMap<string, number>;
  ribbons?: { config: LightStepRibbonConfig; texture: THREE.Texture };
};
export type SongshanModelInfo = {
  url: string;
  height: number;
  sourceBaseY: number;
  scale?: number;
  clips: Partial<Record<"idle" | "walk" | "run" | "windup" | "attack" | "leap" | "hit" | "death", string>>;
};
export type SongshanManifest = {
  models: Record<string, SongshanModelInfo>;
  placements: SongshanSpawn[];
  eliteCandidates: Record<string, SongshanSpawnPoint[]>;
};
export type HoaDangDiggingTool = {
  scene: THREE.Group;
  handLocators: Record<Gender, { bone: string; translation: Offset; rotation: [number, number, number, number] }>;
};
export type HoaDangDiggingAsset = {
  clips: Partial<Record<Gender, THREE.AnimationClip>>;
  tool?: HoaDangDiggingTool;
};
export type ClientAssets = {
  mapId: GameMapId;
  layout: CityLayout;
  city: THREE.Group;
  avatar: ActorResource;
  navigation?: Grid<Uint8Array>;
  heightfield?: Grid<Float32Array>;
  lightStep?: LightStepAsset;
  songshan?: SongshanManifest;
  hoaDangDigging?: HoaDangDiggingAsset;
};

const PREFIX = CLIENT_ASSET_ROOT;
const SONGSHAN_MODEL_PATH = /^\/assets\/lac-duong-local\/songshan\/mob-\d+\.glb$/;
export const mapX = (bounds: CityBounds, x: number) => (x - bounds.minX) / (bounds.maxX - bounds.minX) * 100;
export const mapZ = (bounds: CityBounds, z: number) => (z - bounds.minZ) / (bounds.maxZ - bounds.minZ) * 100;

function validBounds(bounds?: CityBounds): bounds is CityBounds {
  return !!bounds && [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(Number.isFinite)
    && bounds.maxX > bounds.minX && bounds.maxZ > bounds.minZ;
}

function validPosition(position: MapPoint | undefined, bounds: CityBounds) {
  return !!position && position.x > bounds.minX && position.x < bounds.maxX
    && position.z > bounds.minZ && position.z < bounds.maxZ;
}

async function getFile(file: string, signal: AbortSignal) {
  const response = await fetch(PREFIX + file, { signal });
  if (!response.ok) throw new Error("Thiếu tài nguyên local " + file);
  return response;
}

async function loadSongshanManifest(signal: AbortSignal): Promise<SongshanManifest> {
  const response = await getFile("songshan/mobs.json", signal);
  const data = await response.json() as SongshanManifest;
  signal.throwIfAborted();
  if (!data?.models || !Array.isArray(data.placements) || !data.eliteCandidates) {
    throw new Error("Dữ liệu quái Tung Sơn không hợp lệ.");
  }
  const placements = data.placements.filter(spot => spot && typeof spot.id === "string"
    && SONGSHAN_MODEL_PATH.test(data.models[spot.modelId]?.url ?? "") && spot.maxHp > 0
    && [spot.x, spot.z, spot.heading, spot.attackMs, spot.attackCooldownMs].every(Number.isFinite));
  return { ...data, placements };
}

export function disposeScene(root: THREE.Object3D, extraTextures: THREE.Texture[] = []) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set(extraTextures);
  const skeletons = new Set<THREE.Skeleton>();
  const leases: (() => void)[] = [];
  root.traverse(object => {
    const lease = takeLease(object);
    if (lease) leases.push(lease);
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
    if (object instanceof THREE.Mesh) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  geometries.forEach(item => { if (!isBorrowed(item)) item.dispose(); });
  materials.forEach(item => item.dispose());
  skeletons.forEach(item => item.dispose());
  textures.forEach(item => {
    if (isBorrowed(item)) return;
    item.dispose();
    closeImage(item);
  });
  leases.forEach(release => release());
}

export function disposeClientAssets({ city, avatar, lightStep, hoaDangDigging }: ClientAssets) {
  const disposable = new THREE.Group().add(city, avatar.model.scene);
  if (hoaDangDigging?.tool) disposable.add(hoaDangDigging.tool.scene);
  disposeScene(disposable, lightStep?.ribbons ? [lightStep.ribbons.texture] : []);
}

export async function prepareModelTextures(renderer: THREE.WebGLRenderer, model: THREE.Object3D, signal: AbortSignal,
  extra?: Iterable<THREE.Texture>, imagesPerFrame = 1) {
  const textures = new Set<THREE.Texture>(extra);
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Sprite)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  const byImage = new Map<THREE.Texture["source"], THREE.Texture[]>();
  for (const texture of textures) {
    const image = byImage.get(texture.source);
    if (image) image.push(texture);
    else byImage.set(texture.source, [texture]);
  }
  // Spread image uploads across frames. UV variants share the image and usually the GPU allocation.
  const images = byImage.values();
  let image = images.next();
  while (!image.done) {
    if (signal.aborted) return;
    await new Promise<void>(resolve => {
      const frame = requestAnimationFrame(finish);
      signal.addEventListener("abort", cancel, { once: true });
      function finish() {
        signal.removeEventListener("abort", cancel);
        resolve();
      }
      function cancel() {
        cancelAnimationFrame(frame);
        finish();
      }
    });
    if (signal.aborted || renderer.getContext().isContextLost()) return;
    const deadline = performance.now() + 4;
    let uploaded = 0;
    do {
      for (const texture of image.value) renderer.initTexture(texture);
      image = images.next();
      uploaded += 1;
    } while (!image.done && uploaded < imagesPerFrame && performance.now() < deadline);
  }
}

async function decodeModel(buffer: ArrayBuffer, signal: AbortSignal, loader = new GLTFLoader()) {
  signal.throwIfAborted();
  const model = await loader.parseAsync(buffer, PREFIX);
  if (signal.aborted) {
    disposeScene(model.scene);
    signal.throwIfAborted();
  }
  return model;
}

async function loadModel(file: string, signal: AbortSignal, models?: ModelStore) {
  if (models) return models.load(PREFIX + file, signal);
  const buffer = await (await getFile(file, signal)).arrayBuffer();
  return decodeModel(buffer, signal);
}

/** With a model store, players in the same clothes share one copy of the files. */
export async function loadActorResource(name: string, signal: AbortSignal, loader?: GLTFLoader, models?: ModelStore): Promise<ActorResource> {
  if (models) {
    const info = await models.json<ActorMetadata>(PREFIX + name + ".json");
    return { model: await models.load(PREFIX + name + ".glb", signal), info };
  }
  const [info, buffer] = await Promise.all([
    getFile(name + ".json", signal).then(response => response.json() as Promise<ActorMetadata>),
    getFile(name + ".glb", signal).then(response => response.arrayBuffer()),
  ]);
  return { model: await decodeModel(buffer, signal, loader), info };
}

type AnimationPack = Pick<GLTF, "animations" | "asset">;
const animationPacks = new Map<string, AnimationPack>();

async function loadAnimationPack(file: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const cached = animationPacks.get(file);
  if (cached) return cached;
  const { animations, asset } = await loadModel(file, signal);
  const pack = { animations, asset };
  // These packs contain authored tracks and metadata. Their source scenes and parsers are map-independent.
  animationPacks.set(file, pack);
  return pack;
}

export async function loadMountResource(asset: string, gender: Gender | undefined, signal: AbortSignal, models?: ModelStore): Promise<ActorResource> {
  const resource = await loadActorResource(asset, signal, undefined, models);
  if (!resource.info.riderPack) return resource;
  try {
    const { animations, asset: { extras } } = await loadAnimationPack(`${asset}-rider-${gender ?? "male"}.glb`, signal);
    signal.throwIfAborted();
    const anchor = extras?.rideAnchor as Offset | undefined;
    const idle = THREE.AnimationClip.findByName(animations, "rideIdle");
    const run = THREE.AnimationClip.findByName(animations, "rideRun");
    if (!anchor || anchor.length !== 3 || !anchor.every(Number.isFinite) || !idle || !run) {
      throw new Error("Thiếu hoạt ảnh người cưỡi của " + asset);
    }
    resource.info.riderMotion = {
      anchor, idle, run, relax: THREE.AnimationClip.findByName(animations, "rideRelax") ?? undefined,
    };
    return resource;
  } catch (error) {
    disposeScene(resource.model.scene);
    throw error;
  }
}

type PartKind = "face" | "hair";
type RolePartSource = { id: number; source: THREE.Group };
type RolePart = RolePartSource & { attachment: THREE.Group };
type FaceSurface = {
  material: THREE.MeshStandardMaterial;
  emissive: THREE.Color;
  emissiveMap: THREE.Texture | null;
  restoreLighting?: () => void;
};
type RoleBody = {
  gender: Gender;
  anchor: THREE.Object3D;
  skin: THREE.SkinnedMesh;
  starterMeshes: THREE.SkinnedMesh[];
  faceSurfaces: FaceSurface[];
  parts: Partial<Record<PartKind, RolePart>>;
};
const roleBodies = new WeakMap<THREE.Object3D, RoleBody>();
const partKinds = ["face", "hair"] as const;

function getFaceSurfaces(face?: THREE.Object3D) {
  const surfaces = new Map<THREE.MeshStandardMaterial, FaceSurface>();
  face?.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshStandardMaterial && material.map && !surfaces.has(material)) {
        surfaces.set(material, { material, emissive: material.emissive.clone(), emissiveMap: material.emissiveMap });
      }
    }
  });
  return [...surfaces.values()];
}

/** Call this before any weapon is attached. A weapon may bring a skeleton of its own, which must not be taken for the body's. */
export function registerRoleBody(root: THREE.Object3D, gender: Gender): RoleBody {
  const anchor = root.getObjectByName("Starter");
  const starterMeshes: THREE.SkinnedMesh[] = [];
  for (const child of anchor?.children ?? []) {
    if (/^(face|hair)-\d+$/.test(child.name)) continue;
    child.traverse(object => {
      if (object instanceof THREE.SkinnedMesh) starterMeshes.push(object);
    });
  }
  const skin = starterMeshes[0];
  if (!anchor || !skin) throw new Error("Thiếu bộ xương nhân vật.");
  const face = anchor.children.find(child => /^face-\d+$/.test(child.name));
  const body = { gender, anchor, skin, starterMeshes, faceSurfaces: getFaceSurfaces(face), parts: {} };
  roleBodies.set(root, body);
  return body;
}

function bindRoleMeshes(body: RoleBody, source: THREE.Group, name: string, includeMesh?: (mesh: THREE.Mesh) => boolean) {
  const attachment = new THREE.Group();
  attachment.name = name;
  source.traverse(object => {
    if (!(object instanceof THREE.Mesh) || (includeMesh && !includeMesh(object))) return;
    if (!object.geometry.hasAttribute("skinIndex") || !object.geometry.hasAttribute("skinWeight")) {
      throw new Error("Thiếu trọng số xương của " + name);
    }
    const piece = new THREE.SkinnedMesh(object.geometry, object.material);
    piece.userData.tintHair = object.userData.tintHair === true || object.parent?.userData.tintHair === true;
    piece.bind(body.skin.skeleton, body.skin.bindMatrix);
    attachment.add(piece);
  });
  if (!attachment.children.length) throw new Error("Thiếu mô hình trong " + name);
  return attachment;
}

async function loadRolePartSource(gender: Gender, kind: PartKind, id: number, signal: AbortSignal, models?: ModelStore): Promise<RolePartSource> {
  const { scene: source } = await loadModel(`onboarding/parts/${gender}/${kind}-${id}.glb`, signal, models);
  return { id, source };
}

function bindRolePart(body: RoleBody, kind: PartKind, part: RolePartSource): RolePart {
  return { ...part, attachment: bindRoleMeshes(body, part.source, `${kind}-${part.id}`) };
}

async function loadRolePart(body: RoleBody, kind: PartKind, id: number, signal: AbortSignal): Promise<RolePart> {
  const part = await loadRolePartSource(body.gender, kind, id, signal);
  try {
    signal.throwIfAborted();
    return bindRolePart(body, kind, part);
  } catch (error) {
    disposeScene(part.source);
    throw error;
  }
}

function replaceRolePart(body: RoleBody, kind: PartKind, part: RolePart) {
  const previous = body.parts[kind];
  if (previous) {
    previous.attachment.removeFromParent();
    // Dispose only the detached part's geometry and textures. Its bones belong to the body.
    disposeScene(previous.source);
  }
  body.anchor.add(part.attachment);
  body.parts[kind] = part;
  if (kind === "face") body.faceSurfaces = getFaceSurfaces(part.attachment);
}

export async function loadPlayerOutfit(root: THREE.Object3D, asset: string, signal: AbortSignal, models?: ModelStore) {
  const { model, info } = await loadActorResource(asset, signal, undefined, models);
  try {
    signal.throwIfAborted();
    if (!info.gender || model.animations.length) throw new Error("Tài nguyên ngoại trang không phù hợp: " + asset);
    const body = roleBodies.get(root) ?? registerRoleBody(root, info.gender);
    if (body.gender !== info.gender) throw new Error("Ngoại trang sai giới tính.");
    const outfit = bindRoleMeshes(body, model.scene, asset.split("/").at(-1) ?? asset, mesh => {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      return materials.every(material => !/^[MW]_(?:face|hair\d*)_/i.test(material.name));
    });
    if (info.frustumCulled === false) {
      outfit.traverse(object => { if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false; });
    }
    const flowLight = createOutfitFlowLight(model, outfit, !!info.clientMaterials);
    const faceEmission = info.clientMaterials?.faceEmission?.rgb;
    let faceLit = false;
    let faceSurfaces = body.faceSurfaces;
    function setFaceLighting(enabled: boolean) {
      if (!faceEmission || (faceLit === enabled && faceSurfaces === body.faceSurfaces)) return;
      faceLit = enabled;
      faceSurfaces = body.faceSurfaces;
      for (const surface of faceSurfaces) {
        const { material, emissive, emissiveMap } = surface;
        if (enabled) {
          material.emissive.setRGB(emissive.r + faceEmission[0], emissive.g + faceEmission[1], emissive.b + faceEmission[2]);
          material.emissiveMap = emissiveMap ?? material.map;
          surface.restoreLighting ??= applyNativeSurfaceLighting(material);
        } else if (surface.restoreLighting) {
          material.emissive.copy(emissive);
          material.emissiveMap = emissiveMap;
          surface.restoreLighting();
          surface.restoreLighting = undefined;
        }
      }
    }
    return {
      root: outfit,
      flowLight,
      setFaceLighting,
      attach() {
        body.anchor.add(outfit);
        for (const piece of body.starterMeshes) piece.visible = false;
        setFaceLighting(true);
      },
      dispose() {
        if (outfit.parent) {
          setFaceLighting(false);
          outfit.removeFromParent();
          for (const piece of body.starterMeshes) piece.visible = true;
        }
        flowLight?.dispose();
        // The outfit borrows the player's skeleton. Dispose only its own meshes and textures.
        disposeScene(model.scene);
      },
    };
  } catch (error) {
    disposeScene(model.scene);
    throw error;
  }
}

export async function updatePlayerAppearance(root: THREE.Object3D, appearance: LuoyangAppearance, signal: AbortSignal) {
  const body = roleBodies.get(root);
  if (!body || body.gender !== appearance.gender) return;
  const replacements = await Promise.allSettled(partKinds.map(async kind => {
    const id = kind === "face" ? appearance.faceId : appearance.hairId;
    return body.parts[kind]?.id === id ? undefined : loadRolePart(body, kind, id, signal);
  }));
  const failure = replacements.find(result => result.status === "rejected");

  if (signal.aborted || failure) {
    for (const result of replacements) {
      if (result.status === "fulfilled" && result.value) disposeScene(result.value.source);
    }
    signal.throwIfAborted();
    throw failure?.reason;
  }

  for (const [index, result] of replacements.entries()) {
    if (result.status !== "fulfilled" || !result.value) continue;
    replaceRolePart(body, partKinds[index], result.value);
  }
  if (body.parts.hair) applyHairColor(body.parts.hair.attachment, appearance.hairColor);
}

async function optionalActionModel(file: string, signal: AbortSignal) {
  const response = await fetch(PREFIX + file, { signal });
  if (!response.ok) return undefined;
  return decodeModel(await response.arrayBuffer(), signal);
}

async function loadFemaleRiderActions(signal: AbortSignal): Promise<FemaleRiderActions | undefined> {
  const pack = await loadAnimationPack("shop-appearance/female-rider-actions.glb", signal);
  const actions = pack.asset.extras?.riderActions as Omit<FemaleRiderActions, "clips"> | undefined;
  if (actions) return { ...actions, clips: pack.animations };
}

export async function loadPlayerStealthClips(signal: AbortSignal, gender: Gender) {
  return (await loadAnimationPack(`player-stealth-${gender}.glb`, signal)).animations;
}

async function loadHoaDangDigging(signal: AbortSignal): Promise<HoaDangDiggingAsset> {
  async function loadClip(gender: Gender) {
    const pack = await loadAnimationPack(`hoa-dang/digging-${gender}.glb`, signal).catch(() => undefined);
    return pack?.animations.find(clip => clip.name === "hoaDangDig");
  }
  const [male, female, tool] = await Promise.all([
    loadClip("male"), loadClip("female"), optionalActionModel("hoa-dang/digging-tool.glb", signal).catch(() => undefined),
  ]);
  const handLocators = tool?.asset.extras?.handLocators as HoaDangDiggingTool["handLocators"] | undefined;
  if (tool && !handLocators) disposeScene(tool.scene);
  return { clips: { male, female }, tool: tool && handLocators ? { scene: tool.scene, handLocators } : undefined };
}

export async function loadPlayerResource(signal: AbortSignal, appearance: LuoyangAppearance = defaultLuoyangAppearance("male"),
  includeCombatStance = false, models?: ModelStore): Promise<ActorResource> {
  const { gender } = appearance;
  const [resource, face, hair, stance] = await Promise.allSettled([
    loadActorResource("onboarding/body-" + gender, signal, undefined, models),
    loadRolePartSource(gender, "face", appearance.faceId, signal, models),
    loadRolePartSource(gender, "hair", appearance.hairId, signal, models),
    includeCombatStance ? loadAnimationPack(`player-combat-stance-${gender}.glb`, signal) : undefined,
  ]);
  try {
    signal.throwIfAborted();
    if (resource.status === "rejected") throw resource.reason;
    if (face.status === "rejected") throw face.reason;
    if (hair.status === "rejected") throw hair.reason;
    const body = registerRoleBody(resource.value.model.scene, gender);
    const facePart = bindRolePart(body, "face", face.value);
    replaceRolePart(body, "face", facePart);
    const hairPart = bindRolePart(body, "hair", hair.value);
    replaceRolePart(body, "hair", hairPart);
    // The attached meshes outlive the scenes they came from.
    if (models) for (const { source, attachment } of [facePart, hairPart]) moveLease(source, attachment);
    applyHairColor(hairPart.attachment, appearance.hairColor);
    resource.value.combatIdleClips = stance.status === "fulfilled" ? stance.value?.animations : undefined;
    return resource.value;
  } catch (error) {
    const disposable = new THREE.Group();
    if (resource.status === "fulfilled") disposable.add(resource.value.model.scene);
    if (face.status === "fulfilled") disposable.add(face.value.source);
    if (hair.status === "fulfilled") disposable.add(hair.value.source);
    disposeScene(disposable);
    throw error;
  }
}

export async function loadClientAssets(
  requestSignal: AbortSignal, mapId: GameMapId = "luoyang", appearance?: LuoyangAppearance, mobile = false,
): Promise<ClientAssets> {
  const map = GAME_MAPS[mapId];
  const badLayout = new AbortController();
  const signal = AbortSignal.any([requestSignal, badLayout.signal]);
  const mapLayout = getFile(map.layout, signal).then(async response => {
    const layout: CityLayout = await response.json();
    if (!validBounds(layout.bounds) || !validPosition(layout.spawn, layout.bounds)
      || layout.colliders?.some(bounds => !validBounds(bounds))) {
      throw new Error(`Tọa độ tài nguyên ${map.name} chưa hợp lệ.`);
    }
    return layout;
  }).catch(error => {
    badLayout.abort(error);
    throw error;
  });

  async function lightStepModel() {
    const model = await optionalActionModel("player-light-step.glb", signal);
    if (!model) return undefined;
    let texture: THREE.Texture | undefined;
    try {
      const extras = model.asset.extras as {
        skills?: LightStepAsset["clips"]; reverse?: LightStepAsset["reverse"]; lightStepRibbons?: LightStepRibbonConfig;
      } | undefined;
      const config = extras?.lightStepRibbons;
      if (config) texture = await model.parser.getDependency("texture", config.texture);
      signal.throwIfAborted();
      if (texture) texture.colorSpace = THREE.NoColorSpace;
      return { animations: model.animations, presentation: {
        clips: extras?.skills ?? {},
        reverse: extras?.reverse,
        durations: new Map(model.animations.map(clip => [clip.name, Math.round(clip.duration * 1_000)])),
        ...(config && texture ? { ribbons: { config, texture } } : {}),
      } satisfies LightStepAsset };
    } catch (error) {
      disposeScene(model.scene, texture ? [texture] : []);
      throw error;
    }
  }

  async function grid<T extends Uint8Array | Float32Array>(
    file: GridFile | undefined, filename: string, type: { BYTES_PER_ELEMENT: number; new(buffer: ArrayBuffer): T },
  ): Promise<Grid<T> | undefined> {
    if (!file) return undefined;
    if (file.url !== PREFIX + filename || !Number.isInteger(file.rows) || !Number.isInteger(file.columns)
      || file.rows < 2 || file.columns < 2 || !Number.isFinite(file.cellSize) || file.cellSize <= 0
      || !Number.isFinite(file.minX) || !Number.isFinite(file.minZ)) {
      throw new Error(`Lưới dữ liệu ${map.name} chưa hợp lệ.`);
    }
    const buffer = await (await getFile(filename, signal)).arrayBuffer();
    if (buffer.byteLength !== file.columns * file.rows * type.BYTES_PER_ELEMENT) {
      throw new Error(`Lưới dữ liệu ${map.name} bị thiếu.`);
    }
    return { ...file, cells: new type(buffer) };
  }

  const results = await Promise.allSettled([
    // Keep only the map scene so GLTFLoader's source buffers and parser cache can be collected.
    loadModel(mobile ? map.mobileModel : map.model, signal).then(loaded => loaded.scene),
    mapLayout,
    loadPlayerResource(signal, appearance, true),
    mapLayout.then(layout => grid(layout.navigation, map.nav, Uint8Array)),
    mapLayout.then(layout => grid(layout.heightfield, map.height, Float32Array)),
    lightStepModel(),
    loadAnimationPack("player-skill-actions.glb", signal),
    loadPlayerStealthClips(signal, appearance?.gender ?? "male"),
    loadAnimationPack("shop-appearance/rider-actions.glb", signal),
    loadAnimationPack("relive/player-fall.glb", signal),
    mapId === "songshan" ? loadSongshanManifest(signal) : undefined,
    mapId === "luoyang" ? loadHoaDangDigging(signal) : undefined,
    loadFemaleRiderActions(signal),
  ]);
  const [city, layout, avatar, navigation, heightfield, lightStep, skillActions, stealth, riderActions, fall, songshan, digging, femaleRiders] = results;
  if (signal.aborted || city.status === "rejected" || layout.status === "rejected" || avatar.status === "rejected" || navigation.status === "rejected"
    || heightfield.status === "rejected" || fall.status === "rejected" || songshan.status === "rejected") {
    const disposable = new THREE.Group();
    if (city.status === "fulfilled") disposable.add(city.value);
    if (avatar.status === "fulfilled") disposable.add(avatar.value.model.scene);
    if (digging.status === "fulfilled" && digging.value?.tool) disposable.add(digging.value.tool.scene);
    const ribbon = lightStep.status === "fulfilled" ? lightStep.value?.presentation.ribbons : undefined;
    disposeScene(disposable, ribbon ? [ribbon.texture] : []);
    requestSignal.throwIfAborted();
    if (layout.status === "rejected") throw layout.reason;
    throw new Error(`Chưa tải được đủ tài nguyên gốc của ${map.name}.`, {
      cause: results.find(result => result.status === "rejected")?.reason,
    });
  }
  const lightStepData = lightStep.status === "fulfilled" ? lightStep.value : undefined;
  const riders = riderActions.status === "fulfilled" ? riderActions.value.animations : [];
  const actionClips = [...fall.value.animations, ...riders, ...(lightStepData?.animations ?? []),
    ...(skillActions.status === "fulfilled" ? skillActions.value.animations : [])];
  const skillActionGroups: ActorResource["skillActionGroups"] = skillActions.status === "fulfilled"
    ? skillActions.value.asset.extras?.actionGroups : undefined;
  const hideWeaponGroups: ActorResource["hideWeaponGroups"] = skillActions.status === "fulfilled"
    ? skillActions.value.asset.extras?.hideWeaponGroups : undefined;
  return {
    mapId, layout: layout.value, city: city.value, avatar: { ...avatar.value, actionClips, skillActionGroups, hideWeaponGroups,
      femaleRiderActions: femaleRiders.status === "fulfilled" ? femaleRiders.value : undefined,
      stealthClips: stealth.status === "fulfilled" ? stealth.value : undefined },
    navigation: navigation.value, heightfield: heightfield.value, lightStep: lightStepData?.presentation, songshan: songshan.value,
    hoaDangDigging: digging.status === "fulfilled" ? digging.value : undefined,
  };
}
