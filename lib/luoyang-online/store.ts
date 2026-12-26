import { createHash, randomUUID } from "node:crypto";
import type { BagItem, EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import { HOA_DANG_VOUCHER_SERIAL } from "../lac-duong-combat/auto-rong-viet-voucher";
import type { LuoyangCharacter } from "../luoyang-character";
import { checkLockedSession, type GameSession, type GameTicket } from "./auth";
import { audit, auditBatch, lockAccount, luoyangDatabase, luoyangTransaction, type AuditEvent, type DatabaseTiming } from "./db";
import { finishDueHoaDangCast, performHoaDang } from "./hoa-dang-store";
import { needsReceipt, type ActionEnvelope, type ActionResult, type GameAction } from "./protocol";
import { NOW_MS, type Database } from "./sqlite";
import type { WorldState } from "./state";
import { issueAutoVoucher, recordAutoVoucherPickup, saveAutoVoucherContact, type IssuedVoucherDrop } from "./voucher-store";
import { GameWorld, type PreparedRoute, type WorldChange } from "./world";

const LEASE_MS = 8_000;
export type WorldLease = GameSession & { writerId: string; tabId: string };
type ScheduledRoute = { plan?: PreparedRoute; signal: AbortSignal };
type StoredWorld = {
  revision: number;
  /** These four columns hold JSON. */
  state: string;
  equipment: string;
  character: string;
  voucher_drops: string;
  writer_session_id: string | null;
  writer_tab_id: string | null;
  active_writer: number | null;
  previously_won: number;
};

async function authorizeWorld(db: Database, lease: WorldLease, revision: number, readEquipment = false) {
  const { rows: [row] } = await db.query<{
    writer_id: string | null; revision: number; equipment_revision: number | null; rejected: string | null;
  }>(
    `SELECT world.writer_id, world.revision,
       CASE WHEN $4 THEN world.equipment->>'revision' END AS equipment_revision,
       CASE
         WHEN account.session_generation <> $3 THEN 'session_replaced'
         WHEN session.id IS NULL OR session.expires_at <= ${NOW_MS} THEN 'login_required'
         WHEN session.revoked_at IS NOT NULL THEN COALESCE(NULLIF(session.revoke_reason, ''), 'login_required')
       END AS rejected
     FROM luoyang_world_state AS world
     JOIN luoyang_accounts AS account ON account.id = world.account_id
     LEFT JOIN luoyang_sessions AS session
       ON session.id = $2 AND session.account_id = account.id AND session.generation = $3
     WHERE world.account_id = $1`, [lease.accountId, lease.id, lease.generation, readEquipment],
  );
  if (row?.rejected != null) return { rejected: row.rejected } as const;
  if (!row || row.writer_id !== lease.writerId || row.revision !== revision) {
    return { rejected: "connection_replaced" } as const;
  }
  return { equipmentRevision: row.equipment_revision ?? undefined };
}

export async function claimWorld(ticket: GameTicket, signal?: AbortSignal, resume?: { writerId: string; revision: number }) {
  return luoyangTransaction(async db => {
    signal?.throwIfAborted();
    const account = await lockAccount(db, ticket.accountId);
    signal?.throwIfAborted();
    const rejected = await checkLockedSession(db, ticket, account?.session_generation);
    if (rejected) {
      await audit(db, { accountId: ticket.accountId, sessionId: ticket.id, type: "connection", outcome: "rejected", reason: rejected });
      return { code: rejected };
    }
    if (resume) {
      const { rows: [claimed] } = await db.query<{ revision: number }>(
        `UPDATE luoyang_world_state SET revision = revision + 1,
           writer_lease_until = ${NOW_MS} + $6
         WHERE account_id = $1 AND writer_id = $2 AND writer_session_id = $3 AND writer_tab_id = $4
           AND revision = $5 AND writer_lease_until > ${NOW_MS}
         RETURNING revision`,
        [ticket.accountId, resume.writerId, ticket.id, ticket.tabId, resume.revision, LEASE_MS],
      );
      signal?.throwIfAborted();
      if (claimed) return { lease: { ...ticket, writerId: resume.writerId }, resumedRevision: claimed.revision };
    }
    const { rows: [saved] } = await db.query<StoredWorld>(
      `SELECT revision, state, equipment, writer_session_id, writer_tab_id, writer_lease_until > ${NOW_MS} AS active_writer,
         CASE WHEN world.state->>'thienTuVictory' IS NULL THEN EXISTS (
           SELECT 1 FROM luoyang_encounters WHERE account_id = world.account_id AND result = 'won'
         ) ELSE 0 END AS previously_won,
         json_object('name', character.name, 'gender', character.gender, 'hairId', character.hair_id,
           'faceId', character.face_id, 'hairColor', character.hair_color, 'avatarId', character.avatar_id) AS character,
         (SELECT json_group_array(json_object('serial', serial, 'dropKey', drop_key, 'ground', json(ground)))
          FROM luoyang_auto_rong_viet_vouchers WHERE serial IN (1, 2) AND account_id = world.account_id AND picked_up_at IS NULL
            AND ground->>'expiresAt' > ${NOW_MS}) AS voucher_drops
       FROM luoyang_world_state AS world JOIN luoyang_characters AS character ON character.account_id = world.account_id
       WHERE world.account_id = $1`, [ticket.accountId],
    );
    if (!saved) return { code: "character_required" };
    if (saved.active_writer && saved.writer_session_id === ticket.id && saved.writer_tab_id !== ticket.tabId) {
      return { code: "tab_active" };
    }
    signal?.throwIfAborted();
    const state: WorldState = JSON.parse(saved.state);
    const equipment: EquipmentState = JSON.parse(saved.equipment);
    const character: LuoyangCharacter = JSON.parse(saved.character);
    const voucherDrops: IssuedVoucherDrop[] = JSON.parse(saved.voucher_drops);
    if (saved.previously_won) state.thienTuVictory = "pending";
    const lease: WorldLease = { ...ticket, writerId: randomUUID() };
    const { rows: [claimed] } = await db.query<{ revision: number }>(
      `UPDATE luoyang_world_state SET revision = revision + 1, writer_id = $2, writer_session_id = $3, writer_tab_id = $4,
        writer_lease_until = ${NOW_MS} + $5
       WHERE account_id = $1 RETURNING revision`, [lease.accountId, lease.writerId, lease.id, lease.tabId, LEASE_MS],
    );
    signal?.throwIfAborted();
    return { lease, saved: { state, equipment, character, voucher_drops: voucherDrops, revision: claimed.revision } };
  });
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

function digestAction(action: GameAction) {
  return createHash("sha256").update(JSON.stringify(canonical(action))).digest();
}

function itemChanges(before: EquipmentState, after: EquipmentState) {
  const locations = (state: EquipmentState) => {
    const result = new Map<string, { item: BagItem; location: string }>();
    for (const [tab, bag] of Object.entries(state.bag)) {
      bag.forEach((item, slot) => { if (item) result.set(item.id, { item, location: tab + ":" + slot }); });
    }
    for (const [slot, item] of Object.entries(state.equipped)) {
      if (item) result.set(item.id, { item, location: "equip:" + slot });
    }
    return result;
  };
  const previous = locations(before);
  const next = locations(after);
  return [...new Set([...previous.keys(), ...next.keys()])].flatMap(id => {
    const before = previous.get(id);
    const after = next.get(id);
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ id, before, after }];
  });
}

