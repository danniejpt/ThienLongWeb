import { randomInt, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  HOA_DANG_ASCENT_MS, HOA_DANG_BAG_MS, HOA_DANG_BREAK_MS, HOA_DANG_FLIGHT_MS, HOA_DANG_HAMMER, HOA_DANG_ITEM,
  HOA_DANG_PLACE_MS, HOA_DANG_PROTECTION, HOA_DANG_PROTECTION_MS, HOA_DANG_REACH,
  HOA_DANG_SPACING, hoaDangDay, type HoaDangDrop, type HoaDangIntent, type HoaDangRankingEntry, type HoaDangScene,
} from "../hoa-dang";
import { AUTO_RONG_VIET_VOUCHER_ID, HOA_DANG_VOUCHER_DROP_PERCENT, HOA_DANG_VOUCHER_SERIAL } from "../lac-duong-combat/auto-rong-viet-voucher";
import type { ArenaPoint } from "../lac-duong-combat/model";
import { luoyangTransaction } from "./db";
import { rollBreakReward, rollFlightRewards } from "./hoa-dang-loot";
import type { ActionResult } from "./protocol";
import type { GameWorld } from "./world";

type Database = Pick<PoolClient, "query">;
type LampRow = {
  id: string;
  account_id: string;
  character_name: string;
  x: number;
  z: number;
  flies_at: string;
  protected_until: string;
  outcome: "flown" | "broken" | null;
  bag_owner_id: string | null;
  bag_spawned_at: string | null;
  bag_items: HoaDangDrop[] | null;
  collected: boolean;
};

const fail = (message: string): ActionResult => ({ ok: false, code: "hoa_dang_rejected", message });
const success = (message?: string): ActionResult => ({ ok: true, message });
const near = (a: ArenaPoint, b: ArenaPoint) => Math.hypot(a.x - b.x, a.z - b.z) <= HOA_DANG_REACH;
const dropKey = (id: string) => "hoa-dang:" + id;
const random = () => randomInt(1 << 24) / (1 << 24);

function lockEvent(db: Database) {
  return db.query("SELECT pg_advisory_xact_lock(hashtext('luoyang-hoa-dang'))");
}

async function occupied(db: Database, { x, z }: ArenaPoint, now: number) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM luoyang_hoa_dang_lamps
     WHERE outcome IS NULL AND flies_at > $3 AND (x - $1)^2 + (z - $2)^2 < $4 LIMIT 1`,
    [x, z, now, HOA_DANG_SPACING ** 2],
  );
  return rowCount === 1;
}

async function settleDue(db: Database, now: number) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM luoyang_hoa_dang_lamps WHERE outcome IS NULL AND flies_at <= $1 LIMIT 1", [now],
  );
  if (!rowCount) return;
  await lockEvent(db);
  const { rows } = await db.query<LampRow>(
    "SELECT * FROM luoyang_hoa_dang_lamps WHERE outcome IS NULL AND flies_at <= $1 ORDER BY flies_at, id", [now],
  );
  for (const row of rows) {
    const expiresAt = Number(row.flies_at) + HOA_DANG_BAG_MS;
    const available = expiresAt > now;
    const items = available ? rollFlightRewards(random) : [];
    if (available && random() < HOA_DANG_VOUCHER_DROP_PERCENT / 100) {
      const voucher = await db.query(
        `INSERT INTO luoyang_auto_rong_viet_vouchers (serial, drop_key, account_id, character_name, ground)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [HOA_DANG_VOUCHER_SERIAL, dropKey(row.id), row.account_id, row.character_name,
          { map: "luoyang", position: { x: row.x, z: row.z }, groupId: row.id, expiresAt }],
      );
      if (voucher.rowCount === 1) {
        items.push({ itemId: AUTO_RONG_VIET_VOUCHER_ID, quantity: 1, voucherSerial: HOA_DANG_VOUCHER_SERIAL });
      }
    }
    await db.query(`UPDATE luoyang_hoa_dang_lamps
      SET outcome = 'flown', bag_owner_id = account_id, bag_spawned_at = flies_at, bag_items = $2::jsonb WHERE id = $1`,
      [row.id, JSON.stringify(items)]);
  }
}

export async function readHoaDangScene(accountId: string, now = Date.now()): Promise<HoaDangScene> {
  return luoyangTransaction(async db => {
    await settleDue(db, now);
    const { rows } = await db.query<LampRow>(
      `SELECT * FROM luoyang_hoa_dang_lamps
       WHERE outcome IS NULL OR (outcome = 'flown' AND flies_at > $2)
          OR (bag_owner_id = $1 AND NOT collected AND bag_spawned_at > $3)`,
      [accountId, now - HOA_DANG_ASCENT_MS, now - HOA_DANG_BAG_MS],
    );
    const lamps: HoaDangScene["lamps"] = [];
    const bags: HoaDangScene["bags"] = [];
    for (const { id, account_id, character_name, x, z, flies_at, outcome, bag_items, bag_owner_id, bag_spawned_at, protected_until, collected } of rows) {
      const fliesAt = Number(flies_at);
      const mine = accountId === account_id;
      const position = { x, z };
      if (outcome === null || (outcome === "flown" && now < fliesAt + HOA_DANG_ASCENT_MS)) {
        lamps.push({ id, position, name: character_name, mine, fliesAt, flying: outcome === "flown", protectedUntil: Number(protected_until) });
      }
      if (bag_owner_id === accountId && bag_spawned_at !== null && !collected && bag_items) {
        const expiresAt = Number(bag_spawned_at) + HOA_DANG_BAG_MS;
        if (expiresAt > now) bags.push({ id, position, items: bag_items, expiresAt });
      }
    }
    return { lamps, bags, serverTime: now };
  });
}

