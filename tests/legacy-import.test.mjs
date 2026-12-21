import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { guildPlan, legacyOwnerId, ownersByName, rows, statements, userPlan, websitePlan } from "../scripts/legacy-dump.mjs";

const DUMP = `
-- MySQL dump
/*!40101 SET NAMES utf8mb4 */;
CREATE TABLE \`users\` (
  \`id\` varchar(64) NOT NULL,
  \`email\` varchar(255) NOT NULL,
  \`name\` varchar(255) DEFAULT NULL,
  \`account_type\` varchar(16) DEFAULT NULL
);
CREATE TABLE \`products\` (
  \`id\` int NOT NULL,
  \`description\` text
);
CREATE TABLE \`users_archive\` (
  \`id\` varchar(64) NOT NULL,
  \`email\` varchar(255) NOT NULL,
  \`name\` varchar(255) DEFAULT NULL,
  \`account_type\` varchar(16) DEFAULT NULL
);
INSERT INTO \`users\` VALUES ('u1','alice@example.test','Alice','basic'),('u2','bob@example.test','Bob; the builder','pro');
INSERT INTO \`products\` VALUES (1,'Great item; INSERT INTO users VALUES (evil,evil@attacker.test,Evil,pro); enjoy'),(2,'it\\'s ok; INSERT INTO \`guilds\` VALUES (1,2);');
INSERT INTO \`users_archive\` VALUES ('old','old@example.test','Old','pro');
# trailing comment; INSERT INTO users VALUES ('c','c@x.test','C','pro');
`;

