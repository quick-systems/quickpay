import assert from "node:assert/strict";
import { test } from "node:test";

const load = async () => (await import(`../next.config.mjs?${Date.now()}`));

const directives = (policy) =>
  new Map(policy.split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));

test("every page sends a report-only CSP that allows what the app loads and is never enforced", async () => {
  const { default: config, contentSecurityPolicy } = await load();
  const rules = await config.headers();
  const all = rules.find((rule) => rule.source === "/:path*");
  const keys = all.headers.map((h) => h.key);
  assert.ok(keys.includes("Content-Security-Policy-Report-Only"));
  assert.ok(!rules.some((rule) => rule.headers.some((h) => h.key === "Content-Security-Policy")));
  assert.equal(all.headers.find((h) => h.key === "Content-Security-Policy-Report-Only").value, contentSecurityPolicy);

  const csp = directives(contentSecurityPolicy);
  assert.deepEqual(csp.get("default-src"), ["'self'"]);
  assert.ok(csp.get("script-src").includes("'self'"));
  assert.ok(csp.get("script-src").includes("'unsafe-inline'"));
  assert.ok(csp.get("script-src").includes("https://js.stripe.com"));
  assert.ok(!csp.get("script-src").includes("'unsafe-eval'"));
  // Discord avatars, Stripe and GitHub images, and sellers' own logos and product images on any HTTPS host.
  assert.ok(csp.get("img-src").includes("https:"));
  assert.ok(!csp.get("img-src").includes("http:"), "images still need HTTPS");
  assert.ok(csp.get("connect-src").includes("https://checkout.stripe.com"));
  assert.ok(csp.get("frame-src").includes("https://js.stripe.com"));
  assert.ok(csp.get("form-action").includes("https://discord.com"));
  assert.deepEqual(csp.get("object-src"), ["'none'"]);
  assert.deepEqual(csp.get("frame-ancestors"), ["'self'"]);
  assert.ok(!contentSecurityPolicy.includes("*;") && !csp.get("default-src").includes("*"));
});

test("the report-only policy names a reporting endpoint every browser can use", async () => {
  const { default: config, contentSecurityPolicy } = await load();
  const all = (await config.headers()).find((rule) => rule.source === "/:path*");
  const csp = directives(contentSecurityPolicy);
  assert.deepEqual(csp.get("report-uri"), ["/api/csp-report"]);
  assert.deepEqual(csp.get("report-to"), ["csp"]);
  assert.equal(all.headers.find((h) => h.key === "Reporting-Endpoints").value, 'csp="/api/csp-report"');
});

test("CSP reports are reduced to a summary without query strings, in both browser formats", async () => {
  const { parseCspReports, MAX_REPORT_BYTES } = await import("../src/lib/csp-report.js");
  const legacy = JSON.stringify({
    "csp-report": {
      "document-uri": "https://quickpay.kotelek.dev/dash/sales?email=a@b.c",
      "violated-directive": "img-src",
      "effective-directive": "img-src",
      "blocked-uri": "https://cdn.example.com/logo.png?token=secret",
      disposition: "report",
    },
  });
  assert.deepEqual(parseCspReports(legacy), [
    { directive: "img-src", blocked: "https://cdn.example.com", page: "/dash/sales", file: null, disposition: "report" },
  ]);

  const batch = JSON.stringify([
    { type: "csp-violation", body: { documentURL: "https://quickpay.kotelek.dev/?x=1", effectiveDirective: "script-src-elem", blockedURL: "inline", sourceFile: "https://quickpay.kotelek.dev/_next/a.js?v=2", disposition: "report" } },
    { type: "deprecation", body: { id: "x" } },
  ]);
  assert.deepEqual(parseCspReports(batch), [
    { directive: "script-src-elem", blocked: "inline", page: "/", file: "https://quickpay.kotelek.dev", disposition: "report" },
  ]);

  const single = JSON.stringify({ type: "csp-violation", url: "https://quickpay.kotelek.dev/cookies?lang=pl", body: { documentURL: "https://quickpay.kotelek.dev/cookies?lang=pl", effectiveDirective: "img-src", blockedURL: "https://example.org:443/a.png?token=abc", disposition: "report" } });
  assert.deepEqual(parseCspReports(single), [
    { directive: "img-src", blocked: "https://example.org", page: "/cookies", file: null, disposition: "report" },
  ]);

  assert.deepEqual(parseCspReports("not json"), []);
  assert.deepEqual(parseCspReports(JSON.stringify({ "csp-report": { "blocked-uri": "x" } })), []);
  assert.deepEqual(parseCspReports("x".repeat(MAX_REPORT_BYTES + 1)), []);
});