export async function readHoaDangRanking(now = Date.now()): Promise<HoaDangRankingEntry[]> {
  return luoyangTransaction(async db => {
    await settleDue(db, now);
    const { rows } = await db.query<{ name: string; score: number; reachedAt: string }>(
      `SELECT min(character_name) AS name, count(*)::int AS score, max(flies_at) AS "reachedAt"
       FROM luoyang_hoa_dang_lamps WHERE outcome = 'flown'
       GROUP BY account_id ORDER BY score DESC, "reachedAt", account_id LIMIT 50`,
    );
    return rows.map(row => ({ ...row, reachedAt: Number(row.reachedAt) }));
  });
}

async function breakableLamp(db: Database, lampId: string, accountId: string, position: ArenaPoint, now: number) {
  const { rows: [lamp] } = await db.query<LampRow>("SELECT * FROM luoyang_hoa_dang_lamps WHERE id = $1", [lampId]);
  if (!lamp || lamp.outcome || Number(lamp.flies_at) <= now) return { error: "Đèn này đã bay hoặc đã bị phá." };
  if (!near(position, lamp)) return { error: "Hãy đến gần đèn để phá Long Đăng." };
  if (lamp.account_id === accountId) return { error: "Hãy chọn đèn của người chơi khác." };
  if (Number(lamp.protected_until) > now) return { error: "Đèn này đang được bảo vệ." };
  return { lamp };
}

