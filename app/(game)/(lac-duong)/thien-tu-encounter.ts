import * as THREE from "three";
import type { WorldView } from "@/lib/luoyang-online/protocol";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { getDefaultAttackSkill } from "@/lib/lac-duong-combat/catalog";
import { isHostileTarget } from "@/lib/lac-duong-combat/engine";
import { lightStepArcHeight, lightStepGroundHeight, planLightStepAnimation, sampleLightStepAnimation } from "@/lib/lac-duong-combat/light-step";
import { findCombatSkill, isMobRecipient, type MobRecipient } from "@/lib/lac-duong-combat/model";
import {
  createThienTuBattle, createThienTuGuardBattle, isThienTuGuard, THIEN_NHAT, THIEN_TAM, THIEN_TU, THIEN_TU_EVENT,
  THIEN_TU_GUARD_TITLE, THIEN_TU_GUARDS, THIEN_TU_INTERACTION_RANGE, THIEN_TU_NPC_ID, THIEN_TU_ROSTER, THIEN_Y, thienTuTitles,
} from "@/lib/lac-duong-combat/thien-tu";
import { createActor, createFighterReleasePlayback, skillReleasePose, type ActorPoseSample } from "./actor";
import { disposeScene, loadActorResource, type ActorResource, type ClientAssets } from "./client-assets";
import { createCombatProjectiles, type HitTarget } from "./combat-projectiles";
import type { CityCombatSession } from "./combat-session";
import { loadAnimatedTitle, loadCreatureTitles } from "./creature-board";
import type { EffectLightSample } from "./effect-lighting";
import { CLIENT_ASSET_ROOT, toWorldPoint } from "./game-maps";
import { createBatchedGltfLoader } from "./gltf-batches";
import { createMountParticles } from "./mount-particles";
import { createMountSurfaceEffect } from "./mount-surface";
import { createMovementPlayback } from "./movement-playback";
import type { CityBounds, MapPoint, createNavigation } from "./navigation";
import { loadNpcLabelMaker } from "./npc-label";
import { createThienTuOutfitLight, createThienTuOutfitShimmer } from "./thien-tu-outfit";
import { createThienTuGuardSpeech, createThienTuSpeech, type ThienTuSpeech } from "./thien-tu-speech";
import { projectLabel } from "./world-label";

type Fighter = (typeof THIEN_TU_ROSTER)[number] | (typeof THIEN_TU_GUARDS)[number];
type LocatedModel = { bone: string; translation: [number, number, number]; rotation: [number, number, number, number] };
type Label = ReturnType<Awaited<ReturnType<typeof loadNpcLabelMaker>>>;
type Actor = ReturnType<typeof createActor>;
type Attachment = {
  model: GLTF;
  mixer?: THREE.AnimationMixer;
  particles: ReturnType<typeof createMountParticles>;
  surface?: ReturnType<typeof createMountSurfaceEffect>;
};
type Options = {
  scene: THREE.Scene;
  combat: CityCombatSession;
  assets: ClientAssets;
  playerHeadHeight?: number;
  navigation: ReturnType<typeof createNavigation>;
  heightAt: (x: number, z: number) => number;
  shade: (actor: THREE.Object3D) => void;
  playerLevel: () => number;
  enabled?: () => boolean;
  prepareShaders?: (object: THREE.Object3D) => Promise<unknown>;
  onResult: (won: boolean) => void;
  onSpeech: (message: ThienTuSpeech | undefined) => void;
};

const APPEARANCE = CLIENT_ASSET_ROOT + "thien-tu/";
const THIEN_TU_SIZE_MULTIPLIER = 1.15;
const FALL_BLEND_SECONDS = 0.15;
const XUANWU_CHEST: LocatedModel = {
  bone: "m_Bip01_Spine1", translation: [2.523151, -3.928973, 0],
  rotation: [-0.4641155971, -0.5334761507, 0.5334752649, 0.4641164195],
};

function mountAttachment(
  actor: Actor, model: GLTF, placement: LocatedModel, glow?: Parameters<typeof createMountParticles>[1],
): Attachment {
  const joint = actor.root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(placement.bone));
  if (!joint) throw new Error("Thiếu điểm gắn ngoại hình Thiên Tử");
  model.scene.position.fromArray(placement.translation);
  model.scene.quaternion.fromArray(placement.rotation);
  joint.add(model.scene);
  const clip = model.animations[0];
  const mixer = clip && new THREE.AnimationMixer(model.scene);
  mixer?.clipAction(clip).play();
  return { model, mixer, particles: createMountParticles(model, glow) };
}

