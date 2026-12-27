import { Object3D, Sphere, type Frustum } from "three";
import { MOUNT_SKILL } from "@/lib/lac-duong-combat/basic-skills";
import { getDefaultAttackSkill } from "@/lib/lac-duong-combat/catalog";
import { isPeerRecipient, isPetRecipient, type ArenaPoint, type CombatCatalog, type CombatSkill, type Recipient } from "@/lib/lac-duong-combat/model";
import { PEER_EVENT_WINDOW_MS, type OnlinePlayer, type PeerCombatEvent } from "@/lib/luoyang-online/presence";
import { skillReleasePose, type ActorComboPhase, type ActorPoseSample } from "./actor";
import type { LightStepAsset } from "./client-assets";
import type { CrowdLevel } from "./crowd-load";
import type { createCombatProjectiles, HitTarget } from "./combat-projectiles";
import { createLightStepRibbons, type LightStepRibbonPhase } from "./light-step-ribbons";

export type PeerCombatActors = {
  target: (id: string) => HitTarget | undefined;
  weaponVariant: (id: string) => number | undefined;
  comboPhase: (id: string) => ActorComboPhase | undefined;
  flightRibbon: (id: string) => LightStepRibbonPhase | undefined;
  /** How far bystanders are cut back, and who is spared because the player is aiming at them. */
  crowd?: () => { level: CrowdLevel; selected?: string };
};

/** By crowd level: the share of particles kept, and how many players show the glow of their lasting effects. */
const BYSTANDER_DENSITY = [1, 0.7, 0.45, 0.3] as const;
const GLOWING_PLAYERS = [Infinity, 14, 8, 4] as const;
/** From this level, casting flashes and hits between other players are left out. */
const PLAIN_CASTS_LEVEL = 2;

type PeerPlayback = {
  seenAt: number;
  processedThrough: number;
  poseCancelledThrough: number;
  playedEvents?: OnlinePlayer["events"];
  offscreenEvents?: OnlinePlayer["events"];
  offscreenPlayed?: Set<number>;
  startedCast?: number;
  sustained?: string;
  ribbons?: ReturnType<typeof createLightStepRibbons>;
};

type Options = {
  scene: Object3D;
  effects: Pick<ReturnType<typeof createCombatProjectiles>, "ready" | "play" | "playImpact" | "syncPeerStatuses" | "updateMeleeCombo">;
  catalog: CombatCatalog;
  skills: ReadonlyMap<number, CombatSkill>;
  toWorld: (point: ArenaPoint) => ArenaPoint;
  heightAt: (x: number, z: number) => number;
  targetObject: (target: Recipient | undefined) => HitTarget | undefined;
  lightStep?: LightStepAsset;
};

