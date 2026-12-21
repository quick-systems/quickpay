import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

const hook = await loadModule("src/lib/deliver-webhook.js", {
  crypto: await import("node:crypto"),
  "node:dns/promises": { lookup: async () => [] },
  "node:dns": { default: {} },
  "node:http": { default: {} },
  "node:https": { default: {} },
  "node:net": await import("node:net"),
}, { process, URL, Buffer, setTimeout, clearTimeout });

test("IPv6 forms that embed a private IPv4 address, or any non global unicast IPv6, are refused", () => {
  for (const address of [
    "::ffff:10.0.0.1",
    "::ffff:a00:1",
    "::10.0.0.1",
    "::7f00:1",
    "::ffff:0:10.0.0.1",
    "::ffff:0:a9fe:a9fe",
    "2002:0a00:0001::1",
    "2002:7f00:1::",
    "2002:0808:0808::1",
    "64:ff9b::10.0.0.1",
    "64:ff9b::808:808",
    "64:ff9b:1::a00:1",
    "2001:0:4136:e378:8000:63bf:f5ff:fffe",
    "2001::1",
    "2001:db8::1",
    "2001:10::1",
    "3fff::1",
    "fe80::1%eth0",
    "100::1",
    "::",
    "::1",
    "fd12:3456::1",
    "ff02::1",
  ]) {
    assert.equal(hook.isPrivateAddress(address), true, address);
  }
});

test("public addresses still pass", () => {
  for (const address of ["2606:4700:4700::1111", "2001:4860:4860::8888", "2a00:1450:4001:80b::200e", "::ffff:1.1.1.1", "::ffff:808:808", "1.1.1.1", "8.8.8.8"]) {
    assert.equal(hook.isPrivateAddress(address), false, address);
  }
  for (const address of ["192.0.2.1", "198.51.100.7", "203.0.113.9", "192.88.99.1", "not-an-ip", ""]) {
    assert.equal(hook.isPrivateAddress(address), true, address);
  }
});

