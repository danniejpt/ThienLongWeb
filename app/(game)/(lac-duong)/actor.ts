import * as THREE from "three";
import type { HoaDangBreakView, HoaDangPlaceView } from "@/lib/hoa-dang";
import { MOUNT_SKILL, PET_SUMMON_SKILL } from "@/lib/lac-duong-combat/basic-skills";
import type { ArenaPoint, CombatEvent, CombatSkill } from "@/lib/lac-duong-combat/model";
import type { ActorResource } from "./client-assets";
import { fitPlayerActions, playerJoint } from "./character-model";
import type { EffectLightSample } from "./effect-lighting";
import { EQUIPMENT_TEMPLATES } from "./equipment-state";
import { createMountIdleEffect } from "./mount-idle";
import { createMountRunEffect } from "./mount-run";
import { createMountParticles } from "./mount-particles";
import { createMountSurfaceEffect, findMountAuraSurface } from "./mount-surface";
import { createOutfitFlowLight } from "./outfit-flow-light";
import { shopAppearance } from "./shop-appearance";

const MOUNT_IDLE_DELAY = 6;
const MOUNT_IDLE_FADE = 0.2;
const COMBO_BLEND_SECONDS = 0.14;
// Allow one live server frame for a confirmed release to reach the client.
const COMBO_FRAME_GRACE_MS = 50;
const WEAPON_POSE_BY_TYPE: readonly string[] = ["spear", "spear", "sword", "pair", "fan", "ring"];
// Zero-based indices for the native ActionSet columns after the group ID.
const SKILL_VARIANT_BY_TYPE: readonly number[] = [2, 1, 4, 3, 7, 6];
// Idle slots 14 and 51 both list the fan animation in the staff column.
const COMBAT_IDLE_BY_VARIANT: readonly string[] = ["Unarmed", "Spear", "Saber", "Pair", "Sword", "Fan", "Ring", "Fan"];

type WeaponPose = {
  idle?: THREE.AnimationAction;
  move?: THREE.AnimationAction;
  weight: number;
};
type CombatIdle = { action: THREE.AnimationAction; weight: number };

type ActionPhase = { source: THREE.AnimationClip; hideWeapon: boolean };
type ActionSample = ActionPhase & { elapsed: number; endingMs?: number };
type RiderRelaxation = { progress: number; weight: number };
type MountMetadata = Pick<ActorResource["info"], "rideId" | "riderPose" | "riderWeapon" | "riderMotion">;

export type ActorPoseSample = ({ clip: string | THREE.AnimationClip; repeat?: boolean; hideWeapon?: boolean } | {
  actionGroup: string; repeat?: boolean; continuousReleaseAt?: number; maxReleaseMs?: number;
}) & { elapsedMs: number };
export type ActorComboPhase = { key: number; elapsedMs: number; clipDurationMs: number };

export function hoaDangDiggingPose(cast: HoaDangBreakView | undefined, serverNow: number): ActorPoseSample | undefined {
  if (!cast || serverNow >= cast.completesAt) return;
  return { clip: "hoaDangDig", repeat: true, hideWeapon: true, elapsedMs: Math.max(0, serverNow - cast.startedAt) };
}

export function hoaDangPlacePose(cast: HoaDangPlaceView | undefined, serverNow: number): ActorPoseSample | undefined {
  const actionGroup = MOUNT_SKILL.presentation?.chargeActionGroup;
  if (!cast || !actionGroup || serverNow >= cast.completesAt) return;
  return { actionGroup, repeat: true, elapsedMs: Math.max(0, serverNow - cast.startedAt) };
}

export function skillReleasePose(skill: CombatSkill | undefined, now: number, releasedAt: number,
  defaultAttackId?: number): ActorPoseSample | undefined {
  if (!skill?.presentation?.releaseActionGroup || skill.mobility || skill.channelMs) return;
  const { releaseActionGroup: actionGroup, actionType } = skill.presentation;
  const elapsedMs = Math.max(0, now - releasedAt);
  if (skill.id === defaultAttackId) return { actionGroup, elapsedMs, continuousReleaseAt: releasedAt };
  return { actionGroup, elapsedMs, maxReleaseMs: actionType === 0 ? skill.actionMs : undefined };
}

