import type { PoolClient } from "pg";
import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { AUTO_RONG_VIET_VOUCHER_SERIALS, type AutoRongVietVoucherSerial } from "../lac-duong-combat/auto-rong-viet-voucher";
import type { SongshanBag } from "../lac-duong-combat/songshan";

export type VoucherGround = Pick<SongshanBag, "position" | "expiresAt" | "groupId"> & { map: GameMapId };
export type IssuedVoucherDrop = { serial: AutoRongVietVoucherSerial; dropKey: string; ground: VoucherGround };
type Database = Pick<PoolClient, "query">;

export async function issueAutoVoucher(db: Database, accountId: string, name: string, dropKey: string, ground: VoucherGround) {
  await db.query(
    `DELETE FROM luoyang_auto_rong_viet_vouchers
     WHERE serial IN (1, 2) AND picked_up_at IS NULL
       AND (ground->>'expiresAt')::bigint <= extract(epoch FROM clock_timestamp()) * 1000`,
  );
  for (const serial of AUTO_RONG_VIET_VOUCHER_SERIALS) {
    const { rows: [drop] } = await db.query<IssuedVoucherDrop>(
      `INSERT INTO luoyang_auto_rong_viet_vouchers (serial, drop_key, account_id, character_name, ground)
       SELECT $1, $2, $3, $4, $5::jsonb
       WHERE ($5::jsonb->>'expiresAt')::bigint > extract(epoch FROM clock_timestamp()) * 1000
       ON CONFLICT DO NOTHING RETURNING serial, drop_key AS "dropKey", ground`,
      [serial, dropKey, accountId, name, ground],
    );
    if (drop) return drop;
  }
  // A retried grant may restore its original bag while it is still available.
  const { rows: [existing] } = await db.query<IssuedVoucherDrop>(
    `SELECT serial, drop_key AS "dropKey", ground FROM luoyang_auto_rong_viet_vouchers
     WHERE drop_key = $1 AND account_id = $2 AND picked_up_at IS NULL
       AND (ground->>'expiresAt')::bigint > extract(epoch FROM clock_timestamp()) * 1000`, [dropKey, accountId],
  );
  return existing;
}

export async function recordAutoVoucherPickup(db: Database, accountId: string,
  { serial, dropKey, at }: { serial: AutoRongVietVoucherSerial; dropKey: string; at: number }) {
  const { rows: [entry] } = await db.query<{ character_name: string }>(
    `UPDATE luoyang_auto_rong_viet_vouchers SET picked_up_at = to_timestamp($4::double precision / 1000)
     WHERE serial = $1 AND account_id = $2 AND drop_key = $3 AND picked_up_at IS NULL
       AND (ground->>'expiresAt')::bigint > $4 RETURNING character_name`, [serial, accountId, dropKey, at],
  );
  if (!entry) throw new Error("Auto Rồng Việt voucher is no longer available for pickup.");
  return entry.character_name;
}

export async function saveAutoVoucherContact(db: Database, accountId: string, serial: AutoRongVietVoucherSerial, phone: string) {
  const written = await db.query(
    `UPDATE luoyang_auto_rong_viet_vouchers SET zalo_phone = $3, contact_submitted_at = clock_timestamp()
     WHERE serial = $1 AND account_id = $2 AND picked_up_at IS NOT NULL AND zalo_phone IS NULL`, [serial, accountId, phone],
  );
  if (written.rowCount !== 1) throw new Error("Auto Rồng Việt voucher contact could not be saved.");
}
