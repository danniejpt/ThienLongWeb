import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { migrateDatabase } from "../db/schema";
import { autoRateLimit, createSqliteAutoLimitDriver } from "../lib/auto-license-rate-limit";
import { AutoError } from "../lib/auto-license-types";
import { insertLuoyangCharacter, registerLuoyangAccount } from "../lib/luoyang-accounts";
import { startGameSession } from "../lib/luoyang-online/auth";
import { auditBatch, closeLuoyangDatabase, luoyangDatabase, luoyangTransaction } from "../lib/luoyang-online/db";
import { readHoaDangRanking, readHoaDangScene } from "../lib/luoyang-online/hoa-dang-store";
import { pruneOnlineHistory, runWorldFrame } from "../lib/luoyang-online/store";
import type { GameWorld } from "../lib/luoyang-online/world";
import type { Database } from "../lib/luoyang-online/sqlite";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { temporaryDatabase } from "./temporary-database";

const secret = { salt: Buffer.alloc(16), hash: Buffer.alloc(32) };
const count = async (db: Database) => (await db.query("SELECT 1 FROM luoyang_accounts")).rowCount;

test("transactions from two processes take turns without blocking reads or losing updates", async t => {
  const file = temporaryDatabase(t);
  const [web, game] = [file.open(), file.open()];
  const id = randomUUID();
  await registerLuoyangAccount(id, "shared", secret, web);

  const held = await web.begin();
  await held.query("UPDATE luoyang_accounts SET session_generation = 5 WHERE id = $1", [id]);
  const generation = async (db: Database) =>
    (await db.query<{ session_generation: number }>("SELECT session_generation FROM luoyang_accounts WHERE id = $1", [id])).rows[0].session_generation;
  assert.equal(await generation(web), 0);
  assert.equal(await generation(game), 0);
  const waiting = [web, game, web, game].map(async db => {
    const transaction = await db.begin();
    const current = await generation(transaction);
    await new Promise(resolve => setImmediate(resolve));
    await transaction.query("UPDATE luoyang_accounts SET session_generation = $2 WHERE id = $1", [id, current + 1]);
    transaction.commit();
  });
  const single = game.query("UPDATE luoyang_accounts SET session_generation = session_generation + 1 WHERE id = $1", [id]);
  await new Promise(resolve => setTimeout(resolve, 30));
  held.commit();
  await Promise.all([...waiting, single]);
  assert.equal(await generation(web), 10);
});

test("a rolled back transaction leaves nothing behind and releases the lock", async t => {
  const db = temporaryDatabase(t).open();
  const transaction = await db.begin();
  await registerLuoyangAccount(randomUUID(), "discarded", secret, transaction);
  transaction.rollback();
  assert.equal(await count(db), 0);
  await assert.rejects(transaction.query("SELECT 1"), /already ended/);
  (await db.begin()).commit();
});

test("migrating again keeps player data", async t => {
  const file = temporaryDatabase(t);
  const db = file.open();
  assert.equal(await registerLuoyangAccount(randomUUID(), "keeper", secret, db), true);
  assert.equal(await registerLuoyangAccount(randomUUID(), "keeper", secret, db), false);
  migrateDatabase(file.path);
  assert.equal(await count(db), 1);
  await assert.rejects(registerLuoyangAccount(randomUUID(), "Không hợp lệ", secret, db), /CHECK constraint/);
});

test("character names are unique regardless of Vietnamese letter case", async t => {
  const db = temporaryDatabase(t).open();
  const [first, second] = [randomUUID(), randomUUID()];
  await registerLuoyangAccount(first, "first", secret, db);
  await registerLuoyangAccount(second, "second", secret, db);
  const appearance = defaultLuoyangAppearance("female");
  assert.equal(await insertLuoyangCharacter(first, { ...appearance, name: "Đông Ánh" }, db), true);
  await assert.rejects(insertLuoyangCharacter(second, { ...appearance, name: "ĐÔNG ÁNH" }, db),
    (error: unknown) => error instanceof AutoError && error.code === "character_name_taken");
  assert.equal(await insertLuoyangCharacter(first, { ...appearance, name: "Tên Khác" }, db), false);
});

test("rate limits count up to the maximum and restart after the window", async t => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = randomBytes(32).toString("base64url");
  t.after(() => {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  });
  const db = temporaryDatabase(t).open();
  const driver = createSqliteAutoLimitDriver((text, values) => db.query(text, values), () => false);
  for (let attempt = 0; attempt < 12; attempt++) await autoRateLimit("luoyangRegisterIp", "192.0.2.1", 1, driver);
  await assert.rejects(autoRateLimit("luoyangRegisterIp", "192.0.2.1", 1, driver),
    (error: unknown) => error instanceof AutoError && error.status === 429);
  await autoRateLimit("luoyangRegisterIp", "192.0.2.2", 1, driver);

  await db.query("UPDATE auto_rate_limits SET expires_at = 1");
  const restarted = await driver("luoyangRegisterIp", "192.0.2.1", 1);
  assert.deepEqual(restarted, { success: true, retryAfter: 300 });
  await createSqliteAutoLimitDriver((text, values) => db.query(text, values), () => true)("luoyangRegisterIp", "192.0.2.3", 1);
  assert.equal((await db.query("SELECT 1 FROM auto_rate_limits")).rowCount, 2);
});

