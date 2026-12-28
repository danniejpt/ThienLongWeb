import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { lightStepArcHeight, lightStepGroundHeight, planLightStepAnimation, sampleLightStepAnimation } from "@/lib/lac-duong-combat/light-step";
import type { LuoyangAppearance } from "@/lib/luoyang-character";
import { guildName, type GuildId } from "@/lib/luoyang-online/guilds";
import { sideName, type SideId } from "./tonglieu-map";
import { CHALLENGING_TITLE, type OnlinePlayer } from "@/lib/luoyang-online/presence";
import { createActor, hoaDangDiggingPose, hoaDangPlacePose, releaseElapsed, type ActorPoseSample } from "./actor";
import { applyHairColor, fitPlayerActions, playerJoint } from "./character-model";
import { disposeScene, loadMountResource, loadPlayerOutfit, registerRoleBody, loadPlayerResource, loadPlayerStealthClips, type ActorResource, type HoaDangDiggingAsset,
  type LightStepAsset } from "./client-assets";
import type { HitTarget } from "./combat-projectiles";
import { createCrowdLoad } from "./crowd-load";
import type { EffectLightSample } from "./effect-lighting";
import { createEquipmentAppearance, type EquippedAppearance } from "./equipment-appearance";
import { toWorldPoint } from "./game-maps";
import { hideBareBones, outlineSkin, shareSkeletons } from "./light-rig";
import { createModelWarmup } from "./model-warmup";
import { createModelStore } from "./shared-models";
import type { LightStepRibbonPhase } from "./light-step-ribbons";
import { createMovementPlayback, MOVEMENT_PLAYBACK_DELAY_MS } from "./movement-playback";
import type { ClientPresence } from "./online-client";
import type { CityBounds, MapPoint } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { createPlayerStealthFade } from "./player-stealth";
import { shopAppearance, shopOutfitAsset } from "./shop-appearance";
import { hasWeaponShowcase } from "./weapon-showcase";

const MAX_MODEL_LOADS = 2;
const MAX_UNUSED_MODELS = 8;
/** A name is a small picture of its own. Many at once would hold up a frame. */
const LABELS_PER_FRAME = 4;
/** How long a figure that is ready waits for its outfit, so that it does not change clothes in front of the player. */
const OUTFIT_WAIT_MS = 2500;
/** By crowd level, how many players are drawn in full. The others stand as simple figures. */
const DETAILED_PLAYERS = [24, 18, 13, 9] as const;
/** In a slow crowd, players further away than this move their limbs on every other frame. */
const FULL_MOTION_RANGE_SQUARED = 9 ** 2;
/** With more players in view than this, see-through clothes are drawn in one pass instead of two. */
const CROWDED_OUTFITS = 12;
const WEAPON_EFFECT_PLAYERS = [4, 3, 2, 1] as const;
const UMBRELLA_EFFECT_PLAYERS = [2, 1, 1, 0] as const;
const WEAPON_EFFECT_RANGE_SQUARED = 18 ** 2;
const DETAIL_REFRESH_MS = 150;
const INITIAL_PEER_BUFFER_MS = 65;
const PICK_RADIUS = 0.65;
const MOUNT_HALF_STANCE = 1;
const MAX_MOUNT_PITCH = Math.PI * 0.19;
const HEAD_LABEL_OFFSET = 0.42;
const LABEL_STYLE = { color: "#3c00ff", outline: "#ffffff" };
const RIVAL_LABEL_STYLE = { color: "#ff0000", outline: "#880000" };
const EMPTY_EQUIPMENT: Readonly<EquippedAppearance> = {};

type LabelMaker = Awaited<ReturnType<typeof loadNpcLabelMaker>>;
type Source = { appearance: LuoyangAppearance; users: number; loading: boolean; retryAt: number; resource?: ActorResource };
type Actor = ReturnType<typeof createActor>;
type Visual = {
  actor: Actor;
  info: ActorResource["info"];
  dispose: () => void;
  head?: THREE.Object3D;
  bodyHeight?: number;
  weapon?: ReturnType<typeof createEquipmentAppearance>;
  weaponId?: EquippedAppearance["weaponId"];
  weaponGemId?: EquippedAppearance["weaponGemId"];
  weaponSkinId?: EquippedAppearance["weaponSkinId"];
  soulVisual?: number;
  effectsEnabled?: boolean;
};
type ShopItem = NonNullable<ReturnType<typeof shopAppearance>>;
type Accessory = {
  item: ShopItem;
  asset: string;
  request?: AbortController;
  retryAt: number;
  visual?: Visual;
  visualAsset?: string;
  clothing?: Awaited<ReturnType<typeof loadPlayerOutfit>>;
  clothingAsset?: string;
  /** The outfit is on, and the body under it is ready to draw. */
  settled?: boolean;
  nightColor?: THREE.Color;
  singlePass?: THREE.Object3D;
};
type Flight = {
  startedAt: number;
  endsAt: number;
  from: MapPoint;
  to: MapPoint;
  fromY: number;
  toY: number;
  distance: number;
  heading: number;
  clips?: readonly [string, string, string];
  animation?: ReturnType<typeof planLightStepAnimation>;
};
type Peer = {
  player: OnlinePlayer;
  appearanceKey: string;
  source: Source;
  root: THREE.Group;
  stance: THREE.Group;
  rider: THREE.Group;
  placeholder: THREE.Mesh;
  stealth: ReturnType<typeof createPlayerStealthFade>;
  motion: ReturnType<typeof createMovementPlayback<OnlinePlayer>>;
  lastMovedAt?: number;
  walkWeight: number;
  base?: Visual;
  /** Set once the figure can be drawn without a pause. It is a simple figure until then. */
  readyAt?: number;
  revealed?: boolean;
  /** Ends the loading that belongs to this player. */
  request: AbortController;
  outfit?: Accessory;
  mount?: Accessory;
  ridden?: Visual;
  headHeight?: number;
  flight?: Flight;
  flightRibbon?: LightStepRibbonPhase;
  actorFailed?: boolean;
  /** Time that passed while the limbs were held still. */
  heldMotion: number;
  label?: ReturnType<LabelMaker>;
};

