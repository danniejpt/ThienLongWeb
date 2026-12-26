import type { EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import { hashLuoyangPassword } from "../luoyang-accounts";
import { validateLuoyangCredentials } from "../luoyang-validation";
import { audit, luoyangDatabase, luoyangTransaction } from "./db";
import { NOW_MS, type Database } from "./sqlite";

/** A problem the operator can fix. Its message is safe to print. */
export class AdminError extends Error {}

export const CURRENCIES = {
  knb: { label: "KNB", unit: 1 },
  gold: { label: "vàng", unit: 10_000 },
  jiaozi: { label: "vàng giao tử", unit: 10_000 },
} as const;
export type Currency = keyof typeof CURRENCIES;

type Wallet = Partial<Record<Currency, number>>;

export type AccountSummary = {
  id: string;
  username: string;
  createdAt: number;
  lockedAt: number | null;
  lockReason: string | null;
  character: string | null;
  school: string | null;
  map: string | null;
  knb: number | null;
  gold: number | null;
  jiaozi: number | null;
  online: number;
};

const SUMMARY = `SELECT account.id, account.username, account.created_at AS "createdAt",
    account.locked_at AS "lockedAt", account.lock_reason AS "lockReason", character.name AS character,
    world.equipment->>'$.character.school' AS school, world.state->>'map' AS map,
    world.equipment->>'$.wallet.knb' AS knb, world.equipment->>'$.wallet.gold' AS gold,
    world.equipment->>'$.wallet.jiaozi' AS jiaozi,
    COALESCE(world.writer_lease_until > ${NOW_MS}, 0) AS online
  FROM luoyang_accounts AS account
  LEFT JOIN luoyang_characters AS character ON character.account_id = account.id
  LEFT JOIN luoyang_world_state AS world ON world.account_id = account.id`;

/** Lists accounts whose username or character name contains the text. */
export async function listAccounts(search = "") {
  const text = search.normalize("NFKC").toLowerCase();
  const { rows } = await luoyangDatabase().query<AccountSummary>(
    `${SUMMARY} WHERE $1 = '' OR instr(account.username, $1) OR instr(character.name_key, $1) ORDER BY account.username`, [text]);
  return rows;
}

export async function findAccount(username: string, db: Database = luoyangDatabase()) {
  const { rows: [account] } = await db.query<AccountSummary>(
    `${SUMMARY} WHERE account.username = $1`, [username.trim().toLowerCase()]);
  if (!account) throw new AdminError(`Không có tài khoản "${username}".`);
  return account;
}

/** Recent sign-ins and operator changes, newest first. */
export async function accountHistory(accountId: string) {
  const { rows } = await luoyangDatabase().query<{ id: number; type: string; at: number; reason: string | null; wallet: string | null }>(
    `SELECT id, event_type AS type, occurred_at AS at, reason, details->'$.wallet' AS wallet FROM luoyang_audit_events
     WHERE account_id = $1 AND (event_type LIKE 'admin\\_%' ESCAPE '\\' OR event_type IN ('session_started', 'session_ended', 'character_created'))
     ORDER BY occurred_at DESC, id DESC LIMIT 20`, [accountId]);
  return rows.map(({ wallet, ...event }) => {
    const change: { before?: Wallet; after?: Wallet } = event.type === "admin_money" && wallet ? JSON.parse(wallet) : {};
    const money = (Object.keys(CURRENCIES) as Currency[]).flatMap(currency => {
      const amount = (change.after?.[currency] ?? 0) - (change.before?.[currency] ?? 0);
      return amount ? [{ currency, amount }] : [];
    });
    return { ...event, money };
  });
}
export type AccountEvent = Awaited<ReturnType<typeof accountHistory>>[number];

/** The game server notices at its next checkpoint and closes the connection. */
async function endSessions(db: Database, accountId: string) {
  const { rowCount } = await db.query(
    `UPDATE luoyang_sessions SET revoked_at = ${NOW_MS}, revoke_reason = 'login_required'
     WHERE account_id = $1 AND revoked_at IS NULL`, [accountId]);
  return rowCount > 0;
}

export function logoutAccount(username: string) {
  return luoyangTransaction(async db => {
    const { id } = await findAccount(username, db);
    const ended = await endSessions(db, id);
    await audit(db, { accountId: id, type: "admin_logout", outcome: "ok" });
    return ended;
  });
}

export async function changePassword(username: string, password: string) {
  const { id, username: name } = await findAccount(username);
  const checked = validateLuoyangCredentials({ username: name, password });
  if (typeof checked === "string") throw new AdminError(checked);
  const { salt, hash } = await hashLuoyangPassword(password);
  await luoyangTransaction(async db => {
    await db.query("UPDATE luoyang_accounts SET password_salt = $2, password_hash = $3 WHERE id = $1", [id, salt, hash]);
    await endSessions(db, id);
    await audit(db, { accountId: id, type: "admin_password", outcome: "ok" });
  });
}

export function lockAccountAccess(username: string, reason?: string) {
  return luoyangTransaction(async db => {
    const { id } = await findAccount(username, db);
    await db.query(`UPDATE luoyang_accounts SET locked_at = COALESCE(locked_at, ${NOW_MS}), lock_reason = $2 WHERE id = $1`,
      [id, reason || null]);
    await endSessions(db, id);
    await audit(db, { accountId: id, type: "admin_lock", outcome: "ok", reason: reason || undefined });
  });
}

export function unlockAccountAccess(username: string) {
  return luoyangTransaction(async db => {
    const { id } = await findAccount(username, db);
    await db.query("UPDATE luoyang_accounts SET locked_at = NULL, lock_reason = NULL WHERE id = $1", [id]);
    await audit(db, { accountId: id, type: "admin_unlock", outcome: "ok" });
  });
}

/** Adds or removes money in display units. Returns the wallet before and after the change. */
export async function changeMoney(username: string, currency: Currency, units: number) {
  const change = units * CURRENCIES[currency].unit;
  if (!Number.isSafeInteger(units) || !units || !Number.isSafeInteger(change)) {
    throw new AdminError("Số tiền phải là số nguyên lớn hơn 0.");
  }
  return luoyangTransaction(async db => {
    const account = await findAccount(username, db);
    const { rows: [world] } = await db.query<{ equipment: string }>(
      "SELECT equipment FROM luoyang_world_state WHERE account_id = $1", [account.id]);
    if (!world) throw new AdminError("Tài khoản này chưa tạo nhân vật.");
    // The game server keeps a connected player's wallet in memory and would overwrite this change.
    if (account.online) {
      throw new AdminError("Nhân vật đang trong game. Cho nhân vật thoát, chờ khoảng 10 giây rồi thử lại.");
    }
    const equipment: EquipmentState = JSON.parse(world.equipment);
    const before = equipment.wallet;
    const balance = (before[currency] ?? 0) + change;
    if (balance < 0) throw new AdminError("Nhân vật không có đủ số tiền đó.");
    if (!Number.isSafeInteger(balance)) throw new AdminError("Ví sẽ vượt giới hạn.");
    const after = { ...before, [currency]: balance };
    // A new revision stops any connection that still holds the old wallet from saving it.
    await db.query(
      `UPDATE luoyang_world_state SET revision = revision + 1, equipment = $2, updated_at = ${NOW_MS} WHERE account_id = $1`,
      [account.id, { ...equipment, revision: equipment.revision + 1, wallet: after }]);
    await audit(db, { accountId: account.id, type: "admin_money", outcome: "ok", details: { wallet: { before, after } } });
    return { before, after };
  });
}
