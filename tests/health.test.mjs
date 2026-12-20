import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

async function health(queryRaw, { instantTimeout = false } = {}) {
  const logs = [];
  const sql = [];
  const prisma = {
    $queryRaw: (strings, ...values) => {
      sql.push(strings.join("?"));
      return queryRaw(values);
    },
  };
  const route = await loadModule("src/app/api/health/route.js", { "@/lib/prisma": { prisma } }, {
    setTimeout: instantTimeout ? (run) => { queueMicrotask(run); return 1; } : setTimeout,
    clearTimeout,
    console: { ...console, error: (...args) => logs.push(args.join(" ")) },
  });
  const response = await route.GET();
  return { response, body: await response.json(), logs, sql, dynamic: route.dynamic };
}

test("health answers ok when the database answers a trivial query", async () => {
  const { response, body, sql, dynamic } = await health(async () => [{ "?column?": 1 }]);
  assert.equal(response.status, 200);
  assert.deepEqual(body, { status: "ok" });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("access-control-allow-origin"), "https://status.kotelek.dev", "the status page may read it from the browser");
  assert.deepEqual(sql, ["SELECT 1"]);
  assert.equal(dynamic, "force-dynamic");
});

test("health answers degraded without details when the database fails or hangs", async () => {
  const secret = "postgresql://postgres:hunter2@db.example.com:5432/postgres";
  const failed = await health(async () => { throw Object.assign(new Error(`Can't reach database server at ${secret}`), { code: "P1001" }); });
  assert.equal(failed.response.status, 503);
  assert.deepEqual(failed.body, { status: "degraded" });
  assert.equal(failed.response.headers.get("cache-control"), "no-store");
  assert.equal(failed.response.headers.get("access-control-allow-origin"), "https://status.kotelek.dev");
  assert.deepEqual(failed.logs, ["health check failed: P1001"]);

  const hung = await health(() => new Promise(() => {}), { instantTimeout: true });
  assert.equal(hung.response.status, 503);
  assert.deepEqual(hung.body, { status: "degraded" });
  assert.equal(JSON.stringify(hung.body).includes("timed out"), false);
});

test("the proxy lets an anonymous monitor reach the health check", async () => {
  const NextResponse = {
    next: () => ({ kind: "next" }),
    json: (body, init) => ({ kind: "json", status: init?.status, body }),
    redirect: (url) => ({ kind: "redirect", url: String(url) }),
  };
  const { proxy } = await loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL });
  const url = new URL("https://quickpay.example/api/health");
  const result = proxy({
    method: "GET",
    url: url.toString(),
    nextUrl: url,
    headers: { get: () => null },
    cookies: { has: () => false },
  });
  assert.equal(result.kind, "next");
});
