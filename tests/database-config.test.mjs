import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { databaseConfig, isLocalDatabase } from "../src/lib/database-config.mjs";

const noFile = () => {
  throw new Error("no CA file expected");
};

test("remote databases always verify the certificate and hostname, whatever sslmode the URL names", () => {
  for (const url of [
    "postgresql://u:p@db.example.com:5432/app",
    "postgresql://u:p@db.example.com:5432/app?sslmode=disable",
    "postgresql://u:p@db.example.com:5432/app?sslmode=no-verify",
    "postgresql://u:p@db.example.com:5432/app?sslmode=require&uselibpqcompat=true",
    "postgresql://u:p@db.example.com:5432/app?SSLMODE=prefer&sslrootcert=/tmp/x.pem&ssl=0",
    "postgres://u:p@10.0.0.5/app?sslmode=allow",
  ]) {
    const config = databaseConfig(url, {}, noFile);
    assert.deepEqual(config.ssl, { rejectUnauthorized: true }, url);
    assert.doesNotMatch(config.connectionString, /ssl|uselibpqcompat/i, url);
  }
});

test("other connection parameters and credentials survive the rewrite", () => {
  const config = databaseConfig("postgresql://user:p%40ss@db.example.com:6543/app?sslmode=require&pgbouncer=true&schema=quicksystems", {}, noFile);
  const url = new URL(config.connectionString);
  assert.equal(url.username, "user");
  assert.equal(decodeURIComponent(url.password), "p@ss");
  assert.equal(url.port, "6543");
  assert.equal(url.searchParams.get("pgbouncer"), "true");
  assert.equal(url.searchParams.get("schema"), "quicksystems");
});

test("a private CA is read from DATABASE_SSL_CA and still verified", () => {
  const read = [];
  const config = databaseConfig("postgresql://u:p@db.internal/app", { DATABASE_SSL_CA: "/etc/ca.pem" }, (path, encoding) => {
    read.push([path, encoding]);
    return "-----BEGIN CERTIFICATE-----";
  });
  assert.deepEqual(read, [["/etc/ca.pem", "utf8"]]);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.ca, "-----BEGIN CERTIFICATE-----");
});

test("DATABASE_SSL_CA also takes the PEM text itself, as quickshop does, with literal newlines", () => {
  const pem = "-----BEGIN CERTIFICATE-----\\nMIIBsupabase\\n-----END CERTIFICATE-----";
  const config = databaseConfig("postgresql://u:p@aws-0-eu.pooler.supabase.com:6543/postgres", { DATABASE_SSL_CA: pem }, noFile);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.ca, "-----BEGIN CERTIFICATE-----\nMIIBsupabase\n-----END CERTIFICATE-----");
  const multiline = "  -----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";
  assert.equal(databaseConfig("postgresql://u:p@db.example.com/app", { DATABASE_SSL_CA: multiline }, noFile).ssl.ca, multiline.trim());
  assert.equal(databaseConfig("postgresql://u:p@db.example.com/app", { DATABASE_SSL_CA: "   " }, noFile).ssl.ca, undefined);
});

test("local databases and the explicit opt-out connect without forced TLS", () => {
  for (const url of [
    "postgresql://postgres@localhost:5432/app",
    "postgresql://postgres@127.0.0.1:55432/app",
    "postgresql://postgres@[::1]:5432/app",
    "postgresql://postgres@/app?host=/var/run/postgresql",
  ]) {
    assert.equal(databaseConfig(url, {}, noFile).ssl, undefined, url);
    assert.equal(databaseConfig(url, {}, noFile).connectionString, url, url);
  }
  const remote = "postgresql://u:p@db.example.com/app?sslmode=require";
  assert.deepEqual(databaseConfig(remote, { DATABASE_SSL: "disable" }, noFile), { connectionString: remote });
  assert.equal(databaseConfig(remote, { DATABASE_SSL: "false" }, noFile).ssl.rejectUnauthorized, true);
});

test("a host query parameter cannot pretend a remote server is local", () => {
  assert.equal(isLocalDatabase(new URL("postgresql://u@localhost/app?host=db.example.com")), false);
  assert.equal(databaseConfig("postgresql://u@localhost/app?host=db.example.com", {}, noFile).ssl.rejectUnauthorized, true);
  assert.equal(isLocalDatabase(new URL("postgresql://u@db.example.com/app?host=127.0.0.1")), true);
  const viaEnv = databaseConfig("postgresql://u@/app?sslmode=disable", { PGHOST: "db.example.com" }, noFile);
  assert.equal(viaEnv.ssl.rejectUnauthorized, true);
  assert.equal(viaEnv.connectionString, "postgresql://u@/app");
  assert.equal(databaseConfig("postgresql://u@/app", {}, noFile).ssl, undefined);
});

test("a malformed URL fails loudly instead of connecting without TLS", () => {
  assert.throws(() => databaseConfig("postgresql://u:p@db.example.com:notaport/app", {}, noFile), /not a valid/);
});

test("the app client and the migration runner both build their connection from databaseConfig", async () => {
  const prismaSource = await readFile(new URL("../src/lib/prisma.js", import.meta.url), "utf8");
  const migrateSource = await readFile(new URL("../scripts/migrate.mjs", import.meta.url), "utf8");
  assert.match(prismaSource, /\.\.\.databaseConfig\(process\.env\.DATABASE_URL\)/);
  assert.match(migrateSource, /\.\.\.databaseConfig\(process\.env\.DATABASE_URL\)/);
  for (const source of [prismaSource, migrateSource]) {
    assert.doesNotMatch(source, /rejectUnauthorized:\s*false/);
  }
});

test("node-postgres ends up with verified TLS even when the URL asked for no-verify", async () => {
  const { default: pg } = await import("pg");
  const client = new pg.Client(databaseConfig("postgresql://u:p@db.example.com:5432/app?sslmode=no-verify", {}, noFile));
  assert.equal(client.connectionParameters.host, "db.example.com");
  assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
  const unsafe = new pg.Client({ connectionString: "postgresql://u:p@db.example.com:5432/app?sslmode=no-verify", ssl: { rejectUnauthorized: true } });
  assert.equal(unsafe.connectionParameters.ssl.rejectUnauthorized, false);
});