test("maintenance removes only audit events past their retention", async t => {
  const db = temporaryDatabase(t).open();
  const day = 86_400_000;
  await auditBatch(db, [
    { type: "old", outcome: "ok", occurredAt: Date.now() - 91 * day },
    { type: "recent", outcome: "ok", occurredAt: Date.now() - 89 * day + 0.5, details: { name: "Vân" } },
    { type: "current", outcome: "rejected", reason: "test" },
  ]);
  await pruneOnlineHistory(db);
  const { rows } = await db.query("SELECT event_type, reason, details FROM luoyang_audit_events ORDER BY id");
  assert.deepEqual(rows, [
    { event_type: "recent", reason: null, details: '{"name":"Vân"}' },
    { event_type: "current", reason: "test", details: "{}" },
  ]);
});

function useGameDatabase(t: TestContext) {
  const previous = process.env.LUOYANG_DATABASE_PATH;
  // Hooks run in order, so register this one before the file is deleted.
  t.after(() => {
    closeLuoyangDatabase();
    if (previous === undefined) delete process.env.LUOYANG_DATABASE_PATH;
    else process.env.LUOYANG_DATABASE_PATH = previous;
  });
  process.env.LUOYANG_DATABASE_PATH = temporaryDatabase(t).path;
}

test("a missing database file is reported instead of starting an empty game", t => {
  const previous = process.env.LUOYANG_DATABASE_PATH;
  process.env.LUOYANG_DATABASE_PATH = "missing-" + randomUUID() + ".sqlite";
  t.after(() => {
    if (previous === undefined) delete process.env.LUOYANG_DATABASE_PATH;
    else process.env.LUOYANG_DATABASE_PATH = previous;
  });
  assert.throws(luoyangDatabase, /db:migrate/);
});

test("a due Hoa Đăng lamp flies once, drops a bag for its owner and scores a point", async t => {
  useGameDatabase(t);
  const [owner, lampId, now] = [randomUUID(), randomUUID(), Date.now()];
  await luoyangDatabase().query(
    `INSERT INTO luoyang_hoa_dang_lamps (id, account_id, character_name, x, z, flies_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [lampId, owner, "Vân Khách", 190.5, 327, now - 1]);
  const scene = await readHoaDangScene(owner, now);
  assert.equal(scene.lamps[0]?.flying, true);
  assert.equal(scene.bags[0]?.id, lampId);
  assert.ok(Array.isArray(scene.bags[0].items));
  assert.deepEqual((await readHoaDangScene(owner, now)).bags, scene.bags);
  assert.deepEqual((await readHoaDangScene(randomUUID(), now)).bags, []);
  assert.deepEqual(await readHoaDangRanking(now), [{ name: "Vân Khách", score: 1, reachedAt: now - 1 }]);
});

test("a movement save replaces whole values and keeps the rest of the world", async t => {
  useGameDatabase(t);
  const [accountId, writerId, tabId] = [randomUUID(), randomUUID(), randomUUID()];
  const db = luoyangDatabase();
  await registerLuoyangAccount(accountId, "walker", secret, db);
  await insertLuoyangCharacter(accountId, { ...defaultLuoyangAppearance("female"), name: "Lữ Khách" }, db);
  await luoyangTransaction(tx => startGameSession(tx, accountId));
  const { rows: [session] } = await db.query<{ id: string; generation: number; expiresAt: number }>(
    'SELECT id, generation, expires_at AS "expiresAt" FROM luoyang_sessions');
  await db.query(`INSERT INTO luoyang_world_state (account_id, state, equipment, writer_id, writer_lease_until) VALUES ($1, $2, $3, $4, 1)`,
    [accountId, { map: "luoyang", heading: 1, combat: { hp: 7, position: { x: 1, z: 2, y: 3 } } }, { revision: 1 }, writerId]);
  const world = { finishPickups() {} } as unknown as GameWorld;
  const movement = { state: JSON.stringify({ heading: 2.5, at: null }), combat: JSON.stringify({ position: { x: 4, z: 5 } }) };
  const saved = await runWorldFrame({ ...session, accountId, writerId, tabId }, world, [], Date.now(), 0,
    { connected: true, refreshLease: true, captured: { movement } });
  assert.equal(saved.revision, 1);
  const { rows: [row] } = await db.query<{ state: string; lease: number }>("SELECT state, writer_lease_until AS lease FROM luoyang_world_state");
  assert.deepEqual(JSON.parse(row.state), { map: "luoyang", heading: 2.5, at: null, combat: { hp: 7, position: { x: 4, z: 5 } } });
  assert.ok(row.lease > Date.now());
});
