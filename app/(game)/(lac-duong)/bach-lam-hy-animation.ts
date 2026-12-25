import * as THREE from "three";
import type { SongshanMob } from "@/lib/lac-duong-combat/songshan";

export const BACH_LAM_HY_FALL_MS = 800;
const MIN_STRIKE_MS = 560;

type Axes = readonly [x: number, y: number, z: number];
type JointPose = Readonly<Record<string, Axes>>;
type Pose = { time: number; joints: JointPose; hip?: Axes };
type Motion = "hover" | "glide" | "windup" | "strike" | "leap" | "fall";

const hover: JointPose = {
  Hips: [-2, 0, -1], Spine01: [3, 0, 1], Head: [1, 0, 0],
  LeftArm: [4, 2, 11], RightArm: [5, -2, -10],
  LeftForeArm: [-12, 0, -4], RightForeArm: [-15, 2, 4],
  LeftUpLeg: [-3, 0, 1], RightUpLeg: [7, 0, -1], RightLeg: [9, 0, 0],
  LeftFoot: [6, 0, 0], RightFoot: [9, 0, 0],
};
const glide: JointPose = {
  Hips: [6, 0, -3], Spine01: [9, 0, 3], Head: [-16, 0, 0],
  LeftArm: [24, 1, 28], RightArm: [31, -3, -25], LeftForeArm: [-11, 0, -4], RightForeArm: [-16, 0, 4],
  LeftUpLeg: [6, 0, 2], RightUpLeg: [17, 0, -4], LeftLeg: [14, 0, 0], RightLeg: [20, 0, 0],
  LeftFoot: [8, 0, 0], RightFoot: [12, 0, 0],
};
const gather: JointPose = {
  ...hover, Hips: [-3, -9, -2], Spine01: [-5, -13, 1], Head: [5, 20, 1],
  RightShoulder: [-3, 3, -4], RightArm: [-35, 5, -27], RightForeArm: [-49, 6, 13],
  LeftArm: [-27, -2, 11], LeftForeArm: [-41, 2, -10],
  LeftUpLeg: [-9, 0, 2], LeftLeg: [11, 0, 0], RightUpLeg: [14, 0, -1],
};
const reach: JointPose = {
  ...hover, Hips: [4, 7, 1], Spine01: [12, 13, 2], Head: [-15, -19, -2],
  RightShoulder: [-7, -2, 3], RightArm: [-84, -5, 8], RightForeArm: [-9, 0, 1], RightHand: [3, 2, -9],
  LeftArm: [21, 0, 21], LeftForeArm: [-36, 0, -9],
  LeftUpLeg: [-8, 0, 2], LeftLeg: [14, 0, 0], RightUpLeg: [19, 0, -2], RightLeg: [14, 0, 0],
};
const boost: JointPose = {
  ...glide, Hips: [13, 0, 0], Spine01: [13, 0, 0], Head: [-25, 0, 0],
  LeftArm: [14, 0, 42], RightArm: [24, 0, -35], LeftForeArm: [-14, 0, -4],
  LeftUpLeg: [-11, 0, 2], LeftLeg: [29, 0, 0], RightUpLeg: [23, 0, -4], RightLeg: [21, 0, 0],
};
const fall: JointPose = {
  ...hover, Hips: [11, 0, 4], Spine01: [34, 2, 9], Head: [17, 0, -12],
  LeftArm: [4, 0, 28], RightArm: [-11, 0, -24], LeftForeArm: [-30, 0, -5], RightForeArm: [-37, 0, 4],
  LeftUpLeg: [-23, 0, 6], RightUpLeg: [-13, 0, -6], LeftLeg: [32, 0, 0], RightLeg: [24, 0, 0],
};

