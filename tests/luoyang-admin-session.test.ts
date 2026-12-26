import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import {
  ADMIN_SESSION_SECONDS, adminEnabled, checkAdminPassword, createAdminSession, isAdminSession,
} from "../lib/luoyang-online/admin-session";

test("admin sessions need the configured password and end when it changes", t => {
  const { SESSION_SECRET, LUOYANG_ADMIN_PASSWORD } = process.env;
  t.after(() => {
    for (const [name, value] of Object.entries({ SESSION_SECRET, LUOYANG_ADMIN_PASSWORD })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  process.env.SESSION_SECRET = randomBytes(32).toString("base64url");

  for (const unusable of ["", "short"]) {
    process.env.LUOYANG_ADMIN_PASSWORD = unusable;
    assert.equal(adminEnabled(), false);
    assert.equal(checkAdminPassword(unusable), false);
    assert.throws(() => createAdminSession());
  }

  process.env.LUOYANG_ADMIN_PASSWORD = "first-long-password";
  assert.equal(checkAdminPassword("first-long-password"), true);
  assert.equal(checkAdminPassword("first-long-passwore"), false);
  assert.equal(checkAdminPassword(null), false);

  const now = 1_800_000_000;
  const token = createAdminSession(now);
  assert.equal(isAdminSession(token, now), true);
  assert.equal(isAdminSession(token, now + ADMIN_SESSION_SECONDS), false);
  assert.equal(isAdminSession(token.replace(/^\d+/, String(now + 60)), now), false);
  assert.equal(isAdminSession(undefined, now), false);
  process.env.LUOYANG_ADMIN_PASSWORD = "second-long-password";
  assert.equal(isAdminSession(token, now), false);
});