async function finishDueHoaDangPlace(db: Database, accountId: string, world: GameWorld, now: number) {
  const { placing, protectedUntil } = world.hoaDangState();
  if (!placing || placing.completesAt > now) return;
  const finish = (result: ActionResult, lampId?: string) => {
    world.finishHoaDangPlace(now, result.message ?? "Đã hủy thắp Hoa Đăng.", result.ok);
    return { result, lampId, action: "place_completed" };
  };
  const position = world.hoaDangCastPosition();
  if (!position || position.x !== placing.position.x || position.z !== placing.position.z) {
    return finish(fail("Đã hủy thắp Hoa Đăng."));
  }
  await lockEvent(db);
  if (await occupied(db, position, now)) return finish(fail("Vị trí này vừa có đèn. Hãy chọn chỗ khác."));
  const paid = world.applyInventoryActions([{ type: "consumeHoaDang", itemId: HOA_DANG_ITEM }]);
  if (!paid.ok) return finish(paid);

  const lampId = randomUUID();
  await db.query(
    `INSERT INTO luoyang_hoa_dang_lamps (id, account_id, character_name, x, z, flies_at, protected_until)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [lampId, accountId, world.equipment.character.name, position.x, position.z, now + HOA_DANG_FLIGHT_MS, protectedUntil ?? 0],
  );
  return finish(success("Đã thắp Hoa Đăng. Đèn sẽ bay sau 3 phút."), lampId);
}

async function finishDueHoaDangBreak(db: Database, accountId: string, world: GameWorld, now: number) {
  const { breaking } = world.hoaDangState();
  if (!breaking || breaking.completesAt > now) return;
  const finish = (result: ActionResult) => {
    world.finishHoaDangBreak(now, result.message ?? "Đã hủy vận khí phá Long Đăng.", result.ok);
    return { result, lampId: breaking.lampId, action: "break_completed" };
  };
  const position = world.hoaDangCastPosition();
  if (!position) return finish(fail("Đã hủy vận khí phá Long Đăng."));
  await lockEvent(db);
  const target = await breakableLamp(db, breaking.lampId, accountId, position, now);
  if (!target.lamp) return finish(fail(target.error));
  const paid = world.applyInventoryActions([{ type: "consumeHoaDang", itemId: HOA_DANG_HAMMER }]);
  if (!paid.ok) return finish(paid);
  const { lamp } = target;
  await db.query(`UPDATE luoyang_hoa_dang_lamps
    SET outcome = 'broken', bag_owner_id = $2, bag_spawned_at = $3, bag_items = $4::jsonb WHERE id = $1`,
  [lamp.id, accountId, now, JSON.stringify([rollBreakReward(random)])]);
  return finish(success("Đã phá Long Đăng của " + lamp.character_name + "."));
}

export async function finishDueHoaDangCast(db: Database, accountId: string, world: GameWorld, now: number) {
  return world.hoaDangState().placing ? finishDueHoaDangPlace(db, accountId, world, now) : finishDueHoaDangBreak(db, accountId, world, now);
}

export async function performHoaDang(db: Database, accountId: string, world: GameWorld, intent: HoaDangIntent, now: number): Promise<ActionResult> {
  const position = world.hoaDangPosition();
  if (!position) return fail("Hãy đến Quảng trường Tiền Phủ để tham gia hội Hoa Đăng.");
  const state = world.hoaDangState();
  const view = (result: ActionResult) => ({ ...result, hoaDang: { ...world.hoaDangStatus(now), serverTime: now } });
  switch (intent.type) {
    case "claim": {
      if (!world.nearHoanini(position)) return fail("Hãy đến gần Hoanini để nhận Hoa Đăng.");
      const day = hoaDangDay(now);
      if (state.claimedDay === day) return view(fail("Bạn đã nhận Hoa Đăng hôm nay."));
      const outcome = world.applyInventoryActions([{ type: "grantHoaDang" }]);
      if (!outcome.ok) return outcome;
      world.saveHoaDang({ ...state, claimedDay: day });
      return view(success("Hoanini đã trao 10 Hoa Đăng."));
    }
    case "place": {
      if (state.placing || state.breaking) return view(fail("Bạn đang vận công với Hoa Đăng."));
      if (!world.hoaDangCastPosition()) return fail("Hãy đứng trên mặt đất và kết thúc kỹ năng trước khi thắp Hoa Đăng.");
      if (!world.equipment.bag.items.some(item => item?.kind === "loot" && item.itemId === HOA_DANG_ITEM && !item.locked)) {
        return fail("Hãy nhận Hoa Đăng từ Hoanini.");
      }
      if (await occupied(db, position, now)) return fail("Hãy chọn chỗ cách đèn đang sáng ít nhất 3 bước.");
      world.startHoaDangPlace({ position: { ...position }, startedAt: now, completesAt: now + HOA_DANG_PLACE_MS });
      return view({ ok: true, walkStopped: true });
    }
    case "protect": {
      await lockEvent(db);
      const paid = world.applyInventoryActions([{ type: "consumeHoaDang", itemId: HOA_DANG_PROTECTION }]);
      if (!paid.ok) return paid;
      const protectedUntil = now + HOA_DANG_PROTECTION_MS;
      await db.query("UPDATE luoyang_hoa_dang_lamps SET protected_until = $2 WHERE account_id = $1 AND outcome IS NULL",
        [accountId, protectedUntil]);
      world.saveHoaDang({ ...state, protectedUntil });
      return view(success("Đã bảo vệ Hoa Đăng của bạn trong 3 phút."));
    }
    case "break": {
      if (state.breaking || state.placing) return view(fail("Bạn đang vận công với Hoa Đăng."));
      if (!world.hoaDangCastPosition()) return fail("Hãy đứng trên mặt đất và kết thúc kỹ năng trước khi phá Long Đăng.");
      const target = await breakableLamp(db, intent.lampId, accountId, position, now);
      if (!target.lamp) return fail(target.error);
      if (!world.equipment.bag.items.some(item => item?.kind === "loot" && item.itemId === HOA_DANG_HAMMER && !item.locked)) {
        return fail("Cần Búa phá Long Đăng đang mở khóa trong Tay nải.");
      }
      const { id: lampId, x, z } = target.lamp;
      world.startHoaDangBreak({ lampId, position: { x, z }, startedAt: now, completesAt: now + HOA_DANG_BREAK_MS });
      return view({ ok: true, walkStopped: true });
    }
    case "collect": {
      await settleDue(db, now);
      const { rows: [lamp] } = await db.query<LampRow>(
        "SELECT * FROM luoyang_hoa_dang_lamps WHERE id = $1 AND bag_owner_id = $2 FOR UPDATE", [intent.lampId, accountId],
      );
      if (!lamp || !lamp.bag_items || lamp.bag_spawned_at === null || lamp.collected || !near(position, lamp)) {
        return fail("Hãy đến gần bọc đồ Hoa Đăng của bạn.");
      }
      if (Number(lamp.bag_spawned_at) + HOA_DANG_BAG_MS <= now) return fail("Bọc Hoa Đăng đã hết hạn.");
      let items = lamp.bag_items;
      let remaining: HoaDangDrop[] = [];
      if (intent.itemId !== undefined) {
        const index = items.findIndex(item => item.itemId === intent.itemId);
        if (index < 0) return fail("Vật phẩm đã được nhặt.");
        remaining = items.slice();
        items = remaining.splice(index, 1);
      }
      if (items.length) {
        const picked = world.applyInventoryActions(items.map(item => ({ type: "pickupLoot", item })));
        if (!picked.ok) return picked;
      }
      if (items.some(item => "voucherSerial" in item && item.voucherSerial === HOA_DANG_VOUCHER_SERIAL)) {
        world.recordVoucherPickup(HOA_DANG_VOUCHER_SERIAL, dropKey(lamp.id), now);
      }
      await db.query("UPDATE luoyang_hoa_dang_lamps SET bag_items = $2::jsonb, collected = $3 WHERE id = $1",
        [lamp.id, JSON.stringify(remaining), remaining.length === 0]);
      return success(items.length ? "Đã nhặt vật phẩm Hoa Đăng." : "Bọc Hoa Đăng này trống.");
    }
  }
}