test("a webhook attempt closes the connection once the status arrives, so an endpoint cannot keep streaming into quickpay", async () => {
  const http = await import("node:http");
  const real = await loadModule("src/lib/deliver-webhook.js", {
    crypto: await import("node:crypto"),
    "node:dns/promises": { lookup: async () => [] },
    "node:dns": { default: {} },
    "node:http": { default: http.default },
    "node:https": { default: {} },
    "node:net": await import("node:net"),
  }, { process, URL, Buffer, setTimeout, clearTimeout });

  let closedAt = null;
  let sent = 0;
  const server = http.createServer((request, response) => {
    request.resume();
    response.writeHead(500, { "Content-Type": "text/plain" });
    const timer = setInterval(() => {
      sent += 1;
      response.write("x".repeat(1024));
    }, 20);
    response.on("close", () => {
      clearInterval(timer);
      closedAt = Date.now();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const target = new URL(`http://127.0.0.1:${server.address().port}/hook`);
    const started = Date.now();
    const status = await real.postWebhook(target, { "Content-Type": "application/json" }, "{}", 500);
    assert.equal(status, 500);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.ok(closedAt, "the endpoint sees the connection closed");
    assert.ok(closedAt - started < 300, `closed after ${closedAt - started} ms`);
    assert.ok(sent < 15, `only ${sent} chunks were written before the close`);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

async function realSender() {
  const http = await import("node:http");
  return loadModule("src/lib/deliver-webhook.js", {
    crypto: await import("node:crypto"),
    "node:dns/promises": { lookup: async () => [] },
    "node:dns": { default: {} },
    "node:http": { default: http.default },
    "node:https": { default: {} },
    "node:net": await import("node:net"),
  }, { process: { env: { NODE_ENV: "test" } }, URL, Buffer, setTimeout, clearTimeout, Date, Math, JSON });
}

async function fixture(handler) {
  const http = await import("node:http");
  const closes = [];
  const server = http.createServer((request, response) => {
    request.resume();
    response.on("close", () => closes.push(Date.now()));
    handler(request, response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/hook`,
    closes,
    stop: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test("an endpoint that never answers is cut off at the deadline and the attempt counts as a timeout", async () => {
  const sender = await realSender();
  const endpoint = await fixture(() => {});
  try {
    const started = Date.now();
    const result = await sender.attemptWebhook(endpoint.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 300 });
    const took = Date.now() - started;
    assert.equal(result.ok, false);
    assert.equal(result.reason, "timeout");
    assert.ok(took >= 280 && took < 1_000, `gave up after ${took} ms`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(endpoint.closes.length, 1, "the connection is closed, not left open");
  } finally {
    await endpoint.stop();
  }
});

test("a slow endpoint that answers before the deadline is a success, and one that sends headers then stalls is not waited for", async () => {
  const sender = await realSender();
  const slow = await fixture((request, response) => setTimeout(() => response.writeHead(204).end(), 150));
  const stalled = await fixture((request, response) => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.flushHeaders();
    response.write("{");
  });
  try {
    const ok = await sender.attemptWebhook(slow.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 1_000 });
    assert.equal(ok.ok, true);
    assert.equal(ok.status, 204);

    const started = Date.now();
    const result = await sender.attemptWebhook(stalled.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 2_000 });
    assert.equal(result.ok, true, "the status decides; the body is never read");
    assert.ok(Date.now() - started < 500, "returned at the headers, not at the deadline");
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(stalled.closes.length, 1, "the half sent body is dropped and the connection closed");
  } finally {
    await slow.stop();
    await stalled.stop();
  }
});

test("a failed attempt still reports its status for the retry schedule: 5xx and timeouts retry, a later 2xx delivers", async () => {
  const sender = await realSender();
  let mode = "fail";
  const endpoint = await fixture((request, response) => {
    if (mode === "fail") return response.writeHead(503).end("busy");
    if (mode === "hang") return;
    response.writeHead(200).end("ok");
  });
  try {
    const lib = await loadModule("src/lib/webhook-deliveries.js", {
      "@/lib/prisma": { prisma: {} },
      "@/lib/deliver-webhook": sender,
      "@/lib/data-box": { DataBoxError: class extends Error {}, openText: (v) => v, sealText: (v) => v },
      "@/lib/plan-features": { quickpayLimits: () => ({}), PLAN_FIELDS: {} },
    }, { process: { env: {} }, Date, Math, JSON });
    const first = await sender.attemptWebhook(endpoint.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 300 });
    assert.deepEqual({ ...lib.afterAttempt({ ok: first.ok, reason: first.reason ?? null, attempts: 1 }, 0, () => 0.5) }.status, "retrying");
    mode = "hang";
    const second = await sender.attemptWebhook(endpoint.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 300, attempt: 2 });
    assert.equal(second.reason, "timeout");
    assert.equal(lib.afterAttempt({ ok: second.ok, reason: second.reason, attempts: 2 }, 0, () => 0.5).status, "retrying");
    mode = "ok";
    const third = await sender.attemptWebhook(endpoint.url, "whsec_x", { event: "payment.succeeded", body: "{}", timeoutMs: 300, attempt: 3 });
    assert.equal(third.ok, true);
    assert.equal(lib.afterAttempt({ ok: third.ok, attempts: 3 }, 0, () => 0.5).status, "delivered");
  } finally {
    await endpoint.stop();
  }
});

test("a name lookup that never answers counts as unresolved once the attempt's time is up", async () => {
  const sender = await realSender();
  const started = Date.now();
  assert.equal(await sender.classifyHostWithin("slow.example", 200, () => new Promise(() => {})), "unresolved");
  assert.ok(Date.now() - started < 1_000);
  assert.equal(await sender.classifyHostWithin("ok.example", 200, async () => [{ address: "93.184.216.34", family: 4 }]), "public");
  assert.equal(await sender.classifyHostWithin("lan.example", 200, async () => [{ address: "10.0.0.5", family: 4 }]), "private");
});
