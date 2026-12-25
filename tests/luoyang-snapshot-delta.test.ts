import assert from "node:assert/strict";
import test from "node:test";
import type { CombatMobTarget } from "../lib/lac-duong-combat/model";
import { songshanTargetStats, type SongshanMob } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import type { WorldView } from "../lib/luoyang-online/protocol";
import { applyWorldSnapshotDelta, makeWorldSnapshotDelta } from "../lib/luoyang-online/snapshot-delta";
import { initialWorld } from "../lib/luoyang-online/state";

const now = 1_800_000_000_000;
const onWire = <T>(frame: T): T => JSON.parse(JSON.stringify(frame));

function mob(id: string): SongshanMob {
  const position = { x: 75, z: 80 };
  const home = { ...position, heading: 0 };
  return { id, position, home, heading: 0, hp: 10, claimed: false, phase: "idle", phaseAt: now, spawn: {
    ...home, id, name: "Hổ", typeId: 1, modelId: 1, level: 1, maxHp: 10, experience: 0,
    elite: false, baseAi: 0, attack: 5, defense: 2, attackMs: 400, attackCooldownMs: 500,
  } };
}

function target(entry: SongshanMob): CombatMobTarget {
  return { id: `mob:${entry.id}`, position: entry.position, hp: entry.hp, maxHp: entry.spawn.maxHp, name: entry.spawn.name,
    level: entry.spawn.level, stats: songshanTargetStats(entry.spawn) };
}

test("snapshot patches preserve equipment, event order and exact mob membership on the wire", () => {
  const { state: { combat }, equipment } = initialWorld({ ...defaultLuoyangAppearance("male"), name: "Vân Kiếm" }, now);
  const first = { ...mob("first"), speech: { text: "Hổ", at: now } };
  const stationary = mob("stationary");
  const removed = mob("removed");
  const base: WorldView = onWire({
    type: "snapshot", snapshotId: 1, revision: 1, serverTime: now, map: "songshan", position: first.position,
    heading: 0, challenging: false, fightingBachLamHy: true, walkGoal: first.position,
    combat: { ...combat, mobs: { "mob:first": target(first), "mob:removed": target(removed) },
      events: [{ id: 1, at: now, kind: "cast", label: "Thi triển" }] },
    boss: { phase: "waiting", guards: "posted", retainersActive: false, actions: {} }, mobs: [first, stationary, removed], bags: [],
  });
  const moving = { ...first, hp: 8, position: { x: 75, z: 81 }, speech: undefined };
  const added = mob("added");
  const next: WorldView = {
    ...base, snapshotId: 2, revision: 2, serverTime: now + 500, fightingBachLamHy: undefined, walkGoal: null, equipment,
    combat: { ...base.combat, mobs: { "mob:added": target(added), "mob:first": target(moving) },
      events: [...base.combat.events, { id: 2, at: now + 500, kind: "damage", label: "Trúng đòn", target: "mob:first", amount: 2 }] },
    mobs: [stationary, moving, added],
  };
  const delta = onWire(makeWorldSnapshotDelta(base, next, 1, 2));
  const updated = applyWorldSnapshotDelta(base, delta);
  assert.deepEqual(updated, onWire(next));
  assert.equal(updated?.mobs[0], base.mobs[1]);
  assert.equal(updated?.mobs[1].spawn, base.mobs[0].spawn);
  assert.equal(updated?.combat.mobs?.["mob:first"].stats, base.combat.mobs?.["mob:first"].stats);
  assert.ok(!Object.hasOwn(updated!.mobs[1], "speech"));
  assert.equal(applyWorldSnapshotDelta(updated!, delta), undefined);
  assert.equal(applyWorldSnapshotDelta(base, { ...delta, snapshotId: 4 }), undefined);

  const expired: WorldView = { ...next, snapshotId: 3, serverTime: now + 1000, equipment: undefined,
    combat: { ...next.combat, events: [], mobs: undefined }, mobs: [] };
  const clear = onWire(makeWorldSnapshotDelta(next, expired, 2, 3));
  assert.deepEqual(applyWorldSnapshotDelta(updated!, clear), onWire(expired));
  assert.deepEqual(makeWorldSnapshotDelta(base, { ...base, serverTime: now + 50 }, 1, 2).mobs, undefined);
  assert.throws(() => makeWorldSnapshotDelta(base, { ...base, map: "luoyang" }, 1, 2), /belong to one map/);
});