/** Time since a skill was released, for what strikes along with the body. Charging and channelling poses repeat. */
export const releaseElapsed = (pose: ActorPoseSample | undefined) => pose && "actionGroup" in pose && !pose.repeat ? pose.elapsedMs : undefined;

export function createFighterReleasePlayback() {
  let latest: CombatEvent | undefined;
  let previousPosition: ArenaPoint | undefined;
  let interruptedThrough = 0;

  return (event: CombatEvent | undefined, position: ArenaPoint, inactiveThrough?: number) => {
    const moved = previousPosition && Math.hypot(position.x - previousPosition.x, position.z - previousPosition.z) > 0.001;
    previousPosition = position;
    if (inactiveThrough !== undefined) interruptedThrough = Math.max(interruptedThrough, inactiveThrough);
    // A release in the same snapshot as movement is the newer action. Interpolated movement does not cancel it.
    if (event && event.id > (latest?.id ?? 0)) latest = event;
    else if (moved && latest) interruptedThrough = Math.max(interruptedThrough, latest.id);
    if (latest?.phase === "release" && latest.id > interruptedThrough) return latest;
  };
}

export function createActor({ model, info, actionClips, diggingClip, diggingTool, stealthClips, combatIdleClips, skillActionGroups,
  hideWeaponGroups, femaleRiderActions }: ActorResource,
  isMount = false, targetHeadHeight?: number) {
  const root = model.scene;
  const bounds = info.scale == null || info.groundOffset == null ? new THREE.Box3().setFromObject(root) : undefined;
  const height = bounds ? bounds.max.y - bounds.min.y : 0;
  const scale = info.scale ?? (Number.isFinite(height) && height > 0 ? 1.85 / height : 1);
  root.scale.setScalar(scale);
  root.position.y = info.groundOffset ?? (bounds && Number.isFinite(bounds.min.y) ? -bounds.min.y * scale : 0);
  root.rotation.y = info.headingOffset ?? 0;

  // The rest-pose head joint gives a consistent reference across different outfits.
  const head = isMount ? undefined : playerJoint(root, "m_Bip01_Head");
  const headY = head?.getWorldPosition(new THREE.Vector3()).y;
  const standingHeadHeight = headY && Number.isFinite(headY) && headY > 0 ? headY : undefined;
  const heightScale = standingHeadHeight && targetHeadHeight && Number.isFinite(targetHeadHeight) && targetHeadHeight > 0
    ? targetHeadHeight / standingHeadHeight : 1;
  if (heightScale !== 1) {
    root.scale.multiplyScalar(heightScale);
    root.position.y *= heightScale;
  }

  const sources = new Map(fitPlayerActions(root, actionClips ?? [], info.actionSourcePose).map(source => [source.name, source]));
  const nativeRider = info.gender === "female" ? femaleRiderActions : undefined;
  const nativeSummon = nativeRider?.clips.find(source => source.name === nativeRider.summon);
  if (diggingClip) sources.set(diggingClip.name, diggingClip);
  const pickaxeLocator = diggingTool?.handLocators[info.gender ?? "male"];
  const pickaxeHand = pickaxeLocator && root.getObjectByName(pickaxeLocator.bone);
  const pickaxeMaterials: THREE.Material[] = [];
  let pickaxe: THREE.Group | undefined;
  const clip = (name: string) => THREE.AnimationClip.findByName(model.animations, name) ?? sources.get(name);
  const idleClip = clip(info.idle ?? "idle");
  const relaxClip = isMount && info.relax ? clip(info.relax) : null;
  const moveClip = clip(isMount ? (info.run ?? "run") : (info.walk ?? "walk"));
  const jumpClip = clip(info.jump ?? "jump");
  const moveJumpClip = clip(info.moveJump ?? "moveJump");
  const rideIdleClip = clip(info.rideIdle ?? "rideIdle");
  const rideRunClip = clip(info.rideRun ?? "rideRun");
  if (!idleClip || !moveClip || (!isMount && (!rideIdleClip || !rideRunClip))) {
    throw new Error("Thiếu hoạt ảnh gốc cho " + (info.name ?? "nhân vật"));
  }

  const mixer = new THREE.AnimationMixer(root);
  const idle = mixer.clipAction(idleClip).play();
  const hiddenWeaponGroups = new Set(hideWeaponGroups);
  let petSummonRelease: THREE.AnimationClip | undefined;
  let skillVariant = 0;
  let displayedWeaponVariant = 0;
  const actionSequences = new Map<string, ActionPhase[] | null>();
  let sampledAuthoredClip = false;
  let sampledAction: THREE.AnimationAction | undefined;
  const comboBlendClips = new WeakMap<THREE.AnimationClip, THREE.AnimationClip>();
  let comboBlend: { action: THREE.AnimationAction; weight: number; elapsed: number } | undefined;
  let combo: { sequence: ActionPhase[]; start: number; lastRelease: number } | undefined;
  let comboPhase: ActorComboPhase | undefined;
  let weaponVisible = true;
  const weaponPoses = new Map<string, WeaponPose>();
  let activeWeaponPose: WeaponPose | undefined;
  const combatIdles = new Map<string, CombatIdle | undefined>();
  let stealthMove: THREE.AnimationAction | undefined;
  const relax = relaxClip && mixer.clipAction(relaxClip).setEffectiveWeight(0).play();
  if (relax) relax.paused = true;
  const idleEffect = isMount ? createMountIdleEffect(root) : undefined;
  const runEffect = isMount ? createMountRunEffect(root) : undefined;
  const particleEffect = isMount ? createMountParticles(model) : undefined;
  let outfitFlowLight = isMount ? undefined : createOutfitFlowLight(model);
  let surfaceEffect: ReturnType<typeof createMountSurfaceEffect>;
  let prepareSurfaceEffect = isMount;
  let effectsEnabled = true;
  let stoppedFor = 0;
  const riderRelaxation: RiderRelaxation = { progress: 0, weight: 0 };
  const move = mixer.clipAction(moveClip).setEffectiveWeight(0).play();
  const rideIdle = rideIdleClip && mixer.clipAction(rideIdleClip).setEffectiveWeight(0).play();
  const rideRun = rideRunClip && mixer.clipAction(rideRunClip).setEffectiveWeight(0).play();
  const rideWingClip = clip("rideWing");
  const rideWing = rideWingClip && mixer.clipAction(rideWingClip).setEffectiveWeight(0).play();
  let wingPose = false;
  let nativeRide: NonNullable<ActorResource["femaleRiderActions"]>["mounts"][number] | undefined;
  let mountRider: MountMetadata["riderMotion"];
  let nativeStanding: THREE.AnimationAction | undefined;
  let riderMove: THREE.AnimationAction | undefined;
  let nativeRelax: THREE.AnimationAction | undefined;
  let ridePeriod = 1;
  let showRiderWeapon = true;
  const defaultRideAnchor = info.rideAnchor ?? [0, 1.55, -0.04] as const;
  const rideAnchor = new THREE.Vector3(...defaultRideAnchor).multiplyScalar(heightScale);
  const seatBone = info.seatBone && root.getObjectByName(info.seatBone);
  // The fox's saddle twists independently of its heading during the turn.
  const seatFacingBone = info.rideId === 283 ? root.getObjectByName("Bip01_Head") : undefined;
  const seatVector = new THREE.Vector3(...(info.seat ?? [0, 1.95, 0]));
  const seatOffset = new THREE.Vector3(...(info.seatOffset ?? [0, 0, 0]));
  const animatedSeat = seatBone ? {
    matrix: new THREE.Matrix4(),
    direction: new THREE.Vector3(),
    // Express the rider's bind-pose forward in the saddle bone's axes.
    forward: new THREE.Vector3(0, 0, 1).applyQuaternion(seatBone.getWorldQuaternion(new THREE.Quaternion()).invert()),
  } : undefined;
  const auraSurface = isMount ? findMountAuraSurface(root) : undefined;
  const aura = isMount ? info.auraLight ?? (info.rideId === 273
    ? { color: 0xad80fa, intensity: 0.62, range: 4.6 } : undefined) : undefined;
  const auraForward = new THREE.Vector3();
  const nightLight = isMount && info.nightLightColor ? {
    color: new THREE.Color(info.nightLightColor),
    position: seatVector.clone().multiplyScalar(0.45),
    amount: 0,
  } : undefined;
  let disposed = false;

  function resetIdle() {
    stoppedFor = 0;
    riderRelaxation.weight = 0;
    idleEffect?.hide();
  }

  function showPickaxe(visible: boolean) {
    if (visible && !pickaxe && diggingTool && pickaxeHand && pickaxeLocator) {
      pickaxe = diggingTool.scene.clone();
      pickaxe.position.fromArray(pickaxeLocator.translation);
      pickaxe.quaternion.fromArray(pickaxeLocator.rotation);
      // A stealth fade owns its material state even when tools share geometry and textures.
      pickaxe.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        function cloneMaterial(material: THREE.Material) {
          const cloned = material.clone();
          pickaxeMaterials.push(cloned);
          return cloned;
        }
        object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
      });
      pickaxeHand.add(pickaxe);
    }
    if (pickaxe) pickaxe.visible = visible;
  }

  function weaponAction(name: string, time: number) {
    const source = clip(name);
    if (!source) return undefined;
    const action = mixer.clipAction(source).setEffectiveWeight(0).play();
    action.time = time % source.duration;
    return action;
  }

  function currentCombatIdle() {
    if (!combatIdleClips) return;
    const name = `combatIdle${COMBAT_IDLE_BY_VARIANT[displayedWeaponVariant] ?? "Unarmed"}`;
    if (!combatIdles.has(name)) {
      const source = THREE.AnimationClip.findByName(combatIdleClips, name);
      const action = source && mixer.clipAction(source).setEffectiveWeight(0).play();
      combatIdles.set(name, action ? { action, weight: 0 } : undefined);
    }
    return combatIdles.get(name);
  }

  function blendPoseWeight(weight: number, targetWeight: number, delta: number) {
    const nextWeight = delta > 0 ? THREE.MathUtils.damp(weight, targetWeight, 18, delta) : targetWeight;
    return Math.abs(nextWeight - targetWeight) < 0.001 ? targetWeight : nextWeight;
  }

  function skillSequence(group: string, variant = skillVariant) {
    const key = variant + ":" + group;
    if (!actionSequences.has(key)) {
      const parts = group.split(";").map(part => {
        if (nativeSummon && part === MOUNT_SKILL.presentation?.chargeActionGroup) {
          return { source: nativeSummon, hideWeapon: true };
        }
        if (!isMount && part === PET_SUMMON_SKILL.presentation?.releaseActionGroup) {
          petSummonRelease ??= idle.getClip().clone();
          return { source: petSummonRelease, hideWeapon: false };
        }
        const alias = skillActionGroups?.[part]?.[variant];
        const source = alias ? sources.get(alias) : undefined;
        return source && { source, hideWeapon: hiddenWeaponGroups.has(part) };
      });
      actionSequences.set(key, parts.every((phase): phase is ActionPhase => !!phase) ? parts : null);
    }
    return actionSequences.get(key);
  }

  function sourceSample(pose: ActorPoseSample | undefined): ActionSample | undefined {
    if (!pose || "clip" in pose || pose.continuousReleaseAt === undefined) combo = undefined;
    if (!pose || !Number.isFinite(pose.elapsedMs)) return undefined;
    let elapsed = Math.max(0, pose.elapsedMs / 1000);
    if ("clip" in pose) {
      const source = typeof pose.clip === "string" ? sources.get(pose.clip)
        ?? (jumpClip?.name === pose.clip ? jumpClip : undefined)
        ?? (moveJumpClip?.name === pose.clip ? moveJumpClip : undefined) : pose.clip;
      if (!source) return undefined;
      if (pose.repeat && source.duration > 0) elapsed %= source.duration;
      return { source, elapsed, hideWeapon: !!pose.hideWeapon };
    }
    // Mounting stows the weapon and uses the unarmed clip when its weapon column is empty.
    const useUnarmedFallback = pose.continuousReleaseAt !== undefined ||
      pose.actionGroup === MOUNT_SKILL.presentation?.chargeActionGroup;
    const sequence = skillSequence(pose.actionGroup) ?? (useUnarmedFallback ? skillSequence(pose.actionGroup, 0) : undefined);
    if (!sequence) return undefined;
    const releaseLimit = (pose.maxReleaseMs ?? 0) / 1000;
    if (sequence.length === 1 && releaseLimit > 0 && sequence[0].source.duration > releaseLimit) {
      // Native type 0 releases speed up just enough to fit SkillTemplate's action time.
      elapsed *= sequence[0].source.duration / releaseLimit;
    }
    if (pose.continuousReleaseAt !== undefined && sequence.length === 1) {
      const release = pose.continuousReleaseAt;
      const durationMs = Math.round(sequence[0].source.duration * 1000);
      if (durationMs <= 0) return undefined;
      if (combo?.sequence !== sequence || release < combo.lastRelease || release - combo.lastRelease >= durationMs) {
        combo = { sequence, start: release, lastRelease: release };
      }
      combo.lastRelease = release;
      const cycleTime = (release - combo.start) % durationMs + Math.max(0, pose.elapsedMs);
      // A new cycle needs another confirmed release. The current cycle can finish after recovery.
      if (cycleTime >= durationMs) {
        const endingMs = Math.max(0, cycleTime - durationMs - COMBO_FRAME_GRACE_MS);
        if (endingMs >= COMBO_BLEND_SECONDS * 1000) return undefined;
        return { ...sequence[0], elapsed: sequence[0].source.duration, endingMs };
      }
      elapsed = cycleTime / 1000;
    }
    // Native charge and channel commands loop one ActionSet animation at its authored rate.
    if (pose.repeat && sequence.length === 1 && sequence[0].source.duration > 0) elapsed %= sequence[0].source.duration;
    for (const [index, phase] of sequence.entries()) {
      if (elapsed < phase.source.duration || (pose.repeat && index === sequence.length - 1)) return { ...phase, elapsed };
      elapsed -= phase.source.duration;
    }
    // Delayed damage can arrive after the native release animation has already finished.
    return undefined;
  }

  function sampleAction(pose: ActorPoseSample | undefined, delta: number) {
    const current = sourceSample(pose);
    const authoredClip = !!(current && pose && "clip" in pose && typeof pose.clip !== "string");
    comboPhase = current && current.endingMs === undefined && combo ? {
      key: combo.start,
      elapsedMs: current.elapsed * 1000,
      clipDurationMs: current.source.duration * 1000,
    } : undefined;
    weaponVisible = !current?.hideWeapon;
    if (sampledAction && sampledAction.getClip() !== current?.source) {
      comboBlend?.action.stop();
      if (sampledAuthoredClip || authoredClip) {
        sampledAction.stop();
        comboBlend = undefined;
      } else {
        comboBlend = { action: sampledAction, weight: sampledAction.getEffectiveWeight(), elapsed: 0 };
      }
      sampledAction = undefined;
    }
    sampledAuthoredClip = authoredClip;
    if (authoredClip && comboBlend) {
      comboBlend.action.stop();
      comboBlend = undefined;
    }
    if (current && combo && sampledAction && current.elapsed < sampledAction.time) {
      // Keep the previous pose while the next confirmed cycle starts. The authored end and start differ.
      comboBlend?.action.stop();
      let clip = comboBlendClips.get(current.source);
      if (!clip) {
        clip = new THREE.AnimationClip(current.source.name, current.source.duration, current.source.tracks, current.source.blendMode);
        comboBlendClips.set(current.source, clip);
      }
      const outgoing = mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce, 1).play();
      outgoing.paused = true;
      outgoing.time = sampledAction.time;
      comboBlend = { action: outgoing, weight: sampledAction.getEffectiveWeight(), elapsed: 0 };
    }
    if (current) {
      if (!sampledAction) {
        if (comboBlend?.action.getClip() === current.source) {
          comboBlend.action.stop();
          comboBlend = undefined;
        }
        sampledAction = mixer.clipAction(current.source).reset().setLoop(THREE.LoopOnce, 1).play();
        sampledAction.paused = true;
      }
      sampledAction.time = Math.min(current.elapsed, current.source.duration);
    }
    const endWeight = current ? 1 - THREE.MathUtils.smoothstep((current.endingMs ?? 0) / 1000, 0, COMBO_BLEND_SECONDS) : 0;
    if (!comboBlend) {
      sampledAction?.setEffectiveWeight(endWeight);
      return endWeight;
    }
    const blend = THREE.MathUtils.smoothstep(comboBlend.elapsed, 0, COMBO_BLEND_SECONDS);
    const outgoing = comboBlend.weight * (1 - blend);
    const incoming = endWeight * blend;
    comboBlend.action.setEffectiveWeight(outgoing);
    sampledAction?.setEffectiveWeight(incoming);
    if (blend === 1) {
      comboBlend.action.stop();
      comboBlend = undefined;
    } else comboBlend.elapsed += delta;
    return outgoing + incoming;
  }

  function ridingAction(current: THREE.AnimationAction | undefined, source?: THREE.AnimationClip | string) {
    if (typeof source === "string") {
      if (current?.getClip().name === source) return current;
      source = nativeRider?.clips.find(clip => clip.name === source);
    } else if (current?.getClip() === source) return current;
    current?.stop();
    return source ? mixer.clipAction(source).play() : undefined;
  }

  return {
    root,
    standingHeadHeight: standingHeadHeight === undefined ? undefined : standingHeadHeight * heightScale,
    resetIdle() {
      resetIdle();
      runEffect?.hide();
      particleEffect?.hide();
      surfaceEffect?.setLight();
      surfaceEffect?.setAuraLight();
    },
    sampleAuraLight(sample: EffectLightSample) {
      const material = auraSurface?.material;
      const source = Array.isArray(material) ? undefined : material;
      const opacity = auraSurface ? (auraSurface.visible && source?.visible ? source.opacity : 0) : 1;
      if (disposed || !root.visible || !aura || opacity <= 0.01) {
        surfaceEffect?.setAuraLight();
        return false;
      }
      if (seatBone) seatBone.localToWorld(sample.position.copy(seatOffset));
      else root.localToWorld(sample.position.copy(seatVector));
      sample.position.addScaledVector(root.getWorldDirection(auraForward), 0.28);
      sample.position.y += 0.38;
      sample.color.set(aura.color);
      sample.intensity = aura.intensity * THREE.MathUtils.clamp(opacity, 0, 1);
      sample.range = aura.range;
      surfaceEffect?.setAuraLight(sample);
      return true;
    },
    sampleLight(sample: EffectLightSample) {
      const active = root.visible && (idleEffect?.sampleLight(sample) || runEffect?.sampleLight(sample) || false);
      surfaceEffect?.setLight(active ? sample : undefined);
      if (!active && root.visible && effectsEnabled && nightLight && nightLight.amount > 0.02) {
        root.localToWorld(sample.position.copy(nightLight.position));
        sample.color.copy(nightLight.color);
        sample.range = 5.4;
        sample.intensity = 0.55 * nightLight.amount;
        return true;
      }
      return active;
    },
    setNightLighting(night: number) {
      if (!nightLight) return;
      nightLight.amount = effectsEnabled ? night * night : 0;
      outfitFlowLight?.setNight(nightLight.amount, nightLight.color);
    },
    setEffectsEnabled(enabled: boolean) {
      effectsEnabled = enabled;
      surfaceEffect?.setEnabled(enabled);
      outfitFlowLight?.setEnabled(enabled);
      if (!enabled) {
        runEffect?.hide();
        particleEffect?.hide();
      }
    },
    setWeapon(weaponId?: number | null, weaponSkinId?: number) {
      const weapon = isMount || weaponId == null ? undefined : EQUIPMENT_TEMPLATES.get(weaponId);
      const weaponType = weapon?.equipPoint === 0 ? weapon.equipmentType : -1;
      const skinType = isMount ? undefined : shopAppearance(weaponSkinId)?.displayedWeaponType;
      const displayedType = skinType ?? weaponType;
      skillVariant = SKILL_VARIANT_BY_TYPE[weaponType] ?? (weaponId == null ? 0 : -1);
      displayedWeaponVariant = SKILL_VARIANT_BY_TYPE[displayedType] ?? skillVariant;
      const prefix = WEAPON_POSE_BY_TYPE[displayedType];
      activeWeaponPose = undefined;
      if (!prefix) return;
      let pose = weaponPoses.get(prefix);
      if (!pose) {
        pose = { idle: weaponAction(`${prefix}Idle`, idle.time), move: weaponAction(`${prefix}Walk`, move.time), weight: 0 };
        weaponPoses.set(prefix, pose);
      }
      activeWeaponPose = pose;
    },
    weaponVisible: () => weaponVisible,
    riderWeaponVisible: () => showRiderWeapon,
    riderRelaxation: () => riderRelaxation.weight > 0 ? riderRelaxation : undefined,
    skillVariant: () => skillVariant,
    skillComboPhase: () => comboPhase,
    jumpAnimation(moving: boolean) {
      const source = (moving ? moveJumpClip : jumpClip) ?? jumpClip ?? moveJumpClip;
      if (source && source.duration > 0) {
        return { clip: source.name, durationMs: source.duration * 1000, flip: source === moveJumpClip };
      }
    },
    rideAnchor,
    movementPeriod: moveClip.duration,
    setRidePose(mount: MountMetadata, period: number) {
      wingPose = mount.riderPose === "rideWing" && !!rideWing;
      mountRider = mount.riderMotion;
      nativeRide = mount.rideId === undefined ? undefined : nativeRider?.mounts[mount.rideId];
      showRiderWeapon = (mountRider ? undefined : nativeRide?.showWeapon) ?? mount.riderWeapon === "shown";
      ridePeriod = period;
      rideAnchor.set(...(mountRider?.anchor ?? defaultRideAnchor)).multiplyScalar(heightScale);
      if (rideRun && rideRunClip) rideRun.setEffectiveTimeScale(rideRunClip.duration / period);
    },
    sampleSeat(stance: THREE.Object3D, position: THREE.Vector3) {
      if (!seatBone || !animatedSeat) {
        position.copy(seatVector);
        return 0;
      }
      // The saddle descends from the same stance as the rider.
      seatBone.updateWorldMatrix(true, false);
      const { matrix, direction, forward } = animatedSeat;
      matrix.copy(stance.matrixWorld).invert();
      position.copy(seatOffset).applyMatrix4(seatBone.matrixWorld);
      if (seatFacingBone) {
        seatFacingBone.getWorldPosition(direction).sub(position);
      } else {
        direction.copy(forward).transformDirection(seatBone.matrixWorld);
      }
      position.applyMatrix4(matrix);
      direction.transformDirection(matrix);
      return Math.atan2(direction.x, direction.z);
    },
    update(delta: number, movement: number, riding = false, moving = false, action?: ActorPoseSample, stealthed = false,
      inCombat = false, mountRelaxation?: RiderRelaxation) {
      const sampled = sampleAction(riding ? undefined : action, delta);
      const customRide = riding ? mountRider : undefined;
      const ridingMotion = riding ? nativeRide : undefined;
      if ((customRide || ridingMotion) && comboBlend) {
        comboBlend.action.stop();
        comboBlend = undefined;
      }
      showPickaxe(!riding && !!diggingClip && !!action && "clip" in action && action.clip === diggingClip.name);
      const stealthClip = stealthed
        ? stealthClips?.find(clip => clip.name === "stealth" + displayedWeaponVariant) ?? stealthClips?.[0]
        : undefined;
      if (stealthMove?.getClip() !== stealthClip) {
        stealthMove?.stop();
        stealthMove = stealthClip && mixer.clipAction(stealthClip).play();
      }
      let relaxWeight = 0;
      if (relax && relaxClip) {
        if (moving || sampled) resetIdle();
        else stoppedFor += delta;
        const phase = stoppedFor - MOUNT_IDLE_DELAY;
        if (phase >= 0 && phase < relaxClip.duration) {
          relax.time = phase;
          relaxWeight = Math.min(1, phase / MOUNT_IDLE_FADE, (relaxClip.duration - phase) / MOUNT_IDLE_FADE);
          riderRelaxation.progress = phase / relaxClip.duration;
          if (info.relaxEffect) idleEffect?.update(phase - info.relaxEffect.at);
        } else if (phase >= relaxClip.duration) resetIdle();
        riderRelaxation.weight = relaxWeight;
        relax.setEffectiveWeight(relaxWeight);
      }
      const locomotionWeight = riding ? 0 : 1 - sampled;
      const idleWeight = locomotionWeight * (1 - movement) * (1 - relaxWeight);
      const movementWeight = locomotionWeight * movement;
      const moveWeight = stealthMove ? 0 : movementWeight;
      stealthMove?.setEffectiveWeight(movementWeight);
      const activeCombatIdle = !isMount && !riding && (inCombat || stealthed) ? currentCombatIdle() : undefined;
      let neutralIdleWeight = idleWeight;
      for (const pose of combatIdles.values()) {
        if (!pose) continue;
        const targetWeight = Number(pose === activeCombatIdle);
        if (pose.weight === 0 && targetWeight === 0) continue;
        pose.weight = blendPoseWeight(pose.weight, targetWeight, delta);
        const weight = idleWeight * pose.weight;
        pose.action.setEffectiveWeight(weight);
        neutralIdleWeight -= weight;
      }
      neutralIdleWeight = Math.max(0, neutralIdleWeight);
      let baseIdleWeight = 1;
      let baseMoveWeight = 1;
      for (const pose of weaponPoses.values()) {
        const targetWeight = Number(pose === activeWeaponPose);
        if (pose.weight === 0 && targetWeight === 0) continue;
        pose.weight = blendPoseWeight(pose.weight, targetWeight, delta);
        if (pose.idle) {
          pose.idle.setEffectiveWeight(neutralIdleWeight * pose.weight);
          baseIdleWeight -= pose.weight;
        }
        if (pose.move) {
          pose.move.setEffectiveWeight(moveWeight * pose.weight);
          baseMoveWeight -= pose.weight;
        }
      }
      idle.setEffectiveWeight(neutralIdleWeight * Math.max(0, baseIdleWeight));
      move.setEffectiveWeight(moveWeight * Math.max(0, baseMoveWeight));
      const fallbackRide = riding && !customRide && !ridingMotion;
      rideIdle?.setEffectiveWeight(fallbackRide && !wingPose ? 1 - movement : 0);
      rideRun?.setEffectiveWeight(fallbackRide && !wingPose ? movement : 0);
      rideWing?.setEffectiveWeight(fallbackRide && wingPose ? 1 : 0);
      const armed = skillVariant === 0 ? 0 : 1;
      const standing = customRide?.idle ?? ridingMotion?.standing[armed];
      const relaxation = mountRelaxation && (customRide?.relax ?? ridingMotion?.relax[armed]);
      nativeStanding = ridingAction(nativeStanding, standing);
      riderMove = ridingAction(riderMove, customRide?.run);
      nativeRelax = ridingAction(nativeRelax, relaxation);
      const restWeight = nativeRelax ? mountRelaxation?.weight ?? 0 : 0;
      const runWeight = riderMove ? movement * (1 - restWeight) : 0;
      if (nativeStanding) {
        const runRate = wingPose || riderMove ? 1 : nativeStanding.getClip().duration / ridePeriod;
        nativeStanding.setEffectiveWeight(1 - runWeight - restWeight).setEffectiveTimeScale(THREE.MathUtils.lerp(1, runRate, movement));
      }
      if (riderMove) riderMove.setEffectiveWeight(runWeight).setEffectiveTimeScale(riderMove.getClip().duration / ridePeriod);
      if (nativeRelax && mountRelaxation) {
        nativeRelax.paused = true;
        nativeRelax.time = mountRelaxation.progress * nativeRelax.getClip().duration;
        nativeRelax.setEffectiveWeight(mountRelaxation.weight);
      }
      mixer.update(delta);
      if (effectsEnabled) {
        if (prepareSurfaceEffect) {
          prepareSurfaceEffect = false;
          surfaceEffect = createMountSurfaceEffect(model);
          outfitFlowLight = createOutfitFlowLight(model);
        }
        runEffect?.update(delta, moving, movement);
        const jumpTime = action && "clip" in action && action.clip === jumpClip?.name ? action.elapsedMs / 1000 : -1;
        particleEffect?.update(delta, moving && jumpTime < 0, relaxWeight > 0 ? stoppedFor - MOUNT_IDLE_DELAY : -1, jumpTime);
        surfaceEffect?.update(delta);
        outfitFlowLight?.update(delta);
      }
    },
    dispose() {
      disposed = true;
      pickaxe?.removeFromParent();
      for (const material of pickaxeMaterials) material.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      idleEffect?.hide();
      runEffect?.dispose();
      particleEffect?.dispose();
      outfitFlowLight?.dispose();
      surfaceEffect?.dispose();
    },
  };
}
