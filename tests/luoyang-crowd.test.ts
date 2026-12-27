import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BoxGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, Skeleton, SkinnedMesh, Texture,
  Vector3, Vector4 } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createCombatBillboardMaterial, createCombatBillboards } from "../app/(game)/(lac-duong)/combat-billboards";
import type { CombatParticlePlay, HitTarget } from "../app/(game)/(lac-duong)/combat-projectiles";
import { createCrowdLoad } from "../app/(game)/(lac-duong)/crowd-load";
import { hideBareBones, shareSkeletons } from "../app/(game)/(lac-duong)/light-rig";
import { createPeerCombatVisuals } from "../app/(game)/(lac-duong)/peer-combat-visuals";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import type { OnlinePlayer } from "../lib/luoyang-online/presence";

test("detail drops only in a slow crowd and returns once the frames are quick again", () => {
  const load = createCrowdLoad();
  const run = (seconds: number, fps: number, players: number) => {
    for (let time = 0; time < seconds; time += 1 / fps) load.update(1 / fps, players);
    return load.level();
  };
  assert.equal(run(5, 10, 5), 0, "a slow computer alone keeps every detail while few players are around");
  assert.equal(run(5, 60, 40), 0);
  assert.equal(run(6, 15, 40), 3);
  assert.equal(run(20, 34, 40), 3, "a frame rate in between keeps the level steady");
  assert.equal(run(12, 60, 40), 0);
  run(6, 15, 40);
  assert.equal(run(0.1, 15, 3), 0, "leaving the crowd restores the detail at once");
  assert.equal(load.update(1 / 60, 40, true), 1, "low effects start one step down");
});

function figure() {
  const hip = new Bone(), hand = new Bone(), finger = new Bone();
  hip.add(hand);
  hand.add(finger);
  const root = new Group().add(hip);
  for (let part = 0; part < 3; part++) {
    const mesh = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial());
    root.add(mesh);
    mesh.bind(new Skeleton([hip, hand, finger]));
  }
  return { root, hip, hand, finger };
}

test("the parts of a cloned figure share one skeleton unless their bones differ", () => {
  const { root, hip } = figure();
  const other = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial());
  root.add(other);
  other.bind(new Skeleton([hip], [new Matrix4().makeTranslation(1, 0, 0)]));
  const copy = clone(root);
  shareSkeletons(copy);
  const skeletons = copy.children.flatMap(child => child instanceof SkinnedMesh ? [child.skeleton] : []);
  assert.equal(skeletons.length, 4);
  assert.equal(new Set(skeletons).size, 2);
  assert.equal(skeletons[0], skeletons[2]);
  assert.equal(skeletons[0].bones[0], copy.children[0], "the shared skeleton belongs to the copy");
});

test("empty bones are skipped by the renderer until something hangs on them", () => {
  const { root, hip, hand, finger } = figure();
  hideBareBones(root);
  assert.deepEqual([hip.visible, hand.visible, finger.visible], [false, false, false]);
  hand.add(new Mesh());
  assert.deepEqual([hip.visible, hand.visible, finger.visible], [true, true, false]);

  const armed = figure();
  armed.hand.add(new Mesh());
  hideBareBones(armed.root);
  assert.deepEqual([armed.hip.visible, armed.hand.visible, armed.finger.visible], [true, true, false]);
});

test("a shared batch grows without losing particles and hides when nothing was added", () => {
  const batch = createCombatBillboards(new PlaneGeometry(1, 1), 2, createCombatBillboardMaterial(new Texture()));
  const add = (x: number) => batch.add(new Vector3(x, 0, 0), new Quaternion(), new Vector3(1, 1, 1), new Color(1, 1, 1), 0.5, new Vector4(1, 1, 0, 0), x);
  for (let x = 0; x < 5; x++) add(x);
  batch.finish(new Vector3());
  assert.equal(batch.mesh.count, 5);
  assert.equal(batch.mesh.visible, true);
  assert.deepEqual([0, 1, 2, 3, 4].map(index => batch.mesh.instanceMatrix.array[index * 16 + 12]), [0, 1, 2, 3, 4]);
  assert.deepEqual([0, 1, 2, 3, 4].map(index => batch.mesh.geometry.getAttribute("particleRoll").getX(index)), [0, 1, 2, 3, 4]);
  batch.finish(new Vector3());
  assert.equal(batch.mesh.visible, false);
  add(9);
  batch.finish(new Vector3());
  assert.equal(batch.mesh.count, 1);
});

test("a cut-back crowd keeps what concerns the player whole and thins the rest", () => {
  const catalog = getCombatCatalog();
  const skill = catalog.schools.flatMap(school => school.skills)[0];
  const played: CombatParticlePlay[] = [];
  const impacts: number[] = [];
  let glowing: string[] = [];
  const roots = new Map(["a", "b", "c", "d", "e", "f"].map((id, index) => {
    const root = new Object3D();
    root.position.x = index + 1;
    root.updateMatrixWorld();
    return [id, root] as const;
  }));
  const target = (id: string): HitTarget | undefined => { const root = roots.get(id); return root && { root, hitHeight: 1 }; };
  const visuals = createPeerCombatVisuals({
    scene: new Object3D(), catalog, skills: new Map([[skill.id, skill]]), toWorld: point => point, heightAt: () => 0, targetObject: () => undefined,
    effects: { ready: () => true, updateMeleeCombo() {}, play: effect => { played.push(effect); },
      playImpact: (id, _now, _caster, _target, _signal, density) => { impacts.push(density ?? 1); },
      syncPeerStatuses: statuses => { glowing = statuses.map(status => status.key); } },
  });
  const cast = (id: string, at: string): OnlinePlayer => ({ id, name: id, appearance: defaultLuoyangAppearance("male"), position: { x: 0, z: 0 },
    heading: 0, challenging: false, schoolId: 5, statuses: [{ instanceId: 1, presentationId: 5, appliedAt: 0, expiresAt: null }],
    events: [{ id: 1, kind: "cast", at: 1000, castId: 7, skillId: skill.id, phase: "release", target: `peer:${at}` },
      { id: 2, kind: "impact", at: 1000, skillId: skill.id, target: `peer:${at}` }] } as OnlinePlayer);
  visuals.update(1000, new Object3D(), "me", [cast("a", "b"), cast("b", "me"), cast("c", "f"), cast("d", "a"), cast("e", "a"), cast("f", "a")], {
    target, weaponVariant: () => 0, comboPhase: () => undefined, flightRibbon: () => undefined, crowd: () => ({ level: 3, selected: "f" }),
  });
  const shown = (id: string) => played.filter(effect => effect.caster === roots.get(id)).map(effect => [effect.phase, effect.density]);
  assert.deepEqual(shown("a"), [["release", 0.3]], "a bystander aiming at another loses the casting flash");
  for (const id of ["b", "c", "f"]) assert.deepEqual(shown(id), [["start", 1], ["release", 1]], "aimed at me, at my target, or cast by my target");
  assert.deepEqual(impacts, [1, 1, 1]);
  assert.deepEqual(glowing.sort(), ["a:1", "b:1", "c:1", "f:1"], "the nearest three and the selected player keep their glow");
});
