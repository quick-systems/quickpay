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
