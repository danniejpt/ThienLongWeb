import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { DatabaseError, type PoolClient } from "pg";
import { equipmentAppearance, type EquippedAppearance } from "../app/(game)/(lac-duong)/equipped-appearance";
import type { EquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { AutoError } from "./auto-license-types";
import { eventPool } from "./event-db";
import type { LuoyangCharacter } from "./luoyang-character";

export type LuoyangPlayer = { id: string; username: string; character: LuoyangCharacter | null; equipment?: EquippedAppearance };
type PlayerRow = Omit<LuoyangPlayer, "equipment"> & {
  equipped: EquipmentState["equipped"] | null;
};
type CredentialsRow = { id: string; password_salt: Buffer; password_hash: Buffer };

const EMPTY_SALT = Buffer.alloc(16);
const EMPTY_HASH = Buffer.alloc(32);
const SCRYPT = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, SCRYPT, (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function registerLuoyangAccount(id: string, username: string, password: string, db: Pick<PoolClient, "query"> = eventPool()) {
  const salt = randomBytes(16);
  const hash = await derivePassword(password, salt);
  const result = await db.query(
    `INSERT INTO luoyang_accounts (id, username, password_salt, password_hash)
     VALUES ($1, $2, $3, $4) ON CONFLICT (username) DO NOTHING RETURNING id`,
    [id, username, salt, hash],
  );
  return result.rowCount === 1;
}

export async function loginLuoyangAccount(username: string, password: string, db: Pick<PoolClient, "query"> = eventPool()) {
  const { rows: [account] } = await db.query<CredentialsRow>(
    "SELECT id, password_salt, password_hash FROM luoyang_accounts WHERE username = $1", [username],
  );
  const hash = await derivePassword(password, account?.password_salt ?? EMPTY_SALT);
  const matches = timingSafeEqual(hash, account?.password_hash ?? EMPTY_HASH);
  return matches && account ? account.id : null;
}

export async function loadLuoyangPlayer(id: string, db: Pick<PoolClient, "query"> = eventPool()) {
  const { rows: [account] } = await db.query<PlayerRow>(
    `SELECT account.id, account.username, CASE WHEN character.account_id IS NOT NULL THEN json_build_object(
       'name', character.name, 'gender', character.gender, 'hairId', character.hair_id,
       'faceId', character.face_id, 'hairColor', character.hair_color, 'avatarId', character.avatar_id
     ) END AS character, world.equipment->'equipped' AS equipped
     FROM luoyang_accounts AS account
     LEFT JOIN luoyang_characters AS character ON character.account_id = account.id
     LEFT JOIN luoyang_world_state AS world ON world.account_id = character.account_id
     WHERE account.id = $1`,
    [id],
  );
  if (!account) return null;
  const { equipped, ...player } = account;
  return { ...player, equipment: equipped ? equipmentAppearance(equipped) : undefined };
}

export async function insertLuoyangCharacter(accountId: string, character: LuoyangCharacter, db: Pick<PoolClient, "query"> = eventPool()) {
  const { name, gender, hairId, faceId, hairColor, avatarId } = character;
  const result = await db.query(
    `INSERT INTO luoyang_characters (account_id, name, gender, hair_id, face_id, hair_color, avatar_id)
     SELECT id, $2, $3, $4, $5, $6, $7 FROM luoyang_accounts WHERE id = $1
     ON CONFLICT (account_id) DO NOTHING RETURNING account_id`,
    [accountId, name, gender, hairId, faceId, hairColor, avatarId],
  ).catch(error => {
    if (error instanceof DatabaseError && error.code === "23505" && error.constraint === "luoyang_characters_name_key") {
      throw new AutoError(409, "Tên nhân vật đã được sử dụng. Vui lòng chọn tên khác.", "character_name_taken");
    }
    throw error;
  });
  return result.rowCount === 1;
}
