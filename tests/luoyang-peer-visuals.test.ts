import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AnimationClip, Color, Object3D, Quaternion, Vector3, VectorKeyframeTrack } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createActor } from "../app/(game)/(lac-duong)/actor";
import type { FemaleRiderActions } from "../app/(game)/(lac-duong)/client-assets";
import type { CombatParticlePlay, HitTarget } from "../app/(game)/(lac-duong)/combat-projectiles";
import { createPeerCombatVisuals, type PeerCombatActors } from "../app/(game)/(lac-duong)/peer-combat-visuals";
import { SHOP_APPEARANCE } from "../app/(game)/(lac-duong)/shop-appearance";
import { MOUNT_SKILL } from "../lib/lac-duong-combat/basic-skills";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import type { OnlinePlayer, PeerActiveCast, PeerCombatEvent } from "../lib/luoyang-online/presence";

const catalog = getCombatCatalog();
const skills = new Map([...(catalog.basicSkills ?? []), ...catalog.schools.flatMap(school => school.skills)]
  .map(skill => [skill.id, skill] as const));

function player(id: string, visual: Partial<OnlinePlayer> = {}): OnlinePlayer {
  return { id, name: id, appearance: defaultLuoyangAppearance("male"), position: { x: 9, z: 10 }, heading: 0,
    challenging: false, schoolId: 5, ...visual };
}

function playback() {
  const played: CombatParticlePlay[] = [];
  const impacts: HitTarget[] = [];
  const first = new Object3D();
  const second = new Object3D();
  const viewer = new Object3D();
  const roots = new Map([["first", first], ["second", second]]);
  const actors: PeerCombatActors = {
    target: id => {
      const root = roots.get(id);
      return root && { root, hitHeight: 1.12 };
    },
    weaponVariant: () => 0,
    comboPhase: () => undefined,
    flightRibbon: () => undefined,
  };
  const visuals = createPeerCombatVisuals({
    scene: new Object3D(), catalog, skills, effects: {
      ready: () => true,
      play: effect => { played.push(effect); },
      playImpact: (_id, _at, _caster, target) => { impacts.push(target); },
      syncPeerStatuses: () => {},
      updateMeleeCombo: () => {},
    },
    toWorld: ({ x, z }) => ({ x: x - 256, z: z - 256 }),
    heightAt: () => 0,
    targetObject: () => undefined,
  });
  return {
    first, second, viewer, roots, played, impacts, visuals,
    update: (now: number, players: OnlinePlayer[], publicView = true) => visuals.update(now, viewer, "viewer", players, actors, publicView),
  };
}

test("a cast seen midway binds to each peer and is not replayed when its event arrives", () => {
  const { first, second, viewer, played, impacts, update } = playback();
  const cast: PeerActiveCast = { id: 2, skillId: 433, phase: "charge", startedAt: 10, endsAt: 1000, target: "peer:viewer" };
  const started: PeerCombatEvent = { id: 3, at: 10, kind: "cast", castId: 2, skillId: 433, phase: "charge", target: "peer:viewer" };
  const firstPeer = player("first", { cast });
  const secondPeer = player("second", { cast, events: [started] });
  const active = update(500, [firstPeer, secondPeer]);
  assert.equal(new Set(active).size, 2);
  assert.deepEqual(played.map(event => [event.phase, event.caster, event.target?.root]),
    [["start", first, viewer], ["charge", first, viewer], ["start", second, viewer], ["charge", second, viewer]]);

  const arrived = { ...firstPeer, events: [started] };
  assert.deepEqual(update(550, [arrived, secondPeer]), active);
  assert.equal(played.length, 4);

  const released: PeerCombatEvent = { ...started, id: 4, at: 700, phase: "release" };
  const impact: PeerCombatEvent = { id: 5, at: 700, kind: "impact", skillId: 433, target: "peer:viewer" };
  const afterRelease = { ...arrived, cast: undefined, events: [started, released, impact] };
  assert.deepEqual(update(700, [afterRelease, secondPeer]), [active[1]]);
  assert.equal(played.at(-1)?.phase, "release");
  assert.equal(impacts[0]?.root, viewer);
});

test("a peer's movement cancels the released pose until the next attack arrives", () => {
  const { visuals } = playback();
  const release: PeerCombatEvent = { id: 2, at: 100, kind: "cast", phase: "release", skillId: 431 };
  const caster = player("first", { events: [release] });
  assert.ok(visuals.actionPose(caster, 130));
  assert.equal(visuals.actionPose({ ...caster, moving: true }, 160), undefined);
  assert.equal(visuals.actionPose(caster, 190), undefined);
  assert.ok(visuals.actionPose({ ...caster, events: [release, { ...release, id: 4, at: 200 }] }, 220));
});