async function applyAction(lease: WorldLease, world: GameWorld, envelope: ActionEnvelope, now: number, events: AuditEvent[],
  route?: ScheduledRoute) {
  const { action, id: commandId } = envelope;
  const before = world.equipment;
  const result = route && action.type === "goTo" ? world.performPreparedRoute(action, route.plan, route.signal)
    : await world.performScheduled(action);
  const after = world.equipment;
  if (!result.ok || (action.type !== "move" && action.type !== "select" && action.type !== "goTo" &&
      !(action.type === "pet" && action.intent.type === "inspect"))) {
    const details: Record<string, unknown> = {};
    if (result.message) details.message = result.message;
    if (action.type === "equipment" && action.intent.type === "submitAutoVoucher") {
      details.intent = { type: action.intent.type, itemId: action.intent.itemId };
    } else if (action.type === "equipment" || action.type === "pickUp" || action.type === "joinSchool" ||
        action.type === "changeAppearance" || action.type === "pet") {
      details.intent = action;
      if (before !== after) {
        details.wallet = { before: before.wallet, after: after.wallet };
        details.items = itemChanges(before, after);
      }
    } else if (action.type === "cast") details.skillId = action.skillId;
    else if (action.type === "attack" || action.type === "select") details.target = action.target;
    events.push({ accountId: lease.accountId, sessionId: lease.id, type: action.type, commandId,
      entityId: action.type === "pickUp" ? action.lootId : undefined,
      outcome: result.ok ? "ok" : "rejected", reason: result.code, details, occurredAt: now });
  }
  return result;
}

