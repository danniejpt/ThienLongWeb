import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { playerJoint } from "./character-model";
import { disposeScene } from "./client-assets";
import type { ModelStore } from "./shared-models";
import { createSoulAura, soulAuraStyle, soulStrike } from "./soul-aura";

const SOUL_ASSETS = "/assets/lac-duong-local/souls/";
/** Metres per unit of the original models, the same as in the skeleton of the characters. */
const SCALE = 0.009;
/** The original table of places on the body is missing, so this one is ours (nội suy): behind the right shoulder, in metres from between both. */
const RIGHT = 0.45, BACK = 0.24, UP = 0.2;
/** How quickly it follows when the body turns. */
const FOLLOW_SECONDS = 0.18;
const Y = new THREE.Vector3(0, 1, 0);
const BOB_SECONDS = 3.2, BOB_METRES = 0.035, SWAY_SECONDS = 7, SWAY_RADIANS = 0.35;
/** Where a strike carries it, in metres in front of its owner. The shoulders twist with the weapon, so they do not steer it. Nội suy too. */
const STRIKE = new THREE.Vector3(0, 1.35, 1.35);

export type SoulMoment = {
  /** Time since the owner released a skill. */
  strikeMs?: number;
  /** The model stays, but nothing shines around it. */
  stealthed?: boolean;
};

export function createSoulAppearance(root: THREE.Object3D, { models, prepare }: { models?: ModelStore; prepare?: (model: THREE.Object3D, signal: AbortSignal) => Promise<void> } = {}) {
  const leftArm = playerJoint(root, "m_Bip01_L_UpperArm"), rightArm = playerJoint(root, "m_Bip01_R_UpperArm");
  // Standing still, until the joints have been placed for the first time.
  const place = new THREE.Vector3(-RIGHT, 1.63, -BACK), goal = place.clone(), side = new THREE.Vector3(), back = new THREE.Vector3(), other = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  let heading = 0;
  let current: number | undefined;
  let holder: THREE.Group | undefined;
  let aura: ReturnType<typeof createSoulAura> | undefined;
  let pending: AbortController | undefined;
  let time = 0;

  function clear() {
    if (holder) disposeScene(holder.removeFromParent());
    holder = undefined;
    aura?.dispose();
    aura = undefined;
  }

  async function read(url: string, signal: AbortSignal) {
    if (models) return models.load(url, signal);
    const response = await fetch(url, { signal });
    if (!response.ok) return;
    const buffer = await response.arrayBuffer();
    if (!signal.aborted) return new GLTFLoader().parseAsync(buffer, SOUL_ASSETS);
  }

  async function load(visual: number, signal: AbortSignal) {
    const model = await read(`${SOUL_ASSETS}${visual}.glb`, signal);
    if (!model) return;
    await prepare?.(model.scene, signal);
    if (signal.aborted) {
      disposeScene(model.scene);
      return;
    }
    clear();
    holder = model.scene;
    holder.scale.setScalar(SCALE);
    const style = soulAuraStyle(visual);
    if (style) aura = createSoulAura(style);
    move(0, false);
    root.add(holder);
    if (aura) root.add(aura.points);
  }

  /** Riding turns the body away from the root, so the place follows the shoulders of the last drawn frame. */
  function follow(delta: number) {
    if (!leftArm || !rightArm) return;
    inverse.copy(root.matrixWorld).invert();
    other.setFromMatrixPosition(leftArm.matrixWorld).applyMatrix4(inverse);
    side.setFromMatrixPosition(rightArm.matrixWorld).applyMatrix4(inverse);
    goal.addVectors(side, other).multiplyScalar(0.5);
    side.sub(other).setY(0);
    // Lying down or in a somersault the shoulders have no clear direction.
    if (side.length() < 0.12) return;
    side.normalize();
    back.crossVectors(side, Y);
    goal.addScaledVector(side, RIGHT).addScaledVector(back, BACK).addScaledVector(Y, UP);
    const share = delta > 0 ? 1 - Math.exp(-delta / FOLLOW_SECONDS) : 1;
    place.lerp(goal, share);
    const turn = Math.atan2(-back.x, -back.z) - heading;
    heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * share;
  }

  function move(delta: number, effectsEnabled = true, camera?: THREE.Camera, { strikeMs, stealthed }: SoulMoment = {}) {
    if (!holder) return;
    time += delta;
    follow(delta);
    holder.position.copy(place);
    holder.position.y += Math.sin(time * Math.PI * 2 / BOB_SECONDS) * BOB_METRES;
    holder.rotation.y = heading + Math.sin(time * Math.PI * 2 / SWAY_SECONDS) * SWAY_RADIANS;
    const strike = effectsEnabled ? soulStrike(strikeMs) : undefined;
    if (strike) {
      holder.position.lerp(STRIKE, strike.reach);
      holder.rotation.y += strike.turn;
    }
    if (!aura) return;
    aura.points.position.copy(holder.position);
    aura.update(delta, effectsEnabled && !stealthed, strike?.reach ?? 0, camera);
  }

  return {
    set(visual: number | undefined): Promise<void> | undefined {
      if (visual === current) return;
      current = visual;
      pending?.abort();
      if (visual === undefined) {
        clear();
        return;
      }
      const { signal } = pending = new AbortController();
      return load(visual, signal).catch(() => { if (!signal.aborted) clear(); });
    },
    update: move,
    dispose() {
      pending?.abort();
      clear();
    },
  };
}
