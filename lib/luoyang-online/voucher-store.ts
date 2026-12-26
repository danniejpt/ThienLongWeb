import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { AUTO_RONG_VIET_VOUCHER_SERIALS, type AutoRongVietVoucherSerial } from "../lac-duong-combat/auto-rong-viet-voucher";
import type { SongshanBag } from "../lac-duong-combat/songshan";
import { NOW_MS, type Database } from "./sqlite";

export type VoucherGround = Pick<SongshanBag, "position" | "expiresAt" | "groupId"> & { map: GameMapId };
export type IssuedVoucherDrop = { serial: AutoRongVietVoucherSerial; dropKey: string; ground: VoucherGround };
type VoucherRow = Omit<IssuedVoucherDrop, "ground"> & { ground: string };

const issuedDrop = (row: VoucherRow): IssuedVoucherDrop => ({ ...row, ground: JSON.parse(row.ground) });

export async function issueAutoVoucher(db: Database, accountId: string, name: string, dropKey: string, ground: VoucherGround) {
  await db.query(
    `DELETE FROM luoyang_auto_rong_viet_vouchers
     WHERE serial IN (1, 2) AND picked_up_at IS NULL
       AND ground->>'expiresAt' <= ${NOW_MS}`,
  );
  for (const serial of AUTO_RONG_VIET_VOUCHER_SERIALS) {
    const { rows: [drop] } = await db.query<VoucherRow>(
      `INSERT INTO luoyang_auto_rong_viet_vouchers (serial, drop_key, account_id, character_name, ground)
       SELECT $1, $2, $3, $4, $5
       WHERE $5->>'expiresAt' > ${NOW_MS}
       ON CONFLICT DO NOTHING RETURNING serial, drop_key AS "dropKey", ground`,
      [serial, dropKey, accountId, name, ground],
    );
    if (drop) return issuedDrop(drop);
  }
  // A retried grant may restore its original bag while it is still available.
  const { rows: [existing] } = await db.query<VoucherRow>(
    `SELECT serial, drop_key AS "dropKey", ground FROM luoyang_auto_rong_viet_vouchers
     WHERE drop_key = $1 AND account_id = $2 AND picked_up_at IS NULL
       AND ground->>'expiresAt' > ${NOW_MS}`, [dropKey, accountId],
  );
  return existing && issuedDrop(existing);
}

export async function recordAutoVoucherPickup(db: Database, accountId: string,
  { serial, dropKey, at }: { serial: AutoRongVietVoucherSerial; dropKey: string; at: number }) {
  const { rows: [entry] } = await db.query<{ character_name: string }>(
    `UPDATE luoyang_auto_rong_viet_vouchers SET picked_up_at = CAST($4 AS INTEGER)
     WHERE serial = $1 AND account_id = $2 AND drop_key = $3 AND picked_up_at IS NULL
       AND ground->>'expiresAt' > $4 RETURNING character_name`, [serial, accountId, dropKey, at],
  );
  if (!entry) throw new Error("Auto Rồng Việt voucher is no longer available for pickup.");
  return entry.character_name;
}

export async function saveAutoVoucherContact(db: Database, accountId: string, serial: AutoRongVietVoucherSerial, phone: string) {
  const written = await db.query(
    `UPDATE luoyang_auto_rong_viet_vouchers SET zalo_phone = $3, contact_submitted_at = ${NOW_MS}
     WHERE serial = $1 AND account_id = $2 AND picked_up_at IS NOT NULL AND zalo_phone IS NULL`, [serial, accountId, phone],
  );
  if (written.rowCount !== 1) throw new Error("Auto Rồng Việt voucher contact could not be saved.");
}