const poses: Record<Motion, readonly Pose[]> = {
  hover: [
    { time: 0, joints: hover },
    { time: 0.85, joints: { ...hover, Spine01: [1, -1, 1], LeftArm: [1, 1, 13], RightArm: [2, -1, -12] } },
    { time: 1.75, joints: { ...hover, Spine01: [4, 1, 1], LeftArm: [5, 0, 10], RightArm: [7, -1, -9] } },
    { time: 2.65, joints: hover },
  ],
  glide: [
    { time: 0, joints: glide },
    { time: 0.58, joints: { ...glide, Hips: [5, 0, -1], Spine01: [8, 0, 1], LeftArm: [21, 1, 32], RightArm: [27, -3, -29] } },
    { time: 1.15, joints: glide },
  ],
  windup: [
    { time: 0, joints: hover },
    { time: 0.17, joints: { ...hover, Spine01: [0, -4, 0], Head: [1, 3, 0],
      RightArm: [-20, 3, -18], RightForeArm: [-29, 3, 8], LeftArm: [-14, 0, 10] }, hip: [0.01, 0, -0.02] },
    { time: 0.38, joints: gather, hip: [0.04, 0.02, -0.065] },
    { time: 0.55, joints: { ...gather, Spine01: [-3, -14, 1], RightForeArm: [-55, 6, 13] }, hip: [0.04, 0.02, -0.065] },
  ],
  strike: [
    { time: 0, joints: gather, hip: [0.04, 0.02, -0.065] },
    { time: 0.12, joints: { ...gather, Spine01: [-3, -9, 1], Head: [2, 16, 1], RightArm: [-54, 2, -20] }, hip: [0.035, 0.02, -0.015] },
    { time: 0.24, joints: reach, hip: [-0.025, 0.055, 0.105] },
    { time: 0.35, joints: { ...reach, Hips: [3, 6, 1], Spine01: [9, 11, 1], Head: [-12, -16, -1],
      RightArm: [-73, -7, 15], RightForeArm: [-18, 0, 1] }, hip: [-0.035, 0.025, 0.075] },
    { time: 0.58, joints: hover },
  ],
  leap: [
    { time: 0, joints: glide },
    { time: 0.16, joints: { ...glide, Hips: [11, 0, -2], Spine01: [12, 0, 2], LeftLeg: [19, 0, 0] }, hip: [0, -0.04, -0.06] },
    { time: 0.34, joints: boost, hip: [0, 0.06, 0.065] },
    { time: 0.61, joints: { ...boost, LeftArm: [17, 0, 36], RightArm: [24, 0, -31], Spine01: [11, 0, 0] }, hip: [0, 0.03, 0.025] },
    { time: 0.86, joints: { ...glide, Hips: [0, 0, -2], Spine01: [2, 0, 2], Head: [-2, 0, 0] } },
    { time: 1.1, joints: glide },
  ],
  fall: [
    { time: 0, joints: hover },
    { time: 0.21, joints: { ...hover, Hips: [-3, 0, 1], Spine01: [-10, 0, 6], Head: [-13, 0, 3] } },
    { time: 0.62, joints: fall, hip: [0, -0.09, 0] },
    { time: 0.8, joints: { ...fall, Head: [23, 0, -14] }, hip: [0, -0.1, 0] },
  ],
};

const ZERO: Axes = [0, 0, 0];
const motions = Object.keys(poses) as Motion[];
const clipName = (motion: Motion) => "bachLamHy:" + motion;
const looping = (motion: Motion) => motion === "hover" || motion === "glide";

function buildClip(bones: readonly THREE.Bone[], motion: Motion) {
  const frames = poses[motion];
  const keys = Float32Array.from(frames.map(frame => frame.time));
  const duration = frames.at(-1)!.time;
  const samples = Math.ceil(duration * 60);
  const times = Array.from({ length: samples + 1 }, (_, index) => index / samples * duration);
  const tracks: THREE.KeyframeTrack[] = [];
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const radians = THREE.MathUtils.degToRad;
  const ending = looping(motion) ? THREE.WrapAroundEnding : THREE.ZeroSlopeEnding;
  const curve = (read: (frame: Pose) => Axes) => {
    const spline = new THREE.CubicInterpolant(keys, Float32Array.from(frames.flatMap(frame => read(frame))), 3);
    spline.settings = { endingStart: ending, endingEnd: ending };
    return spline;
  };

  for (const joint of bones) {
    const rest = joint.getWorldQuaternion(new THREE.Quaternion());
    const inverse = rest.clone().invert();
    const angles = curve(frame => frame.joints[joint.name] ?? ZERO);
    const values = times.flatMap(time => {
      const [pitch, yaw, roll] = angles.evaluate(time);
      turn.setFromEuler(euler.set(radians(pitch), radians(yaw), radians(roll)));
      // Convert turns authored in the actor's axes to the joint's resting axes.
      turn.multiply(rest).premultiply(inverse).premultiply(joint.quaternion).normalize();
      return turn.toArray();
    });
    tracks.push(new THREE.QuaternionKeyframeTrack(joint.name + ".quaternion", times, values));
  }

  const hips = bones.find(joint => joint.name === "Hips");
  if (hips?.parent) {
    const parent = hips.parent;
    const rest = hips.getWorldPosition(new THREE.Vector3());
    const offset = new THREE.Vector3();
    const shifts = curve(frame => frame.hip ?? ZERO);
    const values = times.flatMap(time => {
      const [x, y, z] = shifts.evaluate(time);
      return parent.worldToLocal(offset.set(x, y, z).add(rest)).toArray();
    });
    tracks.push(new THREE.VectorKeyframeTrack("Hips.position", times, values));
  }
  return new THREE.AnimationClip(clipName(motion), duration, tracks).optimize();
}

