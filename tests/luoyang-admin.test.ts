import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { AutoError } from "../lib/auto-license-types";
import { hashLuoyangPassword, insertLuoyangCharacter, loginLuoyangAccount, registerLuoyangAccount } from "../lib/luoyang-accounts";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import {
  accountHistory, AdminError, changeMoney, changePassword, findAccount, listAccounts, lockAccountAccess, logoutAccount,
  unlockAccountAccess,
} from "../lib/luoyang-online/admin";
import { issueGameTicket, redeemGameTicket, resolveGameSession, startGameSession } from "../lib/luoyang-online/auth";
import { closeLuoyangDatabase, luoyangDatabase, luoyangTransaction } from "../lib/luoyang-online/db";
import { initialWorld } from "../lib/luoyang-online/state";
import { claimWorld, runLiveActions } from "../lib/luoyang-online/store";
import type { GameWorld } from "../lib/luoyang-online/world";
import { temporaryDatabase } from "./temporary-database";

async function setup(t: TestContext) {
  const previous = process.env.LUOYANG_DATABASE_PATH;
  // The database must close before the temporary directory is deleted.
  t.after(() => {
    closeLuoyangDatabase();
    if (previous === undefined) delete process.env.LUOYANG_DATABASE_PATH;
    else process.env.LUOYANG_DATABASE_PATH = previous;
  });
  process.env.LUOYANG_DATABASE_PATH = temporaryDatabase(t).path;
  const db = luoyangDatabase();
  const id = randomUUID();
  await registerLuoyangAccount(id, "player", await hashLuoyangPassword("old-password"), db);
  const character = { name: "Đại Hiệp", ...defaultLuoyangAppearance("male") };
  await insertLuoyangCharacter(id, character, db);
  const { state, equipment } = initialWorld(character, Date.now());
  await db.query("INSERT INTO luoyang_world_state (account_id, state, equipment) VALUES ($1, $2, $3)", [id, state, equipment]);
  const login = () => luoyangTransaction(transaction => startGameSession(transaction, id));
  return { db, id, login, wallet: equipment.wallet };
}

async function enterGame(token: string) {
  const session = await resolveGameSession(token);
  assert.ok(session);
  const { ticket } = await issueGameTicket(session, randomUUID());
  const redeemed = await redeemGameTicket(ticket!);
  const { lease, saved } = await claimWorld(redeemed!);
  return { lease: lease!, revision: saved!.revision };
}

test("accounts are found by username or character name", async t => {
  const { db } = await setup(t);
  await registerLuoyangAccount(randomUUID(), "other", await hashLuoyangPassword("password"), db);
  assert.deepEqual((await listAccounts()).map(account => account.username), ["other", "player"]);
  assert.deepEqual((await listAccounts("ĐẠI")).map(account => account.username), ["player"]);
  assert.deepEqual(await listAccounts("%"), []);
  assert.equal((await findAccount("PLAYER")).character, "Đại Hiệp");
  await assert.rejects(findAccount("missing"), AdminError);
});

test("changing a password ends the session and replaces the old password", async t => {
  const { db, id, login } = await setup(t);
  const token = await login();
  await assert.rejects(changePassword("player", "short"), AdminError);
  assert.ok(await resolveGameSession(token));
  await changePassword("player", "new-password");
  assert.equal(await resolveGameSession(token), null);
  assert.equal(await loginLuoyangAccount("player", "old-password", db), null);
  assert.equal(await loginLuoyangAccount("player", "new-password", db), id);
});

test("a locked account is disconnected and cannot sign in until it is unlocked", async t => {
  const { login } = await setup(t);
  const token = await login();
  const { lease, revision } = await enterGame(token);
  await lockAccountAccess("player", "thử nghiệm");
  assert.equal(await resolveGameSession(token), null);
  assert.deepEqual(await runLiveActions(lease, {} as GameWorld, [], Date.now(), revision), { rejected: "login_required" });
  await assert.rejects(login(), (error: unknown) => error instanceof AutoError && error.status === 403);
  assert.equal((await findAccount("player")).lockReason, "thử nghiệm");
  await unlockAccountAccess("player");
  assert.ok(await resolveGameSession(await login()));
  assert.equal(await logoutAccount("player"), true);
  assert.equal(await logoutAccount("player"), false);
});

test("money changes only while the character is out of the game", async t => {
  const { db, id, login, wallet } = await setup(t);
  assert.deepEqual((await changeMoney("player", "gold", 5)).after, { ...wallet, gold: wallet.gold + 50_000 });
  assert.equal((await changeMoney("player", "jiaozi", 2)).after.jiaozi, (wallet.jiaozi ?? 0) + 20_000);
  await assert.rejects(changeMoney("player", "knb", -wallet.knb - 1), AdminError);
  await assert.rejects(changeMoney("player", "knb", 0.5), AdminError);

  const { lease, revision } = await enterGame(await login());
  await assert.rejects(changeMoney("player", "knb", 10), AdminError);
  await db.query("UPDATE luoyang_world_state SET writer_lease_until = 1 WHERE account_id = $1", [id]);
  await changeMoney("player", "knb", 10);
  assert.equal((await findAccount("player")).knb, wallet.knb + 10);
  // The connection that held the old wallet can no longer save.
  assert.deepEqual(await runLiveActions(lease, {} as GameWorld, [], Date.now(), revision), { rejected: "connection_replaced" });
  const { rows } = await db.query("SELECT 1 FROM luoyang_audit_events WHERE event_type = 'admin_money'");
  assert.equal(rows.length, 3);
});

test("the history lists sign-ins and operator changes for one account", async t => {
  const { id, login } = await setup(t);
  await login();
  await changeMoney("player", "gold", -1);
  await lockAccountAccess("player", "thử nghiệm");
  const history = await accountHistory(id);
  assert.deepEqual(history.map(event => event.type), ["admin_lock", "admin_money", "session_started"]);
  assert.equal(history[0].reason, "thử nghiệm");
  assert.deepEqual(history[1].money, [{ currency: "gold", amount: -10_000 }]);
  assert.deepEqual(await accountHistory(randomUUID()), []);
});
