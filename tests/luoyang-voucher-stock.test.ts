import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Client } from "pg";
import { issueAutoVoucher, recordAutoVoucherPickup, type VoucherGround } from "../lib/luoyang-online/voucher-store";

const database = process.env.TEST_LUOYANG_DATABASE_URL;

test("expired unclaimed vouchers release their slots and two committed pickups exhaust the stock", { skip: !database }, async () => {
  const db = new Client({ connectionString: database });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(`CREATE TEMP TABLE luoyang_auto_rong_viet_vouchers
      (LIKE public.luoyang_auto_rong_viet_vouchers INCLUDING ALL) ON COMMIT DROP`);

    const at = Date.now();
    const ground: VoucherGround = { map: "luoyang", position: { x: 190, z: 327 }, expiresAt: at + 60_000 };
    const accountId = randomUUID();
    const name = "Vân Khách";
    const issue = (key: string, drop = ground) => issueAutoVoucher(db, accountId, name, key, drop);
    const first = await issue("first");
    const second = await issue("second");
    assert.equal(first?.serial, 1);
    assert.equal(second?.serial, 2);
    assert.deepEqual(await issue("second"), second);
    assert.equal(await issue("extra"), undefined);

    const expired = { ...ground, expiresAt: at - 1 };
    await db.query("UPDATE luoyang_auto_rong_viet_vouchers SET ground = $2 WHERE serial = $1", [first.serial, expired]);
    await assert.rejects(recordAutoVoucherPickup(db, accountId, { ...first, at }), /no longer available/);
    assert.equal(await issue("first", expired), undefined);
    const replacement = await issue("replacement");
    assert.equal(replacement?.serial, first.serial);
    await assert.rejects(recordAutoVoucherPickup(db, accountId, { ...first, at }), /no longer available/);
    assert.equal(await recordAutoVoucherPickup(db, accountId, { ...replacement, at }), name);
    assert.equal(await recordAutoVoucherPickup(db, accountId, { ...second, at }), name);

    await db.query("UPDATE luoyang_auto_rong_viet_vouchers SET ground = $1", [expired]);
    assert.equal(await issue("extra"), undefined);
    const { rows } = await db.query("SELECT serial FROM luoyang_auto_rong_viet_vouchers WHERE picked_up_at IS NOT NULL ORDER BY serial");
    assert.deepEqual(rows, [{ serial: 1 }, { serial: 2 }]);
  } finally {
    await db.query("ROLLBACK").catch(() => undefined);
    await db.end();
  }
});
