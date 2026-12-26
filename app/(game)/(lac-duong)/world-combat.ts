import { MathUtils, Object3D, type Frustum, type PerspectiveCamera, type Scene, Vector3 } from "three";
import { BACH_LAM_HY_EFFECT_WINDOW_MS, BACH_LAM_HY_ICE, BACH_LAM_HY_ID } from "@/lib/lac-duong-combat/bach-lam-hy";
import { PET_SUMMON_SKILL } from "@/lib/lac-duong-combat/basic-skills";
import { activeCastSkill, canStartSkill, combatMovementMultiplier, combatPreventsActionPose, isTrapVisible } from "@/lib/lac-duong-combat/engine";
import { DEFAULT_CLIENT_MOVE_SPEED, isLightStepBackwards, lightStepArcHeight, lightStepGroundHeight, limitLightStepDestination,
  planLightStepAnimation, sampleLightStepAnimation } from "@/lib/lac-duong-combat/light-step";
import { DUMMY_POSITION, isDuelRecipient, isMobRecipient, isPeerRecipient, publicRecipient, type CombatEvent, type CombatMobTarget, type CombatState,
  type MobRecipient, type PeerRecipient, type Recipient } from "@/lib/lac-duong-combat/model";
import type { OnlinePlayer } from "@/lib/luoyang-online/presence";
import { skillReleasePose, type ActorComboPhase, type ActorPoseSample } from "./actor";
import type { LightStepAsset } from "./client-assets";
import { createCombatEntities } from "./combat-entities";
import { createCombatProjectiles, type HitTarget } from "./combat-projectiles";
import type { CombatAnchors, CityCombatSession } from "./combat-session";
import { createLightStepRibbons, type LightStepRibbonPhase } from "./light-step-ribbons";
import { createTrapMarkers } from "./trap-markers";
import type { CityBounds, MapPoint } from "./navigation";
import { createPeerCombatVisuals, type PeerCombatActors } from "./peer-combat-visuals";
import { projectLabel } from "./world-label";
import type { SongshanEncounter } from "./songshan-encounter";
import type { ThienTuEncounter } from "./thien-tu-encounter";

type Flight = NonNullable<CombatState["flight"]>;
const CAST_PREVIEW_MS = 240;
type MovingFlight = {
  flight: Flight;
  from: MapPoint;
  to: MapPoint;
  fromY: number;
  toY: number;
  distance: number;
  heading: number;
  clips?: readonly [string, string, string];
  animation?: ReturnType<typeof planLightStepAnimation>;
};

