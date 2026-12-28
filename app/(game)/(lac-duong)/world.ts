import * as THREE from "three";
import { CHARACTER_LEVEL } from "./equipment-state";
import { createActor, hoaDangDiggingPose, hoaDangPlacePose, releaseElapsed, type ActorPoseSample } from "./actor";
import { autoAttackOptions, nearbyAutoTargets, shouldCheckAuto, type AutoRongVietSettings } from "./auto-rong-viet";
import { BLIND_WALK_SPEED_MULTIPLIER, createBlindWalk } from "./blind-walk";
import { createCameraOcclusion } from "./camera-clearance";
import { canTraverseChallenge, isChallengePosition } from "./challenge-area";
import { playerJoint } from "./character-model";
import { createCityNpcs } from "./city-npcs";
import { prepareCityVisibility } from "./city-visibility";
import { prepareMapInstanceVisibility } from "./map-instance-visibility";
import { createMapPickingTargets } from "./map-picking";
import { createSelfPicker } from "./combat-picking";
import type { ChatSpeechFrame } from "./chat-speech";
import { BACH_LAM_HY_ID } from "@/lib/lac-duong-combat/bach-lam-hy";
import { PET_SUMMON_SKILL } from "@/lib/lac-duong-combat/basic-skills";
import { canStartSkill, skillReach, combatAllowsBlindWalk, combatDisorientation, combatIsStealthed, combatStanceActive,
  combatStatsFor, isHostileTarget } from "@/lib/lac-duong-combat/engine";
import { HIDDEN_WEAPON_NPC_ID } from "@/lib/lac-duong-combat/hidden-weapon";
import { DEFAULT_CLIENT_MOVE_SPEED } from "@/lib/lac-duong-combat/light-step";
import type { CityCombatSession } from "./combat-session";
import { disposeScene, loadMountResource, loadPlayerOutfit, prepareModelTextures as uploadModelTextures,
  updatePlayerAppearance, type ActorResource, type ClientAssets } from "./client-assets";
import { PET_TEXTURES_PER_FRAME } from "./pet-model-resource";
import type { LuoyangAppearance } from "@/lib/luoyang-character";
import { isServiceNpc, type ServiceNpcId } from "@/lib/luoyang-npc-services";
import { createEffectLighting } from "./effect-lighting";
import { createEnvironmentEffects } from "./environment-effects";
import { createEquipmentAppearance, type EquippedAppearance } from "./equipment-appearance";
import type { GameAudio } from "./game-audio";
import { gameClockStartAt, gameHourAt, gameMinute } from "./game-time";
import {
  createAdaptiveResolution, defaultDisplaySettings, GRAPHICS_PROFILES, type DisplaySettings, type GraphicsQuality,
} from "./graphics-settings";
import { createGroundSkillProjector } from "./ground-skill-projector";
import { LONG_BA_THIEN } from "./long-ba-thien";
import {
  advancePredictedWalk, createMovementPlayback, fitSteeringStep, heldWalkingAxes,
  repeatsGroundClick, sameGroundPointer, steeringSend, WALK_KEYS, type GroundClick,
} from "./movement-playback";
import { advanceWalkPath, createNavigation, sampleHeight, walkGoalsMatch, type MapPoint } from "./navigation";
import { createNightSky } from "./night-sky";
import { createOnlinePets, PET_OWNER_STATUS_PRESENTATIONS, type PetEffectStatus } from "./online-pets";
import { createOnlinePlayers } from "./online-players";
import { createPlayerStealthFade } from "./player-stealth";
import { shopAppearance, shopOutfitAsset } from "./shop-appearance";
import { terrainDiagonals } from "./terrain-height";
import { createWalkSurface, HIDDEN_WALK_SURFACE } from "./walk-surface";
import { createWallCollision } from "./wall-collision";
import { createWorldCombat } from "./world-combat";
import { createWorldAudio } from "./world-audio";
import { TOUCH_PORTRAIT_MEDIA } from "./game-device";
import { CLIENT_ASSET_ROOT, GAME_MAPS, GEM_NPC_ID, isBattleMap, PORTAL_RADIUS, toWorldPoint, type GameMapId } from "./game-maps";
import { createScenePortal } from "./scene-portal";
import { SACH_LAM, sachLamDialogue } from "./sach-lam";
import { createSongshanEncounter } from "./songshan-encounter";
import { SONGSHAN_PICKUP_RANGE, type SongshanBag, type SongshanState } from "@/lib/lac-duong-combat/songshan";
import { duelRecipient, findCombatSkill, insideArenaBounds, isDuelRecipient, isMobRecipient, isPeerRecipient, isPetRecipient, type ArenaBounds, type MobRecipient,
  type PetRecipient, publicRecipient } from "@/lib/lac-duong-combat/model";
import { isThienTuGuard, THIEN_TU_INTERACTION_RANGE, THIEN_TU_NPC_ID } from "@/lib/lac-duong-combat/thien-tu";
import { MAX_ROUTE_HINT_POINTS, PATH_REQUEST_INTERVAL_MS, type ActionResult, type GameAction, type WorldView } from "@/lib/luoyang-online/protocol";
import type { OnlinePlayer } from "@/lib/luoyang-online/presence";
import { HOANINI_ID, type HoaDangScene } from "@/lib/hoa-dang";
import { createHoaDangDiggingEffects, createHoaDangDiggingSound, type HoaDangDiggingSource } from "./hoa-dang-digging";
import { createHoaDangWorld, type HoaDangTarget } from "./hoa-dang-world";
import type { ClientPresence } from "./online-client";
import { createThienTuEncounter } from "./thien-tu-encounter";
import type { ThienTuSpeech } from "./thien-tu-speech";
import { listLuoyangGuideDestinations, listSongshanGuideDestinations, listPhoenixGuideDestinations, listTongLieuGuideDestinations, listWarGuideDestinations } from "./travel-guide";
import { VAN_VUONG } from "./van-vuong";
import { PHOENIX_CRYSTALS, PHOENIX_NPC } from "./phoenix-map";
import { createCrystalModels, createPhoenixScene } from "./phoenix-scene";
import { TONGLIEU_NPC } from "./tonglieu-map";
import { TONGLIEU_MODELS } from "./tonglieu-models";
import { createTongLieuScene } from "./tonglieu-scene";
import { STARTER_NPC } from "./starter-npc";
import { TATTOO_NPC } from "./tattoo-npc";
import { FORGE_NPCS, forgeServiceOf, type ForgeService } from "./forge-npcs";
import { TOKEN_NPC } from "./token-npc";
import { WAR_NPC } from "./war-map";
import { projectLabel } from "./world-label";
import { createWorldLighting } from "./world-lighting";

const MOUNT_HALF_STANCE = 1;
const MAX_MOUNT_PITCH = Math.PI * 0.19;
const START_YAW = -1.88;
const START_PITCH = 0.9;
const MIN_CAMERA_PITCH = 0.16;
const START_ZOOM = 25;
const MIN_ZOOM = 3.2;
const MAX_ZOOM = 34;
const CLOSE_ZOOM_START = 9;
// Stop easing once the remaining camera movement is below a visible pixel.
const CAMERA_SETTLE_EPSILON = 0.00001;
const CAMERA_SETTLE_DISTANCE_SQUARED = CAMERA_SETTLE_EPSILON ** 2;
const FOG_DISTANCE_SCALE = 1.65;
const PICK_DISTANCE = 220;
const TEXTURE_ANISOTROPY = { low: 1, medium: 4, high: 8 } as const;
const OUTFIT_LIGHT_OFFSET = new THREE.Vector3(0.16, 0, 0.74);
const OUTFIT_LIGHT_WHITE = new THREE.Color(0xffffff);
const NPC_INTERACTION_RADIUS = 3;
const NPC_APPROACH_OFFSETS = [0, 1, -1, 2, -2, 3, -3, 4];
const SACH_LAM_REARM_RADIUS = 5;
const SACH_LAM_SPEECH_MS = 10_000;
const HOANINI_SPEECH_RADIUS = 8;
const HOANINI_SPEECH_REARM_RADIUS = 10;
const HOANINI_SPEECH_COOLDOWN_MS = 60_000;
const HOANINI_LINES = [
  {
    clip: "files/f22b0b9554a31ba2c5abb350.mp3", // chat1.mp3
    text: "Auto Rồng Việt đi cả nhà ơi. Ngon, bổ, rẻ nhất thị trường auto cả nhà ơi!",
    durationMs: 6168,
  },
  {
    clip: "files/03ddfe18d3c2e771eae710bf.mp3", // chat2.mp3
    text: "Game Thiên Long mà xài Auto Rồng Việt thì đỉnh chóp nha mọi người ơi!",
    durationMs: 4769,
  },
] as const;
const WAYPOINT_DURATION = 0.8;
const HOVER_PICK_INTERVAL_MS = 1000 / 30;
const STEERING_PREDICTION_SECONDS = 0.65;
const NO_ONLINE_PLAYERS: readonly OnlinePlayer[] = [];
const WALK_REPLY_TIMEOUT_MS = 2_000;
const WALK_STATE_GRACE_MS = 300;
const GROUND_DESTINATION_TOLERANCE = 0.45;
const SERVER_WALK_GOAL_TOLERANCE = 0.15;
const WALK_STALL_FALLBACK_MS = 300;
const WALK_POSE_GRACE_MS = 120;
const JUMP_STILL = { takeoff: 0.12, landing: 0.954545, height: 1.8 };
const JUMP_RUNNING = { takeoff: 0.08, landing: 0.826087, height: 2 };

function dampCameraValue(value: number, goal: number, rate: number, delta: number) {
  return Math.abs(value - goal) <= CAMERA_SETTLE_EPSILON
    ? goal : THREE.MathUtils.damp(value, goal, rate, delta);
}

function followCameraPoint(value: THREE.Vector3, goal: THREE.Vector3, rate: number, delta: number) {
  if (value.distanceToSquared(goal) <= CAMERA_SETTLE_DISTANCE_SQUARED) value.copy(goal);
  else value.lerp(goal, 1 - Math.exp(-delta * rate));
}

export type HuntSpeech = { name: string; text: string; at: number; voiceDurationMs?: number };

type Feedback = {
  onPosition: (x: number, z: number, heading: number) => void;
  onPlayerLabel?: (xPercent: number, yPercent: number, visible: boolean) => void;
  onChatSpeechFrame?: ChatSpeechFrame;
  onToggleMap: () => void;
  onGemNpcOpen: () => void;
  onGemNpcLeave: () => void;
  onHealer?: (open: boolean) => void;
  onVanVuong?: (open: boolean) => void;
  onWarSteward?: (open: boolean) => void;
  onPhoenixHerald?: (open: boolean) => void;
  onTongLieuEnvoy?: (open: boolean) => void;
  onStarterNpc?: (open: boolean) => void;
  onTokenNpc?: (open: boolean) => void;
  onTattooNpc?: (open: boolean) => void;
  onForgeNpc?: (service: ForgeService | undefined) => void;
  onHiddenWeaponNpc?: (open: boolean) => void;
  onServiceNpc?: (id: ServiceNpcId, open: boolean) => void;
  onHoanini?: (open: boolean) => void;
  onHoaDangTarget?: (target: HoaDangTarget) => void;
  onPetInspect?: (target: PetRecipient | undefined, point?: { x: number; y: number }) => void;
  onPetInspectMenuClose?: () => void;
  onPetGroundAim?: (skillId: number | undefined) => void;
  onCombatTrainer?: (open: boolean) => void;
  onThienTu?: (mode?: "challenge" | "refused" | "completed") => void;
  onThienTuSpeech?: (message: ThienTuSpeech | undefined) => void;
  onThienTuSpeechPosition?: (point: { x: number; y: number; offset: number } | undefined) => void;
  onGameHour?: (hour: number) => void;
  onContextLost: () => void;
  onPortal?: (destination: GameMapId) => void;
  onLoot?: (bags: readonly SongshanBag[] | null) => void;
  onHuntSpeech?: (speech: HuntSpeech | undefined) => void;
  onHuntSpeechPosition?: (point: { x: number; y: number } | undefined) => void;
  onMovementBlocked?: () => void;
  onAppearanceNotice?: (message: string) => void;
};

type NpcDestination = MapPoint & { id: number | string; castRange?: number; activity?: ArenaBounds; auto?: "loot" | "attack" };
type OnlineWalk = {
  goal: MapPoint; expiresAt: number; sent: boolean; accepted?: boolean;
  hint?: MapPoint[];
  sentViewAt?: number; stateGraceUntil?: number;
  stall?: { at: number; position: MapPoint }; usePlayback?: true;
};
type AutoInventoryClaim = (accept: () => boolean) => boolean;

type WorldSettings = {
  display?: DisplaySettings;
  mobile?: boolean;
  clockStartedAt?: number;
  equipment?: EquippedAppearance;
  combat?: CityCombatSession;
  audio?: GameAudio;
  spawnAt?: MapPoint;
  walkingKeys?: readonly string[];
  songshan?: SongshanState;
  playerLevel?: () => number;
  readHoaDang?: () => HoaDangScene | undefined;
  hoaniniCooldown?: { nextAt: number };
  online?: { current: () => WorldView | undefined; presence: () => ClientPresence | undefined; send: (action: GameAction) => Promise<ActionResult> };
  auto?: {
    settings: () => AutoRongVietSettings;
    recover: (settings: AutoRongVietSettings, current: () => boolean) => Promise<boolean> | undefined;
    pickup: (bag: SongshanBag, claim: AutoInventoryClaim) => Promise<boolean>;
  };
};

const PHOENIX_FLAG_ID = "phoenix-flag";
/** Stone platforms and stairs of the Song–Liao map. The height file already holds their tops. */
const RAISED_FLOOR = /^Songliao[ _]floor/;