test("a fan skin changes the hand pose while skill animations use the equipped weapon", async () => {
  const model = await new GLTFLoader().parseAsync(JSON.stringify({ asset: { version: "2.0" }, scenes: [{}] }), "");
  const hand = new Object3D();
  hand.name = "Bone02_m";
  model.scene.add(hand);
  const pose = (name: string, x: number) =>
    new AnimationClip(name, 1, [new VectorKeyframeTrack(hand.name + ".position", [0], [x, 0, 0])]);
  model.animations = [pose("idle", 0), pose("walk", 0), pose("rideIdle", 0), pose("rideRun", 0),
    pose("swordIdle", 1), pose("fanIdle", 2), pose("fanWalk", 3)];
  const actor = createActor({ model, info: { scale: 1, groundOffset: 0 },
    combatIdleClips: [pose("combatIdleSword", 4), pose("combatIdleFan", 5)] });
  try {
    const sword = 10302004;
    const fanSkin = 10102185;
    actor.setWeapon(sword);
    actor.update(0, 0);
    assert.equal(hand.position.x, 1);

    actor.setWeapon(sword, fanSkin);
    actor.update(0, 0);
    assert.equal(hand.position.x, 2);
    actor.update(0, 1, false, true);
    assert.equal(hand.position.x, 3);
    actor.update(0, 0, false, false, undefined, false, true);
    assert.equal(hand.position.x, 5);
    assert.equal(actor.skillVariant(), 4);

    actor.setWeapon(undefined, fanSkin);
    actor.update(0, 0);
    assert.equal(hand.position.x, 2);
    assert.equal(actor.skillVariant(), 0);

    actor.setWeapon(sword);
    actor.update(0, 0, false, false, undefined, false, true);
    assert.equal(hand.position.x, 4);
  } finally {
    actor.dispose();
  }
});

test("an equipped fan uses the unarmed mount charge animation and stows the weapon", async () => {
  const { visuals } = playback();
  const cast: PeerActiveCast = { id: 1, skillId: MOUNT_SKILL.id, phase: "charge", startedAt: 100, endsAt: 3_100, target: "player" };
  const rider = player("first", { cast, equipment: { weaponId: 10304004 } });
  const pose = visuals.actionPose(rider, 700);
  assert.ok(pose);

  const data = readFileSync(new URL("../public/assets/lac-duong-local/player-skill-actions.glb", import.meta.url));
  const model = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "");
  const locomotion = ["idle", "walk", "rideIdle", "rideRun"].map(name => new AnimationClip(name, 1, []));
  const actor = createActor({ model: { ...model, animations: locomotion }, info: {}, actionClips: model.animations,
    skillActionGroups: model.asset.extras.actionGroups, hideWeaponGroups: model.asset.extras.hideWeaponGroups });
  try {
    const head = actor.root.getObjectByName("m_Bip01_Head");
    assert.ok(head);
    const rest = head.quaternion.clone();
    actor.update(0, 0, false, false, pose);
    const unarmed = head.quaternion.clone();
    assert.ok(unarmed.angleTo(rest) > 0.01);

    actor.setWeapon(rider.equipment?.weaponId);
    assert.equal(actor.skillVariant(), 7);
    actor.update(0, 0, false, false, pose);
    assert.ok(head.quaternion.angleTo(unarmed) < 0.001);
    assert.equal(actor.weaponVisible(), false);

    const mountedPose = visuals.actionPose({ ...rider, cast: undefined, mounted: true }, 3_100);
    assert.equal(mountedPose, undefined);
    actor.update(0, 0, true, false, mountedPose);
    assert.equal(actor.weaponVisible(), true);
  } finally {
    actor.dispose();
    visuals.dispose();
  }
});

test("Alternate mounts emit light only at night while visible and effects are enabled", async () => {
  for (const visualId of [302409, 302419]) {
    const info = JSON.parse(readFileSync(new URL(
      `../public/assets/lac-duong-local/shop-appearance/mount-${visualId}.json`, import.meta.url), "utf8"));
    const model = await new GLTFLoader().parseAsync(JSON.stringify({ asset: { version: "2.0" }, scenes: [{}] }), "");
    model.animations = ["idle", "run"].map(name => new AnimationClip(name, 1, []));
    const actor = createActor({ model, info }, true);
    const sample = { position: new Vector3(), color: new Color(), intensity: 0, range: 0 };
    try {
      actor.update(0, 0);
      actor.setNightLighting(0);
      assert.equal(actor.sampleLight(sample), false);
      actor.setNightLighting(1);
      assert.equal(actor.sampleLight(sample), true);
      assert.equal("#" + sample.color.getHexString(), info.nightLightColor);
      assert.ok(sample.intensity > 0 && sample.range > sample.position.y);
      actor.root.visible = false;
      assert.equal(actor.sampleLight(sample), false);
      actor.root.visible = true;
      actor.setEffectsEnabled(false);
      assert.equal(actor.sampleLight(sample), false);
    } finally {
      actor.dispose();
    }
  }
});