test("the report endpoint logs only the summary, caps the body even without a Content-Length, and limits its log lines", async () => {
  const { loadModule } = await import("./helpers.mjs");
  const lines = [];
  const route = await loadModule(
    "src/app/api/csp-report/route.js",
    { "@/lib/csp-report": await import("../src/lib/csp-report.js") },
    { console: { warn: (...args) => lines.push(args.join(" ")) }, Buffer, TextDecoder }
  );
  const report = JSON.stringify({
    "csp-report": { "document-uri": "https://quickpay.kotelek.dev/dash?session=abc", "effective-directive": "img-src", "blocked-uri": "https://x.example/a.png?token=t", disposition: "report" },
  });
  const ok = await route.POST(new Request("https://quickpay.test/api/csp-report", { method: "POST", body: report, headers: { "content-type": "application/csp-report" } }));
  assert.equal(ok.status, 204);
  assert.equal(lines.length, 1);
  assert.ok(!lines[0].includes("session=") && !lines[0].includes("token="), "no query strings reach the log");

  // A streamed body has no Content-Length: the endpoint stops reading past the cap.
  let pulled = 0;
  const big = new ReadableStream({
    pull(controller) {
      pulled += 1;
      if (pulled > 100) return controller.close();
      controller.enqueue(new Uint8Array(4096).fill(32));
    },
  });
  const tooBig = await route.POST(new Request("https://quickpay.test/api/csp-report", { method: "POST", body: big, duplex: "half" }));
  assert.equal(tooBig.status, 413);
  assert.ok(pulled < 10, "reading stops soon after the cap");

  for (let i = 0; i < 40; i += 1) {
    await route.POST(new Request("https://quickpay.test/api/csp-report", { method: "POST", body: report }));
  }
  assert.equal(lines.length, 30, "at most 30 lines a minute per instance");
});

test("CSP report pages are logged as routes: invite and overlay tokens, checkout ids and other ids are masked", async () => {
  const { parseCspReports, routeOf } = await import("../src/lib/csp-report.js");
  const token = "Zk3vQ9pL2mX8rT5wB1nY7cD4";
  const [report] = parseCspReports(JSON.stringify({ "csp-report": { "document-uri": `https://quickpay.kotelek.dev/dash/team/join/${token}`, "effective-directive": "img-src", "blocked-uri": "https://x.example/a.png" } }));
  assert.equal(report.page, "/dash/team/join/:token");
  assert.ok(!JSON.stringify(report).includes(token));
  assert.equal(routeOf(`/overlay/alerts/${token}`), "/overlay/alerts/:token");
  assert.equal(routeOf(`/overlay/goal/${token}`), "/overlay/goal/:token");
  assert.equal(routeOf("/pay/cs_live_a1B2c3d4"), "/pay/:id");
  assert.equal(routeOf("/p/sticker-pack"), "/p/:slug");
  assert.equal(routeOf("/dash/websites/web_1817085d95795103/webhooks"), "/dash/websites/:id/webhooks");
  assert.equal(routeOf("/dash/websites/new"), "/dash/websites/new");
  assert.equal(routeOf(`/somewhere/${token}`), "/somewhere/:id", "unknown routes mask id-like segments too");
  assert.equal(routeOf("/dash/sales"), "/dash/sales");
});