export function createBachLamHyActionClips(model: THREE.Object3D, idle: THREE.AnimationClip) {
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(idle).play();
  mixer.update(0);
  model.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  model.traverse(joint => { if (joint instanceof THREE.Bone && joint.name) bones.push(joint); });
  const clips = motions.map(motion => buildClip(bones, motion));
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  return clips;
}

type Cue = { motion: Motion; at?: number; durationMs?: number };
type Track = {
  cue: Cue;
  clip: THREE.AnimationClip;
  action: THREE.AnimationAction;
  speed: number;
  weight: number;
  fromWeight: number;
};

export function createBachLamHyPlayback(mixer: THREE.AnimationMixer, clips: readonly THREE.AnimationClip[]) {
  const tracks: Track[] = [];
  let current: Track | undefined;
  let blendTime = 0;
  let lastStrike: SongshanMob["strike"];
  const advance = (track: Track, delta: number) => {
    const time = track.action.time + delta * track.speed;
    track.action.time = looping(track.cue.motion) ? time % track.clip.duration : Math.min(track.clip.duration, time);
  };

  function cueFor(mob: SongshanMob, now: number, gliding: boolean): Cue {
    if (mob.flight || mob.cast || mob.disoriented || mob.phase === "dead" || mob.phase === "return") lastStrike = undefined;
    else if (mob.strike) lastStrike = mob.strike;
    else if (mob.phase === "idle") lastStrike = undefined;
    if (mob.phase === "dead") return { motion: "fall", at: mob.phaseAt, durationMs: BACH_LAM_HY_FALL_MS };
    if (mob.flight) return { motion: "leap", at: mob.flight.startedAt, durationMs: mob.flight.endsAt - mob.flight.startedAt };
    if (mob.danger && !mob.danger.released) return { motion: "windup", at: mob.danger.startedAt };
    if (mob.cast) return { motion: "windup", at: mob.cast.startedAt };
    if (lastStrike) {
      const durationMs = Math.max(MIN_STRIKE_MS, lastStrike.endsAt - lastStrike.startedAt);
      if (now < lastStrike.startedAt + durationMs) return { motion: "strike", at: lastStrike.startedAt, durationMs };
    }
    return { motion: gliding ? "glide" : "hover" };
  }

  return {
    update(mob: SongshanMob, now: number, delta: number, gliding: boolean) {
      const cue = cueFor(mob, now, gliding);
      if (!current || current.cue.motion !== cue.motion || current.cue.at !== cue.at) {
        const source = clips.find(clip => clip.name === clipName(cue.motion));
        if (source) {
          // A fresh action keeps the outgoing pose available if the same move retriggers.
          const clip = new THREE.AnimationClip(source.name, source.duration, source.tracks, source.blendMode);
          const action = mixer.clipAction(clip).play();
          action.paused = true;
          for (const track of tracks) track.fromWeight = track.weight;
          const speed = cue.durationMs === undefined ? 1 : clip.duration * 1000 / Math.max(1, cue.durationMs);
          current = { cue, clip, action, speed, weight: current ? 0 : 1, fromWeight: current ? 0 : 1 };
          tracks.push(current);
          blendTime = current.fromWeight ? 1 : 0;
        }
      }
      blendTime = Math.min(1, blendTime + delta / (cue.motion === "strike" ? 0.125 : 0.2));
      const blend = THREE.MathUtils.smoothstep(blendTime, 0, 1);
      for (let index = tracks.length - 1; index >= 0; index--) {
        const track = tracks[index];
        const target = Number(track === current);
        track.weight = THREE.MathUtils.lerp(track.fromWeight, target, blend);
        if (!target && blendTime === 1) {
          track.action.stop();
          mixer.uncacheAction(track.clip);
          tracks.splice(index, 1);
          continue;
        }
        track.action.setEffectiveWeight(track.weight);
        const at = track === current ? cue.at : undefined;
        if (at === undefined) advance(track, delta);
        else track.action.time = Math.min(track.clip.duration, Math.max(0, now - at) / 1000 * track.speed);
      }
      mixer.update(0);
    },
  };
}