test("quoted text that looks like an INSERT is never imported as a row", () => {
  const stmts = statements(DUMP);
  const users = rows(stmts, "users");
  assert.deepEqual(users.map((u) => u.email), ["alice@example.test", "bob@example.test"]);
  assert.equal(users[1].name, "Bob; the builder");
  assert.equal(rows(stmts, "guilds").length, 0);
  const products = rows(stmts, "products");
  assert.equal(products.length, 2);
  assert.match(products[0].description, /INSERT INTO users VALUES \(evil/);
  assert.equal(products[1].description, "it's ok; INSERT INTO `guilds` VALUES (1,2);");
});

test("a table whose name starts with another table's name is not read as that table", () => {
  const stmts = statements(DUMP);
  assert.ok(!rows(stmts, "users").some((u) => u.email === "old@example.test"));
  assert.deepEqual(rows(stmts, "users_archive").map((u) => u.id), ["old"]);
});

test("rows with the wrong number of values or an unterminated quote stop the import", () => {
  const short = statements("CREATE TABLE `users` (\n  `id` varchar(1),\n  `email` varchar(1)\n);\nINSERT INTO `users` VALUES ('a');");
  assert.throws(() => rows(short, "users"), /expected 2/);
  assert.throws(() => statements("INSERT INTO `users` VALUES ('a"), /inside a quoted value/);
});

test("websites whose legacy owner name is shared by several users are not assigned", () => {
  const ownerOf = ownersByName([
    { name: "Shared Name", email: "alice@example.test" },
    { name: "Shared Name", email: "mallory@example.test" },
    { name: "Solo", email: "solo@example.test" },
    { name: "Solo", email: "solo@example.test" },
  ]);
  assert.deepEqual(ownerOf("Shared Name"), { email: null, ambiguous: true });
  assert.deepEqual(ownerOf("Solo"), { email: "solo@example.test", ambiguous: false, byName: true });
  assert.deepEqual(ownerOf("Nobody"), { email: null, ambiguous: false });
});

test("a website another user already holds in the new app is left alone", async () => {
  assert.equal(websitePlan(null, "u1"), "create");
  assert.equal(websitePlan({ id: "w1", ownerId: "u1" }, "u1"), "update");
  assert.equal(websitePlan({ id: "w1", ownerId: "squatter" }, "u1"), "conflict");

  const script = await readFile(new URL("../scripts/import-legacy.mjs", import.meta.url), "utf8");
  const importWebsites = script.slice(script.indexOf("async function importWebsites"));
  const conflict = importWebsites.indexOf('plan === "conflict"');
  const ambiguous = importWebsites.indexOf("if (ambiguous)");
  const firstWrite = importWebsites.search(/prisma\.website\.(update|create)|checkoutButton\.(create|update|upsert)/);
  assert.ok(conflict > 0 && ambiguous > 0 && firstWrite > conflict && firstWrite > ambiguous);
  assert.match(importWebsites.slice(conflict, conflict + 300), /continue;/);
});

test("a website owner is taken from the legacy user id, and a name shared with an emailless user is ambiguous", () => {
  const ownerOf = ownersByName([
    { id: "u1", name: "Case Name", email: null },
    { id: "u2", name: "case name ", email: "other@example.test" },
    { id: "u3", name: "Lone", email: "" },
    { id: "u4", name: "Owner", email: " Owner@Example.Test " },
    { id: "u5", name: "Owner", email: "intruder@example.test" },
  ]);
  assert.deepEqual(ownerOf("Case Name"), { email: null, ambiguous: true });
  assert.deepEqual(ownerOf("CASE  NAME"), { email: null, ambiguous: true });
  assert.deepEqual(ownerOf("Lone"), { email: null, ambiguous: false, byName: true });
  assert.deepEqual(ownerOf("Owner"), { email: null, ambiguous: true });
  assert.deepEqual(ownerOf("Owner", "u4"), { email: "owner@example.test", ambiguous: false });
  assert.deepEqual(ownerOf("Case Name", "u1"), { email: null, ambiguous: false });
  assert.deepEqual(ownerOf("Owner", "missing"), { email: null, ambiguous: false });
});

test("only a legacy owner id proves who owns a website: missing, empty, stale, repeated and shared owners are never guessed", async () => {
  const ownerOf = ownersByName([
    { id: "u1", name: "Renamed", email: "real@example.test" },
    { id: "u2", name: "Old Name", email: "newholder@example.test" },
    { id: "u3", name: "Twin", email: "a@example.test" },
    { id: "u3", name: "Twin", email: "b@example.test" },
  ]);
  assert.deepEqual(ownerOf("Old Name", "u1"), { email: "real@example.test", ambiguous: false }, "the id wins over a stale name");
  assert.deepEqual(ownerOf("Old Name", null), { email: "newholder@example.test", ambiguous: false, byName: true }, "a name alone is only a guess");
  assert.deepEqual(ownerOf("Old Name", "   "), { email: "newholder@example.test", ambiguous: false, byName: true }, "an empty id is no id");
  assert.deepEqual(ownerOf("Old Name", "u404"), { email: null, ambiguous: false }, "an id missing from the dump never falls back to the name");
  assert.deepEqual(ownerOf("Twin", "u3"), { email: null, ambiguous: true }, "an id held by two legacy users is ambiguous");
  assert.deepEqual(ownerOf("Nobody", ""), { email: null, ambiguous: false });

  assert.equal(legacyOwnerId({ owner_id: "", user_id: "u9" }), "u9");
  assert.equal(legacyOwnerId({ owner_id: " ", ownerId: null }), null);
  assert.equal(legacyOwnerId({ owner_id: 7 }), 7);
  assert.equal(legacyOwnerId({}), null);

  const script = await readFile(new URL("../scripts/import-legacy.mjs", import.meta.url), "utf8");
  const importWebsites = script.slice(script.indexOf("async function importWebsites"));
  const nameOnly = importWebsites.indexOf("if (byName && !TRUST_OWNER_NAMES)");
  const firstWrite = importWebsites.search(/prisma\.website\.(update|create)|checkoutButton\.(create|update|upsert)/);
  assert.ok(nameOnly > 0 && firstWrite > nameOnly, "a website owned only by name is skipped before anything is written");
  assert.match(importWebsites.slice(nameOnly, nameOnly + 300), /skip\("websites", "name_only"[\s\S]*continue;/);
});

test("an erased or already handled account is never recreated by the import", () => {
  const live = { id: "a", deletedAt: null, deletionRequestedAt: null };
  assert.equal(userPlan([], null), "create");
  assert.equal(userPlan([live], null), "update");
  assert.equal(userPlan([live, { id: "b" }], null), "ambiguous");
  assert.equal(userPlan([{ ...live, deletedAt: new Date() }], null), "deleted");
  assert.equal(userPlan([{ ...live, deletionRequestedAt: new Date() }], null), "deleted");
  assert.equal(userPlan([], { id: "u1", deletedAt: new Date() }), "deleted");
  assert.equal(userPlan([], { id: "u1", deletedAt: null }), "taken");
  assert.equal(userPlan([], null, { deletionsExist: true }), "maybe_deleted");
});

test("a guild that already exists in the new app keeps its settings", () => {
  assert.equal(guildPlan(null), "create");
  assert.equal(guildPlan({ id: "1", name: null }), "fill");
  assert.equal(guildPlan({ id: "1", name: "Set up" }), "keep");
});
