import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { equipmentAppearance, type AppearanceSource, type EquippedAppearance } from "../app/(game)/(lac-duong)/equipped-appearance";
import { AutoError } from "./auto-license-types";
import type { LuoyangCharacter } from "./luoyang-character";
import { violatesUnique, type Database } from "./luoyang-online/sqlite";

export type LuoyangPlayer = { id: string; username: string; character: LuoyangCharacter | null; equipment?: EquippedAppearance };
type PlayerRow = Omit<LuoyangPlayer, "character" | "equipment"> & {
  /** JSON columns. */
  character: string | null;
  equipment: string | null;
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

/** Hash before opening a transaction, because it takes long enough to hold up other writers. */
export async function hashLuoyangPassword(password: string) {
  const salt = randomBytes(16);
  return { salt, hash: await derivePassword(password, salt) };
}

export async function registerLuoyangAccount(id: string, username: string,
  { salt, hash }: Awaited<ReturnType<typeof hashLuoyangPassword>>, db: Database) {
  const result = await db.query(
    `INSERT INTO luoyang_accounts (id, username, password_salt, password_hash)
     VALUES ($1, $2, $3, $4) ON CONFLICT (username) DO NOTHING RETURNING id`,
    [id, username, salt, hash],
  );
  return result.rowCount === 1;
}

export async function loginLuoyangAccount(username: string, password: string, db: Database) {
  const { rows: [account] } = await db.query<CredentialsRow>(
    "SELECT id, password_salt, password_hash FROM luoyang_accounts WHERE username = $1", [username],
  );
  const hash = await derivePassword(password, account?.password_salt ?? EMPTY_SALT);
  const matches = timingSafeEqual(hash, account?.password_hash ?? EMPTY_HASH);
  return matches && account ? account.id : null;
}

export async function loadLuoyangPlayer(id: string, db: Database) {
  const { rows: [account] } = await db.query<PlayerRow>(
    `SELECT account.id, account.username, CASE WHEN character.account_id IS NOT NULL THEN json_object(
       'name', character.name, 'gender', character.gender, 'hairId', character.hair_id,
       'faceId', character.face_id, 'hairColor', character.hair_color, 'avatarId', character.avatar_id
     ) END AS character, CASE WHEN world.account_id IS NOT NULL THEN json_object(
       'character', world.equipment->'character', 'equipped', world.equipment->'equipped',
       'phantoms', world.equipment->'phantoms', 'soulLook', world.equipment->>'soulLook'
     ) END AS equipment
     FROM luoyang_accounts AS account
     LEFT JOIN luoyang_characters AS character ON character.account_id = account.id
     LEFT JOIN luoyang_world_state AS world ON world.account_id = character.account_id
     WHERE account.id = $1`,
    [id],
  );
  if (!account) return null;
  const character: LuoyangCharacter | null = account.character && JSON.parse(account.character);
  const saved = account.equipment && JSON.parse(account.equipment);
  const equipment: AppearanceSource | null = saved?.equipped ? { ...saved, phantoms: saved.phantoms ?? undefined, soulLook: saved.soulLook ?? undefined } : null;
  return { id: account.id, username: account.username, character,
    equipment: equipment ? equipmentAppearance(equipment) : undefined } satisfies LuoyangPlayer;
}

/** Names that differ only by case or compatibility forms are the same name. */
export const characterNameKey = (name: string) => name.normalize("NFKC").toLowerCase();

export async function insertLuoyangCharacter(accountId: string, character: LuoyangCharacter, db: Database) {
  const { name, gender, hairId, faceId, hairColor, avatarId } = character;
  const result = await db.query(
    `INSERT INTO luoyang_characters (account_id, name, name_key, gender, hair_id, face_id, hair_color, avatar_id)
     SELECT id, $2, $3, $4, $5, $6, $7, $8 FROM luoyang_accounts WHERE id = $1
     ON CONFLICT (account_id) DO NOTHING RETURNING account_id`,
    [accountId, name, characterNameKey(name), gender, hairId, faceId, hairColor, avatarId],
  ).catch(error => {
    if (violatesUnique(error, "luoyang_characters.name_key")) {
      throw new AutoError(409, "Tên nhân vật đã được sử dụng. Vui lòng chọn tên khác.", "character_name_taken");
    }
    throw error;
  });
  return result.rowCount === 1;
}