export function createWorldCombat(session: CityCombatSession, scene: Scene, bounds: CityBounds,
  heightAt: (x: number, z: number) => number, traceLanding: (from: MapPoint, destination: MapPoint) => MapPoint | undefined,
  asset?: LightStepAsset, hunt?: SongshanEncounter, inTown = true, squad?: ThienTuEncounter,
  remoteTarget?: (id: PeerRecipient) => HitTarget | undefined, prepareShaders?: (object: Object3D) => Promise<unknown>) {
  const entities = createCombatEntities({ scene, bounds, heightAt, enabled: inTown });
  const dummy = entities.entities.dummy.root.position;
  const effects = createCombatProjectiles(scene, { prepareShaders });
  const trapMarkers = createTrapMarkers(scene, toWorld, heightAt);
  const hitTarget: HitTarget = {
    root: entities.entities.dummy.root,
    hitHeight: entities.anchorHeight("dummy", "body"),
    headHeight: entities.anchorHeight("dummy", "name"),
  };
  const trainer = entities.entities.trainer.root.position;
  const skills = new Map([PET_SUMMON_SKILL, ...(session.catalog.basicSkills ?? []), ...session.catalog.schools.flatMap(school => school.skills)]
    .map(skill => [skill.id, skill] as const));
  const peerCombat = session.online && createPeerCombatVisuals({
    scene, effects, catalog: session.catalog, skills, toWorld, heightAt, targetObject, lightStep: asset,
  });
  const ribbons = asset?.ribbons && createLightStepRibbons(scene, asset.ribbons.config, asset.ribbons.texture);
  let flying: MovingFlight | undefined;
  let backwardsFlight: Flight | undefined;
  let lastEffectEvent = session.current().nextId - 1;
  let lastHuntEvent = lastEffectEvent;
  let lastRelocationEvent = lastEffectEvent;
  let lastPlayerAction: CombatEvent | undefined;
  let castPreview: { skillId: number; actionGroup: string; startedAt: number; expiresAt: number; firstEventId: number;
    castId?: number } | undefined;
  let playerMovedAfter = 0;
  let nextMobSync = 0;
  let iceVisual: { id: number; caster: Object3D; release?: AbortController; impacted?: true } | undefined;
  let bossPlayback: { key: string; eventId: number; castKey?: string } | undefined;
  const lastEffectCasts = new Map<Recipient, number>();
  let peerCasts: string[] = [];
  const rivalAnchor = new Vector3();
  const rivalPoint = new Vector3();

  function toClient({ x, z }: MapPoint): MapPoint {
    return { x: x - bounds.minX, z: z - bounds.minZ };
  }

  function toWorld({ x, z }: MapPoint): MapPoint {
    return { x: x + bounds.minX, z: z + bounds.minZ };
  }

  const toMobId = (id: string): MobRecipient => `mob:${id}`;

  function targetPosition(recipient: Recipient | null | undefined) {
    if (recipient === "dummy" && inTown) return dummy;
    if (isPeerRecipient(recipient)) {
      const peer = session.current().peers?.[recipient];
      return peer && toWorld(peer.position);
    }
    if (isMobRecipient(recipient) && squad?.fighting()) return squad.position(recipient);
    if (isDuelRecipient(recipient)) {
      const mob = session.current().mobs?.[recipient];
      return remoteTarget?.(publicRecipient(recipient) as PeerRecipient)?.root.position ?? (mob && toWorld(mob.position));
    }
    const mob = isMobRecipient(recipient) ? hunt?.target(recipient.slice(4)) : undefined;
    return mob && toWorld(mob.position);
  }

  function targetObject(recipient: Recipient | undefined): HitTarget | undefined {
    if (recipient === "dummy" && inTown) return hitTarget;
    if (isPeerRecipient(recipient)) return remoteTarget?.(recipient);
    if (isDuelRecipient(recipient)) return remoteTarget?.(publicRecipient(recipient) as PeerRecipient);
    if (isMobRecipient(recipient) && squad?.fighting()) return squad.target(recipient);
    const mob = isMobRecipient(recipient) ? hunt?.target(recipient.slice(4)) : undefined;
    return mob?.root ? { root: mob.root, hitHeight: mob.hitHeight ?? 0.5, headHeight: mob.headHeight } : undefined;
  }

  function effectTargetAt(point: MapPoint, hitHeight = 0): HitTarget {
    const { x, z } = toWorld(point);
    const root = new Object3D();
    root.position.set(x, heightAt(x, z), z);
    return { root, hitHeight };
  }

  function playBossEffects(boss: NonNullable<ReturnType<SongshanEncounter["bossEffects"]>>, now: number, player: HitTarget) {
    const actor = hunt?.target(boss.mobId);
    if (!actor?.root) return;
    const key = `${boss.generation}/${boss.mobId}`;
    if (bossPlayback?.key !== key) bossPlayback = { key, eventId: 0 };
    for (const event of boss.events) {
      if (event.id <= bossPlayback.eventId) continue;
      bossPlayback.eventId = event.id;
      if (now - event.at > BACH_LAM_HY_EFFECT_WINDOW_MS && (!boss.activeCast || event.castKey !== boss.activeCast)) continue;
      let target = event.target === "player" ? player : targetObject(event.target);
      if (!target && event.targetPosition) target = effectTargetAt(event.targetPosition, player.hitHeight);
      if (event.kind === "impact") {
        if (target) effects.playImpact(event.skillId, event.at, actor.root, target);
        continue;
      }
      if (!event.phase) continue;
      if (event.ground && event.phase === "release" && !skills.get(event.skillId)?.teleport) target = effectTargetAt(event.ground);
      const args = { skillId: event.skillId, now: event.at, hitAt: event.hitAt, castId: event.castKey,
        caster: actor.root, casterHitHeight: actor.hitHeight ?? 1.6, target };
      if (event.castKey !== bossPlayback.castKey) effects.play({ ...args, phase: "start" });
      effects.play({ ...args, phase: event.phase });
      bossPlayback.castKey = event.castKey;
    }
  }

  function applyHuntEvents(player: Vector3) {
    if (!hunt || session.online) return;
    const state = session.current();
    for (const event of state.events) {
      if (event.id <= lastHuntEvent || !isMobRecipient(event.target)) continue;
      const id = event.target.slice(4);
      if (event.kind === "damage" && event.amount) hunt.hit(id, event.amount, event.at, player);
      else if (event.kind === "healthClamp" && event.amount) hunt.clampHealth(id, event.amount);
      else if (event.kind === "taunt") hunt.taunt(id, event.at);
      else if (event.kind === "miss" || event.kind === "immune" || event.kind === "absorb") hunt.provoke(id, event.at, player);
    }
    lastHuntEvent = state.nextId - 1;
  }

  function syncSkillPositions(player: Vector3) {
    const state = session.current();
    if (!session.online && state.nextId > lastRelocationEvent + 1) {
      const relocation = state.events.findLast(event => event.id > lastRelocationEvent && event.kind === "relocate" && !event.source);
      lastRelocationEvent = state.nextId - 1;
      if (relocation?.ground) {
        const intended = toWorld(relocation.ground);
        const landing = relocation.respectTerrain ? traceLanding(player, intended) : intended;
        if (landing) player.set(landing.x, heightAt(landing.x, landing.z), landing.z);
        if (landing !== intended) session.command({ type: "syncPosition", position: toClient(player) }, state.now);
      }
    }
    if (inTown) {
      const { x, z } = toWorld(state.practice?.position ?? DUMMY_POSITION);
      if (dummy.x !== x || dummy.z !== z) dummy.set(x, heightAt(x, z), z);
    }
  }

  function syncHuntTargets(time: number) {
    if (!hunt || session.online || inTown || time < nextMobSync) return;
    nextMobSync = time + 65;
    const mobs: CombatMobTarget[] = hunt.targets().map(({ id, root: _root, hitHeight: _hitHeight, spawnId: _spawnId, ...mob }) =>
      ({ ...mob, id: toMobId(id) }));
    session.syncMobs(mobs, { minX: 0, maxX: bounds.maxX - bounds.minX, minZ: 0, maxZ: bounds.maxZ - bounds.minZ }, time);
  }

  function currentLightStep() {
    return session.catalog.schools.find(school => school.id === session.current().schoolId)
      ?.skills.find(skill => skill.mobility === "lightStep");
  }

  function updateFlight(time: number, player: Vector3) {
    syncSkillPositions(player);
    const flight = session.current().flight;
    if (!flight) {
      flying = undefined;
      backwardsFlight = undefined;
      return;
    }
    if (!flying || flying.flight.startedAt !== flight.startedAt || flying.flight.endsAt !== flight.endsAt) {
      const from = { x: flight.from.x + bounds.minX, z: flight.from.z + bounds.minZ };
      const to = { x: flight.to.x + bounds.minX, z: flight.to.z + bounds.minZ };
      const skill = currentLightStep();
      const reverse = backwardsFlight === flight ? asset?.reverse : undefined;
      const clips = reverse ?? (skill && asset?.clips[skill.id]);
      const lengths = clips?.map(clip => asset?.durations.get(clip));
      const [takeoff, glide, finish] = lengths ?? [];
      const animation = takeoff && glide && finish ? planLightStepAnimation([takeoff, glide, finish], flight.endsAt - flight.startedAt) : undefined;
      flying = { flight, from, to, fromY: heightAt(from.x, from.z), toY: heightAt(to.x, to.z), clips, animation,
        distance: Math.hypot(to.x - from.x, to.z - from.z),
        heading: Math.atan2(to.x - from.x, to.z - from.z) + (reverse ? Math.PI : 0) };
    }
    const t = MathUtils.clamp((time - flight.startedAt) / (flight.endsAt - flight.startedAt), 0, 1);
    const { from, to, fromY, toY, distance } = flying;
    const x = MathUtils.lerp(from.x, to.x, t);
    const z = MathUtils.lerp(from.z, to.z, t);
    const base = lightStepGroundHeight(heightAt(x, z), fromY, toY, distance, t);
    const arc = t < 1 ? lightStepArcHeight(from, to, player) : 0;
    player.set(x, base + arc, z);
    return flying.heading;
  }

  function sampleFlight(now: number) {
    if (!flying?.clips || !flying.animation) return;
    const sample = sampleLightStepAnimation(flying.animation, now - flying.flight.startedAt);
    return { ...sample, clip: flying.clips[sample.phase], clipDurationMs: flying.animation.lengths[sample.phase] };
  }

  return {
    entities,
    dummy,
    trainer,
    updateFlight,
    isNearTrainer(player: MapPoint) { return inTown && Math.hypot(player.x - trainer.x, player.z - trainer.z) <= 3; },
    canMove: session.canMove,
    movementMultiplier: (now = performance.now()) => combatMovementMultiplier(session.current(), now),
    takeWalkStop: session.takeWalkStop,
    defaultAttackSkill: session.defaultAttackSkill,
    attackDefault: session.attackDefault,
    lockDefaultAttack: session.lockDefaultAttack,
    stopDefaultAttack: session.stopDefaultAttack,
    aimingAtGround: session.aimingAtGround,
    cancelGroundTarget: session.cancelGroundTarget,
    castAt(player: Vector3, point: MapPoint) {
      const now = performance.now();
      session.tick(now, toClient(player), false);
      const teleport = session.aimingToTeleport();
      const pathBlocked = teleport && traceLanding(player, point) !== point;
      if (!session.castAt({ ...toClient(point), pathBlocked }, now) || !teleport) return;
      const { x, z } = toWorld(session.current().position);
      player.set(x, heightAt(x, z), z);
    },
    select(target: Recipient | null) {
      session.selectTarget(target, performance.now());
      entities.select(target === "dummy" ? "dummy" : undefined);
      hunt?.select(isMobRecipient(target) ? target.slice(4) : null);
    },
    leap(player: Vector3, facing: number, point: MapPoint) {
      session.tick(performance.now(), toClient(player), false);
      const before = session.current().flight;
      const skill = currentLightStep();
      const intended = skill ? limitLightStepDestination(player, point, skill.range.max) : point;
      const landing = traceLanding(player, intended);
      const state = session.command({ type: "lightStep", destination: toClient(landing ?? intended),
        terrain: landing ? "walkable" : "blocked", baseMoveSpeed: DEFAULT_CLIENT_MOVE_SPEED });
      if (!state.flight || before === state.flight) return false;
      session.stopDefaultAttack();
      if (targetPosition(state.selectedTarget) && isLightStepBackwards(facing, Math.atan2(intended.x - player.x, intended.z - player.z))) {
        backwardsFlight = state.flight;
      }
      return true;
    },
    update(time: number, player: Vector3, walked: boolean, moving = walked) {
      applyHuntEvents(player);
      syncHuntTargets(time);
      session.tick(time, toClient(player), walked);
      session.tickDefaultAttack(time, moving);
      syncSkillPositions(player);
      applyHuntEvents(player);
      const state = session.current();
      if (walked || state.flight) return;
      if (state.cast) return state.cast.ground ? toWorld(state.cast.ground) : targetPosition(state.cast.target);
      if (state.recoveryUntil <= time) return;
      const release = state.events.findLast(event => event.kind === "cast" && event.phase === "release" && !event.source);
      if (release?.ground) return toWorld(release.ground);
      return targetPosition(release?.target);
    },
    previewCast(skillId: number, now: number, ground?: MapPoint) {
      const state = session.current();
      const skill = skills.get(skillId);
      const actionGroup = skill?.presentation?.chargeActionGroup;
      if (!session.online || !skill || !actionGroup || state.cast || state.flight || state.mounted ||
          !(skill.chargeMs || skill.channelMs) || !canStartSkill(state, skill, now, ground)) return;
      const preview = castPreview = { skillId, actionGroup, startedAt: now,
        expiresAt: now + Math.min(CAST_PREVIEW_MS, skill.chargeMs || skill.channelMs), firstEventId: state.nextId };
      return () => { if (castPreview === preview) castPreview = undefined; };
    },
    actionPose(now: number, walking: boolean): ActorPoseSample | undefined {
      const state = session.current();
      if (state.flight) {
        const sample = sampleFlight(now);
        return sample && { clip: sample.clip, elapsedMs: sample.elapsedMs };
      }
      if (walking || state.mounted || combatPreventsActionPose(state, now)) {
        playerMovedAfter = state.nextId - 1;
        return;
      }
      if (state.cast) {
        const { id, phase, skillId, startedAt } = state.cast;
        const presentation = activeCastSkill(state, session.catalog)?.presentation;
        const actionGroup = phase === "charge" ? presentation?.chargeActionGroup
          : presentation?.chargeActionGroup ?? presentation?.releaseActionGroup;
        const preview = castPreview?.skillId === skillId &&
          (castPreview.castId === id || (castPreview.castId === undefined && now <= castPreview.expiresAt)) ? castPreview : undefined;
        if (preview) preview.castId = id;
        else castPreview = undefined;
        if (actionGroup) return { actionGroup, elapsedMs: Math.max(0, now - (preview?.startedAt ?? startedAt)), repeat: true };
        return;
      }
      const latest = state.events.findLast(event => !event.source &&
        (event.kind === "cast" || event.kind === "interrupt" || event.kind === "school"));
      if (castPreview) {
        if (now < castPreview.expiresAt && (latest?.id ?? 0) < castPreview.firstEventId) {
          return { actionGroup: castPreview.actionGroup, elapsedMs: now - castPreview.startedAt, repeat: true };
        }
        castPreview = undefined;
      }
      if (latest && latest.id > (lastPlayerAction?.id ?? 0)) lastPlayerAction = latest;
      const release = lastPlayerAction;
      if (release?.phase !== "release" || release.skillId === undefined || release.id <= playerMovedAfter) return;
      const defaultAttackId = session.defaultAttackSkill()?.id;
      if (release.skillId !== defaultAttackId && state.recoveryUntil <= now) return;
      return skillReleasePose(skills.get(release.skillId), now, release.at, defaultAttackId);
    },
    peerActionPose: peerCombat ? peerCombat.actionPose : undefined,
    effectTarget: targetObject,
    updatePeerEffects(now: number, root: Object3D, selfId: string | undefined, players: readonly OnlinePlayer[], actors: PeerCombatActors,
      publicView = true, frustum?: Frustum) {
      if (peerCombat) peerCasts = peerCombat.update(now, root, selfId, players, actors, publicView, frustum);
    },
    updateRibbons(now: number, root: Object3D) {
      const sample = flying && session.current().flight && sampleFlight(now);
      const phase: LightStepRibbonPhase | undefined = sample && sample.phase === 1 && flying
        ? { key: flying.flight.startedAt, action: sample.clip, elapsedMs: sample.elapsedMs, clipDurationMs: sample.clipDurationMs }
        : undefined;
      ribbons?.update(now, root, phase);
    },
    updateEffects(now: number, root: Object3D, camera: PerspectiveCamera, skillVariant: number, comboPhase?: ActorComboPhase) {
      const state = session.current();
      const ids = squad?.fighting() ? Object.keys(state.mobs ?? {}) as MobRecipient[] : [];
      const npcTraps = ids.flatMap(id => (squad?.actions(id)?.traps ?? []).map(trap => ({ ...trap, opponentMastery: 150 })));
      trapMarkers.update([...state.traps, ...npcTraps].filter(trap => isTrapVisible(state, trap)));
      const playerTarget: HitTarget = { root, hitHeight: 1.12, headHeight: 1.96, animatedAttachments: true };
      const sharedBoss = hunt?.bossEffects();
      if (sharedBoss) playBossEffects(sharedBoss, now, playerTarget);
      const ice = hunt?.bossDanger();
      if (iceVisual && iceVisual.id !== ice?.id) {
        if (!iceVisual.impacted) iceVisual.release?.abort();
        iceVisual = undefined;
      }
      if (ice?.skillId === BACH_LAM_HY_ICE.skillId) {
        if (!iceVisual) {
          const { x, z } = toWorld(ice.ground);
          const caster = new Object3D();
          caster.position.set(x, heightAt(x, z), z);
          caster.rotation.y = ice.heading;
          iceVisual = { id: ice.id, caster };
          if (!ice.released) {
            effects.play({ skillId: ice.skillId, phase: "charge", now: ice.startedAt,
              castId: -ice.id - 1, caster, casterHitHeight: 0 });
          }
        }
        if (ice.released && !iceVisual.release) {
          const release = iceVisual.release = new AbortController();
          effects.play({ skillId: ice.skillId, phase: "release", now: ice.endsAt - BACH_LAM_HY_ICE.impactDelayMs,
            caster: iceVisual.caster, casterHitHeight: 0, signal: release.signal });
        }
        if (ice.impacted) iceVisual.impacted = true;
      }
      if (state.nextId > lastEffectEvent + 1) {
        for (const event of state.events) {
          if (event.id <= lastEffectEvent || event.skillId === undefined ||
              (event.kind !== "cast" && event.kind !== "impact") ||
              (sharedBoss && event.source === toMobId(sharedBoss.mobId))) continue;
          const mobCaster = event.source && hunt?.target(event.source.slice(4));
          const caster = event.source ? squad?.target(event.source)?.root ?? mobCaster?.root : root;
          if (!caster) continue;
          let target = event.target === "player" ? playerTarget : targetObject(event.target);
          if (event.kind === "impact") {
            if (target) effects.playImpact(event.skillId, event.at, caster, target);
            continue;
          }
          if (!event.phase) continue;
          if (event.ground && event.phase === "release" && !skills.get(event.skillId)?.teleport) {
            target = effectTargetAt(event.ground);
          }
          const variant = event.source ? squad?.skillVariant(event.source) : skillVariant;
          const casterHitHeight = mobCaster && mobCaster.spawnId === BACH_LAM_HY_ID ? mobCaster.hitHeight ?? 1.6 : undefined;
          const args = { skillId: event.skillId, now: event.at, hitAt: event.hitAt, castId: event.castId,
            skillVariant: variant, caster, casterHitHeight, target };
          const casterId = event.source ?? "player";
          if (event.castId !== lastEffectCasts.get(casterId)) effects.play({ ...args, phase: "start" });
          effects.play({ ...args, phase: event.phase });
          if (event.castId !== undefined) lastEffectCasts.set(casterId, event.castId);
        }
        lastEffectEvent = state.nextId - 1;
      }
      // The opponent's own effects already arrive with their public appearance.
      const statuses = hunt || squad ? state.statuses
        : Object.fromEntries(Object.entries(state.statuses).filter(([id]) => !isDuelRecipient(id))) as CombatState["statuses"];
      effects.syncStatuses(now, statuses, root, targetObject, id => squad?.target(id)?.root ?? targetObject(id)?.root);
      effects.updateMeleeCombo(now, root, session.defaultAttackSkill()?.id, skillVariant, comboPhase);
      const npcCasts = [...ids.flatMap(id => squad?.actions(id)?.cast?.id ?? []), ...hunt?.castIds() ?? []];
      if (ice && !ice.released) npcCasts.push(-ice.id - 1);
      effects.update(now, camera, state.cast?.id, peerCasts.length ? [...npcCasts, ...peerCasts] : npcCasts);
    },
    project(camera: PerspectiveCamera, viewportHeight: number, player: Vector3, x: number, y: number,
      visible: boolean, delta: number) {
      const anchors: CombatAnchors = {};
      if (visible) anchors.player = { x, y };
      if (inTown) {
        entities.updateLabels(camera, viewportHeight, player, delta);
        const result = entities.project("dummy", camera, "damage");
        if (result.visible) anchors.dummy = { x: result.x, y: result.y };
      }
      for (const id of Object.keys(session.current().mobs ?? {})) {
        const rival = isDuelRecipient(id) ? targetObject(id) : undefined;
        if (!rival) continue;
        rival.root.getWorldPosition(rivalAnchor);
        rivalAnchor.y += (rival.headHeight ?? rival.hitHeight) + 0.35;
        if (projectLabel(rivalAnchor, camera, rivalPoint)) anchors[id as MobRecipient] = { x: rivalPoint.x, y: rivalPoint.y };
      }
      if (hunt || squad) {
        hunt?.updateLabels(camera, viewportHeight, player, delta);
        squad?.updateLabels(camera, viewportHeight, player);
        const events = session.current().events;
        for (let index = events.length - 1; index >= 0; index--) {
          const event = events[index];
          if (session.current().now - event.at > 2000) break;
          if (isMobRecipient(event.target) && !anchors[event.target]) {
            anchors[event.target] = hunt?.project(event.target.slice(4), camera) ?? squad?.project(event.target, camera);
          }
          if (event.source && !anchors[event.source]) {
            anchors[event.source] = hunt?.project(event.source.slice(4), camera) ?? squad?.project(event.source, camera);
          }
        }
      }
      session.setAnchors(anchors);
    },
    dispose() {
      if (peerCombat) peerCombat.dispose();
      effects.dispose();
      trapMarkers.dispose();
      ribbons?.dispose();
      entities.dispose();
      session.setAnchors({});
    },
  };
}