test("female riders use their native summon, equipped sitting poses and relaxed idles", async () => {
  const data = readFileSync(new URL("../public/assets/lac-duong-local/shop-appearance/female-rider-actions.glb", import.meta.url));
  const model = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "");
  const native: FemaleRiderActions = { ...model.asset.extras.riderActions, clips: model.animations };
  const mountIds = SHOP_APPEARANCE.filter(item => item.kind === "mount" && !item.alternateModel).map(item => item.visualId);
  assert.deepEqual(Object.keys(native.mounts).map(Number), mountIds.sort((a, b) => a - b));
  const locomotion = ["idle", "walk", "rideIdle", "rideRun"].map(name => new AnimationClip(name, 1, []));
  const actor = createActor({ model: { ...model, animations: locomotion }, info: { gender: "female", scale: 1, groundOffset: 0 },
    femaleRiderActions: native });
  const { visuals } = playback();
  function expectedPose(clipName: string, keyframe: (count: number) => number) {
    const name = "w_Bip01_R_Hand";
    const clip = native.clips.find(animation => animation.name === clipName);
    const hand = actor.root.getObjectByName(name);
    const track = clip?.tracks.find(track => track.name === name + ".quaternion");
    assert.ok(clip && hand && track);
    const index = keyframe(track.times.length);
    return { clip, hand, time: track.times[index], expected: new Quaternion().fromArray(track.values, index * 4) };
  }
  try {
    actor.setWeapon(10304004);
    const summon = expectedPose(native.summon, length => Math.floor(length / 2));
    const startedAt = 100;
    const cast: PeerActiveCast = { id: 1, skillId: MOUNT_SKILL.id, phase: "charge", startedAt, endsAt: 3100, target: "player" };
    const rider = player("female", { cast, appearance: defaultLuoyangAppearance("female"), equipment: { weaponId: 10304004 } });
    // Sample after the first loop as the native charge clip is shorter than the cast.
    const pose = visuals.actionPose(rider, startedAt + 1_000 * (summon.time + summon.clip.duration));
    assert.ok(pose);
    actor.update(0, 0, false, false, pose);
    assert.ok(summon.hand.quaternion.angleTo(summon.expected) < 0.001);
    assert.equal(actor.weaponVisible(), false);

    actor.setRidePose({ rideId: 270, riderWeapon: "stowed" }, 0.8);
    const standing = expectedPose(native.mounts[270].standing[1], () => 0);
    actor.update(0, 1, true, true);
    assert.ok(standing.hand.quaternion.angleTo(standing.expected) < 0.001);
    assert.equal(actor.riderWeaponVisible(), true);

    const relax = expectedPose(native.mounts[270].relax[1], length => Math.floor(length / 2));
    actor.update(0, 0, true, false, undefined, false, false, { progress: relax.time / relax.clip.duration, weight: 1 });
    assert.ok(relax.hand.quaternion.angleTo(relax.expected) < 0.001);
    actor.update(0, 0);
    assert.ok(relax.hand.quaternion.angleTo(relax.expected) > 0.01);
    assert.equal(actor.weaponVisible(), true);

    actor.setRidePose({ rideId: 273, riderWeapon: "stowed" }, 0.8);
    const stowed = expectedPose(native.mounts[273].standing[0], () => 0);
    actor.update(0, 0, true);
    assert.ok(stowed.hand.quaternion.angleTo(stowed.expected) < 0.001);
    assert.equal(actor.riderWeaponVisible(), false);
  } finally {
    actor.dispose();
    visuals.dispose();
  }
});

test("a projectile from an offscreen peer can hit the viewer without replaying across the public boundary", () => {
  const { first, viewer, roots, played, update } = playback();
  const release: PeerCombatEvent = { id: 2, at: 100, hitAt: 360, kind: "cast", phase: "release", castId: 1,
    skillId: 431, target: "peer:viewer", origin: { x: 270, z: 250 } };
  const caster = player("first", { events: [release] });
  roots.delete("first");
  update(150, [caster]);
  assert.equal(played.length, 1);
  assert.equal(played[0].projectile, "only");
  assert.equal(played[0].target?.root, viewer);
  assert.deepEqual(played[0].caster.position.toArray(), [14, 0, -6]);

  roots.set("first", first);
  update(180, [caster]);
  assert.deepEqual(played.slice(1).map(effect => [effect.phase, effect.projectile]), [["start", undefined], ["release", "omit"]]);

  update(200, [], false);
  assert.ok(played.every(effect => effect.signal?.aborted));
  update(260, [caster]);
  assert.equal(played.length, 3);
});