type Options = {
  scene: THREE.Scene;
  bounds: CityBounds;
  heightAt: (x: number, z: number) => number;
  canStand?: (x: number, z: number) => boolean;
  avatarActions: Pick<ActorResource, "info" | "actionClips" | "skillActionGroups" | "hideWeaponGroups" | "stealthClips" | "femaleRiderActions">;
  lightStep?: LightStepAsset;
  hoaDangDigging?: HoaDangDiggingAsset;
  shade?: (root: THREE.Object3D) => void;
  unshade?: (root: THREE.Object3D) => void;
  uploadTexture?: (texture: THREE.Texture) => void;
  prepareShaders?: (root: THREE.Object3D) => Promise<unknown>;
};

type Presentation = {
  pose?: (player: OnlinePlayer, now: number, moving: boolean) => ActorPoseSample | undefined;
  selectedPeer?: string;
  /** The player's own guild while on the battlefield. */
  warGuild?: GuildId;
  /** The player's own side in a Tống Liêu match. */
  warSide?: SideId;
  effectsEnabled?: boolean;
  nightAmount?: number;
};

function appearanceKey({ gender, faceId, hairId }: LuoyangAppearance) {
  return `${gender}:${faceId}:${hairId}`;
}

function releaseSkeletons(root: THREE.Object3D) {
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse(object => { if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton); });
  for (const skeleton of skeletons) skeleton.dispose();
}

function releaseLabel(peer: Peer) {
  const sprite = peer.label?.sprite;
  if (!sprite) return;
  sprite.removeFromParent();
  sprite.material.map?.dispose();
  sprite.material.dispose();
  peer.label = undefined;
}

