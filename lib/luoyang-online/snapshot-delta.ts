import type { CombatState } from "../lac-duong-combat/model";
import type { SnapshotEntitiesDelta, SnapshotFieldsDelta, WorldSnapshotDelta, WorldView } from "./protocol";

// Snapshot values are immutable gameplay projections. Shared definitions and unchanged entities
// can use identity checks before comparing newly constructed JSON values.
function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => sameValue(value, right[index]));
  }
  const first = left as Record<string, unknown>;
  const second = right as Record<string, unknown>;
  return Object.keys(first).every(key => sameValue(first[key], second[key])) &&
    Object.keys(second).every(key => Object.hasOwn(first, key) || second[key] === undefined);
}

function diffFields<T extends object>(before: T, after: T): SnapshotFieldsDelta<T> | undefined {
  if (before === after) return;
  let set: Partial<T> | undefined;
  let unset: (keyof T)[] | undefined;
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (after[key] !== undefined && !sameValue(before[key], after[key])) (set ??= {} as Partial<T>)[key] = after[key];
  }
  for (const key of Object.keys(before) as (keyof T)[]) {
    if (before[key] !== undefined && after[key] === undefined) (unset ??= []).push(key);
  }
  return set || unset ? { set, unset } : undefined;
}

function patchFields<T extends object>(before: T, delta?: SnapshotFieldsDelta<T>): T {
  if (!delta) return before;
  const after = { ...before, ...delta.set };
  for (const key of delta.unset ?? []) delete after[key];
  return after;
}

function diffEntities<T extends { id: string }>(before: readonly T[], after: readonly T[]): SnapshotEntitiesDelta<T> | undefined {
  if (before === after || (!before.length && !after.length)) return;
  const previous = new Map(before.map(entity => [entity.id, entity]));
  let add: T[] | undefined;
  let change: SnapshotEntitiesDelta<T>["change"];
  for (const entity of after) {
    const old = previous.get(entity.id);
    if (!old) {
      (add ??= []).push(entity);
    } else if (old !== entity) {
      const { id, ...fields } = entity;
      const { id: _id, ...oldFields } = old;
      const patch = diffFields(oldFields, fields);
      if (patch) (change ??= []).push([id, patch]);
    }
  }
  const ordered = before.length === after.length && before.every((entity, index) => entity.id === after[index].id);
  const order = ordered ? undefined : after.map(entity => entity.id);
  return order || add || change ? { order, add, change } : undefined;
}

function patchEntities<T extends { id: string }>(before: T[], delta?: SnapshotEntitiesDelta<T>): T[] | undefined {
  if (!delta) return before;
  const entries = new Map(before.map(entity => [entity.id, entity]));
  for (const added of delta.add ?? []) {
    if (entries.has(added.id)) return;
    entries.set(added.id, added);
  }
  for (const [id, patch] of delta.change ?? []) {
    const old = entries.get(id);
    if (!old) return;
    entries.set(id, patchFields(old, patch as SnapshotFieldsDelta<T>));
  }
  const result: T[] = [];
  for (const id of delta.order ?? before.map(entity => entity.id)) {
    const entity = entries.get(id);
    if (!entity) return;
    result.push(entity);
    entries.delete(id);
  }
  return result;
}

function splitView({ type: _type, map: _map, snapshotId: _id, revision: _revision, serverTime: _time,
  combat: { mobs: combatMobs, ...combat }, mobs, ...fields }: WorldView) {
  return { fields, combat, mobs, combatMobs };
}

export function makeWorldSnapshotDelta(before: WorldView, after: WorldView, baseSnapshotId: number, snapshotId: number): WorldSnapshotDelta {
  if (before.map !== after.map) throw new Error("Snapshot baselines belong to one map");
  const old = splitView(before);
  const next = splitView(after);
  const combatMobs = next.combatMobs ? (old.combatMobs === next.combatMobs ? undefined :
    diffEntities(Object.values(old.combatMobs ?? {}), Object.values(next.combatMobs)) ?? (old.combatMobs ? undefined : { order: [] }))
    : old.combatMobs ? null : undefined;
  return { type: "snapshot-delta", baseSnapshotId, snapshotId, serverTime: after.serverTime, revision: after.revision,
    fields: diffFields(old.fields, next.fields), combat: diffFields(old.combat, next.combat),
    mobs: diffEntities(old.mobs, next.mobs), combatMobs };
}

export function applyWorldSnapshotDelta(before: WorldView, delta: WorldSnapshotDelta): WorldView | undefined {
  if (before.snapshotId !== delta.baseSnapshotId || !Number.isSafeInteger(delta.snapshotId) ||
      delta.snapshotId !== delta.baseSnapshotId + 1 || !Number.isFinite(delta.serverTime) || delta.serverTime < before.serverTime) return;
  const mobs = patchEntities(before.mobs, delta.mobs);
  if (!mobs) return;
  let combat = patchFields<CombatState>(before.combat, delta.combat);
  if (delta.combatMobs !== undefined) {
    if (delta.combatMobs === null) {
      const { mobs: _, ...rest } = combat;
      combat = rest;
    } else {
      const entries = patchEntities(Object.values(combat.mobs ?? {}), delta.combatMobs);
      if (!entries) return;
      combat = { ...combat, mobs: Object.fromEntries(entries.map(entity => [entity.id, entity])) };
    }
  }
  const next = patchFields<WorldView>(before, delta.fields);
  return { ...next, snapshotId: delta.snapshotId, serverTime: delta.serverTime, revision: delta.revision, combat, mobs };
}