export function createPeerCombatVisuals({ scene, effects, catalog, skills, toWorld, heightAt, targetObject, lightStep }: Options) {
  const defaultAttacks = new Map(catalog.schools.map(school => [school.id, getDefaultAttackSkill(school)?.id]));
  const playback = new Map<string, PeerPlayback>();
  const targetBounds = new Sphere(undefined, 2);
  let publicScene = new AbortController();
  let publicEntryAt = -Infinity;

  function clear() {
    publicScene.abort();
    for (const peer of playback.values()) peer.ribbons?.dispose();
    playback.clear();
  }

  function peerPlayback(id: string, now: number) {
    let peer = playback.get(id);
    if (!peer) {
      peer = { seenAt: now, processedThrough: 0, poseCancelledThrough: 0 };
      playback.set(id, peer);
    }
    peer.seenAt = now;
    return peer;
  }

  function actionPose(player: OnlinePlayer, now: number): ActorPoseSample | undefined {
    if (player.challenging) return;
    const latest = player.events?.findLast(event => event.kind === "cast" || event.kind === "interrupt");
    if (player.moving || player.actionBlocked || player.mounted || player.defeatedAt !== undefined) {
      if (latest) {
        const peer = peerPlayback(player.id, now);
        peer.poseCancelledThrough = Math.max(peer.poseCancelledThrough, latest.id);
      }
      if (player.defeatedAt !== undefined) return { clip: "playerFall", elapsedMs: Math.max(0, now - player.defeatedAt) };
      return;
    }
    const cast = player.cast;
    if (cast && cast.startedAt <= now && now < cast.endsAt) {
      const skill = cast.skillId === MOUNT_SKILL.id ? MOUNT_SKILL : skills.get(cast.skillId);
      const presentation = skill?.presentation;
      const actionGroup = presentation?.chargeActionGroup ?? (cast.phase === "channel" ? presentation?.releaseActionGroup : undefined);
      if (actionGroup) return { actionGroup, elapsedMs: now - cast.startedAt, repeat: true };
      return;
    }
    if (latest?.kind !== "cast" || latest.phase !== "release" || latest.at > now || latest.at < publicEntryAt ||
        latest.id <= (playback.get(player.id)?.poseCancelledThrough ?? 0)) return;
    const defaultAttackId = defaultAttacks.get(player.schoolId ?? -1);
    if (latest.skillId !== defaultAttackId && (player.recoveryUntil ?? 0) <= now) return;
    return skillReleasePose(skills.get(latest.skillId), now, latest.at, defaultAttackId);
  }

  function pointTarget(point: ArenaPoint, hitHeight: number): HitTarget {
    const { x, z } = toWorld(point);
    const root = new Object3D();
    root.position.set(x, heightAt(x, z), z);
    return { root, hitHeight };
  }

  function update(now: number, localRoot: Object3D, selfId: string | undefined, players: readonly OnlinePlayer[],
    actors: PeerCombatActors, publicView = true, frustum?: Frustum) {
    if (!publicView) {
      if (!publicScene.signal.aborted) {
        clear();
        effects.syncPeerStatuses([]);
      }
      publicEntryAt = now;
      return [];
    }
    if (publicScene.signal.aborted) publicScene = new AbortController();
    const signal = publicScene.signal;
    const activeCasts: string[] = [];
    const statuses: Parameters<typeof effects.syncPeerStatuses>[0][number][] = [];
    const { level, selected } = actors.crowd?.() ?? { level: 0 as const, selected: undefined };
    const density = BYSTANDER_DENSITY[level];
    const glowing = new Map<Object3D, number>();
    const localId = selfId === undefined ? undefined : `peer:${selfId}`;
    const localTarget: HitTarget = { root: localRoot, hitHeight: 1.12, headHeight: 1.96, animatedAttachments: true };
    const ready = effects.ready();
    const relevantAfter = Math.max(publicEntryAt, now - PEER_EVENT_WINDOW_MS);

    function findTarget(id: Recipient | undefined) {
      if (isPetRecipient(id)) return targetObject(id);
      if (isPeerRecipient(id)) return id === localId ? localTarget : actors.target(id.slice(5));
      return targetObject(id);
    }

    /** Whatever involves the player or their target is always shown in full. */
    const concerns = (caster: string, target: Recipient | undefined) => level === 0 || caster === selected ||
      (target !== undefined && (target === localId || (selected !== undefined && target === `peer:${selected}`)));

    for (const player of players) {
      if (player.challenging) continue;
      const peer = peerPlayback(player.id, now);
      const casterTarget = actors.target(player.id);
      if (!casterTarget) {
        peer.sustained = undefined;
        peer.ribbons?.dispose();
        peer.ribbons = undefined;
        if (!ready || peer.offscreenEvents === player.events) continue;
        peer.offscreenEvents = player.events;
        // A projectile aiming at a visible player or monster can cross the camera even when its caster is offscreen.
        const skillVariant = actors.weaponVariant(player.id) ?? 0;
        const oldest = player.events?.[0]?.id ?? Infinity;
        for (const id of peer.offscreenPlayed ?? []) if (id < oldest) peer.offscreenPlayed?.delete(id);
        for (const event of player.events ?? []) {
          if (event.id <= peer.processedThrough || event.at < relevantAfter || peer.offscreenPlayed?.has(event.id) ||
              event.target === "player" || (event.kind !== "impact" && event.phase !== "release")) continue;
          const target = event.ground && event.phase === "release" && !skills.get(event.skillId)?.teleport
            ? pointTarget(event.ground, 0) : findTarget(event.target);
          if (!target) continue;
          target.root.getWorldPosition(targetBounds.center).y += target.hitHeight;
          if (frustum && !frustum.intersectsSphere(targetBounds)) continue;
          const concerned = concerns(player.id, event.target);
          if (event.kind === "impact" && !concerned && level >= PLAIN_CASTS_LEVEL) continue;
          const { root: fallback, hitHeight } = pointTarget(event.origin ?? player.position, 1.12);
          fallback.rotation.y = player.heading;
          if (event.kind === "impact") effects.playImpact(event.skillId, event.at, fallback, target, signal, concerned ? 1 : density);
          else effects.play({ skillId: event.skillId, phase: "release", now: event.at, hitAt: event.hitAt,
            caster: fallback, casterHitHeight: hitHeight, skillVariant, target, projectile: "only", signal,
            density: concerned ? 1 : density });
          (peer.offscreenPlayed ??= new Set()).add(event.id);
        }
        continue;
      }
      const caster = casterTarget;
      const flight = actors.flightRibbon(player.id);
      if (flight && lightStep?.ribbons) {
        const { config, texture } = lightStep.ribbons;
        peer.ribbons ??= createLightStepRibbons(scene, config, texture);
        peer.ribbons.update(now, caster.root, flight);
      } else if (peer.ribbons) {
        peer.ribbons.dispose();
        peer.ribbons = undefined;
      }
      if (!ready) continue;

      const skillVariant = actors.weaponVariant(player.id) ?? 0;
      const active = player.cast && player.cast.startedAt <= now && now < player.cast.endsAt ? player.cast : undefined;
      const activeKey = active && `${player.id}:${active.id}:${caster.root.id}:${active.phase}`;
      if (activeKey) activeCasts.push(activeKey);

      function targetFor(id: Recipient | undefined, position?: ArenaPoint) {
        if (id === "player") return caster;
        return findTarget(id) ?? (position && pointTarget(position, 1.12));
      }

      function play(event: Omit<PeerCombatEvent, "id">, sustained?: string, offscreen = false) {
        if (event.kind === "interrupt") return;
        const concerned = concerns(player.id, event.target);
        const plain = !concerned && level >= PLAIN_CASTS_LEVEL;
        let target = targetFor(event.target, event.targetPosition);
        if (event.kind === "impact") {
          if (target && !offscreen && !plain) effects.playImpact(event.skillId, event.at, caster.root, target, signal, concerned ? 1 : density);
          return;
        }
        if (!event.phase) return;
        if (event.ground && event.phase === "release" && !skills.get(event.skillId)?.teleport) target = pointTarget(event.ground, 0);
        const args = {
          skillId: event.skillId, now: event.at, hitAt: event.hitAt, castId: sustained, skillVariant,
          caster: caster.root, target, origin: event.origin && toWorld(event.origin), signal,
          density: concerned ? 1 : density,
        };
        if (event.castId === undefined || event.castId !== peer.startedCast) {
          if (!plain) effects.play({ ...args, phase: "start" });
          peer.startedCast = event.castId;
        }
        // Expired charge/channel attachments should not be recreated on late frames.
        if (sustained || event.phase === "release") {
          effects.play({ ...args, phase: event.phase, projectile: offscreen ? "omit" : undefined });
        }
      }

      if (peer.playedEvents !== player.events) {
        for (const event of player.events ?? []) {
          if (event.id <= peer.processedThrough) continue;
          peer.processedThrough = event.id;
          if (event.at < relevantAfter) continue;
          const sustained = active && event.castId === active.id && event.phase === active.phase ? activeKey : undefined;
          if (sustained && sustained === peer.sustained) continue;
          play(event, sustained, peer.offscreenPlayed?.delete(event.id));
          if (sustained) peer.sustained = sustained;
        }
        peer.playedEvents = player.events;
      }
      if (active && activeKey !== peer.sustained) {
        const { id: castId, startedAt: at, phase, skillId, target, ground } = active;
        play({ kind: "cast", castId, at, phase, skillId, target, ground }, activeKey);
        peer.sustained = activeKey;
      } else if (!active) peer.sustained = undefined;

      const combo = actors.comboPhase(player.id);
      if (combo) effects.updateMeleeCombo(now, caster.root, defaultAttacks.get(player.schoolId ?? -1), skillVariant, combo, signal);
      if (player.statuses?.length && Number.isFinite(GLOWING_PLAYERS[level])) {
        const at = caster.root.matrixWorld.elements, own = localRoot.matrixWorld.elements;
        glowing.set(caster.root, player.id === selected ? -1 : (at[12] - own[12]) ** 2 + (at[14] - own[14]) ** 2);
      }
      for (const status of player.statuses ?? []) {
        if (status.appliedAt > now || (status.expiresAt !== null && status.expiresAt <= now)) continue;
        statuses.push({ key: `${player.id}:${status.instanceId}`, presentationId: status.presentationId, target: caster,
          owner: status.source ? findTarget(status.source)?.root : caster.root, appliedAt: status.appliedAt });
      }
    }
    for (const [id, peer] of playback) {
      if (peer.seenAt === now) continue;
      peer.ribbons?.dispose();
      peer.ribbons = undefined;
      peer.sustained = undefined;
      if (now - peer.seenAt > PEER_EVENT_WINDOW_MS) playback.delete(id);
    }
    if (glowing.size > GLOWING_PLAYERS[level]) {
      const nearest = new Set([...glowing].sort((left, right) => left[1] - right[1]).slice(0, GLOWING_PLAYERS[level]).map(([root]) => root));
      effects.syncPeerStatuses(statuses.filter(status => nearest.has(status.target.root)), signal, density);
    } else effects.syncPeerStatuses(statuses, signal, density);
    return activeCasts;
  }

  return { actionPose, update, dispose: clear };
}
