import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

async function adminAuth(env) {
  const warnings = [];
  const mod = await loadModule("src/lib/admin-auth.js", {
    crypto: { default: crypto },
    "next/headers": { cookies: async () => ({ get: () => undefined }) },
  }, { process: { env }, Buffer, console: { ...console, warn: (...args) => warnings.push(args.join(" ")) } });
  return { mod, warnings };
}

const forge = (key) => {
  const expiresAt = String(Date.now() + 60_000);
  return `${expiresAt}.${crypto.createHmac("sha256", key).update(expiresAt).digest("hex")}`;
};

test("the admin cookie is signed with ADMIN_SESSION_SECRET, never with the password, once it is set", async () => {
  const { mod, warnings } = await adminAuth({ ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" });
  const cookie = mod.sessionCookie();
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(mod.verifyToken(forge("cookie-key")), true);
  assert.equal(mod.verifyToken(forge("owner-password")), false);
  assert.equal(mod.checkPassword("owner-password"), true);
  assert.equal(mod.checkPassword("cookie-key"), false);
  assert.deepEqual(warnings, []);
});

test("without ADMIN_SESSION_SECRET the cookie keeps the old password key and warns only once", async () => {
  const { mod, warnings } = await adminAuth({ ADMIN_PASSWORD: "owner-password" });
  const cookie = mod.sessionCookie();
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(mod.verifyToken(forge("owner-password")), true);
  assert.equal(mod.verifyToken(forge("other")), false);
  assert.equal(mod.checkPassword("owner-password"), true);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /ADMIN_SESSION_SECRET/);

  const rotated = await adminAuth({ ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "new-key" });
  assert.equal(rotated.mod.verifyToken(cookie.value), false);
});

test("the admin panel stays closed without a password even when a session secret is set", async () => {
  const { mod } = await adminAuth({ ADMIN_SESSION_SECRET: "cookie-key" });
  assert.equal(mod.isAdminConfigured(), false);
  assert.equal(mod.verifyToken(forge("cookie-key")), false);
  assert.equal(mod.checkPassword(""), false);
});
