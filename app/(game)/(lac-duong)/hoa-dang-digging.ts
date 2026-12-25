import * as THREE from "three";
import { HOA_DANG_ASSETS, type HoaDangBreakView } from "@/lib/hoa-dang";
import type { Gender } from "@/lib/luoyang-character";
import native from "@/public/assets/lac-duong-local/hoa-dang/digging-sources.json";
import { toWorldPoint } from "./game-maps";
import type { AudioVoice, GameAudio } from "./game-audio";
import type { CityBounds, MapPoint } from "./navigation";

const WORLD_SCALE = 0.01;
const MAX_VISIBLE_BURSTS = 5;
const EFFECT_RANGE = 28;
const HIT_CLIP = "files/d62d4ee000794fbfc5268c59.wav";
type Emitter = {
  sprite: string; count: number; opacity: number; lifetimeSeconds: number;
  sizeOgre: number[]; centerOgre?: number[]; positionOgre?: number[]; ringOgre: number[];
  startVelocityOgre: number[][]; gravityOgre: number; orientation?: string;
  colors: { at: number; rgb: number[] }[];
};
const bursts: { relativeTimeSeconds: number; offsetOgre: number[]; emitters: Emitter[] }[] = native.footEffects.bursts;
const firstBurst = bursts[0];

export type HoaDangDiggingSource = { cast: HoaDangBreakView; gender: Gender; origin: MapPoint };

function diggingFrame(cast: HoaDangBreakView, gender: Gender, now: number) {
  const elapsed = now - cast.startedAt;
  if (elapsed < 0 || now >= cast.completesAt) return;
  const { durationMs, impactMs } = native.clips[`digging-${gender}.glb`];
  return { cycle: Math.floor(elapsed / durationMs), sinceImpact: elapsed % durationMs - impactMs };
}

export function createHoaDangDiggingSound(audio: GameAudio, gender: Gender) {
  let lastHit: { at: number; cycle: number; voice?: AudioVoice } | undefined;
  const stop = () => {
    lastHit?.voice?.stop();
    lastHit = undefined;
  };
  return {
    stop,
    update(cast: HoaDangBreakView | undefined, now: number) {
      if (lastHit && (!cast || lastHit.at !== cast.startedAt || now >= cast.completesAt)) stop();
      if (!cast) return;
      const frame = diggingFrame(cast, gender, now);
      if (!frame || frame.sinceImpact < 0 || frame.sinceImpact > 260 || frame.cycle === lastHit?.cycle) return;
      lastHit?.voice?.stop();
      lastHit = { at: cast.startedAt, cycle: frame.cycle, voice: audio.play(HIT_CLIP, "skills", { level: 0.62 }) };
    },
  };
}

type Particle = { object: THREE.Object3D; material: THREE.SpriteMaterial | THREE.MeshBasicMaterial;
  position: THREE.Vector3; velocity: THREE.Vector3; size: number };

function colorAt(color: THREE.Color, keys: Emitter["colors"], time: number) {
  const high = keys.findIndex(key => key.at >= time);
  const next = keys[high] ?? keys[keys.length - 1];
  const prev = keys[high - 1] ?? next;
  const blend = next === prev ? 0 : (time - prev.at) / (next.at - prev.at);
  const component = (axis: number) => THREE.MathUtils.lerp(prev.rgb[axis], next.rgb[axis], blend);
  return color.setRGB(component(0), component(1), component(2), THREE.SRGBColorSpace);
}