/** A robed standing figure in one small mesh, for players who are not drawn in full. */
function createSimpleFigure() {
  const figure = new THREE.LatheGeometry([[0.3, 0.02], [0.24, 0.45], [0.16, 0.98], [0.2, 1.12], [0.25, 1.4], [0.1, 1.5], [0.06, 1.53],
    [0.12, 1.6], [0.13, 1.7], [0.1, 1.8], [0.05, 1.86], [0, 1.88]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const { position, normal } = figure.attributes;
  const color = new THREE.Color();
  const colors: number[] = [];
  for (let index = 0; index < position.count; index++) {
    const y = position.getY(index), front = normal.getZ(index);
    // Dark hair around a face, over a pale robe with a dark belt. The shading is painted on, as the figure takes no light.
    color.set(y > 1.78 || (y > 1.5 && front < 0.35) ? 0x2b2622 : y > 1.49 ? 0xd9ac8c : y > 0.9 && y < 1.05 ? 0x4b5568 : 0xb3bccb)
      .multiplyScalar(0.72 + 0.28 * Math.max(0, front));
    colors.push(color.r, color.g, color.b);
  }
  figure.scale(1, 1, 0.75);
  return figure.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
}

function aboveHead(actor?: Actor) {
  return (actor?.standingHeadHeight ?? 1.6) + HEAD_LABEL_OFFSET;
}

export function createOnlinePlayers({ scene, bounds, heightAt, canStand, avatarActions, lightStep, hoaDangDigging, shade, unshade,
  uploadTexture, prepareShaders }: Options) {
  const controller = new AbortController();
  const models = createModelStore();
  const warmup = createModelWarmup(uploadTexture, prepareShaders);
  const layer = new THREE.Group();
  layer.name = "Người chơi trực tuyến";
  scene.add(layer);
  layer.updateWorldMatrix(true, false);

  const peers = new Map<string, Peer>();
  const sources = new Map<string, Source>();
  const placeholderShape = createSimpleFigure();
  const placeholderMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  // The loading screen compiles whatever the scene holds, so the first crowd finds the simple figure ready.
  const placeholderSample = new THREE.Mesh(placeholderShape, placeholderMaterial);
  placeholderSample.visible = false;
  layer.add(placeholderSample);
  const fittedBodyActions = new Map<LuoyangAppearance["gender"], THREE.AnimationClip[]>();
  const stealthActions = new Map<LuoyangAppearance["gender"], Promise<THREE.AnimationClip[] | undefined>>();
  const visibility = new THREE.Sphere(undefined, 3);
  const pickBounds = new THREE.Box3();
  const pickPoint = new THREE.Vector3();
  const labelAnchor = new THREE.Vector3();
  const rideAnchor = new THREE.Vector3();
  const labelHits: THREE.Intersection[] = [];
  const pendingModels: { peer: Peer; distanceSquared: number }[] = [];
  const detailed = new Set<Peer>();
  const weaponEffectPeers = new Set<Peer>();
  let nextWeaponEffectRefresh = 0;
  let nextDetailRefresh = 0;
  let detailSelection: string | undefined;
  const load = createCrowdLoad();
  let visiblePeers = 0;
  let crowdedView = false;
  let selectedPeer: string | undefined;
  let oddFrame = false;
  let makeLabel: LabelMaker | undefined;
  let labelSample: THREE.Sprite | undefined;
  let activeLoads = 0;
  let lastPresence: ClientPresence | undefined;
  let ownGuild: GuildId | undefined;
  let ownSide: SideId | undefined;
  void loadNpcLabelMaker(controller.signal).then(async make => {
    labelSample = make("0").sprite;
    await prepareShaders?.(labelSample).catch(() => undefined);
    makeLabel = make;
  }, () => {});

  const isRival = ({ player }: Peer) => ownSide ? !!player.side && player.side !== ownSide : !!ownGuild && !!player.guild && player.guild !== ownGuild;

  function trimSources() {
    const idle = [...sources].filter(([, source]) => !source.users && !source.loading);
    for (const [key, source] of idle.slice(0, Math.max(0, idle.length - MAX_UNUSED_MODELS))) {
      if (source.resource) disposeScene(source.resource.model.scene);
      sources.delete(key);
    }
  }

  function loadSource(source: Source, now: number) {
    if (activeLoads >= MAX_MODEL_LOADS || source.loading || source.resource || now < source.retryAt) return;
    const { gender } = source.appearance;
    let stealth = stealthActions.get(gender);
    if (!stealth) {
      stealth = gender === avatarActions.info.gender ? Promise.resolve(avatarActions.stealthClips)
        : loadPlayerStealthClips(controller.signal, gender).catch(() => undefined);
      stealthActions.set(gender, stealth);
    }
    source.loading = true;
    activeLoads++;
    void Promise.all([loadPlayerResource(controller.signal, source.appearance, true, models), stealth]).then(([resource, stealthClips]) => {
      if (controller.signal.aborted) disposeScene(resource.model.scene);
      else source.resource = { ...resource, stealthClips };
    }, () => { source.retryAt = performance.now() + 3000; }).finally(() => {
      source.loading = false;
      activeLoads--;
      trimSources();
    });
  }

  function releasePeer(peer: Peer) {
    peer.request.abort();
    peer.root.removeFromParent();
    releaseLabel(peer);
    peer.stealth.dispose();
    releaseAccessory(peer.outfit);
    releaseAccessory(peer.mount);
    releaseVisual(peer.base);
    peer.source.users--;
  }

  function releaseVisual(visual?: Visual) {
    if (!visual) return;
    const { actor } = visual;
    visual.weapon?.dispose();
    unshade?.(actor.root);
    actor.root.removeFromParent();
    actor.dispose();
    visual.dispose();
  }

  function releaseAccessory(accessory?: Accessory) {
    accessory?.request?.abort();
    releaseVisual(accessory?.visual);
    if (accessory?.clothing) {
      unshade?.(accessory.clothing.root);
      accessory.clothing.dispose();
    }
  }

  function syncAccessory(current: Accessory | undefined, id: number | null | undefined,
    category: ShopItem["category"], gender?: LuoyangAppearance["gender"]) {
    if (current && current.item.itemId === id) return current;
    const item = shopAppearance(id);
    const asset = item?.category === category
      ? category === "mount" ? `shop-appearance/mount-${item.visualId}` : shopOutfitAsset(item, gender)
      : undefined;
    if (!item || !asset) {
      releaseAccessory(current);
      return undefined;
    }
    if (category === "outfit" && current?.clothing) {
      current.request?.abort();
      return { item, asset, retryAt: 0, clothing: current.clothing, clothingAsset: current.clothingAsset, singlePass: current.singlePass,
        nightColor: current.nightColor };
    }
    if (category === "mount" && current?.visual) {
      current.request?.abort();
      return { item, asset, retryAt: 0, visual: current.visual, visualAsset: current.visualAsset };
    }
    releaseAccessory(current);
    return { item, asset, retryAt: 0 };
  }

  function place(peer: Peer, { x, z }: MapPoint) {
    peer.root.position.set(x, heightAt(x, z), z);
  }

  function synchronize(presence: ClientPresence | undefined) {
    const newStream = lastPresence?.stream !== presence?.stream;
    const present = new Set<string>();
    for (const player of presence?.players ?? []) {
      present.add(player.id);
      const key = appearanceKey(player.appearance);
      let peer = peers.get(player.id);
      if (peer && peer.appearanceKey !== key) {
        releasePeer(peer);
        peer = undefined;
      }
      if (!peer) {
        const source: Source = sources.get(key) ?? {
          appearance: { ...player.appearance, hairColor: "natural" }, users: 0, loading: false, retryAt: 0,
        };
        // Keep recently used appearances at the end of the cache.
        sources.delete(key);
        sources.set(key, source);
        source.users++;
        const root = new THREE.Group();
        root.name = player.name;
        const rider = new THREE.Group();
        const placeholder = new THREE.Mesh(placeholderShape, placeholderMaterial);
        const stance = new THREE.Group().add(rider);
        root.add(stance, placeholder);
        layer.add(root);
        peer = { player, appearanceKey: key, source, root, stance, rider, placeholder, request: new AbortController(), stealth: createPlayerStealthFade(stance),
          motion: createMovementPlayback<OnlinePlayer>({ coasting: true, initialDelay: INITIAL_PEER_BUFFER_MS }), walkWeight: 0, heldMotion: 0 };
        peers.set(player.id, peer);
      }

      const challengeChanged = peer.player.challenging !== player.challenging;
      if (challengeChanged || peer.player.name !== player.name) releaseLabel(peer);
      const flightEnded = !!peer.player.flight && !player.flight;
      const revived = peer.player.defeatedAt !== undefined && player.defeatedAt === undefined;
      const relocated = player.relocatedId !== undefined && player.relocatedId !== peer.player.relocatedId;
      if (peer.player.equipment !== player.equipment || !peer.base) {
        const outfitId = player.equipment?.outfitId;
        const mountId = player.equipment?.mountId;
        if ((peer.outfit && peer.outfit.item.itemId !== outfitId) || (peer.mount && peer.mount.item.itemId !== mountId)) {
          peer.stealth.dispose();
        }
        peer.outfit = syncAccessory(peer.outfit, outfitId, "outfit", player.appearance.gender);
        peer.mount = syncAccessory(peer.mount, mountId, "mount");
      }
      if (peer.base && peer.player.appearance.hairColor !== player.appearance.hairColor) {
        // The body, outfit, and mount stay bound when only the hair material changes.
        applyHairColor(peer.base.actor.root, player.appearance.hairColor);
      }
      if (peer.player.guild !== player.guild || peer.player.side !== player.side) releaseLabel(peer);
      peer.player = player;
      const point = toWorldPoint(bounds, player.position);
      if (newStream) peer.motion.clear();
      const snap = challengeChanged || player.challenging || flightEnded || relocated || revived;
      const { serverTime, receivedAt } = player.motionFrame;
      if (peer.motion.push(point, serverTime, receivedAt, snap, !!player.moving && !player.cast && !player.actionBlocked, player)) {
        place(peer, point);
        peer.root.rotation.y = player.heading;
        peer.walkWeight = 0;
        peer.lastMovedAt = undefined;
      }
    }

    for (const [id, peer] of peers) {
      if (present.has(id)) continue;
      releasePeer(peer);
      peers.delete(id);
    }
    trimSources();
  }

  function addVisual(peer: Peer, resource: ActorResource, parent: THREE.Object3D, dispose: () => void, mount = false) {
    const { actionClips, skillActionGroups, hideWeaponGroups, femaleRiderActions } = avatarActions;
    const actor = createActor(mount ? resource : { ...resource, actionClips: resource.actionClips ?? actionClips,
      skillActionGroups, hideWeaponGroups, femaleRiderActions,
      diggingClip: hoaDangDigging?.clips[peer.player.appearance.gender], diggingTool: hoaDangDigging?.tool,
      combatIdleClips: peer.source.resource?.combatIdleClips,
      stealthClips: peer.source.resource?.stealthClips },
    mount);
    const head = mount ? undefined : playerJoint(actor.root, "m_Bip01_Head");
    const bodyHeight = mount ? undefined : playerJoint(actor.root, "m_Bip01_Spine1")?.getWorldPosition(labelAnchor).y;
    const visual: Visual = { actor, info: resource.info, dispose, head,
      bodyHeight: bodyHeight === undefined ? undefined : bodyHeight - actor.root.position.y };
    parent.add(actor.root);
    shade?.(actor.root);
    hideBareBones(actor.root);
    if (!mount) outlineSkin(actor.root);
    return visual;
  }

  function addBase(peer: Peer, resource: ActorResource) {
    // Keep shared geometry and textures, but isolate skeletons and materials used by a peer's fade.
    const model = { ...resource.model, scene: clone(resource.model.scene) as THREE.Group };
    shareSkeletons(model.scene);
    const materials = new Map<THREE.Material, THREE.Material>();
    function copyMaterial(material: THREE.Material) {
      let owned = materials.get(material);
      if (!owned) {
        owned = material.clone();
        materials.set(material, owned);
      }
      return owned;
    }
    model.scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.material = Array.isArray(object.material) ? object.material.map(copyMaterial) : copyMaterial(object.material);
      }
    });
    applyHairColor(model.scene, peer.player.appearance.hairColor);
    const dispose = () => {
      releaseSkeletons(model.scene);
      for (const material of materials.values()) material.dispose();
    };
    try {
      let prepared = { ...resource, model };
      const { actionSourcePose } = resource.info;
      if (actionSourcePose && avatarActions.actionClips) {
        const { gender } = peer.player.appearance;
        let actions = fittedBodyActions.get(gender);
        if (!actions) {
          // The starter skeleton is shared by this gender's faces and hairstyles.
          actions = fitPlayerActions(resource.model.scene, avatarActions.actionClips, actionSourcePose);
          fittedBodyActions.set(gender, actions);
        }
        prepared = { ...prepared, actionClips: actions, info: { ...resource.info, actionSourcePose: undefined } };
      }
      const visual = addVisual(peer, prepared, peer.rider, dispose);
      registerRoleBody(visual.actor.root, peer.player.appearance.gender);
      peer.base = visual;
      void warmup.prepare(visual.actor.root, peer.request.signal).then(() => { peer.readyAt = performance.now(); });
    } catch {
      dispose();
      peer.actorFailed = true;
    }
  }

  function loadAccessory(peer: Peer, accessory: Accessory | undefined, now: number) {
    const base = peer.base;
    if (!base || !accessory || accessory.visualAsset === accessory.asset || accessory.clothingAsset === accessory.asset || accessory.request ||
      now < accessory.retryAt || activeLoads >= MAX_MODEL_LOADS) return;
    const request = new AbortController();
    const { asset, item } = accessory;
    accessory.request = request;
    activeLoads++;
    const load = item.category === "outfit" ? loadPlayerOutfit(base.actor.root, asset, request.signal, models).then(async outfit => {
      const { flowLight } = outfit;
      outlineSkin(outfit.root);
      shade?.(outfit.root);
      const single = crowdedView;
      if (single) setSinglePass(outfit.root, true);
      await flowLight?.ready;
      await warmup.prepare(outfit.root, request.signal, flowLight?.textures);
      if (request.signal.aborted) {
        unshade?.(outfit.root);
        outfit.dispose();
        return;
      }
      if (accessory.clothing) {
        peer.stealth.dispose();
        unshade?.(accessory.clothing.root);
        accessory.clothing.dispose();
      }
      outfit.attach();
      accessory.clothing = outfit;
      accessory.singlePass = single ? outfit.root : undefined;
      accessory.clothingAsset = asset;
      accessory.nightColor = item.nightLightColor ? new THREE.Color(item.nightLightColor) : undefined;
      // An outfit also lights the face. That is another shader.
      if (!peer.revealed) await warmup.prepare(base.actor.root, request.signal);
      accessory.settled = true;
    }) : loadMountResource(asset, peer.player.appearance.gender, request.signal, models).then(async resource => {
      const dispose = () => disposeScene(resource.model.scene);
      if (request.signal.aborted) {
        dispose();
        return;
      }
      try {
        const visual = addVisual(peer, resource, peer.stance, dispose, true);
        visual.actor.root.visible = false;
        await warmup.prepare(visual.actor.root, request.signal);
        if (request.signal.aborted) {
          releaseVisual(visual);
          return;
        }
        releaseVisual(accessory.visual);
        accessory.visual = visual;
        accessory.visualAsset = asset;
      } catch (error) {
        dispose();
        throw error;
      }
    });
    void load.catch(() => { accessory.retryAt = performance.now() + 3000; }).finally(() => {
      accessory.request = undefined;
      activeLoads--;
    });
  }

  function updateFlight(peer: Peer, current: OnlinePlayer["flight"], now: number) {
    if (!current) {
      peer.flight = undefined;
      return;
    }
    let flight = peer.flight;
    if (!flight || flight.startedAt !== current.startedAt || flight.endsAt !== current.endsAt) {
      const from = toWorldPoint(bounds, current.from), to = toWorldPoint(bounds, current.to);
      const clips = current.skillId === undefined ? undefined : lightStep?.clips[current.skillId];
      const [takeoff, glide, finish] = clips?.map(clip => lightStep?.durations.get(clip)) ?? [];
      const duration = current.endsAt - current.startedAt;
      const animation = takeoff && glide && finish && duration > 0 ? planLightStepAnimation([takeoff, glide, finish], duration) : undefined;
      flight = peer.flight = {
        startedAt: current.startedAt, endsAt: current.endsAt, from, to, clips, animation,
        fromY: heightAt(from.x, from.z), toY: heightAt(to.x, to.z),
        distance: Math.hypot(to.x - from.x, to.z - from.z), heading: Math.atan2(to.x - from.x, to.z - from.z),
      };
    }
    const { from, to, fromY, toY, distance, heading, startedAt, endsAt } = flight;
    const t = THREE.MathUtils.clamp((now - startedAt) / Math.max(1, endsAt - startedAt), 0, 1);
    const x = THREE.MathUtils.lerp(from.x, to.x, t), z = THREE.MathUtils.lerp(from.z, to.z, t);
    const base = lightStepGroundHeight(heightAt(x, z), fromY, toY, distance, t);
    const arc = t < 1 ? lightStepArcHeight(from, to, { x, z }) : 0;
    peer.root.position.set(x, base + arc, z);
    peer.root.rotation.y = heading;
    peer.lastMovedAt = undefined;
    return flight;
  }

  function moveRider(peer: Peer, active: Actor, ridden: Visual | undefined, jumpHeight: number,
    jumpPose: ActorPoseSample | undefined, moving: boolean, delta: number) {
    const { stance, rider, root } = peer;
    if (!ridden) {
      stance.rotation.x = stance.position.y = rider.rotation.y = 0;
      rider.position.set(0, jumpHeight, 0);
      return;
    }
    const { x, y, z } = root.position;
    const dx = Math.sin(root.rotation.y) * MOUNT_HALF_STANCE, dz = Math.cos(root.rotation.y) * MOUNT_HALF_STANCE;
    const front = canStand?.(x + dx, z + dz) === false ? y : heightAt(x + dx, z + dz);
    const rear = canStand?.(x - dx, z - dz) === false ? y : heightAt(x - dx, z - dz);
    const pitch = THREE.MathUtils.clamp(Math.atan2(rear - front, 2 * MOUNT_HALF_STANCE), -MAX_MOUNT_PITCH, MAX_MOUNT_PITCH);
    stance.rotation.x = THREE.MathUtils.damp(stance.rotation.x, pitch, 17, delta);
    const pitchHeight = Math.tan(stance.rotation.x) * MOUNT_HALF_STANCE;
    stance.position.y = jumpHeight + Math.max(0, front - y + pitchHeight, rear - y - pitchHeight);
    ridden.actor.update(delta, peer.walkWeight, false, moving, jumpPose);
    rider.rotation.y = ridden.actor.sampleSeat(stance, rider.position);
    if (ridden.info.riderPose !== "rideWing") {
      rider.position.sub(rideAnchor.copy(active.rideAnchor).applyQuaternion(rider.quaternion));
    }
  }

  /** Two passes sort the inside and the outside of see-through clothes. That is lost in a crowd, and it is slow. */
  function setSinglePass(root: THREE.Object3D, single: boolean) {
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material.transparent || material.side !== THREE.DoubleSide || material.forceSinglePass === single) continue;
        material.forceSinglePass = single;
        material.needsUpdate = true;
      }
    });
  }

  function limitPasses(accessory: Accessory, root: THREE.Object3D, single: boolean) {
    if ((accessory.singlePass === root) === single) return;
    accessory.singlePass = single ? root : undefined;
    setSinglePass(root, single);
  }

  /** Whether the full figure can take the place of the simple one. */
  function reveal(peer: Peer, now: number) {
    if (peer.revealed) return true;
    const { readyAt, outfit } = peer;
    if (!peer.base || readyAt === undefined) return false;
    const dressed = !outfit || outfit.settled || outfit.retryAt > 0;
    return peer.revealed = dressed || now - readyAt > OUTFIT_WAIT_MS;
  }

  function setEffects(visual: Visual | undefined, enabled: boolean) {
    if (!visual || visual.effectsEnabled === enabled) return;
    visual.effectsEnabled = enabled;
    visual.actor.setEffectsEnabled(enabled);
  }

  function updateRig(peer: Peer, player: OnlinePlayer, flight: Flight | undefined, now: number, serverNow: number, delta: number, moving: boolean,
    presentation: Presentation, camera: THREE.Camera) {
    const active = peer.base;
    if (!active) return;
    const mount = peer.mount?.visual;
    const ridden = player.mounted ? mount : undefined;
    if (mount) mount.actor.root.visible = !!ridden;
    if (ridden && peer.ridden !== ridden) {
      active.actor.setRidePose(ridden.info, ridden.actor.movementPeriod);
      ridden.actor.resetIdle();
    }
    peer.ridden = ridden;

    const { equipment = EMPTY_EQUIPMENT, jump, stealthed, inCombat } = player;
    if (active.weaponId !== equipment.weaponId || active.weaponGemId !== equipment.weaponGemId ||
        active.weaponSkinId !== equipment.weaponSkinId || active.soulVisual !== equipment.soulVisual) {
      if (active.weaponId !== equipment.weaponId || active.weaponSkinId !== equipment.weaponSkinId) {
        active.actor.setWeapon(equipment.weaponId, equipment.weaponSkinId);
      }
      active.weaponId = equipment.weaponId;
      active.weaponGemId = equipment.weaponGemId;
      active.weaponSkinId = equipment.weaponSkinId;
      active.soulVisual = equipment.soulVisual;
      if (equipment.weaponId != null || equipment.weaponSkinId != null || equipment.soulVisual !== undefined) active.weapon ??= createEquipmentAppearance(active.actor.root, { models, prepare: warmup.prepare });
      active.weapon?.update(equipment);
    }

    const effectsEnabled = presentation.effectsEnabled ?? true;
    setEffects(active, effectsEnabled);
    setEffects(ridden, effectsEnabled);
    let jumpHeight = 0;
    let jumpPose: ActorPoseSample | undefined;
    if (jump && !flight) {
      const source = (ridden?.actor ?? active.actor).jumpAnimation(jump.moving);
      const elapsedMs = now - jump.startedAt;
      if (source && elapsedMs >= 0 && elapsedMs < source.durationMs) {
        jumpPose = { clip: source.clip, elapsedMs };
        const running = ridden ? jump.moving : source.flip;
        const takeoff = running ? 0.08 : 0.12;
        const landing = running ? 0.826087 : 0.954545;
        const t = THREE.MathUtils.clamp((elapsedMs / source.durationMs - takeoff) / (landing - takeoff), 0, 1);
        jumpHeight = 4 * (running ? 2 : 1.8) * t * (1 - t);
      }
    }
    let flightPose: ActorPoseSample | undefined;
    if (flight?.animation && flight.clips) {
      const sample = sampleLightStepAnimation(flight.animation, now - flight.startedAt);
      const clip = flight.clips[sample.phase];
      flightPose = { clip, elapsedMs: sample.elapsedMs };
      if (sample.phase === 1) peer.flightRibbon = {
        key: flight.startedAt, action: clip, elapsedMs: sample.elapsedMs, clipDurationMs: flight.animation.lengths[sample.phase],
      };
    }
    moveRider(peer, active.actor, ridden, jumpHeight, jumpPose, moving, delta);
    const lanternPose = !ridden && !flight && !jumpPose && !moving && player.defeatedAt === undefined
      ? hoaDangDiggingPose(peer.player.hoaDangBreaking, serverNow) ?? hoaDangPlacePose(peer.player.hoaDangPlacing, serverNow)
      : undefined;
    const pose = flightPose ?? lanternPose ?? presentation.pose?.(player, now, moving) ?? (!ridden ? jumpPose : undefined);
    const showcase = active.weapon?.showcasePose(!pose && !moving && !player.mounted && !inCombat && !stealthed
      ? player.weaponShowcase : undefined, serverNow);
    active.actor.update(delta, peer.walkWeight, !!ridden, moving, pose ?? showcase, stealthed, inCombat, ridden?.actor.riderRelaxation());
    active.weapon?.setWeaponVisible(active.actor.weaponVisible() && (!ridden || active.actor.riderWeaponVisible()));
    active.weapon?.update(delta, effectsEnabled, camera, weaponEffectPeers.has(peer) && !stealthed, { strikeMs: releaseElapsed(pose), stealthed });
    const clothing = peer.outfit?.clothing;
    const night = stealthed ? 0 : presentation.nightAmount ?? 0;
    ridden?.actor.setNightLighting(night);
    clothing?.setFaceLighting(!stealthed);
    if (peer.outfit && clothing) limitPasses(peer.outfit, clothing.root, crowdedView);
    const flowLight = clothing?.flowLight;
    if (flowLight) {
      flowLight.setEnabled(effectsEnabled);
      const color = peer.outfit?.nightColor;
      flowLight.setNight(effectsEnabled && color ? night * night : 0, color);
      if (effectsEnabled) flowLight.update(delta);
    }
    peer.stealth.update(!!stealthed, now);
    peer.headHeight = aboveHead(active.actor) + peer.stance.position.y + peer.rider.position.y;
  }

  function chooseDetailedPeers(now: number, player: MapPoint, frustum: THREE.Frustum, selected?: string) {
    if (peers.size <= DETAILED_PLAYERS[load.level()]) {
      detailed.clear();
      nextDetailRefresh = 0;
      return;
    }
    if (now < nextDetailRefresh && detailSelection === selected) return;
    nextDetailRefresh = now + DETAIL_REFRESH_MS;
    detailSelection = selected;
    const candidates: { peer: Peer; score: number }[] = [];
    for (const peer of peers.values()) {
      visibility.center.copy(peer.root.position).y += 1;
      visibility.radius = peer.player.mounted ? 4 : 3;
      if (!frustum.intersectsSphere(visibility)) continue;
      const { x, z } = peer.root.position;
      const distanceSquared = (x - player.x) ** 2 + (z - player.z) ** 2;
      // Retain a nearby rig as distances trade places during movement.
      const score = peer.player.id === selected ? -1 : distanceSquared * (detailed.has(peer) ? 0.8 : 1);
      candidates.push({ peer, score });
    }
    candidates.sort((left, right) => left.score - right.score);
    detailed.clear();
    for (const { peer } of candidates.slice(0, DETAILED_PLAYERS[load.level()])) detailed.add(peer);
  }

  function chooseWeaponEffectPeers(now: number, player: MapPoint, frustum: THREE.Frustum) {
    if (now < nextWeaponEffectRefresh) return;
    nextWeaponEffectRefresh = now + DETAIL_REFRESH_MS;
    const candidates: { peer: Peer; distance: number }[] = [];
    for (const peer of peers.values()) {
      if (!peer.player.equipment?.weaponSkinId || peer.player.stealthed) continue;
      const { x, z } = peer.root.position;
      const distance = (x - player.x) ** 2 + (z - player.z) ** 2;
      if (distance > WEAPON_EFFECT_RANGE_SQUARED) continue;
      visibility.center.copy(peer.root.position).y += 1;
      visibility.radius = 3;
      if (frustum.intersectsSphere(visibility)) candidates.push({ peer, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    weaponEffectPeers.clear();
    let umbrellas = 0;
    for (const { peer } of candidates) {
      const umbrella = hasWeaponShowcase(peer.player.equipment?.weaponSkinId);
      if (umbrella && umbrellas >= UMBRELLA_EFFECT_PLAYERS[load.level()]) continue;
      if (umbrella) umbrellas++;
      weaponEffectPeers.add(peer);
      if (weaponEffectPeers.size >= WEAPON_EFFECT_PLAYERS[load.level()]) break;
    }
  }

  return {
    layer,
    update(presence: ClientPresence | undefined, now: number, delta: number,
      camera: THREE.PerspectiveCamera, viewportHeight: number, frustum: THREE.Frustum, player: MapPoint,
      presentation: Presentation = {}) {
      if (presence !== lastPresence) {
        synchronize(presence);
        lastPresence = presence;
      }
      if (ownGuild !== presentation.warGuild || ownSide !== presentation.warSide) {
        ownGuild = presentation.warGuild;
        ownSide = presentation.warSide;
        for (const peer of peers.values()) releaseLabel(peer);
      }
      warmup.update();
      if (!peers.size) return;
      let newLabels = 0;
      load.update(delta, visiblePeers, presentation.effectsEnabled === false);
      crowdedView = visiblePeers > CROWDED_OUTFITS;
      visiblePeers = 0;
      selectedPeer = presentation.selectedPeer;
      oddFrame = !oddFrame;
      chooseDetailedPeers(now, player, frustum, presentation.selectedPeer);
      chooseWeaponEffectPeers(now, player, frustum);
      const crowded = peers.size > DETAILED_PLAYERS[load.level()];
      const serverNow = now - (presence?.clockOffset ?? 0);
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, viewportHeight);
      pendingModels.length = 0;
      for (const peer of peers.values()) {
        const point = peer.motion.at(now);
        const pose = peer.motion.pose();
        const shown = pose?.actor ?? peer.player;
        const poseAt = pose && presence ? Math.min(now, pose.serverTime + presence.clockOffset) : now;
        const flight = updateFlight(peer, shown.flight, poseAt);
        if (!flight && !shown.challenging && point && Math.hypot(point.x - peer.root.position.x, point.z - peer.root.position.z) > 0.001) {
          place(peer, point);
          if (!peer.motion.isSettling()) peer.lastMovedAt = now;
        }
        const moving = !!pose?.moving && now - (peer.lastMovedAt ?? -Infinity) < MOVEMENT_PLAYBACK_DELAY_MS;
        if (!flight && !shown.challenging) peer.root.rotation.y = pose?.heading ?? shown.heading;
        visibility.center.copy(peer.root.position).y += 1;
        visibility.radius = shown.mounted ? 4 : 3;
        peer.root.visible = frustum.intersectsSphere(visibility);
        peer.flightRibbon = undefined;
        if (!peer.root.visible) continue;
        visiblePeers++;
        const wantsDetail = !crowded || detailed.has(peer) || peer.player.id === presentation.selectedPeer;
        if (wantsDetail && peer.base) {
          if (peer.player.mounted) loadAccessory(peer, peer.mount, now);
          loadAccessory(peer, peer.outfit, now);
        }
        const showDetail = wantsDetail && reveal(peer, now);
        peer.stance.visible = showDetail;
        peer.placeholder.visible = !showDetail && !shown.stealthed;
        // A fallen player lies down, so nobody aims at them.
        if (peer.placeholder.visible) peer.placeholder.rotation.x = shown.defeatedAt === undefined ? 0 : -Math.PI / 2;
        if (showDetail) {
          peer.walkWeight = THREE.MathUtils.damp(peer.walkWeight, Number(moving), 13, delta);
          const { x, z } = peer.root.position;
          const hold = load.level() > 0 && !flight && !shown.jump && !shown.mounted && peer.player.id !== selectedPeer && peer.headHeight !== undefined &&
            (visiblePeers % 2 === 0) === oddFrame && !peer.heldMotion && (x - player.x) ** 2 + (z - player.z) ** 2 > FULL_MOTION_RANGE_SQUARED;
          if (hold) peer.heldMotion = delta;
          else {
            updateRig(peer, shown, flight, poseAt, serverNow, delta + peer.heldMotion, moving, presentation, camera);
            peer.heldMotion = 0;
          }
        } else if (wantsDetail && !peer.base && !peer.actorFailed && !peer.source.loading && now >= peer.source.retryAt) {
          const { x, z } = peer.root.position;
          pendingModels.push({ peer, distanceSquared: (x - player.x) ** 2 + (z - player.z) ** 2 });
        }
        if (!peer.label && makeLabel && newLabels < LABELS_PER_FRAME) {
          newLabels++;
          const { name, guild, side, challenging } = peer.player;
          peer.label = makeLabel(name, challenging ? CHALLENGING_TITLE : side ? "Phe " + sideName(side) : guild && guildName(guild), isRival(peer) ? RIVAL_LABEL_STYLE : LABEL_STYLE);
          peer.root.add(peer.label.sprite);
        }
        const label = peer.label;
        if (label) {
          const position = label.sprite.position;
          const head = showDetail && peer.ridden && peer.base?.head;
          if (head) {
            head.getWorldPosition(position);
            position.y += HEAD_LABEL_OFFSET;
            peer.root.worldToLocal(position);
          } else {
            position.set(0, (showDetail ? peer.headHeight : undefined) ?? aboveHead(), 0);
          }
          if (label.sprite.scale.y !== label.height * pixel) label.sprite.scale.set(label.width * pixel, label.height * pixel, 1);
        }
        if (showDetail) peer.root.updateMatrixWorld(true);
        else {
          peer.root.updateWorldMatrix(false, false);
          if (peer.placeholder.visible) peer.placeholder.updateMatrixWorld(true);
          label?.sprite.updateMatrixWorld(true);
        }
      }
      // Spread skeleton and material creation across frames when several peers arrive together.
      pendingModels.sort((left, right) => left.distanceSquared - right.distanceSquared);
      let built = false;
      for (const { peer } of pendingModels) {
        const { resource } = peer.source;
        if (!resource) loadSource(peer.source, now);
        else if (!built) {
          addBase(peer, resource);
          peer.root.updateMatrixWorld(true);
          built = true;
        }
      }
      pendingModels.length = 0;
    },
    sampleWeaponLight(sample: EffectLightSample) {
      for (const peer of weaponEffectPeers) {
        if (!peer.root.visible || !peer.stance.visible || peer.player.stealthed) continue;
        if (peer.base?.weapon?.sampleLight(sample)) return true;
      }
      return false;
    },
    pick(raycaster: THREE.Raycaster, limit: number): { id: string; distance: number } | undefined {
      let nearest: { id: string; distance: number } | undefined;
      for (const [id, peer] of peers) {
        if (!peer.root.visible) continue;
        const far = Math.min(nearest?.distance ?? limit, raycaster.far);
        let distance: number | undefined;
        const showDetail = peer.stance.visible && !!peer.base;
        if (showDetail || peer.placeholder.visible) {
          // Use standing bounds, as for the humanoid encounters. The starter meshes are skinned in native units.
          const { x, y, z } = peer.root.position;
          const radius = showDetail && peer.ridden ? 1 : PICK_RADIUS;
          pickBounds.min.set(x - radius, y + 0.13, z - radius);
          pickBounds.max.set(x + radius, y + ((showDetail ? peer.headHeight : undefined) ?? aboveHead()), z + radius);
          if (raycaster.ray.intersectBox(pickBounds, pickPoint)) {
            const hit = raycaster.ray.origin.distanceTo(pickPoint);
            if (hit >= raycaster.near && hit < far) distance = hit;
          }
        }
        const sprite = peer.label?.sprite;
        if (sprite?.visible && raycaster.camera) {
          sprite.updateWorldMatrix(true, false);
          labelHits.length = 0;
          const hit = raycaster.intersectObject(sprite, false, labelHits)[0];
          if (hit && hit.distance < (distance ?? far)) distance = hit.distance;
        }
        if (distance !== undefined) nearest = { id, distance };
      }
      return nearest;
    },
    /** Whether the player fights for another guild on the battlefield. */
    isRival(id: string) {
      const peer = peers.get(id);
      return !!peer && isRival(peer);
    },
    /** Where a player stands, on screen or not. The model under `target` only has a position relative to this. */
    position(id: string): MapPoint | undefined {
      const point = peers.get(id)?.root.position;
      return point && { x: point.x, z: point.z };
    },
    target(id: string): HitTarget | undefined {
      const peer = peers.get(id);
      if (!peer?.root.visible) return;
      if (!peer.stance.visible || !peer.base) {
        return peer.placeholder.visible ? { root: peer.root, hitHeight: 1.12, headHeight: aboveHead() - HEAD_LABEL_OFFSET } : undefined;
      }
      const { actor, bodyHeight } = peer.base;
      return { root: actor.root, hitHeight: bodyHeight ?? 1.12,
        headHeight: aboveHead(actor) - actor.root.position.y, animatedAttachments: true };
    },
    weaponVariant(id: string) {
      const peer = peers.get(id);
      if (peer?.stance.visible) return peer.base?.actor.skillVariant();
    },
    comboPhase(id: string) {
      const peer = peers.get(id);
      if (peer?.stance.visible) return peer.base?.actor.skillComboPhase();
    },
    crowd: () => ({ level: load.level(), selected: selectedPeer }),
    flightRibbon: (id: string) => peers.get(id)?.flightRibbon,
    dispose() {
      controller.abort();
      layer.removeFromParent();
      for (const peer of peers.values()) releasePeer(peer);
      peers.clear();
      detailed.clear();
      placeholderShape.dispose();
      placeholderMaterial.dispose();
      for (const source of sources.values()) {
        if (source.resource) disposeScene(source.resource.model.scene);
      }
      sources.clear();
      if (labelSample) disposeScene(labelSample);
      warmup.dispose();
      models.dispose();
    },
  };
}