export function createThienTuEncounter({ scene, combat, assets, playerHeadHeight, navigation, heightAt, shade, playerLevel, enabled = () => true,
  onResult, onSpeech, presentation, prepareShaders }: Options & { presentation?: () => Pick<WorldView, "boss" | "serverTime"> | undefined }) {
  const bounds: CityBounds = assets.layout.bounds;
  const standingHeadHeight = playerHeadHeight ?? 1.63;
  const layer = new THREE.Group();
  layer.name = THIEN_TU_EVENT;
  layer.visible = false;
  const outfitLight = createThienTuOutfitLight();
  outfitLight.visible = enabled();
  scene.add(layer, outfitLight);
  const { minX, minZ, maxX, maxZ } = bounds;
  const arenaBounds = { minX: 0, minZ: 0, maxX: maxX - minX, maxZ: maxZ - minZ };
  const toClient = ({ x, z }: MapPoint) => ({ x: x - minX, z: z - minZ });
  const toWorld = (point: MapPoint) => toWorldPoint(bounds, point);
  const titles = { ...thienTuTitles(), [THIEN_NHAT]: THIEN_TU_GUARD_TITLE, [THIEN_TAM]: THIEN_TU_GUARD_TITLE };
  const speech = createThienTuSpeech();
  const battleNavigation = {
    route: (from: MapPoint, to: MapPoint) => navigation.route(toWorld(from), toWorld(to)).map(toClient),
    traceLanding(from: MapPoint, to: MapPoint) {
      const goal = toWorld(to);
      const result = navigation.directLanding(toWorld(from), goal);
      return result === goal ? to : result && toClient(result);
    },
  };
  const battle = createThienTuBattle(combat.catalog, battleNavigation, titles);
  const guards = createThienTuGuardBattle(combat.catalog, battleNavigation);
  const battlePhase = () => presentation?.()?.boss.phase ?? battle.phase();
  const victory = () => presentation?.()?.boss.victory;
  function bossAtRest() {
    const result = victory();
    return result ? result === "acknowledged" : battlePhase() === "waiting";
  }
  const guardPhase = () => presentation?.()?.boss.guards ?? guards.phase();
  let shownPhase = battlePhase();
  const guardSpeech = createThienTuGuardSpeech();
  let activeSpeech: ThienTuSpeech | undefined;
  const abort = new AbortController();
  const modelLoader = createBatchedGltfLoader(abort.signal);
  const labelPoint = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const spiritLight: EffectLightSample = {
    position: new THREE.Vector3(), color: new THREE.Color(0xa38bff), intensity: 0.8, range: 4.3,
  };
  const selection = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false, color: 0xff5858, fog: false,
  }));
  selection.rotation.x = -Math.PI / 2;
  selection.visible = false;
  layer.add(selection);
  let ringLoaded = false;
  new THREE.TextureLoader().load(CLIENT_ASSET_ROOT + "npc-selection-ring.png", texture => {
    if (abort.signal.aborted) { texture.dispose(); return; }
    texture.colorSpace = THREE.SRGBColorSpace;
    selection.material.map = texture;
    selection.material.needsUpdate = true;
    ringLoaded = true;
  });
  let loaded = false;
  let outfitShimmer: ReturnType<typeof createThienTuOutfitShimmer>;
  let outfitGems: ReturnType<typeof createCombatProjectiles> | undefined;
  const records = [...THIEN_TU_ROSTER, ...THIEN_TU_GUARDS].map(boss => {
    const root = new THREE.Group();
    root.name = boss.name;
    const { x, z } = toWorld(boss.home);
    root.position.set(x, heightAt(x, z), z);
    layer.add(root);
    const school = combat.catalog.schools.find(school => school.id === boss.school);
    const sizeMultiplier = boss.id === THIEN_TU ? THIEN_TU_SIZE_MULTIPLIER : 1;
    return { boss, root, sizeMultiplier, labelHeight: standingHeadHeight * sizeMultiplier + 0.42,
      guard: isThienTuGuard(boss.id), actor: undefined as Actor | undefined, attachments: [] as Attachment[],
      friendly: undefined as Label | undefined, hostile: undefined as Label | undefined,
      title: undefined as Awaited<ReturnType<typeof loadAnimatedTitle>> | undefined,
      defaultAttackId: getDefaultAttackSkill(school)?.id, readRelease: createFighterReleasePlayback(),
      dead: false, fallDurationMs: 0, fallSampleMs: undefined as number | undefined,
      fallBlendElapsed: undefined as number | undefined,
      walkWeight: 0, skillVariant: boss.id === THIEN_TU ? 2 : 4,
      movement: presentation && createMovementPlayback() };
  });
  const record = (id: MobRecipient) => records.find(entry => entry.boss.id === id);

  async function loadModel(file: string) {
    const response = await fetch(APPEARANCE + file + ".glb", { signal: abort.signal });
    if (!response.ok) throw new Error("Thiếu ngoại hình " + file);
    const buffer = await response.arrayBuffer();
    abort.signal.throwIfAborted();
    const model = await modelLoader.parseAsync(buffer, APPEARANCE);
    if (abort.signal.aborted) disposeScene(model.scene);
    abort.signal.throwIfAborted();
    return model;
  }

  async function loadActors() {
    const makeLabel = await loadNpcLabelMaker(abort.signal);
    const sources = loadCreatureTitles(abort.signal).catch(() => undefined);
    const resources = await Promise.allSettled([
      loadActorResource("outfit", abort.signal, modelLoader).then(outfit => outfit.model),
      loadModel("thien-y"), loadModel("thien-dao"), loadModel("thien-nhat"), loadModel("thien-tam"),
      loadModel("thien-tu-weapon"), loadModel("retainer-weapon"),
      loadModel("retainer-weapon"), loadModel("huyen-vu"), loadModel("retainer-weapon"), loadModel("retainer-weapon"),
    ]);
    if (abort.signal.aborted || resources.some(result => result.status === "rejected")) {
      for (const result of resources) if (result.status === "fulfilled") disposeScene(result.value.scene);
      return;
    }
    const [tu, y, dao, nhat, tam, halberd, swordY, swordDao, spirit, swordNhat, swordTam] = resources.map(result =>
      (result as PromiseFulfilledResult<GLTF>).value);
    const models = [tu, y, dao, nhat, tam];
    const weapons = [halberd, swordY, swordDao, swordNhat, swordTam];
    for (const [index, entry] of records.entries()) {
      const model = models[index];
      const leader = entry.boss.id === THIEN_TU;
      const female = entry.boss.id === THIEN_Y;
      const poseOptions: ActorResource = female ? {
        model, info: { name: entry.boss.name, scale: 1, groundOffset: 0 },
        actionClips: model.animations, skillActionGroups: model.asset.extras?.actionGroups,
        hideWeaponGroups: model.asset.extras?.hideWeaponGroups,
      } : {
        ...assets.avatar, model, info: { name: entry.boss.name, scale: 1, groundOffset: 0 },
      };
      const actor = createActor(poseOptions, false, standingHeadHeight * entry.sizeMultiplier);
      entry.fallDurationMs = (poseOptions.actionClips?.find(clip => clip.name === "playerFall")?.duration ?? 0) * 1000;
      actor.setWeapon(leader ? 10300004 : 10302004);
      entry.actor = actor;
      if (leader) outfitShimmer = createThienTuOutfitShimmer(actor.root, outfitLight);
      const weapon = weapons[index];
      const weaponPlacement = leader ? weapon.asset.extras?.attach : model.asset.extras?.weapon;
      entry.attachments.push(mountAttachment(actor, weapon, weaponPlacement, leader ? { brightness: 1.5 } : undefined));
      if (leader) {
        const soul = mountAttachment(actor, spirit, XUANWU_CHEST, { brightness: 3.2, size: 1.22 });
        soul.surface = createMountSurfaceEffect(spirit, 2);
        entry.attachments.push(soul);
      }
      entry.root.add(actor.root);
      shade(actor.root);
      const title = titles[entry.boss.id];
      entry.friendly = makeLabel(entry.boss.name, title.name);
      entry.hostile = makeLabel(entry.boss.name, title.name, { color: "#ff4848", outline: "#781111" });
      entry.root.add(entry.friendly.sprite, entry.hostile.sprite);
      entry.friendly.sprite.visible = false;
      entry.hostile.sprite.visible = false;
    }
    if (prepareShaders) await prepareShaders(layer).catch(() => undefined);
    if (abort.signal.aborted) return;
    loaded = true;
    const animations = await sources;
    for (const entry of records) {
      const animationId = titles[entry.boss.id].animation;
      const source = animations?.[animationId];
      if (!source) continue;
      void loadAnimatedTitle(animationId, source, abort.signal).then(title => {
        for (const label of [entry.friendly, entry.hostile]) {
          label?.sprite.removeFromParent();
          if (label) disposeScene(label.sprite);
        }
        entry.friendly = makeLabel(entry.boss.name);
        entry.hostile = makeLabel(entry.boss.name, undefined, { color: "#ff4848", outline: "#781111" });
        entry.title = title;
        entry.root.add(entry.friendly.sprite, entry.hostile.sprite, title.sprite);
      }).catch(() => undefined);
    }
  }
  void loadActors().catch(() => undefined);

  function actions(id: MobRecipient) {
    if (presentation) return presentation()?.boss.actions[id];
    if (isThienTuGuard(id)) return guards.actions(id);
    const boss = THIEN_TU_ROSTER.find(entry => entry.id === id);
    return boss && battle.actions(boss.id);
  }

  function target(id: MobRecipient): HitTarget | undefined {
    if (!loaded) return;
    const entry = record(id);
    return entry?.actor && { root: entry.actor.root, hitHeight: 1.12 * entry.sizeMultiplier,
      headHeight: 1.96 * entry.sizeMultiplier, animatedAttachments: true };
  }

  function updateOutfitGems(now: number, camera: THREE.Camera, effectsEnabled: boolean) {
    const leader = records[0];
    const actor = effectsEnabled && layer.visible && leader.root.visible && !leader.dead ? leader.actor?.root : undefined;
    if (actor) outfitGems ??= createCombatProjectiles(layer, { assetUrl: APPEARANCE + "fashion-gems.glb", prepareShaders });
    outfitGems?.syncOutfitGems(now, actor);
    outfitGems?.update(now, camera);
  }

  function updateModels(now: number, delta: number, effectsEnabled: boolean, nightAmount: number) {
    const state = combat.current();
    const view = presentation?.();
    const corpses = view?.boss.corpses ?? (presentation ? undefined : { ...guards.corpses(), ...battle.corpses() });
    for (const entry of records) {
      const { actor, root, boss, attachments, guard } = entry;
      const corpse = corpses?.[boss.id];
      entry.dead = !!corpse;
      if (corpse && actor) {
        entry.readRelease(undefined, corpse.position, state.nextId - 1);
        const elapsedMs = Math.min(Math.max(0, now - corpse.at), entry.fallDurationMs);
        if (entry.fallSampleMs === undefined) entry.fallBlendElapsed = 0;
        root.visible = true;
        if (entry.friendly) entry.friendly.sprite.visible = false;
        if (entry.hostile) entry.hostile.sprite.visible = false;
        if (entry.title) entry.title.sprite.visible = false;
        if (elapsedMs !== entry.fallSampleMs || entry.fallBlendElapsed !== undefined) {
          const { x, z } = toWorld(corpse.position);
          root.position.set(x, heightAt(x, z), z);
          root.rotation.y = corpse.heading;
          entry.movement?.clear();
          entry.walkWeight = 0;
          for (const attachment of attachments) {
            attachment.particles?.hide();
            attachment.surface?.setEnabled(false);
            attachment.model.scene.visible = false;
          }
          // A late snapshot can jump straight to the last frame, while the outgoing cast still needs to fade.
          actor.update(delta, 0, false, false, { clip: "playerFall", elapsedMs });
          if (entry.fallBlendElapsed !== undefined) {
            entry.fallBlendElapsed = entry.fallBlendElapsed >= FALL_BLEND_SECONDS ? undefined : entry.fallBlendElapsed + delta;
          }
          entry.fallSampleMs = elapsedMs;
        }
        continue;
      }
      entry.fallSampleMs = undefined;
      entry.fallBlendElapsed = undefined;
      const waiting = guard ? guardPhase() === "posted" : bossAtRest();
      const active = guard ? guardPhase() === "fighting" && state.player.hp > 0 : battlePhase() === "fighting";
      const movingNpc = active || (guard && guardPhase() === "returning");
      const mob = state.mobs?.[boss.id];
      const turn = active ? actions(boss.id) : undefined;
      const fighterPosition = waiting ? boss.home : view?.boss.positions?.[boss.id] ?? mob?.position ?? boss.home;
      const lastAction = active ? state.events.findLast(event => event.source === boss.id &&
        (event.kind === "cast" || event.kind === "interrupt")) : undefined;
      const release = entry.readRelease(lastAction, fighterPosition, active ? undefined : state.nextId - 1);
      const hidden = state.statuses[boss.id]?.some(({ status }) => status.stealthLevel) ?? false;
      root.visible = !!actor && (waiting || (!!mob?.hp && (!active || !hidden)));
      if (!root.visible || !actor) {
        entry.movement?.clear();
        if (actor?.skillComboPhase()) actor.update(0, 0);
        for (const { particles } of attachments) particles?.hide();
        continue;
      }
      const oldX = root.position.x, oldZ = root.position.z;
      const flight = turn?.flight;
      const confirmed = toWorld(fighterPosition);
      if (view && movingNpc && !flight) entry.movement?.push(confirmed, view.serverTime, now);
      else entry.movement?.clear();
      const position = entry.movement?.at(now) ?? confirmed;
      root.position.set(position.x, heightAt(position.x, position.z), position.z);
      let pose: ActorPoseSample | undefined;
      if (flight) {
        const t = THREE.MathUtils.clamp((now - flight.startedAt) / (flight.endsAt - flight.startedAt), 0, 1);
        const from = toWorld(flight.from);
        const to = toWorld(flight.to);
        const x = THREE.MathUtils.lerp(from.x, to.x, t), z = THREE.MathUtils.lerp(from.z, to.z, t);
        const base = lightStepGroundHeight(heightAt(x, z), heightAt(from.x, from.z), heightAt(to.x, to.z),
          Math.hypot(to.x - from.x, to.z - from.z), t);
        root.position.set(x, base + lightStepArcHeight(from, to, { x, z }), z);
        const mobility = combat.catalog.schools.find(school => school.id === boss.school)?.skills.find(skill => skill.mobility === "lightStep");
        const clips = mobility && assets.lightStep?.clips[mobility.id];
        const durations = clips?.map(name => assets.lightStep?.durations.get(name));
        const [takeoff, glide, finish] = durations ?? [];
        if (clips && takeoff && glide && finish) {
          const plan = planLightStepAnimation([takeoff, glide, finish], flight.endsAt - flight.startedAt);
          const sample = sampleLightStepAnimation(plan, now - flight.startedAt);
          pose = sample && { clip: clips[sample.phase], elapsedMs: sample.elapsedMs };
        }
      } else if (turn?.cast) {
        const { startedAt, skillId, phase } = turn.cast;
        const presentation = findCombatSkill(combat.catalog, boss.school, skillId)?.presentation;
        const actionGroup = presentation?.chargeActionGroup ?? (phase === "channel" ? presentation?.releaseActionGroup : undefined);
        if (actionGroup) pose = { actionGroup, elapsedMs: now - startedAt, repeat: true };
      } else if (turn && release && (release.skillId === entry.defaultAttackId || turn.recoveryUntil > now)) {
        pose = skillReleasePose(findCombatSkill(combat.catalog, boss.school, release.skillId), now, release.at, entry.defaultAttackId);
      }
      const moved = Math.hypot(root.position.x - oldX, root.position.z - oldZ) > (entry.movement ? 0.001 : 0.015);
      const lastCast = state.events.findLast(event => event.kind === "cast" && event.source === boss.id && event.at > now - 800);
      const ally = isMobRecipient(lastCast?.target) && record(lastCast.target);
      const look = ally && ally !== entry ? ally.root.position : toWorld(state.position);
      if (waiting) root.rotation.y = 0;
      else if (movingNpc && moved && (!pose || flight)) root.rotation.y = Math.atan2(root.position.x - oldX, root.position.z - oldZ);
      else if (active && Math.hypot(look.x - root.position.x, look.z - root.position.z) > 0.2) {
        root.rotation.y = Math.atan2(look.x - root.position.x, look.z - root.position.z);
      }
      const running = moved || (!!turn && delta > 0 && entry.walkWeight > 0.12 && !pose && now - turn.now < 47);
      entry.walkWeight = THREE.MathUtils.damp(entry.walkWeight, Number(running && !flight && movingNpc), 14, delta);
      actor.update(delta, entry.walkWeight, false, running, pose);
      for (const [index, attachment] of attachments.entries()) {
        attachment.model.scene.visible = index > 0 || actor.weaponVisible();
        attachment.mixer?.update(delta);
        const animate = effectsEnabled && attachment.model.scene.visible;
        // Keep the ribbon's blend mode on low settings so its fallback texture cannot cover the face.
        attachment.surface?.setEnabled(attachment.model.scene.visible);
        if (animate) {
          attachment.particles?.update(delta, false, -1, -1);
          if (attachment.surface) {
            spiritLight.position.copy(root.position).y += 1.15 * entry.sizeMultiplier;
            attachment.surface.setAuraLight(spiritLight);
            attachment.surface.update(delta);
          }
        } else {
          attachment.particles?.hide();
          attachment.surface?.setAuraLight(undefined);
        }
      }
    }
    const leader = records[0];
    const leaderVisible = leader.root.visible && !leader.dead;
    outfitShimmer?.update(now, delta, leaderVisible ? leader.root.position : undefined, effectsEnabled, nightAmount);
    const id = state.selectedTarget;
    const selected = isMobRecipient(id) ? record(id) : undefined;
    selection.visible = !!(ringLoaded && selected?.root.visible && !selected.dead && isHostileTarget(state, selected.boss.id));
    if (selection.visible && selected) {
      const { x, z } = selected.root.position;
      selection.position.set(x, heightAt(x, z) + 0.035, z);
    }
  }

  function near(player: MapPoint) {
    return enabled() && loaded && bossAtRest() && combat.current().player.hp > 0 &&
      Math.hypot(player.x - records[0].root.position.x, player.z - records[0].root.position.z) <= THIEN_TU_INTERACTION_RANGE;
  }

  const guardsDefeated = () => guardPhase() === "cleared";

  return {
    near, actions, target, guardsDefeated, updateOutfitGems,
    dialogMode: () => victory() === "acknowledged" ? "completed" as const
      : guardsDefeated() ? "challenge" as const : "refused" as const,
    blocksGateEntry: (from: MapPoint, to: MapPoint) => !guardsDefeated() && guards.blocksEntry(toClient(from), toClient(to)),
    position: (id: MobRecipient) => record(id)?.root.position,
    chasePosition(id: MobRecipient) {
      if (!enabled()) return;
      const entry = record(id);
      const state = combat.current();
      if (entry?.root.visible && !entry.dead && ((entry.guard && guardPhase() === "posted") ||
          ((entry.guard || state.selectedTarget === id) && isHostileTarget(state, id)))) {
        const position = presentation?.()?.boss.positions?.[id] ?? (presentation && state.mobs?.[id]?.position);
        return position ? toWorld(position) : entry.root.position;
      }
    },
    fighting: () => battlePhase() === "fighting" || (guardPhase() === "fighting" && combat.current().player.hp > 0),
    challengeActive: () => battlePhase() === "fighting",
    skillVariant: (id: MobRecipient) => record(id)?.skillVariant ?? 0,
    placement: () => ({ id: THIEN_TU_NPC_ID, name: THIEN_TU_ROSTER[0].name, title: THIEN_TU_EVENT, ...toWorld(THIEN_TU_ROSTER[0].home) }),
    begin(player: MapPoint, now: number) {
      if (presentation || !guardsDefeated() || !near(player) || combat.current().flight) return false;
      combat.tick(now, toClient(player), false);
      combat.applyEncounter(state => battle.start(state, now, arenaBounds, playerLevel()));
      return battle.phase() === "fighting";
    },
    update(now: number, delta: number, effectsEnabled: boolean, nightAmount = 0) {
      const active = enabled();
      outfitLight.visible = active;
      layer.visible = active && loaded;
      if (!active) {
        outfitShimmer?.update(now, delta, undefined, effectsEnabled, nightAmount);
        shownPhase = battlePhase();
        if (activeSpeech) {
          activeSpeech = undefined;
          onSpeech(undefined);
        }
        return;
      }
      const before = shownPhase;
      if (!presentation) combat.applyEncounter(state => {
        const next = battle.tick(state, now);
        return loaded ? guards.tick(next, now, arenaBounds, playerLevel()) : next;
      });
      const after = battlePhase();
      shownPhase = after;
      if (before !== after && (after === "won" || after === "lost")) onResult(after === "won");
      if (!loaded) return;
      updateModels(now, delta, effectsEnabled, nightAmount);
      const challenger = combat.current();
      function nearby(id: Fighter["id"], range: number) {
        const entry = record(id);
        return !!entry?.root.visible && !entry.dead && Math.hypot(entry.root.position.x - challenger.position.x - minX,
          entry.root.position.z - challenger.position.z - minZ) <= range;
      }
      const bossLine = speech.update(now, after, challenger, presentation?.()?.boss.retainersActive ?? battle.retainersActive(),
        id => nearby(id, after === "waiting" ? 15 : 32), guardsDefeated());
      const guardLine = guardSpeech(now, guardPhase(), challenger, id => nearby(id, 32));
      const next = guardLine ?? bossLine;
      if (next !== activeSpeech) {
        activeSpeech = next;
        onSpeech(next);
      }
    },
    pick(ray: THREE.Raycaster, maxDistance: number) {
      if (!enabled() || !loaded) return;
      let best: { id: Fighter["id"]; distance: number; hostile: boolean; position: THREE.Vector3 } | undefined;
      const state = combat.current();
      for (const { boss, root, guard, dead, sizeMultiplier } of records) {
        if (!root.visible || dead) continue;
        const hostile = guard || battlePhase() === "fighting";
        if (hostile ? !(guard && guardPhase() === "posted") && !isHostileTarget(state, boss.id) :
          boss.id !== THIEN_TU || !bossAtRest()) continue;
        const radius = 0.65 * sizeMultiplier;
        const pickHeight = standingHeadHeight * sizeMultiplier + 0.4;
        const at = ray.ray.intersectBox(new THREE.Box3(
          new THREE.Vector3(root.position.x - radius, root.position.y + 0.13, root.position.z - radius),
          new THREE.Vector3(root.position.x + radius, root.position.y + pickHeight, root.position.z + radius),
        ), labelPoint);
        const distance = at && ray.ray.origin.distanceTo(at);
        if (distance !== null && distance >= ray.near && distance < (best?.distance ?? maxDistance)) {
          best = { id: boss.id, distance, hostile, position: root.position };
        }
      }
      return best;
    },
    updateLabels(camera: THREE.PerspectiveCamera, viewportHeight: number, player: THREE.Vector3) {
      if (!layer.visible) return;
      const active = battlePhase() === "fighting" || battlePhase() === "lost";
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, viewportHeight);
      for (const { root, friendly, hostile, title, guard, dead, labelHeight } of records) {
        if (!root.visible || dead || !friendly || !hostile) continue;
        const red = guard || active;
        const label = red ? hostile : friendly;
        (red ? friendly : hostile).sprite.visible = false;
        labelPoint.copy(root.position).y += labelHeight;
        label.sprite.visible = root.position.distanceToSquared(player) < 90 ** 2 && projectLabel(labelPoint, camera, projected);
        label.sprite.position.y = labelHeight;
        if (label.sprite.scale.y !== label.height * pixel) label.sprite.scale.set(label.width * pixel, label.height * pixel, 1);
        if (title) {
          title.sprite.visible = label.sprite.visible;
          title.sprite.position.y = labelHeight;
          if (title.sprite.visible) title.update(performance.now(), pixel);
        }
      }
    },
    projectSpeech(camera: THREE.Camera) {
      if (!layer.visible) return;
      const entry = activeSpeech && record(activeSpeech.speaker);
      if (!entry?.root.visible || entry.dead) return;
      labelPoint.copy(entry.root.position).y += entry.labelHeight;
      if (projectLabel(labelPoint, camera, projected)) {
        return { x: projected.x, y: projected.y, offset: (entry.title?.offset ?? entry.friendly?.height ?? 16) + 3 };
      }
    },
    project(id: MobRecipient, camera: THREE.Camera) {
      const entry = record(id);
      if (!entry?.root.visible) return;
      labelPoint.copy(entry.root.position).y += entry.labelHeight + 0.55;
      if (projectLabel(labelPoint, camera, projected)) return { x: projected.x, y: projected.y };
    },
    dispose() {
      abort.abort();
      outfitLight.removeFromParent();
      outfitLight.dispose();
      outfitGems?.dispose();
      outfitShimmer?.dispose();
      for (const { actor, attachments } of records) {
        for (const { mixer, particles, model, surface } of attachments) {
          particles?.dispose();
          surface?.dispose();
          mixer?.stopAllAction().uncacheRoot(model.scene);
        }
        actor?.dispose();
      }
      layer.removeFromParent();
      disposeScene(layer);
    },
  };
}

export type ThienTuEncounter = ReturnType<typeof createThienTuEncounter>;