export function createHoaDangDiggingEffects(scene: THREE.Scene, bounds: CityBounds, heightAt: (x: number, z: number) => number) {
  const root = new THREE.Group();
  root.name = "Hiệu ứng cuốc đất Hoa Đăng";
  scene.add(root);
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const loader = new THREE.TextureLoader();
  const textures = new Map(Object.keys(native.footEffects.sprites).map(name => {
    const texture = loader.load(HOA_DANG_ASSETS + name);
    texture.colorSpace = THREE.SRGBColorSpace;
    return [name, texture];
  }));
  const tint = new THREE.Color();
  const pool: ReturnType<typeof createBurstGroup>[] = [];

  function createBurstGroup() {
    const group = new THREE.Group();
    const layers = bursts.flatMap(burst => burst.emitters.map(emitter => {
      const delay = burst.relativeTimeSeconds - firstBurst.relativeTimeSeconds;
      const center = emitter.centerOgre ?? emitter.positionOgre ?? [0, 0, 0];
      const ground = emitter.orientation === "ground";
      const texture = textures.get(emitter.sprite);
      const particles: Particle[] = Array.from({ length: emitter.count }, (_, index) => {
        const style = { map: texture, opacity: emitter.opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
        const object = ground ? new THREE.Mesh(plane, new THREE.MeshBasicMaterial(style)) : new THREE.Sprite(new THREE.SpriteMaterial(style));
        const material = object.material;
        const angle = index * Math.PI * 2 / emitter.count;
        const ring = emitter.ringOgre;
        const [low, high] = emitter.startVelocityOgre;
        const velocity = new THREE.Vector3().fromArray(low.map((value, axis) => THREE.MathUtils.lerp(value, high[axis], Math.random())));
        const position = new THREE.Vector3(
          center[0] + burst.offsetOgre[0] - firstBurst.offsetOgre[0] + Math.cos(angle) * ring[0],
          center[1] + burst.offsetOgre[1] - firstBurst.offsetOgre[1] + ring[2] * Math.random(),
          center[2] + burst.offsetOgre[2] - firstBurst.offsetOgre[2] + Math.sin(angle) * ring[1],
        );
        group.add(object);
        return { object, material, position: position.multiplyScalar(WORLD_SCALE), velocity: velocity.multiplyScalar(WORLD_SCALE),
          size: THREE.MathUtils.lerp(emitter.sizeOgre[0], emitter.sizeOgre[1], Math.random()) * WORLD_SCALE };
      });
      return { emitter, delay, particles };
    }));
    root.add(group);
    return { group, layers };
  }

  return {
    update(sources: readonly HoaDangDiggingSource[], now: number, viewer: MapPoint) {
      let active = 0;
      for (const { cast, gender, origin } of sources) {
        const frame = diggingFrame(cast, gender, now);
        if (!frame || frame.sinceImpact < 0 || frame.sinceImpact >= 800) continue;
        const target = toWorldPoint(bounds, cast.position);
        if (Math.hypot(target.x - viewer.x, target.z - viewer.z) > EFFECT_RANGE) continue;
        const { group, layers } = pool[active] ?? (pool[active] = createBurstGroup());
        group.position.set(target.x, heightAt(target.x, target.z), target.z);
        group.rotation.y = Math.atan2(target.x - origin.x, target.z - origin.z);
        group.visible = true;
        for (const { emitter, delay, particles } of layers) {
          const age = frame.sinceImpact / 1000 - delay;
          const life = age / emitter.lifetimeSeconds;
          if (life < 0 || life >= 1) {
            for (const { object } of particles) object.visible = false;
            continue;
          }
          colorAt(tint, emitter.colors, life);
          for (const { object, material, position, velocity, size } of particles) {
            object.visible = !!material.map?.image;
            object.position.copy(position).addScaledVector(velocity, age);
            object.position.y = Math.max(0.025, object.position.y + 0.5 * emitter.gravityOgre * WORLD_SCALE * age * age);
            object.scale.setScalar(size);
            material.color.copy(tint);
          }
        }
        active++;
        if (active === MAX_VISIBLE_BURSTS) break;
      }
      for (let index = active; index < pool.length; index++) pool[index].group.visible = false;
    },
    dispose() {
      root.removeFromParent();
      for (const { layers } of pool) for (const { particles } of layers) {
        for (const { material } of particles) material.dispose();
      }
      plane.dispose();
      for (const texture of textures.values()) texture.dispose();
    },
  };
}