export function startWorld(
  canvas: HTMLCanvasElement,
  assets: ClientAssets,
  feedback: Feedback,
  { display: initialDisplay = defaultDisplaySettings(), mobile = false, clockStartedAt = Date.now(), equipment, combat, audio, spawnAt, walkingKeys,
    songshan, playerLevel, auto, online, readHoaDang, hoaniniCooldown = { nextAt: -Infinity } }: WorldSettings = {},
) {
  const { layout, city, heightfield } = assets;
  const map = GAME_MAPS[assets.mapId];
  const inTown = assets.mapId === "luoyang";
  // The arena has no monsters, NPCs or gate. The only enemy is the other player.
  const inArena = assets.mapId === "loidai";
  const inWar = isBattleMap(assets.mapId);
  const inPhoenix = assets.mapId === "phuonghoang";
  const inTongLieu = assets.mapId === "tonglieu";
  let display = initialDisplay;
  let graphics = GRAPHICS_PROFILES[display.quality];
  let effects = GRAPHICS_PROFILES[display.effects];
  const gate = toWorldPoint(layout.bounds, map.gate);
  const spawn = spawnAt ? toWorldPoint(layout.bounds, spawnAt) : layout.spawn;
  const { hoaDangDigging } = assets;
  const playerGender = assets.avatar.info.gender ?? "male";
  const avatarDigging = { diggingClip: hoaDangDigging?.clips[playerGender], diggingTool: hoaDangDigging?.tool };
  const avatar = createActor({ ...assets.avatar, ...avatarDigging });
  type MountedActor = { actor: ReturnType<typeof createActor>; info: ActorResource["info"]; speed: number };
  type EquippedOutfit = Awaited<ReturnType<typeof loadPlayerOutfit>> & {
    light?: { chest: THREE.Object3D; head: THREE.Object3D; color: THREE.Color };
  };
  let outfit: EquippedOutfit | undefined;
  let mount: MountedActor | undefined;
  let outfitRequest: AbortController | undefined;
  let mountRequest: AbortController | undefined;
  let latestAppearance: EquippedAppearance = {};

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile,
    powerPreference: mobile ? "default" : "high-performance" });
  const portrait = window.matchMedia(TOUCH_PORTRAIT_MEDIA);
  const avatarAppearance = createEquipmentAppearance(avatar.root);

  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  if (layout.fog) {
    const background = new THREE.Color().setRGB(...layout.fog.color, THREE.SRGBColorSpace);
    scene.background = background;
    scene.fog = new THREE.Fog(background, layout.fog.near * FOG_DISTANCE_SCALE, layout.fog.far * FOG_DISTANCE_SCALE);
  } else {
    scene.background = new THREE.Color("#b9cbd8");
    scene.fog = new THREE.Fog("#b9cbd8", 65, 150);
  }
  const sceneFog = scene.fog;
  scene.add(city);
  city.updateMatrixWorld(true);
  const prepareShaders = renderer.extensions.has("KHR_parallel_shader_compile")
    ? async (object: THREE.Object3D) => renderer.compileAsync(object, camera, scene)
    : undefined;

  const prepareModelTextures = (model: THREE.Object3D, signal: AbortSignal) => uploadModelTextures(renderer, model, signal);

  async function prepareAppearanceModel(model: THREE.Object3D, signal: AbortSignal, extra?: Iterable<THREE.Texture>, imagesPerFrame?: number) {
    await uploadModelTextures(renderer, model, signal, extra, imagesPerFrame);
    if (!signal.aborted && !renderer.getContext().isContextLost()) await prepareShaders?.(model);
  }

  const cameraOcclusion = createCameraOcclusion(city, prepareShaders);

  const groundMeshes: THREE.Mesh[] = [];
  const npcObstructions: THREE.Mesh[] = [];
  const raisedFloors: THREE.Mesh[] = [];
  const cityColorMaps = new Map<THREE.Texture, THREE.Texture["minFilter"]>();
  city.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if ((material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) && material.map) {
        cityColorMaps.set(material.map, material.map.minFilter);
      }
    }
    if (object.name.toLowerCase().startsWith("ground")) {
      object.geometry.computeBoundingBox();
      groundMeshes.push(object);
    } else {
      npcObstructions.push(object);
      if (RAISED_FLOOR.test(object.name)) raisedFloors.push(object);
    }
  });
  const terrainRay = new THREE.Raycaster(undefined, undefined, 0, 450);
  const down = new THREE.Vector3(0, -1, 0);
  const rayOrigin = new THREE.Vector3();
  const groundY = layout.groundY ?? 0;
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY);
  const diagonals = heightfield && terrainDiagonals(groundMeshes, heightfield);
  const terrainTargets = heightfield ? undefined : createMapPickingTargets(groundMeshes);

  function terrainY(x: number, z: number) {
    if (heightfield) return sampleHeight(heightfield, x, z, diagonals);
    terrainRay.set(rayOrigin.set(x, groundY + 220, z), down);
    return terrainRay.intersectObjects(terrainTargets?.(terrainRay) ?? groundMeshes, false)[0]?.point.y ?? groundY;
  }

  const shadowReceivers = [...groundMeshes, ...raisedFloors];
  const groundTargets = [...groundMeshes, ...raisedFloors];
  const hiddenFloors: THREE.Mesh[] = [];
  const heightAt = createWalkSurface(city, terrainY, (mesh, onBridge) => {
    shadowReceivers.push(mesh);
    if (onBridge) groundTargets.push(mesh);
    if (HIDDEN_WALK_SURFACE.test(mesh.name)) hiddenFloors.push(mesh);
  });
  for (const mesh of hiddenFloors) mesh.visible = false;
  const pickGround = createMapPickingTargets(groundTargets);
  const pickObstructions = createMapPickingTargets(npcObstructions);
  const cityNpcs = createCityNpcs(scene, layout.bounds, heightAt, assets.mapId, prepareShaders, prepareModelTextures);
  const wallCollision = heightfield ? createWallCollision(city, terrainY) : undefined;
  const navigation = createNavigation(layout.bounds, layout.colliders ?? [], assets.navigation, wallCollision);
  const offlineBlindWalk = online ? undefined : createBlindWalk(navigation.route);
  const toNative = ({ x, z }: MapPoint) => ({ x: x - layout.bounds.minX, z: z - layout.bounds.minZ });
  const playerTravel = online && inTown ? (from: MapPoint, to: MapPoint) => canTraverseChallenge(toNative(from), toNative(to)) : undefined;
  const inChallenge = () => !!online?.current()?.challenging;
  const syncPeerActions = () => online?.presence()?.selfId !== undefined;
  const liveMap = () => {
    const view = online?.current();
    return view?.map === assets.mapId ? view : undefined;
  };
  let clockSample: { serverTime: number; offset: number } | undefined;
  function nowOnServer(now: number) {
    const offset = online?.presence()?.clockOffset;
    if (offset !== undefined) return now - offset;
    const serverTime = liveMap()?.serverTime;
    if (serverTime !== undefined && clockSample?.serverTime !== serverTime) clockSample = { serverTime, offset: now - serverTime };
    return clockSample ? now - clockSample.offset : Date.now();
  }
  const hunt = (online && !inArena) || (!inTown && assets.songshan && songshan) ? createSongshanEncounter({ scene, bounds: layout.bounds,
    manifest: inTongLieu ? { models: TONGLIEU_MODELS, placements: [], eliteCandidates: {} } : assets.songshan,
    state: online ? undefined : songshan, presentation: online ? liveMap : undefined, navigation, heightAt,
    builtModels: inPhoenix ? createCrystalModels() : undefined,
    isBachLamHyMap: () => assets.mapId === "cochien" || (liveMap()?.bachLamHyMap ?? "songshan") === assets.mapId,
    initialEffectsEnabled: effects.actorEffects,
    prepareShaders, prepareBossTextures: prepareModelTextures,
    onDamagePlayer: (amount, now, id, skillId) =>
      combat?.command({ type: "takeDamage", amount, source: ("mob:" + id) as MobRecipient, skillId }, now),
  }) : undefined;
  // Build the physics and occlusion indexes before grouping the static render tree.
  const updateCityVisibility = prepareCityVisibility(city);

  const rider = new THREE.Group().add(avatar.root);
  const stance = new THREE.Group().add(rider);
  const playerGroup = new THREE.Group().add(stance);
  const playerStealth = createPlayerStealthFade(playerGroup);
  scene.add(playerGroup);
  const rideAnchor = new THREE.Vector3();
  const avatarHead = playerJoint(avatar.root, "m_Bip01_Head");
  const playerLabelAnchor = new THREE.Vector3();
  const peerSpeechAnchor = new THREE.Vector3();
  const peerSpeechProjection = new THREE.Vector3();
  const playerLabelProjection = new THREE.Vector3();

  const lighting = createWorldLighting(scene, renderer, playerGroup, shadowReceivers, heightAt);
  const remotePlayers = online && createOnlinePlayers({ scene, bounds: layout.bounds, heightAt,
    shade: lighting.addActor, unshade: lighting.removeActor, canStand: navigation.canStand,
    uploadTexture: texture => renderer.initTexture(texture), prepareShaders,
    avatarActions: assets.avatar, lightStep: assets.lightStep, hoaDangDigging });
  const pets = online && createOnlinePets({ scene, bounds: layout.bounds, heightAt,
    prepareModel: (model, signal, extra) => prepareAppearanceModel(model, signal, extra, PET_TEXTURES_PER_FRAME),
    prepareShaders, updatePetSkillFloats: combat?.updatePetSkillFloats });
  const petStatusEffects: PetEffectStatus[] = [];
  let inspectedPet: PetRecipient | undefined;
  let petInspectMenuOpen = false;

  function closePetInspectMenu() {
    if (!petInspectMenuOpen) return;
    petInspectMenuOpen = false;
    feedback.onPetInspectMenuClose?.();
  }

  function closePetInspection() {
    if (!inspectedPet) return;
    inspectedPet = undefined;
    petInspectMenuOpen = false;
    feedback.onPetInspect?.(undefined);
  }
  const squad = inTown && combat ? createThienTuEncounter({ scene, combat, assets, navigation, heightAt, shade: lighting.addActor,
    playerHeadHeight: avatar.standingHeadHeight,
    playerLevel: playerLevel ?? (() => CHARACTER_LEVEL),
    presentation: online?.current,
    enabled: () => !online || inChallenge(),
    prepareShaders,
    onResult: won => {
      if (won && online) return;
      feedback.onAppearanceNotice?.(won
        ? "Thiên Tử: Các hạ đã vượt qua cuộc tỷ thí. Ta mời các hạ về dưới trướng và sẽ trọng dụng."
        : "Thiên Tử: Hãy hồi sức rồi trở lại tỷ thí từ đầu.");
    },
    onSpeech: message => feedback.onThienTuSpeech?.(message),
  }) : undefined;
  const encounter = combat && createWorldCombat(combat, scene, layout.bounds, heightAt, (from, to) => {
    if (playerTravel && !canTraverseChallenge(toNative(from), toNative(to), false)) return;
    return navigation.directLanding(from, to);
  },
  assets.lightStep, hunt, inTown, squad,
  id => isPetRecipient(id) ? pets?.target(id) : remotePlayers?.target(id.slice(5)), prepareShaders);
  const audioSkills = audio && combat && new Map([PET_SUMMON_SKILL, ...(combat.catalog.basicSkills ?? []),
    ...combat.catalog.schools.flatMap(school => school.skills)].map(skill => [skill.id, {
      actionMs: skill.actionMs, actionType: skill.presentation?.actionType,
      impactOnlyProjectile: skill.presentation?.impactOnlyProjectile,
    }]));
  const worldAudio = audio && createWorldAudio(audio, assets.mapId, {
    gender: assets.avatar.info.gender ?? "male",
    initialState: combat?.current(),
    mobVariant: id => squad?.skillVariant(id) ?? 0,
    mobs: () => online?.current()?.mobs ?? songshan?.mobs(),
    skillPresentation: id => audioSkills?.get(id),
  });
  const effectLighting = createEffectLighting(scene);
  const hoaDang = inTown && readHoaDang ? createHoaDangWorld(scene, layout.bounds, heightAt) : undefined;
  const diggingEffects = inTown && online ? createHoaDangDiggingEffects(scene, layout.bounds, heightAt) : undefined;
  const diggingSound = inTown && audio ? createHoaDangDiggingSound(audio, playerGender) : undefined;
  const diggingSources: HoaDangDiggingSource[] = [];
  const environment = createEnvironmentEffects(
    scene, city, lighting.applyNativeLighting, CLIENT_ASSET_ROOT + map.environment, prepareShaders, inArena,
  );
  const portalEffect = inArena || inWar ? undefined : createScenePortal(scene, assets.mapId);
  const phoenixScene = inPhoenix ? createPhoenixScene({ scene, toWorld: point => toWorldPoint(layout.bounds, point), heightAt, crystals: PHOENIX_CRYSTALS,
    bearer(peer) {
      const id = peer.slice(5);
      if (id === online?.presence()?.selfId) return { x: playerGroup.position.x, z: playerGroup.position.z, heading: playerGroup.rotation.y };
      return remotePlayers?.position(id);
    } }) : undefined;
  const tongLieuScene = inTongLieu ? createTongLieuScene({ scene, environment: CLIENT_ASSET_ROOT + map.environment, heightAt, prepareShaders,
    toWorld: point => toWorldPoint(layout.bounds, point), shade: lighting.addActor }) : undefined;
  const nightSky = inTown ? createNightSky(scene) : undefined;
  const groundProjector = combat && createGroundSkillProjector(scene, shadowReceivers);
  let petGroundAim: { petId: string; skillId: number; radius: number } | undefined;

  function cancelPetGroundAim() {
    if (!petGroundAim) return false;
    petGroundAim = undefined;
    feedback.onPetGroundAim?.(undefined);
    return true;
  }
  const updateMapInstanceVisibility = prepareMapInstanceVisibility(city);
  effectLighting.setQuality(display.effects);
  lighting.setShadowQuality(GRAPHICS_PROFILES[display.shadows].shadowSize);
  lighting.setBrightness(display.brightness);
  setTextureFiltering(display.textureFiltering);
  scene.fog = display.fog ? sceneFog : null;

  const textureLoader = new THREE.TextureLoader();
  function waypointTexture(file: string) {
    const texture = textureLoader.load(`/assets/lac-duong-local/${file}`);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    return texture;
  }
  const reachable = waypointTexture("ground-reach-able.png");
  const unreachable = waypointTexture("ground-unreach-able.png");
  const waypoint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: reachable, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -7,
  }));
  waypoint.rotation.x = -Math.PI / 2;
  waypoint.visible = false;
  scene.add(waypoint);
  let waypointTime = 0;
  let waypointSpin = 0;

  const camera = new THREE.PerspectiveCamera(47, 1, 0.16, sceneFog.far + 6);
  const viewProjection = new THREE.Matrix4();
  const previousViewProjection = new THREE.Matrix4();
  const viewFrustum = new THREE.Frustum();
  const player = playerGroup.position;
  const focus = new THREE.Vector3();
  const cameraAnchor = new THREE.Vector3();
  const occlusionTarget = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const auraOffset = new THREE.Vector3();
  const outfitLightHead = new THREE.Vector3();
  const outfitLightOffset = new THREE.Vector3();
  const outfitLightRotation = new THREE.Quaternion();
  const target = new THREE.Vector3();
  const pointing = new THREE.Vector2();
  const raycaster = new THREE.Raycaster(undefined, undefined, camera.near, PICK_DISTANCE);
  const pickSelf = createSelfPicker();
  const keys = new Set(walkingKeys);
  const suspendedKeys = new Set<string>();

  let yaw = START_YAW;
  let pitch = START_PITCH;
  let zoom = START_ZOOM;
  let cameraYaw = yaw;
  let cameraPitch = pitch;
  let cameraZoom = zoom;
  let cameraMount = 0;
  let heading = Math.PI;
  let path: MapPoint[] = [];
  let groundDestination: { target: MapPoint; goal: MapPoint } | undefined;
  let plannedWalk: { target: MapPoint; npc?: NpcDestination; controller: AbortController } | undefined;
  let lastGroundClick: GroundClick | undefined;
  let approachingNpc: NpcDestination | undefined;
  let lastAutoAt = -Infinity;
  let autoInventoryPending = false;
  const autoBagRetryAt = new WeakMap<SongshanBag, number>();
  let openLoot: string | undefined;
  let openLootIds = "";
  let sachLamLine = -1;
  let sachLamApproached = false;
  let guideSpeech: HuntSpeech | undefined;
  let hoaniniSpeech: (HuntSpeech & { voiceDurationMs: number }) | undefined;
  let hoaniniVisit: AbortController | undefined;
  let lastSpeechKey: string | undefined;
  let shownDeath: number | undefined;
  let nextChaseRefresh = 0;
  let interactingWithGemNpc = false;
  let interactingWithHealer = false;
  let interactingWithVanVuong = false;
  let interactingWithWarSteward = false;
  let interactingWithPhoenixHerald = false;
  let interactingWithTongLieuEnvoy = false;
  let interactingWithStarterNpc = false;
  let interactingWithTokenNpc = false;
  let interactingWithTattooNpc = false;
  let activeForge: ForgeService | undefined;
  let interactingWithHiddenWeaponNpc = false;
  let activeServiceNpc: ServiceNpcId | undefined;
  let appearanceRequest: AbortController | undefined;
  let interactingWithHoanini = false;
  let interactingWithTrainer = false;
  let interactingWithThienTu = false;
  let nextGateNotice = 0;
  let nextMovementNotice = 0;
  let mounted = false;
  let jump: { clip: string; durationMs: number; startedAt: number; lift: typeof JUMP_STILL } | undefined;
  let waitingForLeap = false;
  let pointer: { id: number; x: number; y: number; moved: number; mode: "move" | "orbit" | "touch"; pet?: PetRecipient } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let pinching = false;
  let pinchDistance: number | undefined;
  let groundPointer: PointerEvent | undefined;
  let groundProjectorRay: THREE.Ray | undefined;
  let groundProjectorHit: THREE.Vector3 | undefined;
  const groundProjectorPoint = new THREE.Vector3();
  let hoverPickPending = false;
  let nextHoverPick = 0;
  let frameId = 0;
  let startedRendering = false;
  let paused = false;
  let networkPaused = false;
  let portalArmed = true;
  let lastDirectionAt = -Infinity;
  let sentDirection: MapPoint = { x: 0, z: 0 };
  let retryDirection = false;
  let keyboardIntent = 0;
  let sentKeyboardIntent = 0;
  let wasBlind = false;
  let nextRouteAt = 0;
  let onlineWalk: OnlineWalk | undefined;
  let settlingWalk = false;
  const movementPlayback = createMovementPlayback();
  let lastMotionView: WorldView | undefined;
  let stopMotion: { until: number; confirmed: boolean } | undefined;
  let moveAmount = 0;
  let moving = false;
  let previous = performance.now();
  const adaptiveResolution = createAdaptiveResolution();
  let viewportWidth = 0;
  let viewportHeight = 0;
  let viewportDevicePixelRatio = 0;
  let maxPixelRatio = 0;
  let nextClockUpdate = 0;
  let lastGameMinute = -1;
  let gameClockStart = clockStartedAt;

  function updateGameClock(now: number) {
    if (now < nextClockUpdate) return;
    nextClockUpdate = now + 100;
    const hour = gameHourAt(gameClockStart, Date.now());
    lighting.setGameHour(hour);
    const minute = gameMinute(hour);
    if (lastGameMinute !== minute) {
      lastGameMinute = minute;
      feedback.onGameHour?.(hour);
    }
  }

  function jumpToGameHour(hour: number) {
    if (!Number.isFinite(hour)) return undefined;
    gameClockStart = gameClockStartAt(hour, Date.now());
    nextClockUpdate = 0;
    updateGameClock(performance.now());
    return gameClockStart;
  }

  function pose(delta: number, moving = false, now = performance.now(), lanternPose?: ActorPoseSample) {
    const ridden = mounted ? mount : undefined;
    const combatState = combat?.current();
    const death = combatState?.defeatedAt;
    const stealthed = death === undefined && !!combatState && combatIsStealthed(combatState);
    const walking = moving && (!online || keys.size > 0 || path.length > 0);
    const combatPose = death === undefined ? encounter?.actionPose(now, walking)
      : { clip: "playerFall", elapsedMs: now - death };
    let jumpPose: { clip: string; elapsedMs: number } | undefined;
    let jumpHeight = 0;
    if (jump) {
      const elapsedMs = now - jump.startedAt;
      if (elapsedMs >= jump.durationMs || combatState?.flight) jump = undefined;
      else {
        jumpPose = { clip: jump.clip, elapsedMs };
        const { takeoff, landing, height } = jump.lift;
        const phase = THREE.MathUtils.clamp((elapsedMs / jump.durationMs - takeoff) / (landing - takeoff), 0, 1);
        jumpHeight = 4 * height * phase * (1 - phase);
      }
    }
    if (mount) mount.actor.root.visible = !!ridden;
    if (ridden) {
      const facing = playerGroup.rotation.y;
      const dx = Math.sin(facing) * MOUNT_HALF_STANCE;
      const dz = Math.cos(facing) * MOUNT_HALF_STANCE;
      const front = navigation.canStand(player.x + dx, player.z + dz) ? heightAt(player.x + dx, player.z + dz) : player.y;
      const rear = navigation.canStand(player.x - dx, player.z - dz) ? heightAt(player.x - dx, player.z - dz) : player.y;
      const pitch = THREE.MathUtils.clamp(Math.atan2(rear - front, 2 * MOUNT_HALF_STANCE), -MAX_MOUNT_PITCH, MAX_MOUNT_PITCH);
      stance.rotation.x = THREE.MathUtils.damp(stance.rotation.x, pitch, 17, delta);
      const pitchHeight = Math.tan(stance.rotation.x) * MOUNT_HALF_STANCE;
      stance.position.y = jumpHeight + Math.max(0, front - player.y + pitchHeight, rear - player.y - pitchHeight);
      ridden.actor.update(delta, moveAmount, false, moving, jumpPose);
      rider.rotation.y = ridden.actor.sampleSeat(stance, rider.position);
      if (ridden.info.riderPose !== "rideWing") {
        rider.position.sub(rideAnchor.copy(avatar.rideAnchor).applyQuaternion(rider.quaternion));
      }
    } else {
      stance.rotation.x = 0;
      stance.position.y = 0;
      rider.rotation.y = 0;
      // Keep the navigation point and camera on the terrain while the rig lifts.
      rider.position.set(0, jumpHeight, 0);
    }
    const inCombat = !!combatState && combatStanceActive(combatState, now);
    const action = lanternPose ?? combatPose ?? (!mounted ? jumpPose : undefined);
    const timing = !action && !moving && !mounted && !inCombat && !stealthed ? liveMap()?.weaponShowcase : undefined;
    const showcase = avatarAppearance.showcasePose(timing, timing ? nowOnServer(now) : 0);
    avatar.update(delta, moveAmount, mounted, moving, action ?? showcase, stealthed, inCombat, ridden?.actor.riderRelaxation());
    encounter?.updateRibbons(now, avatar.root);
    const nativePlayer = toNative(player);
    const challengeArea = inTown && (online ? inChallenge() : isChallengePosition(nativePlayer));
    worldAudio?.update({ now, player: nativePlayer,
      state: combatState, areaSkill: hunt?.bossDanger(), challengeArea,
      fightingBachLamHy: !!liveMap()?.fightingBachLamHy,
      movingOnFoot: moving && !mounted && !jump && !combatState?.flight, weaponVariant: avatar.skillVariant(),
      defaultAttackId: combat?.defaultAttackSkill()?.id, comboPhase: avatar.skillComboPhase() });
    avatarAppearance.setWeaponVisible(avatar.weaponVisible() && (!ridden || avatar.riderWeaponVisible()));
    avatarAppearance.update(delta, effects.actorEffects, camera, true, { strikeMs: releaseElapsed(action), stealthed });
    playerStealth.update(stealthed, now);
  }

  function updateEffectLighting(delta: number, showPeers: boolean) {
    const ridden = mounted ? mount : undefined;
    const combatState = combat?.current();
    const stealthed = !!combatState && combatState.defeatedAt === undefined && combatIsStealthed(combatState);
    const auraActive = ridden?.actor.sampleAuraLight(effectLighting.aura) ?? false;
    if (auraActive) {
      const aura = effectLighting.aura.position;
      auraOffset.subVectors(camera.position, aura).setY(0).normalize();
      aura.addScaledVector(auraOffset, 1.12);
      aura.y += 0.26;
    }
    const night = lighting.nightAmount;
    ridden?.actor.setNightLighting(stealthed ? 0 : night);
    outfit?.setFaceLighting(!stealthed);
    const outfitLight = effects.actorEffects && !stealthed && night > 0 ? outfit?.light : undefined;
    const outfitNight = outfitLight ? night * night : 0;
    outfit?.flowLight?.setNight(outfitNight, outfitLight?.color);
    if (effects.actorEffects) outfit?.flowLight?.update(delta);
    if (outfitLight) {
      const sample = effectLighting.outfit;
      outfitLight.chest.getWorldPosition(sample.position);
      outfitLight.head.getWorldPosition(outfitLightHead);
      avatar.root.getWorldQuaternion(outfitLightRotation);
      // Place the source in front of the collar so it can light both the face and torso.
      sample.position.lerp(outfitLightHead, 0.62)
        .add(outfitLightOffset.copy(OUTFIT_LIGHT_OFFSET).applyQuaternion(outfitLightRotation));
      sample.color.copy(outfitLight.color).lerp(OUTFIT_LIGHT_WHITE, 0.26);
      sample.intensity = outfitNight;
    }
    const weaponNight = night * night;
    const weaponsCanLight = effects.actorEffects && weaponNight > 0.02;
    const weaponActive = weaponsCanLight && !stealthed && avatarAppearance.sampleLight(effectLighting.weapon);
    const peerWeaponActive = weaponsCanLight && showPeers && !!remotePlayers?.sampleWeaponLight(effectLighting.peerWeapon);
    if (weaponActive) effectLighting.weapon.intensity *= weaponNight;
    if (peerWeaponActive) effectLighting.peerWeapon.intensity *= weaponNight;
    const petActive = !!pets?.sampleLight(effectLighting.pet, night);
    effectLighting.update(delta, display.effects, weaponActive,
      ridden?.actor.sampleLight(effectLighting.mount) ?? false, auraActive, !!outfitLight, peerWeaponActive, petActive);
  }

  function projectPeerSpeech(id: string) {
    const peer = remotePlayers?.target(id);
    if (!peer) return;
    peer.root.getWorldPosition(peerSpeechAnchor);
    peerSpeechAnchor.y += peer.headHeight ?? peer.hitHeight;
    return projectLabel(peerSpeechAnchor, camera, peerSpeechProjection) ? peerSpeechProjection : undefined;
  }

  function updateCityNpcVisibility(challenging: boolean) {
    // The public and private areas use the same point-light count in the renderer.
    cityNpcs.setVisible(!challenging, !challenging || !squad);
  }

  function drawScene(delta = 0, now = performance.now()) {
    if (portrait.matches) return;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const cameraChanged = !viewProjection.equals(previousViewProjection);
    if (cameraChanged) {
      previousViewProjection.copy(viewProjection);
      viewFrustum.setFromProjectionMatrix(viewProjection);
      updateCityVisibility(viewFrustum);
    }
    const presence = online?.presence();
    const challenging = inChallenge();
    const visiblePresence = !challenging && presence?.map === assets.mapId ? presence : undefined;
    const peers = visiblePresence?.players ?? NO_ONLINE_PLAYERS;
    const selectedTarget = publicRecipient(combat?.current().selectedTarget);
    if (remotePlayers) {
      remotePlayers.update(visiblePresence, now, delta, camera, viewportHeight, viewFrustum, player, {
        pose: encounter?.peerActionPose, effectsEnabled: effects.actorEffects, nightAmount: lighting.nightAmount,
        selectedPeer: isPeerRecipient(selectedTarget) && !isPetRecipient(selectedTarget) ? selectedTarget.slice(5) : undefined,
        warGuild: inWar ? liveMap()?.guild : undefined, warSide: inTongLieu ? liveMap()?.tonglieu?.self?.side : undefined,
      });
    }
    if (pets) {
      const view = liveMap();
      const ownPet = view?.activePet;
      pets.trackSummon(view?.combat.cast?.skillId === PET_SUMMON_SKILL.id, view?.pets?.activePetId);
      const localTarget = { root: avatar.root, hitHeight: 1.12, headHeight: avatar.standingHeadHeight, animatedAttachments: true } as const;
      petStatusEffects.length = 0;
      if (effects.actorEffects) {
        for (const { status, instanceId, appliedAt, expiresAt } of combat?.current().statuses.player ?? []) {
          const id = status.presentationId;
          if (id !== undefined && PET_OWNER_STATUS_PRESENTATIONS.has(id) && appliedAt <= now && (expiresAt === null || now < expiresAt)) {
            petStatusEffects.push({ key: `self:${instanceId}`, presentationId: id, target: localTarget, appliedAt });
          }
        }
        for (const peer of peers) {
          if (peer.id === presence?.selfId || !peer.pet || !peer.statuses?.length) continue;
          const target = remotePlayers?.target(peer.id);
          if (!target) continue;
          for (const { instanceId, presentationId, appliedAt, expiresAt } of peer.statuses) {
            if (PET_OWNER_STATUS_PRESENTATIONS.has(presentationId) && appliedAt <= now && (expiresAt === null || now < expiresAt)) {
              petStatusEffects.push({ key: `${peer.id}:${instanceId}`, presentationId, target, appliedAt });
            }
          }
        }
      }
      pets.update(ownPet, visiblePresence, now, delta, player, viewFrustum, camera, viewportHeight,
        selectedTarget, effects.actorEffects, recipient => recipient === "player" || recipient === `peer:${presence?.selfId}`
          ? localTarget : encounter?.effectTarget(recipient), petStatusEffects, lighting.nightAmount);
    }
    if (inspectedPet && (!pets?.canInspect(inspectedPet, player) || combat?.current().defeatedAt !== undefined)) closePetInspection();
    if (remotePlayers) {
      encounter?.updatePeerEffects(now, avatar.root, presence?.selfId, peers, remotePlayers, !challenging, viewFrustum);
    }
    updateEffectLighting(delta, !!visiblePresence);
    encounter?.updateEffects(now, avatar.root, camera, avatar.skillVariant(), avatar.skillComboPhase());
    squad?.updateOutfitGems(now, camera, effects.actorEffects);
    updateCityNpcVisibility(challenging);
    cityNpcs.update(delta, player, camera, viewportHeight, viewFrustum, lighting.nightAmount, effects.actorEffects);
    hoaDang?.update(readHoaDang?.(), player, camera, viewportHeight, !challenging);
    if (diggingEffects || diggingSound) {
      const breaking = !challenging && !networkPaused ? liveMap()?.hoaDang?.breaking : undefined;
      const serverNow = nowOnServer(now);
      diggingSound?.update(breaking, serverNow);
      diggingSources.length = 0;
      if (effects.actorEffects && !networkPaused) {
        if (breaking) diggingSources.push({ cast: breaking, gender: playerGender, origin: player });
        for (const peer of peers) {
          if (peer.id !== presence?.selfId && !peer.challenging && peer.hoaDangBreaking) {
            diggingSources.push({ cast: peer.hoaDangBreaking, gender: peer.appearance.gender,
              origin: toWorldPoint(layout.bounds, peer.position) });
          }
        }
      }
      diggingEffects?.update(diggingSources, serverNow, player);
    }
    environment.update(delta, camera, player, display.effects, lighting.nightAmount);
    portalEffect?.update(delta, camera);
    phoenixScene?.update(liveMap()?.phoenix, now);
    tongLieuScene?.update(liveMap()?.tonglieu, liveMap()?.mobs ?? [], now, delta, camera, effects.actorEffects);
    nightSky?.update(lighting.nightAmount);
    updateMapInstanceVisibility(viewFrustum, cameraChanged);
    updateGroundProjector(now);
    if (hoverPickPending && groundPointer && !pointer && now >= nextHoverPick && !petGroundAim && !encounter?.aimingAtGround()) {
      hoverPickPending = false;
      nextHoverPick = now + HOVER_PICK_INTERVAL_MS;
      updateHoverCursor(groundPointer);
    }
    if (feedback.onPlayerLabel || feedback.onChatSpeechFrame || encounter) {
      if (avatarHead) {
        avatarHead.getWorldPosition(playerLabelAnchor);
        playerLabelAnchor.y += 0.42;
      } else {
        rider.getWorldPosition(playerLabelAnchor);
        playerLabelAnchor.y += 2.02;
      }
      const visible = projectLabel(playerLabelAnchor, camera, playerLabelProjection);
      feedback.onPlayerLabel?.(playerLabelProjection.x, playerLabelProjection.y, visible);
      feedback.onChatSpeechFrame?.(visible ? playerLabelProjection : undefined, projectPeerSpeech);
      encounter?.project(camera, viewportHeight, player, playerLabelProjection.x, playerLabelProjection.y, visible, delta);
    }
    feedback.onThienTuSpeechPosition?.(squad?.projectSpeech(camera));
    updateHuntSpeech(now);
    // The frozen map and the NPC and peer layers already have current matrices.
    for (const root of scene.children) {
      if (root !== city && root !== cityNpcs.layer && root !== remotePlayers?.layer && root !== pets?.layer) root.updateMatrixWorld(true);
    }
    renderer.render(scene, camera);
  }

  function showWaypoint(point: MapPoint, canReach: boolean) {
    waypoint.position.set(point.x, heightAt(point.x, point.z) + 0.05, point.z);
    waypoint.rotation.z = 0;
    waypoint.material.map = canReach ? reachable : unreachable;
    waypoint.material.opacity = 1;
    waypointTime = WAYPOINT_DURATION;
    waypointSpin = (canReach ? 0.6 : -0.6) * Math.PI;
    waypoint.visible = !!waypoint.material.map.image;
  }

  function cancelWalkPlan() {
    plannedWalk?.controller.abort();
    plannedWalk = undefined;
  }

  function planWalk(target: MapPoint, goals: MapPoint[], complete: (route: MapPoint[]) => boolean, npc?: NpcDestination) {
    cancelWalkPlan();
    const plan = { target, npc, controller: new AbortController() };
    plannedWalk = plan;
    const { signal } = plan.controller;
    let start = { x: player.x, z: player.z };
    let index = 0;
    let replanned = false;

    function finish(route: MapPoint[]) {
      plannedWalk = undefined;
      return complete(route);
    }

    function accept(route: MapPoint[]) {
      const first = route[0];
      if (!first || (npc?.activity && !canReachNpc(npc, route[route.length - 1]))) return false;
      if (!walkGoalsMatch(start, player) && (!navigation.direct(player, first) || playerTravel?.(player, first) === false)) {
        if (replanned) return false;
        start = { x: player.x, z: player.z };
        index--;
        replanned = true;
        return false;
      }
      return finish(route);
    }

    function findNext(): boolean {
      while (index < goals.length) {
        const result = navigation.scheduleRoute(start, goals[index++], playerTravel, { signal });
        if (Array.isArray(result)) {
          if (accept(result)) return true;
          continue;
        }
        suspendWalkingKeys();
        void result.then(route => {
          if (signal.aborted) return;
          if (!accept(route)) findNext();
        }, () => { if (!signal.aborted) finish([]); });
        return true;
      }
      return finish([]);
    }

    return findNext();
  }

  function goTo(x: number, z: number, click?: GroundClick) {
    lastGroundClick = click;
    if (paused || networkPaused || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (encounter?.canMove() === false) {
      const state = combat?.current();
      if (state && state.player.hp > 0 && !state.flight) {
        showWaypoint({ x, z }, true);
        const now = performance.now();
        if (now >= nextMovementNotice) {
          nextMovementNotice = now + 1_500;
          feedback.onMovementBlocked?.();
        }
      }
      return false;
    }
    const target = { x, z };
    if (plannedWalk && !plannedWalk.npc && walkGoalsMatch(plannedWalk.target, target, GROUND_DESTINATION_TOLERANCE)) return true;
    const current = groundDestination;
    if (!plannedWalk && current && (path.length || onlineWalk) &&
      (walkGoalsMatch(current.target, target, GROUND_DESTINATION_TOLERANCE) ||
        walkGoalsMatch(current.goal, target, GROUND_DESTINATION_TOLERANCE))) return true;
    return planWalk(target, [target], nextPath => {
      const goal = nextPath.at(-1);
      if (!goal) {
        showWaypoint(target, false);
        return false;
      }
      if (current && (path.length || onlineWalk) && walkGoalsMatch(current.goal, goal)) return true;
      approachingNpc = undefined;
      cityNpcs.select();
      setRoute(nextPath);
      groundDestination = { target, goal };
      showWaypoint(goal, true);
      return true;
    });
  }

  function suspendWalkingKeys() {
    for (const key of keys) suspendedKeys.add(key);
    keys.clear();
  }

  function clearWalk(cancelPlan = true) {
    if (cancelPlan) cancelWalkPlan();
    path.length = 0;
    groundDestination = undefined;
    approachingNpc = undefined;
    if (onlineWalk) settlingWalk = true;
    onlineWalk = undefined;
  }

  function setRoute(route: MapPoint[]) {
    if (route.length) closePetInspectMenu();
    suspendWalkingKeys();
    path = route;
    groundDestination = undefined;
    const goal = online && route.at(-1);
    if (goal) {
      onlineWalk = { goal: toNative(goal), hint: route.length <= MAX_ROUTE_HINT_POINTS ? route.map(toNative) : undefined,
        expiresAt: Math.max(performance.now(), nextRouteAt) + WALK_REPLY_TIMEOUT_MS, sent: false };
      settlingWalk = false;
      stopMotion = undefined;
    }
  }

  function faceNpc(npc: MapPoint) {
    const dx = npc.x - player.x;
    const dz = npc.z - player.z;
    if (Math.hypot(dx, dz) > 0.05) heading = Math.atan2(dx, dz);
  }

  function isNearNpc(id: number | string, radius = NPC_INTERACTION_RADIUS) {
    if (inChallenge()) return false;
    const npc = cityNpcs.locate(id);
    return !!npc && Math.hypot(player.x - npc.x, player.z - npc.z) <= radius;
  }

  const isNearGemNpc = () => isNearNpc(GEM_NPC_ID);
  const isNearHealer = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(LONG_BA_THIEN.id);
  const isNearVanVuong = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(VAN_VUONG.id);
  const isNearWarSteward = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(WAR_NPC.id);
  const isNearPhoenixHerald = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(PHOENIX_NPC.id);
  const isNearTongLieuEnvoy = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(TONGLIEU_NPC.id);
  const isNearStarterNpc = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(STARTER_NPC.id);
  const isNearTokenNpc = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(TOKEN_NPC.id);
  const isNearTattooNpc = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(TATTOO_NPC.id);
  const isNearForge = (service: ForgeService) => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(FORGE_NPCS[service].id);
  const isNearHiddenWeaponNpc = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(HIDDEN_WEAPON_NPC_ID);
  const isNearServiceNpc = (id: ServiceNpcId) => inTown && combat?.current().defeatedAt === undefined &&
    !paused && !networkPaused && isNearNpc(id);
  const isNearHoanini = () => combat?.current().defeatedAt === undefined && !paused && !networkPaused && isNearNpc(HOANINI_ID);

  function openForge(id: number | string) {
    const service = forgeServiceOf(id);
    if (!service || !isNearForge(service)) return false;
    activeForge = service;
    feedback.onForgeNpc?.(service);
    return true;
  }

  function speakWithSachLam(now: number) {
    if (guideSpeech) return;
    const { index, text } = sachLamDialogue(liveMap()?.bachLamHyMap, sachLamLine);
    sachLamLine = index;
    guideSpeech = { name: SACH_LAM.name, text, at: now };
  }

  function stopHoaniniSpeech() {
    hoaniniVisit?.abort();
    hoaniniVisit = undefined;
    hoaniniSpeech = undefined;
  }

  function updateHoaniniSpeech(now: number) {
    if (!inTown) return;
    if (paused || networkPaused || combat?.current().defeatedAt !== undefined ||
        !isNearNpc(HOANINI_ID, HOANINI_SPEECH_REARM_RADIUS)) {
      stopHoaniniSpeech();
      return;
    }
    if (hoaniniSpeech && now >= hoaniniSpeech.at + hoaniniSpeech.voiceDurationMs) hoaniniSpeech = undefined;
    if (hoaniniVisit || !cityNpcs.hasActor(HOANINI_ID) || !isNearNpc(HOANINI_ID, HOANINI_SPEECH_RADIUS)) return;
    const coolingDown = now < hoaniniCooldown.nextAt;
    const audible = !!audio && audio.level("ambience") > 0;
    if (!coolingDown && audible && audio.waitingForGesture) return;

    const visit = new AbortController();
    hoaniniVisit = visit;
    if (coolingDown) return;

    const line = HOANINI_LINES[Math.floor(Math.random() * HOANINI_LINES.length)];
    function speak(durationMs?: number) {
      if (visit.signal.aborted) return;
      if (durationMs !== undefined) audio?.play(line.clip, "ambience", { signal: visit.signal });
      const at = performance.now();
      hoaniniCooldown.nextAt = at + HOANINI_SPEECH_COOLDOWN_MS;
      hoaniniSpeech = { name: "Hoanini", text: line.text, at, voiceDurationMs: durationMs ?? line.durationMs };
    }
    const ready = audible ? audio.preload(line.clip) : undefined;
    if (ready) void ready.then(speak, () => speak());
    else speak();
  }

  function updateHuntSpeech(now: number) {
    updateHoaniniSpeech(now);
    if (guideSpeech && now - guideSpeech.at >= SACH_LAM_SPEECH_MS) guideSpeech = undefined;
    if (sachLamApproached) {
      sachLamApproached = isNearNpc(SACH_LAM.id, SACH_LAM_REARM_RADIUS);
    } else if (isNearNpc(SACH_LAM.id)) {
      sachLamApproached = true;
      speakWithSachLam(now);
    }
    const position = toNative(player);
    const boss = liveMap()?.mobs.find(mob => mob.spawn.id === BACH_LAM_HY_ID && mob.hp > 0 && mob.speech &&
      now - mob.speech.at < 7_000 && Math.hypot(mob.position.x - position.x, mob.position.z - position.z) < 26);
    const citySpeech = hoaniniSpeech ?? guideSpeech;
    const speech = citySpeech ?? (boss?.speech && { ...boss.speech, name: boss.spawn.name });
    const key = speech && speech.name + speech.at;
    if (key !== lastSpeechKey) {
      lastSpeechKey = key;
      feedback.onHuntSpeech?.(speech);
    }
    const point = citySpeech ? cityNpcs.project(hoaniniSpeech ? HOANINI_ID : SACH_LAM.id, camera) : boss && hunt?.project(boss.id, camera);
    feedback.onHuntSpeechPosition?.(point);
  }

  function arriveAtNpc(npc: NpcDestination) {
    faceNpc(npc);
    if (npc.auto) return;
    const hoaDangTarget = hoaDang?.target(npc.id);
    if (hoaDangTarget) {
      feedback.onHoaDangTarget?.(hoaDangTarget);
      return;
    }
    if (typeof npc.id === "string" && npc.id.startsWith("loot:")) {
      const id = npc.id.slice(5);
      const bags = hunt?.lootGroup(id);
      if (bags?.length && Math.hypot(player.x - npc.x, player.z - npc.z) <= SONGSHAN_PICKUP_RANGE) {
        openLoot = id;
        showLoot(bags);
      }
    } else if (npc.id === "dummy" || (typeof npc.id === "string" && isMobRecipient(npc.id))) {
      if (online) {
        encounter?.attackDefault(performance.now(), npc.id as "dummy" | MobRecipient);
        return;
      }
      if (npc.id !== "dummy" && isThienTuGuard(npc.id)) {
        encounter?.select(npc.id);
        encounter?.lockDefaultAttack();
      }
      encounter?.attackDefault();
    } else if (npc.id === GEM_NPC_ID && isNearGemNpc()) {
      interactingWithGemNpc = true;
      feedback.onGemNpcOpen();
    } else if (npc.id === THIEN_TU_NPC_ID && squad?.near(player)) {
      interactingWithThienTu = true;
      feedback.onThienTu?.(squad.dialogMode());
    } else if (npc.id === LONG_BA_THIEN.id && isNearHealer()) {
      interactingWithHealer = true;
      feedback.onHealer?.(true);
    } else if (npc.id === VAN_VUONG.id && isNearVanVuong()) {
      interactingWithVanVuong = true;
      feedback.onVanVuong?.(true);
    } else if (npc.id === WAR_NPC.id && isNearWarSteward()) {
      interactingWithWarSteward = true;
      feedback.onWarSteward?.(true);
    } else if (npc.id === PHOENIX_FLAG_ID) {
      void online?.send({ type: "phoenix", intent: { type: "flag" } });
    } else if (npc.id === PHOENIX_NPC.id && isNearPhoenixHerald()) {
      interactingWithPhoenixHerald = true;
      feedback.onPhoenixHerald?.(true);
    } else if (npc.id === TONGLIEU_NPC.id && isNearTongLieuEnvoy()) {
      interactingWithTongLieuEnvoy = true;
      feedback.onTongLieuEnvoy?.(true);
    } else if (npc.id === STARTER_NPC.id && isNearStarterNpc()) {
      interactingWithStarterNpc = true;
      feedback.onStarterNpc?.(true);
    } else if (npc.id === TOKEN_NPC.id && isNearTokenNpc()) {
      interactingWithTokenNpc = true;
      feedback.onTokenNpc?.(true);
    } else if (npc.id === TATTOO_NPC.id && isNearTattooNpc()) {
      interactingWithTattooNpc = true;
      feedback.onTattooNpc?.(true);
    } else if (openForge(npc.id)) {
      return;
    } else if (npc.id === HIDDEN_WEAPON_NPC_ID && isNearHiddenWeaponNpc()) {
      interactingWithHiddenWeaponNpc = true;
      feedback.onHiddenWeaponNpc?.(true);
    } else if (isServiceNpc(npc.id) && isNearServiceNpc(npc.id)) {
      activeServiceNpc = npc.id;
      feedback.onServiceNpc?.(npc.id, true);
    } else if (npc.id === HOANINI_ID && isNearHoanini()) {
      interactingWithHoanini = true;
      feedback.onHoanini?.(true);
    } else if (npc.id === SACH_LAM.id && isNearNpc(SACH_LAM.id)) {
      sachLamApproached = true;
      speakWithSachLam(performance.now());
    } else if (npc.id === "trainer" && !squad?.fighting() && encounter?.isNearTrainer(player)) {
      interactingWithTrainer = true;
      feedback.onCombatTrainer?.(true);
    }
  }

  function canReachNpc(npc: NpcDestination, position: MapPoint) {
    const range = npc.castRange ?? (npc.id === THIEN_TU_NPC_ID ? THIEN_TU_INTERACTION_RANGE : NPC_INTERACTION_RADIUS);
    return walkGoalsMatch(npc, position, range) && (!npc.activity || insideArenaBounds(toNative(position), npc.activity));
  }

  function approachNpc(npc: NpcDestination) {
    lastGroundClick = undefined;
    const approach = plannedWalk?.npc ?? (!plannedWalk && (path.length || onlineWalk) ? approachingNpc : undefined);
    if (approach?.id === npc.id && approach.auto === npc.auto &&
      approach.castRange === npc.castRange && walkGoalsMatch(approach, npc, GROUND_DESTINATION_TOLERANCE)) return true;
    const spacing = npc.castRange === undefined ? (mounted ? 1.9 : 1.5) : Math.max(0.15, npc.castRange - 0.25);
    const live = online?.current();
    const confirmed = live?.map === assets.mapId ? toWorldPoint(layout.bounds, live.position) : undefined;
    const stoppingNpcWalk = (npc.id === LONG_BA_THIEN.id || isServiceNpc(npc.id)) &&
      (sentDirection.x || sentDirection.z || stopMotion);
    if ((npc.castRange !== undefined || (!onlineWalk && !live?.walkGoal && !stoppingNpcWalk)) &&
        canReachNpc(npc, player) && (!online || (confirmed && canReachNpc(npc, confirmed)))) {
      clearWalk();
      waypointTime = 0;
      waypoint.visible = false;
      arriveAtNpc(npc);
      return true;
    }
    const angle = Math.atan2(player.z - npc.z, player.x - npc.x);
    const goals: MapPoint[] = [];
    for (const offset of NPC_APPROACH_OFFSETS) {
      const side = angle + offset * Math.PI / 4;
      let goal = { x: npc.x + Math.cos(side) * spacing, z: npc.z + Math.sin(side) * spacing };
      if (npc.activity) {
        const { minX, maxX, minZ, maxZ } = npc.activity;
        const point = toNative(goal);
        // Leave room for the server to finish the walk on the inside of the boundary.
        goal = toWorldPoint(layout.bounds, {
          x: THREE.MathUtils.clamp(point.x, minX + 0.3, maxX - 0.3),
          z: THREE.MathUtils.clamp(point.z, minZ + 0.3, maxZ - 0.3),
        });
        if (!canReachNpc(npc, goal)) continue;
      }
      if (navigation.canStand(goal.x, goal.z)) goals.push(goal);
    }
    return planWalk(npc, goals, route => {
      if (!route.length) {
        if (!npc.auto) showWaypoint(npc, false);
        return false;
      }
      setRoute(route);
      approachingNpc = npc;
      waypointTime = 0;
      waypoint.visible = false;
      return true;
    }, npc);
  }

  function approachLoot(id: string) {
    const point = hunt?.lootPosition(id);
    if (!point || encounter?.canMove() === false) return false;
    encounter?.stopDefaultAttack();
    suspendWalkingKeys();
    return approachNpc({ ...point, id: "loot:" + id, castRange: SONGSHAN_PICKUP_RANGE });
  }

  function approachCombatTrainer() {
    if (!encounter || !encounter.canMove()) return false;
    const point = encounter.trainer;
    suspendWalkingKeys();
    return approachNpc({ x: point.x, z: point.z, id: "trainer" });
  }

  function duelTarget(id: MobRecipient): MapPoint | undefined {
    if (!isDuelRecipient(id) || !combat) return;
    const peerId = id.slice(9);
    // On the battlefield the server brings a rival into the fight once they are chosen.
    if (inWar ? !remotePlayers?.isRival(peerId) : !isHostileTarget(combat.current(), id)) return;
    return remotePlayers?.position(peerId);
  }

  function attackTarget(point: MapPoint, id: "dummy" | MobRecipient) {
    const skill = encounter?.defaultAttackSkill();
    if (!encounter || !skill) return;
    encounter.lockDefaultAttack();
    if (encounter.canMove() && skill.range.max > 0 &&
        (!skill.requiresWeapon || combat?.current().player.armed) && !combat?.current().mounted) {
      suspendWalkingKeys();
      const activity = isMobRecipient(id) ? hunt?.target(id.slice(4))?.activity : undefined;
      approachNpc({ ...point, id, castRange: combat ? skillReach(combat.current(), skill) : skill.range.max, activity });
    } else encounter.attackDefault(performance.now(), id);
  }

  function stopAutoMovement() {
    if (plannedWalk?.npc?.auto) cancelWalkPlan();
    if (!approachingNpc?.auto) return;
    clearWalk();
  }

  function pickupLoot(id: string, accept: () => boolean) {
    if (paused || networkPaused || (combat?.current().player.hp ?? 1) <= 0) return false;
    const taken = hunt?.pickup(id, player, accept) ?? false;
    return taken;
  }

  function waitForAutoInventory(pending: Promise<boolean>, onFailure?: () => void) {
    autoInventoryPending = true;
    function finish(ok: boolean) {
      autoInventoryPending = false;
      if (!ok) onFailure?.();
    }
    void pending.then(finish, () => finish(false));
  }

  function updateAuto(now: number) {
    if (!auto || !combat) return;
    const settings = auto.settings();
    const state = combat.current();
    if (!settings.enabled || state.player.hp <= 0 || state.flight || combatDisorientation(state, now)) {
      stopAutoMovement();
      return;
    }
    if (approachingNpc?.auto === "loot" && (!settings.loot || !hunt?.loot(String(approachingNpc.id).slice(5)))) {
      stopAutoMovement();
    }
    if (approachingNpc?.auto === "attack" && (!settings.attack || state.mounted ||
      !(songshan?.target(String(approachingNpc.id).slice(4))?.hp))) stopAutoMovement();

    // Check again on the frame recovery ends so a repeating attack keeps its animation phase.
    if (autoInventoryPending || !shouldCheckAuto(now, lastAutoAt, state.recoveryUntil)) return;
    lastAutoAt = now;
    const current = () => !paused && !networkPaused && !listeners.signal.aborted && auto.settings() === settings &&
      combat.current().player.hp > 0 && !combat.current().flight && !combatDisorientation(combat.current(), performance.now());
    const recovery = auto.recover(settings, current);
    if (recovery) {
      waitForAutoInventory(recovery);
      return;
    }

    if (!songshan || !hunt || !encounter || state.cast || state.recoveryUntil > now ||
      jump || pointer || keys.size || suspendedKeys.size || plannedWalk || petGroundAim || encounter.aimingAtGround() ||
      (path.length && !approachingNpc?.auto) || (openLoot && !settings.loot)) return;

    if (settings.loot) {
      if (approachingNpc?.auto === "loot") return;
      const bags = nearbyAutoTargets(songshan.bags(), state.position);
      for (const { target: bag, distance } of bags) {
        if (now >= bag.expiresAt || (autoBagRetryAt.get(bag) ?? 0) > now) continue;
        if (distance <= SONGSHAN_PICKUP_RANGE) {
          stopAutoMovement();
          encounter.stopDefaultAttack();
          waitForAutoInventory(auto.pickup(bag, accept =>
            current() && hunt.loot(bag.id) === bag && pickupLoot(bag.id, accept)), () => {
            if (current()) autoBagRetryAt.set(bag, performance.now() + 3_000);
          });
          return;
        }
        if (!encounter.canMove()) continue;
        const point = toWorldPoint(layout.bounds, bag.position);
        if (approachNpc({ ...point, id: "loot:" + bag.id, castRange: SONGSHAN_PICKUP_RANGE, auto: "loot" })) {
          encounter.stopDefaultAttack();
          return;
        }
        autoBagRetryAt.set(bag, now + 3_000);
      }
    }

    if (!settings.attack || state.mounted || approachingNpc?.auto === "attack") return;
    const defaultSkill = combat.defaultAttackSkill();
    const available = autoAttackOptions(combat.catalog, state.schoolId);
    const skills = settings.skills.flatMap(id => available.find(skill => skill.id === id) ?? []);
    if (defaultSkill && !skills.includes(defaultSkill)) skills.push(defaultSkill);
    const approachSkill = defaultSkill ?? skills[0];
    const mobs = nearbyAutoTargets(songshan.mobs(), state.position);
    for (const { target: mob, distance } of mobs) {
      const id: MobRecipient = `mob:${mob.id}`;
      if (!mob.hp || !state.mobs?.[id]) continue;
      const targetState = { ...state, selectedTarget: id };
      const skill = skills.find(skill => canStartSkill(targetState, skill, now));
      if (skill) {
        encounter.select(id);
        if (skill.id === defaultSkill?.id) combat.attackDefault(now);
        else combat.cast(skill.id, now);
        return;
      }
      if (!approachSkill || approachSkill.range.max <= 0 || distance <= skillReach(state, approachSkill) ||
        (approachSkill.requiresWeapon && !state.player.armed) || !encounter.canMove()) continue;
      const point = toWorldPoint(layout.bounds, mob.position);
      if (approachNpc({ ...point, id, castRange: skillReach(state, approachSkill), auto: "attack" })) {
        encounter.select(id);
        return;
      }
    }
  }

  function npcIsObstructed(distance: number) {
    const previousFar = raycaster.far;
    raycaster.far = distance - 0.025;
    const blocked = raycaster.intersectObjects(pickObstructions(raycaster), false).some(hit => {
      const mesh = hit.object as THREE.Mesh;
      for (let object: THREE.Object3D | null = mesh; object; object = object.parent) {
        if (!object.visible) return false;
      }
      const material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
      return material?.visible && material.opacity > 0 && !material.transparent;
    });
    raycaster.far = previousFar;
    return blocked;
  }

  function updateCamera(delta: number) {
    const yawOffset = yaw - cameraYaw;
    const angle = Math.atan2(Math.sin(yawOffset), Math.cos(yawOffset));
    cameraYaw = Math.abs(angle) <= CAMERA_SETTLE_EPSILON ? yaw : cameraYaw + angle * (1 - Math.exp(-delta * 15));
    cameraPitch = dampCameraValue(cameraPitch, pitch, 15, delta);
    cameraZoom = dampCameraValue(cameraZoom, zoom, 14, delta);
    cameraMount = dampCameraValue(cameraMount, Number(mounted), 14, delta);

    const closeUp = 1 - THREE.MathUtils.smoothstep(cameraZoom, MIN_ZOOM, CLOSE_ZOOM_START);
    const portrait = camera.aspect < 0.9;
    const distance = (cameraZoom + 1.8 * closeUp * cameraMount) * (portrait ? 1.15 : 1);
    const viewPitch = cameraPitch * (1 - 0.4 * closeUp);
    const horizontal = Math.cos(viewPitch) * distance;
    const characterHeight = THREE.MathUtils.lerp(1.2, 2.1, cameraMount);
    const cameraHeight = THREE.MathUtils.lerp(1.55, characterHeight, closeUp);
    const followRate = THREE.MathUtils.lerp(12, 20, closeUp);
    followCameraPoint(cameraAnchor, player, followRate, delta);
    camera.position.set(
      cameraAnchor.x + Math.sin(cameraYaw) * horizontal,
      cameraAnchor.y + cameraHeight + Math.sin(viewPitch) * distance,
      cameraAnchor.z + Math.cos(cameraYaw) * horizontal,
    );
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.65);
    const ahead = (portrait ? 3.5 : 2.5) * (1 - closeUp);
    const wideAimHeight = THREE.MathUtils.lerp(2.15, 2.4, cameraMount);
    const aimHeight = THREE.MathUtils.lerp(wideAimHeight, characterHeight, closeUp);
    target.set(cameraAnchor.x - Math.sin(cameraYaw) * ahead,
      cameraAnchor.y + aimHeight, cameraAnchor.z - Math.cos(cameraYaw) * ahead);
    const focusRate = THREE.MathUtils.lerp(8, 18, closeUp);
    followCameraPoint(focus, target, focusRate, delta);
    camera.lookAt(focus);
    occlusionTarget.set(player.x, player.y + stance.position.y + (mounted ? 2.05 : 1.25), player.z);
    cameraOcclusion.update(camera.position, occlusionTarget, delta, 0.65);
  }

  function applyRenderResolution() {
    const scale = display.adaptiveResolution ? adaptiveResolution.scale : 1;
    renderer.setDrawingBufferSize(viewportWidth, viewportHeight, maxPixelRatio * scale);
  }

  function resize(forceResolution = false) {
    if (portrait.matches) return;
    viewportDevicePixelRatio = window.devicePixelRatio;
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    const highQuality = display.quality === "high";
    const pixelLimit = mobile ? Math.min(graphics.pixels, highQuality ? 850_000 : 760_000) : graphics.pixels;
    const ratioLimit = mobile ? Math.min(graphics.pixelRatio, highQuality ? 1.35 : 1.3) : graphics.pixelRatio;
    const limit = Math.min(viewportDevicePixelRatio, ratioLimit, Math.sqrt(pixelLimit / (width * height)));
    if (!forceResolution && width === viewportWidth && height === viewportHeight && limit === maxPixelRatio) return;
    viewportWidth = width;
    viewportHeight = height;
    maxPixelRatio = limit;
    camera.aspect = width / height;
    camera.fov = camera.aspect < 0.9 ? 55 : 47;
    camera.updateProjectionMatrix();
    adaptiveResolution.reset(performance.now(), true);
    applyRenderResolution();
    if (startedRendering && paused && !renderer.getContext().isContextLost()) renderer.render(scene, camera);
  }

  function setDisplaySettings(next: DisplaySettings) {
    const resetResolution = next.quality !== display.quality || next.adaptiveResolution !== display.adaptiveResolution;
    const changedEffects = next.effects !== display.effects;
    const changedShadows = next.shadows !== display.shadows;
    const changedBrightness = next.brightness !== display.brightness;
    const changedFiltering = next.textureFiltering !== display.textureFiltering;
    display = next;
    scene.fog = next.fog ? sceneFog : null;
    if (changedShadows) lighting.setShadowQuality(GRAPHICS_PROFILES[next.shadows].shadowSize);
    if (changedBrightness) lighting.setBrightness(next.brightness);
    if (changedFiltering) setTextureFiltering(next.textureFiltering);
    if (changedEffects) {
      effects = GRAPHICS_PROFILES[next.effects];
      effectLighting.setQuality(next.effects);
      mount?.actor.setEffectsEnabled(effects.actorEffects);
      outfit?.flowLight?.setEnabled(effects.actorEffects);
      avatarAppearance.update(0, effects.actorEffects);
    }
    if (resetResolution) {
      graphics = GRAPHICS_PROFILES[next.quality];
      resize(true);
    } else if (changedEffects || changedShadows || changedFiltering) {
      adaptiveResolution.reset(performance.now());
    }
  }

  function setTextureFiltering(level: GraphicsQuality) {
    const anisotropy = Math.max(1, Math.min(TEXTURE_ANISOTROPY[level], renderer.capabilities.getMaxAnisotropy()));
    for (const [texture, originalFilter] of cityColorMaps) {
      const minFilter = level === "low" && originalFilter === THREE.LinearMipmapLinearFilter
        ? THREE.LinearMipmapNearestFilter : originalFilter;
      if (texture.minFilter === minFilter && texture.anisotropy === anisotropy) continue;
      texture.minFilter = minFilter;
      texture.anisotropy = anisotropy;
      texture.needsUpdate = true;
    }
  }

  function reset(point = spawn) {
    player.set(point.x, heightAt(point.x, point.z), point.z);
    movementPlayback.clear();
    lastMotionView = undefined;
    stopMotion = undefined;
    clearWalk();
    settlingWalk = false;
    lastGroundClick = undefined;
    pitch = START_PITCH;
    zoom = START_ZOOM;
    heading = online?.current()?.heading ?? layout.heading ?? Math.PI;
    yaw = START_YAW;
    cameraYaw = yaw;
    cameraPitch = pitch;
    cameraZoom = zoom;
    cameraMount = Number(mounted);
    cameraAnchor.copy(player);
    moveAmount = 0;
    moving = false;
    jump = undefined;
    cityNpcs.select();
    waypointTime = 0;
    waypoint.visible = false;
    keys.clear();
    suspendedKeys.clear();
    encounter?.cancelGroundTarget();
    encounter?.select(null);
    encounter?.update(performance.now(), player, false);
    playerGroup.rotation.y = heading;
    pose(0);
    lighting.update(0, player, heading, mounted);
    updateCamera(10);
  }

  function syncMount() {
    const next = !!mount && combat?.current().mounted === true;
    if (mount) mount.actor.root.visible = next;
    if (mounted === next) return;
    jump = undefined;
    mounted = next;
    mount?.actor.resetIdle();
    avatarAppearance.setWeaponVisible(!mounted || avatar.riderWeaponVisible());
  }

  function toggleMount() {
    if (paused || networkPaused || !combat || combatDisorientation(combat.current(), performance.now())) return;
    if (!mount) {
      feedback.onAppearanceNotice?.(mountRequest ? "Kỵ thuật đang tải." : "Hãy trang bị thú cưỡi trong Tay nải.");
      return;
    }
    if (combat.toggleMount()) jump = undefined;
    syncMount();
  }

  function releaseActor(actor: ReturnType<typeof createActor>) {
    actor.dispose();
    actor.root.removeFromParent();
    lighting.removeActor(actor.root);
    disposeScene(actor.root);
  }

  function configureRidePose() {
    if (!mount) return;
    avatar.setRidePose(mount.info, mount.actor.movementPeriod);
  }

  function releaseOutfit() {
    if (!outfit) return;
    playerStealth.dispose();
    lighting.removeActor(outfit.root);
    outfit.dispose();
    outfit = undefined;
  }

  function loadOutfit(id: EquippedAppearance["outfitId"]) {
    outfitRequest?.abort();
    outfitRequest = undefined;
    const item = shopAppearance(id);
    if (item?.category !== "outfit") {
      releaseOutfit();
      return;
    }
    const asset = shopOutfitAsset(item, assets.avatar.info.gender);
    if (!asset) {
      releaseOutfit();
      feedback.onAppearanceNotice?.("Ngoại trang này chưa có mẫu nữ trong sân thử.");
      return;
    }
    const request = new AbortController();
    outfitRequest = request;
    void loadPlayerOutfit(avatar.root, asset, request.signal).then(async resource => {
      lighting.addActor(resource.root);
      try {
        await resource.flowLight?.ready;
        await prepareAppearanceModel(resource.root, request.signal, resource.flowLight?.textures);
      } catch (error) {
        lighting.removeActor(resource.root);
        resource.dispose();
        throw error;
      }
      if (request.signal.aborted) {
        lighting.removeActor(resource.root);
        resource.dispose();
        return;
      }
      releaseOutfit();
      resource.attach();
      resource.flowLight?.setEnabled(effects.actorEffects);
      const chest = playerJoint(avatar.root, "m_Bip01_Spine1") ?? avatarHead;
      const light = chest && item.nightLightColor
        ? { chest, head: avatarHead ?? chest, color: new THREE.Color(item.nightLightColor) }
        : undefined;
      outfit = { ...resource, light };
    }).catch(() => {
      if (!request.signal.aborted) {
        releaseOutfit();
        feedback.onAppearanceNotice?.("Chưa tải được ngoại hình " + item.name + ".");
      }
    }).finally(() => {
      if (outfitRequest === request) outfitRequest = undefined;
    });
  }

  function loadMount(id: EquippedAppearance["mountId"]) {
    mountRequest?.abort();
    mountRequest = undefined;
    const item = shopAppearance(id);
    if (item?.category !== "mount") {
      combat?.dismount();
      if (mount) releaseActor(mount.actor);
      mount = undefined;
      syncMount();
      return;
    }
    const request = new AbortController();
    mountRequest = request;
    void loadMountResource("shop-appearance/mount-" + item.visualId, assets.avatar.info.gender, request.signal).then(async resource => {
      if (request.signal.aborted) {
        disposeScene(resource.model.scene);
        return;
      }
      let actor: ReturnType<typeof createActor>;
      try {
        actor = createActor(resource, true);
      } catch (error) {
        disposeScene(resource.model.scene);
        throw error;
      }
      actor.setEffectsEnabled(effects.actorEffects);
      lighting.addActor(actor.root);
      try {
        await prepareAppearanceModel(actor.root, request.signal);
      } catch (error) {
        releaseActor(actor);
        throw error;
      }
      if (request.signal.aborted) {
        releaseActor(actor);
        return;
      }
      if (mount) releaseActor(mount.actor);
      mount = { actor, info: resource.info, speed: DEFAULT_CLIENT_MOVE_SPEED * (1 + (item.speedBonus ?? 0) / 100) };
      stance.add(actor.root);
      configureRidePose();
      syncMount();
      pose(0, moving);
    }).catch(() => {
      if (!request.signal.aborted) {
        feedback.onAppearanceNotice?.("Chưa tải được thú cưỡi " + item.name + ".");
      }
    }).finally(() => {
      if (mountRequest === request) mountRequest = undefined;
    });
  }

  function setEquipmentAppearance(appearance: EquippedAppearance) {
    const before = latestAppearance;
    latestAppearance = appearance;
    if (appearance.weaponId !== before.weaponId || appearance.weaponSkinId !== before.weaponSkinId) {
      avatar.setWeapon(appearance.weaponId, appearance.weaponSkinId);
    }
    avatarAppearance.update(appearance);
    if (appearance.outfitId !== before.outfitId) loadOutfit(appearance.outfitId);
    if (appearance.mountId !== before.mountId) loadMount(appearance.mountId);
  }

  function beginJump() {
    if (jump || encounter?.canMove() === false || combat?.current().cast) return;
    const actor = (mounted && mount?.actor) || avatar;
    const source = actor.jumpAnimation(moving);
    if (!source) return;
    closePetInspectMenu();
    const { clip, durationMs, flip } = source;
    const lift = (mounted ? moving : flip) ? JUMP_RUNNING : JUMP_STILL;
    const prediction = { clip, durationMs, startedAt: performance.now(), lift };
    jump = prediction;
    if (online && syncPeerActions()) void online.send({ type: "jump" }).then(result => {
      if (!result.ok && jump === prediction) jump = undefined;
    });
  }

  function walkOnTerrain(dx: number, dz: number, limit?: { center: MapPoint; radius: number }) {
    function canTakeStep(x: number, z: number) {
      return (!limit || Math.hypot(x - limit.center.x, z - limit.center.z) <= limit.radius) &&
        (!playerTravel || playerTravel(player, { x, z })) && navigation.canStand(x, z);
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
    dx /= steps;
    dz /= steps;
    for (let step = 0; step < steps; step++) {
      const nextX = player.x + dx;
      const nextZ = player.z + dz;
      if (canTakeStep(nextX, player.z)) player.x = nextX;
      if (canTakeStep(player.x, nextZ)) {
        if (squad?.blocksGateEntry(player, { x: player.x, z: nextZ })) return false;
        player.z = nextZ;
      }
    }
    return true;
  }

  function canFollowWalk(from: MapPoint, to: MapPoint) {
    return navigation.canStand(to.x, to.z) && (!playerTravel || playerTravel(from, to)) && !squad?.blocksGateEntry(from, to);
  }

  function sendWalkRequest(now: number) {
    const walk = onlineWalk;
    if (!online || !walk || walk.sent || now < nextRouteAt) return;
    walk.sent = true;
    walk.sentViewAt = liveMap()?.serverTime;
    walk.expiresAt = now + WALK_REPLY_TIMEOUT_MS;
    nextRouteAt = now + PATH_REQUEST_INTERVAL_MS + 20;
    void online.send({ type: "goTo", point: walk.goal, hint: walk.hint }).then(result => {
      if (onlineWalk !== walk) return;
      if (result.code === "path_rate_limited") {
        walk.sent = false;
        nextRouteAt = Math.max(nextRouteAt, performance.now() + PATH_REQUEST_INTERVAL_MS);
      } else {
        walk.accepted = result.ok;
        if (result.ok) walk.stateGraceUntil = performance.now() + WALK_STATE_GRACE_MS;
      }
    }, () => { walk.accepted = false; });
  }

  function useServerWalk(walk: OnlineWalk) {
    if (walk.usePlayback) return;
    walk.usePlayback = true;
    settlingWalk = true;
    path.length = 0;
  }

  function checkWalkPrediction(view: WorldView, confirmed: MapPoint, now: number) {
    const walk = onlineWalk;
    if (!walk) return;
    // A retarget starts locally even when it is still waiting for the next network send.
    if (walk.accepted === undefined && now < walk.expiresAt) return;
    const matches = view.walkGoal && walkGoalsMatch(view.walkGoal, walk.goal, SERVER_WALK_GOAL_TOLERANCE);
    if (walk.accepted && !matches && walkGoalsMatch(view.position, walk.goal, SERVER_WALK_GOAL_TOLERANCE) && !view.walkGoal) {
      if (!walk.usePlayback && path.length) return;
    } else if (walk.accepted && !matches && (now < (walk.stateGraceUntil ?? 0)) &&
      (walk.sentViewAt === undefined || view.serverTime <= walk.sentViewAt)) return;
    if (walk.accepted && view.walkGoal) {
      if (!matches) useServerWalk(walk);
      return;
    }
    const npc = approachingNpc;
    clearWalk(false);
    if (walk.accepted && npc && canReachNpc(npc, confirmed)) approachingNpc = npc;
  }

  function syncOnlineMotion(view: WorldView, now: number) {
    if (view === lastMotionView) return;
    const last = lastMotionView;
    lastMotionView = view;
    if (view.combat.flight) {
      movementPlayback.clear();
      clearWalk();
      settlingWalk = false;
      return;
    }
    const position = toWorldPoint(layout.bounds, view.position);
    const relocated = last && view.combat.events.some(event => event.id >= last.combat.nextId && !event.source &&
      (event.kind === "relocate" || (event.kind === "cast" && event.phase === "release" && !!event.ground &&
        !!combat && findCombatSkill(combat.catalog, view.combat.schoolId, event.skillId)?.teleport)));
    const reborn = last?.combat.defeatedAt !== undefined && view.combat.defeatedAt === undefined;
    if (movementPlayback.push(position, view.serverTime, now, !!last?.combat.flight || relocated || reborn)) {
      player.set(position.x, heightAt(position.x, position.z), position.z);
      heading = view.heading;
      stopMotion = undefined;
      if (last?.combat.flight || relocated || reborn) {
        clearWalk();
        lastGroundClick = undefined;
        settlingWalk = false;
      }
    }
  }

  function tick(now: number) {
    if (paused) return;
    const frameMs = now - previous;
    const delta = Math.min(0.1, frameMs / 1000);
    // Slow machines draw fewer than ten frames a second and still have to keep up with the server's walk.
    const walkSeconds = Math.min(0.5, frameMs / 1000);
    previous = now;
    if (window.devicePixelRatio !== viewportDevicePixelRatio) resize();
    if (display.adaptiveResolution && !document.hidden && viewportWidth > 0 && adaptiveResolution.update(now, frameMs)) {
      applyRenderResolution();
    }
    updateGameClock(now);
    if (networkPaused) {
      updateCamera(delta);
      drawScene(delta, now);
      frameId = requestAnimationFrame(tick);
      return;
    }
    const live = online?.current();
    if (live?.map === assets.mapId) {
      syncOnlineMotion(live, now);
      syncPeerActions();
    }
    const combatState = combat?.current();
    const blind = combatState && combatDisorientation(combatState, now);
    if (blind && !wasBlind) {
      lastGroundClick = undefined;
      for (const key of suspendedKeys) keys.add(key);
      suspendedKeys.clear();
      keyboardIntent++;
      jump = undefined;
      waypointTime = 0;
      waypoint.visible = false;
      encounter?.cancelGroundTarget();
      cancelPetGroundAim();
      encounter?.stopDefaultAttack();
    }
    wasBlind = !!blind;
    if (encounter?.takeWalkStop()) {
      clearWalk();
      lastGroundClick = undefined;
      if (!blind) suspendWalkingKeys();
      waypointTime = 0;
      waypoint.visible = false;
    }
    const flightHeading = encounter?.updateFlight(now, player);
    const canMove = encounter?.canMove(now) ?? true;
    if (flightHeading !== undefined) heading = flightHeading;
    const attackingId = approachingNpc?.id;
    if (canMove && approachingNpc && typeof attackingId === "string" && isMobRecipient(attackingId) &&
      now >= nextChaseRefresh) {
      nextChaseRefresh = now + 300;
      const moveTarget = hunt?.target(attackingId.slice(4));
      const point = moveTarget ? toWorldPoint(layout.bounds, moveTarget.position) :
        squad?.chasePosition(attackingId) ?? duelTarget(attackingId);
      if (!point) clearWalk();
      else {
        if (Math.hypot(point.x - approachingNpc.x, point.z - approachingNpc.z) > 0.7) {
          approachNpc({ ...approachingNpc, ...point });
        }
      }
    }

    const { x: sideways, z: forward } = heldWalkingAxes(keys);
    const steering = canMove && Boolean(sideways || forward);
    direction.set(0, 0, 0);
    if (!canMove || steering) clearWalk();
    if (steering) {
      direction.set(sideways, 0, forward).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).normalize();
      lastGroundClick = undefined;
    }

    const wasMoving = moving;
    moving = false;
    const speedMultiplier = encounter?.movementMultiplier(now) ?? 1;
    const moveSpeed = ((mounted && mount?.speed) || DEFAULT_CLIENT_MOVE_SPEED) * speedMultiplier;
    const forcedPath = offlineBlindWalk?.(combatState && combatAllowsBlindWalk(combatState, now) ? blind : undefined, player, now);
    if (online) {
      const axis = direction;
      const send = steeringSend(axis, sentDirection, now - lastDirectionAt, keyboardIntent !== sentKeyboardIntent, retryDirection);
      if (steering) {
        stopMotion = undefined;
        settlingWalk = false;
      }
      if (send) {
        const releasing = !steering && Boolean(sentDirection.x || sentDirection.z);
        const renew = send === "renew";
        if (!renew) {
          sentDirection = { x: THREE.MathUtils.clamp(axis.x, -1, 1), z: THREE.MathUtils.clamp(axis.z, -1, 1) };
          sentKeyboardIntent = keyboardIntent;
          retryDirection = false;
        }
        lastDirectionAt = now;
        const requestDirection = sentDirection;
        const sent = online.send({ type: "move", direction: requestDirection, ...(renew && { renew: true }) });
        if (steering && !renew) {
          void sent.then(result => {
            // A move sent just before the server releases control must be resubmitted as a new input.
            if (sentDirection === requestDirection && (result.code === "movement_locked" || result.code === "movement_blocked")) {
              retryDirection = true;
            }
          }, () => undefined);
        }
        if (releasing && !onlineWalk && !blind) {
          // Keep the visual pose until the server confirms the stop, then settle on that position.
          const stop = { until: now + WALK_REPLY_TIMEOUT_MS, confirmed: false };
          stopMotion = stop;
          const confirm = () => { stop.confirmed = true; };
          void sent.then(confirm, confirm);
        }
      }
      if (live?.map === assets.mapId && !live.combat.flight) {
        const confirmed = toWorldPoint(layout.bounds, live.position);
        const beforeX = player.x, beforeZ = player.z;
        const stop = stopMotion;
        const settling = !!stop;
        checkWalkPrediction(live, confirmed, now);
        sendWalkRequest(now);
        const walk = onlineWalk;
        const correcting = settlingWalk;
        if (blind) {
          const position = movementPlayback.at(now) ?? confirmed;
          player.x = position.x;
          player.z = position.z;
          stopMotion = undefined;
          settlingWalk = false;
        } else if (steering) {
          const step = fitSteeringStep(player, axis.x * moveSpeed * delta, axis.z * moveSpeed * delta,
            confirmed, moveSpeed * STEERING_PREDICTION_SECONDS, delta);
          walkOnTerrain(step.x, step.z, { center: confirmed, radius: step.limit });
          heading = Math.atan2(axis.x, axis.z);
        } else if (walk && !walk.usePlayback) {
          const clear = advancePredictedWalk(player, path, moveSpeed, walkSeconds, confirmed, canFollowWalk);
          const advanced = Math.hypot(player.x - beforeX, player.z - beforeZ) > 0.0001;
          if (advanced || !path.length) walk.stall = undefined;
          else walk.stall ??= { at: now, position: live.position };
          const stall = walk.stall;
          // A gap in updates is not evidence that the server chose a different route.
          const diverged = stall && now - stall.at >= WALK_STALL_FALLBACK_MS &&
            (!live.walkGoal || !walkGoalsMatch(stall.position, live.position, SERVER_WALK_GOAL_TOLERANCE));
          if (walk.accepted && (!clear || diverged)) useServerWalk(walk);
        } else if (correcting) {
          const stopped = !canMove || !live.walkGoal;
          const position = stopped ? confirmed : movementPlayback.at(now) ?? confirmed;
          const close = Math.hypot(position.x - player.x, position.z - player.z) < 0.025;
          const blend = close ? 1 : 1 - Math.exp(-delta * 20);
          player.x = THREE.MathUtils.lerp(player.x, position.x, blend);
          player.z = THREE.MathUtils.lerp(player.z, position.z, blend);
          if (close) {
            settlingWalk = false;
            if (stopped) {
              movementPlayback.clear();
              movementPlayback.push(confirmed, live.serverTime, now);
            }
          }
        } else if (stop) {
          if (stop.confirmed || !canMove || now >= stop.until) {
            const error = Math.hypot(confirmed.x - player.x, confirmed.z - player.z);
            const blend = error < 0.025 ? 1 : 1 - Math.exp(-delta * 20);
            player.x = THREE.MathUtils.lerp(player.x, confirmed.x, blend);
            player.z = THREE.MathUtils.lerp(player.z, confirmed.z, blend);
            if (blend === 1) {
              stopMotion = undefined;
              movementPlayback.clear();
              movementPlayback.push(confirmed, live.serverTime, now);
            }
          }
        } else {
          const position = movementPlayback.at(now) ?? confirmed;
          player.x = position.x;
          player.z = position.z;
        }
        const movedX = player.x - beforeX, movedZ = player.z - beforeZ;
        if (Math.hypot(movedX, movedZ) > 0.0001) {
          moving = !!blind || (steering ? movedX * axis.x + movedZ * axis.z > 0.001 :
            !settling && (!correcting || (canMove && !!live.walkGoal)));
          if (moving && !steering) heading = !blind && correcting ? live.heading : Math.atan2(movedX, movedZ);
          player.y = heightAt(player.x, player.z);
        } else if (walk && !walk.usePlayback && walk.stall) {
          moving = now - walk.stall.at < WALK_POSE_GRACE_MS;
        }
        if (approachingNpc && !plannedWalk) {
          const reached = approachingNpc;
          const stopped = !path.length && !settlingWalk && !live.walkGoal;
          if ((reached.castRange !== undefined || stopped) && canReachNpc(reached, confirmed) && canReachNpc(reached, player)) {
            // Keep the visual stop while the server covers the last part of a predicted NPC approach.
            if (reached.castRange === undefined) approachingNpc = undefined;
            else clearWalk();
            arriveAtNpc(reached);
          }
        }
      }
    } else if (canMove || forcedPath) {
      const step = delta * (forcedPath ? DEFAULT_CLIENT_MOVE_SPEED * BLIND_WALK_SPEED_MULTIPLIER * speedMultiplier : moveSpeed);
      const oldX = player.x;
      const oldZ = player.z;
      const clear = steering ? walkOnTerrain(direction.x * step, direction.z * step)
        : advanceWalkPath(player, forcedPath ?? path, step, canFollowWalk);
      if (!clear && forcedPath) forcedPath.length = 0;
      else if (!clear) {
        if ((steering || (path[0] && squad?.blocksGateEntry(player, path[0]))) && now >= nextGateNotice) {
          feedback.onAppearanceNotice?.("Thiên Nhật và Thiên Tâm đang giữ cửa.");
          nextGateNotice = now + 3_000;
        }
        clearWalk();
      }
      moving = Math.hypot(player.x - oldX, player.z - oldZ) > 0.0001;
      if (moving) {
        heading = Math.atan2(player.x - oldX, player.z - oldZ);
        player.y = heightAt(player.x, player.z);
      }
      if (!path.length && approachingNpc && !plannedWalk) {
        const npc = approachingNpc;
        approachingNpc = undefined;
        if (canReachNpc(npc, player)) arriveAtNpc(npc);
      }
    }
    if (waypointTime > 0) {
      waypointTime -= delta;
      waypoint.rotation.z += waypointSpin * delta;
      waypoint.material.opacity = THREE.MathUtils.clamp(waypointTime / 0.3, 0, 1);
      waypoint.visible = waypointTime > 0 && !!waypoint.material.map?.image;
    }
    if (moving && !wasMoving) closePetInspectMenu();
    if (moving && approachingNpc?.id !== "dummy" &&
      !(typeof approachingNpc?.id === "string" && approachingNpc.id.startsWith("mob:"))) encounter?.stopDefaultAttack();
    const state = combat?.current();
    hunt?.update(now, delta, player, state ? state.player.hp > 0 && !combatIsStealthed(state) : true,
      state && combatStatsFor(state, "player"),
      id => combat?.current().statuses[("mob:" + id) as MobRecipient], lighting.nightAmount, effects.actorEffects, viewFrustum);
    const combatTarget = encounter?.update(now, player, moving, moving || path.length > 0 || keys.size > 0);
    const challenged = squad?.fighting();
    const clearedGate = squad?.guardsDefeated();
    squad?.update(now, delta, effects.actorEffects, lighting.nightAmount);
    syncMount();
    if (challenged && !squad?.fighting() && !combat?.current().flight) player.y = heightAt(player.x, player.z);
    const death = combat?.current().defeatedAt;
    if (death !== undefined && death !== shownDeath) {
      jump = undefined;
      player.y = heightAt(player.x, player.z);
      moving = false;
      clearWalk();
      lastGroundClick = undefined;
      keys.clear();
      suspendedKeys.clear();
      if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
      pointer = null;
      delete canvas.dataset.orbiting;
      waypointTime = 0;
      waypoint.visible = false;
      cityNpcs.select();
      encounter?.select(null);
    }
    shownDeath = death;
    updateAuto(now);
    const lanternAction = inTown && !inChallenge() && !moving && !mounted && !blind && !jump && death === undefined && !state?.flight
      ? liveMap()?.hoaDang : undefined;
    const breakCast = lanternAction?.breaking;
    const serverNow = lanternAction ? nowOnServer(now) : 0;
    const digging = hoaDangDiggingPose(breakCast, serverNow);
    if (digging && breakCast) faceNpc(toWorldPoint(layout.bounds, breakCast.position));
    else if (combatTarget && !blind) faceNpc(combatTarget);
    const rotationDelta = heading - playerGroup.rotation.y;
    playerGroup.rotation.y += Math.atan2(Math.sin(rotationDelta), Math.cos(rotationDelta))
      * (1 - Math.exp(-delta * 16));
    moveAmount = THREE.MathUtils.damp(moveAmount, Number(moving), 13, delta);
    pose(delta, moving, now, digging ?? hoaDangPlacePose(lanternAction?.placing, serverNow));
    lighting.update(delta, player, playerGroup.rotation.y, mounted, moving);

    if (interactingWithGemNpc && !isNearGemNpc()) {
      interactingWithGemNpc = false;
      feedback.onGemNpcLeave();
    }
    if (interactingWithHealer && !isNearHealer()) {
      interactingWithHealer = false;
      feedback.onHealer?.(false);
    }
    if (interactingWithVanVuong && !isNearVanVuong()) {
      interactingWithVanVuong = false;
      feedback.onVanVuong?.(false);
    }
    if (interactingWithWarSteward && !isNearWarSteward()) {
      interactingWithWarSteward = false;
      feedback.onWarSteward?.(false);
    }
    if (interactingWithPhoenixHerald && !isNearPhoenixHerald()) {
      interactingWithPhoenixHerald = false;
      feedback.onPhoenixHerald?.(false);
    }
    if (interactingWithTongLieuEnvoy && !isNearTongLieuEnvoy()) {
      interactingWithTongLieuEnvoy = false;
      feedback.onTongLieuEnvoy?.(false);
    }
    if (interactingWithStarterNpc && !isNearStarterNpc()) {
      interactingWithStarterNpc = false;
      feedback.onStarterNpc?.(false);
    }
    if (interactingWithTokenNpc && !isNearTokenNpc()) {
      interactingWithTokenNpc = false;
      feedback.onTokenNpc?.(false);
    }
    if (interactingWithTattooNpc && !isNearTattooNpc()) {
      interactingWithTattooNpc = false;
      feedback.onTattooNpc?.(false);
    }
    if (activeForge && !isNearForge(activeForge)) {
      activeForge = undefined;
      feedback.onForgeNpc?.(undefined);
    }
    if (interactingWithHiddenWeaponNpc && !isNearHiddenWeaponNpc()) {
      interactingWithHiddenWeaponNpc = false;
      feedback.onHiddenWeaponNpc?.(false);
    }
    if (activeServiceNpc !== undefined && !isNearServiceNpc(activeServiceNpc)) {
      const id = activeServiceNpc;
      activeServiceNpc = undefined;
      feedback.onServiceNpc?.(id, false);
    }
    if (interactingWithHoanini && !isNearHoanini()) {
      interactingWithHoanini = false;
      feedback.onHoanini?.(false);
    }
    if (interactingWithTrainer && !encounter?.isNearTrainer(player)) {
      interactingWithTrainer = false;
      feedback.onCombatTrainer?.(false);
    }
    if (interactingWithThienTu && !squad?.near(player)) {
      interactingWithThienTu = false;
      feedback.onThienTu?.();
    } else if (interactingWithThienTu && clearedGate !== squad?.guardsDefeated()) {
      feedback.onThienTu?.(squad?.dialogMode());
    }
    if (openLoot) {
      const point = hunt?.lootPosition(openLoot);
      const bags = hunt?.lootGroup(openLoot);
      if (!bags?.length || !point || Math.hypot(player.x - point.x, player.z - point.z) > SONGSHAN_PICKUP_RANGE ||
        (combat?.current().player.hp ?? 1) <= 0) closeLoot();
      else showLoot(bags);
    }
    const gateDistance = Math.hypot(player.x - gate.x, player.z - gate.z);
    if (gateDistance > PORTAL_RADIUS + 1) portalArmed = true;
    if (!online && !blind && feedback.onPortal && portalArmed && gateDistance <= PORTAL_RADIUS && !jump && !combat?.current().flight &&
      (combat?.current().player.hp ?? 1) > 0) {
      portalArmed = false;
      feedback.onPortal(map.destination);
      if (paused) return;
    }
    feedback.onPosition(player.x, player.z, playerGroup.rotation.y);
    updateCamera(delta);
    drawScene(delta, now);
    frameId = requestAnimationFrame(tick);
  }

  function keyDown(event: KeyboardEvent) {
    if ((paused && !networkPaused) || combat?.current().defeatedAt !== undefined || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey
      || (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, dialog, [data-equipment-panel]"))) return;
    if (Object.hasOwn(WALK_KEYS, event.code)) {
      event.preventDefault();
      if (!suspendedKeys.has(event.code) && !keys.has(event.code)) {
        closePetInspectMenu();
        keys.add(event.code);
        keyboardIntent++;
      }
      return;
    }
    if (paused || networkPaused) return;
    if (event.code === "Space") event.preventDefault();
    if (event.repeat) return;
    switch (event.code) {
      case "Space": beginJump(); break;
      case "KeyR": toggleMount(); break;
      case "KeyM": feedback.onToggleMap(); break;
    }
  }

  function keyUp(event: KeyboardEvent) {
    if (keys.delete(event.code)) keyboardIntent++;
    suspendedKeys.delete(event.code);
  }

  function petPressed(event: PointerEvent) {
    if (event.button !== 2 || event.ctrlKey || !pets || !encounter || networkPaused ||
      petGroundAim || encounter.aimingAtGround()) return;
    aim(event);
    return pets.pick(raycaster, raycaster.far, player)?.id;
  }

  function pointerDown(event: PointerEvent) {
    if (paused || portrait.matches || combat?.current().defeatedAt !== undefined) return;
    if (event.pointerType === "touch" && event.button === 0) {
      if (pointer && pointer.mode !== "touch") return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      if (touches.size >= 2) {
        pinchDistance = touchDistance();
        pinching = true;
        pointer = null;
        groundPointer = undefined;
        hoverPickPending = false;
        lastGroundClick = undefined;
      } else if (!pinching) {
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, mode: "touch" };
      }
      return;
    }
    if (pinching) return;
    if (pointer || (event.button !== 0 && event.button !== 2)) return;
    const mode = event.button === 2 ? "orbit" : "move";
    if (networkPaused && mode === "move") return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, mode, pet: petPressed(event) };
    if (mode === "orbit") canvas.dataset.orbiting = "true";
    canvas.setPointerCapture(event.pointerId);
  }

  function touchDistance() {
    const [first, second] = touches.values();
    if (!first || !second) return undefined;
    return Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
  }

  function scaleZoom(factor: number) {
    zoom = THREE.MathUtils.clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
  }

  function rememberGroundPointer(event: PointerEvent) {
    const hover = event.pointerType === "mouse" || event.pointerType === "pen";
    if (hover) groundPointer = event;
    return hover;
  }

  function pointerMove(event: PointerEvent) {
    const touch = touches.get(event.pointerId);
    if (touch) {
      touch.x = event.clientX;
      touch.y = event.clientY;
      if (pinching) {
        const distance = touchDistance();
        if (distance !== undefined && pinchDistance !== undefined) scaleZoom(pinchDistance / distance);
        pinchDistance = distance;
        return;
      }
    }
    const hover = rememberGroundPointer(event);
    if (lastGroundClick && !sameGroundPointer(lastGroundClick, event)) lastGroundClick = undefined;
    if (!pointer) {
      if (hover && !networkPaused) hoverPickPending = true;
      return;
    }
    if (event.pointerId !== pointer.id) return;
    if (pointer.mode === "orbit" && !(event.buttons & 2)) {
      pointer = null;
      delete canvas.dataset.orbiting;
      return;
    }
    const x = event.clientX - pointer.x;
    const y = event.clientY - pointer.y;
    pointer.moved += Math.hypot(x, y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pointer.mode === "move" || pointer.moved < 5) return;
    lastGroundClick = undefined;
    yaw -= x * 0.006;
    pitch = THREE.MathUtils.clamp(pitch + y * 0.004, MIN_CAMERA_PITCH, 0.93);
  }

  function aim(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointing.set((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointing, camera);
  }

  function groundAtPointer() {
    const ground = raycaster.intersectObjects(pickGround(raycaster), false)[0];
    const hit = ground?.point ?? (groundMeshes.length ? undefined : raycaster.ray.intersectPlane(plane, target));
    const distance = hit ? ground?.distance ?? hit.distanceTo(raycaster.ray.origin) : raycaster.far;
    return { hit, distance };
  }

  function updateGroundProjector(now: number) {
    if (!groundProjector || !combat) return;
    const skill = combat.groundTargetSkill();
    const { schoolId } = combat.current();
    if (petGroundAim && (skill || liveMap()?.pets?.activePetId !== petGroundAim.petId || !liveMap()?.activePet)) cancelPetGroundAim();
    const projectorSchool = petGroundAim ? 0 : schoolId;
    const radius = petGroundAim?.radius ?? skill?.area?.radius;
    if ((skill || petGroundAim) && projectorSchool !== null && groundPointer && pointer?.mode !== "orbit") {
      aim(groundPointer);
      if (Math.abs(pointing.x) <= 1 && Math.abs(pointing.y) <= 1) {
        // The terrain and bridge geometry are static. Casting still picks the exact release ray.
        if (!groundProjectorRay?.equals(raycaster.ray)) {
          groundProjectorRay ??= new THREE.Ray();
          groundProjectorRay.copy(raycaster.ray);
          const { hit } = groundAtPointer();
          groundProjectorHit = hit && groundProjectorPoint.copy(hit);
        }
        if (groundProjectorHit) {
          groundProjector.show(groundProjectorHit, projectorSchool, radius ?? 0, now);
          return;
        }
      }
    }
    groundProjector.hide();
  }

  function pickPointerTargets(limit = raycaster.far) {
    const npc = cityNpcs.pick(raycaster, limit);
    const combatHit = inTown ? encounter?.entities.pick(raycaster, npc?.distance ?? limit) : undefined;
    const pveHit = hunt?.pick(raycaster, combatHit?.distance ?? npc?.distance ?? limit);
    const bossHit = squad?.pick(raycaster, pveHit?.distance ?? combatHit?.distance ?? npc?.distance ?? limit);
    const otherDistance = bossHit?.distance ?? pveHit?.distance ?? combatHit?.distance ?? npc?.distance;
    const hoaDangHit = hoaDang?.pick(raycaster, otherDistance ?? limit);
    const cursor = hoaDangHit ? (hoaDangHit.kind === "bag" ? "loot" : "talk")
      : bossHit ? (bossHit.hostile ? "attack" : "talk")
      : pveHit ? (pveHit.kind === "mob" ? "attack" : "loot")
      : combatHit?.entity.id === "dummy" && !squad?.fighting() ? "attack" : "talk";
    return { npc, combatHit, pveHit, bossHit, hoaDangHit, cursor, entityDistance: hoaDangHit?.distance ?? otherDistance };
  }

  function updateHoverCursor(event: PointerEvent) {
    aim(event);
    const targets = pickPointerTargets();
    const peerHit = inArena || inWar ? remotePlayers?.pick(raycaster, targets.entityDistance ?? raycaster.far) : undefined;
    const rival = peerHit && (inArena || remotePlayers?.isRival(peerHit.id)) ? peerHit : undefined;
    const cursor = rival ? "attack" : targets.cursor;
    const entityDistance = rival?.distance ?? targets.entityDistance;
    if (entityDistance === undefined || groundAtPointer().distance < entityDistance || npcIsObstructed(entityDistance) ||
      pickSelf(raycaster, avatar.root, entityDistance) !== undefined) {
      delete canvas.dataset.combatCursor;
    } else {
      canvas.dataset.combatCursor = cursor;
    }
  }

  function pointerUp(event: PointerEvent) {
    if (touches.delete(event.pointerId) && pinching) {
      pinchDistance = touchDistance();
      if (!touches.size) pinching = false;
      return;
    }
    if (!pointer || event.pointerId !== pointer.id) return;
    const distance = pointer.moved + Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    const click = event.type === "pointerup" && distance < 5;
    const orbit = pointer.mode === "orbit";
    const pressedPet = pointer.pet;
    pointer = null;
    delete canvas.dataset.orbiting;
    if (!click || networkPaused || combat?.current().defeatedAt !== undefined || (orbit && event.button !== 2)) return;
    if (!orbit && combat && combatDisorientation(combat.current(), performance.now())) return;
    const previousGroundClick = lastGroundClick;
    lastGroundClick = undefined;
    const aimingAtGround = encounter?.aimingAtGround();
    const groundClick = { x: event.clientX, y: event.clientY, at: event.timeStamp, pointerType: event.pointerType };
    aim(event);
    const { hit, distance: groundDistance } = groundAtPointer();
    if (petGroundAim) {
      const { petId, skillId } = petGroundAim;
      if (orbit || hit) cancelPetGroundAim();
      if (!orbit && hit && online) void online.send({ type: "pet", intent: { type: "cast", petId, skillId, ground: toNative(hit) } });
      return;
    }
    if (aimingAtGround && encounter) {
      if (orbit) encounter.cancelGroundTarget();
      else {
        if (hit) encounter.castAt(player, hit);
        return;
      }
    }
    if (event.ctrlKey && event.button === 0 && encounter) {
      if (online) {
        if (hit && !waitingForLeap && !combat?.current().flight) {
          waitingForLeap = true;
          const finish = () => { waitingForLeap = false; };
          void online.send({ type: "leap", point: toNative(hit) }).then(finish, finish);
        }
      } else if (hit && encounter.leap(player, playerGroup.rotation.y, hit)) {
        clearWalk();
        suspendWalkingKeys();
      }
      return;
    }
    const { npc, combatHit, pveHit, bossHit, hoaDangHit, entityDistance } = pickPointerTargets(groundDistance);
    const peerHit = encounter && !inChallenge() ? remotePlayers?.pick(raycaster, entityDistance ?? groundDistance) : undefined;
    // Interactable world targets keep their click even when a pet crosses in front of them.
    const releasePet = orbit && !aimingAtGround && pressedPet && (entityDistance === undefined || npcIsObstructed(entityDistance))
      ? pets?.pick(raycaster, peerHit?.distance ?? entityDistance ?? groundDistance, player) : undefined;
    const petHit = releasePet?.id === pressedPet ? releasePet : undefined;
    if (encounter || orbit) {
      const ownDistance = pickSelf(raycaster, orbit && mounted ? playerGroup : avatar.root,
        petHit?.distance ?? peerHit?.distance ?? entityDistance ?? groundDistance);
      if (ownDistance !== undefined && !npcIsObstructed(ownDistance)) {
        cityNpcs.select();
        encounter?.select("player");
        return;
      }
    }
    if (petHit && encounter && !npcIsObstructed(petHit.distance)) {
      cityNpcs.select();
      encounter.select(petHit.id);
      inspectedPet = petHit.id;
      petInspectMenuOpen = true;
      feedback.onPetInspect?.(petHit.id, { x: event.clientX, y: event.clientY });
      return;
    }
    if (peerHit && encounter && !npcIsObstructed(peerHit.distance)) {
      cityNpcs.select();
      const rival = duelRecipient(`peer:${peerHit.id}`);
      const point = duelTarget(rival);
      encounter.select(point ? rival : `peer:${peerHit.id}`);
      if (point && !orbit) attackTarget(point, rival);
      return;
    }
    const flagHit = orbit ? undefined : phoenixScene?.pick(raycaster, entityDistance ?? groundDistance);
    if (flagHit) {
      cityNpcs.select();
      encounter?.select(null);
      suspendWalkingKeys();
      approachNpc({ ...flagHit.point, id: PHOENIX_FLAG_ID });
      return;
    }
    if (!orbit && hoaDangHit && !npcIsObstructed(hoaDangHit.distance)) {
      cityNpcs.select();
      encounter?.select(null);
      suspendWalkingKeys();
      approachNpc(hoaDangHit);
      return;
    }
    if (orbit) {
      const target: "dummy" | MobRecipient | null = bossHit ? (bossHit.hostile ? bossHit.id : null)
        : pveHit ? (pveHit.kind === "mob" ? `mob:${pveHit.id}` : null)
        : combatHit?.entity.id === "dummy" && !squad?.fighting() ? "dummy" : null;
      if (target && encounter && combat && isHostileTarget(combat.current(), target) &&
        entityDistance !== undefined && !npcIsObstructed(entityDistance)) {
        const approach = approachingNpc?.id;
        if (approach === "dummy" || (typeof approach === "string" && isMobRecipient(approach))) approachingNpc = undefined;
        cityNpcs.select();
        encounter.select(target);
        return;
      }
      if (!aimingAtGround && hit && (entityDistance === undefined || npcIsObstructed(entityDistance))) beginJump();
      return;
    }
    if (bossHit && squad && !npcIsObstructed(bossHit.distance)) {
      cityNpcs.select();
      if (bossHit.hostile) {
        encounter?.select(bossHit.id);
        attackTarget(bossHit.position, bossHit.id);
      } else {
        encounter?.select(null);
        encounter?.stopDefaultAttack();
        suspendWalkingKeys();
        approachNpc(squad.placement());
      }
      return;
    }
    if (pveHit && !npcIsObstructed(pveHit.distance) && hunt) {
      if (pveHit.kind === "loot") {
        approachLoot(pveHit.id);
      } else {
        const mob = hunt.target(pveHit.id);
        if (mob) {
          const id = ("mob:" + pveHit.id) as MobRecipient;
          cityNpcs.select();
          encounter?.select(id);
          attackTarget(toWorldPoint(layout.bounds, mob.position), id);
        }
      }
      return;
    }
    if (encounter && combatHit && !squad?.fighting() && !npcIsObstructed(combatHit.distance)) {
      cityNpcs.select();
      const id = combatHit.entity.id;
      encounter.select(id === "dummy" ? "dummy" : null);
      if (id === "trainer") approachCombatTrainer();
      else if (!combat || isHostileTarget(combat.current(), "dummy")) attackTarget(encounter.dummy, "dummy");
      return;
    }
    if (npc && !npcIsObstructed(npc.distance)) {
      encounter?.select(null);
      cityNpcs.select(npc.actor);
      if (npc.actor.placement.id === LONG_BA_THIEN.id || npc.actor.placement.id === VAN_VUONG.id ||
          npc.actor.placement.id === HOANINI_ID || npc.actor.placement.id === WAR_NPC.id || npc.actor.placement.id === PHOENIX_NPC.id || npc.actor.placement.id === TONGLIEU_NPC.id || npc.actor.placement.id === STARTER_NPC.id || npc.actor.placement.id === TOKEN_NPC.id || npc.actor.placement.id === TATTOO_NPC.id || forgeServiceOf(npc.actor.placement.id) || npc.actor.placement.id === HIDDEN_WEAPON_NPC_ID ||
          isServiceNpc(npc.actor.placement.id)) suspendWalkingKeys();
      if (!npc.actor.placement.patrol) approachNpc(npc.actor.placement);
      return;
    }
    cityNpcs.select();
    if (!hit) return;
    // Once the click resolves to terrain, keep the walk goal for repeated clicks at the same screen point.
    const walkingToDestination = (!!plannedWalk && !plannedWalk.npc) || (!!groundDestination && (path.length > 0 || !!onlineWalk));
    if (!event.ctrlKey && previousGroundClick && repeatsGroundClick(previousGroundClick, groundClick, walkingToDestination)) {
      lastGroundClick = { ...previousGroundClick, at: groundClick.at };
      return;
    }
    goTo(hit.x, hit.z, groundClick);
  }

  function showLoot(bags: readonly SongshanBag[]) {
    const ids = bags.map(bag => bag.id).join("|");
    if (ids === openLootIds) return;
    openLootIds = ids;
    feedback.onLoot?.(bags);
  }

  function closeLoot() {
    if (openLoot === undefined) return;
    openLoot = undefined;
    openLootIds = "";
    feedback.onLoot?.(null);
  }

  function clearPointerInteraction() {
    const captured = new Set(touches.keys());
    if (pointer) captured.add(pointer.id);
    pointer = null;
    touches.clear();
    pinchDistance = undefined;
    pinching = false;
    groundPointer = undefined;
    hoverPickPending = false;
    lastGroundClick = undefined;
    delete canvas.dataset.orbiting;
    for (const id of captured) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
  }

  function suspendInput(preserveWalking = false) {
    closePetInspection();
    cancelPetGroundAim();
    movementPlayback.clear();
    lastMotionView = undefined;
    stopMotion = undefined;
    clearWalk();
    settlingWalk = false;
    nextRouteAt = 0;
    lastGroundClick = undefined;
    lastDirectionAt = -Infinity;
    sentDirection = { x: 0, z: 0 };
    if (liveMap()?.hoaDang?.breaking || liveMap()?.hoaDang?.placing) pose(0);
    worldAudio?.pause(combat?.current());
    diggingSound?.stop();
    stopHoaniniSpeech();
    if (!combat?.current().mounted) combat?.dismount();
    if (!preserveWalking) {
      keys.clear();
      suspendedKeys.clear();
    }
    clearPointerInteraction();
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  window.addEventListener("keydown", keyDown, { signal });
  window.addEventListener("keyup", keyUp, { signal });
  window.addEventListener("blur", () => {
    keys.clear();
    suspendedKeys.clear();
    clearPointerInteraction();
  }, { signal });
  portrait.addEventListener("change", () => {
    clearPointerInteraction();
    keys.clear();
    suspendedKeys.clear();
    resize();
  }, { signal });
  canvas.addEventListener("pointerenter", rememberGroundPointer, { signal });
  canvas.addEventListener("pointerdown", pointerDown, { signal });
  canvas.addEventListener("pointermove", pointerMove, { signal });
  canvas.addEventListener("pointerleave", () => {
    groundPointer = undefined;
    lastGroundClick = undefined;
    delete canvas.dataset.combatCursor;
  }, { signal });
  canvas.addEventListener("pointerup", pointerUp, { signal });
  canvas.addEventListener("pointercancel", pointerUp, { signal });
  canvas.addEventListener("lostpointercapture", pointerUp, { signal });
  canvas.addEventListener("contextmenu", event => event.preventDefault(), { signal });
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    lastGroundClick = undefined;
    const mode = event.deltaMode;
    const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
    scaleZoom(Math.exp(event.deltaY * unit * 0.0009));
  }, { signal, passive: false });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    cancelAnimationFrame(frameId);
    worldAudio?.pause(combat?.current());
    feedback.onContextLost();
  }, { signal });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) adaptiveResolution.reset(performance.now());
  }, { signal });
  const observer = new ResizeObserver(() => resize());
  observer.observe(canvas);
  resize();
  if (equipment) setEquipmentAppearance(equipment);
  updateGameClock(performance.now());
  reset();
  updateCityNpcVisibility(inChallenge());
  feedback.onPosition(player.x, player.z, playerGroup.rotation.y);

  function startRendering() {
    if (signal.aborted || renderer.getContext().isContextLost()) return;
    startedRendering = true;
    if (paused) return;
    drawScene();
    previous = performance.now();
    adaptiveResolution.reset(previous);
    frameId = requestAnimationFrame(tick);
  }

  // Compile the static map, including currently culled meshes, while the loading screen is visible.
  const ready = renderer.compileAsync(scene, camera).then(startRendering, startRendering);

  return {
    ready,
    goTo,
    previewCast(skillId: number, ground?: MapPoint) {
      if (!paused && !networkPaused) return encounter?.previewCast(skillId, performance.now(), ground);
    },
    captureSteeringStop() {
      if (!keys.size) return;
      const intent = keyboardIntent;
      return () => { if (intent === keyboardIntent) suspendWalkingKeys(); };
    },
    goToGuidePoint(point: MapPoint, serviceNpc?: ServiceNpcId) {
      if (serviceNpc !== undefined && inTown) {
        const npc = cityNpcs.locate(serviceNpc);
        if (!npc) return false;
        suspendWalkingKeys();
        return approachNpc({ ...npc, id: serviceNpc });
      }
      const target = toWorldPoint(layout.bounds, point);
      return goTo(target.x, target.z);
    },
    /** Runs to the banner on the ground and lifts it. */
    takePhoenixFlag() {
      const point = phoenixScene?.flagPoint();
      if (!point) return false;
      suspendWalkingKeys();
      return approachNpc({ ...point, id: PHOENIX_FLAG_ID });
    },
    /** Runs to a bag on the ground and opens it. */
    openLootBag: approachLoot,
    guideDestinations() {
      if (inArena) return [];
      if (inPhoenix) return listPhoenixGuideDestinations();
      if (inTongLieu) return listTongLieuGuideDestinations();
      if (inWar) return listWarGuideDestinations();
      if (!inTown) {
        return listSongshanGuideDestinations(layout.bounds, player, assets.songshan?.placements ?? [],
          liveMap()?.mobs ?? songshan?.mobs(), liveMap()?.bachLamHyMap === "songshan");
      }
      const trainer = encounter?.entities.entities.trainer;
      const npcs = cityNpcs.placements();
      const placements = trainer ? [...npcs, {
        id: trainer.id, name: trainer.name,
        x: trainer.root.position.x, z: trainer.root.position.z,
      }] : npcs;
      return listLuoyangGuideDestinations(layout.bounds, placements);
    },
    takeLoot(id: string, accept: () => boolean) {
      return !!openLoot && !!hunt?.lootGroup(openLoot).some(bag => bag.id === id) && pickupLoot(id, accept);
    },
    closeLoot,
    stopAutoMovement,
    goToGate: () => goTo(gate.x, gate.z),
    relocate(point: MapPoint) {
      syncMount();
      reset(toWorldPoint(layout.bounds, point));
      feedback.onPosition(player.x, player.z, playerGroup.rotation.y);
    },
    suspendNetwork() {
      networkPaused = true;
      if (!paused) suspendInput(true);
    },
    walkingKeys: () => [...keys],
    pause(preserveWalking = false) {
      paused = true;
      suspendInput(preserveWalking);
      cancelAnimationFrame(frameId);
    },
    resume() {
      if (!paused && !networkPaused) return;
      const now = performance.now();
      const view = online?.current();
      if (view?.map === assets.mapId) syncOnlineMotion(view, now);
      networkPaused = false;
      if (!paused) return;
      paused = false;
      if (!startedRendering) return;
      previous = now;
      adaptiveResolution.reset(previous);
      frameId = requestAnimationFrame(tick);
    },
    toggleMount,
    isNearGemNpc,
    isNearHealer,
    isNearCombatTrainer: () => !squad?.fighting() && (encounter?.isNearTrainer(player) ?? false),
    beginThienTu() {
      if (paused || networkPaused || squad?.dialogMode() !== "challenge" || !squad.near(player)) return false;
      if (online) online.send({ type: "challenge" });
      else {
        combat?.dismount();
        syncMount();
        if (!squad.begin(player, performance.now())) return false;
      }
      interactingWithThienTu = false;
      feedback.onThienTu?.();
      if (onlineWalk && !onlineWalk.usePlayback && !path.length) approachingNpc = undefined;
      else clearWalk();
      lastGroundClick = undefined;
      return true;
    },
    selectPlayer: () => encounter?.select("player"),
    preloadPet: (speciesId: string, petId?: string) => pets?.preload(speciesId, effects.actorEffects, petId),
    selectPet(id: PetRecipient) {
      if (!pets?.canInspect(id, player)) return;
      cityNpcs.select();
      encounter?.select(id);
    },
    clearCombatTarget() {
      closePetInspection();
      encounter?.select(null);
    },
    closePetInspection,
    aimPetSkill(petId: string, skillId: number, radius: number) {
      const view = liveMap();
      if (paused || networkPaused || !online || !view?.activePet || view.pets?.activePetId !== petId ||
          combatDisorientation(view.combat, performance.now())) return false;
      encounter?.cancelGroundTarget();
      encounter?.stopDefaultAttack();
      petGroundAim = { petId, skillId, radius };
      feedback.onPetGroundAim?.(skillId);
      return true;
    },
    cancelPetGroundAim,
    setDisplaySettings,
    jumpToGameHour,
    setEquipmentAppearance,
    setPlayerAppearance(appearance: LuoyangAppearance) {
      appearanceRequest?.abort();
      const request = new AbortController();
      appearanceRequest = request;
      void updatePlayerAppearance(avatar.root, appearance, request.signal).catch(() => {
        if (!request.signal.aborted) feedback.onAppearanceNotice?.("Chưa tải được diện mạo.");
      });
    },
    dispose() {
      cancelAnimationFrame(frameId);
      cancelWalkPlan();
      worldAudio?.pause();
      diggingSound?.stop();
      stopHoaniniSpeech();
      listeners.abort();
      clearPointerInteraction();
      delete canvas.dataset.combatCursor;
      observer.disconnect();
      outfitRequest?.abort();
      mountRequest?.abort();
      appearanceRequest?.abort();
      playerStealth.dispose();
      avatarAppearance.dispose();
      avatar.dispose();
      releaseOutfit();
      if (mount) releaseActor(mount.actor);
      cameraOcclusion.dispose();
      cityNpcs.dispose();
      remotePlayers?.dispose();
      closePetInspection();
      cancelPetGroundAim();
      pets?.dispose();
      encounter?.dispose();
      squad?.dispose();
      environment.dispose();
      portalEffect?.dispose();
      phoenixScene?.dispose();
      tongLieuScene?.dispose();
      hunt?.dispose();
      nightSky?.dispose();
      groundProjector?.dispose();
      effectLighting.dispose();
      hoaDang?.dispose();
      diggingEffects?.dispose();
      if (hoaDangDigging?.tool) disposeScene(hoaDangDigging.tool.scene);
      lighting.dispose();
      disposeScene(scene, [reachable, unreachable, ...(assets.lightStep?.ribbons ? [assets.lightStep.ribbons.texture] : [])]);
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    },
  };
}