export async function applyLiveActions(lease: WorldLease, world: GameWorld, commands: ActionEnvelope[], now: number,
  route?: ScheduledRoute) {
  if (commands.some(command => command.id || needsReceipt(command.action))) {
    throw new Error("Persistent command in live frame");
  }
  const events: AuditEvent[] = [];
  const results: ActionResult[] = [];
  for (const command of commands) results.push(await applyAction(lease, world, command, now, events, route));
  return { results, events };
}

export async function runLiveActions(lease: WorldLease, world: GameWorld, commands: ActionEnvelope[], now: number, revision: number) {
  const authority = await authorizeWorld(luoyangDatabase(), lease, revision);
  if (authority.rejected !== undefined) return { rejected: authority.rejected };
  return applyLiveActions(lease, world, commands, now);
}

async function performProtected(db: Database, lease: WorldLease, world: GameWorld, envelope: ActionEnvelope,
  now: number, events: AuditEvent[], route?: ScheduledRoute) {
  const { action, id: commandId } = envelope;
  let digest: Buffer | undefined;
  if (commandId) {
    digest = digestAction(action);
    const { rows: [previous] } = await db.query<{ request_digest: Buffer; result: string }>(
      "SELECT request_digest, result FROM luoyang_action_receipts WHERE account_id = $1 AND command_id = $2",
      [lease.accountId, commandId],
    );
    if (previous) {
      const same = previous.request_digest.equals(digest);
      events.push({ accountId: lease.accountId, sessionId: lease.id, type: "duplicate_command", commandId,
        outcome: same ? "ok" : "rejected", reason: same ? undefined : "changed_payload", occurredAt: now });
      return same ? JSON.parse(previous.result) as ActionResult : { ok: false, code: "duplicate_command" };
    }
  }
  const result = action.type === "hoaDang"
    ? await performHoaDang(db, lease.accountId, world, action.intent, now)
    : await applyAction(lease, world, envelope, now, events, route);
  if (action.type === "hoaDang") events.push({ accountId: lease.accountId, sessionId: lease.id, type: "hoa_dang",
    commandId, outcome: result.ok ? "ok" : "rejected", reason: result.code, details: { action: action.intent.type }, occurredAt: now });
  if (commandId && digest) {
    await db.query(
      "INSERT INTO luoyang_action_receipts (account_id, command_id, request_digest, result) VALUES ($1, $2, $3, $4)",
      [lease.accountId, commandId, digest, result],
    );
  }
  return result;
}

type WorldAnnouncement = {
  kind: "thien-tu-defeat" | "thien-tu-victory" | "auto-voucher-picked-up" | "hoa-dang-voucher-picked-up";
  name: string;
};

async function persistChange(db: Database, lease: WorldLease, change: Exclude<WorldChange, { type: "auto_voucher_drop" }>): Promise<WorldAnnouncement | undefined> {
  const base = { accountId: lease.accountId, sessionId: lease.id, type: change.type, outcome: "ok" as const };
  switch (change.type) {
    case "appearance": {
      const { hairId, faceId, hairColor } = change.appearance;
      const updated = await db.query(
        "UPDATE luoyang_characters SET hair_id = $2, face_id = $3, hair_color = $4 WHERE account_id = $1",
        [lease.accountId, hairId, faceId, hairColor],
      );
      if (updated.rowCount !== 1) throw new Error("Character for appearance change is missing");
      break;
    }
    case "encounter_started": {
      const { id, openingHp, startedAt, season } = change.encounter;
      await db.query(
        `INSERT INTO luoyang_encounters (id, account_id, character_name, season, started_at, opening_hp)
         VALUES ($1, $2, $3, $4, $5, $6)`, [id, lease.accountId, change.name, season, new Date(startedAt), openingHp],
      );
      await audit(db, { ...base, entityId: id, details: { season, openingHp } });
      break;
    }
    case "boss_damage": {
      const { event, encounterId } = change;
      const at = new Date(event.at);
      const written = await db.query(
        `INSERT INTO luoyang_boss_damage (encounter_id, combat_event_id, skill_id, damage, hp_before, hp_after, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [encounterId, event.id, event.skillId, event.amount, event.hpBefore, event.hpBefore - event.amount, at],
      );
      if (written.rowCount) {
        await db.query(
          `UPDATE luoyang_encounters SET total_damage = total_damage + $2,
           score = min(opening_hp, total_damage + $2),
           score_at = CASE WHEN score < opening_hp THEN $3 ELSE score_at END
           WHERE id = $1 AND result IS NULL`, [encounterId, event.amount, at],
        );
        if (change.killedBy !== undefined) return { kind: "thien-tu-defeat", name: change.killedBy };
      }
      break;
    }
    case "encounter_ended": {
      const { id, cutoff } = change.encounter;
      const eligible = (change.result === "won" || change.result === "lost") && (cutoff === undefined || change.at < cutoff);
      const written = await db.query(
        "UPDATE luoyang_encounters SET result = $2, ended_at = $3, ranked = $4 AND score > 0 WHERE id = $1 AND result IS NULL",
        [id, change.result, new Date(change.at), eligible],
      );
      await audit(db, { ...base, entityId: id, details: { result: change.result } });
      if (written.rowCount && change.defeatedPlayer !== undefined) return { kind: "thien-tu-victory", name: change.defeatedPlayer };
      break;
    }
    case "loot_created":
      await audit(db, { ...base, entityId: change.lootId, details: { itemId: change.itemId } });
      break;
    case "auto_voucher_picked_up":
      return { kind: change.serial === HOA_DANG_VOUCHER_SERIAL ? "hoa-dang-voucher-picked-up" : "auto-voucher-picked-up",
        name: await recordAutoVoucherPickup(db, lease.accountId, change) };
    case "auto_voucher_contact":
      await saveAutoVoucherContact(db, lease.accountId, change.serial, change.zaloPhone);
      break;
    case "auto_equipment":
      await audit(db, { ...base, details: change });
      break;
  }
}

export async function runWorldFrame(lease: WorldLease, world: GameWorld, commands: ActionEnvelope[], now: number,
  previousRevision: number, { connected, wake, refreshLease, issue, liveAudit = [], captured, route, observeDatabase }: {
    connected: boolean;
    wake?: boolean;
    refreshLease?: boolean;
    issue?: string;
    liveAudit?: AuditEvent[];
    route?: ScheduledRoute;
    observeDatabase?: DatabaseTiming;
    captured?: { checkpoint?: Omit<ReturnType<GameWorld["checkpoint"]>, "state"> & { state: string };
      movement?: { state: string; combat: string } };
  }) {
  let pickups = captured?.checkpoint?.pickups ?? [];
  const voucherDrops: IssuedVoucherDrop[] = [];
  const transaction = luoyangTransaction(async db => {
    await lockAccount(db, lease.accountId);
    const authority = await authorizeWorld(db, lease, previousRevision, !captured || !!captured.checkpoint);
    if (authority.rejected !== undefined || issue) {
      await audit(db, { accountId: lease.accountId, sessionId: lease.id, type: "game_channel", outcome: "rejected",
        reason: authority.rejected ?? issue, details: { queuedActions: commands.length } });
    }
    const results: ActionResult[] = [];
    const announcements: WorldAnnouncement[] = [];
    if (authority.rejected !== undefined) return { revision: previousRevision, results, revoked: authority.rejected, idle: true, announcements };

    if (!captured) {
      if (!connected) world.disconnect(now);
      else if (wake) world.reconnect(now);
      world.advance(now);
    }
    const events = [...liveAudit];
    if (connected) {
      const completed = !captured && !issue && await finishDueHoaDangCast(db, lease.accountId, world, now);
      if (completed) {
        const { result, lampId, action } = completed;
        events.push({ accountId: lease.accountId, sessionId: lease.id, type: "hoa_dang", entityId: lampId,
          outcome: result.ok ? "ok" : "rejected", reason: result.code, details: { action }, occurredAt: now });
      }
      for (const command of commands) results.push(await performProtected(db, lease, world, command, now, events, route));
    }
    await auditBatch(db, events);
    const idle = !captured && world.canIdle();
    let revision = previousRevision;
    const checkpoint = captured ? captured.checkpoint : (wake || idle || world.commitRequired()) ? world.checkpoint() : undefined;
    const movement = captured?.movement;
    const leaseDuration = connected && refreshLease && !idle ? LEASE_MS : null;
    if (checkpoint) {
      const { state, equipment, changes } = checkpoint;
      pickups = checkpoint.pickups;
      for (const change of changes) {
        if (change.type === "auto_voucher_drop") {
          const drop = await issueAutoVoucher(db, lease.accountId, change.name, change.dropKey, change.ground);
          if (drop) voucherDrops.push(drop);
          continue;
        }
        const announcement = await persistChange(db, lease, change);
        if (announcement) announcements.push(announcement);
      }
      const changedEquipment = authority.equipmentRevision !== equipment.revision ? equipment : null;
      const written = await db.query<{ revision: number }>(
        `UPDATE luoyang_world_state SET revision = revision + 1, state = $2, equipment = COALESCE($3, equipment),
         writer_lease_until = COALESCE(${NOW_MS} + $5, writer_lease_until),
         updated_at = ${NOW_MS} WHERE account_id = $1 AND writer_id = $4 RETURNING revision`,
        [lease.accountId, state, changedEquipment, lease.writerId, leaseDuration],
      );
      if (written.rowCount !== 1) throw new Error("World writer was replaced");
      revision = written.rows[0].revision;
    } else if (movement) {
      // Replace whole values. json_patch would merge nested objects and drop nulls.
      const replaced = [
        ...Object.entries(JSON.parse(movement.state)).map(([key, value]) => ["$." + key, value] as const),
        ...Object.entries(JSON.parse(movement.combat)).map(([key, value]) => ["$.combat." + key, value] as const),
      ];
      const assignments = replaced.map((_, index) => `$${index * 2 + 4}, json($${index * 2 + 5})`);
      const written = await db.query<{ revision: number }>(
        `UPDATE luoyang_world_state SET revision = revision + 1,
         state = json_set(state, ${assignments.join(", ")}),
         writer_lease_until = COALESCE(${NOW_MS} + $2, writer_lease_until),
         updated_at = ${NOW_MS} WHERE account_id = $1 AND writer_id = $3 RETURNING revision`,
        [lease.accountId, leaseDuration, lease.writerId, ...replaced.flatMap(([path, value]) => [path, JSON.stringify(value)])],
      );
      if (written.rowCount !== 1) throw new Error("World writer was replaced");
      revision = written.rows[0].revision;
    }
    if (idle) {
      await db.query(
        `UPDATE luoyang_world_state SET writer_id = NULL, writer_session_id = NULL, writer_tab_id = NULL, writer_lease_until = NULL
         WHERE account_id = $1 AND writer_id = $2`, [lease.accountId, lease.writerId],
      );
    } else if (leaseDuration && !checkpoint && !movement) {
      await db.query(
        `UPDATE luoyang_world_state SET writer_lease_until = ${NOW_MS} + $3
         WHERE account_id = $1 AND writer_id = $2`, [lease.accountId, lease.writerId, leaseDuration],
      );
    }
    return { revision, results, revoked: undefined, idle, announcements };
  }, observeDatabase);
  return transaction.then(frame => {
    world.finishPickups(pickups, frame.revoked === undefined);
    for (const drop of voucherDrops) world.showVoucherDrop(drop);
    return frame;
  }, error => {
    world.finishPickups(pickups, false);
    world.releaseUncommittedPickups();
    throw error;
  });
}

export async function pruneOnlineHistory(db: Database) {
  await db.query(`DELETE FROM luoyang_game_tickets WHERE token_digest IN (
    SELECT token_digest FROM luoyang_game_tickets WHERE expires_at < ${NOW_MS} ORDER BY expires_at LIMIT 100)`);
  await db.query(`DELETE FROM luoyang_sessions WHERE id IN (
    SELECT id FROM luoyang_sessions WHERE expires_at < ${NOW_MS} - 604800000 ORDER BY expires_at LIMIT 100)`);
  await db.query(`DELETE FROM luoyang_action_receipts WHERE (account_id, command_id) IN (
    SELECT account_id, command_id FROM luoyang_action_receipts WHERE created_at < ${NOW_MS} - 604800000
    ORDER BY created_at LIMIT 100)`);
  await db.query(`DELETE FROM luoyang_audit_events WHERE id IN (
    SELECT id FROM luoyang_audit_events WHERE occurred_at < ${NOW_MS} - 7776000000 ORDER BY occurred_at LIMIT 100)`);
}
